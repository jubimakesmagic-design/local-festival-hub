# 🎪 동네축제 (local-festival-hub)

> **대한민국 17개 시도 구석구석의 지역 축제, 동네 장터, 계절 문화 행사를 공식 출처 기반으로 한눈에 찾고 제보하는 로컬 축제 허브**

공공데이터(한국관광공사 TourAPI `KorService2`), 지자체 보도자료, 지역 뉴스 RSS, 사용자 제보를 결합하고 **출처 기반 신뢰도 점수(Trust Score)** 와 **관리자 검수 흐름**으로 검증된 축제 정보를 제공합니다.

---

## 🛠️ 기술 스택

- **Framework:** Next.js `16.2.6` (App Router, `src/proxy.ts`), React `19.2.4`, TypeScript
- **Styling:** Tailwind CSS v4, 모바일·시니어 친화 고대비 반응형 UI
- **Database & ORM:** SQLite (`prisma/dev.db`), Prisma ORM `7.8.0` (`@prisma/adapter-better-sqlite3`, `better-sqlite3`)
- **External Integrations (Optional):**
  - 한국관광공사 국문 관광정보 서비스 `KorService2` (`VISIT_KOREA_API_KEY`)
  - Google Gemini `gemini-2.5-flash` 뉴스·보도자료 정형 추출 (`GEMINI_API_KEY`)

---

## ✨ 주요 기능

1. **다차원 검색 & 시니어 친화 필터 (`/`):**
   - 전국 17개 광역자치단체 필터, 개최 월(연말·연초 3개년 자동 오버랩), 방문 기간(`시작일 ~ 종료일`), 분야, 진행 상태, 편의정보(주차·셔틀·반려동물·아이 동반) 필터링
   - 브라우저 GPS 기반 **내 주변 찾기** (Haversine 거리 계산 및 거리순 정렬)
   - 모바일 바텀시트 `<dialog closedby="any">` 필터 및 적용 조건 한눈에 초기화
2. **축제 상세 & 위치 안내 (`/festivals/[id]`):**
   - 시간대별 세부 프로그램 표, 공식 홈페이지·참고 출처 검증 링크, 신뢰도 배지
   - 위경도 기반 OpenStreetMap 임베드 지도 + 주소 복사 + 카카오맵·네이버 지도 바로가기
3. **주민·관계자 축제 제보 (`/submit`):**
   - 네이티브 날짜 선택기, 행정구역 자동완성(`datalist`), 출처 URL 정규화 검증
   - 읽기 전용 서버리스 배포 환경에서는 쓰기 불가 상태를 자동 감지해 정직하게 안내
4. **관리자 대시보드 & 자동 수집 (`/admin`, `/api/cron/sync`, `/api/health`):**
   - `ADMIN_PASSWORD` 기반 만료 시각 서명 HMAC-SHA256 `httpOnly` 세션 쿠키 인증 및 로그인 시도 제한 (운영 환경 미설정 시 자동 잠금)
   - 제보 승인(즉시 좌표 매핑 및 정식 축제 생성)·반려, 축제 공개/검토 필요/숨김 전환, 신뢰도 수동 조정
   - 수동 및 스케줄러(`GET`/`POST /api/cron/sync`) 기반 다중 수집·중복 병합 파이프라인 (수집기별 실시간/폴백/실패 상태 리포트)

---

## 🚀 빠른 시작 (Quick Start)

```bash
# 1. 의존성 설치
npm install

# 2. 환경변수 파일 준비 (기본 SQLite 경로는 자동 설정됨)
cp -n .env.example .env

# 3. 데이터베이스 마이그레이션 및 전국 사계절 축제 시드 적재
npx prisma migrate deploy
npm run db:seed

# 4. 개발 서버 실행 (http://localhost:3000)
npm run dev

# 5. 정적 검사 및 자동화 테스트 실행
npm run lint
npm test
```

---

## 🔐 주요 환경변수 (`.env`)

| 변수명 | 필수 여부 | 설명 |
| :--- | :---: | :--- |
| `DATABASE_URL` | 기본 제공 | 기본값 `file:./prisma/dev.db` (`src/lib/db.ts`에서 상대경로 오차 자동 보정 및 읽기 전용 환경 감지) |
| `ADMIN_PASSWORD` | 운영 필수 | `/admin` 로그인 비밀번호. 로컬 개발에서는 미설정 시 개발 편의 모드로 동작 |
| `CRON_SECRET` | 선택 | `/api/cron/sync` 호출 시 `Authorization: Bearer <secret>` 검증용 |
| `VISIT_KOREA_API_KEY` | 선택 | 공공데이터포털 TourAPI `KorService2` 인증키 (미설정 시 내장 검증 데이터로 폴백) |
| `GEMINI_API_KEY` | 선택 | Google AI Studio API 키 (미설정 시 내장 검증 데이터로 폴백) |
