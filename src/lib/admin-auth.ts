import crypto from "crypto";
import { cookies, headers } from "next/headers";

export const ADMIN_COOKIE_NAME = "lfh_admin_session";
const SESSION_PAYLOAD = "local-festival-hub:admin:v1";
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12시간

const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15분
const LOGIN_MAX_ATTEMPTS = 5;
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

export type AdminAuthMode = "password" | "dev-bypass" | "locked-unconfigured";

export function getConfiguredAdminPassword(): string | null {
  const raw = process.env.ADMIN_PASSWORD?.trim();
  if (!raw || raw === "your_admin_password_here") {
    return null;
  }
  return raw;
}

export function getConfiguredCronSecret(): string | null {
  const raw = process.env.CRON_SECRET?.trim();
  if (!raw || raw === "your_cron_secret_here") {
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

function signSessionExpiry(secret: string, expSeconds: number): string {
  return crypto
    .createHmac("sha256", secret)
    .update(`${SESSION_PAYLOAD}:${expSeconds}`)
    .digest("hex");
}

export function createSessionToken(secret: string, nowMs = Date.now()): string {
  const expSeconds = Math.floor(nowMs / 1000) + SESSION_TTL_SECONDS;
  const sig = signSessionExpiry(secret, expSeconds);
  return `${expSeconds}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined | null,
  secret: string,
  nowMs = Date.now(),
): boolean {
  if (!token) return false;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0 || dotIdx === token.length - 1) return false;

  const expPart = token.slice(0, dotIdx);
  const sigPart = token.slice(dotIdx + 1);
  if (!/^\d+$/.test(expPart)) return false;

  const expSeconds = Number(expPart);
  if (!Number.isSafeInteger(expSeconds) || expSeconds * 1000 <= nowMs) {
    return false;
  }

  const expectedSig = signSessionExpiry(secret, expSeconds);
  return safeEqualStrings(sigPart, expectedSig);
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

function pruneExpiredLoginAttempts(nowMs: number) {
  if (loginAttempts.size <= 100) return;
  for (const [key, entry] of loginAttempts.entries()) {
    if (entry.resetAt <= nowMs) {
      loginAttempts.delete(key);
    }
  }
}

export function checkAdminLoginRateLimit(
  clientKey: string,
  nowMs = Date.now(),
): { allowed: true } | { allowed: false; retryAfterSec: number } {
  const entry = loginAttempts.get(clientKey);
  if (!entry || entry.resetAt <= nowMs) {
    if (entry) loginAttempts.delete(clientKey);
    return { allowed: true };
  }

  if (entry.count >= LOGIN_MAX_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - nowMs) / 1000)),
    };
  }

  return { allowed: true };
}

export function recordAdminLoginFailure(clientKey: string, nowMs = Date.now()): void {
  pruneExpiredLoginAttempts(nowMs);
  const entry = loginAttempts.get(clientKey);
  if (!entry || entry.resetAt <= nowMs) {
    loginAttempts.set(clientKey, { count: 1, resetAt: nowMs + LOGIN_WINDOW_MS });
    return;
  }
  entry.count += 1;
}

export function clearAdminLoginFailures(clientKey: string): void {
  loginAttempts.delete(clientKey);
}

export async function getAdminClientKey(): Promise<string> {
  try {
    const headerStore = await headers();
    const forwarded = headerStore.get("x-forwarded-for")?.split(",")[0]?.trim();
    const realIp = headerStore.get("x-real-ip")?.trim();
    return forwarded || realIp || "local";
  } catch {
    return "local";
  }
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const mode = getAdminAuthMode();
  if (mode === "dev-bypass") return true;
  if (mode === "locked-unconfigured") return false;

  const password = getConfiguredAdminPassword();
  if (!password) return false;

  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  return verifySessionToken(token, password);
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
    maxAge: SESSION_TTL_SECONDS,
  });
  return true;
}

export async function clearAdminSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(ADMIN_COOKIE_NAME);
}

export function verifyCronAuthorization(authHeader: string | null): boolean {
  const secret = getConfiguredCronSecret() || getConfiguredAdminPassword();

  if (!secret) {
    return process.env.NODE_ENV !== "production";
  }

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return false;
  }

  const provided = authHeader.slice("Bearer ".length).trim();
  if (!provided) return false;

  return safeEqualStrings(provided, secret);
}
