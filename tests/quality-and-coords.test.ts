import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  extractUrlFromHtml,
  isSpecificSourceUrl,
  normalizeOfficialUrl,
  normalizeRegion,
  parsePositiveIntId,
  stripHtml,
} from "../src/lib/collectors/quality";
import { findUniqueRegionByDistrict, resolveKoreaCoordinates } from "../src/lib/korea-coords";
import { formatKoreaDateRange, getMonthOverlapRanges, parseKoreaDateInput } from "../src/lib/dates";

describe("URL quality and ID validation", () => {
  it("allows legitimate Korean news/government CMS URLs with idxno or id params", () => {
    assert.equal(
      normalizeOfficialUrl("https://www.localnews.co.kr/news/articleView.html?idxno=20261129"),
      "https://www.localnews.co.kr/news/articleView.html?idxno=20261129",
    );
    assert.equal(
      normalizeOfficialUrl("https://www.example.go.kr/board/view?id=20261129"),
      "https://www.example.go.kr/board/view?id=20261129",
    );
  });

  it("blocks known fake placeholder URLs and unsafe protocols", () => {
    assert.equal(normalizeOfficialUrl("https://korean.visitkorea.or.kr/detail?cotid=mud_2026"), undefined);
    assert.equal(normalizeOfficialUrl("javascript:alert(1)"), undefined);
  });

  it("distinguishes specific source URLs from generic root/portal pages", () => {
    assert.equal(isSpecificSourceUrl("https://korean.visitkorea.or.kr/main/fes_main.do"), false);
    assert.equal(isSpecificSourceUrl("https://www.data.go.kr/data/15013104/standard.do"), false);
    assert.equal(isSpecificSourceUrl("https://news.google.com/rss/search?q=축제"), false);
    assert.equal(isSpecificSourceUrl("https://www.heyri.net"), false);
    assert.equal(isSpecificSourceUrl("https://www.wando.go.kr/tour"), true);
    assert.equal(isSpecificSourceUrl("https://www.localnews.co.kr/news/articleView.html?idxno=20261129"), true);
  });

  it("strictly validates positive 32-bit integer IDs", () => {
    assert.equal(parsePositiveIntId("1"), 1);
    assert.equal(parsePositiveIntId("122"), 122);
    assert.equal(parsePositiveIntId("1.5"), null);
    assert.equal(parsePositiveIntId("1e30"), null);
    assert.equal(parsePositiveIntId("0"), null);
    assert.equal(parsePositiveIntId("-3"), null);
    assert.equal(parsePositiveIntId(" "), null);
    assert.equal(parsePositiveIntId("99999999999"), null);
  });
});

describe("region normalization and coordinate resolution", () => {
  it("normalizes Sejong street addresses and special-province shorthand cleanly", () => {
    assert.equal(normalizeRegion("세종특별자치시 한누리대로 2130"), "세종");
    assert.equal(normalizeRegion("세종시 보람동"), "세종");
    assert.equal(normalizeRegion("전북자치도 전주시 완산구"), "전북 전주시");
    assert.equal(normalizeRegion("강원자치도 강릉시 경포로 365"), "강원 강릉시");
    assert.equal(normalizeRegion("경기도 광주시 곤지암읍"), "경기 광주시");
    assert.equal(normalizeRegion("전국 마포구"), "전국");
    assert.equal(normalizeRegion("전남광주통합 여수시"), "전남 여수시");
    assert.equal(normalizeRegion("전남광주통합 남구"), "광주 남구");
    assert.equal(
      stripHtml("2026 광주문화예술교육축제 &lsquo;아트날라리&rsquo; &middot; 개막"),
      "2026 광주문화예술교육축제 ‘아트날라리’ · 개막",
    );
    assert.equal(
      extractUrlFromHtml('<a href="https://www.example.go.kr/fest/2026" target="_blank">공식 홈페이지</a>'),
      "https://www.example.go.kr/fest/2026",
    );
  });

  it("checks address candidate before falling back to province center", () => {
    const coords = resolveKoreaCoordinates("경기", "경기도 가평군 가평읍 자라섬로 60");
    assert.deepEqual(coords, { latitude: 37.8315, longitude: 127.5095 });

    const gwangjuGyeonggi = resolveKoreaCoordinates("경기 광주시", null);
    assert.deepEqual(gwangjuGyeonggi, { latitude: 37.4294, longitude: 127.2551 });

    const gangdong = resolveKoreaCoordinates("서울 강동구", null);
    assert.deepEqual(gangdong, { latitude: 37.5301, longitude: 127.1238 });

    assert.equal(findUniqueRegionByDistrict("마포구"), "서울 마포구");
    assert.equal(findUniqueRegionByDistrict("중구"), null);
  });
});

describe("KST date utilities", () => {
  it("formats single-day festivals without duplicate dates", () => {
    const start = parseKoreaDateInput("2027-01-01", false)!;
    const end = parseKoreaDateInput("2027-01-01", true)!;
    assert.equal(formatKoreaDateRange(start, end, "dot"), "2027.01.01 (당일)");
    assert.equal(formatKoreaDateRange(start, end, "korean"), "2027년 01월 01일 (당일)");

    const multiEnd = parseKoreaDateInput("2027-01-31", true)!;
    assert.equal(formatKoreaDateRange(start, multiEnd, "dot"), "2027.01.01 - 2027.01.31");
  });

  it("rejects impossible calendar dates and builds 3-year month overlap ranges", () => {
    assert.equal(parseKoreaDateInput("2026-02-30"), null);
    const ranges = getMonthOverlapRanges(1, new Date("2026-11-29T12:00:00+09:00"));
    assert.equal(ranges.length, 3);
    assert.equal(ranges[0].startDate.toISOString(), "2024-12-31T15:00:00.000Z");
    assert.equal(ranges[2].startDate.toISOString(), "2026-12-31T15:00:00.000Z");
  });
});
