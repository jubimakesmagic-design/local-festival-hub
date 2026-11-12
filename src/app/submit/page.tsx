// src/app/submit/page.tsx
import type { Metadata } from "next";
import { Compass } from "lucide-react";
import { isDatabaseWritable } from "@/lib/db";
import { SubmitFestivalForm } from "./SubmitFestivalForm";

export const metadata: Metadata = {
  title: "축제 제보하기",
  description: "목록에 없는 우리 동네 축제나 지역 문화 행사를 공식 출처와 함께 제보해주세요.",
};

export const dynamic = "force-dynamic";

export default function SubmitFestivalPage() {
  const writable = isDatabaseWritable();

  return (
    <div className="relative min-h-screen bg-background py-10">
      <div className="container relative z-10 mx-auto max-w-2xl px-4">
        <div className="mb-8 space-y-3 text-center">
          <div className="inline-flex items-center space-x-1.5 rounded-lg border border-primary/20 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary">
            <Compass size={12} className="shrink-0" />
            <span>축제 제보</span>
          </div>
          <h1 className="text-2xl font-bold tracking-normal text-foreground md:text-3xl">
            새로운 동네축제 제보하기
          </h1>
          <p className="mx-auto max-w-md text-sm font-medium leading-6 text-muted-foreground">
            목록에 없는 지역 행사나 축제가 있다면 알려주세요. 확인 가능한 출처가 있으면 더 빠르게 반영됩니다.
          </p>
        </div>

        <SubmitFestivalForm isWritable={writable} />
      </div>
    </div>
  );
}
