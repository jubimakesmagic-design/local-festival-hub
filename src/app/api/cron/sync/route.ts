import { revalidatePath } from "next/cache";
import { syncFestivals } from "@/lib/collectors/sync";
import { verifyCronAuthorization } from "@/lib/admin-auth";
import { isDatabaseWritable } from "@/lib/db";

export const dynamic = "force-dynamic";

async function handleCronSync(request: Request) {
  if (!verifyCronAuthorization(request.headers.get("authorization"))) {
    return Response.json(
      { ok: false, error: "인증되지 않은 배치 요청입니다." },
      { status: 401 },
    );
  }

  if (!isDatabaseWritable()) {
    return Response.json(
      {
        ok: false,
        error: "현재 읽기 전용 데이터베이스 환경이므로 배치 수집 결과를 저장할 수 없습니다.",
      },
      { status: 503 },
    );
  }

  const startedAt = Date.now();
  try {
    const report = await syncFestivals({ trigger: "cron" });
    revalidatePath("/");
    revalidatePath("/admin");

    return Response.json({
      ok: true,
      durationMs: Date.now() - startedAt,
      report,
    });
  } catch (error) {
    console.error("[CronSync] 자동 수집 배치 실행 실패:", error);
    return Response.json(
      { ok: false, error: "자동 수집 배치 실행 중 오류가 발생했습니다." },
      { status: 500 },
    );
  }
}

export async function GET(request: Request) {
  return handleCronSync(request);
}

export async function POST(request: Request) {
  return handleCronSync(request);
}
