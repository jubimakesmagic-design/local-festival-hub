// scripts/sync-festivals.ts
// 터미널에서 공공데이터 OpenAPI 실시간 수집을 수동/크론 실행하는 CLI 스크립트
import "dotenv/config";
import { syncFestivals } from "../src/lib/collectors/sync";
import { getPublicApiIntegrationStatuses } from "../src/lib/collectors/config";
import { db } from "../src/lib/db";

async function main() {
  const integrations = getPublicApiIntegrationStatuses();
  const configured = integrations.filter((item) => item.configured);

  console.log("=== 동네축제 공공데이터 실시간 수집 CLI ===");
  console.log(`연동된 수집 소스: ${configured.length} / ${integrations.length}`);
  for (const item of integrations) {
    console.log(
      `  [${item.configured ? "ON " : "OFF"}] ${item.name} (${item.envVars.join(" 또는 ")})`,
    );
  }
  console.log("");

  const report = await syncFestivals({ trigger: "cli" });

  console.log("=== 수집기별 결과 ===");
  for (const status of report.collectorStatuses) {
    console.log(
      `  [${status.mode.toUpperCase().padEnd(12)}] ${status.sourceName}: ${status.count}건${status.message ? ` — ${status.message}` : ""}`,
    );
  }

  console.log("\n=== 요약 ===");
  console.log(
    `수집 ${report.collectedCount}건 | 제외 ${report.skippedCount}건 | 병합 ${report.mergedCount}건 | 신규 공개 ${report.createdVerifiedCount}건 | 검토 보류 ${report.createdReviewCount}건 (${report.durationMs}ms)`,
  );
}

main()
  .then(async () => {
    await db.$disconnect();
  })
  .catch(async (error) => {
    console.error("동기화 실행 실패:", error);
    await db.$disconnect();
    process.exit(1);
  });
