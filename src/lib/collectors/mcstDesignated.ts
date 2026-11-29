// src/lib/collectors/mcstDesignated.ts
// 문화체육관광부 공식 지정 '2026~2027년 문화관광축제(27개)' 및 '명예 문화관광축제' 기준 목록
// 출처: 문화체육관광부 공식 보도자료 (mcst.go.kr)
import { normalizeRegion } from "./quality";

export interface McstDesignationEntry {
  name: string;
  province: string;
  tier: "CULTURAL_TOURISM" | "HONORARY";
  tierLabel: string;
  coreKeywords: string[];
}

const MCST_DESIGNATIONS: McstDesignationEntry[] = [
  // === 2026~2027년 문화관광축제 (27개) ===
  { name: "강릉커피축제", province: "강원", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["강릉커피"] },
  { name: "고령대가야축제", province: "경북", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["대가야"] },
  { name: "광안리어방축제", province: "부산", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["광안리어방", "어방"] },
  { name: "광주김치축제", province: "광주", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["광주김치"] },
  { name: "논산딸기축제", province: "충남", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["논산딸기"] },
  { name: "대구치맥페스티벌", province: "대구", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["치맥"] },
  { name: "동래읍성역사축제", province: "부산", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["동래읍성"] },
  { name: "밀양아리랑대축제", province: "경남", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["밀양아리랑"] },
  { name: "보성다향대축제", province: "전남", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["보성다향", "다향"] },
  { name: "부천국제만화제", province: "경기", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["부천국제만화", "국제만화"] },
  { name: "부평풍물대축제", province: "인천", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["부평풍물"] },
  { name: "부산국제록페스티벌", province: "부산", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["부산국제록", "부산록"] },
  { name: "수원화성문화제", province: "경기", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["수원화성문화"] },
  { name: "순창장류축제", province: "전북", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["순창장류", "장류"] },
  { name: "시흥갯골축제", province: "경기", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["시흥갯골", "갯골"] },
  { name: "세종한글축제", province: "세종", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["세종한글", "세종축제"] },
  { name: "안성맞춤남사당바우덕이축제", province: "경기", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["바우덕이"] },
  { name: "연천구석기축제", province: "경기", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["구석기"] },
  { name: "영암왕인문화축제", province: "전남", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["왕인문화", "왕인"] },
  { name: "울산옹기축제", province: "울산", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["울산옹기", "옹기"] },
  { name: "음성품바축제", province: "충북", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["품바"] },
  { name: "인천펜타포트음악축제", province: "인천", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["펜타포트"] },
  { name: "정선아리랑제", province: "강원", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["정선아리랑"] },
  { name: "철원한탄강얼음트레킹", province: "강원", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["얼음트레킹"] },
  { name: "청송사과축제", province: "경북", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["청송사과"] },
  { name: "평창송어축제", province: "강원", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["평창송어"] },
  { name: "화성뱃놀이축제", province: "경기", tier: "CULTURAL_TOURISM", tierLabel: "문체부 2026~2027 문화관광축제", coreKeywords: ["뱃놀이"] },

  // === 명예 문화관광축제 (10년 이상 누적 우수 대표 축제) ===
  { name: "화천산천어축제", province: "강원", tier: "HONORARY", tierLabel: "문체부 명예 문화관광축제", coreKeywords: ["산천어"] },
  { name: "보령머드축제", province: "충남", tier: "HONORARY", tierLabel: "문체부 명예 문화관광축제", coreKeywords: ["보령머드", "머드"] },
  { name: "진주남강유등축제", province: "경남", tier: "HONORARY", tierLabel: "문체부 명예 문화관광축제", coreKeywords: ["남강유등", "진주유등"] },
  { name: "안동국제탈춤페스티벌", province: "경북", tier: "HONORARY", tierLabel: "문체부 명예 문화관광축제", coreKeywords: ["안동국제탈춤", "안동탈춤"] },
  { name: "김제지평선축제", province: "전북", tier: "HONORARY", tierLabel: "문체부 명예 문화관광축제", coreKeywords: ["지평선"] },
  { name: "무주반딧불축제", province: "전북", tier: "HONORARY", tierLabel: "문체부 명예 문화관광축제", coreKeywords: ["반딧불"] },
  { name: "서산해미읍성축제", province: "충남", tier: "HONORARY", tierLabel: "문체부 명예 문화관광축제", coreKeywords: ["해미읍성"] },
  { name: "천안흥타령춤축제", province: "충남", tier: "HONORARY", tierLabel: "문체부 명예 문화관광축제", coreKeywords: ["흥타령"] },
  { name: "영주풍기인삼축제", province: "경북", tier: "HONORARY", tierLabel: "문체부 명예 문화관광축제", coreKeywords: ["풍기인삼"] },
  { name: "포항국제불빛축제", province: "경북", tier: "HONORARY", tierLabel: "문체부 명예 문화관광축제", coreKeywords: ["포항국제불빛", "포항불빛"] },
  { name: "관악강감찬축제", province: "서울", tier: "HONORARY", tierLabel: "문체부 명예 문화관광축제", coreKeywords: ["강감찬"] },
  { name: "대구약령시한방문화축제", province: "대구", tier: "HONORARY", tierLabel: "문체부 명예 문화관광축제", coreKeywords: ["약령시한방"] },
  { name: "소래포구축제", province: "인천", tier: "HONORARY", tierLabel: "문체부 명예 문화관광축제", coreKeywords: ["소래포구"] },
  { name: "광주추억의충장축제", province: "광주", tier: "HONORARY", tierLabel: "문체부 명예 문화관광축제", coreKeywords: ["충장"] },
  { name: "대전효문화뿌리축제", province: "대전", tier: "HONORARY", tierLabel: "문체부 명예 문화관광축제", coreKeywords: ["효문화뿌리"] },
  { name: "춘천마임축제", province: "강원", tier: "HONORARY", tierLabel: "문체부 명예 문화관광축제", coreKeywords: ["춘천마임", "마임"] },
  { name: "영동난계국악축제", province: "충북", tier: "HONORARY", tierLabel: "문체부 명예 문화관광축제", coreKeywords: ["난계국악"] },
  { name: "금산인삼축제", province: "충남", tier: "HONORARY", tierLabel: "문체부 명예 문화관광축제", coreKeywords: ["금산인삼", "세계인삼"] },
  { name: "담양대나무축제", province: "전남", tier: "HONORARY", tierLabel: "문체부 명예 문화관광축제", coreKeywords: ["담양대나무", "대나무"] },
  { name: "문경찻사발축제", province: "경북", tier: "HONORARY", tierLabel: "문체부 명예 문화관광축제", coreKeywords: ["찻사발"] },
  { name: "산청한방약초축제", province: "경남", tier: "HONORARY", tierLabel: "문체부 명예 문화관광축제", coreKeywords: ["산청한방약초", "한방약초"] },
  { name: "탐라문화제", province: "제주", tier: "HONORARY", tierLabel: "문체부 명예 문화관광축제", coreKeywords: ["탐라문화"] },
];

function compactKorean(value: string): string {
  return value.toLowerCase().replace(/[^가-힣a-z0-9]/g, "");
}

export function matchMcstDesignation(
  festivalName: string,
  region: string,
): McstDesignationEntry | null {
  const province = normalizeRegion(region).split(" ")[0];
  const compactName = compactKorean(festivalName);
  if (!compactName) return null;

  for (const entry of MCST_DESIGNATIONS) {
    if (province !== "전국" && entry.province !== province) continue;
    if (entry.coreKeywords.some((kw) => compactName.includes(compactKorean(kw)))) {
      return entry;
    }
  }

  return null;
}

export const MCST_OFFICIAL_LIST_URL =
  "https://www.mcst.go.kr/kor/s_culture/festival/festivalList.jsp";
