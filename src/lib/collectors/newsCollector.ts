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

function buildSeasonalNewsQueries(year: number, month: number): string[] {
  const nextYear = year + 1;
  if (month >= 3 && month <= 5) {
    return [
      `${year} 지역축제 봄꽃 개막 일정`,
      `${year} 골목축제 플리마켓 야시장`,
      `${year} 벚꽃축제 장미축제 일정`,
      `${year} 지역 먹거리 축제 개최`,
    ];
  }
  if (month >= 6 && month <= 8) {
    return [
      `${year} 여름 지역축제 개막 일정`,
      `${year} 골목축제 플리마켓 야시장`,
      `${year} 해변축제 물축제 록페스티벌`,
      `${year} 지역 여름 야간 행사`,
    ];
  }
  if (month >= 9 && month <= 10) {
    return [
      `${year} 가을 지역축제 공식 일정 개막`,
      `${year} 골목축제 플리마켓 야시장`,
      `${year} 단풍축제 억새축제 불꽃축제`,
      `${year} 지역 먹거리 문화제 일정`,
    ];
  }
  const winterTargetYear = month >= 11 ? nextYear : year;
  return [
    `${year} 지역축제 공식 일정 개막`,
    `${year} 골목축제 플리마켓 야시장`,
    `${winterTargetYear} 겨울축제 얼음낚시 빛축제`,
    `${winterTargetYear} 해맞이축제 지역행사`,
  ];
}

export class NewsCollector implements FestivalCollector {
  id = "news-rss";
  sourceName = "지역 종합 언론 및 뉴스 기사 (RSS+Gemini)";
  sourceType = "NEWS" as const;

  async collect(params: CollectParams): Promise<CollectedFestival[]> {
    const result = await this.collectWithStatus(params);
    return result.items;
  }

  async collectWithStatus(params: CollectParams): Promise<CollectorRunResult> {
    console.log(`[NewsCollector] 데이터 수집 시작 (조건: ${JSON.stringify(params)})`);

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
    const queries = buildSeasonalNewsQueries(year, month);

    const feedResults = await Promise.allSettled(
      queries.map(async (query) => {
        const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=ko&gl=KR&ceid=KR:ko`;
        const response = await fetch(rssUrl, {
          method: "GET",
          signal: AbortSignal.timeout(5000),
        });

        if (!response.ok) {
          throw new Error(`구글 뉴스 RSS 요청 실패: ${response.status}`);
        }

        return response.text();
      }),
    );

    const fulfilledFeeds = feedResults
      .filter((r): r is PromiseFulfilledResult<string> => r.status === "fulfilled")
      .map((r) => r.value);

    if (fulfilledFeeds.length === 0) {
      throw new Error("구글 뉴스 RSS 요청이 모두 실패했습니다.");
    }

    const items = fulfilledFeeds.flatMap((xmlText) => this.extractRssItems(xmlText)).slice(0, 24);
    if (items.length === 0) {
      return {
        items: [],
        mode: "live",
        notice: "수집된 뉴스 RSS 항목 0건",
      };
    }

    const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const prompt = `당신은 대한민국 지역 골목 축제, 동네 장터, 플리마켓, 문화 행사 정보를 발굴하는 데이터 정제 전문가입니다.
오늘 기준일은 ${isoDate} 입니다.
다음 뉴스 기사 목록을 읽고, 실제 개최되거나 예정된 지역 축제·장터·문화 행사를 식별해 JSON 데이터로 변환하세요.

[요구사항]
1. 실제 특정 축제나 행사에 대한 보도여야 합니다.
2. 기사 본문에 언급된 시작일과 종료일을 YYYY-MM-DD 형식으로 변환하세요. 날짜를 알 수 없으면 제외하세요.
3. 주차, 셔틀, 반려동물 동반, 아이 동반 가능 여부는 기사에 언급된 경우만 true로 하고 불명확하면 false로 둡니다.
4. imageUrl은 실제 공식 포스터나 현장 사진 URL이 있을 때만 넣고, Unsplash·Pexels·Pixabay 등 범용 스톡 이미지는 절대 사용하지 마세요.

[뉴스 기사 목록]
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
                  name: { type: "STRING", description: "축제 또는 행사 명칭" },
                  description: { type: "STRING", description: "행사 및 주요 프로그램 요약" },
                  region: { type: "STRING", description: "개최 지역 (예: '부산 중구', '강원 인제군')" },
                  address: { type: "STRING", description: "구체적 장소명 또는 주소" },
                  startDate: { type: "STRING", description: "시작일 (YYYY-MM-DD)" },
                  endDate: { type: "STRING", description: "종료일 (YYYY-MM-DD)" },
                  category: {
                    type: "STRING",
                    enum: ["FOOD", "CULTURE", "ART", "MUSIC", "NATURE", "OTHER"],
                  },
                  officialUrl: { type: "STRING", description: "공식 안내 페이지 URL (있는 경우)" },
                  imageUrl: { type: "STRING", description: "실제 행사 포스터 URL (없으면 생략)" },
                  hasParking: { type: "BOOLEAN" },
                  hasShuttle: { type: "BOOLEAN" },
                  isPetFriendly: { type: "BOOLEAN" },
                  isChildFriendly: { type: "BOOLEAN" },
                  sourceUrl: { type: "STRING", description: "출처 뉴스 기사 링크" },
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
            item.description || `${item.name}는 ${item.region}에서 열리는 지역 문화 행사입니다.`,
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
        `기사 제목: ${cleanTitle}\n출처 링크: ${link}\n발행일: ${pubDate}\n내용 요약: ${cleanDesc}\n---`,
      );
      if (items.length >= 8) break;
    }
    return items;
  }

  private getMockFallbackData(params: CollectParams): CollectedFestival[] {
    const mockData: CollectedFestival[] = [
      {
        name: "광복로 겨울빛 트리축제",
        description:
          "부산 중구 광복로 원도심 거리를 대형 크리스마스 트리와 일루미네이션 포토존, 주말 거리 공연으로 채우는 겨울 원도심 대표 축제입니다.",
        region: "부산 중구",
        address: "부산광역시 중구 광복로 58 광복로 일원",
        startDate: new Date("2026-11-27T18:00:00+09:00"),
        endDate: new Date("2027-01-17T22:00:00+09:00"),
        category: "ART",
        officialUrl: "https://www.bsjunggu.go.kr/tour/index.junggu",
        hasParking: true,
        hasShuttle: false,
        isPetFriendly: true,
        isChildFriendly: true,
        sourceName: this.sourceName,
        sourceUrl: "https://www.bsjunggu.go.kr/tour/index.junggu",
      },
      {
        name: "인제 빙어축제",
        description:
          "소양강 상류 빙어호 얼음벌판 위에서 무료 은빛 빙어 얼음낚시, 얼음썰매, 눈조각 공원과 시골 장터 먹거리를 즐길 수 있는 원조 겨울 축제입니다.",
        region: "강원 인제군",
        address: "강원특별자치도 인제군 남면 부평리 555-2 빙어호 일원",
        startDate: new Date("2027-01-22T09:00:00+09:00"),
        endDate: new Date("2027-01-31T17:00:00+09:00"),
        category: "NATURE",
        officialUrl: "https://www.injefestival.co.kr/",
        hasParking: true,
        hasShuttle: true,
        isPetFriendly: false,
        isChildFriendly: true,
        sourceName: this.sourceName,
        sourceUrl: "https://www.injefestival.co.kr/",
      },
      {
        name: "성산일출축제",
        description:
          "유네스코 세계자연유산 제주 성산일출봉에서 달집태우기, 새해 카운트다운, 일출 기원제와 해돋이 등반을 함께하는 새해맞이 축제입니다.",
        region: "제주 서귀포시",
        address: "제주특별자치도 서귀포시 성산읍 일출로 284-12 성산일출봉 일원",
        startDate: new Date("2026-12-30T14:00:00+09:00"),
        endDate: new Date("2027-01-01T10:00:00+09:00"),
        category: "CULTURE",
        officialUrl: "https://www.visitjeju.net/kr",
        hasParking: true,
        hasShuttle: true,
        isPetFriendly: false,
        isChildFriendly: true,
        sourceName: this.sourceName,
        sourceUrl: "https://www.visitjeju.net/kr",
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
