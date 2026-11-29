import { db, databaseUrl, isDatabaseWritable } from "@/lib/db";
import { getPublicApiIntegrationStatuses } from "@/lib/collectors/config";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();

  try {
    const [festivalCount, latestSync] = await Promise.all([
      db.festival.count({
        where: { status: "VERIFIED" },
      }),
      db.syncRun.findFirst({
        orderBy: { createdAt: "desc" },
        select: { createdAt: true, collectedCount: true, mergedCount: true, errorCount: true },
      }),
    ]);

    const publicApis = getPublicApiIntegrationStatuses().filter((s) => !s.optionalSupplementary);
    const configuredPublicApis = publicApis.filter((s) => s.configured).length;

    return Response.json({
      ok: true,
      database: "connected",
      writable: isDatabaseWritable(),
      verifiedFestivalCount: festivalCount,
      configuredPublicApis,
      totalPublicApis: publicApis.length,
      lastSyncAt: latestSync?.createdAt.toISOString() ?? null,
      databaseUrl: databaseUrl.startsWith("file:") ? "sqlite:file" : "configured",
      latencyMs: Date.now() - startedAt,
      checkedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[HealthCheck] Database connection failed:", error);

    return Response.json(
      {
        ok: false,
        database: "unreachable",
        writable: false,
        latencyMs: Date.now() - startedAt,
        checkedAt: new Date().toISOString(),
      },
      { status: 503 },
    );
  }
}
