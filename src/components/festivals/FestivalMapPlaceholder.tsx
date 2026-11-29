// src/components/festivals/FestivalMapPlaceholder.tsx
"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, ExternalLink, Info, MapPin, Navigation } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { isValidKoreaCoordinate } from "@/lib/korea-coords";

export interface FestivalMapPlaceholderProps {
  address: string;
  festivalName: string;
  latitude?: number | null;
  longitude?: number | null;
  isApproximate?: boolean;
}

export function FestivalMapPlaceholder({
  address,
  festivalName,
  latitude,
  longitude,
  isApproximate = false,
}: FestivalMapPlaceholderProps) {
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">("idle");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const kakaoMapSearchUrl = `https://map.kakao.com/?q=${encodeURIComponent(address)}`;
  const naverMapSearchUrl = `https://map.naver.com/v5/search/${encodeURIComponent(address)}`;

  const hasCoords = isValidKoreaCoordinate(latitude, longitude);
  const osmEmbedUrl = hasCoords
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${(longitude! - 0.025).toFixed(5)}%2C${(latitude! - 0.015).toFixed(5)}%2C${(longitude! + 0.025).toFixed(5)}%2C${(latitude! + 0.015).toFixed(5)}&layer=mapnik&marker=${latitude!.toFixed(5)}%2C${longitude!.toFixed(5)}`
    : null;

  const scheduleReset = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => setCopyStatus("idle"), 2500);
  };

  const handleCopyAddress = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopyStatus("copied");
      scheduleReset();
    } catch {
      setCopyStatus("error");
      scheduleReset();
    }
  };

  return (
    <Card className="overflow-hidden border-border bg-card">
      <div className="grid gap-4 p-5 md:grid-cols-[1fr_auto] md:items-center md:p-6">
        <div className="flex gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <MapPin size={22} />
          </div>
          <div>
            <h2 className="text-base font-semibold text-foreground">{festivalName} 위치 및 길찾기</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">{address}</p>
            {copyStatus === "error" && (
              <p role="alert" className="mt-1 text-xs font-medium text-destructive">
                클립보드 권한이 제한되어 복사하지 못했습니다. 위 주소를 직접 선택해 복사해 주세요.
              </p>
            )}
          </div>
        </div>

        <div className="flex w-full flex-wrap gap-2 md:w-auto">
          <button
            type="button"
            onClick={handleCopyAddress}
            className="flex h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-semibold text-foreground transition-colors hover:border-primary hover:text-primary md:flex-initial"
          >
            {copyStatus === "copied" ? (
              <Check size={15} className="text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Copy size={15} />
            )}
            <span>{copyStatus === "copied" ? "주소 복사됨" : "주소 복사"}</span>
          </button>
          <a
            href={kakaoMapSearchUrl}
            target="_blank"
            rel="noreferrer"
            className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-semibold text-foreground transition-colors hover:border-primary hover:text-primary md:flex-initial"
          >
            <Navigation size={15} />
            <span>카카오맵</span>
            <ExternalLink size={13} />
          </a>
          <a
            href={naverMapSearchUrl}
            target="_blank"
            rel="noreferrer"
            className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-semibold text-foreground transition-colors hover:border-primary hover:text-primary md:flex-initial"
          >
            <Navigation size={15} />
            <span>네이버 지도</span>
            <ExternalLink size={13} />
          </a>
        </div>
      </div>

      {osmEmbedUrl && (
        <div className="border-t border-border bg-muted/40">
          <iframe
            title={`${festivalName} 주변 지도`}
            src={osmEmbedUrl}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            className="h-64 w-full border-0 md:h-72"
          />
          {isApproximate && (
            <div className="flex items-center gap-2 border-t border-border bg-secondary/40 px-4 py-2.5 text-xs text-muted-foreground">
              <Info size={14} className="shrink-0 text-primary" />
              <span>
                지도 핀은 시·군·구 중심 기준 대략적 위치입니다. 정확한 행사장 위치는 카카오맵·네이버 지도 길찾기를 이용해 주세요.
              </span>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
