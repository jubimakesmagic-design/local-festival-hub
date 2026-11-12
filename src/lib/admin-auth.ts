import crypto from "crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE_NAME = "lfh_admin_session";
const SESSION_PAYLOAD = "local-festival-hub:admin:v1";

export type AdminAuthMode = "password" | "dev-bypass" | "locked-unconfigured";

export function getConfiguredAdminPassword(): string | null {
  const raw = process.env.ADMIN_PASSWORD?.trim();
  if (!raw || raw === "your_admin_password_here") {
    return null;
  }
  return raw;
}

export function getAdminAuthMode(): AdminAuthMode {
  const password = getConfiguredAdminPassword();
  if (password) {
    return "password";
  }

  if (process.env.NODE_ENV === "production") {
    return "locked-unconfigured";
  }

  return "dev-bypass";
}

function createSessionToken(secret: string): string {
  return crypto.createHmac("sha256", secret).update(SESSION_PAYLOAD).digest("hex");
}

function safeEqualStrings(left: string, right: string): boolean {
  const leftBuf = Buffer.from(left, "utf8");
  const rightBuf = Buffer.from(right, "utf8");
  if (leftBuf.length !== rightBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(leftBuf, rightBuf);
}

export function verifyAdminPassword(inputPassword: string): boolean {
  const configured = getConfiguredAdminPassword();
  if (!configured || !inputPassword) return false;
  return safeEqualStrings(inputPassword, configured);
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const mode = getAdminAuthMode();
  if (mode === "dev-bypass") return true;
  if (mode === "locked-unconfigured") return false;

  const password = getConfiguredAdminPassword();
  if (!password) return false;

  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  if (!token) return false;

  const expected = createSessionToken(password);
  return safeEqualStrings(token, expected);
}

export async function assertAdminAuthorized(): Promise<{ ok: true } | { ok: false; error: string }> {
  const mode = getAdminAuthMode();
  if (mode === "locked-unconfigured") {
    return {
      ok: false,
      error: "운영 환경에서는 ADMIN_PASSWORD 환경변수가 설정되어야 관리자 기능을 사용할 수 있습니다.",
    };
  }

  const authed = await isAdminAuthenticated();
  if (!authed) {
    return {
      ok: false,
      error: "관리자 인증이 만료되었거나 권한이 없습니다. 다시 로그인해주세요.",
    };
  }

  return { ok: true };
}

export async function setAdminSessionCookie(): Promise<boolean> {
  const password = getConfiguredAdminPassword();
  if (!password) return false;

  const token = createSessionToken(password);
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12, // 12시간 유지
  });
  return true;
}

export async function clearAdminSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(ADMIN_COOKIE_NAME);
}

export function verifyCronAuthorization(authHeader: string | null): boolean {
  const secret =
    process.env.CRON_SECRET?.trim() || getConfiguredAdminPassword() || "";

  if (!secret || secret === "your_cron_secret_here") {
    return process.env.NODE_ENV !== "production";
  }

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return false;
  }

  const provided = authHeader.slice("Bearer ".length).trim();
  if (!provided) return false;

  return safeEqualStrings(provided, secret);
}
