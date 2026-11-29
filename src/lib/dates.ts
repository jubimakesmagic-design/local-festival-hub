const DATE_ONLY_RE = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/;
const TOUR_API_DATE_RE = /^(\d{4})(\d{2})(\d{2})$/;

const KOREA_DATE_PARTS_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function isValidDate(value: Date | null | undefined): value is Date {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

function isValidCalendarDay(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() + 1 === month &&
    utc.getUTCDate() === day
  );
}

/**
 * YYYY-MM-DD (또는 YYYY.MM.DD) 입력을 서버 타임존(UTC 등)에 무관하게
 * 한국 표준시(+09:00) 시작(00:00:00) 또는 종료(23:59:59) 시각으로 파싱합니다.
 */
export function parseKoreaDateInput(value?: string | null, endOfDay = false): Date | null {
  if (!value) return null;

  const match = value.trim().match(DATE_ONLY_RE);
  if (!match) return null;

  const yearNum = Number(match[1]);
  const monthNum = Number(match[2]);
  const dayNum = Number(match[3]);

  if (!isValidCalendarDay(yearNum, monthNum, dayNum)) {
    return null;
  }

  const yyyy = String(yearNum).padStart(4, "0");
  const mm = String(monthNum).padStart(2, "0");
  const dd = String(dayNum).padStart(2, "0");
  const date = new Date(`${yyyy}-${mm}-${dd}T${endOfDay ? "23:59:59" : "00:00:00"}+09:00`);

  return isValidDate(date) ? date : null;
}

export function parseTourApiDate(value?: string | null, endOfDay = false): Date | null {
  if (!value) return null;

  const match = value.trim().match(TOUR_API_DATE_RE);
  if (!match) return null;

  const [, year, month, day] = match;
  return parseKoreaDateInput(`${year}-${month}-${day}`, endOfDay);
}

export function parseDateRangeInput(value?: string | null): { startDate: Date; endDate: Date } | null {
  if (!value) return null;

  const trimmed = value.trim();
  if (!trimmed) return null;

  const parts = trimmed.includes("~")
    ? trimmed.split("~").map((part) => part?.trim())
    : [trimmed, trimmed];

  const rawStart = parts[0];
  const rawEnd = parts[1] || rawStart;

  const startDate = parseKoreaDateInput(rawStart, false);
  const endDate = parseKoreaDateInput(rawEnd, true);

  if (!startDate || !endDate) return null;

  return normalizeDateRange(startDate, endDate);
}

export function normalizeDateRange(startDate: Date, endDate: Date) {
  if (!isValidDate(startDate) || !isValidDate(endDate)) return null;

  if (startDate <= endDate) {
    return { startDate, endDate };
  }

  return { startDate: endDate, endDate: startDate };
}

export function getFestivalNow(): Date {
  const override = process.env.FESTIVAL_NOW;
  const overriddenDate = override ? new Date(override) : null;

  return isValidDate(overriddenDate) ? overriddenDate : new Date();
}

export function getKoreaYearMonthDay(date: Date = getFestivalNow()): {
  year: number;
  month: number;
  day: number;
  isoDate: string;
  compact: string;
} {
  const parts = KOREA_DATE_PARTS_FORMATTER.formatToParts(date);
  const yearStr = parts.find((p) => p.type === "year")?.value || "2026";
  const monthStr = parts.find((p) => p.type === "month")?.value || "01";
  const dayStr = parts.find((p) => p.type === "day")?.value || "01";

  return {
    year: Number(yearStr),
    month: Number(monthStr),
    day: Number(dayStr),
    isoDate: `${yearStr}-${monthStr}-${dayStr}`,
    compact: `${yearStr}${monthStr}${dayStr}`,
  };
}

export function formatKoreaDate(value: Date | string, style: "dot" | "korean" = "dot"): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (!isValidDate(date)) return "";

  const { year, month, day } = getKoreaYearMonthDay(date);
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");

  if (style === "korean") {
    return `${year}년 ${mm}월 ${dd}일`;
  }
  return `${year}.${mm}.${dd}`;
}

export function formatKoreaDateRange(
  startValue: Date | string,
  endValue: Date | string,
  style: "dot" | "korean" = "dot",
): string {
  const startText = formatKoreaDate(startValue, style);
  const endText = formatKoreaDate(endValue, style);
  if (!startText) return endText;
  if (!endText || startText === endText) {
    return `${startText} (당일)`;
  }
  return `${startText} - ${endText}`;
}

/**
 * 개최 월(1~12) 필터가 연말·연초 경계(예: 2025년 겨울, 2026년, 2027년 겨울·봄)에서도
 * 누락 없이 동작하도록 기준 연도 전후 3개 연도의 KST 월간 범위를 반환합니다.
 */
export function getMonthOverlapRanges(
  month: number,
  referenceDate: Date = getFestivalNow(),
): Array<{ startDate: Date; endDate: Date }> {
  if (!Number.isInteger(month) || month < 1 || month > 12) return [];

  const { year: baseYear } = getKoreaYearMonthDay(referenceDate);
  const candidateYears = [baseYear - 1, baseYear, baseYear + 1];
  const mm = String(month).padStart(2, "0");

  return candidateYears.map((yr) => {
    const lastDay = new Date(Date.UTC(yr, month, 0)).getUTCDate();
    const dd = String(lastDay).padStart(2, "0");
    return {
      startDate: new Date(`${yr}-${mm}-01T00:00:00+09:00`),
      endDate: new Date(`${yr}-${mm}-${dd}T23:59:59+09:00`),
    };
  });
}
