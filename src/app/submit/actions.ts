// src/app/submit/actions.ts
"use server";

import { revalidatePath } from "next/cache";
import { db, isDatabaseWritable } from "@/lib/db";
import { formatKoreaDate, parseDateRangeInput } from "@/lib/dates";
import { normalizeOfficialUrl, normalizeRegion } from "@/lib/collectors/quality";

export interface SubmissionFormData {
  name: string;
  description?: string;
  region: string;
  address?: string;
  startDate?: string;
  endDate?: string;
  dateRange?: string; // 예: "2026-12-11 ~ 2026-12-13"
  category: "FOOD" | "CULTURE" | "ART" | "MUSIC" | "NATURE" | "OTHER";
  sourceUrl?: string;
  submitterEmail?: string;
  submitterContact?: string;
}

const VALID_CATEGORIES = new Set(["FOOD", "CULTURE", "ART", "MUSIC", "NATURE", "OTHER"]);
const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * 사용자가 제보한 축제 정보를 데이터베이스에 안전하게 기록합니다.
 */
export async function submitFestivalAction(formData: SubmissionFormData) {
  if (!isDatabaseWritable()) {
    return {
      success: false,
      error: "현재 읽기 전용 배포 환경에서는 온라인 제보 저장이 비활성화되어 있습니다.",
    };
  }

  try {
    const trimmedName = formData.name?.trim();
    const rawRegion = formData.region?.trim();

    if (!trimmedName || !rawRegion || !formData.category || !VALID_CATEGORIES.has(formData.category)) {
      return { success: false, error: "축제명, 개최 지역, 카테고리를 모두 입력해주세요." };
    }

    const rawRange =
      formData.startDate?.trim()
        ? `${formData.startDate.trim()} ~ ${(formData.endDate || formData.startDate).trim()}`
        : formData.dateRange?.trim() || "";

    const parsedRange = parseDateRangeInput(rawRange);
    if (!parsedRange) {
      return { success: false, error: "행사 시작일과 종료일을 정확히 선택해주세요." };
    }

    const startIso = formatKoreaDate(parsedRange.startDate, "dot").replace(/\./g, "-");
    const endIso = formatKoreaDate(parsedRange.endDate, "dot").replace(/\./g, "-");
    const canonicalDateRange = `${startIso} ~ ${endIso}`;

    const rawSourceUrl = formData.sourceUrl?.trim();
    const sourceUrl = rawSourceUrl ? normalizeOfficialUrl(rawSourceUrl) : undefined;
    if (rawSourceUrl && !sourceUrl) {
      return { success: false, error: "출처 URL은 http 또는 https로 시작하는 유효한 웹 주소여야 합니다." };
    }

    const rawEmail = formData.submitterEmail?.trim();
    if (rawEmail && !SIMPLE_EMAIL_RE.test(rawEmail)) {
      return { success: false, error: "이메일 주소 형식을 다시 확인해주세요." };
    }

    const normalizedRegion = normalizeRegion(rawRegion);

    const submission = await db.userSubmission.create({
      data: {
        name: trimmedName,
        description: formData.description?.trim() || null,
        region: normalizedRegion,
        address: formData.address?.trim() || null,
        dateRange: canonicalDateRange,
        category: formData.category,
        sourceUrl: sourceUrl || null,
        submitterEmail: rawEmail || null,
        submitterContact: formData.submitterContact?.trim() || null,
        status: "PENDING",
      },
    });

    revalidatePath("/admin");

    return { success: true, id: submission.id };
  } catch (error) {
    console.error("[SubmitAction] 제보 DB 저장 실패:", error);
    return { success: false, error: "서버 저장 중 오류가 발생했습니다. 입력 값을 확인한 뒤 다시 시도해주세요." };
  }
}
