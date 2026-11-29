# 동네축제 (local-festival-hub) 완료 현황 및 향후 확장 과제

## ✅ 구현 및 정비 완료 항목

- [x] **공식 공공데이터 OpenAPI 6종 실시간 수집 파이프라인 구축 (방안 A)**
  - 한국관광공사 TourAPI `KorService2` 전체 페이지네이션 + `detailCommon2`·`detailIntro2`·`detailInfo2` 세부 프로그램 자동 추출
  - 행정안전부·전국 226개 기초지자체 `전국문화축제표준데이터` (`tn_pubr_public_cltur_fstvl_api`) 전체 페이지네이션 수집기 구축
  - 한국문화정보원 문화포털(`B553457/cultureinfo/period2`), 서울 열린데이터광장(`culturalEventInfo` 축제 5종), 경기데이터드림(`GGCULTUREVENTSTUS`), 부산축제정보서비스(`getFestivalKr`) 수집기 구축
  - 단일 `DATA_GO_KR_API_KEY`로 공공데이터포털 4종 동시 활성화, 교차 병합 시 행사장 실좌표 자동 업그레이드·세부 프로그램 보강·`SyncRun` 실행 이력 DB 저장
  - 키 미설정 시 목업 데이터로 위장하지 않고 `unconfigured` 상태를 정직하게 표시하며 `/admin` 연동 현황판과 CLI(`npm run sync`), `vercel.json` 일일 크론 제공
- [x] **보안 · 개인정보 보호 · 검색 정확성 · 테스트 정비**
  - 제보자 이메일 공개 유출 제거, `CRON_SECRET` 폴백 버그 수정, 서버 만료 검증(`exp`) 세션 토큰 및 로그인 시도 제한 적용
  - 방문 기간 열린 구간 쿼리, 지역 시도 접두사 일치, 비정수 ID HTTP 404 차단, URL 오차단 해제, 세종/좌표 `address` 폴백 수정
  - Next.js 16 `viewport`·`React.cache`·SEO(`robots.ts`, `sitemap.ts`)·`global-error.tsx`, 다크 모드 `color-scheme` 및 표준 스크롤바, DB 보조 인덱스, 단위·통합 테스트 구축

---

## 🔭 향후 선택적 확장 과제 (서버리스 영구 쓰기 전환 시)

1. **외부 서버형 데이터베이스 연동 (Turso / libSQL 또는 PostgreSQL)**
   - 현재 로컬·단일 서버(VPS/컨테이너)에서는 `prisma/dev.db`에 `npm run sync`·`/api/cron/sync`·제보 승인 결과가 영구 저장됩니다.
   - Vercel 서버리스에서도 `vercel.json` 일일 크론과 온라인 제보를 영구 저장하려면 `@prisma/adapter-libsql`(Turso) 또는 PostgreSQL로 어댑터를 전환하면 됩니다.
2. **네이티브 카카오맵 / 네이버 지도 JS SDK 핀 클러스터링**
   - 현재 좌표 기반 OpenStreetMap 임베드와 카카오/네이버 외부 길찾기를 제공하며, 추후 전국 지도 위 마커 클러스터 뷰가 필요할 때 지도 API 키를 발급받아 확장할 수 있습니다.
3. **제보 스팸 방지 (Rate Limiting)**
   - 공개 트래픽 증가 시 IP 단위 요청 빈도 제한을 추가해 무분별한 자동 제보를 차단할 수 있습니다.
