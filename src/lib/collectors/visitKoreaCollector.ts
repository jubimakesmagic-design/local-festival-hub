// lib/collectors/visitKoreaCollector.ts
import { FestivalCollector, CollectedFestival, CollectParams, CollectorRunResult } from "./types";
import { normalizeCollectedFestival, normalizeRegion, stripHtml } from "./quality";
import { getFestivalNow, getKoreaYearMonthDay, parseTourApiDate } from "@/lib/dates";
import { isValidKoreaCoordinate, resolveKoreaCoordinates } from "@/lib/korea-coords";

interface TourApiItem {
  title?: string;
  addr1?: string;
  firstimage?: string;
  firstimage2?: string;
  contentid?: string;
  tel?: string;
  eventstartdate?: string;
  eventenddate?: string;
  cat1?: string;
  contenttypeid?: string;
  homepage?: string;
  overview?: string;
  parking?: string;
  agelimit?: string;
  mapx?: string;
  mapy?: string;
}

const NEGATIVE_ONLY_RE =
  /^(?:없음|불가|불가능|미제공|미운영|해당\s*없음|주차\s*불가|주차장\s*없음|no|none|-+)$/i;

export function detectAffirmativeFeature(
  text: string | undefined,
  keywordPattern: RegExp,
  negativeNearPattern: RegExp,
): boolean {
  if (!text) return false;
  const sentences = text.split(/[.\n!?;]+/);
  return sentences.some((sentence) => {
    if (!keywordPattern.test(sentence)) return false;
    return !negativeNearPattern.test(sentence);
  });
}

export function detectParkingAvailability(
  parkingField: string | undefined,
  overview: string | undefined,
): boolean {
  const trimmed = parkingField?.trim();
  if (trimmed) {
    if (
      NEGATIVE_ONLY_RE.test(trimmed) ||
      /(?:주차|주차장)\s*(?:없음|불가|불가능|미제공|어렵|힘들|제한)/.test(trimmed)
    ) {
      return false;
    }
    return true;
  }

  return detectAffirmativeFeature(
    overview,
    /주차|parking/i,
    /(?:주차|주차장|parking).{0,12}(?:없음|없어|불가|불가능|미제공|어렵|협소|금지|제한)/i,
  );
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let index = 0;

  async function runNext() {
    while (index < items.length) {
      const current = index++;
      results[current] = await worker(items[current]);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => runNext());
  await Promise.all(workers);
  return results;
}

export class VisitKoreaCollector implements FestivalCollector {
  sourceName = "대한민국 구석구석 (한국관광공사)";
  sourceType = "VISIT_KOREA" as const;

  async collect(params: CollectParams): Promise<CollectedFestival[]> {
    const result = await this.collectWithStatus(params);
    return result.items;
  }

  async collectWithStatus(params: CollectParams): Promise<CollectorRunResult> {
    console.log(`[VisitKoreaCollector] 데이터 수집 시작 (조건: ${JSON.stringify(params)})`);

    const apiKey = process.env.VISIT_KOREA_API_KEY?.trim();

    if (!apiKey || apiKey === "your_visit_korea_api_key_here") {
      console.warn(
        "[VisitKoreaCollector] VISIT_KOREA_API_KEY 미설정으로 내장 공식 축제 데이터셋으로 폴백합니다.",
      );
      return {
        items: this.getMockFallbackData(params),
        mode: "fallback",
        notice: "VISIT_KOREA_API_KEY 미설정으로 내장 검증 데이터셋 사용",
      };
    }

    const { compact: eventStartDate } = getKoreaYearMonthDay(getFestivalNow());

    // 한국관광공사 국문 관광정보 서비스 2.0 (KorService2)
    const baseUrl = "https://apis.data.go.kr/B551011/KorService2/searchFestival2";
    const serviceKey = apiKey.includes("%") ? apiKey : encodeURIComponent(apiKey);

    const queryParams = [
      `serviceKey=${serviceKey}`,
      `numOfRows=50`,
      `pageNo=1`,
      `MobileOS=ETC`,
      `MobileApp=local-festival-hub`,
      `_type=json`,
      `eventStartDate=${eventStartDate}`,
      `arrange=C`,
    ].join("&");

    const fullUrl = `${baseUrl}?${queryParams}`;
    const response = await fetch(fullUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(7000),
    });

    if (!response.ok) {
      throw new Error(`TourAPI HTTP 오류: ${response.status} ${response.statusText}`);
    }

    const text = await response.text();
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new Error("TourAPI가 유효한 JSON 포맷을 반환하지 않았습니다.");
    }

    const responseData = data as {
      response?: {
        header?: { resultCode?: string; resultMsg?: string };
        body?: { items?: { item?: unknown } };
      };
    };

    const resultCode = responseData?.response?.header?.resultCode;
    if (resultCode && resultCode !== "0000") {
      throw new Error(
        `TourAPI 응답 오류 (${resultCode}): ${responseData?.response?.header?.resultMsg || "알 수 없는 오류"}`,
      );
    }

    const items = responseData?.response?.body?.items?.item;
    if (!items) {
      return {
        items: [],
        mode: "live",
        notice: "TourAPI 조회 결과 해당 기간 축제 0건",
      };
    }

    const rawList = Array.isArray(items) ? items : [items];

    const festivals = await mapWithConcurrency(
      rawList,
      5,
      async (rawItem: unknown): Promise<CollectedFestival | null> => {
        const item = rawItem as TourApiItem;
        const title = item.title || "이름 없는 축제";
        const addr = item.addr1 || "";
        const contentId = item.contentid || "";
        const contentTypeId = item.contenttypeid || "15";
        const tel = item.tel || "";

        const startDate = parseTourApiDate(item.eventstartdate, false);
        const endDate = parseTourApiDate(item.eventenddate || item.eventstartdate, true);
        if (!startDate || !endDate) {
          return null;
        }

        const detail = contentId
          ? await this.fetchDetails(contentId, contentTypeId, serviceKey)
          : {};
        const rawImage = item.firstimage || item.firstimage2;
        const image = rawImage?.replace(/^http:\/\/tong\.visitkorea\.or\.kr\//i, "https://tong.visitkorea.or.kr/");
        const category = this.determineCategory(title);
        const region = normalizeRegion(addr);

        const rawLat = item.mapy ? Number(item.mapy) : NaN;
        const rawLng = item.mapx ? Number(item.mapx) : NaN;
        const coords = isValidKoreaCoordinate(rawLat, rawLng)
          ? { latitude: rawLat, longitude: rawLng }
          : resolveKoreaCoordinates(region, addr);

        const isAdultOnly =
          /맥주|치맥|주류|와인|디제이|\bdj\b|워터밤|성인/i.test(title) ||
          /19세|성인/.test(detail.agelimit || "");

        return normalizeCollectedFestival({
          name: title,
          description:
            detail.overview ||
            `${title}는 ${region}에서 열리는 지역 행사입니다. ${addr ? `행사 장소는 '${addr}'이며 ` : ""}${tel ? `문의처는 ${tel}입니다. ` : ""}방문 전 공식 안내와 운영 일정을 확인해 주세요.`,
          region,
          address: addr || undefined,
          latitude: coords?.latitude,
          longitude: coords?.longitude,
          startDate,
          endDate,
          category,
          officialUrl: detail.homepage,
          imageUrl: image,
          hasParking: detectParkingAvailability(detail.parking, detail.overview),
          hasShuttle: detectAffirmativeFeature(
            detail.overview,
            /셔틀/,
            /셔틀.{0,12}(?:없음|없어|미운영|운영\s*안|불가|중단)/,
          ),
          isPetFriendly: detectAffirmativeFeature(
            detail.overview,
            /반려견|반려동물|애견|펫/,
            /(?:반려견|반려동물|애견|펫).{0,15}(?:금지|불가|제한|출입\s*금지|동반\s*불가|안\s*됨)/,
          ),
          isChildFriendly: !isAdultOnly,
          sourceName: this.sourceName,
          sourceUrl: detail.homepage || "https://korean.visitkorea.or.kr/main/fes_main.do",
        });
      },
    );

    return {
      items: festivals
        .filter((item): item is CollectedFestival => !!item)
        .filter((item) => {
          if (params.region && !item.region.startsWith(params.region)) return false;
          if (params.category && item.category !== params.category) return false;
          return true;
        }),
      mode: "live",
    };
  }

  private async fetchDetails(contentId: string, contentTypeId: string, serviceKey: string) {
    const commonUrl = [
      "https://apis.data.go.kr/B551011/KorService2/detailCommon2",
      `?serviceKey=${serviceKey}`,
      "&MobileOS=ETC",
      "&MobileApp=local-festival-hub",
      "&_type=json",
      `&contentId=${encodeURIComponent(contentId)}`,
    ].join("");

    const introUrl = [
      "https://apis.data.go.kr/B551011/KorService2/detailIntro2",
      `?serviceKey=${serviceKey}`,
      "&MobileOS=ETC",
      "&MobileApp=local-festival-hub",
      "&_type=json",
      `&contentId=${encodeURIComponent(contentId)}`,
      `&contentTypeId=${encodeURIComponent(contentTypeId)}`,
    ].join("");

    try {
      const [commonResponse, introResponse] = await Promise.all([
        fetch(commonUrl, { signal: AbortSignal.timeout(4500) }),
        fetch(introUrl, { signal: AbortSignal.timeout(4500) }),
      ]);

      const common = commonResponse.ok ? await commonResponse.json() : null;
      const intro = introResponse.ok ? await introResponse.json() : null;
      const commonItem = this.firstApiItem(common) as TourApiItem | undefined;
      const introItem = this.firstApiItem(intro) as TourApiItem | undefined;

      return {
        homepage: stripHtml(commonItem?.homepage),
        overview: stripHtml(commonItem?.overview),
        parking: stripHtml(introItem?.parking),
        agelimit: stripHtml(introItem?.agelimit),
      };
    } catch {
      return {};
    }
  }

  private firstApiItem(data: unknown): unknown {
    const responseData = data as { response?: { body?: { items?: { item?: unknown } } } };
    const item = responseData?.response?.body?.items?.item;
    return Array.isArray(item) ? item[0] : item;
  }

  private determineCategory(
    title: string,
  ): "FOOD" | "CULTURE" | "ART" | "MUSIC" | "NATURE" | "OTHER" {
    const t = title.toLowerCase();

    if (
      t.includes("음악") ||
      t.includes("록") ||
      t.includes("재즈") ||
      t.includes("버스킹") ||
      t.includes("dj") ||
      t.includes("밴드") ||
      t.includes("국악")
    ) {
      return "MUSIC";
    }
    if (
      t.includes("꽃") ||
      t.includes("나비") ||
      t.includes("철쭉") ||
      t.includes("수국") ||
      t.includes("갈대") ||
      t.includes("억새") ||
      t.includes("자연") ||
      t.includes("눈꽃") ||
      t.includes("눈축제") ||
      t.includes("얼음") ||
      t.includes("빙어")
    ) {
      return "NATURE";
    }
    if (
      t.includes("도자기") ||
      t.includes("공예") ||
      t.includes("미술") ||
      t.includes("아트") ||
      t.includes("별빛") ||
      t.includes("빛축제") ||
      t.includes("트리")
    ) {
      return "ART";
    }
    if (
      t.includes("푸드") ||
      t.includes("음식") ||
      t.includes("홍어") ||
      t.includes("한우") ||
      t.includes("인삼") ||
      t.includes("송어") ||
      t.includes("산천어") ||
      t.includes("새조개") ||
      t.includes("산나물") ||
      t.includes("대게") ||
      t.includes("곶감") ||
      t.includes("장단콩") ||
      t.includes("빵") ||
      t.includes("김치") ||
      t.includes("야시장")
    ) {
      return "FOOD";
    }
    if (
      t.includes("문화") ||
      t.includes("역사") ||
      t.includes("단오") ||
      t.includes("해맞이") ||
      t.includes("일출") ||
      t.includes("민속") ||
      t.includes("유등") ||
      t.includes("빛초롱")
    ) {
      return "CULTURE";
    }

    return "OTHER";
  }

  private getMockFallbackData(params: CollectParams): CollectedFestival[] {
    const mockData: CollectedFestival[] = [
      {
        name: "2027 화천산천어축제",
        description:
          "두꺼운 화천천 얼음 위에서 즐기는 산천어 얼음낚시, 맨손잡기, 선등거리 야간 조명과 실내얼음조각광장이 어우러진 대한민국 대표 겨울 축제입니다.",
        region: "강원 화천군",
        address: "강원특별자치도 화천군 화천읍 산천어길 137 화천천 일원",
        startDate: new Date("2027-01-09T09:00:00+09:00"),
        endDate: new Date("2027-01-31T18:00:00+09:00"),
        category: "FOOD",
        officialUrl: "https://www.narafestival.com/01_icenara/",
        hasParking: true,
        hasShuttle: true,
        isPetFriendly: false,
        isChildFriendly: true,
        sourceName: this.sourceName,
        sourceUrl: "https://www.narafestival.com/01_icenara/",
      },
      {
        name: "서울 빛초롱축제",
        description:
          "청계광장부터 삼일교까지 청계천 물길을 따라 전통 한지 등(燈)과 현대 미디어아트 조형물이 겨울 도심 밤을 밝히는 야간 문화 축제입니다.",
        region: "서울 종로구",
        address: "서울특별시 종로구 서린동 14 청계광장 및 청계천 일원",
        startDate: new Date("2026-12-11T18:00:00+09:00"),
        endDate: new Date("2027-01-24T22:00:00+09:00"),
        category: "CULTURE",
        officialUrl: "https://stolantern.com",
        hasParking: false,
        hasShuttle: false,
        isPetFriendly: true,
        isChildFriendly: true,
        sourceName: this.sourceName,
        sourceUrl: "https://stolantern.com",
      },
      {
        name: "해운대 빛축제",
        description:
          "해운대해수욕장과 구남로 광장 일원을 대형 미디어 파사드와 은하수 조명 터널로 수놓는 부산의 대표 겨울 야경 축제입니다.",
        region: "부산 해운대구",
        address: "부산광역시 해운대구 해운대해변로 264 해운대해수욕장 및 구남로 일원",
        startDate: new Date("2026-11-28T18:00:00+09:00"),
        endDate: new Date("2027-01-31T23:00:00+09:00"),
        category: "ART",
        officialUrl: "https://www.haeundae.go.kr/tour/index.do",
        hasParking: true,
        hasShuttle: false,
        isPetFriendly: true,
        isChildFriendly: true,
        sourceName: this.sourceName,
        sourceUrl: "https://www.haeundae.go.kr/tour/index.do",
      },
      {
        name: "임실 산타축제",
        description:
          "크리스마스 시즌 임실치즈테마파크에서 산타 퍼레이드, 대형 크리스마스 포토존, 치즈 구이·화덕피자 체험을 온 가족이 함께 즐기는 겨울 축제입니다.",
        region: "전북 임실군",
        address: "전북특별자치도 임실군 성수면 도인2길 50 임실치즈테마파크 일원",
        startDate: new Date("2026-12-24T10:00:00+09:00"),
        endDate: new Date("2026-12-27T20:00:00+09:00"),
        category: "CULTURE",
        officialUrl: "https://www.imsil.go.kr/tour/index.imsil",
        hasParking: true,
        hasShuttle: true,
        isPetFriendly: true,
        isChildFriendly: true,
        sourceName: this.sourceName,
        sourceUrl: "https://www.imsil.go.kr/tour/index.imsil",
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
