// lib/trust-score.ts

export interface TrustScoreParams {
  hasOfficialUrl: boolean;
  sourceTypes: string[]; // VISIT_KOREA, PUBLIC_STANDARD, CULTURE_PORTAL, LOCAL_GOV, NEWS, USER_SUBMIT
  hasDate: boolean;
  hasAddress: boolean;
  hasParkingOrShuttle: boolean;
  hasUsableSourceUrl?: boolean;
  sourceCount?: number;
  hasDescription?: boolean;
  hasRealImage?: boolean;
}

const OFFICIAL_PUBLIC_SOURCE_TYPES = new Set([
  "LOCAL_GOV",
  "VISIT_KOREA",
  "PUBLIC_STANDARD",
  "CULTURE_PORTAL",
]);

/**
 * 축제 정보의 신뢰도 점수를 계산합니다. (0 ~ 100점)
 *
 * [점수 로직]
 * - 기본 50점 시작
 * - 가산:
 *   - 공식 URL 있음: +20
 *   - 공식 공공데이터·지자체 출처 포함(LOCAL_GOV | VISIT_KOREA | PUBLIC_STANDARD | CULTURE_PORTAL): +15
 *   - 뉴스 출처 포함(NEWS): +10
 *   - 검증 가능한 출처 2건 이상(sourceCount >= 2): +8
 *   - 날짜 명확: +10
 *   - 주소 명확: +5
 *   - 주차/셔틀 정보 있음: +5
 *   - 축제 설명 있음: +4
 *   - 실물 포스터 이미지 있음: +3
 * - 감산:
 *   - 사용자 제보로만 구성됨: -20
 *   - 공식 URL 없음: -10
 *   - 날짜 불명확: -20
 *   - 유효한 상세 출처 URL 없음: -15
 *   - 등록된 출처 유형 없음: -20
 */
export function calculateTrustScore(params: TrustScoreParams): number {
  let score = 50;
  const uniqueSourceTypes = Array.from(new Set(params.sourceTypes));
  const sourceCount = params.sourceCount ?? uniqueSourceTypes.length;
  const hasUsableSourceUrl = params.hasUsableSourceUrl ?? sourceCount > 0;

  // --- 가산 조건 ---
  if (params.hasOfficialUrl) {
    score += 20;
  }

  if (uniqueSourceTypes.some((type) => OFFICIAL_PUBLIC_SOURCE_TYPES.has(type))) {
    score += 15;
  }

  if (uniqueSourceTypes.includes("NEWS")) {
    score += 10;
  }

  if (sourceCount >= 2) {
    score += 8;
  }

  if (params.hasDate) {
    score += 10;
  }

  if (params.hasAddress) {
    score += 5;
  }

  if (params.hasParkingOrShuttle) {
    score += 5;
  }

  if (params.hasDescription) {
    score += 4;
  }

  if (params.hasRealImage) {
    score += 3;
  }

  // --- 감산 조건 ---
  const isOnlyUserSubmitted = uniqueSourceTypes.length === 1 && uniqueSourceTypes[0] === "USER_SUBMIT";
  if (isOnlyUserSubmitted) {
    score -= 20;
  }

  if (!params.hasOfficialUrl) {
    score -= 10;
  }

  if (!params.hasDate) {
    score -= 20;
  }

  if (!hasUsableSourceUrl) {
    score -= 15;
  }

  if (uniqueSourceTypes.length === 0) {
    score -= 20;
  }

  // 0~100 사이로 클램프
  return Math.max(0, Math.min(100, score));
}
