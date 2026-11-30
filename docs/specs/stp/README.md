# seren-infra 테스트 계획서 (STP)

작성일 2026-11-30. seren-infra의 manifest, Helm chart, 검사 스크립트, 점검 Worker, alert rule, cluster 위 동작을 어떻게 시험하는지 적는다: cluster 없이 도는 단위 테스트, CI runner 안 kind cluster의 통합 테스트, 운영 cluster의 종단 테스트, 실제 외부 서비스로 보는 리허설, CI, 인수 체크리스트. 기준은 SRS의 DR, FR, NFR ID이고 테스트 이름은 그 ID로 시작한다. 설계는 SDD를 따르며, SDD가 바뀌면 바뀐 행만 고친다. 이 문서가 확정되면 SIP와 SMP로 넘어간다.

Google Docs: https://docs.google.com/document/d/16jXyk_p-YMkuNNwNZsP8iUA3nUEAZ-00O_wZGP2QOuY/edit

ID 칸은 그 파일이 인용한 SRS ID다. 전략, CI, 인수 체크리스트는 다른 절의 테스트와 리허설을 다시 가리키므로 비운다.

| 파일 | 내용 | ID |
| --- | --- | --- |
| [1-strategy.md](1-strategy.md) | 테스트 전략, 도구 결정 | |
| [2-unit.md](2-unit.md) | 단위 테스트 | FR-1 ~ FR-4, FR-8 ~ FR-12, FR-14, FR-16 ~ FR-19, FR-21 ~ FR-26, FR-28, FR-30, FR-32, FR-35, FR-39 ~ FR-41, FR-43, FR-45 ~ FR-47, FR-50, FR-52, FR-53, NFR-2 ~ NFR-5, NFR-7, NFR-12 ~ NFR-14, NFR-20 ~ NFR-23, NFR-26, DR-2 ~ DR-4, DR-6 ~ DR-10 |
| [3-integration.md](3-integration.md) | 통합 테스트 (kind) | FR-2, FR-5, FR-7 ~ FR-13, FR-16 ~ FR-18, FR-27 ~ FR-34, NFR-21, NFR-26, DR-1, DR-5, DR-8 |
| [4-screen.md](4-screen.md) | 화면 테스트 (해당 없음) | |
| [5-e2e.md](5-e2e.md) | 종단 테스트 (운영 cluster) | FR-1, FR-3 ~ FR-5, FR-8, FR-14, FR-16, FR-20, FR-22, FR-25, FR-27, FR-30 ~ FR-32, FR-36 ~ FR-39, FR-44, NFR-5, NFR-11, NFR-17, NFR-23, DR-2, DR-5, UC-1 ~ UC-9 |
| [6-scenarios/](6-scenarios/README.md) | 다음 차수 테스트 (해당 없음) | |
| [7-ci.md](7-ci.md) | CI | |
| [8-rehearsal.md](8-rehearsal.md) | 리허설 | FR-6, FR-13 ~ FR-15, FR-17 ~ FR-26, FR-31, FR-32, FR-39 ~ FR-49, FR-51 ~ FR-53, NFR-1, NFR-2, NFR-5 ~ NFR-12, NFR-14 ~ NFR-19, NFR-24, NFR-25, DR-2, UC-5, UC-7 ~ UC-9 |
| [9-acceptance.md](9-acceptance.md) | 인수 체크리스트 | |
