// src/components/festivals/FestivalSearch.tsx
"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarRange, LocateFixed, Search, X } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { isValidKoreaCoordinate } from "@/lib/korea-coords";

export function FestivalSearch() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const q = searchParams.get("q") || "";
  const currentStart = searchParams.get("start") || "";
  const currentEnd = searchParams.get("end") || "";
  const rawLat = searchParams.get("lat");
  const rawLng = searchParams.get("lng");
  const hasUserLocation =
    rawLat !== null &&
    rawLng !== null &&
    isValidKoreaCoordinate(Number(rawLat), Number(rawLng));

  const [value, setValue] = useState(q);
  const [prevQ, setPrevQ] = useState(q);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState("");

  if (q !== prevQ) {
    setValue(q);
    setPrevQ(q);
  }

  const pushParams = (params: URLSearchParams) => {
    const qs = params.toString();
    router.push(qs ? `/?${qs}` : "/");
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams(searchParams.toString());

    if (value.trim()) {
      params.set("q", value.trim());
    } else {
      params.delete("q");
    }

    pushParams(params);
  };

  const handleClearKeyword = () => {
    setValue("");
    const params = new URLSearchParams(searchParams.toString());
    params.delete("q");
    pushParams(params);
  };

  const updateDateRange = (key: "start" | "end", nextValue: string) => {
    const params = new URLSearchParams(searchParams.toString());

    if (nextValue) {
      params.set(key, nextValue);
      if (!searchParams.has("progress")) {
        params.delete("progress");
      }
    } else {
      params.delete(key);
    }

    pushParams(params);
  };

  const clearDateRange = () => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("start");
    params.delete("end");
    pushParams(params);
  };

  const handleToggleNearby = () => {
    setGeoError("");

    if (hasUserLocation) {
      const params = new URLSearchParams(searchParams.toString());
      params.delete("lat");
      params.delete("lng");
      if (params.get("sort") === "distance") {
        params.delete("sort");
      }
      pushParams(params);
      return;
    }

    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGeoError("이 브라우저에서는 현재 위치 기능을 지원하지 않습니다.");
      return;
    }

    setGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGeoLoading(false);
        const { latitude, longitude } = position.coords;

        if (!isValidKoreaCoordinate(latitude, longitude)) {
          setGeoError("현재 위치가 대한민국 범위 밖이어서 지역 필터를 이용해주세요.");
          return;
        }

        const params = new URLSearchParams(searchParams.toString());
        params.set("lat", latitude.toFixed(4));
        params.set("lng", longitude.toFixed(4));
        params.set("sort", "distance");
        pushParams(params);
      },
      (err) => {
        setGeoLoading(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGeoError("브라우저의 위치 권한을 허용하면 가까운 동네축제를 순서대로 볼 수 있습니다.");
        } else {
          setGeoError("현재 위치를 확인하지 못했습니다. 잠시 후 다시 시도해주세요.");
        }
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300_000 },
    );
  };

  return (
    <search aria-label="축제 기간·지역·주변 검색" className="space-y-3">
      <div className="grid w-full gap-4 xl:grid-cols-[minmax(320px,0.95fr)_minmax(360px,1fr)] xl:items-end">
        <div className="space-y-2">
          <div className="flex min-h-8 items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <CalendarRange size={18} className="shrink-0 text-primary" />
              <span>방문 기간</span>
            </div>
            {(currentStart || currentEnd) && (
              <button
                type="button"
                onClick={clearDateRange}
                className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                <X size={14} />
                기간 지우기
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="filter-start-date"
                className="block text-xs font-medium text-muted-foreground"
              >
                시작일
              </label>
              <input
                id="filter-start-date"
                name="start"
                type="date"
                value={currentStart}
                onChange={(e) => updateDateRange("start", e.target.value)}
                className="h-12 w-full rounded-lg border border-border bg-background px-3 text-base font-medium text-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="filter-end-date"
                className="block text-xs font-medium text-muted-foreground"
              >
                종료일
              </label>
              <input
                id="filter-end-date"
                name="end"
                type="date"
                min={currentStart || undefined}
                value={currentEnd}
                onChange={(e) => updateDateRange("end", e.target.value)}
                className="h-12 w-full rounded-lg border border-border bg-background px-3 text-base font-medium text-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
              />
            </div>
          </div>
        </div>

        <form action="/" method="GET" onSubmit={handleSearchSubmit} className="space-y-2">
          <div className="flex min-h-8 items-center justify-between gap-2">
            <label className="block text-sm font-semibold text-foreground" htmlFor="festival-keyword">
              축제명·지역·프로그램 검색
            </label>
            <button
              type="button"
              disabled={geoLoading}
              aria-pressed={hasUserLocation}
              onClick={handleToggleNearby}
              className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold transition-colors disabled:opacity-60 ${
                hasUserLocation
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-primary/30 bg-primary/10 text-primary hover:bg-primary/15"
              }`}
            >
              <LocateFixed size={14} className={geoLoading ? "animate-pulse" : ""} />
              <span>
                {geoLoading
                  ? "위치 확인 중..."
                  : hasUserLocation
                    ? "내 주변 정렬 해제"
                    : "내 주변 찾기"}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
            <div className="relative">
              <Input
                id="festival-keyword"
                name="q"
                type="search"
                enterKeyHint="search"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="예: 대전 빵축제, 강릉, 불꽃놀이"
                className="!h-12 !rounded-lg border-border bg-background pl-11 pr-10 !text-base !font-medium"
              />
              <div className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-muted-foreground">
                <Search size={19} />
              </div>
              {value && (
                <button
                  type="button"
                  data-compact-control="true"
                  onClick={handleClearKeyword}
                  aria-label="검색어 지우기"
                  className="absolute inset-y-1 right-1 flex w-9 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                >
                  <X size={16} />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="inline-flex h-12 cursor-pointer items-center justify-center rounded-lg bg-primary px-5 text-base font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/92"
            >
              검색
            </button>
          </div>
        </form>
      </div>

      {geoError && (
        <p role="alert" className="text-xs font-medium text-destructive">
          {geoError}
        </p>
      )}
    </search>
  );
}
