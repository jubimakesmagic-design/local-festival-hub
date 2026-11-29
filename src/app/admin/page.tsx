// src/app/admin/page.tsx
import type { Metadata } from "next";
import { Lock, ShieldAlert } from "lucide-react";
import { db, isDatabaseWritable } from "@/lib/db";
import { getAdminAuthMode, isAdminAuthenticated } from "@/lib/admin-auth";
import { getPublicApiIntegrationStatuses } from "@/lib/collectors/config";
import { AdminDashboardClient } from "./AdminDashboardClient";
import { AdminLoginForm } from "./AdminLoginForm";

export const metadata: Metadata = {
  title: "관리자",
  robots: {
    index: false,
    follow: false,
  },
};

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const authMode = getAdminAuthMode();
  const authenticated = await isAdminAuthenticated();
  const writable = isDatabaseWritable();

  if (authMode === "locked-unconfigured") {
    return (
      <div className="relative min-h-screen bg-background py-12">
        <div className="container mx-auto max-w-lg px-4">
          <div className="space-y-4 rounded-lg border border-border bg-card p-8 text-center shadow-sm">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
              <Lock size={22} />
            </div>
            <h1 className="text-xl font-bold text-foreground">
              관리자 비밀번호가 설정되지 않았습니다
            </h1>
            <p className="text-sm leading-6 text-muted-foreground">
              운영 환경(<code className="rounded bg-secondary px-1.5 py-0.5 text-xs">NODE_ENV=production</code>)에서는 보안을 위해{" "}
              <code className="rounded bg-secondary px-1.5 py-0.5 text-xs">ADMIN_PASSWORD</code> 환경변수가 설정된 경우에만 관리자 화면을 열 수 있습니다.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="relative min-h-screen bg-background py-12">
        <div className="container mx-auto px-4 md:px-6">
          <section className="mx-auto mb-8 max-w-2xl space-y-2 text-center">
            <div className="inline-flex items-center space-x-1.5 rounded-lg border border-rose-500/20 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
              <ShieldAlert size={12} className="shrink-0" />
              <span>관리자 전용</span>
            </div>
            <h1 className="text-2xl font-bold tracking-normal text-foreground md:text-3xl">
              제보 및 축제 관리
            </h1>
          </section>
          <AdminLoginForm />
        </div>
      </div>
    );
  }

  const [submissions, festivals, recentSyncRuns] = await Promise.all([
    db.userSubmission.findMany({ orderBy: { createdAt: "desc" } }),
    db.festival.findMany({
      orderBy: { name: "asc" },
      include: { sources: { select: { name: true, type: true } } },
    }),
    db.syncRun.findMany({ orderBy: { createdAt: "desc" }, take: 5 }),
  ]);
  const integrations = getPublicApiIntegrationStatuses();

  return (
    <div className="relative min-h-screen bg-background py-10">
      <div className="container relative z-10 mx-auto px-4 md:px-6">
        <section className="mx-auto mb-8 max-w-2xl space-y-3 text-center">
          <div className="inline-flex items-center space-x-1.5 rounded-lg border border-rose-500/20 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
            <ShieldAlert size={12} className="shrink-0" />
            <span>관리자</span>
          </div>
          <h1 className="text-2xl font-bold tracking-normal text-foreground md:text-3xl">
            제보 및 축제 관리
          </h1>
          <p className="mx-auto max-w-md text-sm font-medium leading-6 text-muted-foreground">
            접수된 제보를 검토하고 등록된 축제의 공개 상태와 신뢰도 점수를 관리합니다.
          </p>

          {authMode === "dev-bypass" && (
            <div className="mx-auto max-w-lg rounded-lg border border-primary/20 bg-secondary/50 p-3 text-xs font-medium leading-5 text-primary shadow-sm">
              로컬 개발 모드입니다. <code className="rounded bg-background px-1 py-0.5">.env</code>에{" "}
              <code className="rounded bg-background px-1 py-0.5">ADMIN_PASSWORD</code>를 설정하면 비밀번호 로그인 보호가 활성화됩니다.
            </div>
          )}

          {!writable && (
            <div className="mx-auto max-w-lg rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs font-medium leading-5 text-amber-700 shadow-sm dark:text-amber-300">
              현재 읽기 전용 데이터베이스 환경이므로 조회만 가능하며 승인·수집·수정 기능은 비활성화되어 있습니다.
            </div>
          )}
        </section>

        <AdminDashboardClient
          initialSubmissions={submissions}
          initialFestivals={festivals}
          initialSyncRuns={recentSyncRuns}
          integrations={integrations}
          isWritable={writable}
          authMode={authMode}
        />
      </div>
    </div>
  );
}
