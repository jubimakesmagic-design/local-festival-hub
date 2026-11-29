import { normalizeRegion } from "./collectors/quality";

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

const PROVINCE_CENTERS: Record<string, GeoPoint> = {
  서울: { latitude: 37.5665, longitude: 126.978 },
  부산: { latitude: 35.1796, longitude: 129.0756 },
  대구: { latitude: 35.8714, longitude: 128.6014 },
  인천: { latitude: 37.4563, longitude: 126.7052 },
  광주: { latitude: 35.1595, longitude: 126.8526 },
  대전: { latitude: 36.3504, longitude: 127.3845 },
  울산: { latitude: 35.5384, longitude: 129.3114 },
  세종: { latitude: 36.48, longitude: 127.289 },
  경기: { latitude: 37.275, longitude: 127.0094 },
  강원: { latitude: 37.8854, longitude: 127.7298 },
  충북: { latitude: 36.6357, longitude: 127.4912 },
  충남: { latitude: 36.6588, longitude: 126.6728 },
  전북: { latitude: 35.8204, longitude: 127.1088 },
  전남: { latitude: 34.8161, longitude: 126.4629 },
  경북: { latitude: 36.576, longitude: 128.5056 },
  경남: { latitude: 35.2383, longitude: 128.6922 },
  제주: { latitude: 33.4996, longitude: 126.5312 },
};

const REGION_COORDS: Record<string, GeoPoint> = {
  // 서울 (25개 자치구 전체)
  "서울 종로구": { latitude: 37.573, longitude: 126.9794 },
  "서울 중구": { latitude: 37.5641, longitude: 126.9979 },
  "서울 용산구": { latitude: 37.5326, longitude: 126.9906 },
  "서울 성동구": { latitude: 37.5633, longitude: 127.0371 },
  "서울 광진구": { latitude: 37.5385, longitude: 127.0823 },
  "서울 동대문구": { latitude: 37.5744, longitude: 127.0396 },
  "서울 중랑구": { latitude: 37.6066, longitude: 127.0927 },
  "서울 성북구": { latitude: 37.5894, longitude: 127.0167 },
  "서울 강북구": { latitude: 37.6396, longitude: 127.0257 },
  "서울 도봉구": { latitude: 37.6688, longitude: 127.0471 },
  "서울 노원구": { latitude: 37.6542, longitude: 127.0568 },
  "서울 은평구": { latitude: 37.6027, longitude: 126.9291 },
  "서울 서대문구": { latitude: 37.5791, longitude: 126.9368 },
  "서울 마포구": { latitude: 37.5663, longitude: 126.9016 },
  "서울 양천구": { latitude: 37.5169, longitude: 126.8664 },
  "서울 강서구": { latitude: 37.5509, longitude: 126.8495 },
  "서울 구로구": { latitude: 37.4954, longitude: 126.8874 },
  "서울 금천구": { latitude: 37.4569, longitude: 126.8955 },
  "서울 영등포구": { latitude: 37.5264, longitude: 126.8963 },
  "서울 동작구": { latitude: 37.5124, longitude: 126.9393 },
  "서울 관악구": { latitude: 37.4784, longitude: 126.9516 },
  "서울 서초구": { latitude: 37.4837, longitude: 127.0324 },
  "서울 강남구": { latitude: 37.5172, longitude: 127.0473 },
  "서울 송파구": { latitude: 37.5145, longitude: 127.1059 },
  "서울 강동구": { latitude: 37.5301, longitude: 127.1238 },

  // 부산
  "부산 중구": { latitude: 35.1062, longitude: 129.0323 },
  "부산 서구": { latitude: 35.0979, longitude: 129.0242 },
  "부산 동구": { latitude: 35.1293, longitude: 129.0455 },
  "부산 영도구": { latitude: 35.0912, longitude: 129.0679 },
  "부산 부산진구": { latitude: 35.1628, longitude: 129.0531 },
  "부산 동래구": { latitude: 35.2048, longitude: 129.0837 },
  "부산 남구": { latitude: 35.1366, longitude: 129.0843 },
  "부산 북구": { latitude: 35.1972, longitude: 128.9903 },
  "부산 해운대구": { latitude: 35.1631, longitude: 129.1636 },
  "부산 사하구": { latitude: 35.1044, longitude: 128.9748 },
  "부산 금정구": { latitude: 35.2431, longitude: 129.0921 },
  "부산 강서구": { latitude: 35.2122, longitude: 128.9806 },
  "부산 연제구": { latitude: 35.1762, longitude: 129.0797 },
  "부산 수영구": { latitude: 35.1456, longitude: 129.1132 },
  "부산 사상구": { latitude: 35.1526, longitude: 128.9913 },
  "부산 기장군": { latitude: 35.2446, longitude: 129.2223 },

  // 대구
  "대구 중구": { latitude: 35.8693, longitude: 128.6062 },
  "대구 동구": { latitude: 35.8868, longitude: 128.6355 },
  "대구 서구": { latitude: 35.8719, longitude: 128.5592 },
  "대구 남구": { latitude: 35.846, longitude: 128.5977 },
  "대구 북구": { latitude: 35.8858, longitude: 128.5829 },
  "대구 수성구": { latitude: 35.8581, longitude: 128.6306 },
  "대구 달서구": { latitude: 35.8299, longitude: 128.5327 },
  "대구 달성군": { latitude: 35.7747, longitude: 128.4314 },
  "대구 군위군": { latitude: 36.2428, longitude: 128.5728 },

  // 인천
  "인천 중구": { latitude: 37.4737, longitude: 126.6215 },
  "인천 동구": { latitude: 37.4738, longitude: 126.6433 },
  "인천 미추홀구": { latitude: 37.4636, longitude: 126.6503 },
  "인천 연수구": { latitude: 37.4102, longitude: 126.6783 },
  "인천 남동구": { latitude: 37.4474, longitude: 126.7315 },
  "인천 부평구": { latitude: 37.507, longitude: 126.7219 },
  "인천 계양구": { latitude: 37.5374, longitude: 126.7378 },
  "인천 서구": { latitude: 37.5455, longitude: 126.676 },
  "인천 강화군": { latitude: 37.7465, longitude: 126.488 },
  "인천 옹진군": { latitude: 37.4466, longitude: 126.6368 },

  // 광주
  "광주 동구": { latitude: 35.1461, longitude: 126.9231 },
  "광주 서구": { latitude: 35.152, longitude: 126.8895 },
  "광주 남구": { latitude: 35.1329, longitude: 126.9025 },
  "광주 북구": { latitude: 35.1743, longitude: 126.9121 },
  "광주 광산구": { latitude: 35.1396, longitude: 126.7937 },

  // 대전
  "대전 동구": { latitude: 36.312, longitude: 127.4549 },
  "대전 중구": { latitude: 36.3256, longitude: 127.4214 },
  "대전 서구": { latitude: 36.3555, longitude: 127.3838 },
  "대전 유성구": { latitude: 36.3622, longitude: 127.3562 },
  "대전 대덕구": { latitude: 36.3467, longitude: 127.4157 },

  // 울산 & 세종
  "울산 중구": { latitude: 35.5694, longitude: 129.3328 },
  "울산 남구": { latitude: 35.5438, longitude: 129.33 },
  "울산 동구": { latitude: 35.5049, longitude: 129.4166 },
  "울산 북구": { latitude: 35.5824, longitude: 129.3613 },
  "울산 울주군": { latitude: 35.5222, longitude: 129.2423 },
  세종: { latitude: 36.48, longitude: 127.289 },

  // 경기 (31개 시군 전체)
  "경기 수원시": { latitude: 37.2636, longitude: 127.0286 },
  "경기 용인시": { latitude: 37.2411, longitude: 127.1776 },
  "경기 고양시": { latitude: 37.6584, longitude: 126.832 },
  "경기 화성시": { latitude: 37.1995, longitude: 126.8313 },
  "경기 성남시": { latitude: 37.4201, longitude: 127.1265 },
  "경기 부천시": { latitude: 37.5034, longitude: 126.766 },
  "경기 남양주시": { latitude: 37.636, longitude: 127.2165 },
  "경기 안산시": { latitude: 37.3219, longitude: 126.8309 },
  "경기 평택시": { latitude: 36.9921, longitude: 127.1129 },
  "경기 안양시": { latitude: 37.3943, longitude: 126.9568 },
  "경기 시흥시": { latitude: 37.38, longitude: 126.803 },
  "경기 파주시": { latitude: 37.7599, longitude: 126.7802 },
  "경기 김포시": { latitude: 37.6152, longitude: 126.7156 },
  "경기 의정부시": { latitude: 37.7381, longitude: 127.0337 },
  "경기 광주시": { latitude: 37.4294, longitude: 127.2551 },
  "경기 하남시": { latitude: 37.5393, longitude: 127.2149 },
  "경기 광명시": { latitude: 37.4786, longitude: 126.8646 },
  "경기 군포시": { latitude: 37.3617, longitude: 126.9352 },
  "경기 양주시": { latitude: 37.7853, longitude: 127.0458 },
  "경기 오산시": { latitude: 37.1498, longitude: 127.0772 },
  "경기 이천시": { latitude: 37.272, longitude: 127.435 },
  "경기 안성시": { latitude: 37.008, longitude: 127.2797 },
  "경기 구리시": { latitude: 37.5943, longitude: 127.1296 },
  "경기 의왕시": { latitude: 37.3449, longitude: 126.9683 },
  "경기 포천시": { latitude: 37.8949, longitude: 127.2003 },
  "경기 양평군": { latitude: 37.4918, longitude: 127.4876 },
  "경기 여주시": { latitude: 37.2983, longitude: 127.6374 },
  "경기 동두천시": { latitude: 37.9035, longitude: 127.0605 },
  "경기 과천시": { latitude: 37.4292, longitude: 126.9876 },
  "경기 가평군": { latitude: 37.8315, longitude: 127.5095 },
  "경기 연천군": { latitude: 38.0966, longitude: 127.075 },

  // 강원
  "강원 춘천시": { latitude: 37.8813, longitude: 127.7298 },
  "강원 원주시": { latitude: 37.3422, longitude: 127.9202 },
  "강원 강릉시": { latitude: 37.7519, longitude: 128.8761 },
  "강원 동해시": { latitude: 37.5247, longitude: 129.1143 },
  "강원 태백시": { latitude: 37.1641, longitude: 128.9856 },
  "강원 속초시": { latitude: 38.207, longitude: 128.5918 },
  "강원 삼척시": { latitude: 37.4499, longitude: 129.1652 },
  "강원 홍천군": { latitude: 37.6972, longitude: 127.8887 },
  "강원 횡성군": { latitude: 37.4918, longitude: 127.985 },
  "강원 영월군": { latitude: 37.1837, longitude: 128.4619 },
  "강원 평창군": { latitude: 37.3708, longitude: 128.3902 },
  "강원 정선군": { latitude: 37.3806, longitude: 128.6608 },
  "강원 철원군": { latitude: 38.1467, longitude: 127.3133 },
  "강원 화천군": { latitude: 38.1062, longitude: 127.7082 },
  "강원 양구군": { latitude: 38.1099, longitude: 127.9899 },
  "강원 인제군": { latitude: 38.0697, longitude: 128.1703 },
  "강원 고성군": { latitude: 38.3806, longitude: 128.4678 },
  "강원 양양군": { latitude: 38.0754, longitude: 128.6189 },

  // 충북
  "충북 청주시": { latitude: 36.6424, longitude: 127.489 },
  "충북 충주시": { latitude: 36.991, longitude: 127.9259 },
  "충북 제천시": { latitude: 37.1326, longitude: 128.191 },
  "충북 보은군": { latitude: 36.4894, longitude: 127.7295 },
  "충북 옥천군": { latitude: 36.3064, longitude: 127.5714 },
  "충북 영동군": { latitude: 36.175, longitude: 127.7834 },
  "충북 증평군": { latitude: 36.7853, longitude: 127.5815 },
  "충북 진천군": { latitude: 36.8554, longitude: 127.4355 },
  "충북 괴산군": { latitude: 36.8153, longitude: 127.7867 },
  "충북 음성군": { latitude: 36.9403, longitude: 127.6905 },
  "충북 단양군": { latitude: 36.9845, longitude: 128.3655 },

  // 충남
  "충남 천안시": { latitude: 36.8151, longitude: 127.1139 },
  "충남 공주시": { latitude: 36.4465, longitude: 127.119 },
  "충남 보령시": { latitude: 36.3334, longitude: 126.6129 },
  "충남 아산시": { latitude: 36.7898, longitude: 127.0018 },
  "충남 서산시": { latitude: 36.7845, longitude: 126.4503 },
  "충남 논산시": { latitude: 36.1872, longitude: 127.0989 },
  "충남 계룡시": { latitude: 36.2744, longitude: 127.2486 },
  "충남 당진시": { latitude: 36.8898, longitude: 126.6459 },
  "충남 금산군": { latitude: 36.1088, longitude: 127.4882 },
  "충남 부여군": { latitude: 36.2757, longitude: 126.9098 },
  "충남 서천군": { latitude: 36.0803, longitude: 126.6914 },
  "충남 청양군": { latitude: 36.4592, longitude: 126.8023 },
  "충남 홍성군": { latitude: 36.6013, longitude: 126.6608 },
  "충남 예산군": { latitude: 36.6826, longitude: 126.8484 },
  "충남 태안군": { latitude: 36.7456, longitude: 126.298 },

  // 전북
  "전북 전주시": { latitude: 35.8242, longitude: 127.148 },
  "전북 군산시": { latitude: 35.9677, longitude: 126.7366 },
  "전북 익산시": { latitude: 35.9483, longitude: 126.9576 },
  "전북 정읍시": { latitude: 35.5699, longitude: 126.856 },
  "전북 남원시": { latitude: 35.4164, longitude: 127.3904 },
  "전북 김제시": { latitude: 35.8036, longitude: 126.8808 },
  "전북 완주군": { latitude: 35.9048, longitude: 127.1621 },
  "전북 진안군": { latitude: 35.7917, longitude: 127.4249 },
  "전북 무주군": { latitude: 36.0068, longitude: 127.6608 },
  "전북 장수군": { latitude: 35.6473, longitude: 127.5214 },
  "전북 임실군": { latitude: 35.6178, longitude: 127.2891 },
  "전북 순창군": { latitude: 35.3744, longitude: 127.1374 },
  "전북 고창군": { latitude: 35.4358, longitude: 126.702 },
  "전북 부안군": { latitude: 35.7317, longitude: 126.7331 },

  // 전남
  "전남 목포시": { latitude: 34.8118, longitude: 126.3922 },
  "전남 여수시": { latitude: 34.7604, longitude: 127.6622 },
  "전남 순천시": { latitude: 34.9506, longitude: 127.4872 },
  "전남 나주시": { latitude: 35.0158, longitude: 126.7108 },
  "전남 광양시": { latitude: 34.9407, longitude: 127.6959 },
  "전남 담양군": { latitude: 35.3211, longitude: 126.9882 },
  "전남 곡성군": { latitude: 35.282, longitude: 127.2919 },
  "전남 구례군": { latitude: 35.2025, longitude: 127.4627 },
  "전남 고흥군": { latitude: 34.6047, longitude: 127.2755 },
  "전남 보성군": { latitude: 34.7715, longitude: 127.08 },
  "전남 화순군": { latitude: 35.0645, longitude: 126.9866 },
  "전남 장흥군": { latitude: 34.6817, longitude: 126.9069 },
  "전남 강진군": { latitude: 34.6421, longitude: 126.7672 },
  "전남 해남군": { latitude: 34.5733, longitude: 126.5989 },
  "전남 영암군": { latitude: 34.8002, longitude: 126.6968 },
  "전남 무안군": { latitude: 34.9905, longitude: 126.4817 },
  "전남 함평군": { latitude: 35.0659, longitude: 126.5165 },
  "전남 영광군": { latitude: 35.2772, longitude: 126.512 },
  "전남 장성군": { latitude: 35.3019, longitude: 126.7848 },
  "전남 완도군": { latitude: 34.3111, longitude: 126.755 },
  "전남 진도군": { latitude: 34.4868, longitude: 126.2635 },
  "전남 신안군": { latitude: 34.8336, longitude: 126.3513 },

  // 경북
  "경북 포항시": { latitude: 36.019, longitude: 129.3435 },
  "경북 경주시": { latitude: 35.8562, longitude: 129.2247 },
  "경북 김천시": { latitude: 36.1398, longitude: 128.1136 },
  "경북 안동시": { latitude: 36.5684, longitude: 128.7294 },
  "경북 구미시": { latitude: 36.1195, longitude: 128.3446 },
  "경북 영주시": { latitude: 36.8057, longitude: 128.624 },
  "경북 영천시": { latitude: 35.9733, longitude: 128.9386 },
  "경북 상주시": { latitude: 36.4109, longitude: 128.1591 },
  "경북 문경시": { latitude: 36.5865, longitude: 128.1867 },
  "경북 경산시": { latitude: 35.8251, longitude: 128.7415 },
  "경북 의성군": { latitude: 36.3527, longitude: 128.697 },
  "경북 청송군": { latitude: 36.4363, longitude: 129.0573 },
  "경북 영양군": { latitude: 36.6667, longitude: 129.1125 },
  "경북 영덕군": { latitude: 36.4151, longitude: 129.3653 },
  "경북 청도군": { latitude: 35.6473, longitude: 128.734 },
  "경북 고령군": { latitude: 35.7262, longitude: 128.2629 },
  "경북 성주군": { latitude: 35.919, longitude: 128.283 },
  "경북 칠곡군": { latitude: 35.9956, longitude: 128.4017 },
  "경북 예천군": { latitude: 36.6577, longitude: 128.4529 },
  "경북 봉화군": { latitude: 36.8931, longitude: 128.7324 },
  "경북 울진군": { latitude: 36.9931, longitude: 129.4005 },
  "경북 울릉군": { latitude: 37.4844, longitude: 130.9057 },

  // 경남
  "경남 창원시": { latitude: 35.228, longitude: 128.6811 },
  "경남 진주시": { latitude: 35.18, longitude: 128.1076 },
  "경남 통영시": { latitude: 34.8544, longitude: 128.4332 },
  "경남 사천시": { latitude: 35.0038, longitude: 128.0642 },
  "경남 김해시": { latitude: 35.2285, longitude: 128.8894 },
  "경남 밀양시": { latitude: 35.5038, longitude: 128.7467 },
  "경남 거제시": { latitude: 34.8806, longitude: 128.6211 },
  "경남 양산시": { latitude: 35.335, longitude: 129.0372 },
  "경남 의령군": { latitude: 35.3222, longitude: 128.2616 },
  "경남 함안군": { latitude: 35.2725, longitude: 128.4066 },
  "경남 창녕군": { latitude: 35.5446, longitude: 128.4923 },
  "경남 고성군": { latitude: 34.9731, longitude: 128.3222 },
  "경남 남해군": { latitude: 34.8377, longitude: 127.8924 },
  "경남 하동군": { latitude: 35.0672, longitude: 127.7513 },
  "경남 산청군": { latitude: 35.4156, longitude: 127.8735 },
  "경남 함양군": { latitude: 35.5205, longitude: 127.7252 },
  "경남 거창군": { latitude: 35.6867, longitude: 127.9095 },
  "경남 합천군": { latitude: 35.5667, longitude: 128.1658 },

  // 제주
  "제주 제주시": { latitude: 33.4996, longitude: 126.5312 },
  "제주 서귀포시": { latitude: 33.2541, longitude: 126.5601 },
};

export function isValidKoreaCoordinate(latitude?: number | null, longitude?: number | null): boolean {
  if (typeof latitude !== "number" || typeof longitude !== "number") return false;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return false;
  return latitude >= 32.5 && latitude <= 39.0 && longitude >= 124.0 && longitude <= 132.0;
}

export function findUniqueRegionByDistrict(district?: string | null): string | null {
  const trimmed = district?.trim();
  if (!trimmed) return null;
  const matches = Object.keys(REGION_COORDS).filter((key) => key.split(" ")[1] === trimmed);
  return matches.length === 1 ? matches[0] : null;
}

export function resolveKoreaCoordinates(
  region?: string | null,
  address?: string | null,
): GeoPoint | null {
  const candidates = [region, address].filter((v): v is string => Boolean(v?.trim()));
  let provinceFallback: GeoPoint | null = null;

  for (const raw of candidates) {
    const normalized = normalizeRegion(raw);
    if (REGION_COORDS[normalized]) {
      return REGION_COORDS[normalized];
    }

    const province = normalized.split(" ")[0];
    if (PROVINCE_CENTERS[province]) {
      // 상세 시군구 키 중 부분 일치 탐색
      const matchedEntry = Object.entries(REGION_COORDS).find(
        ([key]) => key.startsWith(`${province} `) && raw.includes(key.split(" ")[1]),
      );
      if (matchedEntry) {
        return matchedEntry[1];
      }
      // 광역 중심 좌표는 모든 후보에서 시군구 매칭에 실패했을 때만 폴백으로 사용합니다.
      provinceFallback ??= PROVINCE_CENTERS[province];
    }
  }

  return provinceFallback;
}

/**
 * Haversine 공식으로 두 위경도 좌표 사이의 구면 거리(km)를 계산합니다.
 */
export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const earthRadiusKm = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const radLat1 = toRad(lat1);
  const radLat2 = toRad(lat2);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radLat1) * Math.cos(radLat2) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return earthRadiusKm * c;
}
