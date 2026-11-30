## 7. 산출물 목록

단계가 끝날 때 상태를 고친다(합친 요구사항 ID 범위, 날짜).

| 문서 | 위치 | 단계 | 상태 |
| --- | --- | --- | --- |
| 프로젝트 계획서 (SPMP) | `docs/specs/spmp/`, Drive `projects-docs/seren-infra` | 0 계획 | 확정 (2026-11-29, PR #6, main 4e00e48) |
| 요구사항 명세서 (SRS) | `docs/specs/srs/`, Drive 같은 폴더 | 1 요구사항 | 확정 (2026-11-29, PR #10, main e4aae15, DR-1 ~ DR-10·FR-1 ~ FR-49·NFR-1 ~ NFR-18·UC-1 ~ UC-9). 2026-11-30 PR #16에서 STP가 찾은 검증·측정 구멍 10개를 고치고 FR-50, FR-51을 더함. 2026-11-30 kibotos-blog에서 점검 화면 요구사항을 받아 FR-52, FR-53, NFR-19를 더함 |
| 설계 명세서 (SDD) | `docs/specs/sdd/`, Drive 같은 폴더 | 2 설계 | 확정 (2026-11-29, PR #8과 PR #12). 5·7·8은 해당 없음 |
| 테스트 계획서 (STP) | `docs/specs/stp/`, Drive 같은 폴더 | 2 설계 | 확정 (2026-11-30, PR #14, main b2233f8) (2026-11-30 변경. 이전에는 "뼈대만"이었다) |
| 설치 계획서 (SIP) | `docs/specs/sip/`, Drive 같은 폴더 | 4 배포 | 구현 순서 1~5 반영 완료 (2026-11-30. 순서 6 cloud worker와 일부 복구 리허설 확인은 남음) (2026-11-30 변경. 이전에는 "작성 (2026-11-30, 구현 전 계획. 설치 테스트와 호환 확인 결과는 cluster 구축 뒤 채움)"이었다) |
| 유지보수 계획서 (SMP) | `docs/specs/smp/`, Drive 같은 폴더 | 5 유지보수 | 구현 순서 1~5 반영 완료 (2026-11-30. content-backup·velero·ImageUpdater 운영 값 동기화) (2026-11-30 변경. 이전에는 "작성 (2026-11-30, 구현 전 계획. 주기 일부는 협의 전)"이었다) |
| 시스템 아키텍처 그림 | `docs/images/system-architecture.drawio.svg` | 2 설계 (SDD 1이 넣는다) | 있음 (2026-11-29, PR #2. PR #8에서 다시 그림) |
| 스파이크 | `spikes/<name>/` | 2 설계 | SDD 3.4(BuildKit rootless) 실행·반영 완료 (2026-11-30, PR #66). SDD 3.1(control plane fsync 하루 측정)은 진행 중이고 3.2·3.3은 대기 중 (2026-11-30 변경. 이전에는 "SDD 3에 셋을 정했고 아직 안 돌림 (control plane VM이 있어야 한다)"이었다) |
| cluster 설정과 검사 | 폴더 구조는 SDD 2 | 3 구현 | 구현 순서 1~5 완료 (2026-11-30, PR #106까지). bootstrap/, platform/, projects/kibotos-blog/, workers/, tools/rehearsal/, tests/에 구현했다. 순서 6(Stairno·cloud worker)은 대기 중 (2026-11-30 변경. 이전에는 "없음"이었다) |
| 레포 문서 (README, CONTRIBUTING, CLAUDE.md) | 레포 루트 | 레포 문서 | 있음 (2026-11-30, PR #30). README(영어, 구현 전 Status 표)와 CONTRIBUTING의 workflow, pull request, commit, CI 절을 더했다. CONTRIBUTING의 scope와 필수 check는 구현 전이라 계획만 적었다. (2026-11-30 변경. 이전에는 "CONTRIBUTING·CLAUDE.md의 문서 부분만 있음 (2026-11-29, PR #4). README 없음"이었다) |
