// src/components/layout/ThemeToggle.tsx
"use client";

import { useEffect, useState } from "react";
import { Sun, Moon } from "lucide-react";

type SchemeOverride = "light" | "dark" | null;

const STORAGE_KEY = "color-scheme";
const LEGACY_STORAGE_KEY = "theme";

function readStoredOverride(): SchemeOverride {
  try {
    const value = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    if (value === "light" || value === "dark") {
      return value;
    }
    return null;
  } catch {
    return null;
  }
}

function applyColorSchemeToDocument(override: SchemeOverride, systemDark: boolean) {
  const metaContent = override ?? "light dark";
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) {
    meta.content = metaContent;
  }
  const resolvedDark = override ? override === "dark" : systemDark;
  document.documentElement.classList.toggle("dark", resolvedDark);
}

export function ThemeToggle() {
  const [override, setOverride] = useState<SchemeOverride>(null);
  const [systemDark, setSystemDark] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const initialSystemDark = mediaQuery.matches;
    const initialOverride = readStoredOverride();

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSystemDark(initialSystemDark);
    setOverride(initialOverride);
    setMounted(true);
    applyColorSchemeToDocument(initialOverride, initialSystemDark);

    const handleMediaChange = (event: MediaQueryListEvent) => {
      // 시스템 설정 변경 시 저장된 사용자 오버라이드는 유지하고, 시스템 추적 상태일 때만 반영합니다.
      const latestOverride = readStoredOverride();
      setSystemDark(event.matches);
      applyColorSchemeToDocument(latestOverride, event.matches);
    };

    const handleStorageChange = (event: StorageEvent) => {
      if (event.key !== null && event.key !== STORAGE_KEY && event.key !== LEGACY_STORAGE_KEY) {
        return;
      }
      const nextOverride = readStoredOverride();
      setOverride(nextOverride);
      applyColorSchemeToDocument(nextOverride, mediaQuery.matches);
    };

    mediaQuery.addEventListener("change", handleMediaChange);
    window.addEventListener("storage", handleStorageChange);

    return () => {
      mediaQuery.removeEventListener("change", handleMediaChange);
      window.removeEventListener("storage", handleStorageChange);
    };
  }, []);

  const resolvedTheme: "light" | "dark" = override ?? (systemDark ? "dark" : "light");

  const toggleTheme = () => {
    const systemScheme: "light" | "dark" = systemDark ? "dark" : "light";
    const targetScheme: "light" | "dark" = resolvedTheme === "dark" ? "light" : "dark";
    const nextOverride: SchemeOverride = targetScheme === systemScheme ? null : targetScheme;

    setOverride(nextOverride);
    applyColorSchemeToDocument(nextOverride, systemDark);

    try {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
      if (nextOverride) {
        localStorage.setItem(STORAGE_KEY, nextOverride);
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // 저장소 접근이 제한된 환경에서도 현재 세션 화면 테마는 유지됩니다.
    }
  };

  if (!mounted) {
    return <div className="h-10 w-10 animate-pulse rounded-lg border border-border" aria-hidden="true" />;
  }

  const label = resolvedTheme === "light" ? "어두운 화면으로 전환" : "밝은 화면으로 전환";

  return (
    <button
      type="button"
      data-compact-control="true"
      onClick={toggleTheme}
      aria-label={label}
      aria-pressed={resolvedTheme === "dark"}
      title={label}
      className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-foreground shadow-sm transition-colors hover:bg-secondary/60"
    >
      {resolvedTheme === "light" ? (
        <Moon size={18} className="shrink-0 text-muted-foreground" aria-hidden="true" />
      ) : (
        <Sun size={18} className="shrink-0 text-accent" aria-hidden="true" />
      )}
    </button>
  );
}
