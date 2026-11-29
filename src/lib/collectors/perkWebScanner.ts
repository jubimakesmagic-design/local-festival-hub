// src/lib/collectors/perkWebScanner.ts
// 방안 2: 진행 중·개막 임박 축제의 공식 홈페이지(officialUrl) 및 Google News 보도자료 RSS에서
// 경품 추첨·스탬프 투어·상품권 환급·전국대회·상금 공지를 안전하게(SSRF 차단) 스캔해 근거 링크와 함께 추출합니다.
import { lookup } from "node:dns/promises";
import net from "node:net";
import { mapWithConcurrency } from "./http";
import { extractTextPerkSignals, type FestivalPerkHighlight } from "./perks";
import { normalizeUrl, stripHtml } from "./quality";

export interface WebPerkScanTarget {
  id: number;
  name: string;
  region: string;
  officialUrl?: string | null;
}

export interface WebPerkScanSummary {
  scannedCount: number;
  enrichedFestivalCount: number;
  officialSiteHits: number;
  newsRssHits: number;
  highlightsByFestivalId: Map<number, FestivalPerkHighlight[]>;
}

const MAX_SCAN_FESTIVALS = 40;
const MAX_HTML_BYTES = 160_000;

export function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast/reserved
    return false;
  }

  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === "::1" || lower === "::") return true;
    if (lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80")) return true;
    if (lower.startsWith("::ffff:")) {
      return isPrivateOrReservedIp(lower.slice("::ffff:".length));
    }
    return false;
  }

  return true;
}

export async function isSafePublicHttpUrl(rawUrl?: string | null): Promise<string | null> {
  const normalized = normalizeUrl(rawUrl);
  if (!normalized) return null;

  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal")
    ) {
      return null;
    }

    // 포털/SNS 메인 등 크롤링 실효성이 낮은 호스트는 건너뜀
    if (
      /(?:^|\.)(?:instagram\.com|facebook\.com|youtube\.com|naver\.com|daum\.net|data\.go\.kr|korean\.visitkorea\.or\.kr)$/i.test(
        host,
      )
    ) {
      return null;
    }

    if (net.isIP(host)) {
      return isPrivateOrReservedIp(host) ? null : normalized;
    }

    const resolved = await lookup(host, { all: true });
    if (resolved.length === 0) return null;
    if (resolved.some((entry) => isPrivateOrReservedIp(entry.address))) {
      return null;
    }

    return normalized;
  } catch {
    return null;
  }
}

export function extractVisibleTextFromHtml(html: string): string {
  const cleaned = html
    .slice(0, MAX_HTML_BYTES)
    .replace(/<!doctype[^>]*>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, "\n")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/?(?:div|p|li|tr|td|th|h[1-6]|section|article|header|footer|br)[^>]*>/gi, "\n");

  return (
    cleaned
      .split("\n")
      .map((line) => stripHtml(line) || "")
      .filter((line) => line.length >= 4)
      .join("\n")
  );
}

async function scanOfficialHomepage(officialUrl: string): Promise<FestivalPerkHighlight[]> {
  const safeUrl = await isSafePublicHttpUrl(officialUrl);
  if (!safeUrl) return [];

  try {
    const res = await fetch(safeUrl, {
      method: "GET",
      redirect: "follow",
      headers: {
        "User-Agent": "LocalFestivalHub/1.0 (+https://local-festival-hub.vercel.app)",
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
        "Accept-Language": "ko-KR,ko;q=0.9",
      },
      signal: AbortSignal.timeout(3500),
    });

    if (!res.ok) return [];
    const contentType = res.headers.get("content-type") || "";
    if (!/text\/html|application\/xhtml/i.test(contentType)) return [];

    // 리다이렉트 최종 URL도 공개 호스트인지 재검증
    if (res.url && res.url !== safeUrl) {
      const finalSafe = await isSafePublicHttpUrl(res.url);
      if (!finalSafe) return [];
    }

    const html = await res.text();
    const visibleText = extractVisibleTextFromHtml(html);
    if (!visibleText) return [];

    return extractTextPerkSignals(visibleText, "공식 홈페이지", safeUrl);
  } catch {
    return [];
  }
}

function buildCoreSearchQuery(festivalName: string): string {
  return festivalName
    .replace(/20\d{2}/g, "")
    .replace(/제\s*\d+\s*회/g, "")
    .replace(/[()[\]{}<>'"]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseGoogleNewsPerkItems(
  rssXml: string,
  festivalName: string,
  referenceNow: Date = new Date(),
): FestivalPerkHighlight[] {
  const coreName = buildCoreSearchQuery(festivalName);
  const coreCompact = coreName.replace(/\s+/g, "").toLowerCase();
  if (coreCompact.length < 3) return [];

  // 축제 핵심 키워드(2글자 이상 토큰) 추출 — 기사 제목에 실제 축제가 언급된 건만 채택
  const coreTokens = coreName
    .split(/\s+/)
    .map((t) => t.replace(/축제|페스티벌|페스타|문화제|행사/g, ""))
    .filter((t) => t.length >= 2);
  const checkToken = coreTokens[0] || coreCompact.slice(0, 4);

  const items = Array.from(rssXml.matchAll(/<item>([\s\S]*?)<\/item>/gi));
  const highlights: FestivalPerkHighlight[] = [];
  // 연례 축제 특성상 직전 회차 보도자료(최근 2년)까지 경품·대회 근거로 허용합니다.
  const twoYearsMs = 730 * 24 * 60 * 60 * 1000;

  for (const match of items.slice(0, 8)) {
    const block = match[1];
    const rawTitle = block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || "";
    const rawLink = block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] || "";
    const rawPubDate = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] || "";
    const rawSource = block.match(/<source[^>]*>([\s\S]*?)<\/source>/i)?.[1] || "";

    const title = stripHtml(rawTitle.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")) || "";
    const link = stripHtml(rawLink) || "";
    const mediaName = stripHtml(rawSource) || "언론 보도";

    if (!title) continue;
    if (rawPubDate) {
      const publishedAt = new Date(rawPubDate);
      if (!Number.isNaN(publishedAt.getTime()) && referenceNow.getTime() - publishedAt.getTime() > twoYearsMs) {
        continue;
      }
    }

    const compactTitle = title.replace(/\s+/g, "").toLowerCase();
    if (!compactTitle.includes(checkToken.toLowerCase())) continue;

    // 언론사명 꼬리(" - ○○일보") 제거 후 혜택 문구 추출
    const cleanHeadline = title.replace(/\s+-\s+[^-]+$/, "").trim();
    const extracted = extractTextPerkSignals(cleanHeadline, `언론 보도 (${mediaName})`, link);
    highlights.push(...extracted);

    if (highlights.length >= 3) break;
  }

  return highlights;
}

async function scanGoogleNewsRss(festivalName: string): Promise<FestivalPerkHighlight[]> {
  const core = buildCoreSearchQuery(festivalName);
  if (core.length < 3) return [];

  const query = `${core} 경품 OR 스탬프 OR 전국대회 OR 상금 OR 상품권 OR 선물 OR 무료시식`;
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=ko&gl=KR&ceid=KR:ko`;

  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/rss+xml, application/xml, text/xml" },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return [];
    const xml = await res.text();
    return parseGoogleNewsPerkItems(xml, festivalName);
  } catch {
    return [];
  }
}

export async function scanFestivalsWebPerks(
  targets: WebPerkScanTarget[],
  maxTargets: number = MAX_SCAN_FESTIVALS,
): Promise<WebPerkScanSummary> {
  const slice = targets.slice(0, maxTargets);
  const highlightsByFestivalId = new Map<number, FestivalPerkHighlight[]>();
  let officialSiteHits = 0;
  let newsRssHits = 0;

  await mapWithConcurrency(slice, 8, async (target) => {
    const [siteHighlights, newsHighlights] = await Promise.all([
      target.officialUrl ? scanOfficialHomepage(target.officialUrl) : Promise.resolve([]),
      scanGoogleNewsRss(target.name),
    ]);

    if (siteHighlights.length > 0) officialSiteHits++;
    if (newsHighlights.length > 0) newsRssHits++;

    const combined = [...siteHighlights, ...newsHighlights];
    if (combined.length > 0) {
      highlightsByFestivalId.set(target.id, combined);
    }
  });

  return {
    scannedCount: slice.length,
    enrichedFestivalCount: highlightsByFestivalId.size,
    officialSiteHits,
    newsRssHits,
    highlightsByFestivalId,
  };
}
