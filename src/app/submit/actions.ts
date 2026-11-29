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
const SIMPLE_CONTACT_RE = /^[0-9+\-()\s]{7,40}$/;

const MAX_LENGTHS = {
  name: 120,
  region: 60,
  address: 200,
  description: 2000,
  sourceUrl: 500,
  submitterEmail: 120,
  submitterContact: 40,
} as const;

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

    if (trimmedName.length < 2 || trimmedName.length > MAX_LENGTHS.name) {
      return {
        success: false,
        error: `축제명은 2자 이상 ${MAX_LENGTHS.name}자 이하로 입력해주세요.`,
      };
    }

    if (rawRegion.length > MAX_LENGTHS.region) {
      return {
        success: false,
        error: `개최 지역은 ${MAX_LENGTHS.region}자 이하로 입력해주세요.`,
      };
    }

    const trimmedAddress = formData.address?.trim() || "";
    if (trimmedAddress.length > MAX_LENGTHS.address) {
      return {
        success: false,
        error: `상세 주소는 ${MAX_LENGTHS.address}자 이하로 입력해주세요.`,
      };
    }

    const trimmedDescription = formData.description?.trim() || "";
    if (trimmedDescription.length > MAX_LENGTHS.description) {
      return {
        success: false,
        error: `행사 소개는 ${MAX_LENGTHS.description}자 이하로 입력해주세요.`,
      };
    }

    const rawRange =
      formData.startDate?.trim()
        ? `${formData.startDate.trim()} ~ ${(formData.endDate || formData.startDate).trim()}`
        : formData.dateRange?.trim() || "";

    const parsedRange = parseDateRangeInput(rawRange);
    if (!parsedRange) {
      return { success: false, error: "행사 시작일과 종료일을 정확히 선택해주세요." };
    }

    const startYear = parsedRange.startDate.getUTCFullYear();
    const endYear = parsedRange.endDate.getUTCFullYear();
    if (startYear < 2000 || endYear > 2100) {
      return { success: false, error: "행사 연도는 2000년~2100년 사이로 입력해주세요." };
    }

    const startIso = formatKoreaDate(parsedRange.startDate, "dot").replace(/\./g, "-");
    const endIso = formatKoreaDate(parsedRange.endDate, "dot").replace(/\./g, "-");
    const canonicalDateRange = `${startIso} ~ ${endIso}`;

    const rawSourceUrl = formData.sourceUrl?.trim();
    if (rawSourceUrl && rawSourceUrl.length > MAX_LENGTHS.sourceUrl) {
      return {
        success: false,
        error: `출처 URL은 ${MAX_LENGTHS.sourceUrl}자 이하로 입력해주세요.`,
      };
    }

    const sourceUrl = rawSourceUrl ? normalizeOfficialUrl(rawSourceUrl) : undefined;
    if (rawSourceUrl && !sourceUrl) {
      return { success: false, error: "출처 URL은 http 또는 https로 시작하는 유효한 웹 주소여야 합니다." };
    }

    const rawEmail = formData.submitterEmail?.trim();
    if (rawEmail) {
      if (rawEmail.length > MAX_LENGTHS.submitterEmail || !SIMPLE_EMAIL_RE.test(rawEmail)) {
        return { success: false, error: "이메일 주소 형식을 다시 확인해주세요." };
      }
    }

    const rawContact = formData.submitterContact?.trim();
    if (rawContact) {
      if (rawContact.length > MAX_LENGTHS.submitterContact || !SIMPLE_CONTACT_RE.test(rawContact)) {
        return { success: false, error: "전화번호 형식을 다시 확인해주세요." };
      }
    }

    const normalizedRegion = normalizeRegion(rawRegion);

    const submission = await db.userSubmission.create({
      data: {
        name: trimmedName,
        description: trimmedDescription || null,
        region: normalizedRegion,
        address: trimmedAddress || null,
        dateRange: canonicalDateRange,
        category: formData.category,
        sourceUrl: sourceUrl || null,
        submitterEmail: rawEmail || null,
        submitterContact: rawContact || null,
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
