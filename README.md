# 🎪 동네축제 (local-festival-hub)

> **대한민국 17개 시도 구석구석의 지역 축제, 동네 장터, 계절 문화 행사를 공식 공공데이터 OpenAPI 기반으로 한눈에 찾고 제보하는 로컬 축제 허브**

공식 공공 OpenAPI 6종(한국관광공사 TourAPI `KorService2`, 행정안전부·전국 226개 지자체 `전국문화축제표준데이터`, 한국문화정보원 `문화포털`, `서울 열린데이터광장`, `경기데이터드림`, `부산축제정보서비스`)과 선택적 보도자료·뉴스 보조 수집, 사용자 제보를 결합해 **출처 교차 검증(Trust Score)** 및 **관리자 검수 흐름**으로 검증된 축제 정보를 제공합니다.

---

## 🛠️ 기술 스택

- **Framework:** Next.js `16.2.6` (App Router, `src/proxy.ts`), React `19.2.4`, TypeScript
- **Styling:** Tailwind CSS v4 (`@custom-variant dark` + `<meta name="color-scheme">`), 모바일·시니어 친화 고대비 반응형 UI
- **Database & ORM:** SQLite (`prisma/dev.db`), Prisma ORM `7.8.0` (`@prisma/adapter-better-sqlite3`, `better-sqlite3`)
- **Official Public OpenAPI Collectors (6종):**
  1. 한국관광공사 국문 관광정보 서비스 2.0 `KorService2` (`searchFestival2` 전체 페이지네이션 + `detailCommon2`·`detailIntro2`·`detailInfo2` 세부 프로그램)
  2. 행정안전부·전국 226개 기초지자체 `전국문화축제표준데이터` (`tn_pubr_public_cltur_fstvl_api` 전체 페이지네이션)
  3. 한국문화정보원 문화포털 `한눈에보는문화정보조회` (`B553457/cultureinfo/period2`)
  4. 서울 열린데이터광장 `서울시 문화행사 정보` (`culturalEventInfo` 축제 5개 분류 전체)
  5. 경기데이터드림 `경기도 문화 행사 현황` (`GGCULTUREVENTSTUS`)
  6. 부산광역시 `부산축제정보서비스` (`6260000/FestivalService/getFestivalKr`)
- **Optional Supplementary:** Google Gemini `gemini-2.5-flash` 기반 RSS 보조 추출 (`GEMINI_API_KEY`)

---

## ✨ 주요 기능

1. **다차원 검색 & 시니어 친화 필터 (`/`):**
   - 전국 17개 광역자치단체 접두사 필터, 개최 월(3개년 자동 오버랩), 방문 기간(열린 구간·범위 검색), 분야, 진행 상태, 편의정보(주차·셔틀·반려동물·아이 동반)
   - 브라우저 GPS 기반 **내 주변 찾기** (Haversine 거리 계산 및 거리순 정렬)
   - 모바일 바텀시트 `<dialog closedby="any">` 필터 및 실시간 매칭 건수 표시
2. **축제 상세 & 위치 안내 (`/festivals/[id]`):**
   - 시간대별 세부 프로그램 표, 공식 홈페이지·참고 출처 검증 링크, 신뢰도 배지
   - 위경도 기반 OpenStreetMap 임베드 지도(시군구 중심 좌표 사용 시 대략적 위치 안내 포함) + 주소 복사 + 카카오맵·네이버 지도 바로가기
   - 비동기 세션 1회 조회수 기록(`POST /api/festivals/[id]/view`) 및 관리자 전용 비공개 미리보기
3. **주민·관계자 축제 제보 (`/submit`):**
   - 네이티브 날짜 선택기, 행정구역 자동완성, 출처 URL 검증, 연락처 비공개 고지
   - 읽기 전용 서버리스 배포 환경에서는 쓰기 불가 상태를 자동 감지해 안내
4. **관리자 대시보드 & 실시간 자동 수집 (`/admin`, `/api/cron/sync`, `/api/health`, `npm run sync`):**
   - `ADMIN_PASSWORD` 기반 만료 시각 서명 HMAC-SHA256 `httpOnly` 세션 쿠키 인증 및 로그인 시도 제한
   - **공공 OpenAPI 6종 연동 현황판** 및 **최근 동기화 이력(`SyncRun`)** 조회
   - 제보 승인·반려, 축제 공개/검토 필요/숨김 전환, 신뢰도 수동 조정
   - 스케줄러(`vercel.json` 매일 06:00 KST → `GET`/`POST /api/cron/sync`) 및 CLI(`npm run sync`) 기반 다중 수집·실좌표 업그레이드·세부 프로그램 자동 병합

---

## 🚀 빠른 시작 (Quick Start)

```bash
# 1. 의존성 설치
npm install

# 2. 환경변수 파일 준비 후 공공데이터 API 키 입력
cp -n .env.example .env

# 3. 데이터베이스 마이그레이션 및 초기 시드 적재
npx prisma migrate deploy
npm run db:seed

# 4. 실시간 공공데이터 OpenAPI 수집 실행 (API 키 설정 후)
npm run sync

# 5. 개발 서버 실행 (http://localhost:3000)
npm run dev

# 6. 정적 검사 및 자동화 테스트 실행
npm run lint
npm test
```

---

## 🔐 주요 환경변수 (`.env`)

| 변수명 | 필수 여부 | 설명 |
| :--- | :---: | :--- |
| `DATABASE_URL` | 기본 제공 | 기본값 `file:./prisma/dev.db` (`src/lib/db.ts`에서 상대경로 자동 보정 및 읽기 전용 환경 감지) |
| `ADMIN_PASSWORD` | 운영 필수 | `/admin` 로그인 비밀번호. 로컬 개발에서는 미설정 시 개발 편의 모드로 동작 |
| `CRON_SECRET` | 선택 | `/api/cron/sync` 호출 시 `Authorization: Bearer <secret>` 검증용 (미설정 시 `ADMIN_PASSWORD` 사용) |
| `DATA_GO_KR_API_KEY` | 실시간 수집 권장 | 공공데이터포털 일반 인증키 **1개**로 TourAPI `KorService2` · 전국문화축제표준데이터 · 문화포털 · 부산축제 API 4종 동시 활성화 |
| `SEOUL_OPEN_API_KEY` | 선택 | 서울 열린데이터광장 `culturalEventInfo` 무료 인증키 |
| `GYEONGGI_OPEN_API_KEY` | 선택 | 경기데이터드림 `GGCULTUREVENTSTUS` 무료 인증키 |
| `GEMINI_API_KEY` | 선택 | Google AI Studio API 키 — 지자체·지역 뉴스 RSS 보조 추출용 |
