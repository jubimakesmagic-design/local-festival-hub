// src/components/festivals/FestivalFilters.tsx
"use client";

import { useEffect, useId, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import { parseKoreaDateInput } from "@/lib/dates";

export function FestivalFilters({ resultCount }: { resultCount?: number }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const dialogTitleId = useId();

  // URL 쿼리 상태 파싱
  const currentRegion = searchParams.get("region") || "all";
  const currentCategory = searchParams.get("category") || "all";
  const currentMonth = searchParams.get("month") || "all";
  const hasDateRange = Boolean(
    parseKoreaDateInput(searchParams.get("start")) ||
      parseKoreaDateInput(searchParams.get("end"), true),
  );
  const hasParking = searchParams.get("parking") === "true";
  const hasShuttle = searchParams.get("shuttle") === "true";
  const isPetFriendly = searchParams.get("pet") === "true";
  const isChildFriendly = searchParams.get("child") === "true";
  const isMajor = searchParams.get("major") === "true";
  const hasContest = searchParams.get("contest") === "true";
  const hasPrize = searchParams.get("prize") === "true";
  const defaultProgress = hasDateRange ? "all" : "active";
  const currentProgress = searchParams.get("progress") || defaultProgress;

  const activeFilterCount = [
    currentRegion !== "all",
    currentCategory !== "all",
    currentMonth !== "all",
    currentProgress !== defaultProgress,
    isMajor,
    hasContest,
    hasPrize,
    hasParking,
    hasShuttle,
    isPetFriendly,
    isChildFriendly,
  ].filter(Boolean).length;

  // closedby 미지원 구형 브라우저용 바깥 영역 클릭(light-dismiss) 폴백
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || "closedBy" in HTMLDialogElement.prototype) {
      return;
    }

    let pointerDownOutside = false;

    const isOutside = (e: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    };

    const handlePointerDown = (e: PointerEvent) => {
      pointerDownOutside = e.target === dialog && isOutside(e);
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (pointerDownOutside && e.target === dialog && isOutside(e)) {
        dialog.close();
      }
      pointerDownOutside = false;
    };

    dialog.addEventListener("pointerdown", handlePointerDown);
    dialog.addEventListener("pointerup", handlePointerUp);

    return () => {
      dialog.removeEventListener("pointerdown", handlePointerDown);
      dialog.removeEventListener("pointerup", handlePointerUp);
    };
  }, []);

  const regions = [
    { value: "all", label: "전국 전체" },
    { value: "서울", label: "서울" },
    { value: "부산", label: "부산" },
    { value: "대구", label: "대구" },
    { value: "인천", label: "인천" },
    { value: "광주", label: "광주" },
    { value: "대전", label: "대전" },
    { value: "울산", label: "울산" },
    { value: "세종", label: "세종" },
    { value: "경기", label: "경기도" },
    { value: "강원", label: "강원도" },
    { value: "충북", label: "충청북도" },
    { value: "충남", label: "충청남도" },
    { value: "전북", label: "전라북도" },
    { value: "전남", label: "전라남도" },
    { value: "경북", label: "경상북도" },
    { value: "경남", label: "경상남도" },
    { value: "제주", label: "제주" },
  ];

  const categories = [
    { value: "all", label: "전체 카테고리" },
    { value: "FOOD", label: "먹거리 축제" },
    { value: "NATURE", label: "자연/경관" },
    { value: "CULTURE", label: "전통/문화" },
    { value: "ART", label: "전시/예술" },
    { value: "MUSIC", label: "공연/음악" },
    { value: "OTHER", label: "기타 행사" },
  ];

  const months = [
    { value: "all", label: "전체" },
    ...Array.from({ length: 12 }, (_, idx) => ({ value: String(idx + 1), label: `${idx + 1}월` })),
  ];

  const progressOptions = [
    { value: "active", label: "진행 중 및 예정" },
    { value: "all", label: "전체 축제 (지난 축제 포함)" },
    { value: "ongoing", label: "지금 진행 중" },
    { value: "upcoming", label: "앞으로 열림" },
    { value: "ended", label: "종료됨" },
  ];

  const updateFilterParam = (key: string, value: string | boolean) => {
    const params = new URLSearchParams(searchParams.toString());

    if (key === "progress") {
      if (value === defaultProgress) {
        params.delete(key);
      } else {
        params.set(key, String(value));
      }
    } else if (value === "all" || value === false || value === "") {
      params.delete(key);
    } else {
      params.set(key, String(value));
    }

    const qs = params.toString();
    router.push(qs ? `/?${qs}` : "/");
  };

  const handleResetFilters = () => {
    dialogRef.current?.close();
    router.push("/");
  };

  const renderFilterSections = (showDesktopReset: boolean) => (
    <div className="space-y-6 text-sm font-medium">
      <div className="space-y-2.5">
        <h3 className="text-sm font-semibold text-foreground">지역</h3>
        <div className="grid max-h-72 grid-cols-2 gap-2 overflow-y-auto pr-1">
          {regions.map((reg) => {
            const isSelected = currentRegion === reg.value;
            return (
              <button
                key={reg.value}
                type="button"
                aria-pressed={isSelected}
                onClick={() => updateFilterParam("region", reg.value)}
                className={`flex min-h-11 cursor-pointer items-center justify-between rounded-lg border px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                  isSelected
                    ? "border-primary bg-primary text-primary-foreground shadow-sm"
                    : "border-border bg-background text-foreground hover:bg-secondary/60"
                }`}
              >
                <span>{reg.label}</span>
                {isSelected && <Check size={14} className="shrink-0 text-primary-foreground" />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2.5">
        <h3 className="text-sm font-semibold text-foreground">개최 월</h3>
        <div className="grid grid-cols-4 gap-1.5">
          {months.map((m) => {
            const isSelected = currentMonth === m.value;
            return (
              <button
                key={m.value}
                type="button"
                aria-pressed={isSelected}
                onClick={() => updateFilterParam("month", m.value)}
                className={`flex min-h-10 cursor-pointer items-center justify-center rounded-lg border py-2 text-sm font-medium transition-colors ${
                  isSelected
                    ? "border-primary bg-primary text-primary-foreground shadow-sm"
                    : "border-border bg-background text-foreground hover:bg-secondary/60"
                }`}
              >
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2.5">
        <h3 className="text-sm font-semibold text-foreground">분야</h3>
        <div className="flex flex-col space-y-1.5">
          {categories.map((cat) => {
            const isSelected = currentCategory === cat.value;
            return (
              <button
                key={cat.value}
                type="button"
                aria-pressed={isSelected}
                onClick={() => updateFilterParam("category", cat.value)}
                className={`flex min-h-11 cursor-pointer items-center justify-between rounded-lg border px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                  isSelected
                    ? "border-primary bg-primary text-primary-foreground shadow-sm"
                    : "border-border bg-background text-foreground hover:bg-secondary/60"
                }`}
              >
                <span>{cat.label}</span>
                {isSelected && <Check size={14} className="shrink-0 text-primary-foreground" />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2.5">
        <h3 className="text-sm font-semibold text-foreground">진행 상태</h3>
        <div className="flex flex-col space-y-1.5">
          {progressOptions.map((prog) => {
            const isSelected = currentProgress === prog.value;
            return (
              <button
                key={prog.value}
                type="button"
                aria-pressed={isSelected}
                onClick={() => updateFilterParam("progress", prog.value)}
                className={`flex min-h-11 cursor-pointer items-center justify-between rounded-lg border px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                  isSelected
                    ? "border-primary bg-primary text-primary-foreground shadow-sm"
                    : "border-border bg-background text-foreground hover:bg-secondary/60"
                }`}
              >
                <span>{prog.label}</span>
                {isSelected && <Check size={14} className="shrink-0 text-primary-foreground" />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2.5">
        <h3 className="text-sm font-semibold text-foreground">규모 · 대회 · 경품</h3>
        <div className="space-y-2">
          {[
            {
              key: "major",
              val: isMajor,
              label: "대형 · 예산 축제",
              hint: "공시 3억↑·문체부 지정",
            },
            {
              key: "contest",
              val: hasContest,
              label: "전국대회 · 경연",
              hint: "가요제·마라톤·콘테스트",
            },
            {
              key: "prize",
              val: hasPrize,
              label: "경품 · 이벤트 혜택",
              hint: "추첨·스탬프·상품권·시식",
            },
          ].map((opt) => (
            <label
              key={opt.key}
              className={`flex min-h-11 cursor-pointer items-start space-x-3 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors ${
                opt.val
                  ? "border-primary/40 bg-primary/10 text-foreground"
                  : "border-border bg-background hover:bg-secondary/60"
              }`}
            >
              <input
                type="checkbox"
                checked={opt.val}
                onChange={(e) => updateFilterParam(opt.key, e.target.checked)}
                className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer rounded-sm border-border text-primary focus:ring-primary/20"
              />
              <span className="flex flex-col leading-tight">
                <span>{opt.label}</span>
                <span className="mt-0.5 text-[11px] font-normal text-muted-foreground">
                  {opt.hint}
                </span>
              </span>
            </label>
          ))}
        </div>
      </div>

      <div className="space-y-2.5">
        <h3 className="text-sm font-semibold text-foreground">편의정보</h3>
        <div className="space-y-2">
          {[
            { key: "parking", val: hasParking, label: "주차공간 제공" },
            { key: "shuttle", val: hasShuttle, label: "셔틀버스 운영" },
            { key: "pet", val: isPetFriendly, label: "반려동물 동반 가능" },
            { key: "child", val: isChildFriendly, label: "아이와 가기 좋은 곳" },
          ].map((opt) => (
            <label
              key={opt.key}
              className="flex min-h-11 cursor-pointer items-center space-x-3 rounded-lg border border-border bg-background px-3 py-2.5 text-sm font-medium transition-colors hover:bg-secondary/60"
            >
              <input
                type="checkbox"
                checked={opt.val}
                onChange={(e) => updateFilterParam(opt.key, e.target.checked)}
                className="h-5 w-5 shrink-0 cursor-pointer rounded-sm border-border text-primary focus:ring-primary/20"
              />
              <span>{opt.label}</span>
            </label>
          ))}
        </div>
      </div>

      {showDesktopReset && (
        <button
          type="button"
          className="flex h-11 w-full cursor-pointer items-center justify-center rounded-lg border border-border bg-background text-sm font-semibold text-foreground transition-colors hover:bg-secondary/70"
          onClick={handleResetFilters}
        >
          <RotateCcw size={16} className="mr-2 shrink-0 text-muted-foreground" />
          조건 초기화
        </button>
      )}
    </div>
  );

  return (
    <>
      <aside className="hidden w-64 shrink-0 lg:block" aria-label="축제 상세 조건 필터">
        <div className="sticky top-20 rounded-lg border border-border bg-card p-4 shadow-sm">
          <div className="mb-4 flex flex-row items-center justify-between border-b border-border pb-3">
            <h2 className="flex items-center space-x-1.5 text-sm font-semibold text-foreground">
              <SlidersHorizontal size={16} className="text-primary" />
              <span>상세 조건</span>
            </h2>
            {activeFilterCount > 0 && (
              <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                {activeFilterCount}개 적용
              </span>
            )}
          </div>
          <search>{renderFilterSections(true)}</search>
        </div>
      </aside>

      <div className="mb-4 w-full lg:hidden">
        <button
          type="button"
          onClick={() => dialogRef.current?.showModal()}
          className="flex h-12 w-full cursor-pointer items-center justify-center space-x-2 rounded-lg border border-primary bg-primary px-4 py-3 text-base font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/92"
        >
          <SlidersHorizontal size={20} />
          <span>
            {activeFilterCount > 0 ? `상세 조건 열기 (${activeFilterCount}개 적용 중)` : "상세 조건 열기"}
          </span>
        </button>
      </div>

      <dialog
        ref={dialogRef}
        aria-labelledby={dialogTitleId}
        {...({ closedby: "any" } as Record<string, string>)}
        className="animate-slide-down fixed inset-x-0 bottom-0 top-auto m-0 max-h-[90dvh] w-full max-w-none overflow-hidden rounded-t-xl border-t border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-xs focus:outline-none lg:hidden"
      >
        <div className="flex max-h-[90dvh] flex-col">
          <div className="flex items-center justify-between border-b border-border px-4 py-3.5">
            <h2
              id={dialogTitleId}
              className="flex items-center space-x-2 text-base font-bold text-foreground"
            >
              <SlidersHorizontal size={18} className="text-primary" />
              <span>상세 조건 선택</span>
            </h2>
            <button
              type="button"
              data-compact-control="true"
              onClick={() => dialogRef.current?.close()}
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg bg-secondary text-muted-foreground transition-colors hover:text-foreground"
              aria-label="상세 조건 닫기"
            >
              <X size={20} />
            </button>
          </div>

          <search className="flex-1 overflow-y-auto px-4 py-4">
            {renderFilterSections(false)}
          </search>

          <div className="grid grid-cols-2 gap-2 border-t border-border bg-card px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={handleResetFilters}
              className="flex h-11 cursor-pointer items-center justify-center rounded-lg border border-border bg-background text-sm font-semibold text-foreground transition-colors hover:bg-secondary"
            >
              <RotateCcw size={15} className="mr-1.5 shrink-0 text-muted-foreground" />
              초기화
            </button>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="flex h-11 cursor-pointer items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/92"
            >
              {typeof resultCount === "number" ? `결과 ${resultCount}개 보기` : "결과 확인하기"}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
