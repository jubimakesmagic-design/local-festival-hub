import { CollectedFestival } from "./types";

const GENERIC_STOCK_IMAGE_HOSTS = [
  "images.unsplash.com",
  "source.unsplash.com",
  "images.pexels.com",
  "cdn.pixabay.com",
];

// 과거 목업 데이터에서 유래한 명백한 가짜 URL 패턴만 차단합니다.
// 국내 언론사/지자체 CMS에서 널리 쓰이는 idxno=..., id=... 쿼리 파라미터는 정상 URL이므로 차단하지 않습니다.
const FAKE_URL_PATTERNS = [
  /cotid=(bof|wdjfest|mud|butterfly|ceramic)_20\d{2}/i,
  /\/multi\/public\/notify\/view/i,
  /jejurelease/i,
];

const FESTIVAL_IMAGE_FALLBACKS: Array<{ pattern: RegExp; imageUrl: string }> = [];

const PROVINCE_ALIASES: Array<[RegExp, string]> = [
  [/^서울(특별시|시)?$/, "서울"],
  [/^부산(광역시|시)?$/, "부산"],
  [/^대구(광역시|시)?$/, "대구"],
  [/^인천(광역시|시)?$/, "인천"],
  [/^광주(광역시|시)?$/, "광주"],
  [/^대전(광역시|시)?$/, "대전"],
  [/^울산(광역시|시)?$/, "울산"],
  [/^세종(특별자치시|자치시|시)?$/, "세종"],
  [/^경기도?$/, "경기"],
  [/^강원(특별자치도|자치도|도)?$/, "강원"],
  [/^충청북도$|^충북$/, "충북"],
  [/^충청남도$|^충남$/, "충남"],
  [/^전라북도$|^전북(특별자치도|자치도)?$/, "전북"],
  [/^전라남도$|^전남$/, "전남"],
  [/^경상북도$|^경북$/, "경북"],
  [/^경상남도$|^경남$/, "경남"],
  [/^제주(특별자치도|자치도|도)?$/, "제주"],
];

const DISTRICT_SUFFIX_RE = /[시군구]$/;
const STREET_OR_LOCALITY_SUFFIX_RE = /(?:대로|로|길|동|읍|면|리|가)$/;

function decodeHtmlEntities(value: string) {
  let decoded = value;
  for (let i = 0; i < 2; i++) {
    const next = decoded
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&lsquo;/g, "‘")
      .replace(/&rsquo;/g, "’")
      .replace(/&ldquo;/g, "“")
      .replace(/&rdquo;/g, "”")
      .replace(/&middot;/g, "·")
      .replace(/&ndash;/g, "–")
      .replace(/&mdash;/g, "—")
      .replace(/&bull;/g, "•")
      .replace(/&hellip;/g, "…")
      .replace(/&nbsp;/g, " ")
      .replace(/&#(\d+);/g, (_, code: string) => {
        const n = Number(code);
        return Number.isFinite(n) && n >= 32 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
      })
      .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
        const n = parseInt(hex, 16);
        return Number.isFinite(n) && n >= 32 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
      });
    if (next === decoded) break;
    decoded = next;
  }
  return decoded;
}

/**
 * TourAPI detailCommon2.homepage처럼 <a href="https://...">공식 홈페이지</a> 형태로 들어온 HTML에서
 * 실제 링크 URL을 먼저 추출하고, 일반 텍스트 URL은 stripHtml로 정규화합니다.
 */
export function extractUrlFromHtml(value?: string | null): string | undefined {
  if (!value) return undefined;
  const decoded = decodeHtmlEntities(value);
  const hrefMatch = decoded.match(/href\s*=\s*["']([^"']+)["']/i);
  if (hrefMatch?.[1]) {
    const fromHref = normalizeUrl(hrefMatch[1]);
    if (fromHref) return fromHref;
  }
  return normalizeUrl(decoded);
}

export function stripHtml(value?: string | null): string | undefined {
  if (!value) return undefined;

  const stripped = decodeHtmlEntities(value)
    .replace(/<br\s*\/?>/gi, "\n")
    // 실제 HTML 태그(<a ...>, <b>, </div> 등)만 제거하고 한글 꺾쇠 표기(<오백에 삼십> 등)는 보존합니다.
    .replace(/<\/?[a-zA-Z][^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return stripped || undefined;
}

export function parsePositiveIntId(raw: string | number | null | undefined): number | null {
  if (typeof raw === "number") {
    return Number.isSafeInteger(raw) && raw >= 1 && raw <= 2_147_483_647 ? raw : null;
  }
  if (typeof raw !== "string") return null;

  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;

  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 2_147_483_647) {
    return null;
  }
  return parsed;
}

export function normalizeUrl(url?: string | null): string | undefined {
  const stripped = stripHtml(url);
  if (!stripped) return undefined;

  const extracted = stripped.match(/https?:\/\/[^\s"'<>]+/i)?.[0] || stripped;
  const withProtocol = extracted.startsWith("www.") ? `https://${extracted}` : extracted;

  if (/\s/.test(withProtocol)) return undefined;

  try {
    const parsed = new URL(withProtocol);
    if (!["http:", "https:"].includes(parsed.protocol)) return undefined;
    parsed.hash = "";

    const normalized = parsed.toString();
    if (FAKE_URL_PATTERNS.some((pattern) => pattern.test(normalized))) return undefined;

    return normalized;
  } catch {
    return undefined;
  }
}

export function isUsableUrl(url?: string | null): url is string {
  return !!normalizeUrl(url);
}

/**
 * 단순 포털 메인이 아닌 특정 축제/공지 상세 페이지 또는 공식 행사 전용 도메인 URL인지 판별합니다.
 */
export function isSpecificSourceUrl(url?: string | null): boolean {
  const normalized = normalizeUrl(url);
  if (!normalized) return false;

  try {
    const parsed = new URL(normalized);
    const pathname = parsed.pathname.replace(/\/+$/, "");

    if (parsed.hostname === "korean.visitkorea.or.kr" && pathname === "/main/fes_main.do") {
      return false;
    }

    // 공공데이터포털 데이터셋 카탈로그 페이지 및 검색 피드 URL은 개별 축제 전용 출처가 아닙니다.
    if (
      (parsed.hostname === "www.data.go.kr" || parsed.hostname === "data.go.kr") &&
      pathname.startsWith("/data/")
    ) {
      return false;
    }

    if (parsed.hostname === "news.google.com" && pathname.startsWith("/rss")) {
      return false;
    }

    return pathname.length > 1 || parsed.searchParams.size > 0;
  } catch {
    return false;
  }
}

export function isLikelyStockImage(url?: string | null): boolean {
  if (!url) return false;

  try {
    const parsed = new URL(url);
    return GENERIC_STOCK_IMAGE_HOSTS.includes(parsed.hostname);
  } catch {
    return false;
  }
}

export function pickFestivalImage(name: string, imageUrl?: string | null): string | undefined {
  const normalizedImageUrl = normalizeUrl(imageUrl);
  if (normalizedImageUrl && !isLikelyStockImage(normalizedImageUrl)) {
    return normalizedImageUrl;
  }

  const localFallback = FESTIVAL_IMAGE_FALLBACKS.find((item) => item.pattern.test(name))?.imageUrl;
  if (localFallback) {
    return localFallback;
  }

  return undefined;
}

export function normalizeOfficialUrl(url?: string | null): string | undefined {
  return normalizeUrl(url);
}

export function normalizeSourceUrl(sourceUrl: string | undefined, officialUrl?: string | null): string {
  return normalizeUrl(sourceUrl) || normalizeUrl(officialUrl) || "";
}

export function normalizeRegion(region?: string | null): string {
  const value = stripHtml(region)?.replace(/\s+/g, " ").trim();
  if (!value) return "전국";

  const parts = value.split(" ");
  const province = parts[0];
  let normalizedProvince =
    PROVINCE_ALIASES.find(([pattern]) => pattern.test(province))?.[1] || province;

  // 공공데이터포털 표준데이터·문화포털의 '전남광주통합(특별시)' 표기를 자치구/시군 기준으로 정규화합니다.
  if (/^전남광주통합(?:특별시|시)?$/.test(province)) {
    const second = parts[1] || "";
    normalizedProvince = /^(?:동구|서구|남구|북구|광산구)$/.test(second) ? "광주" : "전남";
  }

  // 세종특별자치시는 단층제 자치단체이므로 도로명/동 이름이 시군구로 붙지 않도록 단일 표기합니다.
  if (normalizedProvince === "세종" || normalizedProvince === "전국") {
    return normalizedProvince;
  }

  const candidateDistrict = parts[1];
  if (!candidateDistrict || normalizedProvince === candidateDistrict) {
    return normalizedProvince;
  }

  if (DISTRICT_SUFFIX_RE.test(candidateDistrict)) {
    return `${normalizedProvince} ${candidateDistrict}`;
  }

  // 전체 도로명/지번 주소에서 두 번째 토큰이 시/군/구가 아닐 경우 뒤 토큰에서 시/군/구를 탐색합니다.
  if (parts.length > 2) {
    const matchedDistrict = parts.slice(1).find((token) => DISTRICT_SUFFIX_RE.test(token));
    if (matchedDistrict) {
      return `${normalizedProvince} ${matchedDistrict}`;
    }
    return normalizedProvince;
  }

  if (STREET_OR_LOCALITY_SUFFIX_RE.test(candidateDistrict)) {
    return normalizedProvince;
  }

  return `${normalizedProvince} ${candidateDistrict}`;
}

export function toCompactTitleKey(value: string): string {
  return (stripHtml(value) || value)
    .toLowerCase()
    .replace(/20\d{2}/g, "")
    .replace(/제\s*\d+\s*회/g, "")
    .replace(/[^가-힣a-z0-9]/g, "");
}

export function normalizeCollectedFestival(item: CollectedFestival): CollectedFestival {
  const officialUrl = normalizeOfficialUrl(item.officialUrl);
  const sourceUrl = normalizeSourceUrl(item.sourceUrl, officialUrl);
  const imageUrl = pickFestivalImage(item.name, item.imageUrl);

  return {
    ...item,
    name: stripHtml(item.name) || item.name.trim(),
    description: stripHtml(item.description),
    region: normalizeRegion(item.region),
    address: stripHtml(item.address),
    officialUrl,
    sourceUrl,
    imageUrl,
  };
}
