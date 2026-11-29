// lib/collectors/localGovernmentCollector.ts
import { FestivalCollector, CollectedFestival, CollectParams, CollectorRunResult } from "./types";
import { allowCollectorMockFallback, getGeminiApiKey } from "./config";
import { normalizeCollectedFestival } from "./quality";
import { getFestivalNow, getKoreaYearMonthDay, parseKoreaDateInput } from "@/lib/dates";
import { resolveKoreaCoordinates } from "@/lib/korea-coords";

interface GeminiFestivalResponse {
  name: string;
  description?: string;
  region: string;
  address?: string;
  startDate: string;
  endDate: string;
  category: "FOOD" | "CULTURE" | "ART" | "MUSIC" | "NATURE" | "OTHER";
  officialUrl?: string;
  imageUrl?: string;
  hasParking?: boolean;
  hasShuttle?: boolean;
  isPetFriendly?: boolean;
  isChildFriendly?: boolean;
  sourceUrl: string;
}

function buildSeasonalGovQueries(year: number, month: number): string[] {
  const nextYear = year + 1;
  if (month >= 3 && month <= 5) {
    return [
      `${year} 지자체 봄꽃 축제 공식 일정`,
      `${year} 시청 군청 벚꽃 철쭉 축제 공지`,
      `${year} 문화재단 축제 보도자료`,
      `${year} 지역 특산물 축제 일정`,
    ];
  }
  if (month >= 6 && month <= 8) {
    return [
      `${year} 지자체 여름 축제 공식 일정`,
      `${year} 시청 군청 물축제 바다축제 공지`,
      `${year} 문화재단 여름 문화행사 보도자료`,
      `${year} 지역 야시장 음악축제 일정`,
    ];
  }
  if (month >= 9 && month <= 10) {
    return [
      `${year} 지자체 가을 축제 공식 일정`,
      `${year} 시청 군청 단풍 억새 먹거리 축제`,
      `${year} 문화재단 가을 축제 보도자료`,
      `${year} 지역 문화제 행사 일정`,
    ];
  }
  const winterTargetYear = month >= 11 ? nextYear : year;
  return [
    `${year} 지자체 축제 공식 일정`,
    `${winterTargetYear} 겨울 축제 시청 군청 공지`,
    `${year} 문화재단 축제 보도자료`,
    `${winterTargetYear} 해맞이 눈꽃 축제 일정`,
  ];
}

export class LocalGovernmentCollector implements FestivalCollector {
  id = "local-gov-rss";
  sourceName = "지자체 소식 및 고시공고 (RSS+Gemini)";
  sourceType = "LOCAL_GOV" as const;

  async collect(params: CollectParams): Promise<CollectedFestival[]> {
    const result = await this.collectWithStatus(params);
    return result.items;
  }

  async collectWithStatus(params: CollectParams): Promise<CollectorRunResult> {
    console.log(`[LocalGovernmentCollector] 데이터 수집 시작 (조건: ${JSON.stringify(params)})`);

    const geminiKey = getGeminiApiKey();

    if (!geminiKey) {
      if (allowCollectorMockFallback()) {
        return {
          items: this.getMockFallbackData(params),
          mode: "fallback",
          notice: "ALLOW_COLLECTOR_MOCK_FALLBACK=true 설정으로 내장 폴백 데이터 사용",
        };
      }
      return {
        items: [],
        mode: "unconfigured",
        notice: "GEMINI_API_KEY 미설정 (보조 수집기)",
      };
    }

    const { year, month, isoDate } = getKoreaYearMonthDay(getFestivalNow());
    const queries = buildSeasonalGovQueries(year, month);

    const feedResults = await Promise.allSettled(
      queries.map(async (query) => {
        const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=ko&gl=KR&ceid=KR:ko`;
        const response = await fetch(rssUrl, {
          method: "GET",
          signal: AbortSignal.timeout(5000),
        });

        if (!response.ok) {
          throw new Error(`지자체 RSS 요청 실패: ${response.status}`);
        }

        return response.text();
      }),
    );

    const fulfilledFeeds = feedResults
      .filter((r): r is PromiseFulfilledResult<string> => r.status === "fulfilled")
      .map((r) => r.value);

    if (fulfilledFeeds.length === 0) {
      throw new Error("지자체 RSS 피드 요청이 모두 실패했습니다.");
    }

    const items = fulfilledFeeds.flatMap((xmlText) => this.extractRssItems(xmlText)).slice(0, 24);
    if (items.length === 0) {
      return {
        items: [],
        mode: "live",
        notice: "수집된 지자체 RSS 항목 0건",
      };
    }

    const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const prompt = `당신은 대한민국 전국 지자체(시청, 군청, 구청)의 고시공고 및 공식 보도자료를 분석하여 축제 정보를 정제하는 행정 데이터 전문가입니다.
오늘 기준일은 ${isoDate} 입니다.
다음 지자체 소식 목록을 읽고, 실제 개최 예정이거나 진행 중인 "공식 축제, 공공 문화 행사, 지자체 주관 장터·야시장"을 식별해 JSON으로 변환하세요.

[요구사항]
1. 공공기관(지자체, 산하 문화관광재단 등)이 주최·주관·지원하는 실제 행사만 추출하세요.
2. 기사에 언급된 시작일과 종료일을 YYYY-MM-DD 형식으로 변환하세요. 날짜를 특정할 수 없는 기사는 제외하세요.
3. 주차장, 셔틀버스, 반려동물 동반, 아이 동반 여부는 명시된 경우만 true로 하고 불명확하면 false로 둡니다.
4. imageUrl은 공식 페이지나 기사에 실린 실제 포스터/행사 사진 URL이 있을 때만 넣고, Unsplash·Pexels·Pixabay 등 범용 스톡 이미지는 절대 사용하지 마세요.

[지자체 소식 목록]
${items.join("\n\n")}
`;

    const requestBody = {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          properties: {
            festivals: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                properties: {
                  name: { type: "STRING", description: "축제 또는 행사 공식 명칭" },
                  description: { type: "STRING", description: "행사 취지 및 주요 프로그램 요약" },
                  region: { type: "STRING", description: "개최 지자체명 (예: '경기 파주시', '충남 논산시')" },
                  address: { type: "STRING", description: "구체적 장소명 또는 도로명 주소" },
                  startDate: { type: "STRING", description: "시작일 (YYYY-MM-DD)" },
                  endDate: { type: "STRING", description: "종료일 (YYYY-MM-DD)" },
                  category: {
                    type: "STRING",
                    enum: ["FOOD", "CULTURE", "ART", "MUSIC", "NATURE", "OTHER"],
                  },
                  officialUrl: { type: "STRING", description: "지자체 관광 포털 또는 축제 공식 홈페이지 URL" },
                  imageUrl: { type: "STRING", description: "공식 축제 포스터 실물 이미지 URL (없으면 생략)" },
                  hasParking: { type: "BOOLEAN" },
                  hasShuttle: { type: "BOOLEAN" },
                  isPetFriendly: { type: "BOOLEAN" },
                  isChildFriendly: { type: "BOOLEAN" },
                  sourceUrl: { type: "STRING", description: "출처 공고문/보도자료 URL" },
                },
                required: ["name", "region", "startDate", "endDate", "category", "sourceUrl"],
              },
            },
          },
        },
      },
    };

    const geminiResponse = await fetch(geminiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": geminiKey,
      },
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(20000),
    });

    if (!geminiResponse.ok) {
      throw new Error(`Gemini API 통신 실패: ${geminiResponse.status}`);
    }

    const geminiResult = await geminiResponse.json();
    const rawTextJson = geminiResult.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawTextJson) {
      throw new Error("Gemini API가 빈 응답을 반환했습니다.");
    }

    const parsedData = JSON.parse(rawTextJson);
    const parsedList: GeminiFestivalResponse[] = parsedData.festivals || [];

    const result: CollectedFestival[] = parsedList
      .flatMap((item: GeminiFestivalResponse) => {
        const startDate = parseKoreaDateInput(item.startDate, false);
        const endDate = parseKoreaDateInput(item.endDate || item.startDate, true);
        if (!startDate || !endDate) return [];

        const coords = resolveKoreaCoordinates(item.region, item.address);

        return {
          name: item.name,
          description:
            item.description ||
            `${item.name}는 ${item.region} 지자체가 주관·후원하는 공식 지역 축제입니다.`,
          region: item.region,
          address: item.address || undefined,
          latitude: coords?.latitude,
          longitude: coords?.longitude,
          startDate,
          endDate,
          category: item.category,
          officialUrl: item.officialUrl || undefined,
          imageUrl: item.imageUrl || undefined,
          hasParking: !!item.hasParking,
          hasShuttle: !!item.hasShuttle,
          isPetFriendly: !!item.isPetFriendly,
          isChildFriendly: !!item.isChildFriendly,
          sourceName: this.sourceName,
          sourceUrl: item.sourceUrl,
        };
      })
      .map(normalizeCollectedFestival);

    return {
      items: result.filter((item) => {
        if (params.region && !item.region.startsWith(params.region)) return false;
        if (params.category && item.category !== params.category) return false;
        return true;
      }),
      mode: "live",
    };
  }

  private extractRssItems(xmlText: string): string[] {
    const items: string[] = [];
    const matches = xmlText.matchAll(/<item>([\s\S]*?)<\/item>/g);

    for (const match of matches) {
      const itemContent = match[1];
      const title = itemContent.match(/<title>([\s\S]*?)<\/title>/)?.[1] || "";
      const link = itemContent.match(/<link>([\s\S]*?)<\/link>/)?.[1] || "";
      const pubDate = itemContent.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || "";
      const desc = itemContent.match(/<description>([\s\S]*?)<\/description>/)?.[1] || "";

      const cleanTitle = title
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
        .replace(/<\/?[^>]+(>|$)/g, "");
      const cleanDesc = desc
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
        .replace(/<\/?[^>]+(>|$)/g, "");

      items.push(
        `공고/보도 제목: ${cleanTitle}\n출처 링크: ${link}\n발행일: ${pubDate}\n내용 요약: ${cleanDesc}\n---`,
      );
      if (items.length >= 8) break;
    }
    return items;
  }

  private getMockFallbackData(params: CollectParams): CollectedFestival[] {
    const mockData: CollectedFestival[] = [
      {
        name: "파주장단콩축제",
        description:
          "임진각 광장에서 청정 민통선 장단콩 직거래 장터, 꼬마메주 만들기, 장단콩 두부·순두부 먹거리 마당이 펼쳐지는 파주 대표 농특산물 축제입니다.",
        region: "경기 파주시",
        address: "경기도 파주시 문산읍 임진각로 148-53 임진각광장 일원",
        startDate: new Date("2026-11-20T09:30:00+09:00"),
        endDate: new Date("2026-11-22T18:00:00+09:00"),
        category: "FOOD",
        officialUrl: "https://tour.paju.go.kr/user/tour/main/index.do",
        hasParking: true,
        hasShuttle: true,
        isPetFriendly: true,
        isChildFriendly: true,
        sourceName: this.sourceName,
        sourceUrl: "https://tour.paju.go.kr/user/tour/main/index.do",
      },
      {
        name: "논산 양촌곶감축제",
        description:
          "대둔산 맑은 바람과 햇살로 말린 양촌 곶감 시식·직판과 감 깎기 체험, 화로 메추리 구이, 지역 농특산물 장터가 열리는 겨울 미식 축제입니다.",
        region: "충남 논산시",
        address: "충청남도 논산시 양촌면 황산벌로 965 양촌리 체육공원 일원",
        startDate: new Date("2026-12-11T10:00:00+09:00"),
        endDate: new Date("2026-12-13T18:00:00+09:00"),
        category: "FOOD",
        officialUrl: "https://www.nonsan.go.kr/tour/",
        hasParking: true,
        hasShuttle: true,
        isPetFriendly: true,
        isChildFriendly: true,
        sourceName: this.sourceName,
        sourceUrl: "https://www.nonsan.go.kr/tour/",
      },
      {
        name: "보성차밭 빛축제",
        description:
          "한국차문화공원 차밭 능선을 대형 빛의 은하수와 미디어 조명 터널로 수놓아 차향과 겨울 야경을 동시에 즐기는 남도 대표 겨울 빛 축제입니다.",
        region: "전남 보성군",
        address: "전라남도 보성군 보성읍 녹차로 775 한국차문화공원 일원",
        startDate: new Date("2026-12-18T17:30:00+09:00"),
        endDate: new Date("2027-01-17T22:00:00+09:00"),
        category: "ART",
        officialUrl: "https://www.boseong.go.kr/tour",
        hasParking: true,
        hasShuttle: false,
        isPetFriendly: true,
        isChildFriendly: true,
        sourceName: this.sourceName,
        sourceUrl: "https://www.boseong.go.kr/tour",
      },
      {
        name: "홍성 남당항 새조개축제",
        description:
          "서해 천수만에서 갓 잡은 제철 남당항 새조개 샤브샤브와 수산물 직거래 장터, 노을 전망대 산책을 함께 즐기는 겨울 미식 축제입니다.",
        region: "충남 홍성군",
        address: "충청남도 홍성군 서부면 남당항로 213 남당항 일원",
        startDate: new Date("2027-01-16T09:00:00+09:00"),
        endDate: new Date("2027-03-31T21:00:00+09:00"),
        category: "FOOD",
        officialUrl: "https://www.hongseong.go.kr/tour.do",
        hasParking: true,
        hasShuttle: false,
        isPetFriendly: true,
        isChildFriendly: true,
        sourceName: this.sourceName,
        sourceUrl: "https://www.hongseong.go.kr/tour.do",
      },
    ];

    return mockData
      .map((item) => {
        const coords = resolveKoreaCoordinates(item.region, item.address);
        return normalizeCollectedFestival({
          ...item,
          latitude: coords?.latitude,
          longitude: coords?.longitude,
        });
      })
      .filter((item) => {
        if (params.region && !item.region.startsWith(params.region)) return false;
        if (params.category && item.category !== params.category) return false;
        return true;
      });
  }
}
