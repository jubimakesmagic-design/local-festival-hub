// lib/collectors/userSubmissionCollector.ts
import { FestivalCollector, CollectedFestival, CollectParams, CollectorRunResult } from "./types";
import { db } from "../db";
import { parseDateRangeInput } from "@/lib/dates";
import { normalizeCollectedFestival } from "./quality";
import { resolveKoreaCoordinates } from "@/lib/korea-coords";

const VALID_CATEGORIES = new Set(["FOOD", "CULTURE", "ART", "MUSIC", "NATURE", "OTHER"]);

export class UserSubmissionCollector implements FestivalCollector {
  id = "user-submissions";
  sourceName = "사용자 제보 출처";
  sourceType = "USER_SUBMIT" as const;

  async collect(params: CollectParams): Promise<CollectedFestival[]> {
    const result = await this.collectWithStatus(params);
    return result.items;
  }

  async collectWithStatus(params: CollectParams): Promise<CollectorRunResult> {
    console.log(`[UserSubmissionCollector] 데이터 수집 시작 (조건: ${JSON.stringify(params)})`);

    const submissions = await db.userSubmission.findMany({
      where: {
        status: "APPROVED",
      },
    });

    const items = submissions
      .flatMap((sub) => {
        const parsedRange = parseDateRangeInput(sub.dateRange);

        if (!parsedRange) {
          console.warn(`[UserSubmissionCollector] 날짜 형식이 잘못되어 제외: ${sub.name}`);
          return [];
        }

        const coords = resolveKoreaCoordinates(sub.region, sub.address);
        const category = VALID_CATEGORIES.has(sub.category)
          ? (sub.category as CollectedFestival["category"])
          : "OTHER";

        return normalizeCollectedFestival({
          name: sub.name,
          description: sub.description || undefined,
          region: sub.region,
          address: sub.address || undefined,
          latitude: coords?.latitude,
          longitude: coords?.longitude,
          startDate: parsedRange.startDate,
          endDate: parsedRange.endDate,
          category,
          officialUrl: sub.sourceUrl || undefined,
          // 제보 폼에서 수집하지 않는 편의정보는 사실과 다르게 true로 추정하지 않습니다.
          hasParking: false,
          hasShuttle: false,
          isPetFriendly: false,
          isChildFriendly: false,
          // 개인정보 보호를 위해 제보자 이메일/연락처는 공개 출처명에 노출하지 않습니다.
          sourceName: this.sourceName,
          sourceUrl: sub.sourceUrl || "",
        });
      })
      .filter((item) => {
        if (params.region && !item.region.startsWith(params.region)) return false;
        if (params.category && item.category !== params.category) return false;
        return true;
      });

    return {
      items,
      mode: "live",
    };
  }
}
