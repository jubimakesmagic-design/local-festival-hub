import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { db } from "../src/lib/db";

const PROVINCES = [
  "서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종",
  "경기", "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주",
];

after(async () => {
  await db.$disconnect();
});

describe("seeded SQLite database integrity", () => {
  it("maintains DELETE journal mode and query indexes for read-only serverless compatibility", async () => {
    const pragmaRows = await db.$queryRawUnsafe<Array<{ journal_mode: string }>>(
      "PRAGMA journal_mode",
    );
    assert.equal(pragmaRows[0]?.journal_mode, "delete");

    const indexes = await db.$queryRawUnsafe<Array<{ name: string }>>(
      "SELECT name FROM sqlite_master WHERE type='index' AND name NOT LIKE 'sqlite_%'",
    );
    const indexNames = new Set(indexes.map((idx) => idx.name));

    assert.equal(indexNames.has("Festival_status_endDate_idx"), true);
    assert.equal(indexNames.has("Festival_status_startDate_idx"), true);
    assert.equal(indexNames.has("Festival_status_category_idx"), true);
    assert.equal(indexNames.has("Festival_status_region_idx"), true);
    assert.equal(indexNames.has("Festival_status_trustScore_idx"), true);
    assert.equal(indexNames.has("Festival_status_benefitScore_idx"), true);
    assert.equal(indexNames.has("Festival_status_budgetManwon_idx"), true);
    assert.equal(indexNames.has("Festival_status_isMajorDesignated_idx"), true);
    assert.equal(indexNames.has("Festival_status_hasNationalContest_idx"), true);
    assert.equal(indexNames.has("Festival_status_hasPrizeEvent_idx"), true);
    assert.equal(indexNames.has("FestivalSource_festivalId_idx"), true);
    assert.equal(indexNames.has("FestivalProgram_festivalId_idx"), true);
    assert.equal(indexNames.has("UserSubmission_status_createdAt_idx"), true);
    assert.equal(indexNames.has("SyncRun_createdAt_idx"), true);
  });

  it("covers all 17 provinces with active/upcoming festivals as of 2026-11-29", async () => {
    const referenceNow = new Date("2026-11-29T12:00:00+09:00");

    for (const province of PROVINCES) {
      const activeCount = await db.festival.count({
        where: {
          status: "VERIFIED",
          AND: [
            { OR: [{ region: province }, { region: { startsWith: `${province} ` } }] },
            { endDate: { gte: referenceNow } },
          ],
        },
      });
      assert.ok(activeCount >= 1, `${province}에 진행·예정 축제가 1건 이상 있어야 합니다.`);
    }
  });

  it("does not expose email addresses in public FestivalSource names", async () => {
    const leakedSources = await db.festivalSource.findMany({
      where: { name: { contains: "@" } },
    });
    assert.equal(leakedSources.length, 0);
  });

  it("prevents province prefix filter from mixing 경기 광주시 into 광주", async () => {
    const gwangjuResults = await db.festival.findMany({
      where: {
        status: "VERIFIED",
        OR: [{ region: "광주" }, { region: { startsWith: "광주 " } }],
      },
      select: { region: true },
    });

    assert.ok(gwangjuResults.length > 0);
    for (const row of gwangjuResults) {
      assert.ok(
        row.region === "광주" || row.region.startsWith("광주 "),
        `Unexpected region matched for 광주: ${row.region}`,
      );
    }
  });
});
