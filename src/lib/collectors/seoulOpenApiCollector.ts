// src/lib/collectors/seoulOpenApiCollector.ts
// 서울 열린데이터광장 '서울시 문화행사 정보 (culturalEventInfo)' OpenAPI 수집기
import {
  CollectedFestival,
  CollectedProgram,
  CollectParams,
  CollectorRunResult,
  FestivalCollector,
} from "./types";
import { getSeoulOpenApiKey } from "./config";
import {
  fetchWithRetry,
  inferFestivalCategory,
  isRelevantFestivalWindow,
  mapWithConcurrency,
} from "./http";
import { normalizeCollectedFestival, normalizeRegion, stripHtml } from "./quality";
import { getFestivalNow, parseKoreaDateInput } from "@/lib/dates";
import { isValidKoreaCoordinate, resolveKoreaCoordinates } from "@/lib/korea-coords";

export interface SeoulEventRow {
  CODENAME?: string;
  GUNAME?: string;
  TITLE?: string;
  DATE?: string;
  PLACE?: string;
  ORG_NAME?: string;
  USE_TRGT?: string;
  USE_FEE?: string;
  INQUIRY?: string;
  PLAYER?: string;
  PROGRAM?: string;
  ETC_DESC?: string;
  ORG_LINK?: string;
  MAIN_IMG?: string;
  STRTDATE?: string;
  END_DATE?: string;
  LAT?: string | number;
  LOT?: string | number;
  IS_FREE?: string;
  HMPG_ADDR?: string;
  PRO_TIME?: string;
}

const SEOUL_FESTIVAL_CODENAMES = [
  "축제-문화/예술",
  "축제-시민화합",
  "축제-전통/역사",
  "축제-자연/경관",
  "축제-기타",
];

const PAGE_SIZE = 100;
const MAX_PAGES_PER_CODE = 5;

function parseSeoulDate(raw?: string, endOfDay = false): Date | null {
  if (!raw) return null;
  const datePart = raw.trim().slice(0, 10);
  return parseKoreaDateInput(datePart, endOfDay);
}

export function parseSeoulEventPageResponse(rawText: string): {
  rows: SeoulEventRow[];
  totalCount: number;
} {
  let data: {
    RESULT?: { CODE?: string; MESSAGE?: string };
    culturalEventInfo?: {
      list_total_count?: number;
      RESULT?: { CODE?: string; MESSAGE?: string };
      row?: SeoulEventRow[];
    };
  };

  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error("서울 열린데이터광장 API가 유효한 JSON을 반환하지 않았습니다.");
  }

  const topCode = data?.RESULT?.CODE;
  if (topCode === "INFO-200") {
    return { rows: [], totalCount: 0 };
  }
  if (topCode && topCode !== "INFO-000") {
    throw new Error(`서울시 API 오류 (${topCode}): ${data?.RESULT?.MESSAGE || "인증/호출 실패"}`);
  }

  const info = data?.culturalEventInfo;
  if (!info) {
    return { rows: [], totalCount: 0 };
  }

  const resultCode = info.RESULT?.CODE;
  if (resultCode === "INFO-200") {
    return { rows: [], totalCount: 0 };
  }
  if (resultCode && resultCode !== "INFO-000") {
    throw new Error(`서울시 API 오류 (${resultCode}): ${info.RESULT?.MESSAGE || "호출 실패"}`);
  }

  return {
    rows: Array.isArray(info.row) ? info.row : [],
    totalCount: Number(info.list_total_count ?? 0) || 0,
  };
}

export function mapSeoulEventRow(
  row: SeoulEventRow,
  sourceName: string,
  referenceNow: Date = getFestivalNow(),
): CollectedFestival | null {
  const title = stripHtml(row.TITLE);
  if (!title || title.length < 2) return null;

  const startDate = parseSeoulDate(row.STRTDATE, false);
  const endDate = parseSeoulDate(row.END_DATE || row.STRTDATE, true);
  if (!startDate || !endDate || !isRelevantFestivalWindow(startDate, endDate, referenceNow)) {
    return null;
  }

  const gu = stripHtml(row.GUNAME);
  const region = normalizeRegion(gu ? `서울 ${gu}` : "서울");
  const place = stripHtml(row.PLACE);
  const address = place ? `${region} ${place}` : region;

  // 서울 열린데이터광장 실측 검증 결과: LAT = 위도(~37.5), LOT = 경도(~127.0)
  const rawLat = row.LAT !== undefined ? Number(row.LAT) : NaN;
  const rawLng = row.LOT !== undefined ? Number(row.LOT) : NaN;
  const hasExactCoords = isValidKoreaCoordinate(rawLat, rawLng);
  const coords = hasExactCoords
    ? { latitude: rawLat, longitude: rawLng }
    : resolveKoreaCoordinates(region, address);

  const feeText = stripHtml(row.USE_FEE) || stripHtml(row.IS_FREE);
  const programText = stripHtml(row.PROGRAM);
  const etcDesc = stripHtml(row.ETC_DESC);
  const orgName = stripHtml(row.ORG_NAME);
  const inquiry = stripHtml(row.INQUIRY);
  const target = stripHtml(row.USE_TRGT);

  const description = [
    programText,
    etcDesc && etcDesc !== "-" ? etcDesc : undefined,
    orgName && orgName !== "기타" ? `주관: ${orgName}` : undefined,
    feeText ? `관람료: ${feeText}` : undefined,
    target ? `대상: ${target}` : undefined,
    inquiry ? `문의: ${inquiry}` : undefined,
  ]
    .filter(Boolean)
    .join(" · ");

  const programs: CollectedProgram[] = [];
  if (programText || row.PRO_TIME) {
    programs.push({
      name: "주요 행사·프로그램",
      time: stripHtml(row.PRO_TIME)?.slice(0, 80),
      content: (programText || etcDesc || "현장 세부 프로그램 운영").slice(0, 400),
    });
  }

  const isAdultOnly =
    /19세|성인\s*전용|만\s*19/.test(target || "") ||
    /맥주|주류|와인|디제이|\bdj\b/.test(title);

  const officialUrl = stripHtml(row.ORG_LINK) || stripHtml(row.HMPG_ADDR);
  const sourceUrl = stripHtml(row.HMPG_ADDR) || officialUrl || "https://culture.seoul.go.kr";

  return normalizeCollectedFestival({
    name: title,
    description: description || `${region} ${place || ""}에서 열리는 서울시 공식 문화축제입니다.`,
    region,
    address,
    latitude: coords?.latitude,
    longitude: coords?.longitude,
    hasExactCoords,
    startDate,
    endDate,
    category: inferFestivalCategory(title, row.CODENAME, description),
    officialUrl,
    imageUrl: stripHtml(row.MAIN_IMG),
    hasParking: false,
    hasShuttle: false,
    isPetFriendly: /반려견|반려동물|펫/.test(description) && !/금지|불가/.test(description),
    isChildFriendly: !isAdultOnly,
    sourceName,
    sourceUrl,
    programs: programs.length > 0 ? programs : undefined,
  });
}

export class SeoulOpenApiCollector implements FestivalCollector {
  id = "seoul-open-api";
  sourceName = "서울 열린데이터광장 (서울시 문화포털)";
  sourceType = "LOCAL_GOV" as const;

  async collect(params: CollectParams): Promise<CollectedFestival[]> {
    const result = await this.collectWithStatus(params);
    return result.items;
  }

  async collectWithStatus(params: CollectParams): Promise<CollectorRunResult> {
    console.log(`[SeoulOpenApiCollector] 데이터 수집 시작 (조건: ${JSON.stringify(params)})`);

    if (params.region && params.region !== "서울") {
      return { items: [], mode: "live", notice: "서울 외 지역 필터로 건너뜀" };
    }

    const apiKey = getSeoulOpenApiKey();
    if (!apiKey) {
      return {
        items: [],
        mode: "unconfigured",
        notice: "SEOUL_OPEN_API_KEY 미설정",
      };
    }

    const encodedKey = encodeURIComponent(apiKey);
    const now = getFestivalNow();

    const fetchCategory = async (codename: string): Promise<SeoulEventRow[]> => {
      const encodedCode = encodeURIComponent(codename);
      const fetchRange = async (start: number, end: number) => {
        const url = `http://openapi.seoul.go.kr:8088/${encodedKey}/json/culturalEventInfo/${start}/${end}/${encodedCode}/`;
        const response = await fetchWithRetry(url, { method: "GET" }, { timeoutMs: 8000, retries: 2 });
        if (!response.ok) {
          throw new Error(`서울 열린데이터광장 HTTP 오류: ${response.status}`);
        }
        return parseSeoulEventPageResponse(await response.text());
      };

      const first = await fetchRange(1, PAGE_SIZE);
      const rows = [...first.rows];
      const totalPages = Math.min(MAX_PAGES_PER_CODE, Math.ceil(first.totalCount / PAGE_SIZE));

      for (let page = 2; page <= totalPages; page++) {
        const start = (page - 1) * PAGE_SIZE + 1;
        const end = page * PAGE_SIZE;
        const next = await fetchRange(start, end);
        rows.push(...next.rows);
      }

      return rows;
    };

    const byCategory = await mapWithConcurrency(SEOUL_FESTIVAL_CODENAMES, 3, fetchCategory);
    const allRows = byCategory.flat();

    const mapped = allRows
      .map((row) => mapSeoulEventRow(row, this.sourceName, now))
      .filter((item): item is CollectedFestival => item !== null)
      .filter((item) => {
        if (params.category && item.category !== params.category) return false;
        return true;
      });

    return {
      items: mapped,
      mode: "live",
      notice: `서울시 축제 5개 분류 ${allRows.length}건 스캔 → 현행 시즌 ${mapped.length}건 선별`,
    };
  }
}
