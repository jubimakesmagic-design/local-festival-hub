// src/app/page.tsx
import Link from "next/link";
import { Suspense } from "react";
import { Prisma } from "@prisma/client";
import {
  CalendarDays,
  CheckCircle2,
  Database,
  Map,
  MapPin,
  RotateCcw,
} from "lucide-react";
import { db } from "@/lib/db";
import { FestivalCard } from "@/components/festivals/FestivalCard";
import { FestivalFilters } from "@/components/festivals/FestivalFilters";
import { FestivalSearch } from "@/components/festivals/FestivalSearch";
import { FestivalSort } from "@/components/festivals/FestivalSort";
import {
  getFestivalNow,
  getMonthOverlapRanges,
  parseKoreaDateInput,
} from "@/lib/dates";
import {
  calculateDistanceKm,
  isValidKoreaCoordinate,
  resolveKoreaCoordinates,
} from "@/lib/korea-coords";

export interface PageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

const CATEGORY_LABELS: Record<string, string> = {
  FOOD: "먹거리 축제",
  NATURE: "자연/경관",
  CULTURE: "전통/문화",
  ART: "전시/예술",
  MUSIC: "공연/음악",
  OTHER: "기타 행사",
};

const PROGRESS_LABELS: Record<string, string> = {
  all: "지난 축제 포함 전체",
  ongoing: "지금 진행 중",
  upcoming: "앞으로 열림",
  ended: "종료됨",
};

export default async function Home({ searchParams }: PageProps) {
  const resolvedParams = await searchParams;

  const q = typeof resolvedParams.q === "string" ? resolvedParams.q.trim() : "";
  const region = typeof resolvedParams.region === "string" ? resolvedParams.region.trim() : "all";
  const category = typeof resolvedParams.category === "string" ? resolvedParams.category : "all";
  const month = typeof resolvedParams.month === "string" ? resolvedParams.month : "all";
  const rangeStart = typeof resolvedParams.start === "string" ? resolvedParams.start : "";
  const rangeEnd = typeof resolvedParams.end === "string" ? resolvedParams.end : "";

  const rawLat = typeof resolvedParams.lat === "string" ? Number(resolvedParams.lat) : NaN;
  const rawLng = typeof resolvedParams.lng === "string" ? Number(resolvedParams.lng) : NaN;
  const hasUserLocation = isValidKoreaCoordinate(rawLat, rawLng);

  const requestedSort =
    typeof resolvedParams.sort === "string"
      ? resolvedParams.sort
      : hasUserLocation
        ? "distance"
        : "trust";
  const sort = requestedSort === "distance" && !hasUserLocation ? "trust" : requestedSort;

  const hasParking = resolvedParams.parking === "true";
  const hasShuttle = resolvedParams.shuttle === "true";
  const isPetFriendly = resolvedParams.pet === "true";
  const isChildFriendly = resolvedParams.child === "true";
  const isMajor = resolvedParams.major === "true";
  const hasContest = resolvedParams.contest === "true";
  const hasPrize = resolvedParams.prize === "true";

  const today = getFestivalNow();

  const where: Prisma.FestivalWhereInput = {
    status: "VERIFIED",
  };
  const andConditions: Prisma.FestivalWhereInput[] = [];

  if (q) {
    andConditions.push({
      OR: [
        { name: { contains: q } },
        { description: { contains: q } },
        { region: { contains: q } },
        { address: { contains: q } },
        {
          programs: {
            some: {
              OR: [{ name: { contains: q } }, { content: { contains: q } }],
            },
          },
        },
      ],
    });
  }

  // 광역자치단체 접두사 기준으로 매칭해 "광주" 선택 시 "경기 광주시"가 혼입되지 않도록 합니다.
  if (region !== "all" && region) {
    andConditions.push({
      OR: [{ region }, { region: { startsWith: `${region} ` } }],
    });
  }

  if (category !== "all") {
    where.category = category;
  }

  if (hasParking) where.hasParking = true;
  if (hasShuttle) where.hasShuttle = true;
  if (isPetFriendly) where.isPetFriendly = true;
  if (isChildFriendly) where.isChildFriendly = true;
  if (isMajor) where.isMajorDesignated = true;
  if (hasContest) where.hasNationalContest = true;
  if (hasPrize) where.hasPrizeEvent = true;

  // 개최 월 필터 (연말·연초 경계 누락 방지를 위해 기준 연도 전후 3개년 월간 범위 오버랩 검사)
  if (month !== "all") {
    const mNum = Number(month);
    const monthRanges = getMonthOverlapRanges(mNum, today);
    if (monthRanges.length > 0) {
      andConditions.push({
        OR: monthRanges.map((r) => ({
          startDate: { lte: r.endDate },
          endDate: { gte: r.startDate },
        })),
      });
    }
  }

  // 날짜 범위 필터 (한쪽 날짜만 입력하면 열린 구간으로 조회해 UI 표기와 일치시킵니다)
  const parsedStart = parseKoreaDateInput(rangeStart, false);
  const parsedEnd = parseKoreaDateInput(rangeEnd, true);
  let chipRangeStart = parsedStart ? rangeStart.trim() : "";
  let chipRangeEnd = parsedEnd ? rangeEnd.trim() : "";

  if (parsedStart && parsedEnd) {
    let searchStart = parsedStart;
    let searchEnd = parsedEnd;
    if (searchStart > searchEnd) {
      searchStart = parseKoreaDateInput(rangeEnd, false)!;
      searchEnd = parseKoreaDateInput(rangeStart, true)!;
      [chipRangeStart, chipRangeEnd] = [chipRangeEnd, chipRangeStart];
    }

    andConditions.push({
      startDate: { lte: searchEnd },
      endDate: { gte: searchStart },
    });
  } else if (parsedStart) {
    andConditions.push({
      endDate: { gte: parsedStart },
    });
  } else if (parsedEnd) {
    andConditions.push({
      startDate: { lte: parsedEnd },
    });
  }

  const progressDefault = parsedStart || parsedEnd ? "all" : "active";
  const progress =
    typeof resolvedParams.progress === "string" ? resolvedParams.progress : progressDefault;

  if (progress === "active") {
    andConditions.push({ endDate: { gte: today } });
  } else if (progress === "ongoing") {
    andConditions.push({
      startDate: { lte: today },
      endDate: { gte: today },
    });
  } else if (progress === "upcoming") {
    andConditions.push({ startDate: { gt: today } });
  } else if (progress === "ended") {
    andConditions.push({ endDate: { lt: today } });
  }

  if (andConditions.length > 0) {
    where.AND = andConditions;
  }

  let orderBy: Prisma.FestivalOrderByWithRelationInput[];
  if (sort === "benefit") {
    orderBy = [{ benefitScore: "desc" }, { budgetManwon: "desc" }, { trustScore: "desc" }, { startDate: "asc" }];
  } else if (sort === "budget") {
    orderBy = [{ budgetManwon: "desc" }, { benefitScore: "desc" }, { trustScore: "desc" }, { id: "asc" }];
  } else if (sort === "newest") {
    orderBy = [{ createdAt: "desc" }, { id: "desc" }];
  } else if (sort === "date") {
    orderBy = [{ startDate: "asc" }, { trustScore: "desc" }, { id: "asc" }];
  } else if (sort === "views") {
    orderBy = [{ views: "desc" }, { trustScore: "desc" }, { id: "asc" }];
  } else {
    orderBy = [{ trustScore: "desc" }, { startDate: "asc" }, { id: "asc" }];
  }

  const [rawFestivals, latestSyncRun] = await Promise.all([
    db.festival.findMany({
      where,
      orderBy,
    }),
    db.syncRun.findFirst({
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
  ]);

  const formattedLastSync = latestSyncRun
    ? new Intl.DateTimeFormat("ko-KR", {
        timeZone: "Asia/Seoul",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(new Date(latestSyncRun.createdAt))
    : null;

  const enrichedFestivals = rawFestivals.map((fest) => {
    let distanceKm: number | null = null;
    if (hasUserLocation) {
      const coords = isValidKoreaCoordinate(fest.latitude, fest.longitude)
        ? { latitude: fest.latitude!, longitude: fest.longitude! }
        : resolveKoreaCoordinates(fest.region, fest.address);

      if (coords) {
        distanceKm = calculateDistanceKm(rawLat, rawLng, coords.latitude, coords.longitude);
      }
    }
    return { festival: fest, distanceKm };
  });

  if (sort === "distance" && hasUserLocation) {
    enrichedFestivals.sort((a, b) => {
      const distA = a.distanceKm ?? Number.POSITIVE_INFINITY;
      const distB = b.distanceKm ?? Number.POSITIVE_INFINITY;
      if (distA !== distB) return distA - distB;
      return b.festival.trustScore - a.festival.trustScore;
    });
  }

  const totalCount = enrichedFestivals.length;
  const activeCount = enrichedFestivals.filter(({ festival: f }) => {
    const start = new Date(f.startDate);
    const end = new Date(f.endDate);
    return start <= today && end >= today;
  }).length;
  const verifiedCount = enrichedFestivals.filter(({ festival: f }) => f.trustScore >= 80).length;

  const activeChips: string[] = [];
  if (q) activeChips.push(`검색어: ${q}`);
  if (region !== "all" && region) activeChips.push(`지역: ${region}`);
  if (month !== "all") activeChips.push(`${month}월 개최`);
  if (category !== "all") activeChips.push(CATEGORY_LABELS[category] || category);
  if (chipRangeStart || chipRangeEnd) {
    activeChips.push(`기간: ${chipRangeStart || "전체"} ~ ${chipRangeEnd || "전체"}`);
  }
  if (progress !== progressDefault && PROGRESS_LABELS[progress]) {
    activeChips.push(PROGRESS_LABELS[progress]);
  }
  if (isMajor) activeChips.push("대형·예산 축제");
  if (hasContest) activeChips.push("전국대회·경연");
  if (hasPrize) activeChips.push("경품·혜택");
  if (hasParking) activeChips.push("주차 가능");
  if (hasShuttle) activeChips.push("셔틀 운영");
  if (isPetFriendly) activeChips.push("반려동물 동반");
  if (isChildFriendly) activeChips.push("아이 동반 추천");
  if (hasUserLocation) activeChips.push("내 주변 기준");

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto max-w-7xl px-4 py-6 pb-24 md:px-6 md:py-8 md:pb-10">
        <section className="mb-5 border-b border-border pb-5 md:mb-6 md:pb-6">
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
            <div className="max-w-3xl">
              <div className="mb-2 flex flex-wrap items-center gap-2 text-sm font-medium text-primary">
                <MapPin size={16} className="shrink-0" />
                <span>전국 로컬 축제 안내</span>
                {formattedLastSync && (
                  <span className="rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                    공공데이터 동기화 {formattedLastSync}
                  </span>
                )}
              </div>
              <h1 className="text-2xl font-bold leading-tight tracking-normal text-foreground md:text-3xl">
                날짜와 지역에 맞는 동네축제를 찾아보세요
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground md:text-base">
                공식 출처가 확인된 축제 정보를 기준으로 기간, 지역, 내 주변 거리와 편의 조건을 빠르게 좁힐 수 있습니다.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 lg:min-w-[360px]">
              {[
                { label: "검색 결과", value: totalCount, icon: Database },
                { label: "진행 중", value: activeCount, icon: CalendarDays },
                { label: "고신뢰", value: verifiedCount, icon: CheckCircle2 },
              ].map((stat) => {
                const Icon = stat.icon;
                return (
                  <div
                    key={stat.label}
                    className="min-h-20 rounded-lg border border-border bg-card p-3 shadow-sm"
                  >
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <Icon size={16} className="shrink-0 text-primary" />
                      <span className="text-xs font-medium leading-snug md:text-sm">{stat.label}</span>
                    </div>
                    <strong className="mt-2 block text-xl font-bold text-foreground md:text-2xl">
                      {stat.value}개
                    </strong>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className="mb-6 rounded-lg border border-border bg-card p-3 shadow-sm md:p-4">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
            <div className="w-full">
              <Suspense fallback={<div className="h-12 animate-pulse rounded-lg bg-muted/20" />}>
                <FestivalSearch />
              </Suspense>
            </div>
            <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-end sm:justify-between lg:w-64 lg:flex-col lg:items-stretch lg:justify-end">
              <span className="text-sm font-medium text-muted-foreground">
                현재 조건 <strong className="font-semibold text-foreground">{totalCount}개</strong>
              </span>
              <Suspense fallback={<div className="h-12 w-48 animate-pulse rounded-lg bg-muted/20" />}>
                <FestivalSort />
              </Suspense>
            </div>
          </div>
        </section>

        <section className="flex flex-col items-start gap-6 lg:flex-row">
          <Suspense fallback={<div className="h-96 w-64 animate-pulse rounded-lg bg-muted/20" />}>
            <FestivalFilters resultCount={totalCount} />
          </Suspense>

          <div className="w-full flex-1 space-y-4">
            {activeChips.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-muted-foreground">적용 조건:</span>
                  {activeChips.map((chip) => (
                    <span
                      key={chip}
                      className="rounded-md border border-primary/20 bg-primary/10 px-2 py-1 font-semibold text-primary"
                    >
                      {chip}
                    </span>
                  ))}
                </div>
                <Link
                  href="/"
                  className="inline-flex min-h-8 items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 font-semibold text-muted-foreground transition-colors hover:text-foreground"
                >
                  <RotateCcw size={13} />
                  <span>전체 초기화</span>
                </Link>
              </div>
            )}

            {enrichedFestivals.length > 0 ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {enrichedFestivals.map(({ festival, distanceKm }) => (
                  <div key={festival.id}>
                    <FestivalCard festival={festival} distanceKm={distanceKm} />
                  </div>
                ))}
              </div>
            ) : (
              <div className="mx-auto mt-6 max-w-md rounded-lg border border-dashed border-border bg-card p-8 text-center shadow-sm md:p-10">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
                  <Map size={26} />
                </div>
                <div className="mt-4 space-y-2">
                  <h2 className="text-lg font-semibold text-foreground">조건에 맞는 축제가 없습니다</h2>
                  <p className="text-sm leading-6 text-muted-foreground">
                    검색어를 바꾸거나 선택한 필터 조건을 초기화해 보세요. 지난 행사는 진행 상태에서 &lsquo;전체 축제&rsquo;를 선택하면 볼 수 있습니다.
                  </p>
                </div>
                <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
                  <Link
                    href="/"
                    className="press-button inline-flex h-11 items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-semibold"
                  >
                    <RotateCcw size={15} />
                    <span>조건 전체 초기화</span>
                  </Link>
                  <Link
                    href="/?progress=all"
                    className="inline-flex h-11 items-center justify-center rounded-lg border border-border bg-background px-4 text-sm font-semibold text-foreground transition-colors hover:bg-secondary"
                  >
                    지난 축제까지 보기
                  </Link>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
