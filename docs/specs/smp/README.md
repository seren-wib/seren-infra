# seren-infra 유지보수 계획서 (SMP)

작성일 2026-11-30. cluster를 세운 뒤 하는 일을 적는다: 버전 올리기와 시크릿 교체 같은 정기 작업, 프로젝트·노드·도메인을 더하거나 바꾸는 변경 요청, 노드와 cluster 장애 때의 전환과 운영자 작업, 개인정보가 걸린 사고 때 인프라 쪽 대응이다. 부품이 어떻게 동작하는지는 SDD 4, 실제 환경 확인의 통과 기준은 STP 8이 원본이고, 이 문서는 언제 무엇을 어떤 순서로 하는지를 붙인다. 1절의 주기와 기준은 SDD·SPMP에서 따온 것(출처를 적었다)을 빼면 모두 Claude Opus 5.5가 낸 안이고 개발자와 협의 전이다. 시크릿 교체 주기만 개발자가 맡겨 정했다(SDD 12.1). 큰 것에는 행마다 `(Claude Opus 5.5 제안, 협의 전)`을 달았다. 구현 전에 쓴 계획이라 걸린 시간 같은 잰 값은 없고, 첫 측정은 STP 8 리허설에서 나온다. 이 문서와 SIP가 확정되면 구현(SPMP 3의 3 구현)으로 넘어간다.

Google Docs: https://docs.google.com/document/d/1x8F_uqiihAdnw7PwWtxT0Q7ILgoKpciKZmyBTxsja_M/edit

| 파일 | 내용 | ID |
| --- | --- | --- |
| [1-routine.md](1-routine.md) | 정기 작업 | FR-7, FR-41, NFR-9, NFR-12, NFR-15, NFR-16 |
| [2-change-requests.md](2-change-requests.md) | 변경 요청 | DR-2, FR-5, FR-6, FR-19, FR-24, FR-50, NFR-3 |
| [3-operations.md](3-operations.md) | 운영 절차 | FR-22, FR-32, FR-34, FR-41, FR-46, FR-51, NFR-1, NFR-2, NFR-8, NFR-9, NFR-12, NFR-17, UC-9 |
| [4-breach-response.md](4-breach-response.md) | 개인정보 유출 사고 대응 | DR-2, FR-17, FR-18, FR-22 |
