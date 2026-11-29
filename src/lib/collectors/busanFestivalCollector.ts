// src/lib/collectors/busanFestivalCollector.ts
// 부산광역시 공공데이터포털 '부산축제정보서비스 (getFestivalKr)' OpenAPI 수집기
import {
  CollectedFestival,
  CollectedProgram,
  CollectParams,
  CollectorRunResult,
  FestivalCollector,
} from "./types";
import { getBusanFestivalApiKey } from "./config";
import {
  encodeDataGoKrKey,
  extractDataGoKrError,
  extractKoreanDateRangeFromText,
  fetchWithRetry,
  inferFestivalCategory,
  isRelevantFestivalWindow,
  mapWithConcurrency,
} from "./http";
import { normalizeCollectedFestival, normalizeRegion, stripHtml } from "./quality";
import { detectAffirmativeFeature } from "./visitKoreaCollector";
import { getFestivalNow } from "@/lib/dates";
import { isValidKoreaCoordinate, resolveKoreaCoordinates } from "@/lib/korea-coords";

export interface BusanFestivalItem {
  UC_SEQ?: number | string;
  MAIN_TITLE?: string;
  GUGUN_NM?: string;
  LAT?: number | string;
  LNG?: number | string;
  PLACE?: string;
  TITLE?: string;
  SUBTITLE?: string;
  MAIN_PLACE?: string;
  ADDR1?: string;
  ADDR2?: string;
  CNTCT_TEL?: string;
  HOMEPAGE_URL?: string;
  TRFC_INFO?: string;
  USAGE_DAY?: string;
  USAGE_DAY_WEEK_AND_TIME?: string;
  USAGE_AMOUNT?: string;
  MAIN_IMG_NORMAL?: string;
  ITEMCNTNTS?: string;
  MIDDLE_SIZE_RM1?: string;
}

const ENDPOINT = "https://apis.data.go.kr/6260000/FestivalService/getFestivalKr";
const PAGE_SIZE = 100;
const MAX_PAGES = 5;

export function parseBusanFestivalPageResponse(rawText: string): {
  items: BusanFestivalItem[];
  totalCount: number;
} {
  const gatewayError = extractDataGoKrError(rawText);
  if (gatewayError) {
    throw new Error(gatewayError);
  }

  let data: {
    getFestivalKr?: {
      header?: { code?: string; message?: string };
      totalCount?: number | string;
      item?: BusanFestivalItem | BusanFestivalItem[];
    };
  };

  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error("부산축제정보서비스 API가 유효한 JSON을 반환하지 않았습니다.");
  }

  const root = data.getFestivalKr;
  if (!root) {
    return { items: [], totalCount: 0 };
  }

  const code = root.header?.code;
  if (code && code !== "00" && code !== "0000") {
    throw new Error(`부산축제 API 오류 (${code}): ${root.header?.message || "호출 실패"}`);
  }

  const totalCount = Number(root.totalCount ?? 0) || 0;
  if (!root.item) {
    return { items: [], totalCount };
  }

  return {
    items: Array.isArray(root.item) ? root.item : [root.item],
    totalCount,
  };
}

function cleanBusanTitle(raw?: string): string | undefined {
  const cleaned = stripHtml(raw);
  if (!cleaned) return undefined;
  return cleaned
    .replace(/\s*\(\s*한(?:\s*,\s*(?:영|중간|중번|중|일))+\s*\)\s*$/g, "")
    .trim();
}

export function mapBusanFestivalItem(
  item: BusanFestivalItem,
  sourceName: string,
  referenceNow: Date = getFestivalNow(),
): CollectedFestival | null {
  const name = cleanBusanTitle(item.MAIN_TITLE) || cleanBusanTitle(item.TITLE);
  if (!name || name.length < 2) return null;

  const dateRange =
    extractKoreanDateRangeFromText(item.USAGE_DAY) ||
    extractKoreanDateRangeFromText(item.USAGE_DAY_WEEK_AND_TIME) ||
    extractKoreanDateRangeFromText(item.ITEMCNTNTS);

  if (!dateRange || !isRelevantFestivalWindow(dateRange.startDate, dateRange.endDate, referenceNow)) {
    return null;
  }

  const gugun = stripHtml(item.GUGUN_NM);
  const region = normalizeRegion(gugun ? `부산 ${gugun}` : "부산");
  const address =
    [stripHtml(item.ADDR1), stripHtml(item.ADDR2)].filter(Boolean).join(" ") ||
    stripHtml(item.MAIN_PLACE) ||
    stripHtml(item.PLACE);

  const rawLat = item.LAT !== undefined ? Number(item.LAT) : NaN;
  const rawLng = item.LNG !== undefined ? Number(item.LNG) : NaN;
  const hasExactCoords = isValidKoreaCoordinate(rawLat, rawLng);
  const coords = hasExactCoords
    ? { latitude: rawLat, longitude: rawLng }
    : resolveKoreaCoordinates(region, address);

  const content = stripHtml(item.ITEMCNTNTS);
  const subtitle = stripHtml(item.SUBTITLE);
  const amount = stripHtml(item.USAGE_AMOUNT);
  const traffic = stripHtml(item.TRFC_INFO);
  const schedule = stripHtml(item.USAGE_DAY_WEEK_AND_TIME) || stripHtml(item.USAGE_DAY);

  const description = [
    content || subtitle,
    amount ? `이용요금: ${amount}` : undefined,
    traffic ? `교통: ${traffic}` : undefined,
  ]
    .filter(Boolean)
    .join(" · ");

  const programs: CollectedProgram[] = schedule
    ? [
        {
          name: subtitle || "축제 운영 안내",
          time: schedule.slice(0, 80),
          content: (amount || traffic || "현장 운영 일정").slice(0, 400),
        },
      ]
    : [];

  const combinedText = `${content || ""} ${traffic || ""} ${stripHtml(item.MIDDLE_SIZE_RM1) || ""}`;
  const homepage = stripHtml(item.HOMEPAGE_URL);
  const ucSeq = item.UC_SEQ !== undefined ? String(item.UC_SEQ).trim() : "";
  const sourceUrl =
    homepage ||
    (ucSeq
      ? `https://www.visitbusan.net/index.do?menuCd=DOM_000000201001001000&uc_seq=${encodeURIComponent(ucSeq)}`
      : "https://www.visitbusan.net");

  const isAdultOnly = /맥주|치맥|주류|와인|디제이|\bdj\b|성인/i.test(name);

  return normalizeCollectedFestival({
    name,
    description: description || `${region}에서 열리는 부산광역시 공식 축제입니다.`,
    region,
    address,
    latitude: coords?.latitude,
    longitude: coords?.longitude,
    hasExactCoords,
    startDate: dateRange.startDate,
    endDate: dateRange.endDate,
    category: inferFestivalCategory(name, undefined, description),
    officialUrl: homepage,
    imageUrl: stripHtml(item.MAIN_IMG_NORMAL),
    hasParking: detectAffirmativeFeature(
      combinedText,
      /주차/,
      /주차.{0,12}(?:없음|불가|어렵|협소|금지)/,
    ),
    hasShuttle: detectAffirmativeFeature(
      combinedText,
      /셔틀/,
      /셔틀.{0,12}(?:없음|미운영|불가)/,
    ),
    isPetFriendly: detectAffirmativeFeature(
      combinedText,
      /반려견|반려동물|애견|펫/,
      /(?:반려견|반려동물|애견|펫).{0,15}(?:금지|불가|제한)/,
    ),
    isChildFriendly: !isAdultOnly,
    sourceName,
    sourceUrl,
    programs: programs.length > 0 ? programs : undefined,
  });
}

export class BusanFestivalCollector implements FestivalCollector {
  id = "busan-festival";
  sourceName = "부산축제정보서비스 (부산광역시)";
  sourceType = "LOCAL_GOV" as const;

  async collect(params: CollectParams): Promise<CollectedFestival[]> {
    const result = await this.collectWithStatus(params);
    return result.items;
  }

  async collectWithStatus(params: CollectParams): Promise<CollectorRunResult> {
    console.log(`[BusanFestivalCollector] 데이터 수집 시작 (조건: ${JSON.stringify(params)})`);

    if (params.region && params.region !== "부산") {
      return { items: [], mode: "live", notice: "부산 외 지역 필터로 건너뜀" };
    }

    const apiKey = getBusanFestivalApiKey();
    if (!apiKey) {
      return {
        items: [],
        mode: "unconfigured",
        notice: "DATA_GO_KR_API_KEY(또는 BUSAN_FESTIVAL_API_KEY) 미설정",
      };
    }

    const serviceKey = encodeDataGoKrKey(apiKey);
    const fetchPage = async (pageNo: number) => {
      const url = `${ENDPOINT}?serviceKey=${serviceKey}&pageNo=${pageNo}&numOfRows=${PAGE_SIZE}&resultType=json`;
      const response = await fetchWithRetry(
        url,
        { method: "GET", headers: { Accept: "application/json" } },
        { timeoutMs: 8000, retries: 2 },
      );

      const text = await response.text();
      const gatewayErr = extractDataGoKrError(text);
      if (gatewayErr) {
        throw new Error(gatewayErr);
      }
      if (!response.ok) {
        throw new Error(`부산축제정보서비스 HTTP 오류: ${response.status}`);
      }

      return parseBusanFestivalPageResponse(text);
    };

    const first = await fetchPage(1);
    const allRaw: BusanFestivalItem[] = [...first.items];
    const totalPages = Math.min(MAX_PAGES, Math.ceil(first.totalCount / PAGE_SIZE));

    if (totalPages > 1) {
      const pageNumbers = Array.from({ length: totalPages - 1 }, (_, idx) => idx + 2);
      const rest = await mapWithConcurrency(pageNumbers, 3, fetchPage);
      for (const page of rest) {
        allRaw.push(...page.items);
      }
    }

    const now = getFestivalNow();
    const mapped = allRaw
      .map((item) => mapBusanFestivalItem(item, this.sourceName, now))
      .filter((item): item is CollectedFestival => item !== null)
      .filter((item) => {
        if (params.category && item.category !== params.category) return false;
        return true;
      });

    return {
      items: mapped,
      mode: "live",
      notice: `부산 축제 ${allRaw.length}건 스캔 → 현행 시즌 ${mapped.length}건 선별`,
    };
  }
}
