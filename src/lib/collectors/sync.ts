// src/lib/collectors/sync.ts
import { db, isDatabaseWritable } from "../db";
import { calculateTrustScore } from "../trust-score";
import { VisitKoreaCollector } from "./visitKoreaCollector";
import { NewsCollector } from "./newsCollector";
import { LocalGovernmentCollector } from "./localGovernmentCollector";
import { UserSubmissionCollector } from "./userSubmissionCollector";
import { CollectedFestival, FestivalCollector } from "./types";
import {
  isLikelyStockImage,
  isSpecificSourceUrl,
  isUsableUrl,
  normalizeCollectedFestival,
  normalizeRegion,
  normalizeUrl,
} from "./quality";
import { isValidDate, normalizeDateRange } from "@/lib/dates";
import { isValidKoreaCoordinate, resolveKoreaCoordinates } from "@/lib/korea-coords";
import { Festival, FestivalSource } from "@prisma/client";

export type ScrapedFestival = CollectedFestival & {
  sourceType: "LOCAL_GOV" | "NEWS" | "USER_SUBMIT" | "VISIT_KOREA";
};

export interface CollectorStatusSummary {
  sourceName: string;
  sourceType: FestivalCollector["sourceType"];
  mode: "live" | "fallback" | "error";
  count: number;
  message?: string;
}

export interface SyncReport {
  collectedCount: number;
  skippedCount: number;
  mergedCount: number;
  createdVerifiedCount: number;
  createdReviewCount: number;
  collectorStatuses: CollectorStatusSummary[];
  details: string[];
}

type ExistingFestival = Festival & {
  sources: FestivalSource[];
};

const PROVINCE_PREFIX_RE =
  /^(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)/;

let activeSyncPromise: Promise<SyncReport> | null = null;

export function normalizeNameForMatch(value: string) {
  const cleaned = value
    .toLowerCase()
    .replace(/20\d{2}/g, "")
    .replace(/제\s*\d+\s*회/g, "")
    .replace(/[()[\]{}'"]/g, "")
    .replace(/[·ㆍ]/g, "")
    .replace(/\s+/g, "")
    .replace(/축제|페스티벌|문화제|대축제|박람회|행사/g, "");

  if (cleaned) return cleaned;
  return value.toLowerCase().replace(/[^가-힣a-z0-9]/g, "");
}

function stripLeadingProvince(normalizedName: string) {
  const stripped = normalizedName.replace(PROVINCE_PREFIX_RE, "");
  return stripped.length >= 3 ? stripped : normalizedName;
}

function computeRawSimilarity(left: string, right: string) {
  if (!left || !right) return 0;
  if (left === right) return 1;
  if (left.includes(right) || right.includes(left)) {
    return Math.min(left.length, right.length) / Math.max(left.length, right.length);
  }

  const leftTokens = new Set(left.match(/[가-힣a-z0-9]{2,}/g) || [left]);
  const rightTokens = new Set(right.match(/[가-힣a-z0-9]{2,}/g) || [right]);
  const intersection = [...leftTokens].filter((token) => rightTokens.has(token)).length;
  const union = new Set([...leftTokens, ...rightTokens]).size;

  return union === 0 ? 0 : intersection / union;
}

export function getNameSimilarity(a: string, b: string, sameRegion = false) {
  const left = normalizeNameForMatch(a);
  const right = normalizeNameForMatch(b);

  let score = computeRawSimilarity(left, right);
  if (sameRegion) {
    // 같은 지역 내에서는 "제주 성산일출축제"와 "성산일출축제"처럼 시도 접두사 유무 차이를 보정합니다.
    const strippedScore = computeRawSimilarity(
      stripLeadingProvince(left),
      stripLeadingProvince(right),
    );
    score = Math.max(score, strippedScore);
  }

  return score;
}

export function hasRegionOverlap(left: string, right: string) {
  const normalizedLeft = normalizeRegion(left);
  const normalizedRight = normalizeRegion(right);

  if (normalizedLeft === "전국" || normalizedRight === "전국") return false;
  if (normalizedLeft === normalizedRight) return true;

  const leftParts = normalizedLeft.split(" ");
  const rightParts = normalizedRight.split(" ");
  if (leftParts[0] !== rightParts[0]) return false;

  // 광역만 있는 경우와 시군구까지 있는 경우를 같은 권역으로 간주
  return leftParts.length === 1 || rightParts.length === 1;
}

export function datesOverlapOrNear(
  scrapedStart: Date,
  scrapedEnd: Date,
  existingStart: Date,
  existingEnd: Date,
) {
  const toleranceMs = 3 * 24 * 60 * 60 * 1000;
  const scrapedStartMs = scrapedStart.getTime() - toleranceMs;
  const scrapedEndMs = scrapedEnd.getTime() + toleranceMs;
  const existingStartMs = existingStart.getTime();
  const existingEndMs = existingEnd.getTime();

  return scrapedStartMs <= existingEndMs && scrapedEndMs >= existingStartMs;
}

export function isDuplicateFestival(
  scraped: Pick<CollectedFestival, "name" | "region" | "startDate" | "endDate" | "sourceUrl">,
  existing: Pick<ExistingFestival, "name" | "region" | "startDate" | "endDate" | "sources">,
): boolean {
  const sourceUrl = normalizeUrl(scraped.sourceUrl);
  if (
    sourceUrl &&
    isSpecificSourceUrl(sourceUrl) &&
    existing.sources.some((source) => normalizeUrl(source.url) === sourceUrl)
  ) {
    return true;
  }

  const regionMatches = hasRegionOverlap(scraped.region, existing.region);
  const nameScore = getNameSimilarity(scraped.name, existing.name, regionMatches);
  const datesMatch = datesOverlapOrNear(
    scraped.startDate,
    scraped.endDate,
    existing.startDate,
    existing.endDate,
  );

  if (nameScore >= 0.82 && datesMatch) return true;
  if (nameScore >= 0.68 && regionMatches && datesMatch) return true;

  return false;
}

function getStorageSourceUrl(festival: CollectedFestival) {
  const sourceUrl = normalizeUrl(festival.sourceUrl);
  if (sourceUrl && isSpecificSourceUrl(sourceUrl)) return sourceUrl;

  return normalizeUrl(festival.officialUrl) || sourceUrl;
}

function prepareScrapedFestival(item: ScrapedFestival): {
  item: ScrapedFestival | null;
  warnings: string[];
} {
  const normalized = normalizeCollectedFestival(item) as ScrapedFestival;
  const dateRange = normalizeDateRange(normalized.startDate, normalized.endDate);
  const warnings: string[] = [];

  if (!normalized.name || normalized.name.length < 2) {
    return { item: null, warnings: ["축제명이 비어 있거나 너무 짧음"] };
  }

  if (!dateRange || !isValidDate(dateRange.startDate) || !isValidDate(dateRange.endDate)) {
    return { item: null, warnings: [`"${normalized.name}" 날짜가 유효하지 않음`] };
  }

  const sourceUrl = getStorageSourceUrl(normalized);
  if (!sourceUrl) {
    warnings.push(`"${normalized.name}" 출처 URL이 없어 신뢰도 감산`);
  } else if (!isSpecificSourceUrl(sourceUrl)) {
    warnings.push(`"${normalized.name}" 직접 상세 출처가 아닌 대표 URL만 확인됨`);
  }

  const resolvedCoords = isValidKoreaCoordinate(normalized.latitude, normalized.longitude)
    ? { latitude: normalized.latitude!, longitude: normalized.longitude! }
    : resolveKoreaCoordinates(normalized.region, normalized.address);

  return {
    item: {
      ...normalized,
      latitude: resolvedCoords?.latitude,
      longitude: resolvedCoords?.longitude,
      startDate: dateRange.startDate,
      endDate: dateRange.endDate,
    },
    warnings,
  };
}

function buildTrustScoreInput(
  festival: CollectedFestival,
  sourceTypes: string[],
  sourceCount: number,
) {
  const sourceUrl = getStorageSourceUrl(festival);

  return {
    hasOfficialUrl: isUsableUrl(festival.officialUrl),
    sourceTypes,
    hasDate: isValidDate(festival.startDate) && isValidDate(festival.endDate),
    hasAddress: !!festival.address,
    hasParkingOrShuttle: festival.hasParking || festival.hasShuttle,
    hasUsableSourceUrl: !!sourceUrl && isSpecificSourceUrl(sourceUrl),
    sourceCount,
    hasDescription: !!festival.description,
    hasRealImage: !!festival.imageUrl && !isLikelyStockImage(festival.imageUrl),
  };
}

export async function syncFestivals(): Promise<SyncReport> {
  if (!isDatabaseWritable()) {
    throw new Error("현재 읽기 전용 데이터베이스 환경이므로 동기화 결과를 저장할 수 없습니다.");
  }

  // 동시 실행으로 인한 중복 레코드 생성을 방지합니다.
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  activeSyncPromise = runSyncFestivalsInternal().finally(() => {
    activeSyncPromise = null;
  });

  return activeSyncPromise;
}

async function runSyncFestivalsInternal(): Promise<SyncReport> {
  console.log("[SyncEngine] 자율 수집 및 교차 검증 배치 엔진을 기동합니다.");

  const report: SyncReport = {
    collectedCount: 0,
    skippedCount: 0,
    mergedCount: 0,
    createdVerifiedCount: 0,
    createdReviewCount: 0,
    collectorStatuses: [],
    details: [],
  };

  const collectors: FestivalCollector[] = [
    new VisitKoreaCollector(),
    new NewsCollector(),
    new LocalGovernmentCollector(),
    new UserSubmissionCollector(),
  ];

  const collectedBySource = await Promise.all(
    collectors.map(async (collector) => {
      try {
        const runResult = collector.collectWithStatus
          ? await collector.collectWithStatus({})
          : { items: await collector.collect({}), mode: "live" as const };

        report.collectorStatuses.push({
          sourceName: collector.sourceName,
          sourceType: collector.sourceType,
          mode: runResult.mode,
          count: runResult.items.length,
          message: runResult.notice,
        });

        if (runResult.mode === "fallback") {
          report.details.push(
            `[폴백 모드] ${collector.sourceName} — ${runResult.notice || "내장 데이터셋 사용"} (${runResult.items.length}건)`,
          );
        } else if (runResult.notice) {
          report.details.push(`[수집 안내] ${collector.sourceName} — ${runResult.notice}`);
        }

        console.log(
          `[SyncEngine] [${collector.sourceName}] ${runResult.mode} 수집 완료 - ${runResult.items.length}건`,
        );

        return runResult.items
          .map((item) => {
            const prepared = prepareScrapedFestival({
              ...item,
              sourceType: collector.sourceType,
            });

            if (prepared.warnings.length > 0) {
              report.details.push(...prepared.warnings.map((warning) => `[품질 경고] ${warning}`));
            }

            if (!prepared.item) {
              report.skippedCount++;
              return null;
            }

            return prepared.item;
          })
          .filter((item): item is ScrapedFestival => item !== null);
      } catch (error) {
        const message = error instanceof Error ? error.message : "알 수 없는 오류";
        console.error(`[SyncEngine] [${collector.sourceName}] 수집 중 에러 발생:`, error);
        report.collectorStatuses.push({
          sourceName: collector.sourceName,
          sourceType: collector.sourceType,
          mode: "error",
          count: 0,
          message,
        });
        report.details.push(`[수집 실패] ${collector.sourceName}: ${message}`);
        return [];
      }
    }),
  );

  const allCollected: ScrapedFestival[] = collectedBySource.flat();
  report.collectedCount = allCollected.length;

  if (allCollected.length === 0) {
    report.details.push("수집된 축제 데이터가 없어 동기화 작업을 조기 종료합니다.");
    return report;
  }

  const existingFestivals = await db.festival.findMany({
    include: {
      sources: true,
    },
  });

  for (const scraped of allCollected) {
    const matched = existingFestivals.find((existing) => isDuplicateFestival(scraped, existing));

    if (matched) {
      const updatedDescription = matched.description || scraped.description || null;
      // 기존에 등록된 실물 이미지를 우선 보존하고, 없거나 스톡 이미지인 경우에만 수집 이미지로 보강합니다.
      const updatedImageUrl = (() => {
        if (matched.imageUrl && !isLikelyStockImage(matched.imageUrl)) return matched.imageUrl;
        if (scraped.imageUrl && !isLikelyStockImage(scraped.imageUrl)) return scraped.imageUrl;
        return null;
      })();
      const updatedOfficialUrl =
        normalizeUrl(matched.officialUrl) || normalizeUrl(scraped.officialUrl) || null;
      const updatedAddress = matched.address || scraped.address || null;
      const fallbackCoords = resolveKoreaCoordinates(matched.region, updatedAddress);
      const updatedLatitude =
        matched.latitude ?? scraped.latitude ?? fallbackCoords?.latitude ?? null;
      const updatedLongitude =
        matched.longitude ?? scraped.longitude ?? fallbackCoords?.longitude ?? null;

      const updatedParking = matched.hasParking || scraped.hasParking;
      const updatedShuttle = matched.hasShuttle || scraped.hasShuttle;
      const updatedPet = matched.isPetFriendly || scraped.isPetFriendly;
      const updatedChild = matched.isChildFriendly || scraped.isChildFriendly;

      const normalizedScrapedSourceUrl = getStorageSourceUrl(scraped);
      const sourceExists = normalizedScrapedSourceUrl
        ? matched.sources.some((s) => normalizeUrl(s.url) === normalizedScrapedSourceUrl)
        : false;

      const prospectiveSources = [
        ...matched.sources,
        ...(normalizedScrapedSourceUrl && !sourceExists
          ? [
              {
                type: scraped.sourceType,
                url: normalizedScrapedSourceUrl,
              },
            ]
          : []),
      ];

      const uniqueSourceTypes = Array.from(new Set(prospectiveSources.map((s) => s.type)));
      const creditableSourceCount = prospectiveSources.filter((source) =>
        isSpecificSourceUrl(source.url),
      ).length;

      const trustScoreInput = buildTrustScoreInput(
        {
          ...scraped,
          startDate: matched.startDate,
          endDate: matched.endDate,
          description: updatedDescription || undefined,
          officialUrl: updatedOfficialUrl || undefined,
          address: updatedAddress || undefined,
          imageUrl: updatedImageUrl || undefined,
          hasParking: updatedParking,
          hasShuttle: updatedShuttle,
          isPetFriendly: updatedPet,
          isChildFriendly: updatedChild,
        },
        uniqueSourceTypes,
        creditableSourceCount,
      );
      trustScoreInput.hasUsableSourceUrl = creditableSourceCount > 0;
      const calculatedScore = calculateTrustScore(trustScoreInput);

      const oldScore = matched.trustScore;
      // 이미 승인(VERIFIED)된 축제는 관리자가 조정한 점수가 병합으로 인해 하락하지 않도록 보존합니다.
      const newScore =
        matched.status === "VERIFIED"
          ? Math.max(oldScore, calculatedScore)
          : calculatedScore;
      let newStatus = matched.status;

      if (newScore >= 70 && matched.status === "NEEDS_REVIEW") {
        newStatus = "VERIFIED";
        report.details.push(
          `[자동 승인 승격] "${matched.name}" (신뢰도 점수: ${oldScore}점 -> ${newScore}점, 자동 공개)`,
        );
      } else {
        report.details.push(
          `[데이터 병합] "${matched.name}" (신뢰도 점수: ${oldScore}점 -> ${newScore}점)`,
        );
      }

      const createdSource = await db.$transaction(async (tx) => {
        const addedSource =
          normalizedScrapedSourceUrl && !sourceExists
            ? await tx.festivalSource.create({
                data: {
                  festivalId: matched.id,
                  name: scraped.sourceName,
                  url: normalizedScrapedSourceUrl,
                  type: scraped.sourceType,
                },
              })
            : null;

        await tx.festival.update({
          where: { id: matched.id },
          data: {
            description: updatedDescription,
            address: updatedAddress,
            latitude: updatedLatitude,
            longitude: updatedLongitude,
            imageUrl: updatedImageUrl,
            officialUrl: updatedOfficialUrl,
            hasParking: updatedParking,
            hasShuttle: updatedShuttle,
            isPetFriendly: updatedPet,
            isChildFriendly: updatedChild,
            trustScore: newScore,
            status: newStatus,
          },
        });

        return addedSource;
      });

      if (createdSource) {
        matched.sources.push(createdSource);
      }

      Object.assign(matched, {
        description: updatedDescription,
        address: updatedAddress,
        latitude: updatedLatitude,
        longitude: updatedLongitude,
        imageUrl: updatedImageUrl,
        officialUrl: updatedOfficialUrl,
        hasParking: updatedParking,
        hasShuttle: updatedShuttle,
        isPetFriendly: updatedPet,
        isChildFriendly: updatedChild,
        trustScore: newScore,
        status: newStatus,
      });

      report.mergedCount++;
    } else {
      const normalizedScrapedSourceUrl = getStorageSourceUrl(scraped);
      const initialSourceTypes = [scraped.sourceType];
      const trustScore = calculateTrustScore(
        buildTrustScoreInput(
          scraped,
          initialSourceTypes,
          normalizedScrapedSourceUrl && isSpecificSourceUrl(normalizedScrapedSourceUrl) ? 1 : 0,
        ),
      );

      const status = trustScore >= 70 ? "VERIFIED" : "NEEDS_REVIEW";

      if (status === "VERIFIED") {
        report.createdVerifiedCount++;
        report.details.push(
          `[자율 검증 승인] 신규 축제 "${scraped.name}" 자동 등록 (점수: ${trustScore}점, 즉시 공개)`,
        );
      } else {
        report.createdReviewCount++;
        report.details.push(
          `[검수 보류 등록] 신규 축제 "${scraped.name}" 등록 (점수: ${trustScore}점, 관리자 검토 대기)`,
        );
      }

      const createdFestival = await db.$transaction(async (tx) => {
        const fest = await tx.festival.create({
          data: {
            name: scraped.name,
            description: scraped.description || null,
            region: scraped.region,
            address: scraped.address || null,
            latitude: scraped.latitude ?? null,
            longitude: scraped.longitude ?? null,
            startDate: scraped.startDate,
            endDate: scraped.endDate,
            category: scraped.category,
            officialUrl: scraped.officialUrl || null,
            imageUrl: scraped.imageUrl || null,
            hasParking: scraped.hasParking,
            hasShuttle: scraped.hasShuttle,
            isPetFriendly: scraped.isPetFriendly,
            isChildFriendly: scraped.isChildFriendly,
            trustScore,
            status,
          },
        });

        const source = normalizedScrapedSourceUrl
          ? await tx.festivalSource.create({
              data: {
                festivalId: fest.id,
                name: scraped.sourceName,
                url: normalizedScrapedSourceUrl,
                type: scraped.sourceType,
              },
            })
          : null;

        return { fest, source };
      });

      existingFestivals.push({
        ...createdFestival.fest,
        sources: createdFestival.source ? [createdFestival.source] : [],
      });
    }
  }

  console.log("[SyncEngine] 동기화 작업 완료", report);
  return report;
}
