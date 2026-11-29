// src/lib/collectors/gyeonggiOpenApiCollector.ts
// 경기데이터드림 '경기도 문화 행사 현황 (GGCULTUREVENTSTUS)' OpenAPI 수집기
import {
  CollectedFestival,
  CollectedProgram,
  CollectParams,
  CollectorRunResult,
  FestivalCollector,
} from "./types";
import { getGyeonggiOpenApiKey } from "./config";
import {
  fetchWithRetry,
  inferFestivalCategory,
  isFestivalLikeEvent,
  isRelevantFestivalWindow,
  mapWithConcurrency,
} from "./http";
import { normalizeCollectedFestival, normalizeRegion, stripHtml } from "./quality";
import { getFestivalNow, parseKoreaDateInput } from "@/lib/dates";
import { resolveKoreaCoordinates } from "@/lib/korea-coords";

export interface GyeonggiEventRow {
  INST_NM?: string;
  TITLE?: string;
  CATEGORY_NM?: string;
  BEGIN_DE?: string;
  END_DE?: string;
  EVENT_TM_INFO?: string;
  PARTCPT_EXPN_INFO?: string;
  HOST_INST_NM?: string;
  TELNO?: string;
  HMPG_URL?: string;
  IMAGE_URL?: string;
  EVENT_PLC?: string;
  SIGUN_NM?: string;
}

const ENDPOINT = "https://openapi.gg.go.kr/GGCULTUREVENTSTUS";
const PAGE_SIZE = 100;
const MAX_PAGES = 10;

export function parseGyeonggiPageResponse(rawText: string): {
  rows: GyeonggiEventRow[];
  totalCount: number;
} {
  let data: {
    RESULT?: { CODE?: string; MESSAGE?: string };
    GGCULTUREVENTSTUS?: Array<{
      head?: Array<{
        list_total_count?: number;
        RESULT?: { CODE?: string; MESSAGE?: string };
      }>;
      row?: GyeonggiEventRow[];
    }>;
  };

  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error("경기데이터드림 API가 유효한 JSON을 반환하지 않았습니다.");
  }

  if (data.RESULT?.CODE) {
    if (data.RESULT.CODE === "INFO-200") {
      return { rows: [], totalCount: 0 };
    }
    throw new Error(
      `경기데이터드림 오류 (${data.RESULT.CODE}): ${data.RESULT.MESSAGE || "호출 실패"}`,
    );
  }

  const sections = data.GGCULTUREVENTSTUS;
  if (!Array.isArray(sections)) {
    return { rows: [], totalCount: 0 };
  }

  const headArr = sections.find((s) => Array.isArray(s.head))?.head || [];
  const headResult = headArr.find((h) => h.RESULT)?.RESULT;
  if (headResult?.CODE && headResult.CODE !== "INFO-000") {
    if (headResult.CODE === "INFO-200") {
      return { rows: [], totalCount: 0 };
    }
    throw new Error(
      `경기데이터드림 오류 (${headResult.CODE}): ${headResult.MESSAGE || "호출 실패"}`,
    );
  }

  const totalCount = Number(headArr.find((h) => h.list_total_count !== undefined)?.list_total_count ?? 0) || 0;
  const rows = sections.find((s) => Array.isArray(s.row))?.row || [];

  return { rows, totalCount };
}

export function mapGyeonggiEventRow(
  row: GyeonggiEventRow,
  sourceName: string,
  referenceNow: Date = getFestivalNow(),
): CollectedFestival | null {
  const title = stripHtml(row.TITLE);
  const categoryNm = stripHtml(row.CATEGORY_NM);
  if (!title || !isFestivalLikeEvent(title, categoryNm)) {
    return null;
  }

  const startDate = parseKoreaDateInput(row.BEGIN_DE, false);
  const endDate = parseKoreaDateInput(row.END_DE || row.BEGIN_DE, true);
  if (!startDate || !endDate || !isRelevantFestivalWindow(startDate, endDate, referenceNow)) {
    return null;
  }

  const sigun = stripHtml(row.SIGUN_NM);
  const place = stripHtml(row.EVENT_PLC);
  const inst = stripHtml(row.INST_NM);
  const region = normalizeRegion(sigun ? `경기 ${sigun}` : place ? `경기 ${place}` : "경기");
  const address = place || (sigun ? `경기도 ${sigun}` : undefined);
  const coords = resolveKoreaCoordinates(region, address);

  const host = stripHtml(row.HOST_INST_NM) || inst;
  const expense = stripHtml(row.PARTCPT_EXPN_INFO);
  const timeInfo = stripHtml(row.EVENT_TM_INFO);
  const tel = stripHtml(row.TELNO);

  const description = [
    categoryNm ? `[${categoryNm}]` : undefined,
    host ? `주최·주관: ${host}` : undefined,
    expense ? `참가비: ${expense}` : undefined,
    timeInfo ? `운영시간: ${timeInfo}` : undefined,
    tel ? `문의: ${tel}` : undefined,
  ]
    .filter(Boolean)
    .join(" · ");

  const programs: CollectedProgram[] = timeInfo
    ? [{ name: "행사 운영 시간", time: timeInfo.slice(0, 80), content: expense || "현장 운영" }]
    : [];

  const homepage = stripHtml(row.HMPG_URL);
  const isAdultOnly = /맥주|치맥|주류|와인|디제이|\bdj\b|성인/i.test(title);

  return normalizeCollectedFestival({
    name: title,
    description: description || `${region}에서 개최되는 경기도 공식 문화행사입니다.`,
    region,
    address,
    latitude: coords?.latitude,
    longitude: coords?.longitude,
    hasExactCoords: false,
    startDate,
    endDate,
    category: inferFestivalCategory(title, categoryNm, description),
    officialUrl: homepage,
    imageUrl: stripHtml(row.IMAGE_URL),
    hasParking: false,
    hasShuttle: false,
    isPetFriendly: false,
    isChildFriendly: !isAdultOnly,
    sourceName,
    sourceUrl: homepage || "https://data.gg.go.kr",
    programs: programs.length > 0 ? programs : undefined,
  });
}

export class GyeonggiOpenApiCollector implements FestivalCollector {
  id = "gyeonggi-open-api";
  sourceName = "경기데이터드림 (경기도 문화행사)";
  sourceType = "LOCAL_GOV" as const;

  async collect(params: CollectParams): Promise<CollectedFestival[]> {
    const result = await this.collectWithStatus(params);
    return result.items;
  }

  async collectWithStatus(params: CollectParams): Promise<CollectorRunResult> {
    console.log(`[GyeonggiOpenApiCollector] 데이터 수집 시작 (조건: ${JSON.stringify(params)})`);

    if (params.region && params.region !== "경기") {
      return { items: [], mode: "live", notice: "경기 외 지역 필터로 건너뜀" };
    }

    const apiKey = getGyeonggiOpenApiKey();
    if (!apiKey) {
      return {
        items: [],
        mode: "unconfigured",
        notice: "GYEONGGI_OPEN_API_KEY 미설정",
      };
    }

    const fetchPage = async (pageIndex: number) => {
      const url = `${ENDPOINT}?KEY=${encodeURIComponent(apiKey)}&Type=json&pIndex=${pageIndex}&pSize=${PAGE_SIZE}`;
      const response = await fetchWithRetry(
        url,
        { method: "GET", headers: { Accept: "application/json" } },
        { timeoutMs: 8000, retries: 2 },
      );

      if (!response.ok) {
        throw new Error(`경기데이터드림 HTTP 오류: ${response.status}`);
      }

      return parseGyeonggiPageResponse(await response.text());
    };

    const first = await fetchPage(1);
    const allRows: GyeonggiEventRow[] = [...first.rows];
    const totalPages = Math.min(MAX_PAGES, Math.ceil(first.totalCount / PAGE_SIZE));

    if (totalPages > 1) {
      const pageNumbers = Array.from({ length: totalPages - 1 }, (_, idx) => idx + 2);
      const rest = await mapWithConcurrency(pageNumbers, 3, fetchPage);
      for (const page of rest) {
        allRows.push(...page.rows);
      }
    }

    const now = getFestivalNow();
    const mapped = allRows
      .map((row) => mapGyeonggiEventRow(row, this.sourceName, now))
      .filter((item): item is CollectedFestival => item !== null)
      .filter((item) => {
        if (params.category && item.category !== params.category) return false;
        return true;
      });

    return {
      items: mapped,
      mode: "live",
      notice: `경기도 문화행사 ${allRows.length}건 스캔 → 현행 축제 ${mapped.length}건 선별`,
    };
  }
}
