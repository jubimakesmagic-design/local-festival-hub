// src/lib/collectors/standardFestivalCollector.ts
// 행정안전부·전국 226개 기초지자체 공공데이터포털 '전국문화축제표준데이터' OpenAPI 수집기
import {
  CollectedFestival,
  CollectParams,
  CollectorRunResult,
  FestivalCollector,
} from "./types";
import { getStandardFestivalApiKey } from "./config";
import {
  encodeDataGoKrKey,
  extractDataGoKrError,
  fetchWithRetry,
  inferFestivalCategory,
  isRelevantFestivalWindow,
  mapWithConcurrency,
} from "./http";
import { normalizeCollectedFestival, normalizeRegion, stripHtml } from "./quality";
import { detectAffirmativeFeature } from "./visitKoreaCollector";
import { getFestivalNow, parseKoreaDateInput } from "@/lib/dates";
import { isValidKoreaCoordinate, resolveKoreaCoordinates } from "@/lib/korea-coords";

export interface StandardFestivalItem {
  fstvlNm?: string;
  opar?: string;
  fstvlStartDate?: string;
  fstvlEndDate?: string;
  fstvlStrdt?: string;
  fstvlEnddt?: string;
  fstvlCo?: string;
  mnnstNm?: string;
  auspcInsttNm?: string;
  suprtInsttNm?: string;
  phoneNumber?: string;
  telno?: string;
  homepageUrl?: string;
  relateInfo?: string;
  rdnmadr?: string;
  lnmadr?: string;
  latitude?: string | number;
  longitude?: string | number;
  referenceDate?: string;
  insttNm?: string;
}

const ENDPOINT = "https://api.data.go.kr/openapi/tn_pubr_public_cltur_fstvl_api";
const PAGE_SIZE = 100;
const MAX_PAGES = 20;

function cleanPlusDelimiter(value?: string): string | undefined {
  const cleaned = stripHtml(value);
  if (!cleaned) return undefined;
  return cleaned.replace(/\s*\+\s*/g, ", ");
}

export function parseStandardFestivalPageResponse(rawText: string): {
  items: StandardFestivalItem[];
  totalCount: number;
} {
  const gatewayError = extractDataGoKrError(rawText);
  if (gatewayError) {
    throw new Error(gatewayError);
  }

  type Envelope = {
    header?: { resultCode?: string; resultMsg?: string };
    body?: {
      totalCount?: number | string;
      items?: StandardFestivalItem[] | { item?: StandardFestivalItem | StandardFestivalItem[] };
    };
  };

  let data: Envelope & { response?: Envelope };

  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error("전국문화축제표준데이터 API가 유효한 JSON을 반환하지 않았습니다.");
  }

  // 실제 api.data.go.kr 표준데이터 응답은 최상위 { header, body } 형태와 { response: { header, body } } 형태 모두 존재합니다.
  const envelope: Envelope = data.response ?? data;
  const resultCode = envelope?.header?.resultCode;
  if (resultCode && resultCode !== "00" && resultCode !== "0000" && resultCode !== "03") {
    throw new Error(
      `전국문화축제표준데이터 오류 (${resultCode}): ${envelope?.header?.resultMsg || "알 수 없는 오류"}`,
    );
  }

  const body = envelope?.body;
  const totalCount = Number(body?.totalCount ?? 0) || 0;
  const rawItems = body?.items;

  if (!rawItems) {
    return { items: [], totalCount };
  }

  if (Array.isArray(rawItems)) {
    return { items: rawItems, totalCount };
  }

  const nested = rawItems.item;
  if (!nested) return { items: [], totalCount };
  return {
    items: Array.isArray(nested) ? nested : [nested],
    totalCount,
  };
}

export function mapStandardFestivalItem(
  item: StandardFestivalItem,
  sourceName: string,
  referenceNow: Date = getFestivalNow(),
): CollectedFestival | null {
  const name = stripHtml(item.fstvlNm);
  if (!name || name.length < 2) return null;

  const rawStart = item.fstvlStartDate || item.fstvlStrdt;
  const rawEnd = item.fstvlEndDate || item.fstvlEnddt || rawStart;
  const startDate = parseKoreaDateInput(rawStart, false);
  const endDate = parseKoreaDateInput(rawEnd, true);
  if (!startDate || !endDate) return null;

  if (!isRelevantFestivalWindow(startDate, endDate, referenceNow)) {
    return null;
  }

  const roadAddr = stripHtml(item.rdnmadr);
  const lotAddr = stripHtml(item.lnmadr);
  const venue = cleanPlusDelimiter(item.opar);
  const address = roadAddr || lotAddr || venue;
  const regionSource = roadAddr || lotAddr || stripHtml(item.insttNm) || cleanPlusDelimiter(item.auspcInsttNm) || venue;
  const region = normalizeRegion(regionSource);

  const rawLat = item.latitude !== undefined ? Number(item.latitude) : NaN;
  const rawLng = item.longitude !== undefined ? Number(item.longitude) : NaN;
  const hasExactCoords = isValidKoreaCoordinate(rawLat, rawLng);
  const coords = hasExactCoords
    ? { latitude: rawLat, longitude: rawLng }
    : resolveKoreaCoordinates(region, address);

  const rawContent = cleanPlusDelimiter(item.fstvlCo);
  const host = cleanPlusDelimiter(item.auspcInsttNm) || cleanPlusDelimiter(item.mnnstNm);
  const supporter = cleanPlusDelimiter(item.suprtInsttNm);
  const tel = stripHtml(item.phoneNumber || item.telno);
  const relateInfo = cleanPlusDelimiter(item.relateInfo);
  const sponsorParts = [
    host ? `주최·주관: ${host}` : undefined,
    supporter ? `후원: ${supporter}` : undefined,
  ].filter(Boolean);
  const sponsorInfo = sponsorParts.length > 0 ? sponsorParts.join(" · ") : undefined;
  const descriptionParts = [
    rawContent,
    venue && address && !address.includes(venue) ? `개최장소: ${venue}` : undefined,
    host ? `주최·주관: ${host}` : undefined,
    supporter ? `후원: ${supporter}` : undefined,
    tel ? `문의: ${tel}` : undefined,
    relateInfo,
  ].filter(Boolean);

  const combinedText = `${rawContent || ""} ${relateInfo || ""}`;
  const isAdultOnly = /맥주|치맥|주류|와인|디제이|\bdj\b|워터밤|성인/i.test(name);
  const homepage = stripHtml(item.homepageUrl);

  return normalizeCollectedFestival({
    name,
    description: descriptionParts.join(" · ") || `${region}에서 개최되는 공식 지역 문화축제입니다.`,
    region,
    address,
    latitude: coords?.latitude,
    longitude: coords?.longitude,
    hasExactCoords,
    startDate,
    endDate,
    category: inferFestivalCategory(name, undefined, combinedText),
    officialUrl: homepage,
    hasParking: detectAffirmativeFeature(
      combinedText,
      /주차/,
      /주차.{0,12}(?:없음|불가|미제공|어렵|금지)/,
    ),
    hasShuttle: detectAffirmativeFeature(
      combinedText,
      /셔틀/,
      /셔틀.{0,12}(?:없음|미운영|불가|중단)/,
    ),
    isPetFriendly: detectAffirmativeFeature(
      combinedText,
      /반려견|반려동물|애견|펫/,
      /(?:반려견|반려동물|애견|펫).{0,15}(?:금지|불가|제한)/,
    ),
    isChildFriendly: !isAdultOnly,
    sourceName,
    sourceUrl: homepage || "https://www.data.go.kr/data/15013104/standard.do",
    sponsorInfo,
  });
}

export class StandardFestivalCollector implements FestivalCollector {
  id = "standard-festival";
  sourceName = "전국문화축제표준데이터 (행정안전부·지자체)";
  sourceType = "PUBLIC_STANDARD" as const;

  async collect(params: CollectParams): Promise<CollectedFestival[]> {
    const result = await this.collectWithStatus(params);
    return result.items;
  }

  async collectWithStatus(params: CollectParams): Promise<CollectorRunResult> {
    console.log(`[StandardFestivalCollector] 데이터 수집 시작 (조건: ${JSON.stringify(params)})`);

    const apiKey = getStandardFestivalApiKey();
    if (!apiKey) {
      return {
        items: [],
        mode: "unconfigured",
        notice: "DATA_GO_KR_API_KEY(또는 STANDARD_FESTIVAL_API_KEY) 미설정",
      };
    }

    const serviceKey = encodeDataGoKrKey(apiKey);
    const fetchPage = async (pageNo: number) => {
      const url = `${ENDPOINT}?serviceKey=${serviceKey}&pageNo=${pageNo}&numOfRows=${PAGE_SIZE}&type=json`;
      const response = await fetchWithRetry(
        url,
        { method: "GET", headers: { Accept: "application/json" } },
        { timeoutMs: 9000, retries: 2 },
      );

      const text = await response.text();
      const gatewayErr = extractDataGoKrError(text);
      if (gatewayErr) {
        throw new Error(gatewayErr);
      }
      if (!response.ok) {
        throw new Error(`전국문화축제표준데이터 HTTP 오류: ${response.status}`);
      }

      return parseStandardFestivalPageResponse(text);
    };

    const firstPage = await fetchPage(1);
    const allRaw: StandardFestivalItem[] = [...firstPage.items];
    const totalPages = Math.min(MAX_PAGES, Math.ceil(firstPage.totalCount / PAGE_SIZE));

    if (totalPages > 1) {
      const pageNumbers = Array.from({ length: totalPages - 1 }, (_, idx) => idx + 2);
      const restPages = await mapWithConcurrency(pageNumbers, 4, (pageNo) => fetchPage(pageNo));
      for (const page of restPages) {
        allRaw.push(...page.items);
      }
    }

    const now = getFestivalNow();
    const mapped = allRaw
      .map((item) => mapStandardFestivalItem(item, this.sourceName, now))
      .filter((item): item is CollectedFestival => item !== null)
      .filter((item) => {
        if (params.region && !item.region.startsWith(params.region)) return false;
        if (params.category && item.category !== params.category) return false;
        return true;
      });

    return {
      items: mapped,
      mode: "live",
      notice: `전체 표준데이터 ${firstPage.totalCount}건 중 ${allRaw.length}건 스캔 → 현행 시즌 ${mapped.length}건 선별`,
    };
  }
}
