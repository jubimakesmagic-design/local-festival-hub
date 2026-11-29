# 🎪 동네축제 (local-festival-hub)

> **대한민국 17개 시도 구석구석의 지역 축제, 동네 장터, 계절 문화 행사를 공식 공공데이터 OpenAPI 기반으로 한눈에 찾고 제보하는 로컬 축제 허브**

**English summary:** Local Festival Hub is an open-source Next.js app that aggregates Korean regional festivals from official government OpenAPIs (TourAPI, MOIS Standard Data, KCISA Culture Portal, Lofin365 Budgets, Metro APIs) with cross-source trust scoring, budget/contest/prize extraction, and daily GitHub Actions sync.

[Live demo](https://local-festival-hub.vercel.app) · [Report an issue](https://github.com/jubimakesmagic-design/local-festival-hub/issues) · [Contributing](./CONTRIBUTING.md) · [Security](./SECURITY.md)

---

## 🛠️ 기술 스택 및 공식 공공데이터 연동

- **Framework:** Next.js `16.2.6` (App Router, `src/proxy.ts`), React `19.2.4`, TypeScript
- **Styling:** Tailwind CSS v4 (`@custom-variant dark` + `<meta name="color-scheme">`), 모바일·시니어 친화 고대비 반응형 UI
- **Database & ORM:** SQLite (`prisma/dev.db`, `DELETE` 저널 모드), Prisma ORM `7.8.0` (`@prisma/adapter-better-sqlite3`, `better-sqlite3`)
- **Official Public OpenAPI & Open Data (7종):**
  1. 한국관광공사 국문 관광정보 서비스 2.0 `KorService2` (`searchFestival2` + `detailCommon2`·`detailIntro2`)
  2. 행정안전부·전국 226개 기초지자체 `전국문화축제표준데이터` (`tn_pubr_public_cltur_fstvl_api`)
  3. 한국문화정보원 문화포털 `한눈에보는문화정보조회` (`B553457/cultureinfo/period2`, `serviceTp=B`)
  4. 행정안전부 지방재정365 `행사축제원가회계정보` (`EVFTCT`, 광역 5억↑·기초 3억↑ 공시 사업비 자동 매칭)
  5. 부산광역시 `부산축제정보서비스` (`6260000/FestivalService/getFestivalKr`)
  6. 서울 열린데이터광장 `서울시 문화행사 정보` (`culturalEventInfo`, 선택 키)
  7. 경기데이터드림 `경기도 문화 행사 현황` (`GGCULTUREVENTSTUS`, 선택 키)
- **규모·대회·경품 보강:** 문체부 지정 `문화관광축제`·`명예문화관광축제` 매칭 + 진행·개막 임박 축제의 공식 홈페이지 및 Google News 보도자료 RSS 기반 경품·전국대회·환급 근거 추출

---

## ✨ 주요 기능

1. **다차원 검색 & 시니어 친화 필터 (`/`):**
   - 전국 17개 시도 접두사 필터, 개최 월(3개년 자동 오버랩), 방문 기간, 분야, 진행 상태, 편의정보(주차·셔틀·반려동물·아이 동반)
   - **규모 · 대회 · 경품 필터 & 정렬:** `대형·예산 축제`, `전국대회·경연`, `경품·이벤트 혜택` 필터 및 `규모·대회·경품순`, `공시 예산 큰 순`, GPS 기반 `내 주변 가까운 순` 정렬
   - 모바일 바텀시트 `<dialog closedby="any">` 필터 및 실시간 매칭 건수 표시
2. **축제 상세 & 규모·혜택 근거 안내 (`/festivals/[id]`):**
   - **규모 · 후원 · 전국대회 · 경품 혜택** 전용 카드(지방재정365 공시 총사업비, 문체부 지정, 주최·후원기관, 공식 홈페이지·언론 보도 근거 링크)
   - 시간대별 세부 프로그램 표, 공식 홈페이지·참고 출처 교차 검증, OpenStreetMap 임베드 지도 + 주소 복사 + 카카오맵·네이버 지도 바로가기
3. **주민·관계자 축제 제보 & 관리자 대시보드 (`/submit`, `/admin`, `/api/health`):**
   - `ADMIN_PASSWORD` 기반 HMAC-SHA256 `httpOnly` 세션 쿠키 인증 및 로그인 시도 제한
   - **공식 공공 OpenAPI 연동 현황판**, **최근 동기화 이력(`SyncRun`)**, 출처 배지, 50건 페이지네이션, `검토 대기 일괄 공개`
4. **운영 자동 동기화 (GitHub Actions → Vercel):**
   - `.github/workflows/daily-sync.yml`이 매일 오전 6시(KST) 또는 수동 실행 시 `npm run sync`를 돌려 최신 `prisma/dev.db`를 검증(`DELETE` 저널 모드·최소 공개 건수 확인) 후 `master`에 자동 반영하고 Vercel을 재배포합니다.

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

# 4. 실시간 공공데이터 수집 + 예산·경품 보강 실행
npm run sync

# 5. 개발 서버 실행 (http://localhost:3000)
npm run dev

# 6. 정적 검사 및 자동화 테스트 실행
npm run lint
npm test
```

---

## 🔐 주요 환경변수 (`.env` / GitHub Secrets / Vercel)

| 변수명 | 용도 | 설명 |
| :--- | :---: | :--- |
| `DATABASE_URL` | 기본 제공 | 기본값 `file:./prisma/dev.db` (읽기 전용 서버리스 환경 자동 감지) |
| `DATA_GO_KR_API_KEY` | 실시간 수집 권장 | 공공데이터포털 일반 인증키 **1개**로 TourAPI · 표준데이터 · 문화포털 · 부산축제 4종 동시 활성화 (GitHub Actions Secrets 등록 시 매일 자동 갱신) |
| `ADMIN_PASSWORD` | 운영 `/admin` 필수 | `/admin` 로그인 비밀번호 (운영 미설정 시 공개 화면은 정상 노출, `/admin`만 잠금) |
| `LOFIN365_API_KEY` | 선택 | 지방재정365 OpenAPI 직접 호출 키 (미설정 시 공개 데이터 시트 JSON으로 자동 연동) |
| `SEOUL_OPEN_API_KEY` | 선택 | 서울 열린데이터광장 `culturalEventInfo` 무료 인증키 |
| `GYEONGGI_OPEN_API_KEY` | 선택 | 경기데이터드림 `GGCULTUREVENTSTUS` 무료 인증키 |
| `CRON_SECRET` | 선택 | 쓰기 가능 DB 환경에서 `/api/cron/sync` Bearer 인증용 |
| `GEMINI_API_KEY` | 선택 | Google AI Studio API 키 — 뉴스/고시공고 RSS 보조 추출용 |

---

## Contributing, Security & License

- **Contributing:** See [CONTRIBUTING.md](./CONTRIBUTING.md) before opening an issue or pull request.
- **Security:** Please do not open public issues for sensitive vulnerabilities. See [SECURITY.md](./SECURITY.md).
- **License:** Released under the [MIT License](./LICENSE).
