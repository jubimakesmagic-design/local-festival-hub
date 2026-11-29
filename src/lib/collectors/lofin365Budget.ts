// src/lib/collectors/lofin365Budget.ts
// 행정안전부 지방재정365 '행사축제원가회계정보(EVFTCT)' 공식 사업비·원가 연동 모듈
// - LOFIN365_API_KEY 설정 시: 공식 OpenAPI (https://www.lofin365.go.kr/lf/hub/EVFTCT) 호출
// - 미설정 시: 지방재정365 공식 공개 Sheet JSON 다운로드 엔드포인트(로그인 불필요)로 2025/2024 공시 원가 조회
import { fetchWithRetry, mapWithConcurrency } from "./http";
import { normalizeRegion, stripHtml } from "./quality";

export interface Lofin365BudgetRecord {
  fyr: number;
  province: string;
  lafName: string;
  normalizedRegion: string;
  eventName: string;
  bizCn?: string;
  totalCostWon: number;
  budgetManwon: number;
  netCostWon: number;
  startDateStr?: string;
  endDateStr?: string;
}

export interface Lofin365FetchResult {
  records: Lofin365BudgetRecord[];
  mode: "openapi" | "public-sheet" | "error";
  notice: string;
}

export const LOFIN365_PORTAL_URL =
  "https://www.lofin365.go.kr/portal/LF5110000.do?pdtaId=DY0VO3AMKXCLGZYEM3X9933183&rdIncrYn=Y&frstParamYn=Y";

const OPENAPI_ENDPOINT = "https://www.lofin365.go.kr/lf/hub/EVFTCT";
const PUBLIC_SHEET_EXPORT_ENDPOINT =
  "https://www.lofin365.go.kr/lf/pfinDtaOpen/dtst/dtstSvi/retvDtstDtsExcelDown.do";

function normalizeLofinRegion(waLafHgNm?: string, lafHgNm?: string): {
  province: string;
  lafName: string;
  normalizedRegion: string;
} {
  const rawProv = stripHtml(waLafHgNm) || "";
  const rawLaf = stripHtml(lafHgNm) || "";
  const province = normalizeRegion(rawProv).split(" ")[0];

  if (!rawLaf || rawLaf.endsWith("본청") || rawLaf === rawProv) {
    return { province, lafName: rawLaf || province, normalizedRegion: province };
  }

  // 예: waLafHgNm="강원", lafHgNm="강원 화천군" 또는 "화천군"
  const cleanDistrict = rawLaf
    .replace(new RegExp(`^${province}\\s*`), "")
    .trim();

  const normalizedRegion = normalizeRegion(`${province} ${cleanDistrict}`);
  return { province, lafName: rawLaf, normalizedRegion };
}

function toBudgetRecord(raw: {
  fyr?: string | number;
  waLafHgNm?: string;
  wa_laf_hg_nm?: string;
  lafHgNm?: string;
  laf_hg_nm?: string;
  eventFstvNm?: string;
  event_fstv_nm?: string;
  bizCn?: string;
  biz_cn?: string;
  tottAmt?: string | number;
  tott_amt?: string | number;
  ncAmt?: string | number;
  nc_amt?: string | number;
  hdmtBgngYmd?: string;
  hdmt_bgng_ymd?: string;
  hdmtEndYmd?: string;
  hdmt_end_ymd?: string;
}): Lofin365BudgetRecord | null {
  const eventName = stripHtml(raw.eventFstvNm || raw.event_fstv_nm);
  const fyr = Number(raw.fyr ?? 0);
  const totalCostWon = Number(raw.tottAmt ?? raw.tott_amt ?? 0);
  const netCostWon = Number(raw.ncAmt ?? raw.nc_amt ?? 0);

  if (!eventName || !Number.isFinite(fyr) || fyr < 2015 || !Number.isFinite(totalCostWon) || totalCostWon <= 0) {
    return null;
  }

  const { province, lafName, normalizedRegion } = normalizeLofinRegion(
    raw.waLafHgNm || raw.wa_laf_hg_nm,
    raw.lafHgNm || raw.laf_hg_nm,
  );

  return {
    fyr,
    province,
    lafName,
    normalizedRegion,
    eventName,
    bizCn: stripHtml(raw.bizCn || raw.biz_cn),
    totalCostWon,
    budgetManwon: Math.round(totalCostWon / 10000),
    netCostWon: Number.isFinite(netCostWon) ? netCostWon : totalCostWon,
    startDateStr: stripHtml(raw.hdmtBgngYmd || raw.hdmt_bgng_ymd),
    endDateStr: stripHtml(raw.hdmtEndYmd || raw.hdmt_end_ymd),
  };
}

export function parseLofin365OpenApiResponse(rawText: string): {
  records: Lofin365BudgetRecord[];
  totalCount: number;
} {
  const data = JSON.parse(rawText) as {
    RESULT?: { CODE?: string; MESSAGE?: string };
    EVFTCT?: Array<{
      head?: Array<{
        list_total_count?: number;
        RESULT?: { CODE?: string; MESSAGE?: string };
      }>;
      row?: Array<Record<string, string | number | undefined>>;
    }>;
  };

  if (data.RESULT?.CODE && data.RESULT.CODE !== "INFO-000") {
    if (data.RESULT.CODE === "INFO-200") return { records: [], totalCount: 0 };
    throw new Error(`지방재정365 OpenAPI 오류 (${data.RESULT.CODE}): ${data.RESULT.MESSAGE || "호출 실패"}`);
  }

  const sections = data.EVFTCT;
  if (!Array.isArray(sections)) return { records: [], totalCount: 0 };

  const headArr = sections.find((s) => Array.isArray(s.head))?.head || [];
  const headResult = headArr.find((h) => h.RESULT)?.RESULT;
  if (headResult?.CODE && headResult.CODE !== "INFO-000") {
    if (headResult.CODE === "INFO-200") return { records: [], totalCount: 0 };
    throw new Error(`지방재정365 OpenAPI 오류 (${headResult.CODE}): ${headResult.MESSAGE || "호출 실패"}`);
  }

  const totalCount =
    Number(headArr.find((h) => h.list_total_count !== undefined)?.list_total_count ?? 0) || 0;
  const rows = sections.find((s) => Array.isArray(s.row))?.row || [];
  const records = rows
    .map((row) => toBudgetRecord(row))
    .filter((rec): rec is Lofin365BudgetRecord => rec !== null);

  return { records, totalCount };
}

export function parseLofin365SheetResponse(rawText: string): Lofin365BudgetRecord[] {
  const data = JSON.parse(rawText) as {
    resultList?: Array<Record<string, string | number | undefined>>;
  };

  if (!Array.isArray(data.resultList)) return [];
  return data.resultList
    .map((row) => toBudgetRecord(row))
    .filter((rec): rec is Lofin365BudgetRecord => rec !== null);
}

async function fetchYearViaOpenApi(apiKey: string, year: number): Promise<Lofin365BudgetRecord[]> {
  const pageSize = 500;
  const encodedKey = encodeURIComponent(apiKey);
  const fetchPage = async (pIndex: number) => {
    const url = `${OPENAPI_ENDPOINT}?Key=${encodedKey}&Type=json&pIndex=${pIndex}&pSize=${pageSize}&fyr=${year}`;
    const res = await fetchWithRetry(url, { method: "GET" }, { timeoutMs: 9000, retries: 1 });
    if (!res.ok) throw new Error(`지방재정365 OpenAPI HTTP 오류: ${res.status}`);
    return parseLofin365OpenApiResponse(await res.text());
  };

  const first = await fetchPage(1);
  const all = [...first.records];
  const totalPages = Math.min(5, Math.ceil(first.totalCount / pageSize));
  for (let p = 2; p <= totalPages; p++) {
    const next = await fetchPage(p);
    all.push(...next.records);
  }
  return all;
}

async function fetchYearViaPublicSheet(year: number): Promise<Lofin365BudgetRecord[]> {
  const pageSize = 100;
  const maxPages = 10;

  const fetchPage = async (curPage: number): Promise<Lofin365BudgetRecord[]> => {
    const res = await fetchWithRetry(
      PUBLIC_SHEET_EXPORT_ENDPOINT,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json; charset=UTF-8",
          Accept: "application/json",
        },
        body: JSON.stringify({
          pdtaId: "DY0VO3AMKXCLGZYEM3X9933183",
          inqFyr: String(year),
          inqWaLafHgNm: "",
          inqLafHgNm: "",
          curPage,
          pageSize,
          tableNm: "tlf6310l",
          pdtaSvTyCntt: "S",
          ext: "json",
          menuId: "LF5110000",
          uprMenuId: "LF5100000",
          menuParaCn: "CJG",
        }),
      },
      { timeoutMs: 9000, retries: 1 },
    );

    if (!res.ok) {
      throw new Error(`지방재정365 공개 시트 HTTP 오류: ${res.status}`);
    }
    return parseLofin365SheetResponse(await res.text());
  };

  const first = await fetchPage(1);
  if (first.length < pageSize) return first;

  const pageNumbers = Array.from({ length: maxPages - 1 }, (_, i) => i + 2);
  const rest = await mapWithConcurrency(pageNumbers, 4, async (page) => {
    try {
      return await fetchPage(page);
    } catch {
      return [] as Lofin365BudgetRecord[];
    }
  });

  const all = [...first];
  for (const chunk of rest) {
    if (chunk.length === 0) break;
    all.push(...chunk);
  }
  return all;
}

export async function fetchLofin365Budgets(
  apiKey: string | null,
  years: number[] = [2025, 2024],
): Promise<Lofin365FetchResult> {
  try {
    const records: Lofin365BudgetRecord[] = [];
    if (apiKey) {
      for (const year of years) {
        const yearRecords = await fetchYearViaOpenApi(apiKey, year);
        records.push(...yearRecords);
      }
      return {
        records,
        mode: "openapi",
        notice: `지방재정365 OpenAPI ${years.join("·")}년 공시 원가 ${records.length}건 조회`,
      };
    }

    // 인증키 미설정 시 지방재정365 공식 공개 데이터 시트(로그인 불필요)에서 최신 공시 회계연도 조회
    for (const year of years) {
      const yearRecords = await fetchYearViaPublicSheet(year);
      records.push(...yearRecords);
    }
    return {
      records,
      mode: "public-sheet",
      notice: `지방재정365 공개 원가회계 ${years.join("·")}년 ${records.length}건 조회`,
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : "알 수 없는 오류";
    console.warn("[Lofin365Budget] 지방재정365 예산 데이터 조회 실패:", msg);
    return {
      records: [],
      mode: "error",
      notice: `지방재정365 조회 실패: ${msg}`,
    };
  }
}

function normalizeBudgetMatchKey(name: string, districtStem?: string | null): string {
  let cleaned = name
    .toLowerCase()
    .replace(/20\d{2}/g, "")
    .replace(/제\s*\d+\s*회/g, "")
    .replace(/[()[\]{}'"<>&·ㆍ\-_]/g, "")
    .replace(/\s+/g, "")
    .replace(/재현행사|전통문화행사|문화관광|대축제|페스티벌|페스타|문화제|박람회|축제|행사|재현/g, "");

  if (districtStem && districtStem.length >= 2) {
    const stripped = cleaned.replace(new RegExp(districtStem, "g"), "");
    if (stripped.length >= 3) cleaned = stripped;
  }

  return cleaned;
}

/**
 * 축제명과 지역을 지방재정365 공식 행사축제원가회계정보(광역 5억↑, 기초 3억↑)와 매칭합니다.
 * 최신 회계연도(예: 2025)를 우선 반환합니다.
 */
export function matchFestivalBudget(
  festivalName: string,
  festivalRegion: string,
  records: Lofin365BudgetRecord[],
): Lofin365BudgetRecord | null {
  if (records.length === 0) return null;

  const normRegion = normalizeRegion(festivalRegion);
  const [festProv, festDist] = normRegion.split(" ");
  const festDistStem = festDist ? festDist.replace(/[시군구]$/, "") : null;
  const festKeyRaw = normalizeBudgetMatchKey(festivalName, null);
  const festKeyNoDist = normalizeBudgetMatchKey(festivalName, festDistStem);

  if (festKeyRaw.length < 2) return null;

  let best: { record: Lofin365BudgetRecord; score: number } | null = null;

  for (const rec of records) {
    if (festProv !== "전국" && rec.province !== festProv) continue;

    // 둘 다 시군구가 있는 경우 다른 시군구 축제는 매칭하지 않음 (광역 본청 행사는 허용)
    const recParts = rec.normalizedRegion.split(" ");
    const recDist = recParts[1];
    if (festDist && recDist && festDist !== recDist) continue;

    const recKeyRaw = normalizeBudgetMatchKey(rec.eventName, null);
    const recKeyNoDist = normalizeBudgetMatchKey(rec.eventName, festDistStem);
    if (recKeyRaw.length < 2) continue;

    let similarity = 0;
    if (festKeyRaw === recKeyRaw || (festKeyNoDist.length >= 3 && festKeyNoDist === recKeyNoDist)) {
      similarity = 1.0;
    } else if (
      Math.min(festKeyRaw.length, recKeyRaw.length) >= 4 &&
      (festKeyRaw.includes(recKeyRaw) || recKeyRaw.includes(festKeyRaw))
    ) {
      similarity = Math.min(festKeyRaw.length, recKeyRaw.length) / Math.max(festKeyRaw.length, recKeyRaw.length);
      if (similarity < 0.75) similarity = 0.75; // 4자 이상 핵심 명칭 완전 포함 (예: "왕궁수문장교대의식" ↔ "서울왕궁수문장교대의식")
    } else if (
      festDist &&
      recDist &&
      festDist === recDist &&
      Math.min(festKeyNoDist.length, recKeyNoDist.length) >= 3 &&
      (festKeyNoDist.includes(recKeyNoDist) || recKeyNoDist.includes(festKeyNoDist))
    ) {
      similarity = 0.8;
    }

    if (similarity < 0.72) continue;

    // 최신 회계연도 및 정확한 시군구 일치에 가중치 부여
    const yearBonus = (rec.fyr - 2020) * 0.05;
    const distBonus = festDist && recDist === festDist ? 0.05 : 0;
    const totalScore = similarity + yearBonus + distBonus;

    if (!best || totalScore > best.score) {
      best = { record: rec, score: totalScore };
    }
  }

  return best?.record ?? null;
}
