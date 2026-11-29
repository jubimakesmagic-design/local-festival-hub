import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { calculateTrustScore } from "../src/lib/trust-score";
import {
  detectAffirmativeFeature,
  detectParkingAvailability,
} from "../src/lib/collectors/visitKoreaCollector";
import { getNameSimilarity, isDuplicateFestival } from "../src/lib/collectors/sync";

describe("trust score calculation", () => {
  it("calculates consistent scores for official and user-submitted festivals", () => {
    const official = calculateTrustScore({
      hasOfficialUrl: true,
      sourceTypes: ["LOCAL_GOV"],
      hasDate: true,
      hasAddress: true,
      hasParkingOrShuttle: true,
      hasUsableSourceUrl: true,
      sourceCount: 1,
      hasDescription: true,
    });
    assert.equal(official, 100);

    const userWithSpecificUrl = calculateTrustScore({
      hasOfficialUrl: true,
      sourceTypes: ["USER_SUBMIT"],
      hasDate: true,
      hasAddress: true,
      hasParkingOrShuttle: false,
      hasUsableSourceUrl: true,
      sourceCount: 1,
      hasDescription: true,
    });
    assert.equal(userWithSpecificUrl, 69);

    const userNoUrl = calculateTrustScore({
      hasOfficialUrl: false,
      sourceTypes: ["USER_SUBMIT"],
      hasDate: true,
      hasAddress: false,
      hasParkingOrShuttle: false,
      hasUsableSourceUrl: false,
      sourceCount: 0,
      hasDescription: false,
    });
    assert.equal(userNoUrl, 15);
  });
});

describe("VisitKorea negative-context feature detection", () => {
  it("does not misclassify negative parking/pet/shuttle phrases as true", () => {
    assert.equal(detectParkingAvailability("없음", undefined), false);
    assert.equal(detectParkingAvailability("주차 불가", undefined), false);
    assert.equal(detectParkingAvailability(undefined, "행사장 주변 주차장이 없어 주차 불가합니다."), false);
    assert.equal(detectParkingAvailability("공영주차장 300면", undefined), true);

    const petRe = /반려견|반려동물|애견|펫/;
    const petNegRe = /(?:반려견|반려동물|애견|펫).{0,15}(?:금지|불가|제한|출입\s*금지|동반\s*불가|안\s*됨)/;
    assert.equal(detectAffirmativeFeature("반려동물 출입 금지 구역입니다.", petRe, petNegRe), false);
    assert.equal(detectAffirmativeFeature("반려견 동반 입장이 가능합니다.", petRe, petNegRe), true);

    const shuttleRe = /셔틀/;
    const shuttleNegRe = /셔틀.{0,12}(?:없음|없어|미운영|운영\s*안|불가|중단)/;
    assert.equal(detectAffirmativeFeature("별도 셔틀버스 미운영", shuttleRe, shuttleNegRe), false);
    assert.equal(detectAffirmativeFeature("역 앞에서 무료 셔틀버스를 운행합니다.", shuttleRe, shuttleNegRe), true);
  });
});

describe("sync deduplication", () => {
  it("matches province-prefixed and non-prefixed names in the same region", () => {
    assert.equal(getNameSimilarity("성산일출축제", "제주 성산일출축제", true), 1);

    const duplicate = isDuplicateFestival(
      {
        name: "성산일출축제",
        region: "제주 서귀포시",
        startDate: new Date("2026-12-30T14:00:00+09:00"),
        endDate: new Date("2027-01-01T10:00:00+09:00"),
        sourceUrl: "https://www.visitjeju.net/kr",
      },
      {
        name: "제주 성산일출축제",
        region: "제주 서귀포시",
        startDate: new Date("2026-12-31T00:00:00+09:00"),
        endDate: new Date("2027-01-01T23:59:59+09:00"),
        sources: [],
      },
    );
    assert.equal(duplicate, true);
  });

  it("does not merge different provinces with similar generic names", () => {
    const duplicate = isDuplicateFestival(
      {
        name: "서울 겨울 빛축제",
        region: "서울 종로구",
        startDate: new Date("2026-12-10T00:00:00+09:00"),
        endDate: new Date("2026-12-31T23:59:59+09:00"),
        sourceUrl: "https://example.seoul.go.kr/light",
      },
      {
        name: "부산 겨울 빛축제",
        region: "부산 해운대구",
        startDate: new Date("2026-12-10T00:00:00+09:00"),
        endDate: new Date("2026-12-31T23:59:59+09:00"),
        sources: [],
      },
    );
    assert.equal(duplicate, false);
  });

  it("does not merge two different-season festivals that share the same municipal tourism portal URL", () => {
    const duplicate = isDuplicateFestival(
      {
        name: "해운대 모래축제",
        region: "부산 해운대구",
        startDate: new Date("2026-05-15T00:00:00+09:00"),
        endDate: new Date("2026-05-18T23:59:59+09:00"),
        sourceUrl: "https://www.haeundae.go.kr/tour/index.do",
      },
      {
        name: "해운대 빛축제",
        region: "부산 해운대구",
        startDate: new Date("2026-11-28T00:00:00+09:00"),
        endDate: new Date("2027-01-31T23:59:59+09:00"),
        sources: [
          {
            id: 1,
            festivalId: 1,
            name: "해운대구청",
            url: "https://www.haeundae.go.kr/tour/index.do",
            type: "LOCAL_GOV",
          },
        ],
      },
    );
    assert.equal(duplicate, false);
  });

  it("merges same-sigungu festivals with optional district prefix or core title containment", () => {
    assert.equal(
      isDuplicateFestival(
        {
          name: "겨울빛축제",
          region: "전남 함평군",
          startDate: new Date("2026-11-28T00:00:00+09:00"),
          endDate: new Date("2026-12-25T23:59:59+09:00"),
          sourceUrl: "https://www.hampyeong.go.kr",
        },
        {
          name: "함평 겨울빛축제",
          region: "전남 함평군",
          startDate: new Date("2026-11-27T00:00:00+09:00"),
          endDate: new Date("2026-12-25T23:59:59+09:00"),
          sources: [],
        },
      ),
      true,
    );

    assert.equal(
      isDuplicateFestival(
        {
          name: "얼음나라화천 산천어축제",
          region: "강원 화천군",
          startDate: new Date("2027-01-09T00:00:00+09:00"),
          endDate: new Date("2027-01-31T23:59:59+09:00"),
          sourceUrl: "https://www.narafestival.com",
        },
        {
          name: "2027 화천산천어축제",
          region: "강원 화천군",
          startDate: new Date("2027-01-09T09:00:00+09:00"),
          endDate: new Date("2027-01-31T18:00:00+09:00"),
          sources: [],
        },
      ),
      true,
    );
  });
});
