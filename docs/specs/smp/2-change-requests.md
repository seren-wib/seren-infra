## 2. 변경 요청

변경은 먼저 고칠 문서부터 고치고, 그 뒤 설정 PR을 낸다. 요구사항이 바뀌면 SRS, 설계가 바뀌면 SDD 12에 날짜 항목을 단 뒤다. 다른 레포에서 옮겨 오는 요구사항은 이 레포 새 번호를 받고 "(날짜 <레포> FR-n에서 옮김)" 한 줄을 단다 (SPMP 8.1). 설정 PR은 SIP 2의 배포 절차를 따른다.

| 변경 종류 | 먼저 고칠 문서 | 절차 |
| --- | --- | --- |
| 프로젝트 더하기 | SDD 4.9 workload contract(새 칸이 필요할 때만). 프로젝트 쪽 값은 그 프로젝트 SDD | SIP 3.10의 순서. 다른 프로젝트 route와 hostname이 겹치지 않는지 운영자가 본다(CI가 암호화된 hostname을 못 본다, SDD 4.3.4) |
| 프로젝트 빼기 | 없음 | Worker route를 떼고 → DNS 레코드를 지우고 → Tunnel ingress 규칙, `PROJECT_BY_HOST`, uptime check에서 뺀 뒤 → `projects/<project>/`를 지우는 PR. prune이 namespace 안 resource를 다 지우므로 PV 데이터가 필요하면 먼저 Velero로 백업한다 (SDD 4.5.2). `HOSTNAME_DENYLIST`에서는 빼지 않는다(git 이력에 그 이름이 다시 들어오지 않게) |
| 운영 도메인 더하기, 바꾸기 | 없음 (값은 레포 밖) | `HOSTNAME_DENYLIST`에 새 이름을 더한다 → Tunnel ingress와 `route-hostnames.sops.yaml` → `cloudflared tunnel route dns` → `PROJECT_BY_HOST`와 Worker route → uptime check 대상. `HOSTNAME_DENYLIST`를 먼저 고치는 것은 이름이 레포에 평문으로 들어가는 PR을 CI가 막게 하려는 것이다 (NFR-3, DR-2, SDD 12.1) |
| 점검 화면 문구, 언어 | 이 레포 SRS FR-52(문구), SDD 7.1(모양) | `workers/maintenance/pages/`의 HTML을 고친 PR. 모든 프로젝트에 같이 나간다. 언어를 더하면 그 언어 파일을 더한다. 배포 job이 `check:maintenance-html`을 돈다 (FR-50, FR-52, SRS 7.1의 2026-11-30 결정). (2026-11-30 변경. 이전에는 먼저 고칠 문서가 "그 프로젝트 SRS의 문구 규칙"이고 고치는 파일이 `workers/maintenance/projects/<project>/`의 HTML이었다) |
| 화면이 아닌 경로 규칙, locale prefix | 그 프로젝트의 contract(경로 규칙, locale 목록. kibotos-blog FR-285, FR-286) | 프로젝트가 낸 `config.json`으로 `workers/maintenance/projects/<project>/config.json`을 바꾼 PR. 단위 테스트에 그 경로를 더한다 (FR-24, FR-53). (2026-11-30 변경. 이전에는 고치는 파일이 같은 폴더의 `config.ts`였다) |
| worker node 더하기 | 없음. 새 provider면 SDD 4.1.1 label 표 | homelab은 SIP 3.5, cloud는 SIP 3.11(시작 조건은 SDD 12.1). join 값은 SMP 3.2. 끝나면 SIP 4.4 |
| worker node 빼기 | 없음 | 그 노드에 `local-path` PV를 쓰는 Pod가 있는지 `kubectl get pv -o wide`로 본다 → 있으면 그 PV에 annotation을 달아 Velero 백업 → 다른 `storage=local-disk` 노드로 되살린다 → `kubectl drain --ignore-daemonsets --delete-emptydir-data` → `kubectl delete node` → 노드에서 `kubeadm reset` → tailnet에서 기기 지우기 → cloud면 VM과 디스크 지우기 (FR-5, SDD 4.1.4). `content=kibotos-blog` 노드면 콘텐츠 폴더를 먼저 옮기고 label을 옮긴다 |
| control plane machine type 바꾸기 | SPMP 4(비용) | 콘솔이나 `gcloud`로 VM 정지 → machine type 변경 → 시작. 디스크와 Tailscale 주소가 그대로라 DNS를 바꾸지 않는다 (FR-6, SDD 4.1.5). 끝나면 STP 8 순서 10의 뒤 절반을 돈다 |
| control plane VM 바꾸기 (디스크가 바뀜) | 없음 | 3.2의 "control plane VM 바꾸기" |
| zone 설정 바꾸기 | SDD 4.3.6 기본값 표 (프로젝트가 필요하면 그 프로젝트 contract) | `cloudflare/zone.yaml` PR → 대시보드에서 값 바꾸기 → CI `zone` 차이 0건 (FR-19) |
| alert 기준값, 보관 기간 | SDD 4.6의 표와 SDD 12 | `platform/monitoring/` PR. `npm run test:rules`가 기준 시간을 시험한다 |
| 새 platform 구성 요소 | SRS(필요하면 FR), SDD 4와 12(버린 안 포함), STP(시험) | 시험 namespace와 수동 sync로 먼저 (SDD 11.2) → `platform/<part>/` PR |
| overlay 단계 2 (사설 LAN + site-to-site VPN) | SPMP 8.2의 미결을 닫는 SPMP 8.1 항목 | 새 cluster를 세우고 Argo CD와 Velero로 옮긴 뒤 hostname 단위로 Tunnel을 넘긴다 (SPMP 8.2). 이 표의 절차가 아니라 새 SIP 절이 된다 |
| 다른 레포에서 요구사항 옮겨 오기 | SRS (새 번호와 옮김 한 줄) | 옮긴 요구사항의 검증을 STP에 행으로 더한다. 원래 레포에는 "(삭제, 날짜, seren-infra FR-n으로 이동)" |
