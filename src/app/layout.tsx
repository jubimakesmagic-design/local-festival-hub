import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { isDatabaseWritable } from "@/lib/db";
import { getKoreaYearMonthDay } from "@/lib/dates";

function getSiteUrl(): URL {
  const configured =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined) ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined) ||
    "http://localhost:3000";

  try {
    return new URL(configured);
  } catch {
    return new URL("http://localhost:3000");
  }
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export const metadata: Metadata = {
  metadataBase: getSiteUrl(),
  title: {
    default: "동네축제 | 구석구석 우리 동네 축제 통합 검색",
    template: "%s | 동네축제",
  },
  description:
    "대한민국 구석구석 매력적인 축제, 지역 문화 행사, 먹거리 장터를 공식 출처 기반으로 한눈에 찾아보고 직접 제보하는 로컬 축제 허브입니다.",
  openGraph: {
    title: "동네축제 | 구석구석 우리 동네 축제 통합 검색",
    description:
      "대한민국 17개 시도 지역 축제, 동네 장터, 계절 문화 행사를 공식 출처 기반으로 한눈에 찾아보세요.",
    type: "website",
    locale: "ko_KR",
    siteName: "동네축제",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const canSubmit = isDatabaseWritable();
  const { year } = getKoreaYearMonthDay();

  return (
    <html
      lang="ko"
      className="h-full antialiased"
      suppressHydrationWarning
    >
      <head>
        <meta name="color-scheme" content="light dark" />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                var saved = localStorage.getItem('color-scheme') || localStorage.getItem('theme');
                var scheme = saved === 'dark' || saved === 'light' ? saved : 'light dark';
                var meta = document.querySelector('meta[name="color-scheme"]');
                if (meta) meta.setAttribute('content', scheme);
                var isDark = scheme === 'dark' || (scheme === 'light dark' && window.matchMedia('(prefers-color-scheme: dark)').matches);
                document.documentElement.classList.toggle('dark', isDark);
              } catch (_) {}
            `,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col font-sans bg-background text-foreground">
        <SiteHeader canSubmit={canSubmit} />
        <main className="flex-1 relative">
          {children}
        </main>
        <footer className="border-t border-border/50 bg-background py-8 text-center text-sm text-muted-foreground">
          <div className="container mx-auto flex flex-col items-center justify-between gap-3 px-4 sm:flex-row md:px-6">
            <div className="space-y-0.5 text-center sm:text-left">
              <p className="font-semibold text-foreground">&copy; {year} 동네축제</p>
              <p className="text-xs">공식 출처 기반으로 우리 동네 축제를 한눈에 찾아보세요</p>
            </div>
            <div className="flex items-center gap-4 text-xs font-medium">
              <Link href="/" className="inline-flex min-h-9 items-center hover:text-foreground">
                축제 둘러보기
              </Link>
              {canSubmit && (
                <Link href="/submit" className="inline-flex min-h-9 items-center hover:text-foreground">
                  축제 제보하기
                </Link>
              )}
              <Link href="/admin" className="inline-flex min-h-9 items-center text-muted-foreground/80 hover:text-foreground">
                관리자
              </Link>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
