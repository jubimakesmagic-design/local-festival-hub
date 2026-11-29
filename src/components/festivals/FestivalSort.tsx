// src/components/festivals/FestivalSort.tsx
"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Select } from "@/components/ui/Select";
import { isValidKoreaCoordinate } from "@/lib/korea-coords";

export function FestivalSort() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const rawLat = searchParams.get("lat");
  const rawLng = searchParams.get("lng");
  const hasLocation =
    rawLat !== null &&
    rawLng !== null &&
    isValidKoreaCoordinate(Number(rawLat), Number(rawLng));

  const requestedSort = searchParams.get("sort") || (hasLocation ? "distance" : "trust");
  const currentSort = requestedSort === "distance" && !hasLocation ? "trust" : requestedSort;

  const handleSortChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("sort", e.target.value);
    router.push(`/?${params.toString()}`);
  };

  return (
    <div className="w-full space-y-1.5">
      <label
        htmlFor="festival-sort"
        className="block text-sm font-semibold text-foreground lg:sr-only"
      >
        정렬 기준
      </label>
      <Select
        id="festival-sort"
        name="sort"
        value={currentSort}
        onChange={handleSortChange}
        className="h-12 rounded-lg border-border bg-background py-3 text-base font-medium shadow-sm"
      >
        {hasLocation && <option value="distance">내 주변 가까운 순</option>}
        <option value="trust">신뢰도 높은 순</option>
        <option value="benefit">규모·대회·경품순</option>
        <option value="budget">공시 예산 큰 순</option>
        <option value="date">축제 시작일순</option>
        <option value="newest">최근 등록순</option>
        <option value="views">조회 인기순</option>
      </Select>
    </div>
  );
}
