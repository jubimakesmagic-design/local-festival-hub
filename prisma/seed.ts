// prisma/seed.ts
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { seedMassFestivals } from "./mass-festivals";
import { resolveDatabaseUrl } from "../src/lib/db";
import {
  normalizeOfficialUrl,
  normalizeRegion,
  normalizeSourceUrl,
  pickFestivalImage,
} from "../src/lib/collectors/quality";
import { resolveKoreaCoordinates } from "../src/lib/korea-coords";

const resolvedDbUrl = resolveDatabaseUrl();
const adapter = new PrismaBetterSqlite3({
  url: resolvedDbUrl,
  timeout: 5000,
});
const prisma = new PrismaClient({ adapter });

async function main() {
  const allowReset =
    process.argv.includes("--reset") || process.env.SEED_RESET === "true";

  const [existingFestivals, existingSubmissions] = await Promise.all([
    prisma.festival.count(),
    prisma.userSubmission.count(),
  ]);

  if ((existingFestivals > 0 || existingSubmissions > 0) && !allowReset) {
    console.log(
      `⚠️ 이미 데이터베이스에 데이터(축제 ${existingFestivals}건, 제보 ${existingSubmissions}건)가 존재합니다.`,
    );
    console.log(
      "기존 데이터를 유지하기 위해 초기화를 건너뜁니다. 강제 재시딩이 필요하면 `--reset` 또는 `SEED_RESET=true`를 지정하세요.",
    );
    return;
  }

  if (process.env.NODE_ENV === "production" && !allowReset) {
    throw new Error("운영 환경에서는 SEED_RESET=true 없이 시드 초기화를 실행할 수 없습니다.");
  }

  console.log(`🧹 데이터베이스 초기화 중... (${resolvedDbUrl})`);
  await prisma.festivalProgram.deleteMany();
  await prisma.festivalSource.deleteMany();
  await prisma.festival.deleteMany();
  await prisma.userSubmission.deleteMany();
  await prisma.syncRun.deleteMany();
  await prisma.$executeRawUnsafe("DELETE FROM sqlite_sequence");

  console.log("🌱 주요 대표 축제 및 상세 프로그램 시딩 중...");

  // 1. 대전 빵축제 (2026년 11월 대표 축제 - 대전 동구)
  await prisma.festival.create({
    data: {
      name: "2026 대전 빵축제",
      description:
        "성심당을 비롯해 전국과 대전 동네 곳곳의 유명 베이커리 80여 곳이 한자리에 모이는 빵지순례 미식 축제입니다. 갓 구운 시그니처 빵 시식·판매와 베이킹 클래스, 가을밤 어쿠스틱 콘서트가 소제동 카페거리와 대동천 일원에서 펼쳐집니다.",
      region: "대전 동구",
      address: "대전광역시 동구 소제동 카페거리 및 대동천 일원",
      startDate: new Date("2026-11-11T10:00:00+09:00"),
      endDate: new Date("2026-11-15T21:00:00+09:00"),
      category: "FOOD",
      officialUrl: "https://www.daejeontour.co.kr",
      hasParking: true,
      hasShuttle: false,
      isPetFriendly: false,
      isChildFriendly: true,
      congestionStatus: "HIGH",
      trustScore: 98,
      views: 684,
      status: "VERIFIED",
      sources: {
        create: [
          {
            name: "대전관광공사 공식 축제 안내",
            url: "https://www.daejeontour.co.kr",
            type: "LOCAL_GOV",
          },
        ],
      },
      programs: {
        create: [
          {
            name: "대전·전국 로컬 베이커리 80선 빵 마켓",
            time: "11:00 - 20:30",
            content: "대전 대표 동네 빵집과 초청 베이커리 부스 현장 판매 및 시식",
          },
          {
            name: "10m 대형 롤케이크 커팅 & 나눔 퍼포먼스",
            time: "11/12 14:00 - 15:00",
            content: "제과 명장들과 시민들이 함께 완성하는 개막 기념 나눔 이벤트",
          },
          {
            name: "빵골든벨 퀴즈쇼 & 재즈 뮤직 나이트",
            time: "18:00 - 20:30",
            content: "베이커리 상품권이 걸린 퀴즈 대회 및 가을밤 야외 재즈 공연",
          },
        ],
      },
    },
  });

  // 2. 유성온천 크리스마스 빛거리 축제 (2026년 12월 예정 - 대전 유성구)
  await prisma.festival.create({
    data: {
      name: "유성온천 겨울빛 거리 & 족욕 페스타",
      description:
        "따뜻한 천연 온천수 야외 족욕체험장과 갑천변 메타세쿼이아 가로수길을 황금빛 조명으로 물들이는 대전 대표 겨울 힐링 축제입니다. 김이 모락모락 피어오르는 족욕탕에서 겨울밤 버스킹과 크리스마스 마켓을 동시에 즐길 수 있습니다.",
      region: "대전 유성구",
      address: "대전광역시 유성구 봉명동 574 유성온천족욕체험장 및 온천로 일원",
      startDate: new Date("2026-12-04T17:00:00+09:00"),
      endDate: new Date("2027-01-17T22:00:00+09:00"),
      category: "CULTURE",
      officialUrl: "https://www.yuseong.go.kr/tour",
      hasParking: true,
      hasShuttle: false,
      isPetFriendly: true,
      isChildFriendly: true,
      congestionStatus: "NORMAL",
      trustScore: 95,
      views: 312,
      status: "VERIFIED",
      sources: {
        create: [
          {
            name: "유성구청 문화관광 포털",
            url: "https://www.yuseong.go.kr/tour",
            type: "LOCAL_GOV",
          },
        ],
      },
      programs: {
        create: [
          {
            name: "야외 온천수 족욕체험장 야간 특별 운영",
            time: "10:00 - 22:00",
            content: "41℃ 천연 유성온천수에 발을 담그며 경관 조명을 감상하는 무료 족욕존",
          },
          {
            name: "온천로 크리스마스 마켓 & 윈터 콘서트",
            time: "금·토·일 17:00 - 21:00",
            content: "뱅쇼·수제 디저트 부스 및 지역 청년 예술가 어쿠스틱 공연",
          },
        ],
      },
    },
  });

  // 3. 제34회 태백산 눈축제 (2027년 1월 겨울 대표 축제)
  await prisma.festival.create({
    data: {
      name: "제34회 태백산 눈축제",
      description:
        "해발 800m 청정 고원 태백에서 펼쳐지는 하얀 눈의 나라! 거대한 스케일의 초대형 눈조각 전시물들과 태백산 눈꽃 등반대회, 이글루 카페 등 겨울 액티비티가 어우러진 환상적인 설원 축제입니다.",
      region: "강원 태백시",
      address: "강원특별자치도 태백시 소도동 325 태백산국립공원 당골광장 일원",
      startDate: new Date("2027-01-22T09:00:00+09:00"),
      endDate: new Date("2027-01-31T18:00:00+09:00"),
      category: "NATURE",
      officialUrl: "http://tbsnow.or.kr",
      hasParking: true,
      hasShuttle: true,
      isPetFriendly: false,
      isChildFriendly: true,
      congestionStatus: "NORMAL",
      trustScore: 96,
      views: 345,
      status: "VERIFIED",
      sources: {
        create: [
          {
            name: "태백시문화재단 축제위원회",
            url: "http://tbsnow.or.kr",
            type: "LOCAL_GOV",
          },
        ],
      },
      programs: {
        create: [
          {
            name: "당골광장 초대형 눈조각 전시전",
            time: "09:00 - 18:00 (상시)",
            content: "국내외 조각가들이 빚어낸 대형 설상 작품과 야간 라이팅 포토존",
          },
          {
            name: "태백산 전국 눈꽃 등반대회",
            time: "1/31 09:00 - 15:00",
            content: "주목 군락지 상고대와 설경을 감상하며 천제단에 오르는 겨울 산행",
          },
          {
            name: "대형 눈썰매장 & 화로 군고구마 장터",
            time: "10:00 - 17:00",
            content: "가족 슬로프 눈썰매 체험 및 따뜻한 장작 화로 겨울 간식 부스",
          },
        ],
      },
    },
  });

  // 4. 2027 화천산천어축제 (2027년 1월 겨울 대표 축제)
  await prisma.festival.create({
    data: {
      name: "2027 화천산천어축제",
      description:
        "'얼지 않는 인정, 녹지 않는 추억!' 세계 4대 겨울 축제로 꼽히는 대한민국 대표 겨울 페스티벌입니다. 두께 30cm가 넘는 깨끗한 화천천 얼음 위에서 짜릿한 손맛을 느끼는 얼음낚시와 맨손 산천어 잡기가 펼쳐집니다.",
      region: "강원 화천군",
      address: "강원특별자치도 화천군 화천읍 산천어길 137 화천천 일원",
      startDate: new Date("2027-01-09T09:00:00+09:00"),
      endDate: new Date("2027-01-31T18:00:00+09:00"),
      category: "FOOD",
      officialUrl: "https://www.narafestival.com",
      hasParking: true,
      hasShuttle: true,
      isPetFriendly: false,
      isChildFriendly: true,
      congestionStatus: "HIGH",
      trustScore: 98,
      views: 589,
      status: "VERIFIED",
      sources: {
        create: [
          {
            name: "(재)나라 화천산천어축제 공식 포털",
            url: "https://www.narafestival.com",
            type: "LOCAL_GOV",
          },
        ],
      },
      programs: {
        create: [
          {
            name: "산천어 현장·예약 얼음낚시 & 대형 구이터",
            time: "09:00 - 18:00 (상시)",
            content: "직접 잡은 산천어를 즉석에서 소금구이와 회로 맛보는 체험",
          },
          {
            name: "산천어 맨손잡기 도전 이벤트",
            time: "11:00 / 13:00 / 15:00",
            content: "전용 풀장에서 반소매 차림으로 산천어를 잡는 겨울 대표 인기 프로그램",
          },
          {
            name: "세계최대 실내얼음조각광장 & 선등거리 점등",
            time: "17:00 - 21:00",
            content: "정교한 대형 얼음 건축물 관람 및 화천 시내 산천어 등불 거리 야경",
          },
        ],
      },
    },
  });

  // 5. 울산 태화강 국가정원 겨울 철새·억새 생태주간 (2026년 11월 진행 중 - 울산 중구)
  await prisma.festival.create({
    data: {
      name: "태화강 국가정원 늦가을 억새 & 겨울철새 생태문화제",
      description:
        "울산 태화강 국가정원 십리대숲 은하수길과 억새 군락지를 배경으로 겨울 철새 탐조 프로그램과 대숲 야간 산책 음악회를 운영하는 자연 생태 축제입니다.",
      region: "울산 중구",
      address: "울산광역시 중구 태화강국가정원길 154 일원",
      startDate: new Date("2026-11-10T10:00:00+09:00"),
      endDate: new Date("2026-11-22T21:00:00+09:00"),
      category: "NATURE",
      officialUrl: "https://www.ulsan.go.kr/s/garden",
      hasParking: true,
      hasShuttle: false,
      isPetFriendly: true,
      isChildFriendly: true,
      congestionStatus: "NORMAL",
      trustScore: 94,
      views: 226,
      status: "VERIFIED",
      sources: {
        create: [
          {
            name: "태화강 국가정원 공식 안내",
            url: "https://www.ulsan.go.kr/s/garden",
            type: "LOCAL_GOV",
          },
        ],
      },
      programs: {
        create: [
          {
            name: "십리대숲 은하수길 야간 조명 산책",
            time: "일몰 시 - 22:00",
            content: "대나무숲 사이로 반딧불이처럼 빛나는 은하수 조명 힐링 코스",
          },
          {
            name: "태화강 겨울 철새 망원경 탐조 교실",
            time: "10:30 / 14:30",
            content: "어린이·가족 대상 철새 생태 해설 및 필드스코프 관찰 체험",
          },
        ],
      },
    },
  });

  // 6. 대구 이월드 일루미네이션 별빛축제 (2026년 11월 ~ 2027년 2월 - 대구 달서구)
  await prisma.festival.create({
    data: {
      name: "대구 이월드 일루미네이션 별빛축제",
      description:
        "83타워와 이월드 전역이 천만 개의 별빛 조명과 초대형 크리스마스 트리로 물드는 대구의 대표적인 겨울 야간 축제입니다.",
      region: "대구 달서구",
      address: "대구광역시 달서구 두류공원로 200 이월드·83타워 일원",
      startDate: new Date("2026-11-14T17:00:00+09:00"),
      endDate: new Date("2027-02-21T21:00:00+09:00"),
      category: "ART",
      officialUrl: "https://www.eworld.kr",
      hasParking: true,
      hasShuttle: false,
      isPetFriendly: false,
      isChildFriendly: true,
      congestionStatus: "NORMAL",
      trustScore: 92,
      views: 274,
      status: "VERIFIED",
      sources: {
        create: [
          {
            name: "이월드 공식 홈페이지",
            url: "https://www.eworld.kr",
            type: "LOCAL_GOV",
          },
        ],
      },
      programs: {
        create: [
          {
            name: "미라클 토이 스토어 트리 점등식 & 불꽃쇼",
            time: "토요일 20:00",
            content: "83타워를 배경으로 펼쳐지는 개막 시즌 야간 불꽃쇼",
          },
        ],
      },
    },
  });

  // 7 ~ 20. 2026년 봄·여름·가을 아카이브 대표 축제 (지난 축제 보기로 열람 가능)
  const archivedFeatured = [
    {
      name: "제22회 영산포 홍어·한우축제",
      description:
        "영산강 둔치 꽃양귀비 정원과 함께 전통 삭힌 홍어와 나주 한우를 맛보는 미식 축제입니다.",
      region: "전남 나주시",
      address: "전라남도 나주시 영산동 252-1 영산강 둔치체육공원 일원",
      startDate: new Date("2026-05-22T10:00:00+09:00"),
      endDate: new Date("2026-05-24T22:00:00+09:00"),
      category: "FOOD",
      officialUrl: "https://www.naju.go.kr/tour",
      hasParking: true,
      hasShuttle: true,
      isPetFriendly: true,
      isChildFriendly: true,
      trustScore: 95,
      views: 312,
      sourceName: "나주시청 문화관광",
    },
    {
      name: "2026 가평 자라섬 꽃 페스타",
      description:
        "자라섬 남도 일원을 양귀비, 수국, 백일홍 등 계절 꽃 정원으로 수놓는 자연 경관 축제입니다.",
      region: "경기 가평군",
      address: "경기도 가평군 가평읍 자라섬로 60 자라섬 남도 일원",
      startDate: new Date("2026-05-23T08:00:00+09:00"),
      endDate: new Date("2026-06-14T18:00:00+09:00"),
      category: "NATURE",
      officialUrl: "https://www.gptour.go.kr",
      hasParking: true,
      hasShuttle: false,
      isPetFriendly: true,
      isChildFriendly: true,
      trustScore: 98,
      views: 489,
      sourceName: "가평군 문화관광 포털",
    },
    {
      name: "2026 담양 대나무축제",
      description:
        "죽녹원과 관방제림 일원에서 대나무 뗏목 체험과 야간 대숲 경관 조명을 즐기는 생태 문화 축제입니다.",
      region: "전남 담양군",
      address: "전라남도 담양군 담양읍 죽녹원로 119 죽녹원·관방제림 일원",
      startDate: new Date("2026-05-01T09:00:00+09:00"),
      endDate: new Date("2026-05-05T21:00:00+09:00"),
      category: "CULTURE",
      officialUrl: "http://www.bamboofestival.co.kr",
      hasParking: true,
      hasShuttle: true,
      isPetFriendly: false,
      isChildFriendly: true,
      trustScore: 99,
      views: 541,
      sourceName: "담양군 대나무축제추진위원회",
    },
    {
      name: "2026 강릉단오제",
      description:
        "유네스코 인류무형문화유산으로 등재된 천년 전통 민속 축제. 남대천 단오장에서 단오굿, 관노가면극, 난장이 펼쳐집니다.",
      region: "강원 강릉시",
      address: "강원특별자치도 강릉시 단오장길 1 남대천 단오장 일원",
      startDate: new Date("2026-06-15T09:00:00+09:00"),
      endDate: new Date("2026-06-22T22:00:00+09:00"),
      category: "CULTURE",
      officialUrl: "http://www.danojefestival.or.kr",
      hasParking: true,
      hasShuttle: true,
      isPetFriendly: true,
      isChildFriendly: true,
      trustScore: 98,
      views: 456,
      sourceName: "(사)강릉단오제위원회",
    },
    {
      name: "2026 진주남강유등축제",
      description:
        "진주성과 남강 물결 위를 수만 개의 유등이 밝히는 대한민국 대표 야간 문화관광 축제입니다.",
      region: "경남 진주시",
      address: "경상남도 진주시 남강로 626 진주성 및 남강 일원",
      startDate: new Date("2026-10-03T18:00:00+09:00"),
      endDate: new Date("2026-10-18T23:00:00+09:00"),
      category: "CULTURE",
      officialUrl: "https://www.yudeung.com",
      hasParking: true,
      hasShuttle: true,
      isPetFriendly: true,
      isChildFriendly: true,
      trustScore: 99,
      views: 612,
      sourceName: "진주문화예술재단",
    },
    {
      name: "제44회 금산세계인삼축제",
      description:
        "금산 인삼 캐기 체험과 홍삼 족욕, 인삼 약초 미식 장터를 운영하는 건강·웰니스 축제입니다.",
      region: "충남 금산군",
      address: "충청남도 금산군 금산읍 인삼광장로 30 금산세계인삼엑스포광장",
      startDate: new Date("2026-10-02T10:00:00+09:00"),
      endDate: new Date("2026-10-11T21:00:00+09:00"),
      category: "FOOD",
      officialUrl: "https://www.insamfestival.co.kr",
      hasParking: true,
      hasShuttle: true,
      isPetFriendly: false,
      isChildFriendly: true,
      trustScore: 95,
      views: 318,
      sourceName: "금산축제관광재단",
    },
    {
      name: "제64회 진해군항제",
      description:
        "여좌천과 경화역을 수놓는 36만 그루 왕벚나무 벚꽃 터널과 군악의장 페스티벌이 어우러진 대표 봄꽃 축제입니다.",
      region: "경남 창원시",
      address: "경상남도 창원시 진해구 통신동 중원로터리 및 여좌천 일원",
      startDate: new Date("2026-03-27T09:00:00+09:00"),
      endDate: new Date("2026-04-05T22:00:00+09:00"),
      category: "NATURE",
      officialUrl: "https://jgfestival.or.kr",
      hasParking: true,
      hasShuttle: true,
      isPetFriendly: true,
      isChildFriendly: true,
      trustScore: 99,
      views: 742,
      sourceName: "진해군항제 공식 홈페이지",
    },
    {
      name: "2026 안동국제탈춤페스티벌",
      description:
        "하회별신굿탈놀이와 세계 각국 전통 가면극이 어우러지는 대동 난장 문화 축제입니다.",
      region: "경북 안동시",
      address: "경상북도 안동시 육사로 239 탈춤공원 및 원도심 일원",
      startDate: new Date("2026-09-25T10:00:00+09:00"),
      endDate: new Date("2026-10-04T22:00:00+09:00"),
      category: "CULTURE",
      officialUrl: "http://www.maskdance.com",
      hasParking: true,
      hasShuttle: true,
      isPetFriendly: true,
      isChildFriendly: true,
      trustScore: 97,
      views: 395,
      sourceName: "안동축제관광재단",
    },
  ];

  for (const item of archivedFeatured) {
    await prisma.festival.create({
      data: {
        name: item.name,
        description: item.description,
        region: item.region,
        address: item.address,
        startDate: item.startDate,
        endDate: item.endDate,
        category: item.category,
        officialUrl: item.officialUrl,
        hasParking: item.hasParking,
        hasShuttle: item.hasShuttle,
        isPetFriendly: item.isPetFriendly,
        isChildFriendly: item.isChildFriendly,
        congestionStatus: "NORMAL",
        trustScore: item.trustScore,
        views: item.views,
        status: "VERIFIED",
        sources: {
          create: [
            {
              name: item.sourceName,
              url: item.officialUrl,
              type: "LOCAL_GOV",
            },
          ],
        },
      },
    });
  }

  // 관리자 검수 대기 제보 데이터 2건 (승인 시 메인 화면에 즉시 노출되도록 2026년 12월 예정 일정으로 구성)
  await prisma.userSubmission.create({
    data: {
      name: "완도 겨울 전복·매생이 시식 장터",
      description:
        "완도 해조류센터 야외 광장에서 열리는 겨울 제철 참전복과 햇매생이국 시식 및 어가 직거래 장터입니다.",
      region: "전남 완도군",
      address: "전라남도 완도군 완도읍 해변공원로 84 완도해조류센터 광장",
      dateRange: "2026-12-11 ~ 2026-12-13",
      category: "FOOD",
      sourceUrl: "https://www.wando.go.kr/tour",
      submitterEmail: "wando_local@example.com",
      submitterContact: "010-8888-9999",
      status: "PENDING",
    },
  });

  await prisma.userSubmission.create({
    data: {
      name: "파주 헤이리 윈터 공예 플리마켓",
      description:
        "헤이리 예술마을 공방 작가들이 직접 만든 도자기·가죽·우드 소품과 따뜻한 드립커피를 선보이는 연말 골목 마켓입니다.",
      region: "경기 파주시",
      address: "경기도 파주시 탄현면 헤이리마을길 70-21 일원",
      dateRange: "2026-12-19 ~ 2026-12-20",
      category: "ART",
      sourceUrl: "https://www.heyri.net",
      submitterEmail: "heyri_craft@example.com",
      submitterContact: "010-1234-5678",
      status: "PENDING",
    },
  });

  await seedMassFestivals(prisma);
  await normalizeAndEnrichSeededFestivals();

  console.log("✅ 전체 데이터 시딩 및 좌표·지역 정규화 완료!");
}

async function normalizeAndEnrichSeededFestivals() {
  const festivals = await prisma.festival.findMany({
    include: { sources: true },
  });

  for (const festival of festivals) {
    const normalizedRegion = normalizeRegion(festival.region);
    const coords =
      festival.latitude != null && festival.longitude != null
        ? { latitude: festival.latitude, longitude: festival.longitude }
        : resolveKoreaCoordinates(normalizedRegion, festival.address);
    const imageUrl = pickFestivalImage(festival.name, festival.imageUrl) || null;
    const officialUrl = normalizeOfficialUrl(festival.officialUrl) || null;

    await prisma.festival.update({
      where: { id: festival.id },
      data: {
        region: normalizedRegion,
        latitude: coords?.latitude ?? null,
        longitude: coords?.longitude ?? null,
        imageUrl,
        officialUrl,
      },
    });

    for (const source of festival.sources) {
      await prisma.festivalSource.update({
        where: { id: source.id },
        data: {
          url: normalizeSourceUrl(source.url, officialUrl),
        },
      });
    }
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
