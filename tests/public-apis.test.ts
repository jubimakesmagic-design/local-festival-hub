import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { db } from "../src/lib/db";
import {
  getBusanFestivalApiKey,
  getKcisaApiKey,
  getPublicApiIntegrationStatuses,
  getSeoulOpenApiKey,
  getStandardFestivalApiKey,
  getVisitKoreaApiKey,
} from "../src/lib/collectors/config";
import {
  encodeDataGoKrKey,
  extractDataGoKrError,
  extractKoreanDateRangeFromText,
  inferFestivalCategory,
  isFestivalLikeEvent,
  isRelevantFestivalWindow,
} from "../src/lib/collectors/http";
import {
  buildVisitKoreaPrograms,
  parseVisitKoreaPageResponse,
} from "../src/lib/collectors/visitKoreaCollector";
import {
  mapStandardFestivalItem,
  parseStandardFestivalPageResponse,
} from "../src/lib/collectors/standardFestivalCollector";
import {
  mapKcisaCultureItem,
  parseKcisaPageResponse,
} from "../src/lib/collectors/kcisaCultureCollector";
import {
  mapSeoulEventRow,
  parseSeoulEventPageResponse,
} from "../src/lib/collectors/seoulOpenApiCollector";
import {
  mapGyeonggiEventRow,
  parseGyeonggiPageResponse,
} from "../src/lib/collectors/gyeonggiOpenApiCollector";
import {
  mapBusanFestivalItem,
  parseBusanFestivalPageResponse,
} from "../src/lib/collectors/busanFestivalCollector";
import { syncFestivals } from "../src/lib/collectors/sync";
import type { FestivalCollector } from "../src/lib/collectors/types";
import { calculateTrustScore } from "../src/lib/trust-score";

const REF_NOW = new Date("2026-11-29T12:00:00+09:00");

after(async () => {
  await db.$disconnect();
});

function withEnv(
  overrides: Record<string, string | undefined>,
  fn: () => void,
) {
  const keys = Object.keys(overrides);
  const previous = new Map<string, string | undefined>();
  for (const key of keys) {
    previous.set(key, process.env[key]);
    const next = overrides[key];
    if (next === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = next;
    }
  }

  try {
    fn();
  } finally {
    for (const [key, value] of previous.entries()) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
}

describe("public API configuration resolution", () => {
  it("activates all four data.go.kr collectors with a single DATA_GO_KR_API_KEY and honors per-API overrides", () => {
    withEnv(
      {
        DATA_GO_KR_API_KEY: "shared-datagokr-key",
        VISIT_KOREA_API_KEY: undefined,
        STANDARD_FESTIVAL_API_KEY: "override-standard-key",
        KCISA_API_KEY: undefined,
        BUSAN_FESTIVAL_API_KEY: undefined,
        SEOUL_OPEN_API_KEY: "your_seoul_key_placeholder",
        GYEONGGI_OPEN_API_KEY: undefined,
        GEMINI_API_KEY: undefined,
      },
      () => {
        assert.equal(getVisitKoreaApiKey(), "shared-datagokr-key");
        assert.equal(getStandardFestivalApiKey(), "override-standard-key");
        assert.equal(getKcisaApiKey(), "shared-datagokr-key");
        assert.equal(getBusanFestivalApiKey(), "shared-datagokr-key");
        assert.equal(getSeoulOpenApiKey(), null);

        const statuses = getPublicApiIntegrationStatuses();
        const official = statuses.filter((s) => !s.optionalSupplementary);
        assert.equal(official.length, 7);
        // DATA_GO_KR_API_KEY 4종 + 지방재정365 공개 데이터 자동 연동 1종 = 5종 활성
        assert.equal(official.filter((s) => s.configured).length, 5);
      },
    );
  });
});

describe("public API HTTP and parsing helpers", () => {
  it("avoids double-encoding already percent-encoded data.go.kr keys", () => {
    assert.equal(encodeDataGoKrKey("abc+def/ghi=="), "abc%2Bdef%2Fghi%3D%3D");
    assert.equal(encodeDataGoKrKey("abc%2Bdef%2Fghi%3D%3D"), "abc%2Bdef%2Fghi%3D%3D");
  });

  it("extracts data.go.kr gateway errors from both JSON and XML bodies", () => {
    const xmlErr = `<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>SERVICE ERROR</errMsg><returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg><returnReasonCode>30</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>`;
    const parsedXml = extractDataGoKrError(xmlErr);
    assert.ok(parsedXml?.includes("30"));
    assert.ok(parsedXml?.includes("SERVICE_KEY_IS_NOT_REGISTERED_ERROR"));

    const jsonErr = JSON.stringify({
      OpenAPI_ServiceResponse: {
        cmmMsgHeader: {
          returnReasonCode: "22",
          returnAuthMsg: "LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR",
        },
      },
    });
    const parsedJson = extractDataGoKrError(jsonErr);
    assert.ok(parsedJson?.includes("22"));
    assert.ok(parsedJson?.includes("LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR"));

    assert.equal(extractDataGoKrError('{"response":{"header":{"resultCode":"0000"}}}'), null);
  });

  it("parses Korean free-text date ranges including year rollover and single-day events", () => {
    const full = extractKoreanDateRangeFromText("2026.10.03 ~ 2026.10.18");
    assert.ok(full);
    assert.equal(full.startDate.toISOString(), new Date("2026-10-03T00:00:00+09:00").toISOString());
    assert.equal(full.endDate.toISOString(), new Date("2026-10-18T23:59:59+09:00").toISOString());

    const rollover = extractKoreanDateRangeFromText("2026년 12월 28일 ~ 1월 3일");
    assert.ok(rollover);
    assert.equal(rollover.startDate.toISOString(), new Date("2026-12-28T00:00:00+09:00").toISOString());
    assert.equal(rollover.endDate.toISOString(), new Date("2027-01-03T23:59:59+09:00").toISOString());

    const single = extractKoreanDateRangeFromText("매년 2026.11.14 하루 진행");
    assert.ok(single);
    assert.equal(single.startDate.toISOString(), new Date("2026-11-14T00:00:00+09:00").toISOString());
    assert.equal(single.endDate.toISOString(), new Date("2026-11-14T23:59:59+09:00").toISOString());

    assert.equal(extractKoreanDateRangeFromText("매년 가을 중 개최 예정"), null);
  });

  it("classifies categories, festival-like events, and relevant time windows", () => {
    assert.equal(inferFestivalCategory("자라섬 재즈 페스티벌"), "MUSIC");
    assert.equal(inferFestivalCategory("횡성 한우 축제"), "FOOD");
    assert.equal(inferFestivalCategory("해운대 빛축제"), "ART");
    assert.equal(inferFestivalCategory("진해 군항제 벚꽃 축제"), "NATURE");
    assert.equal(inferFestivalCategory("강릉 단오제 전통 문화행사"), "CULTURE");

    assert.equal(isFestivalLikeEvent("서울 빛초롱축제", "문화"), true);
    assert.equal(isFestivalLikeEvent("국립극장 정기 연극 공연", "연극"), false);

    assert.equal(
      isRelevantFestivalWindow(
        new Date("2026-12-10T00:00:00+09:00"),
        new Date("2026-12-25T23:59:59+09:00"),
        REF_NOW,
      ),
      true,
    );
    assert.equal(
      isRelevantFestivalWindow(
        new Date("2019-05-01T00:00:00+09:00"),
        new Date("2019-05-05T23:59:59+09:00"),
        REF_NOW,
      ),
      false,
    );
  });
});

describe("TourAPI KorService2 parser and program builder", () => {
  it("parses paginated responses and builds deduplicated program entries", () => {
    const parsed = parseVisitKoreaPageResponse(
      JSON.stringify({
        response: {
          header: { resultCode: "0000", resultMsg: "OK" },
          body: {
            totalCount: 142,
            items: {
              item: { title: "화천산천어축제", contentid: "1001" },
            },
          },
        },
      }),
    );
    assert.equal(parsed.totalCount, 142);
    assert.equal(parsed.items.length, 1);

    const empty = parseVisitKoreaPageResponse(
      JSON.stringify({
        response: {
          header: { resultCode: "0000", resultMsg: "OK" },
          body: { totalCount: 0, items: "" },
        },
      }),
    );
    assert.equal(empty.items.length, 0);

    const programs = buildVisitKoreaPrograms(
      {
        playtime: "09:00~18:00",
        program: "얼음낚시, 맨손잡기 체험",
        subevent: "선등거리 점등식",
      },
      [
        { infoname: "행사소개", infotext: "겨울 화천천 대표 프로그램" },
        { infoname: "무관한항목", infotext: "무시됨" },
      ],
    );
    assert.equal(programs.length, 3);
    assert.equal(programs[0].name, "행사소개");
    assert.equal(programs[0].time, "09:00~18:00");
  });
});

describe("Standard Festival (MOIS) collector parser and mapper", () => {
  it("parses both array and nested item schemas and maps exact coordinates while filtering stale rows", () => {
    const parsed = parseStandardFestivalPageResponse(
      JSON.stringify({
        response: {
          header: { resultCode: "00", resultMsg: "NORMAL_SERVICE" },
          body: {
            totalCount: 2,
            items: [
              {
                fstvlNm: "임실 산타축제",
                opar: "임실치즈테마파크",
                fstvlStartDate: "2026-12-24",
                fstvlEndDate: "2026-12-27",
                fstvlCo: "산타 퍼레이드 및 치즈 체험, 공영주차장 완비",
                auspcInsttNm: "임실군청",
                phoneNumber: "063-640-2345",
                homepageUrl: "https://www.imsil.go.kr/tour/index.imsil",
                rdnmadr: "전북특별자치도 임실군 성수면 도인2길 50",
                latitude: "35.630512",
                longitude: "127.302145",
              },
              {
                fstvlNm: "2019 종료된 옛축제",
                fstvlStrdt: "2019-05-01",
                fstvlEnddt: "2019-05-03",
                rdnmadr: "강원도 춘천시",
              },
            ],
          },
        },
      }),
    );

    assert.equal(parsed.totalCount, 2);
    assert.equal(parsed.items.length, 2);

    const active = mapStandardFestivalItem(parsed.items[0], "전국문화축제표준데이터", REF_NOW);
    assert.ok(active);
    assert.equal(active.region, "전북 임실군");
    assert.equal(active.hasExactCoords, true);
    assert.equal(active.latitude, 35.630512);
    assert.equal(active.longitude, 127.302145);
    assert.equal(active.hasParking, true);

    const stale = mapStandardFestivalItem(parsed.items[1], "전국문화축제표준데이터", REF_NOW);
    assert.equal(stale, null);
  });

  it("supports top-level { header, body } live envelope, '+' cleanup, and integrated province names", () => {
    const parsed = parseStandardFestivalPageResponse(
      JSON.stringify({
        header: { resultCode: "00", resultMsg: "NORMAL SERVICE." },
        body: {
          totalCount: 1,
          items: {
            item: [
              {
                fstvlNm: "광주 추억의 충장축제",
                opar: "금남로+충장로+5.18민주광장 일원",
                fstvlStartDate: "2026-12-07",
                fstvlEndDate: "2026-12-11",
                fstvlCo: "충장 퍼레이드+K-뷰티쇼",
                auspcInsttNm: "전남광주통합특별시 동구+충장축제위원회",
                rdnmadr: "전남광주통합특별시 동구 금남로 220",
                latitude: "35.14935078",
                longitude: "126.9161135",
              },
            ],
          },
        },
      }),
    );

    assert.equal(parsed.totalCount, 1);
    const mapped = mapStandardFestivalItem(parsed.items[0], "전국문화축제표준데이터", REF_NOW);
    assert.ok(mapped);
    assert.equal(mapped.region, "광주 동구");
    assert.ok(mapped.description?.includes("충장 퍼레이드, K-뷰티쇼"));
  });
});

describe("KCISA Culture Portal collector parser and mapper", () => {
  it("parses XML responses (including CDATA) and filters non-festival performances", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <response>
        <header><resultCode>00</resultCode><resultMsg>OK</resultMsg></header>
        <body>
          <totalCount>2</totalCount>
          <items>
            <item>
              <seq>98765</seq>
              <title><![CDATA[강릉 겨울 커피 페스티벌]]></title>
              <startDate>20261205</startDate>
              <endDate>20261208</endDate>
              <place>강릉 안목해변 일원</place>
              <realmName>축제</realmName>
              <area>강원</area>
              <sigungu>강릉시</sigungu>
              <imgUrl>https://www.culture.go.kr/upload/coffee.jpg</imgUrl>
              <gpsX>128.9472</gpsX>
              <gpsY>37.7725</gpsY>
            </item>
            <item>
              <seq>98766</seq>
              <title>햄릿 정기 연극</title>
              <startDate>20261205</startDate>
              <endDate>20261208</endDate>
              <place>대학로 소극장</place>
              <realmName>연극</realmName>
              <area>서울</area>
            </item>
          </items>
        </body>
      </response>`;

    const parsed = parseKcisaPageResponse(xml);
    assert.equal(parsed.totalCount, 2);
    assert.equal(parsed.items.length, 2);

    const festival = mapKcisaCultureItem(parsed.items[0], "문화포털", REF_NOW);
    assert.ok(festival);
    assert.equal(festival.region, "강원 강릉시");
    assert.equal(festival.category, "FOOD");
    assert.equal(festival.hasExactCoords, true);
    assert.equal(festival.latitude, 37.7725);
    assert.equal(festival.longitude, 128.9472);
    assert.equal(festival.imageUrl, "https://www.culture.go.kr/upload/coffee.jpg");
    assert.equal(
      festival.sourceUrl,
      "https://www.culture.go.kr/perform/performView.do?seq=98765",
    );

    const play = mapKcisaCultureItem(parsed.items[1], "문화포털", REF_NOW);
    assert.equal(play, null);

    // serviceTp=B 실제 응답: 이중 엔티티 보존 + 비축제 안내 공지 차단 검증
    const notice = mapKcisaCultureItem(
      {
        seq: "111",
        serviceName: "행사/축제",
        realmName: "행사/축제",
        title: "서울영화센터 단체관람 할인 안내",
        startDate: "20261201",
        endDate: "20261231",
        area: "서울",
      },
      "문화포털",
      REF_NOW,
    );
    assert.equal(notice, null);

    const nightEvent = mapKcisaCultureItem(
      {
        seq: "112",
        serviceName: "행사/축제",
        realmName: "행사/축제",
        title: "2026 화성행궁 &amp;lt;야간개장&amp;gt;",
        startDate: "20261201",
        endDate: "20261231",
        area: "경기",
        sigungu: "수원시",
        thumbnail: "http://www.culture.go.kr/upload/test.jpg",
      },
      "문화포털",
      REF_NOW,
    );
    assert.ok(nightEvent);
    assert.equal(nightEvent.name, "2026 화성행궁 <야간개장>");
    assert.equal(nightEvent.imageUrl, "https://www.culture.go.kr/upload/test.jpg");

    const seminar = mapKcisaCultureItem(
      {
        seq: "113",
        serviceName: "행사/축제",
        realmName: "행사/축제",
        title: "2026 관광업 AX 세미나",
        startDate: "20261201",
        endDate: "20261202",
        area: "서울",
        sigungu: "강남구",
      },
      "문화포털",
      REF_NOW,
    );
    assert.equal(seminar, null);

    const onlineEvent = mapKcisaCultureItem(
      {
        seq: "114",
        serviceName: "행사/축제",
        realmName: "행사/축제",
        title: "온라인 캘린더 축제 이벤트",
        startDate: "20261201",
        endDate: "20261231",
        area: "온라인",
        place: "온라인",
      },
      "문화포털",
      REF_NOW,
    );
    assert.equal(onlineEvent, null);
  });
});

describe("Seoul Open API collector parser and mapper", () => {
  it("handles INFO-200 empty results, errors, and exact LAT/LOT mapping", () => {
    const empty = parseSeoulEventPageResponse(
      JSON.stringify({ RESULT: { CODE: "INFO-200", MESSAGE: "해당하는 데이터가 없습니다." } }),
    );
    assert.equal(empty.totalCount, 0);
    assert.equal(empty.rows.length, 0);

    assert.throws(() =>
      parseSeoulEventPageResponse(
        JSON.stringify({ RESULT: { CODE: "ERROR-337", MESSAGE: "일별 트래픽 초과" } }),
      ),
    );

    const ok = parseSeoulEventPageResponse(
      JSON.stringify({
        culturalEventInfo: {
          list_total_count: 1,
          RESULT: { CODE: "INFO-000", MESSAGE: "정상 처리되었습니다" },
          row: [
            {
              CODENAME: "축제-문화/예술",
              GUNAME: "종로구",
              TITLE: "2026 서울 빛초롱축제",
              PLACE: "청계광장 및 청계천 일원",
              ORG_NAME: "서울관광재단",
              USE_TRGT: "전연령",
              USE_FEE: "무료",
              PROGRAM: "한지 등불 전시 및 소원등 띄우기",
              PRO_TIME: "18:00~22:00",
              MAIN_IMG: "https://culture.seoul.go.kr/cmmn/file/getImage.do?atchFileId=test",
              HMPG_ADDR: "https://culture.seoul.go.kr/culture/culture/cultureEvent/view.do?cultcode=123",
              ORG_LINK: "https://stolantern.com",
              STRTDATE: "2026-12-11 00:00:00.0",
              END_DATE: "2027-01-24 00:00:00.0",
              LAT: "37.5691",
              LOT: "126.9787",
            },
          ],
        },
      }),
    );

    const mapped = mapSeoulEventRow(ok.rows[0], "서울 열린데이터광장", REF_NOW);
    assert.ok(mapped);
    assert.equal(mapped.region, "서울 종로구");
    assert.equal(mapped.hasExactCoords, true);
    assert.equal(mapped.latitude, 37.5691);
    assert.equal(mapped.longitude, 126.9787);
    assert.equal(mapped.officialUrl, "https://stolantern.com/");
    assert.equal(mapped.programs?.length, 1);
    assert.equal(mapped.programs?.[0].time, "18:00~22:00");
  });
});

describe("Gyeonggi Open API collector parser and mapper", () => {
  it("parses GGCULTUREVENTSTUS payload, rejects auth errors, and filters to festivals", () => {
    assert.throws(() =>
      parseGyeonggiPageResponse(
        JSON.stringify({ RESULT: { CODE: "ERROR-290", MESSAGE: "인증키가 유효하지 않습니다." } }),
      ),
    );

    const parsed = parseGyeonggiPageResponse(
      JSON.stringify({
        GGCULTUREVENTSTUS: [
          {
            head: [
              { list_total_count: 1 },
              { RESULT: { CODE: "INFO-000", MESSAGE: "정상 처리되었습니다." } },
            ],
          },
          {
            row: [
              {
                TITLE: "수원화성 겨울 빛 페스타",
                CATEGORY_NM: "축제",
                BEGIN_DE: "2026-12-05",
                END_DE: "2026-12-20",
                EVENT_TM_INFO: "17:00~21:00",
                PARTCPT_EXPN_INFO: "무료",
                HOST_INST_NM: "수원문화재단",
                HMPG_URL: "https://www.swcf.or.kr/festival/winter",
                EVENT_PLC: "화성행궁 광장",
                SIGUN_NM: "수원시",
              },
            ],
          },
        ],
      }),
    );

    const mapped = mapGyeonggiEventRow(parsed.rows[0], "경기데이터드림", REF_NOW);
    assert.ok(mapped);
    assert.equal(mapped.region, "경기 수원시");
    assert.equal(mapped.hasExactCoords, false);
    assert.equal(mapped.programs?.[0].time, "17:00~21:00");
  });
});

describe("Busan Festival collector parser and mapper", () => {
  it("parses getFestivalKr JSON and extracts Korean free-text dates and exact coordinates", () => {
    const parsed = parseBusanFestivalPageResponse(
      JSON.stringify({
        getFestivalKr: {
          header: { code: "00", message: "NORMAL_CODE" },
          totalCount: 1,
          item: [
            {
              UC_SEQ: 412,
              MAIN_TITLE: "해운대 빛축제(한,영, 중간,중번,일)",
              GUGUN_NM: "해운대구",
              LAT: 35.158698,
              LNG: 129.160384,
              ADDR1: "부산광역시 해운대구 해운대해변로 264",
              HOMEPAGE_URL: "https://www.haeundae.go.kr/tour/index.do",
              USAGE_DAY: "2026.11.28 ~ 2027.01.31",
              USAGE_DAY_WEEK_AND_TIME: "점등 18:00~23:00",
              USAGE_AMOUNT: "무료",
              TRFC_INFO: "해운대역 도보 10분, 공영주차장 이용 가능",
              MAIN_IMG_NORMAL: "https://www.visitbusan.net/uploadImgs/files/cntnts/test.jpg",
              ITEMCNTNTS: "해운대 겨울 바다를 밝히는 대형 미디어 파사드 빛축제입니다.",
            },
          ],
        },
      }),
    );

    const mapped = mapBusanFestivalItem(parsed.items[0], "부산축제정보서비스", REF_NOW);
    assert.ok(mapped);
    assert.equal(mapped.name, "해운대 빛축제");
    assert.equal(mapped.region, "부산 해운대구");
    assert.equal(mapped.category, "ART");
    assert.equal(mapped.hasExactCoords, true);
    assert.equal(mapped.latitude, 35.158698);
    assert.equal(mapped.longitude, 129.160384);
    assert.equal(mapped.hasParking, true);
    assert.equal(mapped.programs?.length, 1);
  });
});

describe("trust score and multi-API sync engine integration", () => {
  it("treats PUBLIC_STANDARD and CULTURE_PORTAL as official public sources", () => {
    const standardScore = calculateTrustScore({
      hasOfficialUrl: true,
      sourceTypes: ["PUBLIC_STANDARD"],
      hasDate: true,
      hasAddress: true,
      hasParkingOrShuttle: false,
      hasUsableSourceUrl: true,
      sourceCount: 1,
      hasDescription: true,
    });
    const cultureScore = calculateTrustScore({
      hasOfficialUrl: true,
      sourceTypes: ["CULTURE_PORTAL"],
      hasDate: true,
      hasAddress: true,
      hasParkingOrShuttle: false,
      hasUsableSourceUrl: true,
      sourceCount: 1,
      hasDescription: true,
    });
    assert.ok(standardScore >= 85);
    assert.equal(standardScore, cultureScore);
  });

  it("merges multi-API sources, upgrades coarse coords to exact GPS, populates programs, and isolates failures", async () => {
    const testFestivalName = "__TEST_OPTION_A_교차검증_축제__";
    const startDate = new Date("2026-12-20T00:00:00+09:00");
    const endDate = new Date("2026-12-22T23:59:59+09:00");

    const standardStub: FestivalCollector = {
      id: "test-standard",
      sourceName: "테스트 표준데이터",
      sourceType: "PUBLIC_STANDARD",
      async collect() {
        return [];
      },
      async collectWithStatus() {
        return {
          mode: "live",
          items: [
            {
              name: testFestivalName,
              description: "기초지자체 표준 등록 정보",
              region: "서울 종로구",
              address: "서울특별시 종로구 세종대로 175",
              // 좌표 미제공 → 시군구 폴백 좌표로 먼저 저장됨
              hasExactCoords: false,
              startDate,
              endDate,
              category: "CULTURE",
              hasParking: false,
              hasShuttle: false,
              isPetFriendly: false,
              isChildFriendly: true,
              sourceName: "테스트 표준데이터",
              sourceUrl: "https://www.data.go.kr/data/15013104/standard.do",
            },
          ],
        };
      },
    };

    const tourApiStub: FestivalCollector = {
      id: "test-tourapi",
      sourceName: "테스트 TourAPI",
      sourceType: "VISIT_KOREA",
      async collect() {
        return [];
      },
      async collectWithStatus() {
        return {
          mode: "live",
          items: [
            {
              name: testFestivalName,
              description: "한국관광공사 상세 소개가 보강된 교차 검증 데이터입니다.",
              region: "서울 종로구",
              address: "서울특별시 종로구 세종대로 175 광화문광장",
              latitude: 37.571612,
              longitude: 126.976891,
              hasExactCoords: true,
              startDate,
              endDate,
              category: "CULTURE",
              officialUrl: "https://festival-test.seoul.go.kr/winter",
              imageUrl: "https://tong.visitkorea.or.kr/cms/resource/test/poster.jpg",
              hasParking: true,
              hasShuttle: false,
              isPetFriendly: true,
              isChildFriendly: true,
              sourceName: "테스트 TourAPI",
              sourceUrl: "https://festival-test.seoul.go.kr/winter",
              programs: [
                {
                  name: "개막 점등식",
                  time: "18:00~19:00",
                  content: "광화문광장 메인 무대 점등 퍼포먼스",
                },
              ],
            },
          ],
        };
      },
    };

    const unconfiguredStub: FestivalCollector = {
      id: "test-unconfigured",
      sourceName: "테스트 미설정 API",
      sourceType: "LOCAL_GOV",
      async collect() {
        return [];
      },
      async collectWithStatus() {
        return {
          mode: "unconfigured",
          items: [],
          notice: "API 키 미설정",
        };
      },
    };

    const failingStub: FestivalCollector = {
      id: "test-failing",
      sourceName: "테스트 장애 API",
      sourceType: "CULTURE_PORTAL",
      async collect() {
        throw new Error("네트워크 타임아웃");
      },
      async collectWithStatus() {
        throw new Error("네트워크 타임아웃");
      },
    };

    try {
      const report = await syncFestivals({
        trigger: "cli",
        persistRunLog: false,
        collectors: [standardStub, tourApiStub, unconfiguredStub, failingStub],
      });

      assert.equal(report.collectedCount, 2);
      assert.equal(report.mergedCount, 1);
      assert.equal(report.createdVerifiedCount + report.createdReviewCount, 1);

      const statusById = new Map(report.collectorStatuses.map((s) => [s.id, s]));
      assert.equal(statusById.get("test-standard")?.mode, "live");
      assert.equal(statusById.get("test-tourapi")?.mode, "live");
      assert.equal(statusById.get("test-unconfigured")?.mode, "unconfigured");
      assert.equal(statusById.get("test-failing")?.mode, "error");

      const saved = await db.festival.findFirst({
        where: { name: testFestivalName },
        include: { sources: true, programs: true },
      });
      assert.ok(saved, "테스트 축제가 DB에 저장되어 있어야 합니다.");
      assert.equal(saved.status, "VERIFIED");
      assert.equal(saved.latitude, 37.571612);
      assert.equal(saved.longitude, 126.976891);
      assert.equal(saved.hasParking, true);
      assert.equal(saved.isPetFriendly, true);
      assert.equal(saved.sources.length, 2);
      assert.equal(saved.programs.length, 1);
      assert.equal(saved.programs[0].name, "개막 점등식");
    } finally {
      await db.festival.deleteMany({ where: { name: testFestivalName } });
    }
  });

  it("persists SyncRun log when persistRunLog is true", async () => {
    const beforeCount = await db.syncRun.count();
    let createdRunId: number | null = null;
    try {
      await syncFestivals({
        trigger: "cli",
        persistRunLog: true,
        collectors: [
          {
            id: "test-empty",
            sourceName: "테스트 미설정",
            sourceType: "LOCAL_GOV",
            async collect() {
              return [];
            },
            async collectWithStatus() {
              return { mode: "unconfigured", items: [], notice: "미설정" };
            },
          },
        ],
      });

      const latest = await db.syncRun.findFirst({ orderBy: { id: "desc" } });
      assert.ok(latest);
      createdRunId = latest.id;
      assert.equal(latest.trigger, "cli");
      assert.equal(latest.collectedCount, 0);
      assert.equal(latest.errorCount, 0);
      assert.equal(await db.syncRun.count(), beforeCount + 1);
    } finally {
      if (createdRunId !== null) {
        await db.syncRun.deleteMany({ where: { id: createdRunId } });
      }
    }
  });
});
