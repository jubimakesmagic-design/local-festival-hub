import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { parsePositiveIntId } from "@/lib/collectors/quality";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const festivalMatch = pathname.match(/^\/festivals\/([^/]+)$/);
  if (festivalMatch) {
    let rawId = festivalMatch[1];
    try {
      rawId = decodeURIComponent(rawId);
    } catch {
      rawId = "";
    }
    if (!parsePositiveIntId(rawId)) {
      const notFoundResponse = NextResponse.rewrite(
        new URL("/not-found", request.url),
        { status: 404 },
      );
      notFoundResponse.headers.set("X-Content-Type-Options", "nosniff");
      notFoundResponse.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
      notFoundResponse.headers.set("X-Frame-Options", "SAMEORIGIN");
      return notFoundResponse;
    }
  }

  const response = NextResponse.next();

  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("X-Frame-Options", "SAMEORIGIN");

  if (pathname.startsWith("/admin") || pathname.startsWith("/api/")) {
    response.headers.set("Cache-Control", "no-store, max-age=0");
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
