import { PrismaClient } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import fs from "fs";
import path from "path";

const globalForPrisma = global as unknown as { prisma?: PrismaClient };

function resolveDatabaseUrl(rawUrl = process.env.DATABASE_URL) {
  const defaultDbPath = path.join(process.cwd(), "prisma", "dev.db");
  const fallback = `file:${defaultDbPath}`;
  const url = rawUrl?.trim().replace(/^["']|["']$/g, "");

  if (!url) return fallback;
  if (!url.startsWith("file:")) return url;

  const filePath = url.slice("file:".length);
  if (!filePath) return fallback;
  if (path.isAbsolute(filePath)) return url;

  if (
    filePath === "./prisma/dev.db" ||
    filePath === "prisma/dev.db" ||
    filePath === "./dev.db" ||
    filePath === "dev.db"
  ) {
    return fallback;
  }

  return `file:${path.resolve(/*turbopackIgnore: true*/ process.cwd(), filePath)}`;
}

export const databaseUrl = resolveDatabaseUrl();

/**
 * 현재 데이터베이스가 쓰기 가능한 환경인지 확인합니다.
 * Vercel 등 서버리스 읽기 전용 파일시스템에서는 SQLite 파일/디렉터리 쓰기가 차단되므로 false를 반환합니다.
 */
export function isDatabaseWritable(): boolean {
  if (!databaseUrl.startsWith("file:")) {
    return true;
  }

  const sqliteFilePath = databaseUrl.slice("file:".length);
  if (!sqliteFilePath || sqliteFilePath === ":memory:") {
    return true;
  }

  try {
    const dirPath = path.dirname(sqliteFilePath);
    fs.accessSync(dirPath, fs.constants.W_OK);

    if (fs.existsSync(sqliteFilePath)) {
      fs.accessSync(sqliteFilePath, fs.constants.W_OK);
    }

    return true;
  } catch {
    return false;
  }
}

function createPrismaClient() {
  const writable = isDatabaseWritable();
  const adapter = new PrismaBetterSqlite3({
    url: databaseUrl,
    ...(databaseUrl.startsWith("file:") && !writable ? { readonly: true } : {}),
  });

  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
}

const prisma = (() => {
  if (process.env.NODE_ENV === "production") {
    return createPrismaClient();
  }

  globalForPrisma.prisma ??= createPrismaClient();
  return globalForPrisma.prisma;
})();

export const db = prisma;
