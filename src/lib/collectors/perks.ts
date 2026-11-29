// src/lib/collectors/perks.ts
// 축제의 규모(공시 사업비·문체부 지정·후원기관), 전국대회·경연, 경품·이벤트 혜택 추출 및 점수 계산
import { LOFIN365_PORTAL_URL, type Lofin365BudgetRecord } from "./lofin365Budget";
import { MCST_OFFICIAL_LIST_URL, matchMcstDesignation } from "./mcstDesignated";
import { normalizeUrl, stripHtml } from "./quality";

export type FestivalPerkKind = "budget" | "designation" | "sponsor" | "contest" | "prize";

export interface FestivalPerkHighlight {
  kind: FestivalPerkKind;
  label: string;
  detail: string;
  sourceLabel?: string;
  sourceUrl?: string;
}

export interface EvaluatedFestivalPerks {
  budgetManwon: number | null;
  budgetYear: number | null;
  sponsorInfo: string | null;
  isMajorDesignated: boolean;
  hasNationalContest: boolean;
  hasPrizeEvent: boolean;
  benefitScore: number;
  perkHighlightsJson: string | null;
  highlights: FestivalPerkHighlight[];
}

// 지명 '대전'(대전광역시) 오탐을 배제한 전국대회·경연·콘테스트·마라톤·공모전 정밀 패턴
const CONTEST_RE =
  /전국\s*(?:가요제|노래\s*자랑|노래자랑|대회|경연|콘테스트|마라톤|낚시|요리|백일장|사생|사진|합창|국악|댄스|체전|경진|공모전|규모.{0,6}대회)|(?:가요제|경연\s*대회|경연대회|경진\s*대회|경진대회|콘테스트|선발\s*대회|선발대회|챔피언십|마라톤|낚시\s*대회|요리\s*대회|사진\s*공모전|전국\s*공모전|백일장|사생\s*대회|드론\s*대회|e스포츠\s*대회|씨름\s*대회|줄다리기\s*대회|총\s*상금|상금\s*\d)/i;

const CONTEST_NEGATIVE_RE = /(?:대회|경연|공모전).{0,10}(?:취소|미개최|없음|종료)/;

const PRIZE_RE =
  /경품|추첨|럭키\s*드로우|럭키드로우|스탬프\s*투어|스탬프투어|완주\s*기념품|선착순\s*(?:증정|배부|나눔|제공)|상품권|페이백|환급|지역화폐\s*(?:증정|지급|환급|교환)|무료\s*(?:시식|시음|나눔|증정|배부|배포)|사은품|기념품\s*(?:증정|제공|지급)|특별\s*선물|선물\s*(?:증정|제공|배부|와르르)|보물\s*찾기|보물찾기|할인\s*쿠폰|무료\s*쿠폰|경품\s*이벤트|할인[·ㆍ\s]*경품/i;

const PRIZE_NEGATIVE_RE =
  /(?:경품|추첨|시식|증정|상품권|기념품).{0,12}(?:없음|없어|불가|미제공|제외|종료됨)/;

const MAJOR_SPONSOR_RE =
  /문화체육관광부|한국관광공사|농림축산식품부|해양수산부|국가유산청|행정안전부|중소벤처기업부|산림청|교육부|과학기술정보통신부|KBS|MBC|SBS|EBS|글로벌\s*축제|세계\s*엑스포|세계.*박람회|비엔날레/i;

export function formatBudgetKorean(budgetManwon?: number | null): string | null {
  if (!budgetManwon || !Number.isFinite(budgetManwon) || budgetManwon <= 0) return null;
  if (budgetManwon >= 10000) {
    const eok = budgetManwon / 10000;
    const formatted = eok >= 100 ? Math.round(eok).toLocaleString("ko-KR") : eok.toFixed(1).replace(/\.0$/, "");
    return `${formatted}억 원`;
  }
  return `${Math.round(budgetManwon).toLocaleString("ko-KR")}만 원`;
}

export function formatBudgetCompactBadge(budgetManwon?: number | null): string | null {
  if (!budgetManwon || !Number.isFinite(budgetManwon) || budgetManwon <= 0) return null;
  if (budgetManwon >= 10000) {
    const eok = budgetManwon / 10000;
    const formatted = eok >= 100 ? Math.round(eok).toLocaleString("ko-KR") : eok.toFixed(1).replace(/\.0$/, "");
    return `예산 ${formatted}억`;
  }
  return `예산 ${Math.round(budgetManwon).toLocaleString("ko-KR")}만`;
}

export function parsePerkHighlights(raw?: string | null): FestivalPerkHighlight[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is FestivalPerkHighlight =>
        Boolean(item) &&
        typeof item.kind === "string" &&
        typeof item.label === "string" &&
        typeof item.detail === "string",
    );
  } catch {
    return [];
  }
}

function splitCleanClauses(text: string): string[] {
  const cleaned = stripHtml(text);
  if (!cleaned) return [];
  return cleaned
    .split(/(?<=[.!?])\s+|[\n|·•;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 4);
}

function trimSnippet(clause: string, maxLen = 110, focusIndex?: number): string {
  const compact = clause.replace(/\s+/g, " ").trim();
  if (compact.length <= maxLen) return compact;
  if (typeof focusIndex === "number" && focusIndex > 20) {
    const start = Math.max(0, focusIndex - 35);
    const end = Math.min(compact.length, start + maxLen);
    const prefix = start > 0 ? "…" : "";
    const suffix = end < compact.length ? "…" : "";
    return `${prefix}${compact.slice(start, end).trim()}${suffix}`;
  }
  return `${compact.slice(0, maxLen - 1)}…`;
}

/**
 * 공식 API 설명, 프로그램, 사업내용, 홈페이지/뉴스 텍스트에서
 * 전국대회·경연 및 경품·혜택 근거 문구를 정밀 추출합니다.
 */
export function extractTextPerkSignals(
  text: string | null | undefined,
  sourceLabel: string,
  sourceUrl?: string | null,
): FestivalPerkHighlight[] {
  if (!text) return [];
  const safeUrl = normalizeUrl(sourceUrl);
  const clauses = splitCleanClauses(text);
  const results: FestivalPerkHighlight[] = [];

  let contestCount = 0;
  let prizeCount = 0;

  for (const clause of clauses) {
    if (contestCount < 2 && !CONTEST_NEGATIVE_RE.test(clause)) {
      const contestMatch = clause.match(CONTEST_RE);
      if (contestMatch) {
        const hit = contestMatch[0].trim() || "전국대회·경연";
        results.push({
          kind: "contest",
          label: /상금/.test(hit) ? "상금·경연 대회" : hit.length <= 12 ? hit : "전국대회·경연",
          detail: trimSnippet(clause, 110, contestMatch.index),
          sourceLabel,
          sourceUrl: safeUrl,
        });
        contestCount++;
      }
    }

    if (prizeCount < 2 && !PRIZE_NEGATIVE_RE.test(clause)) {
      const prizeMatch = clause.match(PRIZE_RE);
      if (prizeMatch) {
        const hit = prizeMatch[0].trim() || "경품·혜택";
        results.push({
          kind: "prize",
          label: hit.length <= 12 ? hit : "경품·혜택",
          detail: trimSnippet(clause, 110, prizeMatch.index),
          sourceLabel,
          sourceUrl: safeUrl,
        });
        prizeCount++;
      }
    }

    if (contestCount >= 2 && prizeCount >= 2) break;
  }

  return results;
}

function dedupeHighlights(items: FestivalPerkHighlight[]): FestivalPerkHighlight[] {
  const seen = new Set<string>();
  const deduped: FestivalPerkHighlight[] = [];

  for (const item of items) {
    const key = `${item.kind}:${item.detail.replace(/\s+/g, "").slice(0, 40)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }

  // 종류별 최대 개수 제한 (총 8개 이내로 깔끔하게 유지)
  const limits: Record<FestivalPerkKind, number> = {
    budget: 1,
    designation: 1,
    sponsor: 1,
    contest: 3,
    prize: 3,
  };
  const counts: Record<FestivalPerkKind, number> = {
    budget: 0,
    designation: 0,
    sponsor: 0,
    contest: 0,
    prize: 0,
  };

  return deduped.filter((item) => {
    if (counts[item.kind] >= limits[item.kind]) return false;
    counts[item.kind]++;
    return true;
  });
}

export interface EvaluateFestivalPerksInput {
  name: string;
  region: string;
  description?: string | null;
  sponsorInfo?: string | null;
  officialUrl?: string | null;
  programs?: Array<{ name: string; content?: string | null }>;
  budgetMatch?: Lofin365BudgetRecord | null;
  existingBudgetManwon?: number | null;
  existingBudgetYear?: number | null;
  existingHighlights?: FestivalPerkHighlight[];
  extraHighlights?: FestivalPerkHighlight[];
}

export function evaluateFestivalPerks(input: EvaluateFestivalPerksInput): EvaluatedFestivalPerks {
  const highlights: FestivalPerkHighlight[] = [];

  // 1. 공시 사업비(지방재정365)
  const budgetManwon = input.budgetMatch?.budgetManwon ?? input.existingBudgetManwon ?? null;
  const budgetYear = input.budgetMatch?.fyr ?? input.existingBudgetYear ?? null;

  if (budgetManwon && budgetManwon > 0) {
    const formatted = formatBudgetKorean(budgetManwon);
    highlights.push({
      kind: "budget",
      label: `${budgetYear || "최근"} 공시 총사업비 ${formatted}`,
      detail: input.budgetMatch?.bizCn
        ? `${input.budgetMatch.lafName} 공시(${input.budgetMatch.eventName}) · ${trimSnippet(input.budgetMatch.bizCn, 90)}`
        : `${budgetYear || "최근"}년 지방재정365 행사축제원가회계 공시 총비용 ${formatted}`,
      sourceLabel: "행정안전부 지방재정365",
      sourceUrl: LOFIN365_PORTAL_URL,
    });
  }

  // 2. 문체부 문화관광축제 / 명예문화관광축제 공식 지정
  const mcst = matchMcstDesignation(input.name, input.region);
  if (mcst) {
    highlights.push({
      kind: "designation",
      label: mcst.tierLabel,
      detail: `문화체육관광부 공식 지정 대표 우수 축제 (${mcst.name})`,
      sourceLabel: "문화체육관광부",
      sourceUrl: MCST_OFFICIAL_LIST_URL,
    });
  }

  // 3. 후원·주최기관
  const sponsorInfo = stripHtml(input.sponsorInfo) || null;
  const combinedText = [
    input.name,
    input.description || "",
    sponsorInfo || "",
    input.budgetMatch?.bizCn || "",
    ...(input.programs || []).map((p) => `${p.name} ${p.content || ""}`),
  ].join("\n");

  const hasMajorSponsorMention = MAJOR_SPONSOR_RE.test(`${sponsorInfo || ""} ${input.description || ""} ${input.name}`);
  if (sponsorInfo) {
    highlights.push({
      kind: "sponsor",
      label: hasMajorSponsorMention ? "주요 공공·기관 후원" : "주최·후원기관",
      detail: trimSnippet(sponsorInfo, 100),
      sourceLabel: "공공데이터 등록 정보",
      sourceUrl: normalizeUrl(input.officialUrl),
    });
  } else if (hasMajorSponsorMention) {
    const matchedSponsor = `${input.description || ""} ${input.name}`.match(MAJOR_SPONSOR_RE)?.[0];
    if (matchedSponsor) {
      highlights.push({
        kind: "sponsor",
        label: "대형·기관 연계 축제",
        detail: `${matchedSponsor} 연계·후원 행사`,
        sourceLabel: "공공 API 소개",
        sourceUrl: normalizeUrl(input.officialUrl),
      });
    }
  }

  // 4. 공공 API 텍스트 & 지방재정365 사업내용에서 대회·경품 추출
  highlights.push(
    ...extractTextPerkSignals(
      [input.name, input.description || "", ...(input.programs || []).map((p) => `${p.name} ${p.content || ""}`)].join("\n"),
      "공공 API 상세·프로그램",
      input.officialUrl,
    ),
  );

  if (input.budgetMatch?.bizCn) {
    highlights.push(
      ...extractTextPerkSignals(
        input.budgetMatch.bizCn,
        `지방재정365 (${input.budgetMatch.fyr} 사업내용)`,
        LOFIN365_PORTAL_URL,
      ),
    );
  }

  // 5. 기존 저장 근거(웹/뉴스 스캔 포함) 및 신규 추가 근거 병합
  if (input.existingHighlights) {
    for (const h of input.existingHighlights) {
      // budget/designation/sponsor는 최신 계산값으로 갱신하고, contest/prize 웹·뉴스 근거는 보존
      if (h.kind === "contest" || h.kind === "prize") {
        highlights.push(h);
      }
    }
  }
  if (input.extraHighlights) {
    highlights.push(...input.extraHighlights);
  }

  const deduped = dedupeHighlights(highlights);
  const contestHighlights = deduped.filter((h) => h.kind === "contest");
  const prizeHighlights = deduped.filter((h) => h.kind === "prize");

  const hasNationalContest = contestHighlights.length > 0;
  const hasPrizeEvent = prizeHighlights.length > 0;
  const isMajorDesignated = Boolean(
    mcst ||
      (budgetManwon !== null && budgetManwon >= 30000) ||
      hasMajorSponsorMention,
  );

  // 규모·대회·경품 종합 지수 (0~100)
  let score = 0;
  if (budgetManwon !== null) {
    if (budgetManwon >= 100000) score += 35; // 10억 이상
    else if (budgetManwon >= 50000) score += 28; // 5억 이상
    else if (budgetManwon >= 30000) score += 22; // 3억 이상
    else if (budgetManwon >= 10000) score += 14; // 1억 이상
    else score += 8;
  }
  if (mcst) score += 22;
  if (hasMajorSponsorMention) score += 8;
  if (hasNationalContest) {
    score += 20;
    if (/상금|시상/.test(combinedText) || contestHighlights.some((h) => /상금|시상/.test(h.detail))) {
      score += 5;
    }
  }
  if (hasPrizeEvent) {
    score += 20;
    if (prizeHighlights.length >= 2) score += 5;
  }

  const benefitScore = Math.max(0, Math.min(100, score));

  return {
    budgetManwon,
    budgetYear,
    sponsorInfo,
    isMajorDesignated,
    hasNationalContest,
    hasPrizeEvent,
    benefitScore,
    perkHighlightsJson: deduped.length > 0 ? JSON.stringify(deduped) : null,
    highlights: deduped,
  };
}
