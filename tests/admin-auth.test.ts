import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  checkAdminLoginRateLimit,
  clearAdminLoginFailures,
  createSessionToken,
  getConfiguredCronSecret,
  recordAdminLoginFailure,
  verifyCronAuthorization,
  verifySessionToken,
} from "../src/lib/admin-auth";

const originalEnv = {
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
  CRON_SECRET: process.env.CRON_SECRET,
  NODE_ENV: process.env.NODE_ENV,
};

afterEach(() => {
  if (originalEnv.ADMIN_PASSWORD === undefined) delete process.env.ADMIN_PASSWORD;
  else process.env.ADMIN_PASSWORD = originalEnv.ADMIN_PASSWORD;

  if (originalEnv.CRON_SECRET === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = originalEnv.CRON_SECRET;

  (process.env as Record<string, string | undefined>).NODE_ENV = originalEnv.NODE_ENV;
});

describe("admin-auth session tokens", () => {
  it("verifies valid signed token before expiry and rejects expired/tampered tokens", () => {
    const secret = "super-secret-password";
    const issuedAt = Date.UTC(2026, 10, 29, 0, 0, 0);
    const token = createSessionToken(secret, issuedAt);

    assert.equal(verifySessionToken(token, secret, issuedAt + 60_000), true);
    assert.equal(verifySessionToken(token, "wrong-secret", issuedAt + 60_000), false);
    assert.equal(verifySessionToken(`${token}0`, secret, issuedAt + 60_000), false);
    assert.equal(verifySessionToken("invalid-format", secret, issuedAt + 60_000), false);

    // 12시간 + 1초 경과 후 만료 확인
    const afterExpiry = issuedAt + (60 * 60 * 12 + 1) * 1000;
    assert.equal(verifySessionToken(token, secret, afterExpiry), false);
  });
});

describe("admin-auth CRON_SECRET fallback", () => {
  it("treats placeholder CRON_SECRET as unconfigured and falls back to ADMIN_PASSWORD", () => {
    process.env.CRON_SECRET = "your_cron_secret_here";
    process.env.ADMIN_PASSWORD = "RealAdminPassword123!";
    (process.env as Record<string, string>).NODE_ENV = "production";

    assert.equal(getConfiguredCronSecret(), null);
    assert.equal(verifyCronAuthorization("Bearer RealAdminPassword123!"), true);
    assert.equal(verifyCronAuthorization("Bearer your_cron_secret_here"), false);
    assert.equal(verifyCronAuthorization(null), false);

    // 개발 모드에서도 ADMIN_PASSWORD가 설정되어 있으면 무인증 통과하지 않아야 함
    (process.env as Record<string, string>).NODE_ENV = "development";
    assert.equal(verifyCronAuthorization(null), false);
    assert.equal(verifyCronAuthorization("Bearer RealAdminPassword123!"), true);
  });

  it("prefers real CRON_SECRET over ADMIN_PASSWORD", () => {
    process.env.CRON_SECRET = "RealCronSecret999!";
    process.env.ADMIN_PASSWORD = "RealAdminPassword123!";
    (process.env as Record<string, string>).NODE_ENV = "production";

    assert.equal(verifyCronAuthorization("Bearer RealCronSecret999!"), true);
    assert.equal(verifyCronAuthorization("Bearer RealAdminPassword123!"), false);
  });
});

describe("admin-auth login rate limiting", () => {
  it("locks out after 5 consecutive failures and resets after clear or window expiry", () => {
    const key = `test-client-${Date.now()}`;
    const baseTime = Date.UTC(2026, 10, 29, 3, 0, 0);

    for (let i = 0; i < 4; i++) {
      recordAdminLoginFailure(key, baseTime + i * 1000);
      assert.equal(checkAdminLoginRateLimit(key, baseTime + i * 1000).allowed, true);
    }

    recordAdminLoginFailure(key, baseTime + 5000);
    const blocked = checkAdminLoginRateLimit(key, baseTime + 6000);
    assert.equal(blocked.allowed, false);

    // 15분 윈도우 만료 후 해제
    assert.equal(checkAdminLoginRateLimit(key, baseTime + 16 * 60 * 1000).allowed, true);

    recordAdminLoginFailure(key, baseTime + 17 * 60 * 1000);
    clearAdminLoginFailures(key);
    assert.equal(checkAdminLoginRateLimit(key, baseTime + 17 * 60 * 1000).allowed, true);
  });
});
