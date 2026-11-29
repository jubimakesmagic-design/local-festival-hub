"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Lock, LogIn } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { loginAdminAction } from "./actions";

export function AdminLoginForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    if (!password.trim()) {
      setErrorMsg("관리자 비밀번호를 입력해주세요.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await loginAdminAction(password);
      if (res.success) {
        setPassword("");
        router.refresh();
      } else {
        setErrorMsg(res.error || "로그인에 실패했습니다.");
      }
    } catch {
      setErrorMsg("서버와 통신하는 중 오류가 발생했습니다.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md rounded-lg border border-border bg-card p-6 shadow-sm md:p-8">
      <div className="mb-6 flex items-center gap-3 border-b border-border pb-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Lock size={18} />
        </div>
        <div>
          <h2 className="text-base font-bold text-foreground">관리자 인증</h2>
          <p className="text-xs text-muted-foreground">
            설정된 관리자 비밀번호를 입력하면 대시보드가 열립니다.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="admin-password"
            className="block text-sm font-semibold text-foreground"
          >
            관리자 비밀번호
          </label>
          <div className="relative">
            <Input
              id="admin-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="비밀번호 입력"
              className="pr-12"
              required
            />
            <button
              type="button"
              data-compact-control="true"
              aria-pressed={showPassword}
              aria-label={showPassword ? "비밀번호 숨기기" : "비밀번호 표시"}
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute inset-y-1 right-1 flex w-10 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/25 bg-destructive/10 p-3 text-sm font-medium text-destructive"
          >
            {errorMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitting}
          className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/92 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <LogIn size={16} className="shrink-0" />
          <span>{isSubmitting ? "확인 중..." : "관리자 로그인"}</span>
        </button>
      </form>
    </div>
  );
}
