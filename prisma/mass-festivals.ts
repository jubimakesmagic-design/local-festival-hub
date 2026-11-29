// prisma/mass-festivals.ts
// 전국 17개 시도 사계절 축제 시딩 데이터 (2026 봄·여름·가을 + 2026 연말 ~ 2027 겨울 시즌)

import { PrismaClient } from "@prisma/client";
import {
  isSpecificSourceUrl,
  normalizeOfficialUrl,
  normalizeRegion,
} from "../src/lib/collectors/quality";
import { parseKoreaDateInput } from "../src/lib/dates";
import { resolveKoreaCoordinates } from "../src/lib/korea-coords";
import { calculateTrustScore } from "../src/lib/trust-score";

interface ProgramInput {
  name: string;
  time: string;
  content: string;
}

interface FestivalInput {
  name: string;
  description: string;
  region: string;
  address: string;
  startDate: string;
  endDate: string;
  category: "FOOD" | "NATURE" | "CULTURE" | "ART" | "MUSIC" | "OTHER";
  officialUrl: string;
  hasParking: boolean;
  hasShuttle: boolean;
  isPetFriendly: boolean;
  isChildFriendly: boolean;
  programs?: ProgramInput[];
}

// ── 봄 축제 데이터 ──
const springFestivals: FestivalInput[] = [
  {"name":"광양 매화축제","description":"전남 광양 매화마을 일원에서 열리는 봄의 첫 꽃 축제. 섬진강변의 하얀 매화꽃이 만개하며 매실 체험과 지역 먹거리를 즐길 수 있습니다.","region":"전남 광양시","address":"전라남도 광양시 다압면 매화마을 일원","startDate":"2026-03-13","endDate":"2026-03-22","category":"NATURE","officialUrl":"https://gwangyang.go.kr/tour","hasParking":true,"hasShuttle":true,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"구례 산수유꽃축제","description":"지리산 자락 구례군에서 열리는 노란 산수유꽃의 향연. 산수유 시식 체험, 전통 차 시음, 온천 관광과 연계한 힐링 여행이 가능합니다.","region":"전남 구례군","address":"전라남도 구례군 산동면 지리산온천 관광지 일원","startDate":"2026-03-14","endDate":"2026-03-22","category":"NATURE","officialUrl":"https://sansuyu.go.kr","hasParking":true,"hasShuttle":true,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"제주 들불축제","description":"제주도 새별오름에서 봄을 맞이하며 열리는 불의 축제. 오름 미디어 라이팅과 새 봄을 기원하는 전통 문화 행사가 펼쳐집니다.","region":"제주 제주시","address":"제주특별자치도 제주시 애월읍 봉성리 새별오름","startDate":"2026-03-09","endDate":"2026-03-14","category":"CULTURE","officialUrl":"https://www.visitjeju.net","hasParking":true,"hasShuttle":true,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"에버랜드 튤립축제","description":"용인 에버랜드에서 100만 송이 이상의 튤립이 장관을 이루는 대규모 봄꽃 축제. 다양한 테마 정원과 놀이기구를 함께 즐길 수 있습니다.","region":"경기 용인시","address":"경기도 용인시 처인구 포곡읍 에버랜드로 199","startDate":"2026-03-20","endDate":"2026-04-30","category":"NATURE","officialUrl":"https://www.everland.com","hasParking":true,"hasShuttle":true,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"논산 딸기축제","description":"충남 논산의 대표 특산물 딸기를 주제로 한 체험형 축제. 딸기 수확 체험, 시식, 딸기잼 만들기 등 프로그램이 풍성합니다.","region":"충남 논산시","address":"충청남도 논산시 부적면 논산시민가족공원 일원","startDate":"2026-03-26","endDate":"2026-03-29","category":"FOOD","officialUrl":"https://www.nonsan.go.kr","hasParking":true,"hasShuttle":false,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"화개장터 벚꽃축제","description":"경남 하동군 화개면의 십리벚꽃길에서 열리는 봄 축제. 섬진강변 벚꽃 터널 산책과 봄나물 장터를 즐길 수 있습니다.","region":"경남 하동군","address":"경상남도 하동군 화개면 쌍계로 일원","startDate":"2026-03-27","endDate":"2026-03-29","category":"NATURE","officialUrl":"https://www.hadong.go.kr","hasParking":true,"hasShuttle":true,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"태안 세계튤립꽃박람회","description":"세계 5대 튤립 축제로 불리는 대규모 봄꽃 박람회. 수백만 송이의 튤립이 코리아플라워파크를 수놓으며 야간 빛 축제도 운영됩니다.","region":"충남 태안군","address":"충청남도 태안군 남면 마검포길 200 코리아플라워파크","startDate":"2026-04-01","endDate":"2026-05-06","category":"NATURE","officialUrl":"https://www.koreaflowerpark.com","hasParking":true,"hasShuttle":false,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"영등포 여의도 봄꽃축제","description":"서울 여의도 윤중로의 상징적인 벚꽃 터널을 즐기는 도심 봄꽃 축제. 한강 배경의 거리 예술, 푸드트럭, 야간 조명 등이 운영됩니다.","region":"서울 영등포구","address":"서울특별시 영등포구 여의서로 일대","startDate":"2026-04-03","endDate":"2026-04-07","category":"NATURE","officialUrl":"https://www.ydp.go.kr","hasParking":false,"hasShuttle":false,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"석촌호수 벚꽃축제","description":"서울 송파구 석촌호수를 둘러싼 벚꽃길과 야경이 어우러지는 도심 봄 축제입니다.","region":"서울 송파구","address":"서울특별시 송파구 잠실로 148 석촌호수","startDate":"2026-04-03","endDate":"2026-04-11","category":"NATURE","officialUrl":"https://www.songpa.go.kr","hasParking":true,"hasShuttle":false,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"강릉 경포벚꽃축제","description":"경포호수와 동해 바다의 절경 속에서 즐기는 벚꽃 축제. 벚꽃 자전거 라이딩, 야간 조명 산책 등이 마련됩니다.","region":"강원 강릉시","address":"강원특별자치도 강릉시 경포로 365 경포대 일원","startDate":"2026-04-04","endDate":"2026-04-11","category":"NATURE","officialUrl":"https://www.visitgangneung.net","hasParking":true,"hasShuttle":true,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"제천 청풍호 벚꽃축제","description":"충북 제천 청풍호반의 아름다운 벚꽃 드라이브 코스를 따라 열리는 봄 축제. 유람선으로 호수와 벚꽃을 동시에 즐길 수 있습니다.","region":"충북 제천시","address":"충청북도 제천시 청풍면 청풍호로 일원","startDate":"2026-04-04","endDate":"2026-04-19","category":"NATURE","officialUrl":"https://www.jecheon.go.kr","hasParking":true,"hasShuttle":false,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"속초 영랑호 벚꽃축제","description":"강원 속초 영랑호 주변의 아름다운 벚꽃길. 설악산 배경과 호수 산책로 따라 만개한 벚꽃이 조화를 이룹니다.","region":"강원 속초시","address":"강원특별자치도 속초시 영랑호 주변 산책로 일원","startDate":"2026-04-11","endDate":"2026-04-12","category":"NATURE","officialUrl":"https://www.sokcho.go.kr","hasParking":true,"hasShuttle":false,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"진도 신비의 바닷길 축제","description":"바다가 갈라지는 자연현상을 기념하는 전남 진도의 봄 축제. 전통 강강술래와 지역 문화 공연이 펼쳐집니다.","region":"전남 진도군","address":"전라남도 진도군 고군면 회동리 일원","startDate":"2026-04-17","endDate":"2026-04-20","category":"CULTURE","officialUrl":"https://www.jindo.go.kr","hasParking":true,"hasShuttle":true,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"부여 세도 유채꽃축제","description":"금강변의 노란 유채꽃과 방울토마토를 함께 즐기는 충남 부여의 봄 축제입니다.","region":"충남 부여군","address":"충청남도 부여군 세도면 금강 황산대교 부근","startDate":"2026-04-17","endDate":"2026-04-19","category":"NATURE","officialUrl":"https://www.buyeo.go.kr","hasParking":true,"hasShuttle":false,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"군포 철쭉축제","description":"경기도 군포시 철쭉동산에서 분홍빛 철쭉이 만개하는 대규모 봄꽃 축제. 가족 체험, 문화 공연, 먹거리 장터가 마련됩니다.","region":"경기 군포시","address":"경기도 군포시 산본동 철쭉동산 일원","startDate":"2026-04-18","endDate":"2026-04-26","category":"NATURE","officialUrl":"https://www.gunpofestival.or.kr","hasParking":true,"hasShuttle":true,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"아침고요수목원 봄꽃 페스타","description":"가평 아침고요수목원에서 튤립, 수선화, 진달래 등 봄꽃이 만개하는 정원 축제입니다.","region":"경기 가평군","address":"경기도 가평군 상면 수목원로 432 아침고요수목원","startDate":"2026-04-18","endDate":"2026-05-25","category":"NATURE","officialUrl":"https://www.morningcalm.co.kr","hasParking":true,"hasShuttle":false,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"고양 국제꽃박람회","description":"경기도 고양시 일산호수공원에서 열리는 대규모 국제 꽃 박람회. 국내외 정원 설계사들의 작품 정원, 꽃 전시 등이 펼쳐집니다.","region":"경기 고양시","address":"경기도 고양시 일산동구 호수로 595 일산호수공원","startDate":"2026-04-24","endDate":"2026-05-10","category":"NATURE","officialUrl":"https://www.flower.or.kr","hasParking":true,"hasShuttle":true,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"부산 낙동강정원 벚꽃축제","description":"부산 사상구 낙동강 정원 일대에서 열리는 벚꽃 터널 축제. 야간 조명 연출과 문화 공연이 함께합니다.","region":"부산 사상구","address":"부산광역시 사상구 낙동대로 1489 낙동강 정원 일원","startDate":"2026-03-27","endDate":"2026-04-12","category":"NATURE","officialUrl":"https://www.sasang.go.kr","hasParking":true,"hasShuttle":false,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"서천 동백꽃 주꾸미 축제","description":"충남 서천에서 동백꽃이 피는 시기에 열리는 제철 주꾸미 축제. 봄철 주꾸미 요리와 동백꽃 포토존을 즐길 수 있습니다.","region":"충남 서천군","address":"충청남도 서천군 서면 마량포구 일원","startDate":"2026-03-21","endDate":"2026-04-05","category":"FOOD","officialUrl":"https://www.seocheon.go.kr","hasParking":true,"hasShuttle":false,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"황매산 철쭉제","description":"경남 합천 황매산의 국내 최대 철쭉 군락지에서 열리는 봄 축제. 해발 1,108m 산정의 분홍빛 철쭉 평원이 장관을 이룹니다.","region":"경남 합천군","address":"경상남도 합천군 가회면 황매산공원길 일원","startDate":"2026-05-01","endDate":"2026-05-10","category":"NATURE","officialUrl":"https://www.hc.go.kr","hasParking":true,"hasShuttle":true,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"대전 유성온천문화축제","description":"천년 온천 도시 대전 유성에서 열리는 대표 봄 축제. 야외 온천 족욕 체험, 온천수 물총 대첩, 이팝나무 꽃길 거리 퍼레이드가 펼쳐집니다.","region":"대전 유성구","address":"대전광역시 유성구 온천로 45 유성온천공원 일원","startDate":"2026-05-08","endDate":"2026-05-10","category":"CULTURE","officialUrl":"https://www.yuseong.go.kr/tour","hasParking":true,"hasShuttle":false,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"대구 약령시 한방문화축제","description":"대구 약전골목에서 열리는 전통 한방문화 축제. 350년 역사의 약령시장에서 한약재 체험, 한방 족욕 등을 즐길 수 있습니다.","region":"대구 중구","address":"대구광역시 중구 남성로 51 약전골목 일원","startDate":"2026-05-07","endDate":"2026-05-10","category":"CULTURE","officialUrl":"https://herbfestival.org","hasParking":true,"hasShuttle":false,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"서울 장미축제","description":"서울 중랑장미공원에서 수만 송이의 장미가 만개하는 도심 장미 축제. 장미터널 산책, 야간 조명, 문화 공연이 함께합니다.","region":"서울 중랑구","address":"서울특별시 중랑구 중랑천 장미공원 일원","startDate":"2026-05-15","endDate":"2026-05-23","category":"NATURE","officialUrl":"http://jnfac.or.kr/rose","hasParking":true,"hasShuttle":false,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"해운대 모래축제","description":"부산 해운대 백사장에서 열리는 이색 모래 조형 축제. 국내외 조각가들의 대형 모래 조각 전시와 해변 문화 공연이 펼쳐집니다.","region":"부산 해운대구","address":"부산광역시 해운대구 해운대해변로 264","startDate":"2026-05-15","endDate":"2026-05-18","category":"ART","officialUrl":"https://www.haeundae.go.kr","hasParking":true,"hasShuttle":false,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"연등회","description":"유네스코 인류무형문화유산에 등재된 한국 대표 전통 문화 축제. 수만 개의 전통등이 서울 종로 거리를 밝히는 연등행렬이 장관입니다.","region":"서울 종로구","address":"서울특별시 종로구 우정국로 55 조계사 및 종로 일대","startDate":"2026-05-08","endDate":"2026-05-25","category":"CULTURE","officialUrl":"https://llf.or.kr","hasParking":false,"hasShuttle":false,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"곡성 세계장미축제","description":"전남 곡성 섬진강기차마을에서 열리는 대규모 장미 축제. 1,004종의 장미와 증기기관차 체험, 레일바이크를 함께 즐길 수 있습니다.","region":"전남 곡성군","address":"전라남도 곡성군 오곡면 기차마을로 232","startDate":"2026-05-22","endDate":"2026-05-31","category":"NATURE","officialUrl":"https://www.gokseong.go.kr/tour","hasParking":true,"hasShuttle":true,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"서울 재즈 페스티벌","description":"서울 올림픽공원에서 열리는 야외 재즈 음악 페스티벌. 세계적 재즈 아티스트와 국내 뮤지션들의 3일간 라이브 공연입니다.","region":"서울 송파구","address":"서울특별시 송파구 올림픽로 424 올림픽공원","startDate":"2026-05-22","endDate":"2026-05-24","category":"MUSIC","officialUrl":"https://seouljazz.co.kr","hasParking":true,"hasShuttle":false,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"춘천마임축제","description":"강원 춘천에서 열리는 국제 마임·거리 예술 축제. 전 세계 마임 아티스트들의 거리 공연과 관객 참여형 프로그램이 펼쳐집니다.","region":"강원 춘천시","address":"강원특별자치도 춘천시 춘천로 112 일원","startDate":"2026-05-24","endDate":"2026-05-31","category":"ART","officialUrl":"https://mimefestival.com","hasParking":true,"hasShuttle":false,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"진주 논개제","description":"경남 진주성에서 열리는 전통 교방문화 축제. 논개의 충절을 기리며 의암별제, 진주검무, 남강 체험 등이 진행됩니다.","region":"경남 진주시","address":"경상남도 진주시 본성동 진주성 일원","startDate":"2026-05-02","endDate":"2026-05-05","category":"CULTURE","officialUrl":"https://www.jinju.go.kr","hasParking":true,"hasShuttle":true,"isPetFriendly":false,"isChildFriendly":true},
];

// ── 여름 축제 데이터 ──
const summerFestivals: FestivalInput[] = [
  {"name":"서천 한산모시문화제","description":"유네스코 인류무형문화유산인 한산모시짜기의 전통을 이어가는 문화 축제. 모시 짜기 시연, 모시 패션쇼, 모시 음식 체험 등이 진행됩니다.","region":"충남 서천군","address":"충청남도 서천군 한산면 한산모시관 일원","startDate":"2026-06-12","endDate":"2026-06-14","category":"CULTURE","officialUrl":"https://hansanmosi.kr","hasParking":true,"hasShuttle":true,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"World DJ Festival","description":"대규모 야외 EDM 페스티벌. 세계적인 DJ들이 출연해 서울랜드 야외 무대에서 화려한 조명과 사운드를 선보입니다.","region":"경기 과천시","address":"경기도 과천시 광명로 181 서울랜드","startDate":"2026-06-13","endDate":"2026-06-14","category":"MUSIC","officialUrl":"https://www.worlddjfestival.com","hasParking":true,"hasShuttle":true,"isPetFriendly":false,"isChildFriendly":false},
  {"name":"Weverse Con Festival","description":"다양한 장르의 K-POP 아티스트가 출연하는 대규모 음악 페스티벌입니다.","region":"서울 송파구","address":"서울특별시 송파구 올림픽로 424 올림픽공원","startDate":"2026-06-06","endDate":"2026-06-07","category":"MUSIC","officialUrl":"https://weverse.io","hasParking":true,"hasShuttle":false,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"서울파크뮤직페스티벌","description":"서울 올림픽공원에서 열리는 피크닉형 음악 축제. 어쿠스틱·인디·팝 장르 아티스트들의 감성적인 라이브 공연입니다.","region":"서울 송파구","address":"서울특별시 송파구 올림픽로 424 올림픽공원 88잔디마당","startDate":"2026-06-20","endDate":"2026-06-21","category":"MUSIC","officialUrl":"https://pmf.co.kr","hasParking":true,"hasShuttle":false,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"대구 치맥페스티벌","description":"대구의 대표 여름 축제. 시원한 맥주와 바삭한 치킨을 야외에서 마음껏 즐기는 미식 축제입니다.","region":"대구 달서구","address":"대구광역시 달서구 공원순환로 36 두류공원","startDate":"2026-07-01","endDate":"2026-07-05","category":"FOOD","officialUrl":"https://www.chimacfestival.com","hasParking":true,"hasShuttle":true,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"부여 서동연꽃축제","description":"백제 궁남지의 아름다운 연꽃을 배경으로 열리는 여름 꽃 축제. 연꽃 감상, 백제 역사문화 체험, 야간 조명 프로그램이 운영됩니다.","region":"충남 부여군","address":"충청남도 부여군 부여읍 서동공원(궁남지) 일원","startDate":"2026-07-03","endDate":"2026-07-05","category":"NATURE","officialUrl":"http://www.lotusfestival.kr","hasParking":true,"hasShuttle":true,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"보령머드축제","description":"대천해수욕장 머드광장에서 열리는 대한민국 대표 여름 해양 체험 축제. 머드 슬라이드, 머드탕, 해변 콘서트가 펼쳐집니다.","region":"충남 보령시","address":"충청남도 보령시 해수욕장10길 5 머드광장 일원","startDate":"2026-07-17","endDate":"2026-08-02","category":"OTHER","officialUrl":"https://www.mudfestival.or.kr","hasParking":true,"hasShuttle":true,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"서울썸머비치","description":"서울 도심 광화문광장이 여름 해변으로 변신하는 도심형 물놀이 축제. 대형 워터슬라이드, 간이 수영장 등이 설치됩니다.","region":"서울 종로구","address":"서울특별시 종로구 세종대로 175 광화문광장","startDate":"2026-07-10","endDate":"2026-08-08","category":"OTHER","officialUrl":"https://festival.seoul.go.kr","hasParking":false,"hasShuttle":false,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"태백 해바라기축제","description":"해발 850m 고원 마을 구와우에서 펼쳐지는 해바라기 꽃밭 축제입니다.","region":"강원 태백시","address":"강원특별자치도 태백시 구와우길 38-20","startDate":"2026-07-17","endDate":"2026-08-17","category":"NATURE","officialUrl":"http://www.sunflowerfestival.co.kr","hasParking":true,"hasShuttle":false,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"워터밤 서울","description":"K-POP, 힙합, EDM 아티스트들의 공연과 대규모 물총 퍼포먼스가 결합된 워터 뮤직 페스티벌입니다.","region":"경기 고양시","address":"경기도 고양시 일산서구 킨텍스로 217-60 KINTEX","startDate":"2026-07-24","endDate":"2026-07-26","category":"MUSIC","officialUrl":"https://www.waterbombfestival.com","hasParking":true,"hasShuttle":true,"isPetFriendly":false,"isChildFriendly":false},
  {"name":"평창 더위사냥축제","description":"강원 평창의 시원한 광천수와 계곡을 테마로 한 여름 피서 축제입니다.","region":"강원 평창군","address":"강원특별자치도 평창군 대화면 땀띠공원 일원","startDate":"2026-07-24","endDate":"2026-08-02","category":"OTHER","officialUrl":"https://summer-hunter.com","hasParking":true,"hasShuttle":false,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"정남진 장흥 물축제","description":"전남 장흥 탐진강의 청정 수자원을 활용한 대규모 물놀이 축제입니다.","region":"전남 장흥군","address":"전라남도 장흥군 탐진강 및 편백숲 우드랜드 일원","startDate":"2026-07-25","endDate":"2026-08-02","category":"OTHER","officialUrl":"https://festival.jangheung.go.kr/festival","hasParking":true,"hasShuttle":true,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"봉화은어축제","description":"경북 봉화군 내성천에서 열리는 은어 잡기 체험 축제. 반두와 맨손으로 은어를 직접 잡고 숯불구이를 즐길 수 있습니다.","region":"경북 봉화군","address":"경상북도 봉화군 봉화읍 내성천 일원","startDate":"2026-07-25","endDate":"2026-08-02","category":"FOOD","officialUrl":"https://www.bhftf.or.kr","hasParking":true,"hasShuttle":false,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"인천 펜타포트 록 페스티벌","description":"인천 송도달빛축제공원에서 열리는 대한민국 대표 록 페스티벌입니다.","region":"인천 연수구","address":"인천광역시 연수구 센트럴로 350 송도달빛축제공원","startDate":"2026-07-31","endDate":"2026-08-02","category":"MUSIC","officialUrl":"https://pentaport.co.kr","hasParking":true,"hasShuttle":true,"isPetFriendly":false,"isChildFriendly":false},
  {"name":"춘천인형극제","description":"강원 춘천에서 열리는 인형극 축제. 국내외 다양한 인형극 공연과 인형 만들기 체험이 진행됩니다.","region":"강원 춘천시","address":"강원특별자치도 춘천시 영서로 3017 춘천인형극장 일원","startDate":"2026-07-31","endDate":"2026-08-09","category":"ART","officialUrl":"https://cocobau.com","hasParking":true,"hasShuttle":false,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"대전 0시 축제","description":"대전역에서 옛 충남도청까지 중앙로 일대를 차 없는 거리로 운영하며 시간여행 퍼레이드, 야시장, K-POP 콘서트를 여는 대표 도심 야간 축제입니다.","region":"대전 중구","address":"대전광역시 중구 중앙로 일원 (대전역~옛 충남도청)","startDate":"2026-08-07","endDate":"2026-08-15","category":"CULTURE","officialUrl":"https://www.djjunggu.go.kr","hasParking":false,"hasShuttle":false,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"부산바다축제","description":"부산 다대포해수욕장에서 열리는 여름 해변 축제. 해변 콘서트, 해양 스포츠 체험, 불꽃놀이 등 다채로운 프로그램이 진행됩니다.","region":"부산 사하구","address":"부산광역시 사하구 몰운대1길 14 다대포해수욕장","startDate":"2026-08-07","endDate":"2026-08-16","category":"OTHER","officialUrl":"https://festivalbusan.com","hasParking":true,"hasShuttle":true,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"통영한산대첩축제","description":"이순신 장군의 한산대첩 승전을 기리는 역사문화 축제. 거북선 재현, 해상 승전 퍼레이드, 불꽃쇼 등이 펼쳐집니다.","region":"경남 통영시","address":"경상남도 통영시 한산대첩광장 일원","startDate":"2026-08-12","endDate":"2026-08-16","category":"CULTURE","officialUrl":"http://www.hansanf.org","hasParking":true,"hasShuttle":true,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"송도맥주축제","description":"인천 송도달빛축제공원에서 열리는 대규모 야외 맥주·음악 페스티벌입니다.","region":"인천 연수구","address":"인천광역시 연수구 센트럴로 350 송도달빛축제공원","startDate":"2026-08-22","endDate":"2026-08-30","category":"FOOD","officialUrl":"https://www.songdobeer.com","hasParking":true,"hasShuttle":false,"isPetFriendly":false,"isChildFriendly":false},
  {"name":"강진 하멜촌 맥주축제","description":"전남 강진에서 하멜 표류기 역사와 수제 맥주, 지역 먹거리가 어우러지는 여름 축제입니다.","region":"전남 강진군","address":"전라남도 강진군 강진종합운동장 일원","startDate":"2026-08-27","endDate":"2026-08-29","category":"FOOD","officialUrl":"https://www.gangjin.go.kr","hasParking":true,"hasShuttle":false,"isPetFriendly":true,"isChildFriendly":true},
];

// ── 가을 및 늦가을(11월 진행·예정 포함) 축제 데이터 ──
const fallFestivals: FestivalInput[] = [
  {"name":"서울세계불꽃축제","description":"여의도 한강공원에서 개최되는 국제 불꽃축제. 각국 연화팀이 참가하여 한강 밤하늘을 화려하게 수놓습니다.","region":"서울 영등포구","address":"서울특별시 영등포구 여의동로 330 여의도한강공원","startDate":"2026-09-26","endDate":"2026-09-26","category":"OTHER","officialUrl":"https://www.hanwhafireworks.com","hasParking":false,"hasShuttle":false,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"평창효석문화제","description":"이효석의 소설 '메밀꽃 필 무렵'의 배경인 봉평면 메밀꽃밭에서 열리는 문학 테마 축제입니다.","region":"강원 평창군","address":"강원특별자치도 평창군 봉평면 이효석길 157","startDate":"2026-09-04","endDate":"2026-09-13","category":"CULTURE","officialUrl":"http://www.hyoseok.com","hasParking":true,"hasShuttle":true,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"무주반딧불축제","description":"청정 자연의 보고 무주에서 열리는 생태 축제. 반딧불이 신비탐사와 낙화놀이를 감상할 수 있습니다.","region":"전북 무주군","address":"전북특별자치도 무주군 무주읍 한풍루로 326-14","startDate":"2026-09-05","endDate":"2026-09-13","category":"NATURE","officialUrl":"http://www.firefly.or.kr","hasParking":true,"hasShuttle":true,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"수원화성문화제","description":"유네스코 세계문화유산 수원화성을 배경으로 정조대왕 능행차와 야간 미디어아트를 선보이는 역사 문화 축제입니다.","region":"경기 수원시","address":"경기도 수원시 팔달구 정조로 825 화성행궁 일원","startDate":"2026-09-26","endDate":"2026-10-03","category":"CULTURE","officialUrl":"https://www.swcf.or.kr","hasParking":true,"hasShuttle":true,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"백제문화제","description":"공주시와 부여군 일원에서 백제의 역사와 문화를 재현하는 대한민국 대표 역사 문화 축제입니다.","region":"충남 공주시","address":"충청남도 공주시 금강신관공원, 공산성 일원","startDate":"2026-10-03","endDate":"2026-10-12","category":"CULTURE","officialUrl":"https://www.baekje.org","hasParking":true,"hasShuttle":true,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"궁중문화축전","description":"서울 5대 궁궐과 종묘에서 열리는 궁중 문화 체험 축제. 궁궐 야간개장, 왕실 문화 재현 공연을 즐깁니다.","region":"서울 종로구","address":"서울특별시 종로구 사직로 161 경복궁 일원","startDate":"2026-10-08","endDate":"2026-10-12","category":"CULTURE","officialUrl":"https://www.kh.or.kr/fest","hasParking":false,"hasShuttle":false,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"안성맞춤남사당바우덕이축제","description":"남사당패의 전통 예술을 계승한 공연 축제. 풍물, 버나, 어름(줄타기) 등 전통 연희 한마당이 펼쳐집니다.","region":"경기 안성시","address":"경기도 안성시 보개면 남사당로 198 안성맞춤랜드","startDate":"2026-10-09","endDate":"2026-10-12","category":"CULTURE","officialUrl":"https://www.anseong.go.kr/festival","hasParking":true,"hasShuttle":true,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"임실N치즈축제","description":"한국 치즈의 발원지 임실에서 열리는 대표 먹거리 축제. 국화꽃 경관과 함께 수제 치즈·피자 체험이 가득합니다.","region":"전북 임실군","address":"전북특별자치도 임실군 성수면 도인2길 50 임실치즈테마파크","startDate":"2026-10-08","endDate":"2026-10-12","category":"FOOD","officialUrl":"https://www.imsilfestival.com","hasParking":true,"hasShuttle":true,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"서울억새축제","description":"도심 속 월드컵공원 하늘공원의 은빛 억새밭과 야간 경관 조명을 감상하는 가을 대표 축제입니다.","region":"서울 마포구","address":"서울특별시 마포구 하늘공원로 95 하늘공원","startDate":"2026-10-17","endDate":"2026-10-23","category":"NATURE","officialUrl":"https://parks.seoul.go.kr","hasParking":true,"hasShuttle":false,"isPetFriendly":false,"isChildFriendly":true},
  {
    "name":"정선 민둥산 은빛억새축제",
    "description":"해발 1,119m 민둥산 능선 80만㎡를 가득 메운 전국 최대 규모 억새 군락지를 산행하며 가을 정취를 만끽하는 자연 축제입니다.",
    "region":"강원 정선군",
    "address":"강원특별자치도 정선군 남면 민둥산로 일원",
    "startDate":"2026-10-02",
    "endDate":"2026-11-15",
    "category":"NATURE",
    "officialUrl":"https://www.jeongseon.go.kr/tour",
    "hasParking":true,
    "hasShuttle":false,
    "isPetFriendly":false,
    "isChildFriendly":false,
    "programs":[
      {"name":"민둥산 억새 능선 완주 인증 산행","time":"09:00 - 16:00","content":"증산초교~발구덕~민둥산 정상 코스 완주 탐방객 기념 배지 증정"},
      {"name":"정선 아리랑 소리 공연 & 토속 장터","time":"11:00 - 17:00","content":"콧등치기 국수, 곤드레밥 등 정선 향토 음식 장터 및 상설 민요 공연"}
    ]
  },
  {"name":"황매산 억새축제","description":"경남 합천 황매산의 광활한 억새 평원에서 열리는 가을 축제. 해발 1,108m 고원의 은빛 억새밭을 산책합니다.","region":"경남 합천군","address":"경상남도 합천군 가회면 황매산공원길 331","startDate":"2026-10-17","endDate":"2026-10-25","category":"NATURE","officialUrl":"https://www.hc.go.kr","hasParking":true,"hasShuttle":true,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"강진만 춤추는 갈대축제","description":"강진만생태공원의 광활한 갈대밭과 철새 도래지를 배경으로 열리는 자연 생태 축제입니다.","region":"전남 강진군","address":"전라남도 강진군 강진읍 생태공원길 47","startDate":"2026-10-24","endDate":"2026-11-01","category":"NATURE","officialUrl":"https://www.gangjin.go.kr","hasParking":true,"hasShuttle":false,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"강경젓갈축제","description":"충남 논산 강경의 전통 발효 젓갈과 상월 고구마를 함께 맛보는 대표 가을 미식 축제입니다.","region":"충남 논산시","address":"충청남도 논산시 강경읍 금강둔치 일원","startDate":"2026-10-15","endDate":"2026-10-18","category":"FOOD","officialUrl":"https://www.nonsan.go.kr","hasParking":true,"hasShuttle":true,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"이천쌀문화축제","description":"이천 햅쌀 수확을 기념하는 전통 농경 문화 축제. 2,000인분 가마솥밥 시식과 무지개 가래떡 만들기를 즐깁니다.","region":"경기 이천시","address":"경기도 이천시 경충대로2697번길 306 이천농업테마공원","startDate":"2026-10-22","endDate":"2026-10-26","category":"FOOD","officialUrl":"https://www.ricefestival.or.kr","hasParking":true,"hasShuttle":true,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"횡성한우축제","description":"섬강 둔치에서 최상급 횡성 한우 구이터와 직거래 장터, 드론 야간 공연을 즐기는 미식 축제입니다.","region":"강원 횡성군","address":"강원특별자치도 횡성군 횡성읍 섬강둔치 일원","startDate":"2026-10-22","endDate":"2026-10-26","category":"FOOD","officialUrl":"https://www.happyhanwoofestival.com","hasParking":true,"hasShuttle":true,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"강릉커피축제","description":"안목해변과 강릉 일원에서 전국 로스터리 카페 시음, 핸드드립 체험, 바리스타 어워드가 열리는 커피 문화 축제입니다.","region":"강원 강릉시","address":"강원특별자치도 강릉시 창해로14번길 20 안목해변 일원","startDate":"2026-10-29","endDate":"2026-11-01","category":"FOOD","officialUrl":"https://www.coffeefestival.net","hasParking":true,"hasShuttle":true,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"광주김치축제","description":"김치의 본고장 광주에서 대통령상 수상 명인의 김치 시연과 김장 담그기 체험을 즐기는 미식 축제입니다.","region":"광주 서구","address":"광주광역시 서구 상무누리로 30 광주광역시청 광장","startDate":"2026-10-30","endDate":"2026-11-02","category":"FOOD","officialUrl":"https://kimchi.gwangju.go.kr","hasParking":true,"hasShuttle":false,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"순창장류축제","description":"고추장의 본고장 순창 전통고추장민속마을에서 장류 명인 시연과 고추장 만들기를 즐기는 축제입니다.","region":"전북 순창군","address":"전북특별자치도 순창군 순창읍 민속마을길 일원","startDate":"2026-10-16","endDate":"2026-10-18","category":"FOOD","officialUrl":"https://sftf.or.kr","hasParking":true,"hasShuttle":false,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"양양송이연어축제","description":"양양 남대천 일원에서 가을 천연 송이버섯과 회귀 연어를 주제로 열리는 특산물 체험 축제입니다.","region":"강원 양양군","address":"강원특별자치도 양양군 양양읍 남대천로 일원","startDate":"2026-10-09","endDate":"2026-10-12","category":"FOOD","officialUrl":"https://www.yycf.or.kr","hasParking":true,"hasShuttle":false,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"보은대추축제","description":"충북 보은의 생대추 직거래 장터와 속리산 가을 단풍 나들이를 함께 즐기는 대표 농특산물 축제입니다.","region":"충북 보은군","address":"충청북도 보은군 보은읍 뱃들공원 일원","startDate":"2026-10-16","endDate":"2026-10-25","category":"FOOD","officialUrl":"https://www.boeunjujube.com","hasParking":true,"hasShuttle":true,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"고창모양성제","description":"전북 고창읍성 성곽 밟기 전통 의식과 야간 성곽 경관 조명이 어우러지는 역사 문화 축제입니다.","region":"전북 고창군","address":"전북특별자치도 고창군 고창읍 모양성로 11","startDate":"2026-10-28","endDate":"2026-11-01","category":"CULTURE","officialUrl":"https://www.gochang.go.kr","hasParking":true,"hasShuttle":true,"isPetFriendly":true,"isChildFriendly":true},
  {
    "name":"부산불꽃축제",
    "description":"광안대교를 배경으로 광안리·이기대·동백섬 3포인트에서 펼쳐지는 국내 최대 해상 멀티미디어 불꽃쇼입니다.",
    "region":"부산 수영구",
    "address":"부산광역시 수영구 광안해변로 219 광안리해수욕장 일원",
    "startDate":"2026-11-14",
    "endDate":"2026-11-14",
    "category":"OTHER",
    "officialUrl":"https://www.bfo.or.kr",
    "hasParking":false,
    "hasShuttle":false,
    "isPetFriendly":false,
    "isChildFriendly":true,
    "programs":[
      {"name":"불꽃 토크쇼 & 시민 사연 프러포즈 불꽃","time":"18:00 - 19:00","content":"사전 선정된 시민 사연 낭독과 맞춤형 테마 불꽃 연출"},
      {"name":"광안대교 25인치 초대형 멀티미디어 불꽃쇼","time":"19:00 - 20:00","content":"나이아가라 폭포 불꽃, 컬러 이과수 연출 및 3포인트 동시 피날레"}
    ]
  },
  {
    "name":"순천만습지 갈대축제",
    "description":"람사르 습지 순천만의 황금빛 갈대 군락과 흑두루미 월동지를 배경으로 생태 탐방과 노을 콘서트를 즐기는 늦가을 축제입니다.",
    "region":"전남 순천시",
    "address":"전라남도 순천시 순천만길 513-25 순천만습지 일원",
    "startDate":"2026-11-06",
    "endDate":"2026-11-15",
    "category":"NATURE",
    "officialUrl":"https://scbay.suncheon.go.kr",
    "hasParking":true,
    "hasShuttle":true,
    "isPetFriendly":false,
    "isChildFriendly":true,
    "programs":[
      {"name":"용산 전망대 황금 갈대 & 낙조 생태 해설 투어","time":"15:30 - 17:30","content":"생태 해설사와 함께 걷는 데크길 탐방 및 순천만 S자 물길 일몰 감상"},
      {"name":"갈대밭 어쿠스틱 선셋 음악회","time":"16:00 - 17:30","content":"습지 잔디광장에서 열리는 무소음 헤드셋·어쿠스틱 자연 친화 공연"}
    ]
  },
  {
    "name":"파주장단콩축제",
    "description":"임진각 광장에서 파주 청정 민통선 장단콩 햇콩 직거래와 꼬마메주 만들기, 순두부·청국장 장터를 운영하는 수도권 대표 늦가을 먹거리 축제입니다.",
    "region":"경기 파주시",
    "address":"경기도 파주시 문산읍 임진각로 148-53 임진각 광장",
    "startDate":"2026-11-20",
    "endDate":"2026-11-22",
    "category":"FOOD",
    "officialUrl":"https://tour.paju.go.kr",
    "hasParking":true,
    "hasShuttle":true,
    "isPetFriendly":true,
    "isChildFriendly":true,
    "programs":[
      {"name":"2026년산 파주 장단콩 농가 직거래 장터","time":"09:30 - 18:00","content":"백태, 서리태, 쥐눈이콩 등 생산 이력이 검증된 햇콩 산지 직판"},
      {"name":"전통 꼬마메주 빚기 & 가마솥 순두부 무료 시식","time":"11:00 / 14:00","content":"온 가족이 절구로 삶은 콩을 찧어 메주를 빚고 갓 만든 따뜻한 순두부 시식"}
    ]
  },
  {
    "name":"최남단 방어축제",
    "description":"마라도·가파도 거센 물살에서 잡은 겨울 제철 대방어를 모슬포항 현장에서 맛보고 방어 맨손잡기, 해녀 노래자랑을 즐기는 제주 대표 수산 축제입니다.",
    "region":"제주 서귀포시",
    "address":"제주특별자치도 서귀포시 대정읍 최남단해안로 120 모슬포항 일원",
    "startDate":"2026-11-26",
    "endDate":"2026-11-29",
    "category":"FOOD",
    "officialUrl":"https://www.visitjeju.net",
    "hasParking":true,
    "hasShuttle":false,
    "isPetFriendly":true,
    "isChildFriendly":true,
    "programs":[
      {"name":"대방어 해체 쇼 & 부위별 무료 시식회","time":"13:00 / 16:00","content":"10kg급 특대방어를 현장에서 해체하고 뱃살·사잇살 등 특수 부위를 맛보는 프로그램"},
      {"name":"모슬포항 방어 맨손잡기 & 선상 낚시 체험","time":"11:00 / 14:30","content":"바닷물 풀장 방어 맨손 포획 체험 및 항구 특산물 깜짝 경매"}
    ]
  },
  {"name":"영동난계국악축제","description":"국악의 성지 충북 영동에서 열리는 전통 국악 축제. 가야금, 거문고 등 전통 국악 공연과 악기 제작 체험을 즐깁니다.","region":"충북 영동군","address":"충청북도 영동군 영동읍 영동힐링로 117","startDate":"2026-09-11","endDate":"2026-09-15","category":"MUSIC","officialUrl":"https://www.ydnan-gye.co.kr","hasParking":true,"hasShuttle":true,"isPetFriendly":true,"isChildFriendly":true},
];

// ── 2026 연말 ~ 2027 겨울 시즌 축제 데이터 (현재 시점 진행 중 및 예정) ──
const winterFestivals: FestivalInput[] = [
  {
    "name":"포천 허브아일랜드 불빛동화축제",
    "description":"포천 허브아일랜드 산타마을과 라벤더 정원을 수백만 개의 LED 불빛 터널이 동화처럼 채우는 겨울 야간 경관 축제입니다.",
    "region":"경기 포천시",
    "address":"경기도 포천시 신북면 청신로947번길 35 허브아일랜드",
    "startDate":"2026-11-01",
    "endDate":"2027-03-31",
    "category":"ART",
    "officialUrl":"http://www.herbisland.co.kr",
    "hasParking":true,
    "hasShuttle":false,
    "isPetFriendly":true,
    "isChildFriendly":true,
    "programs":[
      {"name":"산타마을 300m 핑크 라이트 터널 점등","time":"17:00 - 22:00","content":"일몰과 동시에 켜지는 산타마을 음악 라이팅 쇼 및 크리스마스 포토존"},
      {"name":"허브 리스 & 아로마 향초 만들기 공방","time":"10:00 - 20:00","content":"따뜻한 실내 온실에서 즐기는 로즈마리 리스 및 허브 족욕 체험"}
    ]
  },
  {
    "name":"청도 프로방스 크리스마스 산타마을 빛축제",
    "description":"경북 청도 프로방스 포토랜드 전역에서 펼쳐지는 남부권 대표 겨울 빛 축제. 산타마을 포토존과 빛의 정원이 매일 밤 점등됩니다.",
    "region":"경북 청도군",
    "address":"경상북도 청도군 화양읍 이슬미로 272-23",
    "startDate":"2026-11-07",
    "endDate":"2027-02-28",
    "category":"ART",
    "officialUrl":"https://www.cheongdo-provence.co.kr",
    "hasParking":true,
    "hasShuttle":false,
    "isPetFriendly":true,
    "isChildFriendly":true,
    "programs":[
      {"name":"일루미네이션 러브 가든 야간 점등","time":"17:00 - 22:00","content":"프로방스 언덕 전체를 수놓는 오색 은하수 조명 산책로"}
    ]
  },
  {
    "name":"제천 의림지 겨울왕국 빛축제",
    "description":"천년 저수지 제천 의림지와 용추폭포 유리전망대 일원을 환상적인 미디어 파사드와 빛 조형물로 밝히는 겨울 야경 축제입니다.",
    "region":"충북 제천시",
    "address":"충청북도 제천시 의림지로 33 의림지 일원",
    "startDate":"2026-11-14",
    "endDate":"2027-02-14",
    "category":"ART",
    "officialUrl":"https://www.jecheon.go.kr",
    "hasParking":true,
    "hasShuttle":false,
    "isPetFriendly":true,
    "isChildFriendly":true
  },
  {
    "name":"부산 광복로 겨울빛 트리축제",
    "description":"부산 원도심 광복로 거리를 따라 초대형 메인 크리스마스트리와 빛 조형물, 주말 캐럴 버스킹이 이어지는 겨울 대표 거리 축제입니다.",
    "region":"부산 중구",
    "address":"부산광역시 중구 광복로 58 광복로 차 없는 거리 일원",
    "startDate":"2026-11-15",
    "endDate":"2027-02-02",
    "category":"ART",
    "officialUrl":"https://www.bsjunggu.go.kr",
    "hasParking":false,
    "hasShuttle":false,
    "isPetFriendly":true,
    "isChildFriendly":true,
    "programs":[
      {"name":"광복로 시티스폿 18m 메인 트리 스노우 쇼","time":"매일 19:00 / 20:00","content":"인공 눈 연출과 함께 펼쳐지는 캐럴 싱어롱 및 거리 조명 쇼"}
    ]
  },
  {
    "name":"해운대 빛축제",
    "description":"부산 해운대해수욕장 백사장과 구남로 광장에서 파도 빛 미디어아트와 대형 조명 조형물을 선보이는 겨울 바다 빛 축제입니다.",
    "region":"부산 해운대구",
    "address":"부산광역시 해운대구 해운대해변로 264 해운대해수욕장·구남로",
    "startDate":"2026-11-28",
    "endDate":"2027-01-31",
    "category":"ART",
    "officialUrl":"https://www.haeundae.go.kr",
    "hasParking":true,
    "hasShuttle":false,
    "isPetFriendly":true,
    "isChildFriendly":true,
    "programs":[
      {"name":"해운대 백사장 미디어아트 파도 물결존","time":"18:00 - 23:00","content":"백사장 위에 푸른 은하수 파도가 치는 프로젝션 맵핑 포토존"}
    ]
  },
  {
    "name":"아침고요수목원 오색별빛정원전",
    "description":"가평 아침고요수목원 10만 평 야외 정원 위에 수백만 개의 LED 별빛이 펼쳐지는 대한민국 대표 겨울 정원 빛 축제입니다.",
    "region":"경기 가평군",
    "address":"경기도 가평군 상면 수목원로 432 아침고요수목원",
    "startDate":"2026-12-04",
    "endDate":"2027-03-14",
    "category":"ART",
    "officialUrl":"https://www.morningcalm.co.kr",
    "hasParking":true,
    "hasShuttle":false,
    "isPetFriendly":false,
    "isChildFriendly":true,
    "programs":[
      {"name":"하경정원·달빛정원 일루미네이션 점등","time":"일몰 시 - 21:00 (토요일 23:00)","content":"수목원 대표 테마 정원을 수놓는 오색 별빛 야간 산책"}
    ]
  },
  {
    "name":"세종 빛축제",
    "description":"세종 금강보행교(이응다리)와 수변공원 일원을 레이저 미디어쇼와 시민 참여형 소망등으로 채우는 겨울 빛 축제입니다.",
    "region":"세종",
    "address":"세종특별자치시 금강보행교(이응다리) 및 남측 광장 일원",
    "startDate":"2026-12-05",
    "endDate":"2027-01-10",
    "category":"ART",
    "officialUrl":"https://www.sejong.go.kr/tour",
    "hasParking":true,
    "hasShuttle":false,
    "isPetFriendly":true,
    "isChildFriendly":true
  },
  {
    "name":"양평 빙송어축제",
    "description":"수도권에서 가까운 양평 수미마을에서 빙어 뜰채 잡기, 송어 맨손 잡기, 눈썰매와 찐빵 만들기를 즐기는 가족 겨울 체험 축제입니다.",
    "region":"경기 양평군",
    "address":"경기도 양평군 단월면 곱다니길 55-2 수미마을",
    "startDate":"2026-12-05",
    "endDate":"2027-03-01",
    "category":"NATURE",
    "officialUrl":"https://winterfestival.kr",
    "hasParking":true,
    "hasShuttle":false,
    "isPetFriendly":false,
    "isChildFriendly":true
  },
  {
    "name":"논산 양촌곶감축제",
    "description":"대둔산 자락 맑은 바람과 햇살로 말린 쫀득한 양촌 곶감 직거래와 곶감 디저트 체험, 메추리 구이 화로 체험이 열리는 겨울 미식 축제입니다.",
    "region":"충남 논산시",
    "address":"충청남도 논산시 양촌면 황산벌로 1055번길 일원",
    "startDate":"2026-12-11",
    "endDate":"2026-12-13",
    "category":"FOOD",
    "officialUrl":"https://www.nonsan.go.kr/gotgam",
    "hasParking":true,
    "hasShuttle":true,
    "isPetFriendly":true,
    "isChildFriendly":true,
    "programs":[
      {"name":"햇양촌곶감 산지 특가 직판장 & 감 깎기 대회","time":"10:00 - 18:00","content":"당도 높은 양촌 햇곶감 시식·직거래 및 방문객 참여 감 깎기 이벤트"},
      {"name":"장작 화로 메추리·군밤 구이 체험존","time":"11:00 - 17:00","content":"따뜻한 참나무 화로에 구워 먹는 겨울 별미 체험"}
    ]
  },
  {
    "name":"서울 빛초롱축제",
    "description":"광화문광장과 청계천 물길을 따라 전통 한지 등(燈)과 현대 미디어아트 조형물이 겨울밤을 밝히는 서울 대표 야간 축제입니다.",
    "region":"서울 종로구",
    "address":"서울특별시 종로구 세종대로 175 광화문광장·청계광장~삼일교",
    "startDate":"2026-12-11",
    "endDate":"2027-01-17",
    "category":"CULTURE",
    "officialUrl":"https://stolantern.com",
    "hasParking":false,
    "hasShuttle":false,
    "isPetFriendly":true,
    "isChildFriendly":true,
    "programs":[
      {"name":"청계천 전통 한지 유등 & 빛 조형물 전시","time":"18:00 - 22:00","content":"청계광장 폭포부터 삼일교까지 이어지는 대형 테마 등불 산책로"},
      {"name":"새해 소망 한지 무드등 DIY 체험 부스","time":"18:00 - 21:30","content":"가족·연인과 함께 만드는 전통 한지 크래프트 체험"}
    ]
  },
  {
    "name":"광화문 마켓",
    "description":"광화문광장 대형 크리스마스트리 아래 100여 개 소상공인 수공예·시즌 소품 부스와 겨울 간식 푸드트럭이 모이는 도심 마켓입니다.",
    "region":"서울 종로구",
    "address":"서울특별시 종로구 세종대로 175 광화문광장",
    "startDate":"2026-12-11",
    "endDate":"2026-12-31",
    "category":"CULTURE",
    "officialUrl":"https://stolantern.com",
    "hasParking":false,
    "hasShuttle":false,
    "isPetFriendly":true,
    "isChildFriendly":true
  },
  {
    "name":"광주 국립아시아문화전당 겨울 빛축전",
    "description":"광주 동구 국립아시아문화전당 하늘마당과 예술극장 야외 광장을 미디어 파사드와 사운드 인터랙티브 조명으로 채우는 겨울 문화예술 축제입니다.",
    "region":"광주 동구",
    "address":"광주광역시 동구 문화전당로 38 국립아시아문화전당",
    "startDate":"2026-12-18",
    "endDate":"2027-01-10",
    "category":"ART",
    "officialUrl":"https://www.acc.go.kr",
    "hasParking":true,
    "hasShuttle":false,
    "isPetFriendly":false,
    "isChildFriendly":true
  },
  {
    "name":"포천 백운계곡 동장군축제",
    "description":"포천 백운계곡의 거대한 얼음기둥을 배경으로 송어·빙어 얼음낚시, 계곡 눈썰매, 전통 팽이치기를 즐기는 겨울 체험 축제입니다.",
    "region":"경기 포천시",
    "address":"경기도 포천시 이동면 포화로 233 백운계곡 국민관광지",
    "startDate":"2026-12-19",
    "endDate":"2027-02-21",
    "category":"NATURE",
    "officialUrl":"https://www.dongjangkun.com",
    "hasParking":true,
    "hasShuttle":false,
    "isPetFriendly":false,
    "isChildFriendly":true
  },
  {
    "name":"강화 양오빙어축제",
    "description":"인천 강화군 청정 저수지 양오지에서 수도권 가족 나들이객이 손쉽게 빙어 얼음낚시와 얼음썰매를 즐길 수 있는 겨울 축제입니다.",
    "region":"인천 강화군",
    "address":"인천광역시 강화군 송해면 전망대로423번길 161",
    "startDate":"2026-12-19",
    "endDate":"2027-02-21",
    "category":"NATURE",
    "officialUrl":"https://www.ganghwa.go.kr/open_content/tour",
    "hasParking":true,
    "hasShuttle":false,
    "isPetFriendly":false,
    "isChildFriendly":true
  },
  {
    "name":"보성차밭 빛축제",
    "description":"한국차문화공원 계단식 녹차밭 능선을 대형 빛의 은하수와 초대형 트리로 장식하는 남도 대표 겨울 야간 축제입니다.",
    "region":"전남 보성군",
    "address":"전라남도 보성군 보성읍 녹차로 775 한국차문화공원 일원",
    "startDate":"2026-12-18",
    "endDate":"2027-01-17",
    "category":"ART",
    "officialUrl":"https://www.boseong.go.kr/tour",
    "hasParking":true,
    "hasShuttle":false,
    "isPetFriendly":true,
    "isChildFriendly":true
  },
  {
    "name":"임실 산타축제",
    "description":"임실치즈테마파크가 대형 크리스마스 산타 마을로 변신해 산타 퍼레이드, 치즈 화덕피자 체험, 눈썰매장을 선보이는 가족 겨울 축제입니다.",
    "region":"전북 임실군",
    "address":"전북특별자치도 임실군 성수면 도인2길 50 임실치즈테마파크",
    "startDate":"2026-12-24",
    "endDate":"2026-12-27",
    "category":"CULTURE",
    "officialUrl":"https://www.imsil.go.kr/tour/index.imsil",
    "hasParking":true,
    "hasShuttle":true,
    "isPetFriendly":true,
    "isChildFriendly":true,
    "programs":[
      {"name":"산타 퍼레이드 & 선물 나눔 경품 이벤트","time":"13:30 / 16:00","content":"유럽풍 테마파크 거리를 행진하는 산타 밴드 퍼레이드"},
      {"name":"임실N치즈 화덕피자 만들기 & 눈썰매장","time":"10:00 - 17:30","content":"갓 구운 모짜렐라 치즈 피자 체험과 어린이 전용 슬로프 운영"}
    ]
  },
  {"name":"정동진 해맞이축제","description":"강릉 정동진 모래시계공원에서 지름 8m 초대형 모래시계 회전식과 새해 카운트다운 불꽃놀이가 펼쳐지는 동해안 대표 해맞이 행사입니다.","region":"강원 강릉시","address":"강원특별자치도 강릉시 강동면 헌화로 990-1 모래시계공원","startDate":"2026-12-31","endDate":"2027-01-01","category":"CULTURE","officialUrl":"https://www.gn.go.kr/tour","hasParking":true,"hasShuttle":false,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"포항 호미곶 한민족해맞이축전","description":"포항 호미곶 해맞이광장 '상생의 손' 위로 떠오르는 새해 첫 일출과 떡국 나눔이 함께하는 해맞이 축제입니다.","region":"경북 포항시","address":"경상북도 포항시 남구 호미곶면 해맞이로 136","startDate":"2026-12-31","endDate":"2027-01-01","category":"CULTURE","officialUrl":"https://www.phcf.or.kr","hasParking":true,"hasShuttle":true,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"울산 간절곶 해맞이축제","description":"한반도 육지에서 해가 가장 먼저 떠오르는 울산 간절곶에서 대규모 드론 라이트쇼와 일출 콘서트가 열리는 신년 축제입니다.","region":"울산 울주군","address":"울산광역시 울주군 서생면 간절곶해안길 222","startDate":"2026-12-31","endDate":"2027-01-01","category":"CULTURE","officialUrl":"https://www.ulju.ulsan.kr/tour","hasParking":true,"hasShuttle":true,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"여수 향일암 일출제","description":"다도해 절경을 품은 여수 돌산 향일암에서 제야의 타종과 소원 등 달기, 신년 일출 감상을 즐기는 새해 축제입니다.","region":"전남 여수시","address":"전라남도 여수시 돌산읍 향일암로 60","startDate":"2026-12-31","endDate":"2027-01-01","category":"CULTURE","officialUrl":"https://www.yeosu.go.kr/tour","hasParking":true,"hasShuttle":true,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"제주 성산일출축제","description":"유네스코 세계자연유산 성산일출봉에서 달집태우기와 길트기 퍼레이드, 새해 첫 일출 등반이 펼쳐지는 제주 대표 신년 축제입니다.","region":"제주 서귀포시","address":"제주특별자치도 서귀포시 성산읍 일출로 284-12 성산일출봉 일원","startDate":"2026-12-31","endDate":"2027-01-01","category":"CULTURE","officialUrl":"https://www.sunrisefestival.kr","hasParking":true,"hasShuttle":true,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"대전 맨몸마라톤","description":"새해 첫날 오전 11시 11분 11초에 대전 갑천변 엑스포과학공원 물빛광장을 출발해 신년 각오를 다지는 이색 시민 참여 건강 축제입니다.","region":"대전 유성구","address":"대전광역시 유성구 대덕대로 480 엑스포과학공원 물빛광장","startDate":"2027-01-01","endDate":"2027-01-01","category":"OTHER","officialUrl":"https://www.djmmrun.co.kr","hasParking":true,"hasShuttle":false,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"청양 알프스마을 칠갑산 얼음분수축제","description":"칠갑산 자락 알프스마을의 거대한 얼음분수와 눈조각 성, 얼음 봅슬레이, 군밤 구이를 즐기는 충남 대표 겨울 축제입니다.","region":"충남 청양군","address":"충청남도 청양군 정산면 천장호길 223-35","startDate":"2027-01-01","endDate":"2027-02-14","category":"NATURE","officialUrl":"https://www.alpsvill.com","hasParking":true,"hasShuttle":false,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"평창 송어축제","description":"오대천 두꺼운 얼음 위에서 쫄깃한 평창 송어 얼음낚시와 텐트낚시, 맨손잡기, 구이터를 운영하는 강원 대표 겨울 축제입니다.","region":"강원 평창군","address":"강원특별자치도 평창군 진부면 경강로 3562 오대천 일원","startDate":"2027-01-08","endDate":"2027-02-08","category":"FOOD","officialUrl":"https://www.festival700.or.kr","hasParking":true,"hasShuttle":true,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"홍천강 꽁꽁축제","description":"홍천강 얼음판 위에서 6년근 인삼을 먹인 인삼송어 낚시와 실내 가족 낚시터, 향토 음식점을 운영하는 겨울 축제입니다.","region":"강원 홍천군","address":"강원특별자치도 홍천군 홍천읍 신장대리 85 홍천강 둔치","startDate":"2027-01-08","endDate":"2027-01-24","category":"NATURE","officialUrl":"https://www.hccf.or.kr","hasParking":true,"hasShuttle":true,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"인제 빙어축제","description":"소양강 상류 빙어호의 광활한 은빛 설원과 얼음 벌판에서 무료 빙어 낚시와 눈 조각 마을을 체험하는 원조 겨울 축제입니다.","region":"강원 인제군","address":"강원특별자치도 인제군 남면 부평리 555-2 빙어호 일원","startDate":"2027-01-22","endDate":"2027-01-31","category":"NATURE","officialUrl":"https://www.injefestival.co.kr","hasParking":true,"hasShuttle":true,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"안동 암산얼음축제","description":"영남권 최대 천연 얼음 썰매장인 안동 암산유원지에서 전통 썰매, 빙어낚시, 얼음 빙벽 포토존을 즐기는 겨울 축제입니다.","region":"경북 안동시","address":"경상북도 안동시 남후면 암산1길 59 암산유원지","startDate":"2027-01-16","endDate":"2027-01-24","category":"NATURE","officialUrl":"https://www.andong.go.kr/tour","hasParking":true,"hasShuttle":false,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"대관령 눈꽃축제","description":"대관령 고원의 눈꽃 터널과 초대형 눈조각 공원, 양떼목장 연계 겨울 놀이를 즐기는 전통 설원 축제입니다.","region":"강원 평창군","address":"강원특별자치도 평창군 대관령면 대관령로 135-9 송천 일원","startDate":"2027-02-05","endDate":"2027-02-14","category":"NATURE","officialUrl":"https://www.snowfestival.net","hasParking":true,"hasShuttle":false,"isPetFriendly":false,"isChildFriendly":true},
  {"name":"영덕 대게축제","description":"동해안 강구항 일원에서 속이 꽉 찬 겨울·초봄 제철 영덕 박달대게 시식과 대게 경매, 대게 낚시를 즐기는 대표 수산물 축제입니다.","region":"경북 영덕군","address":"경상북도 영덕군 강구면 영덕대게로 132 삼사해상공원·강구항","startDate":"2027-02-25","endDate":"2027-02-28","category":"FOOD","officialUrl":"https://ydcrabfestival.com","hasParking":true,"hasShuttle":true,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"김해 가야테마파크 겨울 빛축제","description":"경남 김해 가야왕궁과 분성산 일원을 오색 빛 터널과 야간 미디어아트로 수놓는 영남권 대표 겨울 야경 축제입니다.","region":"경남 김해시","address":"경상남도 김해시 가야테마길 161 김해가야테마파크 일원","startDate":"2026-12-05","endDate":"2027-02-28","category":"ART","officialUrl":"https://gaya-park.com","hasParking":true,"hasShuttle":false,"isPetFriendly":false,"isChildFriendly":true,"programs":[{"name":"가야왕궁 일루미네이션 빛의 정원","time":"17:30 - 21:30","content":"왕궁 전각과 정원을 밝히는 대형 LED 조형물 및 야간 포토존"}]},
  {"name":"거제 장승포항 송년불꽃축제","description":"한 해를 마무리하며 경남 거제 장승포항 앞바다 위에서 음악과 어우러진 해상 불꽃쇼와 새해 소망 행사를 즐기는 겨울 해안 축제입니다.","region":"경남 거제시","address":"경상남도 거제시 장승포동 장승포 수변공원 일원","startDate":"2026-12-31","endDate":"2026-12-31","category":"CULTURE","officialUrl":"https://tour.geoje.go.kr","hasParking":true,"hasShuttle":true,"isPetFriendly":true,"isChildFriendly":true,"programs":[{"name":"송년 음악회 & 장승포항 해상 불꽃쇼","time":"19:00 - 20:30","content":"지역 예술단 공연과 바다 위를 수놓는 송년 멀티미디어 불꽃 연출"}]},
  {"name":"전주 남부시장 한옥마을 야시장","description":"전주 한옥마을 인근 남부시장에서 매주 금·토요일 열리는 상설 야시장. 육전, 삼겹살김밥 등 길거리 별미와 청년 공예 마켓이 운영됩니다.","region":"전북 전주시","address":"전북특별자치도 전주시 완산구 풍남문1길 19-3 남부시장","startDate":"2026-01-01","endDate":"2026-12-31","category":"FOOD","officialUrl":"https://tour.jeonju.go.kr","hasParking":true,"hasShuttle":false,"isPetFriendly":true,"isChildFriendly":true},
  {"name":"여수 밤바다 낭만버스킹 페스타","description":"여수 이순신광장과 해양공원 해안 산책로를 따라 아름다운 바다 야경과 거리 음악 공연이 펼쳐지는 상설 야간 문화 프로그램입니다.","region":"전남 여수시","address":"전라남도 여수시 중앙동 이순신광장 및 종포해양공원 일원","startDate":"2026-04-01","endDate":"2026-11-30","category":"MUSIC","officialUrl":"https://www.yeosu.go.kr/tour","hasParking":true,"hasShuttle":false,"isPetFriendly":true,"isChildFriendly":true},
];

const allFestivals: FestivalInput[] = [
  ...springFestivals,
  ...summerFestivals,
  ...fallFestivals,
  ...winterFestivals,
];

const VIEW_COUNTS = [
  42, 78, 114, 156, 189, 212, 245, 289, 64, 98,
  134, 176, 205, 238, 274, 310, 53, 87, 125, 168,
];

export async function seedMassFestivals(prisma: PrismaClient) {
  console.log(`🌍 전국 사계절 축제 시딩 중... (${allFestivals.length}개)`);

  for (let i = 0; i < allFestivals.length; i++) {
    const f = allFestivals[i];
    const views = VIEW_COUNTS[i % VIEW_COUNTS.length];
    const normalizedRegion = normalizeRegion(f.region);
    const officialUrl = normalizeOfficialUrl(f.officialUrl) || null;
    const coords = resolveKoreaCoordinates(normalizedRegion, f.address);
    const startDate = parseKoreaDateInput(f.startDate, false)!;
    const endDate = parseKoreaDateInput(f.endDate, true)!;
    const hasSpecificUrl = isSpecificSourceUrl(officialUrl);
    const trustScore = calculateTrustScore({
      hasOfficialUrl: !!officialUrl,
      sourceTypes: officialUrl ? ["LOCAL_GOV"] : [],
      hasDate: true,
      hasAddress: !!f.address,
      hasParkingOrShuttle: f.hasParking || f.hasShuttle,
      hasUsableSourceUrl: hasSpecificUrl,
      sourceCount: hasSpecificUrl ? 1 : 0,
      hasDescription: !!f.description,
    });

    await prisma.festival.create({
      data: {
        name: f.name,
        description: f.description,
        region: normalizedRegion,
        address: f.address,
        latitude: coords?.latitude ?? null,
        longitude: coords?.longitude ?? null,
        startDate,
        endDate,
        category: f.category,
        officialUrl,
        imageUrl: null,
        hasParking: f.hasParking,
        hasShuttle: f.hasShuttle,
        isPetFriendly: f.isPetFriendly,
        isChildFriendly: f.isChildFriendly,
        congestionStatus: "NORMAL",
        trustScore,
        views,
        status: "VERIFIED",
        sources: officialUrl
          ? {
              create: [
                {
                  name: `${f.name} 공식 안내`,
                  url: officialUrl,
                  type: "LOCAL_GOV",
                },
              ],
            }
          : undefined,
        programs:
          f.programs && f.programs.length > 0
            ? {
                create: f.programs,
              }
            : undefined,
      },
    });
  }

  console.log(`✅ 전국 사계절 축제 ${allFestivals.length}개 시딩 완료!`);
}
