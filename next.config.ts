import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Vercel 서버리스 함수 번들에 SQLite 읽기 전용 스냅샷(prisma/dev.db)이 누락되지 않도록 명시합니다.
  outputFileTracingIncludes: {
    "/*": ["./prisma/dev.db"],
  },
};

export default nextConfig;
