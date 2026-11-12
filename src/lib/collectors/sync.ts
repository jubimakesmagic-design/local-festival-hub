// src/lib/collectors/sync.ts
import { db, isDatabaseWritable } from "../db";
import { calculateTrustScore } from "../trust-score";
import { VisitKoreaCollector } from "./visitKoreaCollector";
import { NewsCollector } from "./newsCollector";
import { LocalGovernmentCollector } from "./localGovernmentCollector";
import { UserSubmissionCollector } from "./userSubmissionCollector";
import { CollectedFestival } from "./types";
import {
  isLikelyStockImage,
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

export interface SyncReport {
  collectedCount: number;
  skippedCount: number;
  mergedCount: number;
  createdVerifiedCount: number;
  createdReviewCount: number;
  details: string[];
}

type ExistingFestival = Festival & {
  sources: FestivalSource[];
};

function isDuplicate(scraped: CollectedFestival, existing: ExistingFestival): boolean {
  const sourceUrl = normalizeUrl(scraped.sourceUrl);
  if (
    sourceUrl &&
    isSpecificSourceUrl(sourceUrl) &&
    existing.sources.some((source) => normalizeUrl(source.url) === sourceUrl)
  ) {
    return true;
  }

  const nameScore = getNameSimilarity(scraped.name, existing.name);
  const regionMatches = hasRegionOverlap(scraped.region, existing.region);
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

function isSpecificSourceUrl(url: string) {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/\/+$/, "");

    if (parsed.hostname === "korean.visitkorea.or.kr" && path === "/main/fes_main.do") {
      return false;
    }

    return path.length > 1 || parsed.searchParams.size > 0;
  } catch {
    return false;
  }
}

function getStorageSourceUrl(festival: CollectedFestival) {
  const sourceUrl = normalizeUrl(festival.sourceUrl);
  if (sourceUrl && isSpecificSourceUrl(sourceUrl)) return sourceUrl;

  return normalizeUrl(festival.officialUrl) || sourceUrl;
}

function normalizeNameForMatch(value: string) {
  return value
    .toLowerCase()
    .replace(/20\d{2}/g, "")
    .replace(/제\s*\d+\s*회/g, "")
    .replace(/[()[\]{}'"]/g, "")
    .replace(/[·ㆍ]/g, "")
    .replace(/\s+/g, "")
    .replace(/축제|페스티벌|문화제|대축제|박람회|행사/g, "");
}

function getNameSimilarity(a: string, b: string) {
  const left = normalizeNameForMatch(a);
  const right = normalizeNameForMatch(b);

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

function hasRegionOverlap(left: string, right: string) {
  const normalizedLeft = normalizeRegion(left);
  const normalizedRight = normalizeRegion(right);

  if (normalizedLeft === "전국" || normalizedRight === "전국") return false;
  return normalizedLeft.includes(normalizedRight) || normalizedRight.includes(normalizedLeft);
}

function datesOverlapOrNear(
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

  console.log("[SyncEngine] 자율 수집 및 교차 검증 배치 엔진을 기동합니다.");

  const report: SyncReport = {
    collectedCount: 0,
    skippedCount: 0,
    mergedCount: 0,
    createdVerifiedCount: 0,
    createdReviewCount: 0,
    details: [],
  };

  const collectors = [
    new VisitKoreaCollector(),
    new NewsCollector(),
    new LocalGovernmentCollector(),
    new UserSubmissionCollector(),
  ];

  const collectedBySource = await Promise.all(
    collectors.map(async (collector) => {
      try {
        const data = await collector.collect({});
        console.log(`[SyncEngine] [${collector.sourceName}] 수집 성공 - ${data.length}건`);
        return data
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
        console.error(`[SyncEngine] [${collector.sourceName}] 수집 중 에러 발생:`, error);
        report.details.push(`[수집 에러] ${collector.sourceName} 호출 실패`);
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
    const matched = existingFestivals.find((existing) => isDuplicate(scraped, existing));

    if (matched) {
      const updatedDescription = matched.description || scraped.description || null;
      const updatedImageUrl = (() => {
        if (scraped.imageUrl && !isLikelyStockImage(scraped.imageUrl)) return scraped.imageUrl;
        if (matched.imageUrl && !isLikelyStockImage(matched.imageUrl)) return matched.imageUrl;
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
      if (normalizedScrapedSourceUrl && !sourceExists) {
        const createdSource = await db.festivalSource.create({
          data: {
            festivalId: matched.id,
            name: scraped.sourceName,
            url: normalizedScrapedSourceUrl,
            type: scraped.sourceType,
          },
        });
        matched.sources.push(createdSource);
      }

      const uniqueSourceTypes = Array.from(new Set(matched.sources.map((s) => s.type)));
      const creditableSourceCount = matched.sources.filter((source) => {
        const url = normalizeUrl(source.url);
        return !!url && isSpecificSourceUrl(url);
      }).length;
      const trustScoreInput = buildTrustScoreInput(
        {
          ...scraped,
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

      await db.festival.update({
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
