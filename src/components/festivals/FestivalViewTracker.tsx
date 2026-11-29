"use client";

import { useEffect } from "react";

export function FestivalViewTracker({
  festivalId,
  enabled,
}: {
  festivalId: number;
  enabled: boolean;
}) {
  useEffect(() => {
    if (!enabled) return;

    const storageKey = `lfh_viewed_festival_${festivalId}`;
    try {
      if (sessionStorage.getItem(storageKey)) {
        return;
      }
      sessionStorage.setItem(storageKey, "1");
    } catch {
      // sessionStorage가 차단된 환경에서도 조회 요청은 1회 시도
    }

    fetch(`/api/festivals/${festivalId}/view`, {
      method: "POST",
      keepalive: true,
    }).catch(() => {
      // 조회수 기록 실패는 사용자 경험을 방해하지 않도록 무시
    });
  }, [festivalId, enabled]);

  return null;
}
