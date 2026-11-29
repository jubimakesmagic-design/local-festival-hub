// src/app/api/festivals/[id]/view/route.ts
import { db, isDatabaseWritable } from "@/lib/db";
import { parsePositiveIntId } from "@/lib/collectors/quality";

export const dynamic = "force-dynamic";

const BOT_USER_AGENT_RE =
  /bot|crawler|spider|slurp|facebookexternalhit|twitterbot|slackbot|kakaotalk-scrap|preview|headless/i;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const festivalId = parsePositiveIntId(id);

  if (!festivalId) {
    return Response.json({ ok: false, error: "유효하지 않은 축제 ID입니다." }, { status: 400 });
  }

  const userAgent = request.headers.get("user-agent") || "";
  if (BOT_USER_AGENT_RE.test(userAgent)) {
    return Response.json({ ok: true, skipped: "bot" });
  }

  if (!isDatabaseWritable()) {
    return Response.json({ ok: true, skipped: "readonly" });
  }

  try {
    const updated = await db.festival.updateMany({
      where: { id: festivalId, status: "VERIFIED" },
      data: { views: { increment: 1 } },
    });

    if (updated.count === 0) {
      return Response.json({ ok: false, error: "대상 축제를 찾을 수 없습니다." }, { status: 404 });
    }

    return Response.json({ ok: true });
  } catch (error) {
    console.error("[FestivalViewAPI] 조회수 기록 실패:", error);
    return Response.json({ ok: false }, { status: 500 });
  }
}
