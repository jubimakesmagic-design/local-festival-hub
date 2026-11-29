import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  matchFestivalBudget,
  parseLofin365OpenApiResponse,
  parseLofin365SheetResponse,
} from "../src/lib/collectors/lofin365Budget";
import { matchMcstDesignation } from "../src/lib/collectors/mcstDesignated";
import {
  evaluateFestivalPerks,
  extractTextPerkSignals,
  formatBudgetCompactBadge,
  formatBudgetKorean,
} from "../src/lib/collectors/perks";
import {
  extractVisibleTextFromHtml,
  isPrivateOrReservedIp,
  parseGoogleNewsPerkItems,
} from "../src/lib/collectors/perkWebScanner";

describe("Lofin365 EVFTCT budget parser and matcher", () => {
  it("parses both OpenAPI and public Sheet JSON formats and matches latest fiscal year accurately", () => {
    const openApi = parseLofin365OpenApiResponse(
      JSON.stringify({
        EVFTCT: [
          {
            head: [
              { list_total_count: 1 },
              { RESULT: { CODE: "INFO-000", MESSAGE: "정상 처리되었습니다." } },
            ],
          },
          {
            row: [
              {
                fyr: "2024",
                wa_laf_hg_nm: "서울",
                laf_hg_nm: "서울본청",
                event_fstv_nm: "왕궁수문장 교대의식 재현",
                biz_cn: "전통복식 체험",
                tott_amt: 2091174500,
                nc_amt: 2091174500,
              },
            ],
          },
        ],
      }),
    );

    const sheet = parseLofin365SheetResponse(
      JSON.stringify({
        resultList: [
          {
            fyr: "2025",
            waLafHgNm: "서울",
            lafHgNm: "서울본청",
            eventFstvNm: "왕궁수문장 교대의식 재현",
            bizCn: "왕궁수문장 교대의식 및 전통체험",
            tottAmt: 2179446050,
            ncAmt: 2179446050,
          },
          {
            fyr: "2025",
            waLafHgNm: "강원",
            lafHgNm: "강원 화천군",
            eventFstvNm: "2025 얼음나라 화천산천어축제",
            bizCn: "산천어 얼음낚시 및 전국 얼음축구대회",
            tottAmt: 3500000000,
            ncAmt: 2900000000,
          },
        ],
      }),
    );

    const all = [...openApi.records, ...sheet];
    const seoulMatch = matchFestivalBudget("서울 왕궁수문장 교대의식", "서울 중구", all);
    assert.ok(seoulMatch);
    assert.equal(seoulMatch.fyr, 2025);
    assert.equal(seoulMatch.budgetManwon, 217945);

    const hwacheonMatch = matchFestivalBudget("2027 화천산천어축제", "강원 화천군", all);
    assert.ok(hwacheonMatch);
    assert.equal(hwacheonMatch.budgetManwon, 350000);

    // 다른 지역 축제는 매칭되지 않아야 합니다.
    const wrongProvince = matchFestivalBudget("2027 화천산천어축제", "부산 해운대구", all);
    assert.equal(wrongProvince, null);
  });
});

describe("MCST designated festival matcher", () => {
  it("matches official 2026~2027 cultural tourism and honorary festivals without false positives", () => {
    const strawberry = matchMcstDesignation("제28회 논산딸기축제", "충남 논산시");
    assert.ok(strawberry);
    assert.equal(strawberry.tier, "CULTURAL_TOURISM");

    const hwacheon = matchMcstDesignation("2027 얼음나라화천 산천어축제", "강원 화천군");
    assert.ok(hwacheon);
    assert.equal(hwacheon.tier, "HONORARY");

    // 같은 논산시이지만 다른 축제(곶감축제)는 오탐하지 않아야 합니다.
    const gotgam = matchMcstDesignation("논산 양촌곶감축제", "충남 논산시");
    assert.equal(gotgam, null);
  });
});

describe("festival perk extraction and scoring", () => {
  it("formats KRW budgets cleanly in 만 원 / 억 원", () => {
    assert.equal(formatBudgetKorean(217945), "21.8억 원");
    assert.equal(formatBudgetKorean(100000), "10억 원");
    assert.equal(formatBudgetKorean(8500), "8,500만 원");
    assert.equal(formatBudgetCompactBadge(217945), "예산 21.8억");
  });

  it("extracts contests and prize events accurately without 대전 city false positives or negative phrases", () => {
    const daejeonOnly = extractTextPerkSignals(
      "대전광역시 동구에서 열리는 2026 대전 빵축제입니다. 지역 빵집이 참여합니다.",
      "공공 API",
    );
    assert.equal(daejeonOnly.filter((h) => h.kind === "contest").length, 0);

    const negativeOnly = extractTextPerkSignals(
      "별도 경품 없음. 무료 시식 불가하며 추첨 종료됨.",
      "공공 API",
    );
    assert.equal(negativeOnly.length, 0);

    const rich = extractTextPerkSignals(
      "전국 가요제 및 총상금 1,000만 원 경연대회가 열립니다. 스탬프 투어 완주 시 기념품 증정 및 경품 추첨 이벤트 진행!",
      "공식 홈페이지",
      "https://example.go.kr/festival",
    );
    assert.ok(rich.some((h) => h.kind === "contest"));
    assert.ok(rich.some((h) => h.kind === "prize"));
  });

  it("computes combined benefitScore and flags from Option 1 + Option 2 signals", () => {
    const evaluated = evaluateFestivalPerks({
      name: "2027 화천산천어축제",
      region: "강원 화천군",
      description: "전국 낚시대회와 경품 추첨, 무료 시식 행사가 함께 진행됩니다.",
      sponsorInfo: "주최: 화천군 · 후원: 문화체육관광부",
      officialUrl: "https://www.narafestival.com/01_icenara/",
      existingBudgetManwon: 350000,
      existingBudgetYear: 2025,
    });

    assert.equal(evaluated.isMajorDesignated, true);
    assert.equal(evaluated.hasNationalContest, true);
    assert.equal(evaluated.hasPrizeEvent, true);
    assert.ok(evaluated.benefitScore >= 90);
    assert.ok(evaluated.highlights.some((h) => h.kind === "budget"));
    assert.ok(evaluated.highlights.some((h) => h.kind === "designation"));
    assert.ok(evaluated.highlights.some((h) => h.kind === "contest"));
    assert.ok(evaluated.highlights.some((h) => h.kind === "prize"));
  });
});

describe("Option 2 web & Google News RSS perk scanner safeguards", () => {
  it("blocks private and reserved IP addresses to prevent SSRF", () => {
    assert.equal(isPrivateOrReservedIp("127.0.0.1"), true);
    assert.equal(isPrivateOrReservedIp("10.0.0.5"), true);
    assert.equal(isPrivateOrReservedIp("169.254.169.254"), true);
    assert.equal(isPrivateOrReservedIp("172.16.10.1"), true);
    assert.equal(isPrivateOrReservedIp("192.168.0.1"), true);
    assert.equal(isPrivateOrReservedIp("::1"), true);
    assert.equal(isPrivateOrReservedIp("fe80::1"), true);
    assert.equal(isPrivateOrReservedIp("8.8.8.8"), false);
    assert.equal(isPrivateOrReservedIp("1.1.1.1"), false);
  });

  it("strips scripts/styles from HTML and parses relevant recent Google News RSS items", () => {
    const text = extractVisibleTextFromHtml(
      "<html><head><style>.a{color:red}</style><script>const x='경품';</script></head><body><h1>스탬프 투어 기념품 증정</h1></body></html>",
    );
    assert.equal(text.includes("const x"), false);
    assert.equal(text.includes("스탬프 투어 기념품 증정"), true);

    const rss = `<?xml version="1.0" encoding="UTF-8"?><rss><channel>
      <item>
        <title><![CDATA[논산 양촌곶감축제 개막… 스탬프 투어 경품 추첨 풍성 - 충청일보]]></title>
        <link>https://news.google.com/rss/articles/test1</link>
        <pubDate>Fri, 27 Nov 2026 09:00:00 GMT</pubDate>
        <source url="https://www.ccdailynews.com">충청일보</source>
      </item>
      <item>
        <title><![CDATA[무관한 타지역 경품 행사 - 다른일보]]></title>
        <link>https://news.google.com/rss/articles/test2</link>
        <pubDate>Fri, 27 Nov 2026 09:00:00 GMT</pubDate>
      </item>
      <item>
        <title><![CDATA[논산 양촌곶감축제 2020년 옛 경품 기사]]></title>
        <link>https://news.google.com/rss/articles/test3</link>
        <pubDate>Fri, 27 Nov 2020 09:00:00 GMT</pubDate>
      </item>
    </channel></rss>`;

    const hits = parseGoogleNewsPerkItems(
      rss,
      "논산 양촌곶감축제",
      new Date("2026-11-29T12:00:00+09:00"),
    );
    assert.equal(hits.length, 1);
    assert.equal(hits[0].kind, "prize");
    assert.equal(hits[0].sourceLabel, "언론 보도 (충청일보)");
    assert.equal(hits[0].sourceUrl, "https://news.google.com/rss/articles/test1");
  });
});
