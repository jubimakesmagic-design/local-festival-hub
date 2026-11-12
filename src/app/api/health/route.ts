import { db, databaseUrl, isDatabaseWritable } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();

  try {
    const festivalCount = await db.festival.count({
      where: { status: "VERIFIED" },
    });

    return Response.json({
      ok: true,
      database: "connected",
      writable: isDatabaseWritable(),
      verifiedFestivalCount: festivalCount,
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
