// src/app/admin/AdminDashboardClient.tsx
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  ChevronRight,
  Clock,
  Compass,
  Eye,
  EyeOff,
  ExternalLink,
  Inbox,
  ListTodo,
  LogOut,
  Phone,
  RefreshCw,
  Search,
  Sliders,
  TrendingUp,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { UserSubmission, Festival, SyncRun } from "@prisma/client";
import type { SyncReport } from "@/lib/collectors/sync";
import type { PublicApiIntegrationStatus } from "@/lib/collectors/config";
import type { AdminAuthMode } from "@/lib/admin-auth";
import { normalizeUrl } from "@/lib/collectors/quality";
import { formatKoreaDateRange } from "@/lib/dates";
import {
  approveSubmissionAction,
  rejectSubmissionAction,
  adjustFestivalScoreAction,
  updateFestivalStatusAction,
  bulkUpdateFestivalStatusAction,
  runAutomatedSyncAction,
  logoutAdminAction,
  type FestivalPublishStatus,
} from "./actions";

export type AdminFestivalRow = Festival & {
  sources?: Array<{ name: string; type: string }>;
};

const SOURCE_TYPE_SHORT_LABELS: Record<string, string> = {
  VISIT_KOREA: "TourAPI",
  PUBLIC_STANDARD: "표준데이터",
  CULTURE_PORTAL: "문화포털",
  LOCAL_GOV: "지자체",
  NEWS: "뉴스",
  USER_SUBMIT: "제보",
};

const ADMIN_PAGE_SIZE = 50;

export interface AdminDashboardClientProps {
  initialSubmissions: UserSubmission[];
  initialFestivals: AdminFestivalRow[];
  initialSyncRuns: SyncRun[];
  integrations: PublicApiIntegrationStatus[];
  isWritable: boolean;
  authMode: AdminAuthMode;
}

export function AdminDashboardClient({
  initialSubmissions,
  initialFestivals,
  initialSyncRuns,
  integrations,
  isWritable,
  authMode,
}: AdminDashboardClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"submissions" | "festivals">("submissions");
  const [submissions, setSubmissions] = useState(initialSubmissions);
  const [festivals, setFestivals] = useState(initialFestivals);
  const [syncRuns, setSyncRuns] = useState(initialSyncRuns);

  const [statusFilter, setStatusFilter] = useState<"ALL" | FestivalPublishStatus>("ALL");
  const [festivalQuery, setFestivalQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(ADMIN_PAGE_SIZE);

  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [syncLoading, setSyncLoading] = useState(false);
  const [syncReport, setSyncReport] = useState<SyncReport | null>(null);

  const [tempScores, setTempScores] = useState<Record<number, number | "">>({});
  const [submissionScores, setSubmissionScores] = useState<Record<number, number | "">>({});

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = (type: "success" | "error", text: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToastMsg({ type, text });
    toastTimerRef.current = setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, 4000);
  };

  const handleLogout = async () => {
    setLoadingId("logout");
    try {
      await logoutAdminAction();
      router.refresh();
    } finally {
      setLoadingId(null);
    }
  };

  // 1. 제보 승인 처리
  const handleApprove = async (submissionId: number) => {
    const idStr = `approve-${submissionId}`;
    setLoadingId(idStr);

    const customScore = submissionScores[submissionId];
    const scoreToPass = customScore === "" || customScore === undefined ? undefined : customScore;

    try {
      const res = await approveSubmissionAction(submissionId, scoreToPass);
      if (res.success) {
        showToast("success", "제보가 승인되어 정식 축제 목록에 즉시 반영되었습니다.");

        setSubmissions((prev) =>
          prev.map((sub) => (sub.id === submissionId ? { ...sub, status: "APPROVED" } : sub)),
        );
        setSubmissionScores((prev) => {
          const next = { ...prev };
          delete next[submissionId];
          return next;
        });

        if (res.festival) {
          setFestivals((prev) =>
            [...prev, res.festival as AdminFestivalRow].sort((a, b) => a.name.localeCompare(b.name, "ko")),
          );
        }
      } else {
        showToast("error", res.error || "승인 처리에 실패했습니다.");
      }
    } catch (e) {
      console.error(e);
      showToast("error", "서버 통신 중 오류가 발생했습니다.");
    } finally {
      setLoadingId(null);
    }
  };

  // 2. 제보 반려 처리
  const handleReject = async (submissionId: number) => {
    const idStr = `reject-${submissionId}`;
    setLoadingId(idStr);

    try {
      const res = await rejectSubmissionAction(submissionId);
      if (res.success) {
        showToast("success", "해당 제보 건이 반려 처리되었습니다.");
        setSubmissions((prev) =>
          prev.map((sub) => (sub.id === submissionId ? { ...sub, status: "REJECTED" } : sub)),
        );
      } else {
        showToast("error", res.error || "반려 처리에 실패했습니다.");
      }
    } catch (e) {
      console.error(e);
      showToast("error", "서버 통신 중 오류가 발생했습니다.");
    } finally {
      setLoadingId(null);
    }
  };

  // 3. 신뢰도 수동 조정 적용
  const handleAdjustScore = async (festivalId: number) => {
    const idStr = `adjust-${festivalId}`;
    const scoreToApply = tempScores[festivalId];

    if (scoreToApply === undefined || scoreToApply === "" || scoreToApply < 0 || scoreToApply > 100) {
      showToast("error", "0점부터 100점 사이의 유효한 점수를 입력해주세요.");
      return;
    }

    setLoadingId(idStr);

    try {
      const res = await adjustFestivalScoreAction(festivalId, scoreToApply);
      if (res.success && res.festival) {
        const updated = res.festival as AdminFestivalRow;
        showToast("success", "신뢰도 점수가 반영되었습니다.");
        setFestivals((prev) =>
          prev.map((fest) => (fest.id === festivalId ? updated : fest)),
        );
        setTempScores((prev) => {
          const next = { ...prev };
          delete next[festivalId];
          return next;
        });
      } else {
        showToast("error", res.error || "점수 변경에 실패했습니다.");
      }
    } catch (e) {
      console.error(e);
      showToast("error", "서버 통신 중 오류가 발생했습니다.");
    } finally {
      setLoadingId(null);
    }
  };

  // 4. 축제 공개/검토/숨김 상태 변경
  const handleUpdateStatus = async (festivalId: number, nextStatus: FestivalPublishStatus) => {
    const idStr = `status-${festivalId}-${nextStatus}`;
    setLoadingId(idStr);

    try {
      const res = await updateFestivalStatusAction(festivalId, nextStatus);
      if (res.success && res.festival) {
        const updated = res.festival as AdminFestivalRow;
        const statusLabel =
          nextStatus === "VERIFIED" ? "공개됨" : nextStatus === "NEEDS_REVIEW" ? "검토 필요" : "숨김";
        showToast("success", `축제 상태가 '${statusLabel}'(으)로 변경되었습니다.`);
        setFestivals((prev) =>
          prev.map((fest) => (fest.id === festivalId ? updated : fest)),
        );
      } else {
        showToast("error", res.error || "상태 변경에 실패했습니다.");
      }
    } catch (e) {
      console.error(e);
      showToast("error", "서버 통신 중 오류가 발생했습니다.");
    } finally {
      setLoadingId(null);
    }
  };

  const handleScoreInputChange = (
    setter: React.Dispatch<React.SetStateAction<Record<number, number | "">>>,
    id: number,
    val: string,
  ) => {
    const num = parseInt(val, 10);
    if (!Number.isNaN(num)) {
      setter((prev) => ({ ...prev, [id]: Math.max(0, Math.min(100, num)) }));
    } else if (val === "") {
      setter((prev) => ({ ...prev, [id]: "" }));
    }
  };

  // 5. 자동 동기화 및 자율 검증 실행
  const handleAutomatedSync = async () => {
    setSyncLoading(true);
    setSyncReport(null);
    try {
      const res = await runAutomatedSyncAction();
      if (res.success && res.report) {
        setSyncReport(res.report);
        if (res.festivals) setFestivals(res.festivals as AdminFestivalRow[]);
        if (res.submissions) setSubmissions(res.submissions as UserSubmission[]);
        if (res.recentSyncRuns) setSyncRuns(res.recentSyncRuns as SyncRun[]);
        const hasError = res.report.collectorStatuses?.some((s) => s.mode === "error");
        const hasLiveOrFallback = res.report.collectorStatuses?.some(
          (s) => (s.mode === "live" || s.mode === "fallback") && s.id !== "user-submissions",
        );
        if (hasError) {
          showToast(
            "error",
            "일부 공공 API 수집기 호출에 실패했습니다. 아래 수집기 상태와 처리 로그를 확인해주세요.",
          );
        } else if (!hasLiveOrFallback) {
          showToast(
            "error",
            "외부 공공 API 키가 설정되지 않아 실시간 수집을 건너뛰었습니다. 아래 연동 현황을 확인해주세요.",
          );
        } else {
          showToast("success", "공공데이터 실시간 수집 및 교차 병합이 완료되었습니다.");
        }
      } else {
        showToast("error", res.error || "자동 수집 중 오류가 발생했습니다.");
      }
    } catch (e) {
      console.error(e);
      showToast("error", "서버 통신 중 오류가 발생했습니다.");
    } finally {
      setSyncLoading(false);
    }
  };

  const pendingSubmissions = submissions.filter((s) => s.status === "PENDING");
  const processedSubmissions = submissions.filter((s) => s.status !== "PENDING");

  const statusCounts = useMemo(() => {
    return {
      ALL: festivals.length,
      NEEDS_REVIEW: festivals.filter((f) => f.status === "NEEDS_REVIEW").length,
      VERIFIED: festivals.filter((f) => f.status === "VERIFIED").length,
      REJECTED: festivals.filter((f) => f.status === "REJECTED").length,
    };
  }, [festivals]);

  const filteredFestivals = useMemo(() => {
    const kw = festivalQuery.trim().toLowerCase();
    return festivals.filter((f) => {
      if (statusFilter !== "ALL" && f.status !== statusFilter) return false;
      if (!kw) return true;
      return (
        f.name.toLowerCase().includes(kw) ||
        f.region.toLowerCase().includes(kw) ||
        f.category.toLowerCase().includes(kw)
      );
    });
  }, [festivals, statusFilter, festivalQuery]);

  // 4-2. 검토 대기 일괄 공개
  const handleBulkPublishReview = async () => {
    const targetIds = filteredFestivals
      .filter((f) => f.status === "NEEDS_REVIEW")
      .slice(0, 200)
      .map((f) => f.id);
    if (targetIds.length === 0) return;

    setLoadingId("bulk-publish");
    try {
      const res = await bulkUpdateFestivalStatusAction(targetIds, "VERIFIED");
      if (res.success && res.updatedIds) {
        const idSet = new Set(res.updatedIds);
        setFestivals((prev) =>
          prev.map((fest) => (idSet.has(fest.id) ? { ...fest, status: "VERIFIED" } : fest)),
        );
        showToast("success", `검토 대기 축제 ${res.updatedCount}건을 일괄 공개 처리했습니다.`);
      } else {
        showToast("error", res.error || "일괄 공개 처리에 실패했습니다.");
      }
    } catch (e) {
      console.error(e);
      showToast("error", "서버 통신 중 오류가 발생했습니다.");
    } finally {
      setLoadingId(null);
    }
  };

  const getFestivalStatusBadge = (status: string) => {
    if (status === "VERIFIED") {
      return <Badge variant="success">공개됨</Badge>;
    }
    if (status === "NEEDS_REVIEW") {
      return <Badge variant="warning">검토 필요</Badge>;
    }
    return <Badge variant="destructive">숨김</Badge>;
  };

  return (
    <div className="space-y-6">
      {toastMsg && (
        <div
          role="status"
          className={`animate-slide-up fixed right-4 top-20 z-50 flex items-center space-x-2.5 rounded-lg border-2 bg-card p-4 shadow-md ${
            toastMsg.type === "success" ? "border-accent text-accent" : "border-destructive text-destructive"
          }`}
        >
          <AlertCircle size={16} className="shrink-0" />
          <span className="text-xs font-bold leading-none">{toastMsg.text}</span>
        </div>
      )}

      {authMode === "password" && (
        <div className="flex justify-end">
          <button
            type="button"
            disabled={loadingId === "logout"}
            onClick={handleLogout}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
          >
            <LogOut size={14} />
            <span>로그아웃</span>
          </button>
        </div>
      )}

      <div className="relative space-y-4 overflow-hidden rounded-lg border border-border bg-card p-5 shadow-sm md:p-6">
        <div className="relative z-10 flex flex-col justify-between gap-5 md:flex-row md:items-center">
          <div className="flex-1 space-y-1.5 text-sm font-medium">
            <div className="inline-flex items-center space-x-1 rounded-md border border-accent/25 bg-accent/10 px-2.5 py-1 text-xs font-semibold text-accent">
              <Compass size={12} className="shrink-0" />
              <span>수집 상태</span>
            </div>
            <h2 className="flex items-center gap-1.5 text-base font-semibold tracking-normal text-foreground">
              <span>공공데이터 실시간 수집 및 교차 검증</span>
            </h2>
            <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
              한국관광공사 TourAPI(<code className="rounded bg-secondary px-1 py-0.5 text-xs">KorService2</code>), 행정안전부 전국문화축제표준데이터, 한국문화정보원 문화포털, 서울·경기·부산 공식 OpenAPI에서 실시간 수집해 지역·기간·실좌표 기준으로 자동 병합합니다.
            </p>
          </div>
          <div className="w-full shrink-0 md:w-auto">
            <button
              type="button"
              disabled={syncLoading || !isWritable}
              onClick={handleAutomatedSync}
              className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-primary bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/92 disabled:cursor-not-allowed disabled:opacity-60 md:w-auto"
            >
              <RefreshCw size={13} className={syncLoading ? "shrink-0 animate-spin" : "shrink-0"} />
              <span>{syncLoading ? "수집 중..." : "수집 실행"}</span>
            </button>
          </div>
        </div>

        <div className="space-y-2.5 border-t border-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-foreground">
              공식 공공 OpenAPI 연동 현황 (
              {integrations.filter((i) => !i.optionalSupplementary && i.configured).length} /{" "}
              {integrations.filter((i) => !i.optionalSupplementary).length} 연동됨)
            </span>
            <span className="text-muted-foreground">
              <code className="rounded bg-secondary px-1 py-0.5">DATA_GO_KR_API_KEY</code> 1개로 공공데이터포털 4종 동시 활성화
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
            {integrations.map((api) => (
              <div
                key={api.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-border bg-background/70 p-3 text-xs"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant={api.configured ? "success" : "secondary"}>
                      {api.configured ? "연동됨" : "키 미설정"}
                    </Badge>
                    <span className="font-semibold text-foreground">{api.name}</span>
                  </div>
                  <p className="leading-5 text-muted-foreground">{api.coverage}</p>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span>환경변수:</span>
                    {api.envVars.map((envVar) => (
                      <code key={envVar} className="rounded bg-secondary px-1 py-0.5 text-foreground">
                        {envVar}
                      </code>
                    ))}
                  </div>
                </div>
                <a
                  href={api.portalUrl}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`${api.name} 신청 페이지 열기`}
                  title="공식 API 신청/문서 열기"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-card text-muted-foreground transition-colors hover:border-primary hover:text-primary"
                >
                  <ExternalLink size={13} />
                </a>
              </div>
            ))}
          </div>
        </div>

        {syncRuns.length > 0 && (
          <div className="space-y-2 border-t border-border pt-4 text-xs">
            <span className="block font-semibold text-foreground">최근 동기화 이력</span>
            <div className="space-y-1.5">
              {syncRuns.map((run) => (
                <div
                  key={run.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-background/60 px-3 py-2 text-muted-foreground"
                >
                  <div className="flex items-center gap-2">
                    <Badge variant={run.errorCount > 0 ? "destructive" : run.collectedCount > 0 ? "success" : "secondary"}>
                      {run.trigger.toUpperCase()}
                    </Badge>
                    <span>
                      {new Date(run.createdAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}
                    </span>
                  </div>
                  <span>
                    수집 {run.collectedCount} · 병합 {run.mergedCount} · 신규{" "}
                    {run.createdVerifiedCount + run.createdReviewCount}
                    {run.errorCount > 0 ? ` · 실패 ${run.errorCount}` : ""} ({run.durationMs}ms)
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {syncReport && (
          <div className="mt-4 space-y-4 rounded-lg border border-accent/30 bg-background p-5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-accent">
                <Check size={14} />
                <span>동기화 결과 ({syncReport.durationMs}ms)</span>
              </h3>
            </div>

            {syncReport.collectorStatuses && syncReport.collectorStatuses.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {syncReport.collectorStatuses.map((status) => (
                  <div
                    key={status.id}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs"
                  >
                    <Badge
                      variant={
                        status.mode === "live"
                          ? "success"
                          : status.mode === "fallback"
                            ? "warning"
                            : status.mode === "unconfigured"
                              ? "secondary"
                              : "destructive"
                      }
                    >
                      {status.mode === "live"
                        ? "실시간"
                        : status.mode === "fallback"
                          ? "폴백"
                          : status.mode === "unconfigured"
                            ? "키 미설정"
                            : "실패"}
                    </Badge>
                    <span className="font-semibold text-foreground">{status.sourceName}</span>
                    <span className="text-muted-foreground">{status.count}건</span>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 text-xs font-medium sm:grid-cols-5">
              <div className="space-y-1 rounded-lg border border-border bg-card p-3 text-center">
                <span className="block text-muted-foreground">수집</span>
                <span className="text-base font-bold text-foreground">{syncReport.collectedCount}건</span>
              </div>
              <div className="space-y-1 rounded-lg border border-border bg-card p-3 text-center">
                <span className="block text-muted-foreground">제외</span>
                <span className="text-base font-bold text-muted-foreground">{syncReport.skippedCount}건</span>
              </div>
              <div className="space-y-1 rounded-lg border border-border bg-card p-3 text-center">
                <span className="block text-muted-foreground">병합</span>
                <span className="text-base font-bold text-primary">{syncReport.mergedCount}건</span>
              </div>
              <div className="space-y-1 rounded-lg border border-border bg-card p-3 text-center">
                <span className="block text-muted-foreground">공개 등록</span>
                <span className="text-base font-bold text-accent">{syncReport.createdVerifiedCount}건</span>
              </div>
              <div className="space-y-1 rounded-lg border border-border bg-card p-3 text-center">
                <span className="block text-muted-foreground">검토 필요</span>
                <span className="text-base font-bold text-primary">{syncReport.createdReviewCount}건</span>
              </div>
            </div>

            {syncReport.details && syncReport.details.length > 0 && (
              <div className="space-y-1 text-xs">
                <span className="block font-semibold text-muted-foreground">처리 로그</span>
                <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-lg border border-border bg-card p-3 text-xs leading-5 text-muted-foreground">
                  {syncReport.details.map((detail: string, idx: number) => (
                    <div key={idx} className="border-b border-border/20 pb-1 last:border-b-0 last:pb-0">
                      {detail}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex gap-4 border-b border-border pb-px">
        <button
          type="button"
          onClick={() => setActiveTab("submissions")}
          className={`flex cursor-pointer items-center space-x-1.5 border-b-2 pb-2.5 text-sm font-semibold transition-colors ${
            activeTab === "submissions"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <Inbox size={14} className="shrink-0" />
          <span>제보함</span>
          {pendingSubmissions.length > 0 && (
            <span className="flex h-5 items-center justify-center rounded-sm bg-primary px-1.5 text-xs font-semibold text-primary-foreground">
              {pendingSubmissions.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("festivals")}
          className={`flex cursor-pointer items-center space-x-1.5 border-b-2 pb-2.5 text-sm font-semibold transition-colors ${
            activeTab === "festivals"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <Sliders size={14} className="shrink-0" />
          <span>축제·신뢰도 관리</span>
          {statusCounts.NEEDS_REVIEW > 0 && (
            <span className="flex h-5 items-center justify-center rounded-sm bg-amber-500 px-1.5 text-xs font-semibold text-white">
              {statusCounts.NEEDS_REVIEW}
            </span>
          )}
        </button>
      </div>

      {activeTab === "submissions" ? (
        <div className="animate-slide-up space-y-6">
          <div className="space-y-4 rounded-lg border border-border bg-card p-5 shadow-sm md:p-6">
            <div className="mb-2">
              <h3 className="flex items-center space-x-1.5 text-sm font-semibold text-foreground">
                <ListTodo size={15} className="shrink-0 text-primary" />
                <span>검토 대기 제보 ({pendingSubmissions.length}건)</span>
              </h3>
            </div>

            {pendingSubmissions.length > 0 ? (
              <div className="space-y-4">
                {pendingSubmissions.map((sub) => {
                  const safeUrl = normalizeUrl(sub.sourceUrl);
                  return (
                    <div
                      key={sub.id}
                      className="relative flex flex-col items-start justify-between gap-4 rounded-lg border border-border bg-background p-4 transition-colors hover:border-primary/40 md:flex-row md:items-center"
                    >
                      <div className="flex-1 space-y-1.5 text-sm font-medium leading-relaxed">
                        <div className="flex items-center space-x-2 text-xs font-medium">
                          <span className="rounded-md bg-primary/10 px-2 py-0.5 text-primary">{sub.category}</span>
                          <span className="text-muted-foreground">{sub.region}</span>
                        </div>
                        <h4 className="text-base font-semibold tracking-normal text-foreground">
                          {sub.name}
                        </h4>
                        <p className="line-clamp-2 text-sm leading-6 text-muted-foreground">
                          {sub.description || "소개글이 없습니다."}
                        </p>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          <span>{sub.dateRange}</span>
                          {sub.address && <span>{sub.address}</span>}
                          {sub.submitterEmail && <span>이메일: {sub.submitterEmail}</span>}
                          {sub.submitterContact && (
                            <span className="inline-flex items-center gap-1">
                              <Phone size={11} className="shrink-0" />
                              <span>{sub.submitterContact}</span>
                            </span>
                          )}
                        </div>

                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center space-x-1 text-xs font-semibold text-primary hover:underline"
                          >
                            <ChevronRight size={10} />
                            <span>출처 링크 열기</span>
                            <ExternalLink size={10} />
                          </a>
                        )}
                      </div>

                      <div className="flex w-full shrink-0 items-center gap-2.5 border-t border-border/40 pt-3.5 md:w-auto md:border-t-0 md:pt-0">
                        <div className="flex w-full items-center space-x-1.5 text-xs font-medium md:w-auto">
                          <label htmlFor={`sub-score-${sub.id}`} className="shrink-0 text-muted-foreground">
                            점수
                          </label>
                          <Input
                            id={`sub-score-${sub.id}`}
                            type="number"
                            placeholder="자동"
                            min="0"
                            max="100"
                            value={submissionScores[sub.id] ?? ""}
                            onChange={(e) => handleScoreInputChange(setSubmissionScores, sub.id, e.target.value)}
                            className="h-9 w-16 bg-background px-1 text-center text-xs"
                          />
                        </div>

                        <div className="flex w-full gap-2 md:w-auto">
                          <button
                            type="button"
                            disabled={loadingId !== null || !isWritable}
                            className="flex h-9 w-10 cursor-pointer items-center justify-center rounded-lg border border-border bg-secondary text-xs text-primary transition-colors hover:bg-destructive hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                            onClick={() => handleReject(sub.id)}
                            title="반려"
                            aria-label={`${sub.name} 제보 반려`}
                          >
                            {loadingId === `reject-${sub.id}` ? ".." : <X size={13} />}
                          </button>
                          <button
                            type="button"
                            disabled={loadingId !== null || !isWritable}
                            className="flex h-9 cursor-pointer items-center justify-center space-x-1 rounded-lg border border-accent bg-accent px-4 text-xs font-semibold text-accent-foreground shadow-sm transition-colors hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-60"
                            onClick={() => handleApprove(sub.id)}
                          >
                            <span>{loadingId === `approve-${sub.id}` ? "처리중.." : "승인"}</span>
                            {loadingId !== `approve-${sub.id}` && <Check size={13} className="shrink-0" />}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-border bg-secondary/15 p-10 text-center text-sm text-muted-foreground">
                검토할 제보가 없습니다.
              </div>
            )}
          </div>

          {processedSubmissions.length > 0 && (
            <div className="space-y-4 rounded-lg border border-border bg-card p-5 shadow-sm">
              <div className="mb-2">
                <h3 className="text-sm font-semibold text-foreground">
                  처리 완료 ({processedSubmissions.length}건)
                </h3>
              </div>
              <div className="space-y-2 text-sm font-medium">
                {processedSubmissions.map((sub) => (
                  <div
                    key={sub.id}
                    className="flex items-center justify-between rounded-lg border border-border bg-background/50 p-3 text-sm"
                  >
                    <div className="space-y-1">
                      <span className="line-clamp-1 font-semibold text-foreground">{sub.name}</span>
                      <span className="text-xs text-muted-foreground">{sub.region}</span>
                    </div>
                    <Badge variant={sub.status === "APPROVED" ? "success" : "destructive"}>
                      {sub.status === "APPROVED" ? "승인됨" : "반려됨"}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="animate-slide-up space-y-6">
          <div className="space-y-4 rounded-lg border border-border bg-card p-5 shadow-sm md:p-6">
            <div className="flex flex-col justify-between gap-4 border-b border-border pb-4 lg:flex-row lg:items-center">
              <h3 className="flex items-center space-x-1.5 text-sm font-semibold text-foreground">
                <TrendingUp size={15} className="shrink-0 text-primary" />
                <span>축제 노출 및 신뢰도 관리 ({filteredFestivals.length}건)</span>
              </h3>

              <search className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { key: "ALL", label: `전체 ${statusCounts.ALL}` },
                      { key: "NEEDS_REVIEW", label: `검토 필요 ${statusCounts.NEEDS_REVIEW}` },
                      { key: "VERIFIED", label: `공개됨 ${statusCounts.VERIFIED}` },
                      { key: "REJECTED", label: `숨김 ${statusCounts.REJECTED}` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => {
                        setStatusFilter(tab.key);
                        setVisibleCount(ADMIN_PAGE_SIZE);
                      }}
                      className={`h-8 cursor-pointer rounded-md border px-2.5 text-xs font-semibold transition-colors ${
                        statusFilter === tab.key
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="relative sm:w-56">
                  <Input
                    type="search"
                    value={festivalQuery}
                    onChange={(e) => {
                      setFestivalQuery(e.target.value);
                      setVisibleCount(ADMIN_PAGE_SIZE);
                    }}
                    placeholder="축제명·지역 검색"
                    aria-label="관리자 축제 검색"
                    className="!h-9 pl-8 !text-xs"
                  />
                  <Search size={14} className="pointer-events-none absolute left-2.5 top-2.5 text-muted-foreground" />
                </div>
              </search>
            </div>

            {statusFilter === "NEEDS_REVIEW" && filteredFestivals.length > 0 && isWritable && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs">
                <span className="font-medium text-amber-800 dark:text-amber-300">
                  현재 필터된 검토 대기 축제 <strong>{filteredFestivals.length}건</strong>을 한 번에 공개 상태로 전환할 수 있습니다.
                </span>
                <button
                  type="button"
                  disabled={loadingId !== null}
                  onClick={handleBulkPublishReview}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Eye size={13} />
                  <span>
                    {loadingId === "bulk-publish"
                      ? "일괄 공개 중..."
                      : `검토 대기 일괄 공개 (${Math.min(filteredFestivals.length, 200)}건)`}
                  </span>
                </button>
              </div>
            )}

            {filteredFestivals.length > 0 ? (
              <div className="space-y-3">
                {filteredFestivals.slice(0, visibleCount).map((fest) => {
                  const hasPendingScore =
                    tempScores[fest.id] !== undefined &&
                    tempScores[fest.id] !== "" &&
                    tempScores[fest.id] !== fest.trustScore;
                  const sourceBadges = Array.from(
                    new Set((fest.sources || []).map((s) => SOURCE_TYPE_SHORT_LABELS[s.type] || s.type)),
                  );

                  return (
                    <div
                      key={fest.id}
                      className="flex flex-col items-start justify-between gap-4 rounded-lg border border-border bg-background/40 p-4 transition-colors hover:border-primary/30 lg:flex-row lg:items-center"
                    >
                      <div className="flex-1 space-y-1 text-sm font-medium leading-relaxed">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
                          {getFestivalStatusBadge(fest.status)}
                          <span className="rounded-md bg-primary/10 px-2 py-0.5 text-primary">{fest.category}</span>
                          <span className="text-muted-foreground">{fest.region}</span>
                          <span className="text-muted-foreground">
                            · {formatKoreaDateRange(fest.startDate, fest.endDate, "dot")}
                          </span>
                          {sourceBadges.map((label) => (
                            <span
                              key={label}
                              className="rounded border border-border bg-secondary/70 px-1.5 py-0.5 text-[11px] font-semibold text-foreground"
                            >
                              {label}
                            </span>
                          ))}
                        </div>
                        <div className="flex items-center gap-2">
                          <Link
                            href={`/festivals/${fest.id}`}
                            className="text-base font-semibold tracking-normal text-foreground hover:text-primary hover:underline"
                          >
                            {fest.name}
                          </Link>
                        </div>
                        <span className="block text-xs font-medium text-muted-foreground">
                          현재 신뢰도 <span className="font-semibold text-primary">{fest.trustScore}%</span>
                          {fest.status === "NEEDS_REVIEW" && " · 70점 이상 조정 또는 공개 전환 시 메인 화면에 노출됩니다"}
                        </span>
                      </div>

                      <div className="flex w-full flex-wrap items-center gap-2 border-t border-border/40 pt-3.5 lg:w-auto lg:border-t-0 lg:pt-0">
                        <div className="flex items-center space-x-1.5 text-xs font-medium">
                          <label htmlFor={`fest-score-${fest.id}`} className="shrink-0 text-muted-foreground">
                            점수
                          </label>
                          <Input
                            id={`fest-score-${fest.id}`}
                            type="number"
                            placeholder={String(fest.trustScore)}
                            min="0"
                            max="100"
                            value={tempScores[fest.id] ?? ""}
                            onChange={(e) => handleScoreInputChange(setTempScores, fest.id, e.target.value)}
                            className="h-9 w-20 bg-background px-1 text-center text-xs"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={loadingId !== null || !hasPendingScore || !isWritable}
                          className={`h-9 shrink-0 cursor-pointer rounded-lg border px-3 text-xs font-semibold ${
                            hasPendingScore && isWritable
                              ? "border-primary bg-primary text-primary-foreground shadow-sm"
                              : "cursor-not-allowed border-border bg-secondary text-muted-foreground"
                          }`}
                          onClick={() => handleAdjustScore(fest.id)}
                        >
                          {loadingId === `adjust-${fest.id}` ? ".." : "점수 적용"}
                        </button>

                        {fest.status !== "VERIFIED" && (
                          <button
                            type="button"
                            disabled={loadingId !== null || !isWritable}
                            onClick={() => handleUpdateStatus(fest.id, "VERIFIED")}
                            className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-60 dark:text-emerald-300"
                          >
                            <Eye size={13} />
                            <span>공개 전환</span>
                          </button>
                        )}

                        {fest.status !== "NEEDS_REVIEW" && (
                          <button
                            type="button"
                            disabled={loadingId !== null || !isWritable}
                            onClick={() => handleUpdateStatus(fest.id, "NEEDS_REVIEW")}
                            className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 text-xs font-semibold text-amber-700 transition-colors hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-60 dark:text-amber-300"
                          >
                            <Clock size={13} />
                            <span>검토 필요</span>
                          </button>
                        )}

                        {fest.status !== "REJECTED" && (
                          <button
                            type="button"
                            disabled={loadingId !== null || !isWritable}
                            onClick={() => handleUpdateStatus(fest.id, "REJECTED")}
                            className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-3 text-xs font-semibold text-muted-foreground transition-colors hover:border-destructive/40 hover:text-destructive disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <EyeOff size={13} />
                            <span>숨김</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                {filteredFestivals.length > visibleCount && (
                  <div className="flex justify-center pt-2">
                    <button
                      type="button"
                      onClick={() => setVisibleCount((prev) => prev + ADMIN_PAGE_SIZE)}
                      className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-5 text-xs font-semibold text-foreground transition-colors hover:bg-secondary"
                    >
                      <span>
                        더 보기 ({visibleCount} / {filteredFestivals.length}건 표시 중)
                      </span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-border bg-secondary/15 p-8 text-center text-sm text-muted-foreground">
                선택한 조건에 해당하는 축제가 없습니다.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
