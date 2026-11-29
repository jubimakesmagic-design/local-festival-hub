// src/lib/collectors/sync.ts
import { db, isDatabaseWritable } from "../db";
import { calculateTrustScore } from "../trust-score";
import { VisitKoreaCollector } from "./visitKoreaCollector";
import { StandardFestivalCollector } from "./standardFestivalCollector";
import { KcisaCultureCollector } from "./kcisaCultureCollector";
import { SeoulOpenApiCollector } from "./seoulOpenApiCollector";
import { GyeonggiOpenApiCollector } from "./gyeonggiOpenApiCollector";
import { BusanFestivalCollector } from "./busanFestivalCollector";
import { NewsCollector } from "./newsCollector";
import { LocalGovernmentCollector } from "./localGovernmentCollector";
import { UserSubmissionCollector } from "./userSubmissionCollector";
import {
  CollectedFestival,
  CollectorRunMode,
  FestivalCollector,
  FestivalSourceType,
} from "./types";
import {
  isLikelyStockImage,
  isSpecificSourceUrl,
  isUsableUrl,
  normalizeCollectedFestival,
  normalizeRegion,
  normalizeUrl,
  toCompactTitleKey,
} from "./quality";
import { getFestivalNow, isValidDate, normalizeDateRange } from "@/lib/dates";
import { isValidKoreaCoordinate, resolveKoreaCoordinates } from "@/lib/korea-coords";
import { Festival, FestivalProgram, FestivalSource } from "@prisma/client";

export type ScrapedFestival = CollectedFestival & {
  sourceType: FestivalSourceType;
};

export interface CollectorStatusSummary {
  id: string;
  sourceName: string;
  sourceType: FestivalSourceType;
  mode: CollectorRunMode | "error";
  count: number;
  message?: string;
}

export interface SyncReport {
  collectedCount: number;
  skippedCount: number;
  mergedCount: number;
  createdVerifiedCount: number;
  createdReviewCount: number;
  durationMs: number;
  collectorStatuses: CollectorStatusSummary[];
  details: string[];
}

export interface SyncFestivalsOptions {
  trigger?: "manual" | "cron" | "cli";
  collectors?: FestivalCollector[];
  persistRunLog?: boolean;
}

type ExistingFestival = Festival & {
  sources: FestivalSource[];
  programs: FestivalProgram[];
};

const PROVINCE_PREFIX_RE =
  /^(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)/;

let activeSyncPromise: Promise<SyncReport> | null = null;

export function createDefaultCollectors(): FestivalCollector[] {
  return [
    // 1순위: 전국·광역 공식 공공데이터 OpenAPI (6종)
    new VisitKoreaCollector(),
    new StandardFestivalCollector(),
    new KcisaCultureCollector(),
    new SeoulOpenApiCollector(),
    new GyeonggiOpenApiCollector(),
    new BusanFestivalCollector(),
    // 2순위: 선택적 보도자료·지역 뉴스 RSS + Gemini 보조 추출 (GEMINI_API_KEY 설정 시)
    new LocalGovernmentCollector(),
    new NewsCollector(),
    // 3순위: 관리자 승인 사용자 제보
    new UserSubmissionCollector(),
  ];
}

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

function extractDistrictStem(region: string): string | null {
  const parts = normalizeRegion(region).split(" ");
  if (parts.length < 2) return null;
  const stem = parts[1].replace(/[시군구]$/, "");
  return stem.length >= 2 ? stem : null;
}

function stripDistrictStem(normalizedName: string, stem: string): string {
  if (!stem) return normalizedName;
  const stripped = normalizedName.replace(new RegExp(stem, "g"), "");
  return stripped.length >= 2 ? stripped : normalizedName;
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

export function getNameSimilarity(
  a: string,
  b: string,
  sameRegion = false,
  sharedDistrictStem?: string | null,
) {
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

  if (sharedDistrictStem) {
    // 같은 시군구 내에서는 "함평 겨울빛축제"↔"겨울빛축제", "임실 산타축제"↔"산타축제"처럼 시군구명 유무 차이를 보정합니다.
    const districtStrippedScore = computeRawSimilarity(
      stripDistrictStem(left, sharedDistrictStem),
      stripDistrictStem(right, sharedDistrictStem),
    );
    score = Math.max(score, districtStrippedScore);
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
  const regionMatches = hasRegionOverlap(scraped.region, existing.region);
  const normalizedScrapedRegion = normalizeRegion(scraped.region);
  const normalizedExistingRegion = normalizeRegion(existing.region);
  const sameDistrict =
    normalizedScrapedRegion === normalizedExistingRegion &&
    normalizedScrapedRegion.includes(" ");
  const sharedDistrictStem = sameDistrict ? extractDistrictStem(normalizedScrapedRegion) : null;

  const nameScore = getNameSimilarity(
    scraped.name,
    existing.name,
    regionMatches,
    sharedDistrictStem,
  );
  const datesMatch = datesOverlapOrNear(
    scraped.startDate,
    scraped.endDate,
    existing.startDate,
    existing.endDate,
  );

  // 지자체 관광 포털 URL(/tour/index.do 등)을 여러 계절 축제가 공유하는 경우가 많아
  // URL이 같더라도 기간이 겹치거나 인접하고(datesMatch) 이름/지역 정합성이 맞을 때만 동일 축제로 병합합니다.
  const sourceUrl = normalizeUrl(scraped.sourceUrl);
  if (
    sourceUrl &&
    isSpecificSourceUrl(sourceUrl) &&
    datesMatch &&
    (nameScore >= 0.45 || regionMatches) &&
    existing.sources.some((source) => normalizeUrl(source.url) === sourceUrl)
  ) {
    return true;
  }

  if (nameScore >= 0.82 && datesMatch) return true;
  if (nameScore >= 0.68 && regionMatches && datesMatch) return true;

  // 같은 시군구 + 같은 기간에서 핵심 명칭(4자 이상)이 포함되는 경우(예: "얼음나라화천 산천어축제" ↔ "2027 화천산천어축제") 병합
  if (sameDistrict && datesMatch) {
    const left = normalizeNameForMatch(scraped.name);
    const right = normalizeNameForMatch(existing.name);
    const minLen = Math.min(left.length, right.length);
    if (minLen >= 4 && (left.includes(right) || right.includes(left))) {
      return true;
    }
  }

  return false;
}

function isCoarseFallbackCoord(
  region: string,
  latitude: number | null,
  longitude: number | null,
): boolean {
  if (latitude === null || longitude === null) return true;
  const fallback = resolveKoreaCoordinates(region, null);
  if (!fallback) return false;
  return (
    Math.abs(fallback.latitude - latitude) < 1e-5 &&
    Math.abs(fallback.longitude - longitude) < 1e-5
  );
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

  const hasExact =
    Boolean(normalized.hasExactCoords) &&
    isValidKoreaCoordinate(normalized.latitude, normalized.longitude);

  const resolvedCoords = isValidKoreaCoordinate(normalized.latitude, normalized.longitude)
    ? { latitude: normalized.latitude!, longitude: normalized.longitude! }
    : resolveKoreaCoordinates(normalized.region, normalized.address);

  return {
    item: {
      ...normalized,
      latitude: resolvedCoords?.latitude,
      longitude: resolvedCoords?.longitude,
      hasExactCoords: hasExact,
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

export async function syncFestivals(options: SyncFestivalsOptions = {}): Promise<SyncReport> {
  if (!isDatabaseWritable()) {
    throw new Error("현재 읽기 전용 데이터베이스 환경이므로 동기화 결과를 저장할 수 없습니다.");
  }

  // 커스텀 수집기(테스트용)가 아닌 일반 실행에서는 동시 실행 락을 공유합니다.
  if (!options.collectors && activeSyncPromise) {
    return activeSyncPromise;
  }

  const promise = runSyncFestivalsInternal(options);
  if (!options.collectors) {
    activeSyncPromise = promise.finally(() => {
      activeSyncPromise = null;
    });
    return activeSyncPromise;
  }

  return promise;
}

async function runSyncFestivalsInternal(options: SyncFestivalsOptions): Promise<SyncReport> {
  const startedAt = Date.now();
  const trigger = options.trigger || "manual";
  const persistRunLog = options.persistRunLog ?? true;

  console.log(`[SyncEngine] 다중 공공 API 수집 및 교차 검증 엔진 시작 (trigger=${trigger})`);

  const report: SyncReport = {
    collectedCount: 0,
    skippedCount: 0,
    mergedCount: 0,
    createdVerifiedCount: 0,
    createdReviewCount: 0,
    durationMs: 0,
    collectorStatuses: [],
    details: [],
  };

  const collectors = options.collectors || createDefaultCollectors();
  const syncNow = getFestivalNow();

  // 기존 DB 축제를 먼저 조회해, 이미 상세 정보(공식 URL + 설명 + 프로그램)가 채워진 축제는
  // 반복 동기화 시 TourAPI 상세 API를 중복 호출하지 않도록 skipDetailNames로 전달합니다.
  const existingFestivals = await db.festival.findMany({
    include: {
      sources: true,
      programs: true,
    },
  });

  const skipDetailNames = new Set<string>();
  for (const fest of existingFestivals) {
    if (fest.officialUrl && fest.description && fest.programs.length > 0) {
      const key = toCompactTitleKey(fest.name);
      if (key) skipDetailNames.add(key);
    }
  }

  const collectParams = { skipDetailNames };

  const collectedBySource = await Promise.all(
    collectors.map(async (collector) => {
      try {
        const runResult = collector.collectWithStatus
          ? await collector.collectWithStatus(collectParams)
          : { items: await collector.collect(collectParams), mode: "live" as const };

        report.collectorStatuses.push({
          id: collector.id,
          sourceName: collector.sourceName,
          sourceType: collector.sourceType,
          mode: runResult.mode,
          count: runResult.items.length,
          message: runResult.notice,
        });

        if (runResult.mode === "unconfigured") {
          report.details.push(
            `[키 미설정] ${collector.sourceName} — ${runResult.notice || "환경변수 미설정"}`,
          );
          return [];
        }

        if (runResult.mode === "fallback") {
          report.details.push(
            `[폴백 모드] ${collector.sourceName} — ${runResult.notice || "내장 데이터셋 사용"} (${runResult.items.length}건)`,
          );
        } else if (runResult.notice) {
          report.details.push(`[실시간 수집] ${collector.sourceName} — ${runResult.notice}`);
        }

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
          id: collector.id,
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
    report.details.push("수집된 신규·갱신 축제 데이터가 없습니다. 연동 키 설정 상태를 확인해주세요.");
    report.durationMs = Date.now() - startedAt;
    if (persistRunLog) {
      await saveSyncRunLog(trigger, report);
    }
    return report;
  }

  for (const scraped of allCollected) {
    const matched = existingFestivals.find((existing) => isDuplicateFestival(scraped, existing));

    if (matched) {
      const updatedDescription =
        matched.description && matched.description.length >= (scraped.description?.length || 0)
          ? matched.description
          : scraped.description || matched.description || null;

      const updatedImageUrl = (() => {
        const existingValid = matched.imageUrl && !isLikelyStockImage(matched.imageUrl);
        const scrapedValid = scraped.imageUrl && !isLikelyStockImage(scraped.imageUrl);
        // 기존 이미지가 http://이고 새 이미지가 https://이면 혼합 콘텐츠 방지를 위해 HTTPS로 업그레이드합니다.
        if (
          existingValid &&
          scrapedValid &&
          matched.imageUrl!.startsWith("http://") &&
          scraped.imageUrl!.startsWith("https://")
        ) {
          return scraped.imageUrl!;
        }
        if (existingValid) return matched.imageUrl!;
        if (scrapedValid) return scraped.imageUrl!;
        return null;
      })();

      const updatedOfficialUrl =
        normalizeUrl(matched.officialUrl) || normalizeUrl(scraped.officialUrl) || null;
      const updatedAddress = matched.address || scraped.address || null;
      const fallbackCoords = resolveKoreaCoordinates(matched.region, updatedAddress);

      // 기존 좌표가 없거나 시군구 중심 폴백 좌표인 경우, 공공 API가 제공한 행사장 실좌표로 업그레이드합니다.
      const shouldUpgradeToExactCoords =
        Boolean(scraped.hasExactCoords) &&
        isValidKoreaCoordinate(scraped.latitude, scraped.longitude) &&
        isCoarseFallbackCoord(matched.region, matched.latitude, matched.longitude);

      const updatedLatitude = shouldUpgradeToExactCoords
        ? scraped.latitude!
        : matched.latitude ?? scraped.latitude ?? fallbackCoords?.latitude ?? null;
      const updatedLongitude = shouldUpgradeToExactCoords
        ? scraped.longitude!
        : matched.longitude ?? scraped.longitude ?? fallbackCoords?.longitude ?? null;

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
          ? [{ type: scraped.sourceType, url: normalizedScrapedSourceUrl }]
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
      const newScore =
        matched.status === "VERIFIED"
          ? Math.max(oldScore, calculatedScore)
          : calculatedScore;
      let newStatus = matched.status;

      if (newScore >= 70 && matched.status === "NEEDS_REVIEW") {
        newStatus = "VERIFIED";
        report.details.push(
          `[자동 승인 승격] "${matched.name}" (${oldScore}점 → ${newScore}점, 자동 공개)`,
        );
      } else {
        const upgradeNote = shouldUpgradeToExactCoords ? ", 실좌표 업그레이드" : "";
        report.details.push(
          `[교차 병합] "${matched.name}" (${oldScore}점 → ${newScore}점${upgradeNote})`,
        );
      }

      const newProgramsToInsert =
        matched.programs.length === 0 && scraped.programs && scraped.programs.length > 0
          ? scraped.programs
          : [];

      const { addedSource, addedPrograms } = await db.$transaction(async (tx) => {
        const createdSrc =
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

        const createdProgs: FestivalProgram[] = [];
        for (const prog of newProgramsToInsert) {
          createdProgs.push(
            await tx.festivalProgram.create({
              data: {
                festivalId: matched.id,
                name: prog.name,
                time: prog.time || null,
                content: prog.content || null,
              },
            }),
          );
        }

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

        return { addedSource: createdSrc, addedPrograms: createdProgs };
      });

      if (addedSource) {
        matched.sources.push(addedSource);
      }
      if (addedPrograms.length > 0) {
        matched.programs.push(...addedPrograms);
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

      // 이미 종료된 축제가 검토 보류(NEEDS_REVIEW)로 쌓여 관리자 검토함을 오염시키지 않도록 건너뜁니다.
      if (status === "NEEDS_REVIEW" && scraped.endDate.getTime() < syncNow.getTime()) {
        report.skippedCount++;
        continue;
      }

      if (status === "VERIFIED") {
        report.createdVerifiedCount++;
        report.details.push(
          `[신규 공개] "${scraped.name}" (${scraped.region}, ${trustScore}점, ${scraped.sourceName})`,
        );
      } else {
        report.createdReviewCount++;
        report.details.push(
          `[검토 보류] "${scraped.name}" (${scraped.region}, ${trustScore}점, ${scraped.sourceName})`,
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

        const programs: FestivalProgram[] = [];
        if (scraped.programs && scraped.programs.length > 0) {
          for (const prog of scraped.programs) {
            programs.push(
              await tx.festivalProgram.create({
                data: {
                  festivalId: fest.id,
                  name: prog.name,
                  time: prog.time || null,
                  content: prog.content || null,
                },
              }),
            );
          }
        }

        return { fest, source, programs };
      });

      existingFestivals.push({
        ...createdFestival.fest,
        sources: createdFestival.source ? [createdFestival.source] : [],
        programs: createdFestival.programs,
      });
    }
  }

  report.durationMs = Date.now() - startedAt;
  if (persistRunLog) {
    await saveSyncRunLog(trigger, report);
  }

  console.log("[SyncEngine] 동기화 작업 완료", {
    collectedCount: report.collectedCount,
    mergedCount: report.mergedCount,
    createdVerifiedCount: report.createdVerifiedCount,
    createdReviewCount: report.createdReviewCount,
    durationMs: report.durationMs,
  });
  return report;
}

async function saveSyncRunLog(trigger: string, report: SyncReport) {
  try {
    const errorCount = report.collectorStatuses.filter((s) => s.mode === "error").length;
    await db.syncRun.create({
      data: {
        trigger,
        collectedCount: report.collectedCount,
        skippedCount: report.skippedCount,
        mergedCount: report.mergedCount,
        createdVerifiedCount: report.createdVerifiedCount,
        createdReviewCount: report.createdReviewCount,
        errorCount,
        durationMs: report.durationMs,
        statusesJson: JSON.stringify(report.collectorStatuses),
      },
    });
  } catch (error) {
    console.error("[SyncEngine] SyncRun 로그 기록 실패:", error);
  }
}
