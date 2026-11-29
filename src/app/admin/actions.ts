// src/app/admin/actions.ts
"use server";

import { revalidatePath } from "next/cache";
import { db, isDatabaseWritable } from "@/lib/db";
import { calculateTrustScore } from "@/lib/trust-score";
import { syncFestivals } from "@/lib/collectors/sync";
import { parseDateRangeInput } from "@/lib/dates";
import {
  isSpecificSourceUrl,
  normalizeOfficialUrl,
  normalizeRegion,
} from "@/lib/collectors/quality";
import { resolveKoreaCoordinates } from "@/lib/korea-coords";
import {
  assertAdminAuthorized,
  checkAdminLoginRateLimit,
  clearAdminLoginFailures,
  clearAdminSessionCookie,
  getAdminAuthMode,
  getAdminClientKey,
  recordAdminLoginFailure,
  setAdminSessionCookie,
  verifyAdminPassword,
} from "@/lib/admin-auth";

export type FestivalPublishStatus = "VERIFIED" | "NEEDS_REVIEW" | "REJECTED";

async function guardAdminWrite(): Promise<{ ok: true } | { ok: false; error: string }> {
  const auth = await assertAdminAuthorized();
  if (!auth.ok) {
    return auth;
  }

  if (!isDatabaseWritable()) {
    return {
      ok: false,
      error: "현재 읽기 전용 배포 환경이므로 데이터베이스 쓰기 작업이 비활성화되어 있습니다.",
    };
  }

  return { ok: true };
}

/**
 * 관리자 비밀번호 로그인 처리 (HTTP-Only 서명 세션 쿠키 발급 + 시도 횟수 제한)
 */
export async function loginAdminAction(password: string) {
  const mode = getAdminAuthMode();

  if (mode === "locked-unconfigured") {
    return {
      success: false,
      error: "운영 환경에서는 ADMIN_PASSWORD 환경변수가 설정되어야 로그인할 수 있습니다.",
    };
  }

  if (mode === "dev-bypass") {
    return { success: true };
  }

  const clientKey = await getAdminClientKey();
  const rateLimit = checkAdminLoginRateLimit(clientKey);
  if (!rateLimit.allowed) {
    const minutes = Math.ceil(rateLimit.retryAfterSec / 60);
    return {
      success: false,
      error: `로그인 시도가 너무 많습니다. 약 ${minutes}분 후 다시 시도해주세요.`,
    };
  }

  if (!verifyAdminPassword(password)) {
    recordAdminLoginFailure(clientKey);
    return {
      success: false,
      error: "관리자 비밀번호가 일치하지 않습니다.",
    };
  }

  clearAdminLoginFailures(clientKey);
  await setAdminSessionCookie();
  revalidatePath("/admin");
  return { success: true };
}

/**
 * 관리자 로그아웃 처리
 */
export async function logoutAdminAction() {
  await clearAdminSessionCookie();
  revalidatePath("/admin");
  return { success: true };
}

/**
 * 1. 사용자 제보 건을 정식 승인하여 Festival 테이블로 마이그레이션 생성합니다.
 */
export async function approveSubmissionAction(submissionId: number, customScore?: number) {
  const guard = await guardAdminWrite();
  if (!guard.ok) {
    return { success: false, error: guard.error };
  }

  try {
    const submission = await db.userSubmission.findUnique({
      where: { id: submissionId },
    });

    if (!submission) {
      return { success: false, error: "존재하지 않는 제보 건입니다." };
    }

    if (submission.status !== "PENDING") {
      return { success: false, error: "이미 처리가 완료된 제보서입니다." };
    }

    const parsedRange = parseDateRangeInput(submission.dateRange);
    if (!parsedRange) {
      return { success: false, error: "행사 기간 형식이 올바르지 않아 승인할 수 없습니다." };
    }

    const normalizedRegion = normalizeRegion(submission.region);
    const normalizedSourceUrl = normalizeOfficialUrl(submission.sourceUrl);
    const hasSpecificUrl = isSpecificSourceUrl(normalizedSourceUrl);
    const resolvedCoords = resolveKoreaCoordinates(normalizedRegion, submission.address);

    let calculatedScore = customScore;
    if (calculatedScore === undefined || calculatedScore === null || Number.isNaN(calculatedScore)) {
      calculatedScore = calculateTrustScore({
        hasOfficialUrl: !!normalizedSourceUrl,
        sourceTypes: ["USER_SUBMIT"],
        hasDate: true,
        hasAddress: !!submission.address,
        hasParkingOrShuttle: false,
        hasUsableSourceUrl: hasSpecificUrl,
        sourceCount: hasSpecificUrl ? 1 : 0,
        hasDescription: !!submission.description,
      });
    } else {
      calculatedScore = Math.max(0, Math.min(100, Math.round(calculatedScore)));
    }

    const result = await db.$transaction(async (tx) => {
      // 동시 승인 경쟁 조건을 방지하기 위해 트랜잭션 내에서 PENDING 상태를 원자적으로 선점합니다.
      const claimed = await tx.userSubmission.updateMany({
        where: { id: submissionId, status: "PENDING" },
        data: { status: "APPROVED" },
      });

      if (claimed.count !== 1) {
        return null;
      }

      const festival = await tx.festival.create({
        data: {
          name: submission.name.trim(),
          description: submission.description?.trim() || null,
          region: normalizedRegion,
          address: submission.address?.trim() || null,
          latitude: resolvedCoords?.latitude ?? null,
          longitude: resolvedCoords?.longitude ?? null,
          startDate: parsedRange.startDate,
          endDate: parsedRange.endDate,
          category: submission.category,
          officialUrl: normalizedSourceUrl || null,
          trustScore: calculatedScore,
          status: "VERIFIED",
          views: 0,
        },
      });

      const createdSources: Array<{ name: string; type: string }> = [];
      if (normalizedSourceUrl) {
        await tx.festivalSource.create({
          data: {
            festivalId: festival.id,
            // 제보자 개인정보(이메일/전화번호)는 공개 출처에 노출하지 않습니다.
            name: "사용자 제보 출처",
            url: normalizedSourceUrl,
            type: "USER_SUBMIT",
          },
        });
        createdSources.push({ name: "사용자 제보 출처", type: "USER_SUBMIT" });
      }

      return { ...festival, sources: createdSources };
    });

    if (!result) {
      return { success: false, error: "이미 처리가 완료된 제보서입니다." };
    }

    revalidatePath("/");
    revalidatePath(`/festivals/${result.id}`);
    revalidatePath("/admin");

    return {
      success: true,
      festivalId: result.id,
      festival: result,
    };
  } catch (error) {
    console.error("[AdminAction] 제보 승인 처리 오류:", error);
    return { success: false, error: "승인 처리 중 서버 내부 오류가 발생했습니다." };
  }
}

/**
 * 2. 사용자 제보 건을 반려(거절) 처리합니다.
 */
export async function rejectSubmissionAction(submissionId: number) {
  const guard = await guardAdminWrite();
  if (!guard.ok) {
    return { success: false, error: guard.error };
  }

  try {
    const existing = await db.userSubmission.findUnique({
      where: { id: submissionId },
    });
    if (!existing) {
      return { success: false, error: "존재하지 않는 제보 건입니다." };
    }

    await db.userSubmission.update({
      where: { id: submissionId },
      data: { status: "REJECTED" },
    });

    revalidatePath("/admin");
    return { success: true };
  } catch (error) {
    console.error("[AdminAction] 제보 반려 오류:", error);
    return { success: false, error: "반려 처리 중 서버 내부 오류가 발생했습니다." };
  }
}

/**
 * 3. 정식 등록된 축제의 신뢰도 점수를 관리자가 수동으로 조정합니다.
 *    검토 필요(NEEDS_REVIEW) 상태인 축제가 70점 이상이 되면 자동으로 공개(VERIFIED) 전환합니다.
 */
export async function adjustFestivalScoreAction(festivalId: number, newScore: number) {
  const guard = await guardAdminWrite();
  if (!guard.ok) {
    return { success: false, error: guard.error };
  }

  try {
    if (!Number.isFinite(newScore) || newScore < 0 || newScore > 100) {
      return { success: false, error: "점수는 0점에서 100점 사이여야 합니다." };
    }

    const roundedScore = Math.round(newScore);
    const current = await db.festival.findUnique({
      where: { id: festivalId },
    });

    if (!current) {
      return { success: false, error: "대상 축제를 찾을 수 없습니다." };
    }

    const nextStatus =
      current.status === "NEEDS_REVIEW" && roundedScore >= 70
        ? "VERIFIED"
        : current.status;

    const updated = await db.festival.update({
      where: { id: festivalId },
      data: {
        trustScore: roundedScore,
        status: nextStatus,
      },
      include: { sources: { select: { name: true, type: true } } },
    });

    revalidatePath("/");
    revalidatePath(`/festivals/${festivalId}`);
    revalidatePath("/admin");

    return {
      success: true,
      festival: updated,
    };
  } catch (error) {
    console.error("[AdminAction] 신뢰도 점수 조정 오류:", error);
    return { success: false, error: "점수 조정 처리 중 오류가 발생했습니다." };
  }
}

/**
 * 4. 축제의 노출 상태(공개 / 검토 필요 / 숨김)를 변경합니다.
 */
export async function updateFestivalStatusAction(
  festivalId: number,
  status: FestivalPublishStatus,
) {
  const guard = await guardAdminWrite();
  if (!guard.ok) {
    return { success: false, error: guard.error };
  }

  if (!["VERIFIED", "NEEDS_REVIEW", "REJECTED"].includes(status)) {
    return { success: false, error: "올바르지 않은 상태 값입니다." };
  }

  try {
    const updated = await db.festival.update({
      where: { id: festivalId },
      data: { status },
      include: { sources: { select: { name: true, type: true } } },
    });

    revalidatePath("/");
    revalidatePath(`/festivals/${festivalId}`);
    revalidatePath("/admin");

    return {
      success: true,
      festival: updated,
    };
  } catch (error) {
    console.error("[AdminAction] 축제 노출 상태 변경 오류:", error);
    return { success: false, error: "상태 변경 중 오류가 발생했습니다." };
  }
}

/**
 * 4-2. 필터링된 여러 축제의 노출 상태를 일괄 변경합니다 (검토 대기 일괄 공개 등).
 */
export async function bulkUpdateFestivalStatusAction(
  festivalIds: number[],
  status: FestivalPublishStatus,
) {
  const guard = await guardAdminWrite();
  if (!guard.ok) {
    return { success: false, error: guard.error };
  }

  if (!["VERIFIED", "NEEDS_REVIEW", "REJECTED"].includes(status)) {
    return { success: false, error: "올바르지 않은 상태 값입니다." };
  }

  const uniqueIds = Array.from(
    new Set(
      festivalIds.filter((id) => Number.isSafeInteger(id) && id >= 1 && id <= 2_147_483_647),
    ),
  ).slice(0, 200);

  if (uniqueIds.length === 0) {
    return { success: false, error: "변경할 축제가 선택되지 않았습니다." };
  }

  try {
    const result = await db.festival.updateMany({
      where: { id: { in: uniqueIds } },
      data: { status },
    });

    revalidatePath("/");
    revalidatePath("/admin");

    return {
      success: true,
      updatedCount: result.count,
      updatedIds: uniqueIds,
      status,
    };
  } catch (error) {
    console.error("[AdminAction] 축제 일괄 상태 변경 오류:", error);
    return { success: false, error: "일괄 상태 변경 중 오류가 발생했습니다." };
  }
}

/**
 * 5. 공공 API 및 외부 소스에서 축제를 자동 수집하고 자율 검증 및 중복 병합을 실행합니다.
 */
export async function runAutomatedSyncAction() {
  const guard = await guardAdminWrite();
  if (!guard.ok) {
    return { success: false, error: guard.error };
  }

  try {
    const report = await syncFestivals({ trigger: "manual" });

    const [festivals, submissions, recentSyncRuns] = await Promise.all([
      db.festival.findMany({
        orderBy: { name: "asc" },
        include: { sources: { select: { name: true, type: true } } },
      }),
      db.userSubmission.findMany({ orderBy: { createdAt: "desc" } }),
      db.syncRun.findMany({ orderBy: { createdAt: "desc" }, take: 5 }),
    ]);

    revalidatePath("/");
    revalidatePath("/admin");

    return {
      success: true,
      report,
      festivals,
      submissions,
      recentSyncRuns,
    };
  } catch (error) {
    console.error("[AdminAction] 자동 수집 및 자율 검증 오류:", error);
    return { success: false, error: "자동 수집 과정 중 서버 오류가 발생했습니다." };
  }
}
