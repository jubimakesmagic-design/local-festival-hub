import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { isDatabaseWritable } from "@/lib/db";
import { getKoreaYearMonthDay } from "@/lib/dates";

export const metadata: Metadata = {
  title: {
    default: "동네축제 | 구석구석 우리 동네 축제 통합 검색",
    template: "%s | 동네축제",
  },
  description:
    "대한민국 구석구석 매력적인 축제, 지역 문화 행사, 먹거리 장터를 공식 출처 기반으로 한눈에 찾아보고 직접 제보하는 로컬 축제 허브입니다.",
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
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=5" />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                if (localStorage.theme === 'dark' || (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
                  document.documentElement.classList.add('dark');
                } else {
                  document.documentElement.classList.remove('dark');
                }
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
