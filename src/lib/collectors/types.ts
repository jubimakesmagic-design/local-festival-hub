// src/lib/collectors/types.ts

export type FestivalCategory = "FOOD" | "CULTURE" | "ART" | "MUSIC" | "NATURE" | "OTHER";

export type FestivalSourceType =
  | "VISIT_KOREA"
  | "PUBLIC_STANDARD"
  | "CULTURE_PORTAL"
  | "LOCAL_GOV"
  | "NEWS"
  | "USER_SUBMIT";

export interface CollectedProgram {
  name: string;
  time?: string;
  content?: string;
}

export interface CollectedFestival {
  name: string;
  description?: string;
  region: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  /** 공공 API에서 직접 제공한 행사장 실좌표 여부 (true면 시군구 중심 폴백 좌표를 업그레이드 가능) */
  hasExactCoords?: boolean;
  startDate: Date;
  endDate: Date;
  category: FestivalCategory;
  officialUrl?: string;
  imageUrl?: string;
  hasParking: boolean;
  hasShuttle: boolean;
  isPetFriendly: boolean;
  isChildFriendly: boolean;
  sourceName: string;
  sourceUrl: string;
  sponsorInfo?: string;
  programs?: CollectedProgram[];
}

export interface CollectParams {
  region?: string;
  category?: string;
  /** 이미 DB에 공식 URL·설명·세부 프로그램이 충분히 채워진 축제의 정규화 이름 집합 (상세 API 중복 호출 절감용) */
  skipDetailNames?: Set<string>;
}

export type CollectorRunMode = "live" | "fallback" | "unconfigured";

export interface CollectorRunResult {
  items: CollectedFestival[];
  mode: CollectorRunMode;
  notice?: string;
}

export interface FestivalCollector {
  id: string;
  sourceName: string;
  sourceType: FestivalSourceType;
  collect(params: CollectParams): Promise<CollectedFestival[]>;
  collectWithStatus?(params: CollectParams): Promise<CollectorRunResult>;
}
