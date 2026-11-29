import { Loader2 } from "lucide-react";

export default function Loading() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center bg-background px-4 py-16">
      <div className="flex flex-col items-center gap-3 text-center">
        <Loader2 size={28} className="animate-spin text-primary" aria-hidden="true" />
        <p className="text-sm font-medium text-muted-foreground">화면을 불러오는 중입니다...</p>
      </div>
    </div>
  );
}
