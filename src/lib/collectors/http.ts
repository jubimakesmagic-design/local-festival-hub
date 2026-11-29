// src/lib/collectors/http.ts
import type { FestivalCategory } from "./types";
import { getFestivalNow, parseKoreaDateInput } from "@/lib/dates";

export function encodeDataGoKrKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  // 공공데이터포털 Encoding 키는 이미 % 인코딩이 포함되어 있으므로 이중 인코딩을 방지합니다.
  return /%[0-9a-fA-F]{2}/.test(trimmed) ? trimmed : encodeURIComponent(trimmed);
}

export async function fetchWithRetry(
  url: string,
  init: RequestInit = {},
  options: { timeoutMs?: number; retries?: number; retryDelayMs?: number } = {},
): Promise<Response> {
  const { timeoutMs = 8000, retries = 2, retryDelayMs = 400 } = options;
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });

      // 인증/요청 오류(4xx, 단 429 제외)는 재시도하지 않고 즉시 반환
      if (response.ok || (response.status >= 400 && response.status < 500 && response.status !== 429)) {
        return response;
      }

      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs * (attempt + 1)));
        continue;
      }

      return response;
    } catch (error) {
      lastError = error;
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs * (attempt + 1)));
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error("외부 공공 API 네트워크 요청 실패");
}

export async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const results: R[] = new Array(items.length);
  let index = 0;

  async function runNext() {
    while (index < items.length) {
      const current = index++;
      results[current] = await worker(items[current]);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => runNext());
  await Promise.all(workers);
  return results;
}

/**
 * 공공데이터포털(data.go.kr) 게이트웨이가 반환하는 JSON/XML 오류 본문에서 원인을 추출합니다.
 */
export function extractDataGoKrError(rawText: string): string | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  // JSON OpenAPI_ServiceResponse 형식
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as {
        OpenAPI_ServiceResponse?: {
          cmmMsgHeader?: {
            errMsg?: string;
            returnAuthMsg?: string;
            returnReasonCode?: string;
          };
        };
      };
      const header = parsed?.OpenAPI_ServiceResponse?.cmmMsgHeader;
      if (header) {
        const code = header.returnReasonCode || "";
        const msg = header.returnAuthMsg || header.errMsg || "인증 또는 서비스 오류";
        return `공공데이터포털 오류${code ? ` (코드 ${code})` : ""}: ${msg}`;
      }
    } catch {
      // fall through
    }
  }

  // XML OpenAPI_ServiceResponse 형식
  if (trimmed.includes("OpenAPI_ServiceResponse") || trimmed.includes("returnReasonCode")) {
    const code = trimmed.match(/<returnReasonCode>([^<]+)<\/returnReasonCode>/)?.[1]?.trim();
    const authMsg = trimmed.match(/<returnAuthMsg>([^<]+)<\/returnAuthMsg>/)?.[1]?.trim();
    const errMsg = trimmed.match(/<errMsg>([^<]+)<\/errMsg>/)?.[1]?.trim();
    if (code || authMsg || errMsg) {
      return `공공데이터포털 오류${code ? ` (코드 ${code})` : ""}: ${authMsg || errMsg}`;
    }
  }

  return null;
}

export function inferFestivalCategory(
  title: string,
  rawCategory?: string | null,
  description?: string | null,
): FestivalCategory {
  const combined = `${title} ${rawCategory || ""} ${description || ""}`.toLowerCase();

  if (
    /음악|록|락|재즈|버스킹|콘서트|밴드|국악|\bdj\b|뮤직|합창|오케스트라|클래식|페스티벌.*음악/.test(
      combined,
    )
  ) {
    return "MUSIC";
  }

  if (
    /푸드|음식|미식|먹거리|홍어|한우|인삼|송어|산천어|새조개|산나물|대게|곶감|장단콩|빵|김치|치맥|맥주|와인|막걸리|커피|딸기|사과|복숭아|수박|포도|전복|방어|젓갈|장류|야시장|농특산물|수산물/.test(
      combined,
    )
  ) {
    return "FOOD";
  }

  if (
    /도자기|공예|미술|아트|전시|별빛|빛축제|빛거리|빛초롱|일루미네이션|트리|미디어아트|비엔날레|조각|마임|인형극|영화제|사진|디자인/.test(
      combined,
    )
  ) {
    return "ART";
  }

  if (
    /꽃|벚꽃|매화|산수유|유채|장미|철쭉|수국|연꽃|튤립|해바라기|국화|단풍|갈대|억새|자연|생태|반딧불|나비|눈꽃|눈축제|얼음|빙어|습지|정원|숲/.test(
      combined,
    )
  ) {
    return "NATURE";
  }

  if (
    /문화|역사|전통|단오|해맞이|일출|민속|유등|탈춤|한방|궁중|백제|신라|가야|조선|한옥|한지|모시|향교|서원|시민화합|한마당|거리축제/.test(
      combined,
    )
  ) {
    return "CULTURE";
  }

  return "OTHER";
}

/**
 * 과거 오래된 아카이브(예: 2018년 종료 데이터 또는 수개월 전 종료 축제)가 대량 유입되는 것을 방지하고
 * 최근 14일 이내 종료 ~ 향후 2년 이내 개최 예정 축제만 수집 대상으로 선별합니다.
 */
export function isRelevantFestivalWindow(
  startDate: Date,
  endDate: Date,
  referenceNow: Date = getFestivalNow(),
): boolean {
  const fourteenDaysMs = 14 * 24 * 60 * 60 * 1000;
  const twoYearsMs = 730 * 24 * 60 * 60 * 1000;

  const minEndMs = referenceNow.getTime() - fourteenDaysMs;
  const maxStartMs = referenceNow.getTime() + twoYearsMs;

  return endDate.getTime() >= minEndMs && startDate.getTime() <= maxStartMs;
}

/**
 * 부산축제정보서비스 등 자유 텍스트 날짜 표기에서 시작/종료일을 추출합니다.
 * 예: "2026.11.14", "2026.10.03 ~ 2026.10.18", "2026년 10월 3일 ~ 10월 18일"
 */
export function extractKoreanDateRangeFromText(
  text?: string | null,
): { startDate: Date; endDate: Date } | null {
  if (!text) return null;
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return null;

  // 1. YYYY.MM.DD ~ YYYY.MM.DD 또는 YYYY-MM-DD ~ MM-DD 패턴
  const fullDates = Array.from(
    normalized.matchAll(/(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*일?/g),
  );

  if (fullDates.length >= 2) {
    const first = fullDates[0];
    const last = fullDates[fullDates.length - 1];
    const startDate = parseKoreaDateInput(`${first[1]}-${first[2]}-${first[3]}`, false);
    const endDate = parseKoreaDateInput(`${last[1]}-${last[2]}-${last[3]}`, true);
    if (startDate && endDate) {
      return startDate <= endDate ? { startDate, endDate } : { startDate: endDate, endDate: startDate };
    }
  }

  if (fullDates.length === 1) {
    const first = fullDates[0];
    const baseYear = Number(first[1]);
    const startDate = parseKoreaDateInput(`${first[1]}-${first[2]}-${first[3]}`, false);
    if (!startDate) return null;

    // 뒤쪽에 "~ MM.DD" 또는 "~ MM월 DD일" 형태가 있는지 확인
    const afterFirst = normalized.slice((first.index ?? 0) + first[0].length);
    const shortEndMatch = afterFirst.match(
      /[~\-–]\s*(?:(\d{1,2})\s*[.\-/월]\s*)?(\d{1,2})\s*일?/,
    );
    if (shortEndMatch) {
      const endMonth = shortEndMatch[1] ? Number(shortEndMatch[1]) : Number(first[2]);
      const endDay = Number(shortEndMatch[2]);
      const endYear = endMonth < Number(first[2]) ? baseYear + 1 : baseYear;
      const endDate = parseKoreaDateInput(`${endYear}-${endMonth}-${endDay}`, true);
      if (endDate) {
        return { startDate, endDate };
      }
    }

    const sameDayEnd = parseKoreaDateInput(`${first[1]}-${first[2]}-${first[3]}`, true);
    return sameDayEnd ? { startDate, endDate: sameDayEnd } : null;
  }

  return null;
}

export function isFestivalLikeEvent(title: string, categoryText?: string | null): boolean {
  const combined = `${title} ${categoryText || ""}`;
  return /축제|페스티벌|페스타|문화제|대축제|축전|박람회|장터|야시장|불꽃|해맞이|일출|한마당|빛거리|트리|카니발|마라톤|걷기대회|플리마켓|비엔날레/i.test(
    combined,
  );
}
