## 1. 아키텍처

![시스템 아키텍처: 방문자의 요청이 Cloudflare edge와 공용 점검 Worker를 지나 Tunnel로 cluster 안 cloudflared에 닿고 Gateway API를 거쳐 homelab worker node의 Pod로 가며, Google Cloud VM은 control plane만 맡고, Argo CD가 seren-infra 레포를 읽어 적용하고, Prometheus와 백업(Velero는 Cloud Storage bucket, rclone은 Google Drive)이 homelab worker node에서 돌고, cluster 밖 Google Cloud Monitoring uptime check가 공개 주소를 확인한다](../../images/system-architecture.drawio.svg)

cluster는 upstream Kubernetes(kubeadm) 하나다. Google Cloud 서울 region의 VM 1대가 control plane만 맡고, Tailscale로 붙는 homelab 컴퓨터가 worker node다. 방문자 요청은 Cloudflare Tunnel로 cluster 안에 바로 들어오고 control plane을 거치지 않는다. 그림의 회색 점선은 아직 없는 것(later)이다. 구조 결정은 SPMP 8.1, 기술 근거는 12절에 있다.

### 1.1 배포 단위

| 단위 | 어디서 도는가 | 하는 일 | 관련 요구사항 |
| --- | --- | --- | --- |
| Cloudflare edge | Cloudflare (무료 플랜) | DNS, TLS 종료, 응답 cache, WAF. zone 기본값은 이 레포가 두고 프로젝트별 규칙(Cache Rule, Redirect)은 각 프로젝트가 둔다 | FR-19, NFR-15 |
| 공용 점검 Worker | Cloudflare Workers (무료 플랜) | 프로젝트 hostname 전체(`/*`)에 route를 걸고 요청을 그대로 넘긴다. origin에 닿지 못한 화면 요청만 점검 화면(503)으로 바꾼다. 점검 화면은 모든 프로젝트가 같이 쓰고, 화면 아닌 경로 규칙과 locale prefix 목록은 프로젝트마다 설정으로 받는다 (2026-11-30 변경. 이전에는 "그 프로젝트의 점검 HTML(503)로 바꾼다. 경로 패턴과 점검 HTML은 프로젝트마다 설정으로 받는다"였다) | FR-21 ~ FR-26, FR-50, FR-52, FR-53, NFR-19 |
| Cloudflare Tunnel | Cloudflare와 cluster 사이 | cluster 안 `cloudflared`가 Cloudflare로 먼저 연결을 열고, 요청이 그 연결을 타고 들어온다. 어느 사이트의 공유기에도 들어오는 포트가 없다 | FR-15, NFR-1 |
| `cloudflared` | worker node, Deployment (replica 2 이상) | Tunnel connector. ingress 규칙과 자격 증명은 SOPS로 암호화한 Secret 하나다 (2026-11-29 변경. 이전에는 ingress 규칙을 git의 ConfigMap이라고 적었다. 규칙에 든 hostname을 평문으로 둘 수 없다, DR-2). 노드마다 Tunnel을 두지 않고 replica가 같은 Tunnel에 붙는다 | FR-14, FR-15, FR-20, NFR-6 |
| Gateway API (ingress controller) | worker node | `cloudflared`가 넘긴 요청을 HTTPRoute에 따라 프로젝트 Service로 보낸다 | FR-16, FR-17 |
| 프로젝트 workload | worker node, 프로젝트마다 namespace | 블로그(지금), Stairno(later). namespace마다 기본 차단 NetworkPolicy(kube-dns 53 egress만 허용), ResourceQuota, LimitRange를 둔다. 블로그 Pod는 상태가 없다 | FR-8 ~ FR-12, DR-6, DR-10 |
| control plane | Google Cloud VM 1대 (서울 region, RAM 4 GB) | kube-apiserver, stacked etcd, kube-scheduler, controller-manager. `--control-plane-endpoint`는 고정 DNS 이름이다. taint를 유지해 workload를 올리지 않고, 데이터를 저장하지 않으며 요청 경로에 끼지 않는다 | FR-1, FR-2, FR-6, NFR-9, NFR-12, NFR-13, DR-5 |
| worker node | homelab 컴퓨터 (지금 1대). Google Cloud worker VM과 AWS EC2는 later | containerd와 Cilium(kube-proxy 대체, MTU 명시). kubelet의 node IP는 Tailscale 주소다. node label `provider`(`homelab`, `gcp`, `aws`)로 어디 있는 노드인지 가른다. Google Cloud worker VM은 control plane VM과 다른 VM이다 | FR-3 ~ FR-5, FR-13, FR-18, NFR-14, DR-4, DR-7 |
| Tailscale | 모든 노드와 운영자 노트북 | 노드 사이 overlay와 운영자의 `kubectl` 경로. kube-apiserver 6443은 Tailscale에서만 열고 public에 내놓지 않는다 | FR-48, FR-49, NFR-2 |
| Argo CD | worker node | seren-infra 레포를 pull해 cluster에 적용한다(ApplicationSet으로 프로젝트마다 Application). SOPS Secret은 KSOPS로 푼다. Argo CD Image Updater가 새 image tag를 이 레포에 write-back한다 | FR-27 ~ FR-34, DR-1 |
| Prometheus | worker node (homelab) | metric 수집과 alert 규칙. kube-prometheus-stack(Alertmanager, node-exporter, kube-state-metrics, Grafana)과 Pushgateway로 넣는다. control plane VM에는 두지 않는다. 이 노드가 멈춘 것은 cluster 밖 Google Cloud Monitoring uptime check가 알린다. 구성은 SDD 4 monitoring 부분에 있다 | FR-36 ~ FR-42, FR-51 |
| Velero | worker node | cluster 리소스를 Google Cloud Storage bucket으로 백업한다 | FR-43, FR-44, NFR-17 |
| rclone CronJob | worker node (블로그 콘텐츠 폴더가 있는 노드에 고정) | 블로그 콘텐츠 폴더를 Google Drive로 백업한다. 마지막 성공 시각을 metric으로 내고 Prometheus가 alert를 건다. 백업 대상과 빈 폴더 검사 규칙은 블로그 contract로 받는다 | FR-45 ~ FR-47, FR-41 |
| CI | GitHub Actions | 프로젝트 레포의 Dockerfile로 image를 빌드(buildx)해 GHCR에 올린다. cluster에 배포하지 않고 cluster 자격 증명을 갖지 않는다. 콘텐츠가 노드에만 있는 프로젝트(블로그)는 CI가 push 없이 빌드만 해 본다 (2026-11-30 변경. 이전에는 모든 프로젝트의 image를 CI가 올렸다) | FR-35, NFR-5, NFR-18 |
| 빌드 Job (2026-11-30 추가) | 콘텐츠 노드, 빌드 namespace `<project>-build` | 노드에 있는 콘텐츠로 image를 만들어 GHCR에 올린다. 지금은 블로그 하나다(kibotos-blog SDD 4.9.2). Pod 권한 예외는 NFR-26의 세 칸과 AppArmor profile 하나뿐이다(4.2.6) | NFR-26 |
| GHCR | GitHub | container image 저장소. tag는 커밋 sha이고, 블로그는 `<코드 sha7>-<콘텐츠 hash7>`이다. kubelet이 pull한다 | FR-31, DR-9 |
| Longhorn | (later) | shared storage. 지금은 local-path StorageClass를 쓴다 | FR-7, DR-8 |

### 1.2 요청 흐름

1. 방문자가 프로젝트 hostname을 HTTPS로 요청한다. DNS와 TLS는 Cloudflare edge가 맡고, cache에 있으면 edge가 바로 답한다.
2. 공용 점검 Worker가 요청을 origin으로 넘긴다. origin에 닿지 못한 응답이 오고 화면 요청이면 점검 HTML을 503으로 준다. 그 밖에는 원래 응답을 그대로 준다.
3. 요청은 Tunnel을 타고 cluster 안 `cloudflared` replica 중 하나로 들어온다.
4. `cloudflared`가 Gateway로, Gateway가 HTTPRoute에 맞는 Service로 보내고, Service가 그 뒤의 Pod 중 하나로 보낸다. Pod가 어느 worker node에 있는지는 scheduler가 정한다.
5. control plane VM은 이 경로에 없다. control plane이 멈춰도 이미 떠 있는 Pod는 계속 응답한다.

### 1.3 배포와 운영 흐름

- 배포: 프로젝트 레포 push → GitHub Actions가 image를 빌드해 GHCR에 올림(블로그는 빌드 namespace의 빌드 Job이 올림, 2026-11-30 추가) → Argo CD Image Updater가 seren-infra 레포의 tag를 바꿈 → Argo CD가 seren-infra 레포를 pull해 kube-apiserver에 적용 → kubelet이 GHCR에서 image를 pull한다. CI는 cluster로 push하지 않는다.
- 운영: 운영자 노트북 → Tailscale → kube-apiserver 6443. 노드 접속도 Tailscale로만 한다.
- 노드 연결: 모든 노드의 kubelet과 kube-apiserver는 Tailscale overlay로 통신한다. Pod 사이 통신은 Cilium이 그 위에 VXLAN으로 얹는다. homelab과 cloud worker 사이는 WAN을 건너므로 자주 통신하는 Pod를 같은 `provider`에 두는 방법은 아직 미결이다 (12.2).

### 1.4 데이터가 있는 곳

| 데이터 | 위치 | 백업 |
| --- | --- | --- |
| cluster 상태 | control plane VM의 etcd | Velero → Cloud Storage bucket |
| 설정과 manifest, 암호화한 Secret | seren-infra 레포 (git) | GitHub. age 개인 키의 원본은 cluster 밖에 두고 Argo CD repo-server에 넣는다 |
| container image | GHCR | 프로젝트 레포에서 다시 빌드할 수 있다. 블로그는 프로젝트 레포와 콘텐츠 폴더로 다시 빌드한다 (2026-11-30 추가) |
| 블로그 콘텐츠 폴더 | 콘텐츠 폴더가 있는 homelab worker node의 storage 전용 disk나 partition (2026-11-30 변경. 이전에는 "storage 전용 disk") | rclone → Google Drive |
| PV (local-path) | 각 worker node의 storage 전용 disk나 partition | annotation을 단 PV만 Velero file system backup → Cloud Storage bucket |
| metric | Prometheus가 도는 homelab worker node (15일 보관) | 하지 않는다. 잃어도 다시 쌓인다 |
