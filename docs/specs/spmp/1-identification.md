## 1. 프로젝트 식별

seren-infra는 개발자의 프로젝트들(블로그 kibotos-blog, Stairno)을 한 Kubernetes cluster에 올리는 인프라 프로젝트다. upstream Kubernetes를 kubeadm으로 구성하고, Google Cloud 서울 region의 VM 1대가 control plane만 맡는다. workload는 개발자의 집에 있는 homelab 컴퓨터들이 worker node로 Tailscale overlay를 통해 cluster에 붙어 돌리고, scheduler가 서비스를 노드에 동적으로 배치한다. 방문자 요청은 Cloudflare edge에서 Cloudflare Tunnel로 cluster 안의 `cloudflared`까지 들어오고, Google Cloud VM을 거치지 않는다. cluster 설정은 이 레포가 원본이고 Argo CD가 GitOps로 적용하며, Secret은 SOPS + age로 암호화해 레포에 둔다.

| 항목 | 내용 |
| --- | --- |
| 이름 | 레포 `seren-wib/seren-infra` (public). 이 프로젝트가 따로 쓰는 공개 도메인은 없고, 서비스 도메인은 각 workload 프로젝트의 것이다 |
| 개발 | 개발자, Claude |
| 유형 | Kubernetes cluster 인프라 (kubeadm 설정, Kubernetes manifest와 Helm values, GitOps). 외부 연동: Google Cloud (Compute Engine, Cloud Storage), AWS (EC2 worker node 후보), Tailscale, Cloudflare (Tunnel, Workers, zone 설정), GitHub (Actions, GHCR), Google Drive (콘텐츠 백업 대상) |
| 마감 | 정하지 않음 (8.2) |
| 배경 | 아래 표 |

배경:

| 날짜 | 경위 |
| --- | --- |
| 2026-11-28 | kibotos-blog가 Vercel에서 개발자의 노트북 셀프 호스팅으로 옮기기로 정했다. 노트북 서버 OS 설치, 원격 접속, 방화벽을 끝냈다 (kibotos-blog SPMP 3) |
| 2026-11-29 | kibotos-blog 설계 중 Google Cloud VM 노드와 Cloudflare Tunnel 스파이크를 돌렸다. 한 Tunnel에 `cloudflared` 둘을 붙이면 요청이 한쪽으로만 갔다(1,000건 중 1,000건, kibotos-blog SDD 3.4) |
| 2026-11-29 | 블로그만이 아니라 Stairno까지 올릴 공용 인프라가 필요해, 인프라 문서와 설정을 이 레포로 분리했다. 구조를 노드마다 배포 명령을 돌리는 방식에서 Kubernetes cluster(control plane은 Google Cloud, worker는 homelab)로 바꿨다 (8.1) |
| 2026-11-29 | 레포를 public으로 만들고 시스템 아키텍처 그림(`docs/images/system-architecture.drawio.svg`)과 단계 문서 뼈대를 넣었다 |
| 2026-11-29 | kibotos-blog Google Cloud 프로젝트를 지웠다(삭제 대기, 2026-12-29까지 복구 가능). 체험 크레딧은 billing account에 남아 control plane용 새 프로젝트에서 쓴다 |
