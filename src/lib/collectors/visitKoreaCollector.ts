// src/lib/collectors/visitKoreaCollector.ts
import {
  FestivalCollector,
  CollectedFestival,
  CollectedProgram,
  CollectParams,
  CollectorRunResult,
} from "./types";
import { allowCollectorMockFallback, getVisitKoreaApiKey } from "./config";
import {
  encodeDataGoKrKey,
  extractDataGoKrError,
  fetchWithRetry,
  inferFestivalCategory,
  isRelevantFestivalWindow,
  mapWithConcurrency,
} from "./http";
import {
  extractUrlFromHtml,
  normalizeCollectedFestival,
  normalizeRegion,
  stripHtml,
  toCompactTitleKey,
} from "./quality";
import { getFestivalNow, getKoreaYearMonthDay, parseTourApiDate } from "@/lib/dates";
import { isValidKoreaCoordinate, resolveKoreaCoordinates } from "@/lib/korea-coords";

export interface TourApiItem {
  title?: string;
  addr1?: string;
  addr2?: string;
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
  eventplace?: string;
  playtime?: string;
  usetimefestival?: string;
  discountinfofestival?: string;
  sponsor1?: string;
  sponsor2?: string;
  program?: string;
  subevent?: string;
  mapx?: string;
  mapy?: string;
}

export interface TourApiInfoItem {
  infoname?: string;
  infotext?: string;
}

const MAX_PAGES = 10;
const PAGE_SIZE = 100;
// 공공데이터포털 개발계정(일 1,000건) 트래픽 한도를 보호하기 위해 진행·예정 축제 상위 80건에 대해 상세 보강(2호출/건)을 수행합니다.
const MAX_DETAIL_ENRICH = 80;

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

export function buildVisitKoreaPrograms(
  intro: { playtime?: string; program?: string; subevent?: string; usetimefestival?: string },
  infoItems: TourApiInfoItem[],
): CollectedProgram[] {
  const programs: CollectedProgram[] = [];
  const seenNames = new Set<string>();

  const pushUnique = (name: string, time?: string, content?: string) => {
    const cleanName = stripHtml(name)?.slice(0, 80);
    if (!cleanName || seenNames.has(cleanName)) return;
    seenNames.add(cleanName);
    programs.push({
      name: cleanName,
      time: stripHtml(time)?.slice(0, 80),
      content: stripHtml(content)?.slice(0, 400),
    });
  };

  for (const info of infoItems) {
    const label = stripHtml(info.infoname);
    const body = stripHtml(info.infotext);
    if (!label || !body) continue;
    if (/행사소개|행사내용|주요\s*프로그램|부대행사|공연|체험/i.test(label)) {
      pushUnique(label, intro.playtime, body);
    }
  }

  if (intro.program) {
    pushUnique("주요 프로그램", intro.playtime, intro.program);
  }
  if (intro.subevent) {
    pushUnique("부대 행사", intro.playtime, intro.subevent);
  }
  if (programs.length === 0 && (intro.playtime || intro.usetimefestival)) {
    pushUnique(
      "행사 운영 안내",
      intro.playtime,
      intro.usetimefestival ? `이용 요금: ${intro.usetimefestival}` : "현장 운영 일정",
    );
  }

  return programs.slice(0, 6);
}

export function parseVisitKoreaPageResponse(rawText: string): {
  items: TourApiItem[];
  totalCount: number;
} {
  const gatewayError = extractDataGoKrError(rawText);
  if (gatewayError) {
    throw new Error(gatewayError);
  }

  let data: {
    response?: {
      header?: { resultCode?: string; resultMsg?: string };
      body?: { totalCount?: number | string; items?: { item?: TourApiItem | TourApiItem[] } | string };
    };
  };

  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error("TourAPI가 유효한 JSON 포맷을 반환하지 않았습니다.");
  }

  const resultCode = data?.response?.header?.resultCode;
  if (resultCode && resultCode !== "0000") {
    throw new Error(
      `TourAPI 응답 오류 (${resultCode}): ${data?.response?.header?.resultMsg || "알 수 없는 오류"}`,
    );
  }

  const body = data?.response?.body;
  const totalCount = Number(body?.totalCount ?? 0) || 0;
  const rawItems = typeof body?.items === "object" ? body?.items?.item : undefined;

  if (!rawItems) {
    return { items: [], totalCount };
  }

  return {
    items: Array.isArray(rawItems) ? rawItems : [rawItems],
    totalCount,
  };
}

export class VisitKoreaCollector implements FestivalCollector {
  id = "visit-korea";
  sourceName = "대한민국 구석구석 (한국관광공사)";
  sourceType = "VISIT_KOREA" as const;

  async collect(params: CollectParams): Promise<CollectedFestival[]> {
    const result = await this.collectWithStatus(params);
    return result.items;
  }

  async collectWithStatus(params: CollectParams): Promise<CollectorRunResult> {
    console.log(`[VisitKoreaCollector] 데이터 수집 시작 (조건: ${JSON.stringify(params)})`);

    const apiKey = getVisitKoreaApiKey();

    if (!apiKey) {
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
        notice: "DATA_GO_KR_API_KEY(또는 VISIT_KOREA_API_KEY) 미설정",
      };
    }

    const now = getFestivalNow();
    // 이미 개막해 진행 중인 축제를 포함하되 오래 전 종료된 행사는 제외하도록 30일 전부터 조회하고 현행 기간 창으로 선별합니다.
    const lookbackStart = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const { compact: eventStartDate } = getKoreaYearMonthDay(lookbackStart);
    const serviceKey = encodeDataGoKrKey(apiKey);
    const baseUrl = "https://apis.data.go.kr/B551011/KorService2/searchFestival2";

    const fetchPage = async (pageNo: number) => {
      const queryParams = [
        `serviceKey=${serviceKey}`,
        `numOfRows=${PAGE_SIZE}`,
        `pageNo=${pageNo}`,
        `MobileOS=ETC`,
        `MobileApp=local-festival-hub`,
        `_type=json`,
        `eventStartDate=${eventStartDate}`,
        `arrange=C`,
      ].join("&");

      const response = await fetchWithRetry(
        `${baseUrl}?${queryParams}`,
        { method: "GET", headers: { Accept: "application/json" } },
        { timeoutMs: 8000, retries: 2 },
      );

      const text = await response.text();
      const gatewayErr = extractDataGoKrError(text);
      if (gatewayErr) {
        throw new Error(gatewayErr);
      }
      if (!response.ok) {
        throw new Error(`TourAPI HTTP 오류: ${response.status} ${response.statusText}`);
      }

      return parseVisitKoreaPageResponse(text);
    };

    const firstPage = await fetchPage(1);
    const allRawItems: TourApiItem[] = [...firstPage.items];
    const totalPages = Math.min(MAX_PAGES, Math.ceil(firstPage.totalCount / PAGE_SIZE));

    if (totalPages > 1) {
      const pageNumbers = Array.from({ length: totalPages - 1 }, (_, idx) => idx + 2);
      const restPages = await mapWithConcurrency(pageNumbers, 3, (pageNo) => fetchPage(pageNo));
      for (const page of restPages) {
        allRawItems.push(...page.items);
      }
    }

    if (allRawItems.length === 0) {
      return {
        items: [],
        mode: "live",
        notice: "TourAPI 조회 결과 해당 기간 축제 0건",
      };
    }

    // 날짜 파싱·기간 선별 후 진행·예정 축제 중 시작일이 가까운 상위 MAX_DETAIL_ENRICH건만 상세 API로 보강해 일일 트래픽 한도를 보호합니다.
    const validEntries = allRawItems
      .map((item) => {
        const startDate = parseTourApiDate(item.eventstartdate, false);
        const endDate = parseTourApiDate(item.eventenddate || item.eventstartdate, true);
        if (!startDate || !endDate || !isRelevantFestivalWindow(startDate, endDate, now)) {
          return null;
        }
        return { item, startDate, endDate };
      })
      .filter((entry): entry is { item: TourApiItem; startDate: Date; endDate: Date } => entry !== null);

    const skipDetailNames = params.skipDetailNames;
    const enrichTargetIds = new Set(
      validEntries
        .filter((entry) => {
          if (entry.endDate.getTime() < now.getTime() || !entry.item.contentid) return false;
          if (skipDetailNames && entry.item.title) {
            const key = toCompactTitleKey(entry.item.title);
            if (key && skipDetailNames.has(key)) return false;
          }
          return true;
        })
        .sort((a, b) => a.startDate.getTime() - b.startDate.getTime())
        .slice(0, MAX_DETAIL_ENRICH)
        .map((entry) => entry.item.contentid as string),
    );

    let detailQuotaExhausted = false;
    let detailEnrichedCount = 0;

    const festivals = await mapWithConcurrency(
      validEntries,
      4,
      async ({ item, startDate, endDate }): Promise<CollectedFestival | null> => {
        const title = stripHtml(item.title) || "이름 없는 축제";
        const addr = [stripHtml(item.addr1), stripHtml(item.addr2)].filter(Boolean).join(" ");
        const contentId = item.contentid || "";
        const contentTypeId = item.contenttypeid || "15";
        const tel = stripHtml(item.tel) || "";

        let detail: {
          homepage?: string;
          overview?: string;
          parking?: string;
          agelimit?: string;
          eventplace?: string;
          usetimefestival?: string;
          discountinfofestival?: string;
          sponsorInfo?: string;
          programs: CollectedProgram[];
          quotaExhausted?: boolean;
        } = { programs: [] };

        if (contentId && enrichTargetIds.has(contentId) && !detailQuotaExhausted) {
          detail = await this.fetchDetails(contentId, contentTypeId, serviceKey);
          if (detail.quotaExhausted) {
            detailQuotaExhausted = true;
          } else {
            detailEnrichedCount++;
          }
        }

        const rawImage = item.firstimage || item.firstimage2;
        const image = rawImage?.replace(
          /^http:\/\/tong\.visitkorea\.or\.kr\//i,
          "https://tong.visitkorea.or.kr/",
        );
        const region = normalizeRegion(addr || detail.eventplace);
        const category = inferFestivalCategory(title, undefined, detail.overview);

        const rawLat = item.mapy ? Number(item.mapy) : NaN;
        const rawLng = item.mapx ? Number(item.mapx) : NaN;
        const hasExactCoords = isValidKoreaCoordinate(rawLat, rawLng);
        const coords = hasExactCoords
          ? { latitude: rawLat, longitude: rawLng }
          : resolveKoreaCoordinates(region, addr);

        const isAdultOnly =
          /맥주|치맥|주류|와인|디제이|\bdj\b|워터밤|성인/i.test(title) ||
          /19세|성인/.test(detail.agelimit || "");

        const combinedOverview = [
          detail.overview,
          detail.usetimefestival ? `이용 요금: ${detail.usetimefestival}` : undefined,
          detail.discountinfofestival ? `할인·혜택: ${detail.discountinfofestival}` : undefined,
        ]
          .filter(Boolean)
          .join(" ");

        return normalizeCollectedFestival({
          name: title,
          description:
            combinedOverview ||
            `${title}는 ${region}에서 열리는 공식 지역 행사입니다. ${addr ? `행사 장소는 '${addr}'이며 ` : ""}${tel ? `문의처는 ${tel}입니다. ` : ""}방문 전 공식 안내와 운영 일정을 확인해 주세요.`,
          region,
          address: addr || detail.eventplace || undefined,
          latitude: coords?.latitude,
          longitude: coords?.longitude,
          hasExactCoords,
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
          sponsorInfo: detail.sponsorInfo,
          programs: detail.programs,
        });
      },
    );

    const filtered = festivals
      .filter((item): item is CollectedFestival => !!item)
      .filter((item) => {
        if (params.region && !item.region.startsWith(params.region)) return false;
        if (params.category && item.category !== params.category) return false;
        return true;
      });

    return {
      items: filtered,
      mode: "live",
      notice: `총 ${firstPage.totalCount}건 중 ${allRawItems.length}건 조회(${totalPages}페이지, 진행·예정 ${detailEnrichedCount}건 상세 보강${detailQuotaExhausted ? " · 일일 상세 트래픽 한도 도달" : ""})`,
    };
  }

  private async fetchDetails(contentId: string, contentTypeId: string, serviceKey: string) {
    const commonParams = `?serviceKey=${serviceKey}&MobileOS=ETC&MobileApp=local-festival-hub&_type=json&contentId=${encodeURIComponent(contentId)}`;
    const typedParams = `${commonParams}&contentTypeId=${encodeURIComponent(contentTypeId)}`;

    const commonUrl = `https://apis.data.go.kr/B551011/KorService2/detailCommon2${commonParams}`;
    const introUrl = `https://apis.data.go.kr/B551011/KorService2/detailIntro2${typedParams}`;

    try {
      const [commonResponse, introResponse] = await Promise.all([
        fetch(commonUrl, { signal: AbortSignal.timeout(4500) }),
        fetch(introUrl, { signal: AbortSignal.timeout(4500) }),
      ]);

      const [commonText, introText] = await Promise.all([
        commonResponse.text(),
        introResponse.text(),
      ]);

      const commonErr = extractDataGoKrError(commonText);
      const introErr = extractDataGoKrError(introText);
      const hitQuota =
        commonResponse.status === 429 ||
        introResponse.status === 429 ||
        /LIMITED_NUMBER|코드 22/i.test(`${commonErr || ""} ${introErr || ""}`);

      if (hitQuota) {
        return { programs: [] as CollectedProgram[], quotaExhausted: true };
      }

      const common = commonResponse.ok && !commonErr ? JSON.parse(commonText) : null;
      const intro = introResponse.ok && !introErr ? JSON.parse(introText) : null;

      const commonItem = this.firstApiItem(common) as TourApiItem | undefined;
      const introItem = this.firstApiItem(intro) as TourApiItem | undefined;

      const playtime = stripHtml(introItem?.playtime);
      const usetimefestival = stripHtml(introItem?.usetimefestival);
      const discountinfofestival = stripHtml(introItem?.discountinfofestival);
      const program = stripHtml(introItem?.program);
      const subevent = stripHtml(introItem?.subevent);
      const sponsor1 = stripHtml(introItem?.sponsor1);
      const sponsor2 = stripHtml(introItem?.sponsor2);
      const sponsorParts = [
        sponsor1 ? `주최: ${sponsor1}` : undefined,
        sponsor2 && sponsor2 !== sponsor1 ? `주관·후원: ${sponsor2}` : undefined,
      ].filter(Boolean);

      return {
        homepage: extractUrlFromHtml(commonItem?.homepage),
        overview: stripHtml(commonItem?.overview),
        parking: stripHtml(introItem?.parking),
        agelimit: stripHtml(introItem?.agelimit),
        eventplace: stripHtml(introItem?.eventplace),
        usetimefestival,
        discountinfofestival,
        sponsorInfo: sponsorParts.length > 0 ? sponsorParts.join(" · ") : undefined,
        programs: buildVisitKoreaPrograms(
          { playtime, program, subevent, usetimefestival },
          [],
        ),
      };
    } catch {
      return { programs: [] as CollectedProgram[] };
    }
  }

  private firstApiItem(data: unknown): unknown {
    const items = this.listApiItems(data);
    return items[0];
  }

  private listApiItems(data: unknown): unknown[] {
    const responseData = data as { response?: { body?: { items?: { item?: unknown } } } };
    const item = responseData?.response?.body?.items?.item;
    if (!item) return [];
    return Array.isArray(item) ? item : [item];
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
          hasExactCoords: false,
        });
      })
      .filter((item) => {
        if (params.region && !item.region.startsWith(params.region)) return false;
        if (params.category && item.category !== params.category) return false;
        return true;
      });
  }
}
