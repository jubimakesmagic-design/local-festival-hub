// src/app/festivals/[id]/page.tsx
import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Award,
  Baby,
  Bus,
  Calendar,
  Car,
  Clock,
  ExternalLink,
  Eye,
  Gift,
  Info,
  Landmark,
  Link2,
  MapPin,
  PawPrint,
  ShieldCheck,
  Sparkles,
  Trophy,
} from "lucide-react";
import { db, isDatabaseWritable } from "@/lib/db";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { FestivalStatusBadge } from "@/components/festivals/FestivalStatusBadge";
import { FestivalMapPlaceholder } from "@/components/festivals/FestivalMapPlaceholder";
import { FestivalViewTracker } from "@/components/festivals/FestivalViewTracker";
import { FestivalImage } from "@/components/festivals/FestivalImage";
import { Badge } from "@/components/ui/Badge";
import {
  formatBudgetCompactBadge,
  formatBudgetKorean,
  parsePerkHighlights,
} from "@/lib/collectors/perks";
import {
  isLikelyStockImage,
  isSpecificSourceUrl,
  normalizeUrl,
  parsePositiveIntId,
} from "@/lib/collectors/quality";
import { formatKoreaDateRange } from "@/lib/dates";
import { isValidKoreaCoordinate, resolveKoreaCoordinates } from "@/lib/korea-coords";

export interface PageProps {
  params: Promise<{ id: string }>;
}

const CATEGORY_LABELS: Record<string, string> = {
  FOOD: "먹거리 축제",
  NATURE: "자연/경관",
  CULTURE: "전통/문화",
  ART: "전시/예술",
  MUSIC: "공연/음악",
  OTHER: "기타 행사",
};

const getFestivalById = cache(async (festivalId: number) => {
  return db.festival.findUnique({
    where: { id: festivalId },
    include: {
      sources: true,
      programs: true,
    },
  });
});

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const festivalId = parsePositiveIntId(id);
  if (!festivalId) {
    return { title: "축제를 찾을 수 없습니다" };
  }

  const festival = await getFestivalById(festivalId);
  if (!festival) {
    return { title: "축제를 찾을 수 없습니다" };
  }

  if (festival.status !== "VERIFIED") {
    const isAdmin = await isAdminAuthenticated();
    if (!isAdmin) {
      return { title: "축제를 찾을 수 없습니다" };
    }
    return {
      title: `[관리자 미리보기] ${festival.name} (${festival.region})`,
      robots: { index: false, follow: false },
    };
  }

  const description =
    festival.description ||
    `${festival.region}에서 열리는 ${festival.name}의 일정, 위치, 프로그램, 출처 정보를 확인하세요.`;

  return {
    title: `${festival.name} (${festival.region})`,
    description,
    openGraph: {
      title: `${festival.name} (${festival.region}) | 동네축제`,
      description,
      type: "article",
      locale: "ko_KR",
    },
  };
}

export default async function FestivalDetailPage({ params }: PageProps) {
  const resolvedParams = await params;
  const festivalId = parsePositiveIntId(resolvedParams.id);

  if (!festivalId) {
    notFound();
  }

  const festival = await getFestivalById(festivalId);

  if (!festival) {
    notFound();
  }

  if (festival.status !== "VERIFIED") {
    const isAdmin = await isAdminAuthenticated();
    if (!isAdmin) {
      notFound();
    }
  }

  const writable = isDatabaseWritable();
  const formattedCategory = CATEGORY_LABELS[festival.category] || festival.category;

  const getTrustScoreDetails = (score: number) => {
    if (score >= 80) {
      return {
        bg: "bg-emerald-500",
        text: "text-emerald-600 dark:text-emerald-400",
        label: "공식 확인",
      };
    }
    if (score >= 50) {
      return {
        bg: "bg-amber-500",
        text: "text-amber-600 dark:text-amber-400",
        label: "출처 확인",
      };
    }
    return {
      bg: "bg-primary",
      text: "text-primary",
      label: "검수 중",
    };
  };

  const scoreDetails = getTrustScoreDetails(festival.trustScore);
  const hasRealPoster = Boolean(festival.imageUrl && !isLikelyStockImage(festival.imageUrl));

  const validSources = festival.sources
    .map((src) => ({ ...src, safeUrl: normalizeUrl(src.url) }))
    .filter((src): src is typeof src & { safeUrl: string } => Boolean(src.safeUrl));

  const OFFICIAL_TYPES = new Set(["LOCAL_GOV", "VISIT_KOREA", "PUBLIC_STANDARD", "CULTURE_PORTAL"]);
  const safeOfficialUrl = normalizeUrl(festival.officialUrl);
  const specificOfficialSource = validSources.find(
    (s) => OFFICIAL_TYPES.has(s.type) && isSpecificSourceUrl(s.safeUrl),
  );
  const preferredOfficialSource = validSources.find((s) => OFFICIAL_TYPES.has(s.type));
  const targetUrl =
    specificOfficialSource?.safeUrl ||
    safeOfficialUrl ||
    preferredOfficialSource?.safeUrl ||
    validSources[0]?.safeUrl;

  const hasStoredCoords = isValidKoreaCoordinate(festival.latitude, festival.longitude);
  const resolvedCoords = hasStoredCoords
    ? { latitude: festival.latitude!, longitude: festival.longitude! }
    : resolveKoreaCoordinates(festival.region, festival.address);

  const serviceOptions = [
    { flag: festival.hasParking, icon: Car, label: "주차 가능", fallback: "주차 정보 없음" },
    { flag: festival.hasShuttle, icon: Bus, label: "셔틀 운영", fallback: "셔틀 정보 없음" },
    { flag: festival.isPetFriendly, icon: PawPrint, label: "반려동물 동반", fallback: "동반 여부 확인 필요" },
    { flag: festival.isChildFriendly, icon: Baby, label: "아이 동반 추천", fallback: "연령 안내 확인 필요" },
  ];

  const perkHighlights = parsePerkHighlights(festival.perkHighlightsJson);
  const formattedBudget = formatBudgetKorean(festival.budgetManwon);
  const compactBudgetBadge = formatBudgetCompactBadge(festival.budgetManwon);
  const hasPerkSection = Boolean(
    perkHighlights.length > 0 ||
      formattedBudget ||
      festival.sponsorInfo ||
      festival.isMajorDesignated ||
      festival.hasNationalContest ||
      festival.hasPrizeEvent,
  );

  let gradientClass = "from-secondary via-card to-background";
  switch (festival.category) {
    case "FOOD":
      gradientClass = "from-amber-500/10 via-card to-background";
      break;
    case "NATURE":
      gradientClass = "from-emerald-500/10 via-card to-background";
      break;
    case "CULTURE":
      gradientClass = "from-stone-500/10 via-card to-background";
      break;
    case "ART":
      gradientClass = "from-rose-500/10 via-card to-background";
      break;
    case "MUSIC":
      gradientClass = "from-violet-500/10 via-card to-background";
      break;
    default:
      gradientClass = "from-sky-500/10 via-card to-background";
      break;
  }

  return (
    <div className="min-h-screen bg-background pb-16">
      <FestivalViewTracker
        festivalId={festival.id}
        enabled={writable && festival.status === "VERIFIED"}
      />

      {festival.status === "NEEDS_REVIEW" && (
        <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-center text-xs font-semibold text-amber-800 dark:text-amber-300">
          관리자 미리보기 — 현재 출처 추가 검토 중인 행사이며 일반 검색 목록에는 노출되지 않습니다.
        </div>
      )}

      {festival.status === "REJECTED" && (
        <div className="border-b border-destructive/30 bg-destructive/10 px-4 py-2.5 text-center text-xs font-semibold text-destructive">
          관리자 미리보기 — 현재 숨김 처리된 행사이며 일반 방문자에게는 표시되지 않습니다.
        </div>
      )}

      <section
        className={`relative overflow-hidden border-b border-border ${
          hasRealPoster
            ? "min-h-[340px] bg-slate-900 md:min-h-[420px]"
            : `bg-gradient-to-b ${gradientClass}`
        }`}
      >
        {hasRealPoster && (
          <>
            <FestivalImage
              src={festival.imageUrl!}
              alt={festival.name}
              width={1600}
              height={700}
              sizes="100vw"
              priority
              className="absolute inset-0 h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/35 to-black/25" />
          </>
        )}

        <div
          className={`relative z-10 mx-auto flex max-w-6xl flex-col px-4 py-8 md:px-8 ${
            hasRealPoster
              ? "min-h-[340px] justify-end text-white md:min-h-[420px]"
              : "min-h-[260px] justify-end text-foreground"
          }`}
        >
          <Link
            href="/"
            className={`mb-8 inline-flex min-h-10 w-fit items-center gap-2 rounded-lg border px-3 text-sm font-medium shadow-sm transition-colors ${
              hasRealPoster
                ? "border-white/30 bg-black/25 text-white hover:bg-black/35"
                : "border-border bg-card text-foreground hover:bg-secondary/70"
            }`}
          >
            <ArrowLeft size={16} className="shrink-0" />
            <span>목록으로</span>
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="primary"
              className={hasRealPoster ? "border-white/30 bg-white/15 text-white" : ""}
            >
              {formattedCategory}
            </Badge>
            <FestivalStatusBadge startDate={festival.startDate} endDate={festival.endDate} />
            {compactBudgetBadge && (
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold ${
                  hasRealPoster
                    ? "border-sky-300/40 bg-sky-500/25 text-white"
                    : "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                }`}
              >
                <Landmark size={12} />
                <span>{compactBudgetBadge}</span>
              </span>
            )}
            {festival.hasNationalContest && (
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold ${
                  hasRealPoster
                    ? "border-violet-300/40 bg-violet-500/25 text-white"
                    : "border-violet-500/25 bg-violet-500/10 text-violet-700 dark:text-violet-300"
                }`}
              >
                <Trophy size={12} />
                <span>전국대회·경연</span>
              </span>
            )}
            {festival.hasPrizeEvent && (
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold ${
                  hasRealPoster
                    ? "border-rose-300/40 bg-rose-500/25 text-white"
                    : "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                }`}
              >
                <Gift size={12} />
                <span>경품·혜택</span>
              </span>
            )}
          </div>
          <h1 className="mt-3 max-w-4xl text-3xl font-bold leading-tight tracking-normal md:text-5xl">
            {festival.name}
          </h1>
          <p
            className={`mt-3 max-w-2xl text-sm leading-6 md:text-base ${
              hasRealPoster ? "text-white/85" : "text-muted-foreground"
            }`}
          >
            {festival.description || "축제 소개가 준비 중입니다."}
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-8 md:px-8">
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-6">
            <section className="rounded-lg border border-border bg-card p-5 shadow-sm md:p-6">
              <div className="mb-5 flex items-center gap-2 border-b border-border pb-3">
                <Info size={18} className="shrink-0 text-primary" />
                <h2 className="text-base font-semibold text-foreground">기본 정보</h2>
              </div>

              <div className="grid grid-cols-1 gap-4 text-sm md:grid-cols-2">
                <div className="flex items-start gap-3">
                  <MapPin size={18} className="mt-0.5 shrink-0 text-primary" />
                  <div>
                    <div className="font-medium text-muted-foreground">위치</div>
                    <div className="mt-1 font-semibold text-foreground">
                      {festival.address || festival.region}
                    </div>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Calendar size={18} className="mt-0.5 shrink-0 text-primary" />
                  <div>
                    <div className="font-medium text-muted-foreground">기간</div>
                    <div className="mt-1 font-semibold text-foreground">
                      {formatKoreaDateRange(festival.startDate, festival.endDate, "korean")}
                    </div>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Eye size={18} className="mt-0.5 shrink-0 text-primary" />
                  <div>
                    <div className="font-medium text-muted-foreground">조회수</div>
                    <div className="mt-1 font-semibold text-foreground">{festival.views}회</div>
                  </div>
                </div>
              </div>

              <div className="mt-6 border-t border-border pt-5">
                <h3 className="mb-3 text-sm font-semibold text-foreground">편의정보</h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {serviceOptions.map((opt) => {
                    const Icon = opt.icon;
                    return (
                      <div
                        key={opt.label}
                        className={`rounded-lg border p-3 text-sm ${
                          opt.flag
                            ? "border-primary/20 bg-primary/10 text-primary"
                            : "border-border bg-background text-muted-foreground"
                        }`}
                      >
                        <Icon size={20} className="mb-2" />
                        <div className="font-semibold">{opt.flag ? opt.label : opt.fallback}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {hasPerkSection && (
              <section className="rounded-lg border border-border bg-card p-5 shadow-sm md:p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                  <div className="flex items-center gap-2">
                    <Sparkles size={18} className="shrink-0 text-primary" />
                    <h2 className="text-base font-semibold text-foreground">
                      규모 · 후원 · 전국대회 · 경품 혜택
                    </h2>
                  </div>
                  {festival.benefitScore > 0 && (
                    <span className="rounded-md bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
                      규모·혜택 지수 {festival.benefitScore}점
                    </span>
                  )}
                </div>

                {(formattedBudget || festival.sponsorInfo) && (
                  <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {formattedBudget && (
                      <div className="rounded-lg border border-sky-500/25 bg-sky-500/10 p-3.5">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300">
                          <Landmark size={14} className="shrink-0" />
                          <span>지방재정365 공시 총사업비 ({festival.budgetYear || "최근"}년)</span>
                        </div>
                        <div className="mt-1 text-lg font-bold text-foreground">
                          {formattedBudget}
                        </div>
                      </div>
                    )}
                    {festival.sponsorInfo && (
                      <div className="rounded-lg border border-border bg-background p-3.5">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                          <Award size={14} className="shrink-0 text-primary" />
                          <span>주최 · 후원기관</span>
                        </div>
                        <div className="mt-1 text-sm font-semibold leading-5 text-foreground">
                          {festival.sponsorInfo}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {perkHighlights.length > 0 && (
                  <div className="space-y-2.5">
                    {perkHighlights.map((item, idx) => {
                      const safeLink = normalizeUrl(item.sourceUrl);
                      const iconEl =
                        item.kind === "budget" ? (
                          <Landmark size={15} className="mt-0.5 shrink-0 text-sky-600 dark:text-sky-400" />
                        ) : item.kind === "contest" ? (
                          <Trophy size={15} className="mt-0.5 shrink-0 text-violet-600 dark:text-violet-400" />
                        ) : item.kind === "prize" ? (
                          <Gift size={15} className="mt-0.5 shrink-0 text-rose-600 dark:text-rose-400" />
                        ) : (
                          <Award size={15} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        );

                      return (
                        <div
                          key={`${item.kind}-${idx}`}
                          className="flex items-start justify-between gap-3 rounded-lg border border-border bg-background p-3.5 text-sm"
                        >
                          <div className="flex min-w-0 items-start gap-2.5">
                            {iconEl}
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-foreground">{item.label}</span>
                                {item.sourceLabel && (
                                  <span className="rounded bg-secondary px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                                    {item.sourceLabel}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs leading-5 text-muted-foreground">
                                {item.detail}
                              </p>
                            </div>
                          </div>
                          {safeLink && (
                            <a
                              href={safeLink}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-xs font-semibold text-primary hover:border-primary"
                            >
                              <span>근거</span>
                              <ExternalLink size={11} />
                            </a>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            <section className="rounded-lg border border-border bg-card p-5 shadow-sm md:p-6">
              <div className="mb-5 flex items-center gap-2 border-b border-border pb-3">
                <Clock size={18} className="shrink-0 text-primary" />
                <h2 className="text-base font-semibold text-foreground">프로그램</h2>
              </div>

              {festival.programs && festival.programs.length > 0 ? (
                <>
                  <div className="hidden overflow-hidden rounded-lg border border-border md:block">
                    <table className="w-full border-collapse bg-background text-left text-sm">
                      <thead className="border-b border-border bg-secondary/60 text-muted-foreground">
                        <tr>
                          <th scope="col" className="w-[130px] px-4 py-3 font-semibold">
                            시간
                          </th>
                          <th scope="col" className="w-[220px] px-4 py-3 font-semibold">
                            프로그램
                          </th>
                          <th scope="col" className="px-4 py-3 font-semibold">
                            내용
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {festival.programs.map((prog) => (
                          <tr key={prog.id} className="transition-colors hover:bg-secondary/35">
                            <td className="px-4 py-3 font-semibold text-primary">
                              {prog.time || "상시 운영"}
                            </td>
                            <td className="px-4 py-3 font-semibold text-foreground">{prog.name}</td>
                            <td className="px-4 py-3 leading-6 text-muted-foreground">
                              {prog.content || "-"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="space-y-3 md:hidden">
                    {festival.programs.map((prog) => (
                      <div key={prog.id} className="rounded-lg border border-border bg-background p-4">
                        <span className="inline-flex rounded-md bg-primary/10 px-2 py-1 text-xs font-semibold text-primary">
                          {prog.time || "상시 운영"}
                        </span>
                        <h3 className="mt-2 text-base font-semibold text-foreground">{prog.name}</h3>
                        <p className="mt-1 text-sm leading-6 text-muted-foreground">
                          {prog.content || "-"}
                        </p>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="rounded-lg border border-dashed border-border bg-background p-6 text-center text-sm leading-6 text-muted-foreground">
                  등록된 세부 일정이 없습니다. 공식 홈페이지에서 최신 타임테이블을 확인해주세요.
                </div>
              )}
            </section>

            <FestivalMapPlaceholder
              address={festival.address || festival.region}
              festivalName={festival.name}
              latitude={resolvedCoords?.latitude ?? null}
              longitude={resolvedCoords?.longitude ?? null}
              isApproximate={!hasStoredCoords || Boolean(
                resolvedCoords &&
                  resolveKoreaCoordinates(festival.region, null)?.latitude === resolvedCoords.latitude &&
                  resolveKoreaCoordinates(festival.region, null)?.longitude === resolvedCoords.longitude,
              )}
            />
          </div>

          <aside className="space-y-4 lg:sticky lg:top-24">
            <section className="rounded-lg border border-border bg-card p-5 shadow-sm">
              <div className="mb-5 flex items-center gap-2 border-b border-border pb-3">
                <ShieldCheck size={18} className="shrink-0 text-primary" />
                <h2 className="text-base font-semibold text-foreground">출처 확인</h2>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-sm font-medium">
                  <span className="text-muted-foreground">신뢰도</span>
                  <span className={scoreDetails.text}>{festival.trustScore}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
                  <div
                    className={`h-full rounded-full ${scoreDetails.bg}`}
                    style={{ width: `${festival.trustScore}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-sm font-medium">
                  <span className="text-muted-foreground">상태</span>
                  <span className={scoreDetails.text}>{scoreDetails.label}</span>
                </div>
              </div>

              {targetUrl ? (
                <a
                  href={targetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="press-button mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold"
                >
                  <Link2 size={16} className="shrink-0" />
                  <span>공식 정보 열기</span>
                  <ExternalLink size={14} className="shrink-0" />
                </a>
              ) : (
                <div className="mt-5 flex h-11 items-center justify-center rounded-lg border border-dashed border-border bg-background text-sm font-medium text-muted-foreground">
                  공식 링크 없음
                </div>
              )}

              <div className="mt-5 space-y-3">
                <h3 className="text-sm font-semibold text-foreground">
                  참고 출처 ({validSources.length})
                </h3>
                {validSources.length > 0 ? (
                  <div className="space-y-2">
                    {validSources.map((src) => (
                      <a
                        key={src.id}
                        href={src.safeUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background px-3 py-2.5 text-sm font-medium transition-colors hover:border-primary/40 hover:text-primary"
                      >
                        <span className="min-w-0 truncate">{src.name}</span>
                        <ExternalLink size={13} className="shrink-0 text-muted-foreground" />
                      </a>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-border bg-background p-4 text-center text-sm text-muted-foreground">
                    등록된 참고 출처가 없습니다.
                  </div>
                )}
              </div>
            </section>

            <div className="rounded-lg border border-border bg-secondary/30 p-4 text-sm leading-6 text-muted-foreground">
              정보는 지자체 공지, 한국관광공사 공공데이터, 지역 소식, 사용자 제보를 함께 교차 확인해 반영합니다.
            </div>
          </aside>
        </div>
      </section>
    </div>
  );
}
