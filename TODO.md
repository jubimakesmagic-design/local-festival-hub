# 동네축제 (local-festival-hub) 완료 현황 및 향후 확장 과제

## ✅ 구현 및 정비 완료 항목

- [x] **공공 API 및 AI 수집기 현행화**
  - 폐기된 TourAPI `KorService1` (`http://`) 엔드포인트를 현행 `KorService2` (`https://apis.data.go.kr/B551011/KorService2/...`) 규격으로 교체 및 병렬 동시성 제한 적용
  - 은퇴한 `gemini-1.5-flash` 모델을 `gemini-2.5-flash` (`GEMINI_MODEL` 오버라이드 지원) 및 `x-goog-api-key` 헤더 방식으로 교체
  - KST(`Asia/Seoul`) 기준 동적 연도·날짜 파싱 적용으로 UTC 서버 환경에서의 날짜 오차 및 거부 버그 해결
- [x] **관리자 인증 및 운영 제어판 완성 (`/admin`)**
  - `ADMIN_PASSWORD` 기반 HMAC 세션 쿠키 로그인/로그아웃 및 운영 환경 미설정 시 자동 잠금 가드 적용
  - Next.js 16 표준 `src/proxy.ts` 보안 헤더 및 `/admin` 캐시 방지 설정
  - `NEEDS_REVIEW` 축제의 공개(`VERIFIED`)·숨김(`REJECTED`) 상태 전환, 신뢰도 점수 조정, 실시간 목록 갱신 구현
- [x] **모바일 GPS '내 주변 축제' 및 상세 지도 연동**
  - `Festival` 모델 `latitude`/`longitude` 마이그레이션 및 전국 17개 시도·시군구 좌표 리졸버 구축
  - Haversine 공식 기반 내 주변 거리 계산·정렬 및 상세 페이지 OpenStreetMap 지도·주소 복사·카카오/네이버 길찾기 연동
- [x] **데이터셋 현행화 및 서버리스 읽기 전용 안전장치**
  - 대전 포함 전국 17개 광역자치단체 전체 커버리지 확보 및 2026 연말 ~ 2027 겨울 시즌 축제 데이터 확충
  - 읽기 전용 파일시스템 배포 환경 자동 감지(`isDatabaseWritable()`)로 런타임 크래시 방지 및 정직한 안내 제공
  - 헬스체크(`GET /api/health`) 및 보호된 배치 수집 라우트(`POST /api/cron/sync`) 추가

---

## 🔭 향후 선택적 확장 과제 (서버리스 영구 쓰기 전환 시)

1. **외부 서버형 데이터베이스 연동 (Turso / libSQL 또는 PostgreSQL)**
   - 현재 로컬·단일 서버(VPS/컨테이너)에서는 `prisma/dev.db`에 제보·승인·자동 수집이 영구 저장됩니다.
   - Vercel 등 무상태 서버리스 플랫폼에서도 온라인 제보와 크롤링 결과를 영구 저장하려면 `@prisma/adapter-libsql`(Turso) 또는 PostgreSQL로 어댑터를 전환하면 됩니다.
2. **네이티브 카카오맵 / 네이버 지도 JS SDK 핀 클러스터링**
   - 현재 좌표 기반 OpenStreetMap 임베드와 카카오/네이버 외부 길찾기를 제공하며, 추후 전국 지도 위 마커 클러스터 뷰가 필요할 때 지도 API 키를 발급받아 확장할 수 있습니다.
3. **제보 스팸 방지 (Rate Limiting)**
   - 공개 트래픽 증가 시 IP 단위 요청 빈도 제한을 추가해 무분별한 자동 제보를 차단할 수 있습니다.
