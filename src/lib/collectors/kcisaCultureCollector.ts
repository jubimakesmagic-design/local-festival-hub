// src/lib/collectors/kcisaCultureCollector.ts
// 한국문화정보원(문화포털) 공공데이터포털 '한눈에보는문화정보조회서비스 (period2)' 수집기
import {
  CollectedFestival,
  CollectParams,
  CollectorRunResult,
  FestivalCollector,
} from "./types";
import { getKcisaApiKey } from "./config";
import {
  encodeDataGoKrKey,
  extractDataGoKrError,
  fetchWithRetry,
  inferFestivalCategory,
  isFestivalLikeEvent,
  isRelevantFestivalWindow,
  mapWithConcurrency,
} from "./http";
import { normalizeCollectedFestival, normalizeRegion, stripHtml } from "./quality";
import { getFestivalNow, getKoreaYearMonthDay, parseTourApiDate, parseKoreaDateInput } from "@/lib/dates";
import {
  findUniqueRegionByDistrict,
  isValidKoreaCoordinate,
  resolveKoreaCoordinates,
} from "@/lib/korea-coords";

export interface KcisaCultureItem {
  seq?: string | number;
  serviceName?: string;
  title?: string;
  startDate?: string;
  endDate?: string;
  place?: string;
  addr?: string;
  realmName?: string;
  area?: string;
  sigungu?: string;
  thumbnail?: string;
  imgUrl?: string;
  gpsX?: string | number;
  gpsY?: string | number;
  url?: string;
  homepage?: string;
}

const ENDPOINT = "https://apis.data.go.kr/B553457/cultureinfo/period2";
const PAGE_SIZE = 100;
const MAX_PAGES = 10;

const KCISA_NON_FESTIVAL_NOTICE_RE =
  /세미나|심포지엄|학술대회|학술\s*포럼|문화포럼|토론회|간담회|워크숍|품평회|활동가대회|상영\s*기획전|단체관람|할인\s*안내|휴관|운영\s*안내|모집\s*공고|교육생|수강생|서포터즈|자원봉사자\s*모집|예매\s*안내|입장권\s*안내|공모전|캘린더\s*이벤트/;

function extractXmlTag(block: string, tag: string): string | undefined {
  const match = block.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, "i"));
  if (!match) return undefined;
  return match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim();
}

export function parseKcisaPageResponse(rawText: string): {
  items: KcisaCultureItem[];
  totalCount: number;
} {
  const gatewayError = extractDataGoKrError(rawText);
  if (gatewayError) {
    throw new Error(gatewayError);
  }

  const trimmed = rawText.trim();
  if (trimmed.startsWith("{")) {
    const data = JSON.parse(trimmed) as {
      response?: {
        header?: { resultCode?: string; resultMsg?: string };
        body?: {
          totalCount?: number | string;
          items?: { item?: KcisaCultureItem | KcisaCultureItem[] } | KcisaCultureItem[];
        };
      };
    };
    const code = data?.response?.header?.resultCode;
    if (code && code !== "00" && code !== "0000") {
      throw new Error(`문화포털 API 오류 (${code}): ${data?.response?.header?.resultMsg || "오류"}`);
    }
    const body = data?.response?.body;
    const totalCount = Number(body?.totalCount ?? 0) || 0;
    const rawItems = body?.items;
    if (!rawItems) return { items: [], totalCount };
    if (Array.isArray(rawItems)) return { items: rawItems, totalCount };
    const nested = rawItems.item;
    if (!nested) return { items: [], totalCount };
    return {
      items: Array.isArray(nested) ? nested : [nested],
      totalCount,
    };
  }

  // XML 응답 파싱 (KCISA period2 기본 XML 대응)
  const resultCode = extractXmlTag(trimmed, "resultCode");
  if (resultCode && resultCode !== "00" && resultCode !== "0000") {
    const resultMsg = extractXmlTag(trimmed, "resultMsg") || "알 수 없는 오류";
    throw new Error(`문화포털 API 오류 (${resultCode}): ${resultMsg}`);
  }

  const totalCount = Number(extractXmlTag(trimmed, "totalCount") ?? 0) || 0;
  const itemMatches = Array.from(trimmed.matchAll(/<(?:item|perforList)>([\s\S]*?)<\/(?:item|perforList)>/gi));
  const items: KcisaCultureItem[] = itemMatches.map((m) => {
    const block = m[1];
    return {
      seq: extractXmlTag(block, "seq"),
      serviceName: extractXmlTag(block, "serviceName"),
      title: extractXmlTag(block, "title"),
      startDate: extractXmlTag(block, "startDate"),
      endDate: extractXmlTag(block, "endDate"),
      place: extractXmlTag(block, "place"),
      addr: extractXmlTag(block, "addr"),
      realmName: extractXmlTag(block, "realmName"),
      area: extractXmlTag(block, "area"),
      sigungu: extractXmlTag(block, "sigungu"),
      thumbnail: extractXmlTag(block, "thumbnail"),
      imgUrl: extractXmlTag(block, "imgUrl"),
      gpsX: extractXmlTag(block, "gpsX"),
      gpsY: extractXmlTag(block, "gpsY"),
      url: extractXmlTag(block, "url"),
      homepage: extractXmlTag(block, "homepage"),
    };
  });

  return { items, totalCount };
}

export function mapKcisaCultureItem(
  item: KcisaCultureItem,
  sourceName: string,
  referenceNow: Date = getFestivalNow(),
): CollectedFestival | null {
  const title = stripHtml(item.title);
  const realmName = stripHtml(item.realmName);
  const serviceName = stripHtml(item.serviceName);
  if (!title || KCISA_NON_FESTIVAL_NOTICE_RE.test(title)) {
    return null;
  }

  const isServiceB = serviceName === "행사/축제" || realmName === "행사/축제";
  if (!isServiceB && !isFestivalLikeEvent(title, realmName)) {
    return null;
  }

  const startDate =
    parseTourApiDate(item.startDate, false) || parseKoreaDateInput(item.startDate, false);
  const endDate =
    parseTourApiDate(item.endDate || item.startDate, true) ||
    parseKoreaDateInput(item.endDate || item.startDate, true);
  if (!startDate || !endDate || !isRelevantFestivalWindow(startDate, endDate, referenceNow)) {
    return null;
  }

  const area = stripHtml(item.area);
  const sigungu = stripHtml(item.sigungu);
  const place = stripHtml(item.place);
  const addr = stripHtml(item.addr);

  // 오프라인 현장 축제가 아닌 온라인 전용 이벤트는 지역 축제 허브에서 제외합니다.
  if (area === "온라인" || (place === "온라인" && !area)) {
    return null;
  }

  const region =
    area === "전국"
      ? findUniqueRegionByDistrict(sigungu) || "전국"
      : normalizeRegion([area, sigungu].filter(Boolean).join(" ") || addr || place);

  const rawLng = item.gpsX !== undefined ? Number(item.gpsX) : NaN;
  const rawLat = item.gpsY !== undefined ? Number(item.gpsY) : NaN;
  const hasExactCoords = isValidKoreaCoordinate(rawLat, rawLng);
  const coords = hasExactCoords
    ? { latitude: rawLat, longitude: rawLng }
    : resolveKoreaCoordinates(region, [sigungu, addr, place].filter(Boolean).join(" "));

  const officialUrl = stripHtml(item.url) || stripHtml(item.homepage);
  const seqStr = item.seq !== undefined ? String(item.seq).trim() : "";
  const sourceUrl =
    officialUrl ||
    (seqStr
      ? `https://www.culture.go.kr/perform/performView.do?seq=${encodeURIComponent(seqStr)}`
      : "https://www.culture.go.kr");

  const rawThumb = stripHtml(item.thumbnail) || stripHtml(item.imgUrl);
  // culture.go.kr 썸네일은 HTTPS 200 응답이 검증되었으므로 혼합 콘텐츠(Mixed Content) 방지를 위해 HTTPS로 승격합니다.
  const imageUrl = rawThumb?.replace(/^http:\/\/www\.culture\.go\.kr\//i, "https://www.culture.go.kr/");

  const isAdultOnly = /맥주|치맥|주류|와인|디제이|\bdj\b|워터밤|성인/i.test(title);

  return normalizeCollectedFestival({
    name: title,
    description: `${region} ${place ? `${place}에서 ` : ""}열리는 ${realmName || "문화"} 행사입니다. 한국문화정보원 문화포털에 등록된 공식 일정입니다.`,
    region,
    address: addr || place || undefined,
    latitude: coords?.latitude,
    longitude: coords?.longitude,
    hasExactCoords,
    startDate,
    endDate,
    category: inferFestivalCategory(title, realmName),
    officialUrl,
    imageUrl,
    hasParking: false,
    hasShuttle: false,
    isPetFriendly: false,
    isChildFriendly: !isAdultOnly,
    sourceName,
    sourceUrl,
  });
}

export class KcisaCultureCollector implements FestivalCollector {
  id = "kcisa-culture";
  sourceName = "문화포털 (한국문화정보원)";
  sourceType = "CULTURE_PORTAL" as const;

  async collect(params: CollectParams): Promise<CollectedFestival[]> {
    const result = await this.collectWithStatus(params);
    return result.items;
  }

  async collectWithStatus(params: CollectParams): Promise<CollectorRunResult> {
    console.log(`[KcisaCultureCollector] 데이터 수집 시작 (조건: ${JSON.stringify(params)})`);

    const apiKey = getKcisaApiKey();
    if (!apiKey) {
      return {
        items: [],
        mode: "unconfigured",
        notice: "DATA_GO_KR_API_KEY(또는 KCISA_API_KEY) 미설정",
      };
    }

    const now = getFestivalNow();
    const fromDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const toDate = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);
    const { compact: fromCompact } = getKoreaYearMonthDay(fromDate);
    const { compact: toCompact } = getKoreaYearMonthDay(toDate);
    const serviceKey = encodeDataGoKrKey(apiKey);

    const fetchPage = async (pageNo: number) => {
      // serviceTp=B 는 문화포털 공식 '행사/축제' 분류로, 일반 상설 연극/전시 대신 축제·행사만 효율적으로 조회합니다.
      const url = `${ENDPOINT}?serviceKey=${serviceKey}&PageNo=${pageNo}&numOfrows=${PAGE_SIZE}&from=${fromCompact}&to=${toCompact}&serviceTp=B`;
      const response = await fetchWithRetry(
        url,
        { method: "GET", headers: { Accept: "application/json, application/xml" } },
        { timeoutMs: 8000, retries: 2 },
      );

      const text = await response.text();
      const gatewayErr = extractDataGoKrError(text);
      if (gatewayErr) {
        throw new Error(gatewayErr);
      }
      if (!response.ok) {
        throw new Error(`문화포털 HTTP 오류: ${response.status}`);
      }

      return parseKcisaPageResponse(text);
    };

    const firstPage = await fetchPage(1);
    const allRaw: KcisaCultureItem[] = [...firstPage.items];
    const totalPages = Math.min(MAX_PAGES, Math.ceil(firstPage.totalCount / PAGE_SIZE));

    if (totalPages > 1) {
      const pageNumbers = Array.from({ length: totalPages - 1 }, (_, idx) => idx + 2);
      const restPages = await mapWithConcurrency(pageNumbers, 3, (pageNo) => fetchPage(pageNo));
      for (const page of restPages) {
        allRaw.push(...page.items);
      }
    }

    const mapped = allRaw
      .map((item) => mapKcisaCultureItem(item, this.sourceName, now))
      .filter((item): item is CollectedFestival => item !== null)
      .filter((item) => {
        if (params.region && !item.region.startsWith(params.region)) return false;
        if (params.category && item.category !== params.category) return false;
        return true;
      });

    return {
      items: mapped,
      mode: "live",
      notice: `기간 내 문화정보 ${allRaw.length}건 스캔 → 축제·행사 ${mapped.length}건 선별`,
    };
  }
}
