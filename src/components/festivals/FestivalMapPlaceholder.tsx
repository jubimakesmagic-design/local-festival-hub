// src/components/festivals/FestivalMapPlaceholder.tsx
"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, MapPin, Navigation } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { isValidKoreaCoordinate } from "@/lib/korea-coords";

export interface FestivalMapPlaceholderProps {
  address: string;
  festivalName: string;
  latitude?: number | null;
  longitude?: number | null;
}

export function FestivalMapPlaceholder({
  address,
  festivalName,
  latitude,
  longitude,
}: FestivalMapPlaceholderProps) {
  const [copied, setCopied] = useState(false);

  const kakaoMapSearchUrl = `https://map.kakao.com/?q=${encodeURIComponent(address)}`;
  const naverMapSearchUrl = `https://map.naver.com/v5/search/${encodeURIComponent(address)}`;

  const hasCoords = isValidKoreaCoordinate(latitude, longitude);
  const osmEmbedUrl = hasCoords
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${(longitude! - 0.025).toFixed(5)}%2C${(latitude! - 0.015).toFixed(5)}%2C${(longitude! + 0.025).toFixed(5)}%2C${(latitude! + 0.015).toFixed(5)}&layer=mapnik&marker=${latitude!.toFixed(5)}%2C${longitude!.toFixed(5)}`
    : null;

  const handleCopyAddress = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // 클립보드 권한이 막힌 환경에서는 조용히 무시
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
          </div>
        </div>

        <div className="flex w-full flex-wrap gap-2 md:w-auto">
          <button
            type="button"
            onClick={handleCopyAddress}
            className="flex h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-semibold text-foreground transition-colors hover:border-primary hover:text-primary md:flex-initial"
          >
            {copied ? <Check size={15} className="text-emerald-600" /> : <Copy size={15} />}
            <span>{copied ? "주소 복사됨" : "주소 복사"}</span>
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
        </div>
      )}
    </Card>
  );
}
