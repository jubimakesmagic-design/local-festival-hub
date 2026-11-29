// src/lib/collectors/config.ts

export type PublicApiIntegrationId =
  | "visit-korea"
  | "standard-festival"
  | "kcisa-culture"
  | "seoul-open-api"
  | "gyeonggi-open-api"
  | "busan-festival"
  | "lofin365-budget"
  | "gemini-rss";

export interface PublicApiIntegrationStatus {
  id: PublicApiIntegrationId;
  name: string;
  provider: string;
  coverage: string;
  envVars: string[];
  portalUrl: string;
  configured: boolean;
  optionalSupplementary?: boolean;
}

function readConfiguredEnv(name: string): string | null {
  const raw = process.env[name]?.trim();
  if (!raw || /^your_/i.test(raw)) {
    return null;
  }
  return raw;
}

/**
 * 공공데이터포털(data.go.kr) 일반 인증키는 하나의 키로 활용신청한 여러 공공 API에 공통 사용 가능합니다.
 */
export function getDataGoKrCommonKey(): string | null {
  return readConfiguredEnv("DATA_GO_KR_API_KEY") || readConfiguredEnv("VISIT_KOREA_API_KEY");
}

export function getVisitKoreaApiKey(): string | null {
  return readConfiguredEnv("VISIT_KOREA_API_KEY") || readConfiguredEnv("DATA_GO_KR_API_KEY");
}

export function getStandardFestivalApiKey(): string | null {
  return (
    readConfiguredEnv("STANDARD_FESTIVAL_API_KEY") ||
    getDataGoKrCommonKey()
  );
}

export function getKcisaApiKey(): string | null {
  return readConfiguredEnv("KCISA_API_KEY") || getDataGoKrCommonKey();
}

export function getBusanFestivalApiKey(): string | null {
  return readConfiguredEnv("BUSAN_FESTIVAL_API_KEY") || getDataGoKrCommonKey();
}

export function getSeoulOpenApiKey(): string | null {
  return readConfiguredEnv("SEOUL_OPEN_API_KEY");
}

export function getGyeonggiOpenApiKey(): string | null {
  return readConfiguredEnv("GYEONGGI_OPEN_API_KEY");
}

export function getLofin365ApiKey(): string | null {
  return readConfiguredEnv("LOFIN365_API_KEY");
}

export function getGeminiApiKey(): string | null {
  return readConfiguredEnv("GEMINI_API_KEY");
}

export function allowCollectorMockFallback(): boolean {
  return process.env.ALLOW_COLLECTOR_MOCK_FALLBACK?.trim().toLowerCase() === "true";
}

export function getPublicApiIntegrationStatuses(): PublicApiIntegrationStatus[] {
  return [
    {
      id: "visit-korea",
      name: "한국관광공사 TourAPI (KorService2)",
      provider: "공공데이터포털",
      coverage: "전국 17개 시도 대표 축제 · 실좌표 · 포스터 · 세부 프로그램",
      envVars: ["DATA_GO_KR_API_KEY", "VISIT_KOREA_API_KEY"],
      portalUrl: "https://www.data.go.kr/data/15101578/openapi.do",
      configured: Boolean(getVisitKoreaApiKey()),
    },
    {
      id: "standard-festival",
      name: "전국문화축제표준데이터",
      provider: "행정안전부 · 공공데이터포털",
      coverage: "전국 226개 기초지자체 표준 등록 축제 · 실좌표 · 도로명주소",
      envVars: ["DATA_GO_KR_API_KEY", "STANDARD_FESTIVAL_API_KEY"],
      portalUrl: "https://www.data.go.kr/data/15013104/standard.do",
      configured: Boolean(getStandardFestivalApiKey()),
    },
    {
      id: "kcisa-culture",
      name: "문화포털 한눈에보는문화정보조회",
      provider: "한국문화정보원 · 공공데이터포털",
      coverage: "전국 기간별 축제 · 문화행사 · 좌표 · 포스터",
      envVars: ["DATA_GO_KR_API_KEY", "KCISA_API_KEY"],
      portalUrl: "https://www.data.go.kr/data/15138937/openapi.do",
      configured: Boolean(getKcisaApiKey()),
    },
    {
      id: "seoul-open-api",
      name: "서울시 문화행사 정보 (culturalEventInfo)",
      provider: "서울 열린데이터광장",
      coverage: "서울 25개 자치구 축제 5종 · 실좌표 · 포스터 · 프로그램",
      envVars: ["SEOUL_OPEN_API_KEY"],
      portalUrl: "https://data.seoul.go.kr/dataList/OA-15486/S/1/datasetView.do",
      configured: Boolean(getSeoulOpenApiKey()),
    },
    {
      id: "gyeonggi-open-api",
      name: "경기도 문화 행사 현황 (GGCULTUREVENTSTUS)",
      provider: "경기데이터드림",
      coverage: "경기도 31개 시·군 문화축제 · 지역 행사 · 홈페이지",
      envVars: ["GYEONGGI_OPEN_API_KEY"],
      portalUrl: "https://data.gg.go.kr/portal/data/service/selectServicePage.do?infId=6A9E7W06K4S72R25R75R16236467",
      configured: Boolean(getGyeonggiOpenApiKey()),
    },
    {
      id: "busan-festival",
      name: "부산광역시 부산축제정보서비스",
      provider: "부산광역시 · 공공데이터포털",
      coverage: "부산 16개 구·군 대표 축제 · 실좌표 · 교통/운영시간",
      envVars: ["DATA_GO_KR_API_KEY", "BUSAN_FESTIVAL_API_KEY"],
      portalUrl: "https://www.data.go.kr/data/15063500/openapi.do",
      configured: Boolean(getBusanFestivalApiKey()),
    },
    {
      id: "lofin365-budget",
      name: "지방재정365 행사축제원가회계정보 (EVFTCT)",
      provider: "행정안전부 · 지방재정365",
      coverage: "광역 5억↑·기초 3억↑ 축제 공시 총사업비·순원가 (공개 데이터 자동 연동)",
      envVars: ["LOFIN365_API_KEY (선택)"],
      portalUrl: "https://www.lofin365.go.kr/portal/LF5110000.do?pdtaId=DY0VO3AMKXCLGZYEM3X9933183&rdIncrYn=Y&frstParamYn=Y",
      configured: true,
    },
    {
      id: "gemini-rss",
      name: "지자체·지역 뉴스 RSS 보조 추출 (Gemini)",
      provider: "Google News RSS + Gemini",
      coverage: "보도자료·지역 언론 기반 신규 소규모 축제 보강 (선택)",
      envVars: ["GEMINI_API_KEY"],
      portalUrl: "https://aistudio.google.com/apikey",
      configured: Boolean(getGeminiApiKey()),
      optionalSupplementary: true,
    },
  ];
}
