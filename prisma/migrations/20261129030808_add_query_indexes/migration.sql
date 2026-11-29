-- CreateIndex
CREATE INDEX "Festival_status_endDate_idx" ON "Festival"("status", "endDate");

-- CreateIndex
CREATE INDEX "Festival_status_startDate_idx" ON "Festival"("status", "startDate");

-- CreateIndex
CREATE INDEX "Festival_status_category_idx" ON "Festival"("status", "category");

-- CreateIndex
CREATE INDEX "Festival_status_region_idx" ON "Festival"("status", "region");

-- CreateIndex
CREATE INDEX "Festival_status_trustScore_idx" ON "Festival"("status", "trustScore");

-- CreateIndex
CREATE INDEX "FestivalProgram_festivalId_idx" ON "FestivalProgram"("festivalId");

-- CreateIndex
CREATE INDEX "FestivalSource_festivalId_idx" ON "FestivalSource"("festivalId");

-- CreateIndex
CREATE INDEX "UserSubmission_status_createdAt_idx" ON "UserSubmission"("status", "createdAt");
