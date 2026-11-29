-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Festival" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "region" TEXT NOT NULL,
    "address" TEXT,
    "latitude" REAL,
    "longitude" REAL,
    "startDate" DATETIME NOT NULL,
    "endDate" DATETIME NOT NULL,
    "category" TEXT NOT NULL,
    "officialUrl" TEXT,
    "imageUrl" TEXT,
    "hasParking" BOOLEAN NOT NULL DEFAULT false,
    "hasShuttle" BOOLEAN NOT NULL DEFAULT false,
    "isPetFriendly" BOOLEAN NOT NULL DEFAULT false,
    "isChildFriendly" BOOLEAN NOT NULL DEFAULT false,
    "congestionStatus" TEXT NOT NULL DEFAULT 'NORMAL',
    "budgetManwon" INTEGER,
    "budgetYear" INTEGER,
    "sponsorInfo" TEXT,
    "isMajorDesignated" BOOLEAN NOT NULL DEFAULT false,
    "hasNationalContest" BOOLEAN NOT NULL DEFAULT false,
    "hasPrizeEvent" BOOLEAN NOT NULL DEFAULT false,
    "perkHighlightsJson" TEXT,
    "benefitScore" INTEGER NOT NULL DEFAULT 0,
    "trustScore" INTEGER NOT NULL DEFAULT 50,
    "views" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'NEEDS_REVIEW',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_Festival" ("address", "category", "congestionStatus", "createdAt", "description", "endDate", "hasParking", "hasShuttle", "id", "imageUrl", "isChildFriendly", "isPetFriendly", "latitude", "longitude", "name", "officialUrl", "region", "startDate", "status", "trustScore", "updatedAt", "views") SELECT "address", "category", "congestionStatus", "createdAt", "description", "endDate", "hasParking", "hasShuttle", "id", "imageUrl", "isChildFriendly", "isPetFriendly", "latitude", "longitude", "name", "officialUrl", "region", "startDate", "status", "trustScore", "updatedAt", "views" FROM "Festival";
DROP TABLE "Festival";
ALTER TABLE "new_Festival" RENAME TO "Festival";
CREATE INDEX "Festival_status_endDate_idx" ON "Festival"("status", "endDate");
CREATE INDEX "Festival_status_startDate_idx" ON "Festival"("status", "startDate");
CREATE INDEX "Festival_status_category_idx" ON "Festival"("status", "category");
CREATE INDEX "Festival_status_region_idx" ON "Festival"("status", "region");
CREATE INDEX "Festival_status_trustScore_idx" ON "Festival"("status", "trustScore");
CREATE INDEX "Festival_status_benefitScore_idx" ON "Festival"("status", "benefitScore");
CREATE INDEX "Festival_status_budgetManwon_idx" ON "Festival"("status", "budgetManwon");
CREATE INDEX "Festival_status_isMajorDesignated_idx" ON "Festival"("status", "isMajorDesignated");
CREATE INDEX "Festival_status_hasNationalContest_idx" ON "Festival"("status", "hasNationalContest");
CREATE INDEX "Festival_status_hasPrizeEvent_idx" ON "Festival"("status", "hasPrizeEvent");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
