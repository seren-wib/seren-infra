## 1. 개요

### 1.1 목적

이 문서는 seren-infra cluster가 해야 하는 일을 정한다. cluster를 만들고 노드를 붙이고 빼는 일, 방문자 요청을 workload까지 보내는 길, 프로젝트 격리, GitOps 적용, monitoring, 백업, 운영 접근이 범위다. 설계(SDD)와 테스트 계획(STP)은 여기 적힌 ID를 근거로 삼는다. 각 workload가 자기 주소에서 무엇을 보여주는지는 그 프로젝트의 SRS가 맡고, 이 문서는 workload가 cluster에 기대는 것만 적는다.

### 1.2 이해관계자

| 역할 | 누구 | 관심사 |
| --- | --- | --- |
| 개발자 | 프로젝트 주인 | 서비스가 특정 컴퓨터에 묶이지 않는 것, homelab 컴퓨터를 더해도 manifest를 고치지 않는 것, 고정 비용이 크레딧 안에 드는 것 |
| Claude | AI 코딩 에이전트. 개발자와 같이 설계하고 쓴다 | 요구사항마다 테스트로 확인할 수 있는 검증 기준 |
| 운영자 | 개발자 | 노드를 붙이고 빼는 것, 장애 alert를 받는 것, 레포와 백업으로 cluster를 다시 세우는 것, 집 밖에서 `kubectl`로 cluster를 보는 것 |
| workload 프로젝트 | kibotos-blog, Stairno | contract(port, health URL, 환경 변수, image tag)를 지키면 namespace, 방문자 경로, Secret, 백업 실행, alert를 받는 것 |
| 방문자 | workload 주소로 들어오는 사람 | 요청이 실패하지 않는 것, 서버가 응답하지 못할 때 점검 화면을 받는 것 |
| Cloudflare | edge, Tunnel, Workers, zone 설정 | Tunnel connector가 cluster 안에서 연결을 유지하는 것, 무료 플랜 한도 |
| Google Cloud | control plane VM, worker VM 후보, Cloud Storage | 체험 크레딧과 청구 |
| AWS | EC2 worker node 후보 | 크레딧과 청구 |
| Tailscale | 노드 사이 overlay와 운영 접근 | Personal 플랜 한도 |
| GitHub | 레포, Actions, GHCR | image를 받아 가는 것, CI |
| Google Drive | 블로그 콘텐츠 백업 대상 | rclone OAuth client |

### 1.3 용어

- **cluster**: kubeadm으로 만든 Kubernetes cluster 하나. 이 레포가 원하는 상태의 원본이다.
- **control plane**: kube-apiserver, etcd, scheduler, controller-manager가 도는 노드. Google Cloud VM 1대다.
- **worker node**: workload Pod가 도는 노드. homelab 컴퓨터, Google Cloud worker VM, AWS EC2 instance가 될 수 있다.
- **homelab 노드**: 개발자의 집에 있는 컴퓨터로 된 worker node. 지금은 노트북 한 대다.
- **사이트**: 노드가 놓인 장소 하나(집, Google Cloud, AWS). 공인 주소와 공유기·방화벽을 따로 갖는다.
- **provider label**: 노드가 어느 사이트에 있는지 나타내는 node label.
- **workload**: cluster에 올라오는 프로젝트의 Deployment, Job, CronJob.
- **프로젝트 namespace**: 프로젝트 하나에 namespace 하나. ResourceQuota, LimitRange, NetworkPolicy가 같이 생긴다.
- **namespace template**: 프로젝트 namespace를 만들 때 쓰는 manifest 묶음.
- **contract**: workload 프로젝트가 이 cluster에 올라오려고 지키는 값(container port, health URL, 환경 변수와 Secret 이름, image tag 규칙, 백업 대상, Cache Rule·Redirect 목록 자리). 값은 SDD에 적는다.
- **방문자 경로**: Cloudflare edge → Tunnel → cluster 안 `cloudflared` → Gateway → Service → Pod.
- **점검 Worker**: origin이 응답하지 못하고 Cloudflare cache에도 없는 요청에 점검 응답을 내는 공용 Cloudflare Worker. 프로젝트별 설정을 받는다.
- **origin**: Cloudflare edge 뒤에서 응답하는 쪽 전체(Tunnel, `cloudflared`, Gateway, workload Pod).
- **sync**: Argo CD가 레포의 manifest를 cluster에 적용하는 것.
- **SOPS 파일**: SOPS + age로 값을 암호화한 Secret manifest. key 이름은 평문이다.
- **운영자 노트북**: 운영자가 `kubectl`을 돌리는 기기. tailnet에 붙어 있다.

### 1.4 가정, 제약, 의존성

- 레포는 public이다. hostname, IP 주소, tailnet 주소, tunnel ID, 계정 ID, Secret 평문, 운영자 runbook은 레포 밖에 둔다 (SPMP 8.1).
- control plane은 Google Cloud 서울 region(asia-northeast3)의 VM 1대이고 RAM 4 GB로 시작한다. kubeadm 최소 사양(RAM 2 GB, CPU 2)을 넘는다. control plane은 하나뿐이라 그 VM이 멈추면 새 Pod를 배치하거나 manifest를 적용할 수 없다. 이미 도는 Pod는 계속 응답한다고 가정한다 (NFR-9로 확인한다).
- worker node는 지금 homelab 노트북 한 대다. Google Cloud worker VM과 AWS EC2는 붙일 수 있게 준비하되 붙이는 시점은 정하지 않았다 (SPMP 8.2). 노드가 한 대인 동안에는 노드를 넘나드는 요구사항(NFR-7, NFR-8)을 확인할 수 없고, 두 번째 worker node를 붙인 뒤 확인한다.
- homelab 노트북의 배터리 완충 용량은 설계의 43%다 (SPMP 4.1). 정전이 길면 노드가 꺼지고, 다시 켜는 것은 사람이 한다.
- 노드끼리, 그리고 운영자 노트북과 cluster는 Tailscale Personal 플랜으로 잇는다. cluster 노드는 tag 리소스로 세고 한도는 50개다 (SPMP 4.1).
- 방문자 요청은 Cloudflare 무료 플랜의 Tunnel로만 들어온다. 점검 Worker는 Workers 무료 플랜의 하루 요청 10만 건 안에서 돈다고 가정한다. 이 한도는 zone 전체(블로그와 Stairno) 합이다.
- 같은 Tunnel에 connector가 둘 이상 붙어도 요청이 그중 한 곳으로 몰린다 (kibotos-blog SDD 3.4, 1,000건 중 1,000건). 그래서 `cloudflared` replica는 부하 분산이 아니라 하나가 내려갈 때를 대비한 것이다.
- container image는 GHCR에 있고 각 프로젝트 CI가 빌드한다. 노드 runtime은 containerd다.
- 블로그 콘텐츠 폴더는 레포 밖, 콘텐츠 노드 하나의 disk에 있다. 백업 대상과 빈 폴더 검사 규칙은 kibotos-blog가 정하고 이 cluster는 실행만 한다 (SPMP 8.1).
- 운영자는 한 사람이다. alert는 그 사람에게만 간다.
