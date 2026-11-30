## 3. 작업과 일정

마감은 정하지 않았다 (8.2). 예상 작업량은 Claude와 함께 하는 작업 세션 수로 적은 추정치이고, 잰 값이 아니다. 단계마다 개발자 확인을 받은 뒤 머지하고 머지는 단계 순서로 한다. SPMP, SRS, SDD 1·12는 작성을 겹쳐 하고, SDD 나머지와 STP, SIP, SMP는 SRS가 머지된 뒤에 쓴다 (8.1). SRS와 SDD가 확정되기 전에는 cluster 설정을 커밋하지 않는다. 구현은 TDD로 한다: 실패하는 검사(manifest 정책 검사, 연결 확인 스크립트 같은 것. 도구는 STP에서 정한다) 커밋 → 설정 커밋 → 정리 커밋 순서다.

| 단계 | 작업 | 산출물 | 예상 작업량 |
| --- | --- | --- | --- |
| 선행 (끝) | 레포 생성, 시스템 아키텍처 그림, 단계 문서 뼈대와 docs-sync | 레포, `docs/images/`, `docs/specs/` | 끝 (2026-11-29) |
| 0 계획 | 범위, 비용, 위험, kibotos-blog에서 옮긴 결정 | SPMP (`docs/specs/spmp/`) | 1세션 |
| 1 요구사항 | 결정들로 요구사항 초안, kibotos-blog에서 옮기는 요구사항 대조, 빈 곳 interview | SRS (`docs/specs/srs/`) | 1~2세션 |
| 2 설계 | 아키텍처, 노드와 네트워크, 방문자 경로, GitOps와 Secret, monitoring, 백업, workload contract, 스파이크 | SDD (`docs/specs/sdd/`), `spikes/<name>/` | 2~3세션 |
| 2 설계 | 테스트 계획, CI | STP (`docs/specs/stp/`) | 1세션 |
| 레포 문서 | README, CONTRIBUTING 나머지 | 레포 루트 문서 | 끝 (2026-11-30, PR #30). 구현 전이라 README의 Quickstart, Star History, 터미널 화면은 빼고 Status 표를 두었다. 구현이 진행되면 같이 고친다 |
| 3 구현 | 아래 구현 순서대로 (TDD) | cluster 설정과 검사 | 순서 1~5 끝 (2026-11-30, PR #106까지, 블로그 운영 전환 완료). 순서 6(Stairno·cloud worker·README 갱신)은 대기 중 (2026-11-30 변경. 이전에는 "8~14세션"이었다) |
| 4 배포 | 블로그 이전, 설치 테스트 | SIP (`docs/specs/sip/`), STP 인수 체크리스트 | 블로그 이전 끝 (2026-11-30). STP 인수 체크리스트·후속 검증 일부 남음 (2026-11-30 변경. 이전에는 "2~3세션"이었다) |
| 5 유지보수 | Kubernetes minor 갱신, 인증서와 Secret 교체, 백업 복구 연습, 노드 추가·제거 | SMP (`docs/specs/smp/`) | 1세션 + 상시 |

구현 순서는 다음과 같다. 문서를 나누지 않고 설정이 들어가는 순서만 정한다.

| 순서 | 묶음 | 이유 | 상태 |
| --- | --- | --- | --- |
| 1 | control plane VM, kubeadm init, homelab worker join, Cilium | 뒤의 것이 전부 cluster 위에서 돈다 | 끝 (2026-11-30, PR #38, #41, #43) |
| 2 | Argo CD, SOPS + age, namespace template | 이 뒤의 설정은 전부 GitOps로 넣는다 | 끝 (2026-11-30, PR #45~#48, #54) |
| 3 | `cloudflared`, Gateway, 점검 Worker, zone 기본 설정 | 방문자 경로가 있어야 workload를 옮길 수 있다 | 끝 (2026-11-30, PR #50, #59, #64, #65, #67, #71, #76, #78, #79) |
| 4 | monitoring, Velero, 콘텐츠 백업 실행 | 첫 workload가 들어가기 전에 장애를 보고 되돌릴 수 있어야 한다 | 끝 (2026-11-30, PR #58, #61, #63, #72, #75, #99, #106) |
| 5 | 블로그 이전 | 첫 workload. 블로그 쪽 image와 contract가 준비된 뒤에 한다 | 끝 (2026-11-30, PR #57, #62, #66, #70, #80, #82, #86~#94, #96, #98, #100, #102, #104, 블로그 운영 hostname 전환 완료) |
| 6 | Stairno, Google Cloud worker VM, AWS EC2 worker node | Stairno는 그 레포가 준비되면, cloud worker는 Pod 자리가 모자랄 때 | 대기 중 (2026-11-30 추가) |

외부 선행 조건 (개발자 계정으로만 할 수 있는 것):

| 조건 | 필요한 단계 | 상태 |
| --- | --- | --- |
| control plane용 Google Cloud 프로젝트와 billing account 연결 | 3 구현 (구현 순서 1) | 끝 (2026-11-30, SIP 3.2의 1). 체험 크레딧이 남은 billing account에 연결했다 |
| control plane VM 만들기 | 3 구현 (구현 순서 1) | 끝 (2026-11-30, SIP 3.2의 4). kibotos-blog의 시험용 VM은 그 프로젝트와 함께 지웠다 (2026-11-29) |
| Tailscale tailnet과 노드 tag | 구현 순서 1 | 끝 (2026-11-30, PR #43). 노드 tag `tag:k8s-node`는 tailnet 정책에 있고(SIP 3.3의 1), control plane VM과 homelab 노드 모두 그 tag로 붙었다 (2026-11-30 변경. 이전에는 "control plane VM이 그 tag로 붙었다(SIP 3.4의 1). homelab 노드는 아직 다른 tag다"였다) |
| Cloudflare zone의 Tunnel·Worker·규칙 권한 | 구현 순서 3 | 끝 (2026-11-30). cluster용 Tunnel, 점검 Worker, 시험 hostname 및 블로그 운영 hostname route를 연결했다 (2026-11-30 변경. 이전에는 "kibotos-blog 스파이크에서 시험용 hostname으로 돌려 봤다. cluster용 Tunnel은 안 함"이었다) |
| Cloud Storage bucket (Velero) | 구현 순서 4 | 끝 (2026-11-30). 백업 전용 Google Cloud 프로젝트(결제 없음)에 bucket과 `velero` service account key를 만들었다(이름은 운영 노트) (2026-11-30 변경. 이전에는 "안 함"이었다) |
| Google Drive OAuth client (콘텐츠 백업) | 구현 순서 4 | 끝 (2026-11-30). 백업 전용 Google Cloud 프로젝트에 External OAuth client(`drive.file`)를 만들고 Production으로 게시해 token을 받았다 (2026-11-30 변경. 이전에는 "안 함"이었다) |
| billing account를 체험에서 유료 계정으로 올리기 | 늦어도 2027-02-13 (control plane 유지, 8.1) | 끝 (2026-11-30, SIP 3.2의 7) |
| AWS 크레딧 잔액과 만료일 확인 | 구현 순서 6 | 끝 (2026-11-30, 콘솔). 활성 크레딧 2개, 남은 금액 119.33달러(사용분 반영 예상 117.70달러), 만료는 둘 다 2027-10-26. 계정은 무료 플랜이고 콘솔 홈은 크레딧이 소진되거나 무료 기간이 끝나면 AWS 서비스 접근이 끝난다고 안내한다. 무료 기간은 2027-04-26까지다(남은 149일). 그래서 EC2에 쓸 수 있는 기한은 크레딧 만료일이 아니라 2027-04-26이다. (2026-11-30 변경. 이전에는 "확인 전"이었다) |
| age 키 쌍 만들기와 cluster 밖 보관 | 구현 순서 2 | 끝 (2026-11-30, PR #46, #54). age 키 쌍을 만들어 `sops-age` Secret으로 넣고, 비밀 키는 cluster 밖 두 곳에 보관했다(위치는 운영 노트) (2026-11-30 변경. 이전에는 "안 함"이었다) |
