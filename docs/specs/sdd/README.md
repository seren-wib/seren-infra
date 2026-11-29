# seren-infra 설계 명세서 (SDD)

작성일 2026-11-29. seren-infra cluster를 어떻게 만드는지 적는다: 아키텍처, 레포 구조, 스파이크, SRS 3의 기능 영역마다 부품 설계와 workload contract, 설정 데이터 모델, 보안, 환경과 시크릿, 배포, 설계 근거. 클래스·모듈과 API는 해당 없고, 화면은 점검 화면 하나다(2026-11-30 변경. 이전에는 "클래스·모듈, 화면, API는 해당 없다"였다). 코드는 이 문서를 따른다. 둘이 어긋나면 같은 PR에서 한쪽을 고친다. 이 문서와 STP가 확정되면 구현으로 넘어간다.

Google Docs: https://docs.google.com/document/d/1EvInOu4HD53x1tSdN-zT_yDj-tyvDaHgY4Oyq5Satsk/edit

| 파일 | 내용 | ID |
| --- | --- | --- |
| [1-architecture.md](1-architecture.md) | 아키텍처 | FR-1 ~ FR-53, NFR, DR |
| [2-directories.md](2-directories.md) | 디렉터리 구조 | |
| [3-spikes.md](3-spikes.md) | 스파이크 | FR-17, FR-22, NFR-14, NFR-26 |
| [4-components/](4-components/README.md) | 컴포넌트 설계 | FR-1 ~ FR-53, NFR-19, NFR-26 |
| [5-modules/](5-modules/README.md) | 클래스·모듈 명세 | |
| [6-data-model.md](6-data-model.md) | 데이터 모델 | DR-2 ~ DR-10 |
| [7-screens.md](7-screens.md) | 화면 설계: 점검 화면 SCR-01 (2026-11-30 추가) | FR-22, FR-50, FR-52, FR-53 |
| [8-api.md](8-api.md) | API 설계 규칙 | |
| [9-security.md](9-security.md) | 보안과 개인정보 | DR-2, DR-3, NFR-1 ~ NFR-5, NFR-20 ~ NFR-26 |
| [10-environment.md](10-environment.md) | 환경과 시크릿 | DR-2, DR-3, FR-15, FR-20, FR-21, FR-30, NFR-3, NFR-16 |
| [11-deployment.md](11-deployment.md) | 배포 | |
| [12-rationale.md](12-rationale.md) | 설계 근거 | FR, NFR, DR |
