## 2. 목표와 범위

목표는 넷이다. 첫째, 여러 프로젝트를 한 cluster에 올리고 서비스를 특정 컴퓨터에 묶지 않고 scheduler가 노드에 배치하게 한다. 둘째, 집 공유기에 들어오는 포트를 열지 않고 방문자 요청을 받는다. 셋째, cluster의 모든 설정을 이 레포에서 다시 만들 수 있게 한다(GitOps, 암호화한 Secret 포함). 넷째, homelab 컴퓨터를 더하거나 cluster를 새로 옮길 때 manifest를 고치지 않아도 되게 처음부터 자리를 잡는다(고정 endpoint 이름, 넓은 CIDR, 노드 IP 대신 label).

### 2.1 범위 안

- control plane: Google Cloud 서울 region(asia-northeast3) VM 1대, RAM 4 GB로 시작, OS Ubuntu. kubeadm으로 만들고 stacked etcd, 고정 DNS 이름의 `--control-plane-endpoint`, control plane taint 유지(workload를 올리지 않는다)
- worker node: homelab 컴퓨터. Tailscale로 cluster에 붙고 kubelet node IP는 Tailscale 주소다. runtime은 containerd. 노드마다 storage 전용 disk나 partition, open-iscsi와 NFS client를 기본 설정에 넣고 storage 노드 label을 단다
- Google Cloud worker VM: homelab 컴퓨터를 더하기 전에 Pod 자리가 모자라면 VM 하나를 worker node로 붙인다 (machine type과 시점은 8.2)
- AWS EC2 worker node: AWS 크레딧으로 EC2 instance도 worker node로 붙일 수 있게 한다. 붙이는 방식은 Google Cloud worker VM과 같다(kubeadm join, Tailscale, node label로 provider 구분). instance 크기, region, 시점은 8.2
- 네트워크: CNI Cilium(MTU 명시), Pod·Service CIDR은 집 LAN, WSL·Docker, Tailscale 대역과 겹치지 않는 규칙으로 고른다. manifest에는 노드 IP를 쓰지 않는다
- 방문자 경로: Cloudflare Tunnel → cluster 안 `cloudflared` Deployment(replica 2 이상) → Gateway API 또는 ingress controller → Service
- 점검 화면: 서버가 응답하지 않을 때 Cloudflare Worker가 점검 화면을 내는 공용 Worker. 점검 화면(문구, 언어 선택, 응답)은 이 레포가 정하고 모든 프로젝트가 같이 쓰며, 프로젝트별 화면 아닌 경로 규칙과 locale prefix 목록은 설정으로 받는다 (2026-11-30 변경. 이전에는 "프로젝트별 경로 패턴과 점검 HTML은 설정으로 받는다"였다. SRS 7.1)
- Cloudflare zone 기본 설정: 공용 기본값을 이 레포가 정하고, 각 프로젝트는 contract에 필수 값을 적는다
- GitOps: Argo CD(ApplicationSet으로 프로젝트마다 Application), Argo CD Image Updater가 image tag를 이 레포에 write-back
- Secret: SOPS + age. Secret과 key 이름은 평문이라 민감 정보를 넣지 않는다
- 프로젝트 격리: 프로젝트마다 namespace, ResourceQuota, LimitRange, 기본 차단 NetworkPolicy(ingress·egress 차단, kube-dns 53 egress만 허용)를 첫 workload부터 둔다
- monitoring: Prometheus 계열, Prometheus는 homelab worker node에 둔다. alert는 메일로 받고, homelab이 멈춘 것은 cluster 밖 Google Cloud Monitoring uptime check가 메일로 알린다 (2026-11-30 추가). 보관 기간, exporter, Grafana 위치는 SDD에서 정한다
- 백업: cluster는 Velero로 Google Cloud Storage bucket에. 블로그 콘텐츠 백업은 rclone 실행과 OAuth client를 이 레포가 맡고, 마지막 백업 시각 metric에 monitoring alert를 건다
- 운영 접근: `kubectl`은 운영자 노트북 → Tailscale → kube-apiserver 6443만. apiserver를 인터넷에 내지 않는다
- workload contract: 각 프로젝트가 이 cluster에 올라오려고 지키는 값(port, health URL, 환경 변수 목록, image tag 규칙 `<코드 sha7>-<콘텐츠 hash7>`, Cache Rule·Redirect 목록 자리)을 SDD에 정한다
- 단계 문서 6개(SPMP, SRS, SDD, STP, SIP, SMP)와 Google Docs 동기화

### 2.2 범위 밖

(2026-11-30 변경. 이전에는 한 목록이었다. 개발자가 "나중에 구현 생각이 있는 범위 밖과 생각 없는 범위 밖"을 나누자고 했다)

#### 2.2.1 다른 곳이 맡는 것

이 프로젝트가 하지 않는다.

- 블로그 앱 코드, Dockerfile, image 빌드 Job, 콘텐츠, 블로그 전용 Cache Rule: kibotos-blog가 맡는다
- 블로그 콘텐츠 백업의 대상 폴더와 빈 폴더 검사: kibotos-blog가 맡는다 (rclone 실행 쪽은 2.1)
- Stairno 앱 코드와 image: Stairno 레포들이 맡는다
- homelab 컴퓨터 구매, 배터리 교체, 인터넷 회선 계약: 개발자가 따로 정한다

#### 2.2.2 미룬 것

나중에 할 생각이 있고 지금은 두지 않는다. 다시 볼 신호는 8절에 있다.

- shared storage(Longhorn): 지금 두지 않는다. 8.1의 신호가 오면 개발자가 다시 정한다
- Cluster Autoscaler, Karpenter: 지금 두지 않는다. 다시 넣는 것은 개발자가 정한다 (8.1)
- control plane 다중화와 failover, overlay 단계 2(on-premises 사설 LAN + site-to-site VPN): 미결이고, 8.2의 신호가 오면 개발자가 다시 정한다
- monitoring 이중화(Prometheus·Alertmanager를 여러 대 두기, monitoring 전용 노드, 사이트 workload와 다른 노드에 두기): 지금 두지 않는다. homelab이 멈춘 것은 Google Cloud Monitoring uptime check가 알린다(2.1). 다시 볼 신호는 8.1 (2026-11-30 추가)
