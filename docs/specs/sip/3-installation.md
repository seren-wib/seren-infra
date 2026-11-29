## 3. 설치 절차

서비스마다 한 번 하는 일이다. 순서는 SPMP 3의 구현 순서이고, 표의 앞 행이 뒤 행이 쓰는 값을 만든다. 끝나면 상태 칸에 날짜를 적는다. "누가"의 개발자는 개발자 계정(Google Cloud, AWS, Cloudflare, GitHub, Tailscale)이 있어야 하는 일이고, 운영자는 cluster와 노드에서 하는 일이다. 시크릿은 이름만 적고(이름과 자리는 SDD 10), 계정 쪽 실제 이름(프로젝트 ID, VM 이름, bucket 이름, DNS 레코드 이름, tailnet 기기 이름)은 레포에 적지 않는다 (DR-2). 각 단계가 끝난 뒤의 확인은 4절이다.

이 레포가 public이라 운영자만 보면 되는 값(실제 이름, 주소, 콘솔에서 고른 값)은 이 문서에 두지 않고 비공개 Google Doc "seren-infra 운영 노트"(Drive `projects-private/seren-infra`)에 둔다. 그 자리는 "(운영 노트)"로 표시한다. 이 문서의 Google Docs 사본은 레포에서 한 방향으로 덮어쓰여 거기 적은 값은 다음 동기화에 지워지므로, 운영 노트는 docs-sync 대상이 아닌 따로 된 Doc이다. 키, 비밀번호, token 같은 비밀 값은 운영 노트에도 적지 않고 암호 관리자에 둔다. (Claude Opus 5.5 결정, 개발자 위임)

### 3.1 남은 스파이크 정리

kibotos-blog 스파이크가 남긴 것을 지운다. 지운 리소스의 이름과 주소는 레포에 적지 않는다.

| 순서 | 하는 일 | 누가 | 상태 |
| --- | --- | --- | --- |
| 1 | homelab 노트북에 남은 스파이크를 지운다: 시험용 `cloudflared` 서비스(systemd unit 포함), 스파이크 앱 사본, 스파이크용 Node.js 22.22.1. 스파이크 때 바꾼 서버 설정은 서버 구축 기록(레포 밖)과 대조해 되돌린다. 이 노트북은 3.5에서 worker node가 되므로 노드에 남는 패키지가 1.2 표와 같아야 한다 (2026-11-29 kibotos-blog SIP 3.2:15에서 옮김) | 운영자, 개발자 확인 | 끝 (2026-11-30, 개발자 승인 "지워"). 지운 것: `cloudflared` systemd unit 3개(서비스, 업데이트 서비스와 timer), `cloudflared` 패키지와 apt source, keyring, Tunnel token 파일, 실행 파일 링크, `nodejs`·`nodejs-doc`·`npm`을 포함한 패키지 458개(설치 패키지 1329 → 871, 전부 2026-11-28 스파이크 때 apt로 깐 것), 스파이크 앱 사본, npm cache, 스파이크 user unit의 failed 상태, linger. 지운 뒤 `cloudflared`·`node`·`npm` 실행 파일 0개, 관련 unit 0개, `dpkg --audit` 0건, `/` 사용 14 GB → 13 GB이고, `tailscaled`·`ssh`·`ufw`·`acpid`가 active이며 새 SSH 접속이 됐다. 남은 것: 같은 때 깐 빌드 도구 102개(build-essential, gcc, make 등)는 승인 범위 밖이라 두었고, 노드 패키지를 1.2 표와 맞추는 것은 3.5의 2 전에 한다. 서버 설정 대조는 스파이크 명령 기록 기준으로 했고, 기록에 있던 서버 변경은 위가 전부다. (2026-11-30 진행: 남은 102개도 지웠다(개발자 승인). 102개는 모두 자동 설치 표시였고, 지우기 전 `apt-get -s purge`의 대상이 그 102개와 같았다. 설치 패키지 871 → 769, `dpkg --audit` 0건. 스파이크와 무관한 `autoremove` 대상 6개는 남겼다) |
| 2 | Cloudflare에 남은 스파이크 리소스를 지운다: Tunnel 2개, 시험용 subdomain의 DNS 레코드 3개, 스파이크 Worker와 그 route. 그 hostname에 건 Cache Rule과 Single Redirect는 블로그 몫이라 블로그 SIP가 지운다. 지운 뒤 zone의 DNS 레코드, Tunnel, Worker 목록에 스파이크 것이 없는지 본다 (2026-11-29 kibotos-blog SIP 3.3:26에서 옮김) | 개발자 승인, Claude | 안 함 |
| 3 | kibotos-blog Google Cloud 프로젝트와 그 안의 시험용 VM | 개발자 | 끝 (2026-11-29 프로젝트 삭제. 2026-12-29까지 복구할 수 있다). 그 프로젝트에 백업 OAuth client가 없었는지는 SMP 1.4 |

### 3.2 Google Cloud (구현 순서 1)

| 순서 | 하는 일 | 누가 | 상태 |
| --- | --- | --- | --- |
| 1 | control plane용 프로젝트를 만들고 체험 크레딧이 남은 billing account에 연결한다 (SPMP 3 외부 선행 조건) | 개발자 | 끝 (2026-11-30. 콘솔 계정 관리에서 billing account에 연결된 프로젝트가 1개다) |
| 2 | budget alert를 SPMP 4.1의 추정 월 비용으로 걸고 알림 대상을 운영자로 둔다 (NFR-16) | 개발자 | 끝 (2026-11-30. budget 1개. 금액과 기준은 SDD 12.1) |
| 3 | 부팅 디스크 종류와 외부 IPv4 주소 여부를 정한다. 둘 다 SDD 12.2 미결이고, 디스크는 SDD 3.1 스파이크, 주소는 Cloud NAT 단가와 Tailscale 지연을 본 뒤 정한다. 정한 것은 SDD 12.1에 새 항목으로 단다 | 개발자, Claude | 일부. 디스크는 끝(2026-11-30, Balanced PD 30 GiB, SDD 12.1). 외부 IPv4는 안 함: VM은 임시 외부 IPv4로 만들었고 주소 결정은 SDD 3.2 뒤다 (SDD 12.2) |
| 4 | control plane VM을 만든다: asia-northeast3, e2-medium, Ubuntu Server 26.04 LTS(1.1). VM 이름과 zone은 (운영 노트) | 개발자 | 끝 (2026-11-30. 부팅 디스크 Balanced PD 30 GiB(3에서 그대로 정함), 임시 외부 IPv4, 디스크 스냅샷 일정 없음(SDD 12.1), Ops Agent 없음. 5를 이보다 먼저 했다. 3.1에 쓴 시험 디스크 2개와 startup script는 같은 날 지웠다) |
| 5 | VPC firewall rule에서 `0.0.0.0/0` 허용 ingress를 모두 지운다(기본 `default-allow-ssh`, `default-allow-rdp` 같은 것). Tailscale은 나가는 연결만 쓴다. Tailscale이 끊겼을 때 쓸 직렬 콘솔 접근을 켜 둔다 (SDD 4.8.3, SRS 7.1) | 개발자 | 끝 (2026-11-30. 4보다 먼저 해 VM의 SSH가 인터넷에 열리는 구간을 두지 않았다(개발자 승인). `0.0.0.0/0` 허용 ingress rule 3개를 지웠고 남은 것은 `default-allow-internal`(VPC 내부 대역)뿐이다. 직렬 콘솔은 설정만 켰고 로그인은 안 해 봤다(4.1)) |
| 6 | SDD 3의 스파이크 셋(etcd fsync, Tailscale 지연·MTU, Cilium Gateway)을 VM을 만든 직후 돌린다. 3.1(etcd fsync)은 3의 디스크 결정보다 먼저다 (SDD 3 머리말, SDD 12.2) | Claude, 개발자 승인 | 일부. 3.1의 1·2단계(`fio`)만 끝 (2026-11-30, SDD 3.1). 3.1의 3단계, 3.2, 3.3은 안 함 |
| 7 | billing account를 체험에서 유료 계정으로 올린다. 늦어도 2027-02-13 (SPMP 8.1, SMP 1.4) | 개발자 | 끝 (2026-11-30. 콘솔 결제 개요가 "유료 계정"이다. 크레딧 만료 2027-02-28은 그대로다) |
| 8 | 3.4의 1 전에 IAP TCP forwarding용 임시 ingress rule 하나를 만든다: tcp:22, source는 Google 문서의 IAP 대역(https://docs.cloud.google.com/iap/docs/using-tcp-forwarding). 3.4의 1에서 `gcloud compute start-iap-tunnel`로 연 터널에 OpenSSH로 들어가고(2026-11-30 변경. 이전에는 `gcloud compute ssh --tunnel-through-iap`이었다. `compute ssh`는 SSH 키를 project metadata에 올릴 수 있어 바꿨다), tailnet으로 SSH가 되면 이 rule을 지운다. 지운 뒤 3.2의 5 상태(`0.0.0.0/0` 허용 ingress 없음, `default-allow-internal`만)인지 본다 (SDD 4.8.3, SDD 12.1) (2026-11-30 추가) | 개발자 승인, Claude | 끝 (2026-11-30. 대상은 target tag로 control plane VM 하나였고, 그 터널로 접속이 됐다(IAP API는 켜지 않은 상태). tailnet SSH를 확인한 뒤 rule을 지우고 VM의 network tag도 뗐다(Compute Engine operation 로그 둘 다 DONE). rule이 있던 시간은 약 15분 31초(생성과 삭제 시각에서 계산). 지운 뒤 방화벽 정책 목록에 이 rule과 `0.0.0.0/0` 허용 ingress가 없고 `default-allow-internal`만 남았다. 지운 뒤 개발자 PC에서 VM으로 tailnet SSH가 다시 됐다(`sudo`까지). instance metadata의 SSH 공개 키 1개는 남긴다. tailnet SSH(sshd)가 지금 그 키를 쓴다 (개발자 결정, 원문 "남겨"). 지우면 VM의 authorized_keys에서도 빠져 접속이 끊길 수 있다는 것은 추론이고 시험하지 않았다) |

### 3.3 Tailscale (구현 순서 1)

| 순서 | 하는 일 | 누가 | 상태 |
| --- | --- | --- | --- |
| 1 | tailnet 정책에 `tag:k8s-node`의 `tagOwners`와 SDD 4.8.1 모양의 ACL(노드끼리 전부, 운영자 기기 → 노드 6443·22)을 넣는다. 실제 정책 파일은 tailnet 관리 화면에만 있다 | 개발자 | 끝 (2026-11-30. 저장이 `tests` 2개를 통과했다. 저장 뒤 개발자 PC에서 homelab 노트북에 `tailscale ping` 응답과 TCP 22 연결을 확인했다. 노드 tag가 붙은 기기가 아직 없어 6443 연결은 안 쟀다). (2026-11-30 추가) control plane VM이 `tag:k8s-node`로 붙은 뒤 개발자 PC에서 그 노드로 tailnet SSH(22)가 됐다. 6443은 kube-apiserver가 아직 없어 안 쟀다. tailnet은 있다(2026-11-29 개발자 PC에서 `tailscale status`, 연결된 기기 4대) |
| 2 | 노드마다 붙이기 직전에 `tag:k8s-node`가 붙은 일회용 auth key를 만든다. 저장하지 않는다 (SDD 10). tag가 붙은 기기는 key 만료가 꺼져 있는지 관리 화면에서 본다 | 개발자 | 노드마다. control plane 노드는 끝 (2026-11-30. 개발자가 key를 만들어 직접 넣었고, join 뒤 `tailscale status --json`에서 key 만료가 없다) |
| 3 | control plane VM이 tailnet에 붙은 뒤, 운영자 DNS에 고정 endpoint DNS 이름을 만들고 VM의 Tailscale 주소를 가리키게 한다(Tailscale MagicDNS 이름 아님, SDD 4.1.1). 이름은 (운영 노트) | 개발자 | 끝 (2026-11-30, 개발자 승인 "만들어"). 만들기 전에 `tailscale status`로 그 주소가 `tag:k8s-node`인 control plane VM인 것을 봤다. A 레코드, DNS only, TTL Auto (SDD 12.1). 운영자 PC에서 네 경로(zone의 authoritative nameserver, 공개 resolver 두 곳, 시스템 기본 resolver)로 4/4 같은 주소, TTL 300초로 풀렸고, 이 PC의 resolver 경로는 100.64.0.0/10 응답을 거르지 않았다. control plane VM과 homelab 노드에서 풀리는지(그쪽 resolver의 거름 여부)와 6443 연결은 안 쟀다(`kubeadm init` 전). (2026-11-30 추가) control plane VM에서 `getent ahosts`와 `resolvectl query`가 VM 자신의 Tailscale 주소를 돌려줬다(시스템 resolver는 Google Cloud metadata resolver, 100.64.0.0/10 응답을 거르지 않음). `tailscale0` 링크의 resolver는 이 이름을 맡지 않는다(MagicDNS 이름이 아니라서). `kubeadm init` 뒤 개발자 PC에서 이 이름의 6443으로 `kubectl get nodes`가 됐다. homelab 노드에서는 아직 안 쟀다. (2026-11-30 진행: homelab 노트북에서도 시스템 resolver와 `resolvectl`, 공유기 DNS, 공개 resolver 한 곳이 모두 control plane VM의 Tailscale 주소를 돌려줬다. 이 노드의 resolver 경로는 100.64.0.0/10 응답을 거르지 않는다. 그 이름의 6443 연결은 안 쟀다) |

### 3.4 control plane (구현 순서 1)

| 순서 | 하는 일 | 누가 | 상태 |
| --- | --- | --- | --- |
| 1 | VM에 3.2의 8 IAP 경로로 들어가 Tailscale만 먼저 손으로 깔고, 3.3의 2 auth key(개발자가 join 직전에 만들어 직접 넣는다)로 `tag:k8s-node`를 달아 `tailscale up`을 한다. Tailscale SSH(`--ssh`)는 켜지 않는다. 운영자 노트북에서 tailnet으로 SSH가 되면 3.2의 8 rule을 지운다. 그다음 VM에서 `bootstrap/node/setup.sh`를 돌린다(swap 끄기, containerd, kubelet·kubeadm, open-iscsi, NFS client, sshd `ListenAddress`를 Tailscale 주소로, ufw는 `tailscale0`만). 스크립트는 이미 붙은 노드에서 `tailscale up`을 건너뛴다 (SDD 4.1.3, SDD 12.1). (2026-11-30 변경. 이전에는 "VM에서 `bootstrap/node/setup.sh`를 돌린다(swap 끄기, containerd, kubelet·kubeadm, Tailscale `tag:k8s-node`, … ufw는 `tailscale0`만). 스크립트 안에서 3.3의 2 auth key로 `tailscale up`"이었다) | 운영자 | 끝 (2026-11-30). Tailscale join: IAP 터널로 접속, Ubuntu 26.04.1에 Tailscale 1.104.7을 apt로 설치, `tag:k8s-node`로 join, Tailscale SSH 꺼짐, 개발자 PC에서 tailnet 주소로 SSH가 됨. 3.2의 8 rule은 지웠고 그 뒤에도 tailnet SSH가 된다. `setup.sh`(개발자 승인 "전부 진행해도돼"): 이미 붙은 노드라 `tailscale up`을 건너뛰었고, 끝까지 약 36초(파일 시각에서 계산)였다. 뒤에 새 SSH 접속이 됐고, sshd는 Tailscale 주소의 22에서만 듣고(`ss`), ufw는 incoming·routed deny에 `tailscale0`과 Pod CIDR만 허용, containerd `SystemdCgroup = true` 1줄, kubelet·kubeadm·kubectl 1.36.7 hold, swap 0개다 |
| 2 | `bootstrap/kubeadm/init.yaml`을 `envsubst '${CONTROL_PLANE_ENDPOINT} ${NODE_IP}'`로 채운다(endpoint DNS 이름, 이 노드의 Tailscale 주소). 채운 파일은 커밋하지 않는다 (DR-2) | 운영자 | 끝 (2026-11-30). 채운 파일은 VM의 `/root`에 권한 600으로 두었고 남은 `${` 0개, `kubeadm config validate` 통과 |
| 3 | `kubeadm init --config <채운 파일>`. Cilium 전이라 노드가 `NotReady`인 것은 정상이다 (SDD 4.1.2) | 운영자 | 끝 (2026-11-30). 종료 코드 0, 30초. join 명령이 든 출력 로그는 VM에서 지웠다 |
| 4 | admin kubeconfig를 운영자 노트북으로 옮기고 VM에서는 지운다. 노트북에서 tailnet으로 `kubectl get nodes`가 되는지 본다 (FR-48) | 운영자 | 끝 (2026-11-30). 개발자 PC로 옮기고 VM의 `admin.conf`를 지웠다. 그 PC에서 endpoint DNS 이름의 6443으로 `kubectl get nodes`가 됐다. `kubeadm init`이 같이 만든 `super-admin.conf`는 VM에 남아 있다(이 순서에 없는 파일이라 그대로 둠) |
| 5 | `bootstrap/cilium/values.yaml`로 Cilium을 Helm으로 넣는다(`kubeProxyReplacement: true`, VXLAN, MTU 1230, Hubble, Gateway API). Gateway API CRD를 Cilium보다 먼저 넣는다 | 운영자 | 끝 (2026-11-30). Gateway API v1.6.3 standard CRD 7개(GatewayClass, Gateway, HTTPRoute, ReferenceGrant, GRPCRoute, BackendTLSPolicy, TLSRoute)를 `kubectl apply --server-side`로 넣고 `helm install cilium cilium/cilium --version 1.20.5 -n kube-system -f values.yaml`. `cilium-dbg status`: KubeProxyReplacement True, Tunnel vxlan, Host routing Legacy, IPAM 10.32.0.0/24(노드 podCIDR), Hubble Ok. `cilium_vxlan`과 Pod 인터페이스 MTU 1230. cilium-operator replica 2 중 1개는 노드가 하나라 `Pending`이고 worker가 붙으면 뜬다 |
| 6 | 노드 `Ready`, taint `node-role.kubernetes.io/control-plane:NoSchedule`, `controlPlaneEndpoint`가 DNS 이름인지 본다 (FR-1, FR-2) | 운영자 | 끝 (2026-11-30). 노드 `Ready`(Cilium을 넣고 1분 안), taint 1개가 그 값, `kubeadm-config`의 `controlPlaneEndpoint`가 DNS 이름:6443, `InternalIP`가 Tailscale 주소, CoreDNS 2/2 Running. FR-2의 worker 배치 확인은 worker가 붙은 뒤다 |

### 3.5 homelab worker (구현 순서 1)

| 순서 | 하는 일 | 누가 | 상태 |
| --- | --- | --- | --- |
| 1 | 노트북 서버 기본: Ubuntu Server 26.04 LTS 설치, 덮개를 닫아도 잠들지 않게 하고 충전 한도를 건다, 정전 뒤 전원이 들어오면 켜지게 둔다(지원하면). storage 전용 disk나 partition을 하나 두고 `local-path` 경로로 쓴다 (SDD 4.1.6). 원격 접속은 Tailscale만이고 공유기 포트 포워딩은 없다. 구축 기록은 레포 밖에 있다 (2026-11-29 kibotos-blog SIP 3.1:9에서 옮김) | 운영자 | 일부 끝. OS 설치와 원격 접속, 방화벽, 덮개·충전은 kibotos-blog 서버 구축 작업에서 대부분 했다(2026-11-28, kibotos-blog SPMP 2.2). 원격 접속을 Tailscale만으로, 방화벽을 `tailscale0`만으로 바꾸는 것은 2의 스크립트가 한다. (2026-11-30 진행: 남은 확인을 끝내 이 행의 몫은 끝이다. storage는 `/`를 80 GiB로 줄이고 남은 157.4 GiB에 partition을 만들어 `/srv/local-path`에 mount했다(SDD 12.1, 실측은 5.1의 2). 충전 한도 80과 덮개는 5.1의 1이다. 정전 뒤 자동 전원: BIOS `Advanced` 탭의 항목에 그 설정이 없었다. 다른 탭과 하위 메뉴는 보지 않았다. 원격 접속을 Tailscale만으로, 방화벽을 `tailscale0`만으로 바꾸는 것은 위대로 2의 스크립트 몫이라 집 LAN의 예비 SSH가 아직 열려 있다) |
| 2 | 3.1의 1이 끝난 뒤 `bootstrap/node/setup.sh`를 돌린다(3.4의 1과 같은 스크립트) | 운영자 | 안 함. (2026-11-30 전 확인: 노드의 Tailscale SSH를 껐다(개발자 승인). 켠 채로 node tag를 바꾸면 그 tag를 받는 Tailscale SSH 규칙이 정책에 없어 SSH가 막힐 수 있어서다(추론, 시험하지 않았다). 끈 뒤 운영자 PC에서 tailnet 주소의 일반 sshd로 접속과 `sudo`가 됐고, 재부팅 뒤에도 됐다. 패키지 정리는 3.1의 1, endpoint 이름 해석은 3.3의 3) 끝 (2026-11-30, 개발자 승인 "승인할게"). 먼저 tailnet 관리 화면의 기기 tag 편집으로 `tag:server`를 빼고 `tag:k8s-node`만 붙였다(CLI `--advertise-tags`는 재인증을 탈 수 있어 안 씀). 바꾸기 전 정책에서 `tag:server`를 받는 rule은 member → `tag:server` 전 포트와 Tailscale SSH accept 둘뿐이라 정책은 그대로 뒀다. 바꾼 뒤 노드의 `tailscale status --json` Tags가 `tag:k8s-node` 하나이고 개발자 PC에서 tailnet 이름의 SSH와 `sudo`가 됐다. `setup.sh`는 `tailscale up`을 건너뛰고 exit 0, 44초. 뒤에 sshd는 Tailscale 주소의 22에서만 듣고(`ss`), 집 LAN 주소의 22는 connection refused, ufw는 incoming·routed deny에 `tailscale0`과 Pod CIDR만 허용, swap 0개, containerd `SystemdCgroup = true` 1줄, kubelet·kubeadm·kubectl 1.36.7 hold |
| 3 | 운영자 노트북의 kubectl로 만료 1시간짜리 bootstrap token Secret(`kube-system`, kubeadm이 만드는 것과 같은 필드)을 만들고, CA hash는 control plane의 `ca.crt` 공개 키 sha256으로 구한다. `bootstrap/kubeadm/join.yaml`을 `envsubst`로 채워(권한 600, 커밋 안 함) `kubeadm join --config`, 끝나면 채운 파일과 token Secret을 지운다. `node-ip`는 이 노드의 Tailscale 주소, `node-labels`는 `provider=homelab,storage=local-disk` (FR-3, FR-4). (2026-11-30 변경. 이전에는 "control plane에서 `kubeadm token create --print-join-command`로 join 값을 받고"였다. 3.4의 4에서 VM의 admin kubeconfig를 지워 그 명령이 VM에서 안 된다) | 운영자 | 끝 (2026-11-30). `join.yaml`과 단위 테스트를 새로 만들었다(없던 파일, red 3/3 → green 39/39). `kubeadm config validate` 통과, 남은 `${` 0개, `kubeadm join` exit 0, 2초. 채운 파일과 token Secret을 지웠다 |
| 4 | 콘텐츠 폴더가 있는 노드에 `kubectl label node <노드> content=kibotos-blog` (SDD 4.1.1) | 운영자 | 끝 (2026-11-30, homelab 노드) |
| 5 | 노드 `Ready`, `InternalIP`가 `100.64.0.0/10` 안, `kubectl get nodes -L provider,storage,content`에 값이 찬다 (SDD 4.1.3) | 운영자 | 끝 (2026-11-30). join 뒤 노드 `Ready`, `InternalIP`가 `100.64.0.0/10` 안, 세 label 값이 `homelab`, `local-disk`, `kibotos-blog`, taint 없음, podCIDR 10.32.1.0/24. 이 노드의 Cilium agent `cilium-dbg status`: KubeProxyReplacement True, Tunnel vxlan, `cilium_vxlan` MTU 1230. cilium-operator 2/2(전에는 1개 `Pending`). 노드 사이 연결: join 직후 `cilium-dbg status`의 cluster health는 첫 probe 전이라 `0/0 reachable`이었고, 첫 probe 뒤 두 노드 agent 모두 `--all-health`에서 `2/2 reachable`이다. `cilium-health status --verbose`에서 상대 노드로 가는 host(ICMP, HTTP)와 health endpoint Pod IP(ICMP, HTTP) 4개 경로가 양방향 모두 OK, RTT 6.1~14.0 ms(같은 노드 안은 1 ms 밑). 시험 Pod(agnhost netexec) 하나를 homelab 노드에 띄워 apiserver의 Pod proxy로 그 Pod IP에 3/3 응답했고(개발자 PC에서 왕복 219~228 ms), MTU 1230보다 큰 6000 byte 응답도 그대로 왔다. 시험 Pod는 지웠다 |

### 3.6 GitOps와 GitHub (구현 순서 2)

| 순서 | 하는 일 | 누가 | 상태 |
| --- | --- | --- | --- |
| 1 | 운영자 노트북에서 `age-keygen`으로 키 쌍을 만든다. 비밀 키는 cluster 밖 두 곳에 둔다(운영자 암호 관리자와 오프라인 사본 하나. 두 곳의 실제 위치는 (운영 노트)). 공개 키만 `.sops.yaml`에 넣는다 (SDD 9, SPMP 5) | 개발자 | 일부 끝 (2026-11-30). 개발자 요청으로 Claude가 운영자 PC에서 `age-keygen -o`로 만들었다(age 1.3.2, 화면에는 공개 키만 나오고 비밀 키 값은 보지 않았다). 공개 키를 `.sops.yaml`에 넣고 sops 3.13.3으로 시험 Secret을 암호화·복호화해 값이 같았다. 같은 날 개발자가 운영자 암호 관리자에 넣었다. 두 번째 자리는 오프라인 사본 대신 그 암호 관리자 DB 파일의 클라우드 동기화 사본이다(개발자 결정, 개발자 원문 "오프라인 사본은 설정안했어 그냥 안하게 usb잃어버릴 확률이 더 높아", "keexc db지금 백업되고있어"). 동기화는 백업이 아니라서 DB가 망가지거나 지워지면 그대로 따라간다. Claude는 오프라인 사본을 권했다. 두 곳의 실제 위치는 (운영 노트) |
| 2 | `kubectl create secret generic sops-age -n argocd --from-file=keys.txt=<비밀 키 파일>`. 레포에 넣지 않는다 (FR-30) | 운영자 | 끝 (2026-11-30). Claude가 운영자 PC의 키 파일로 만들었다(파일 내용은 열지 않았다, Secret의 key는 `keys.txt` 하나). 복호화를 cluster에서 확인한 뒤 PC의 키 파일을 지웠다. 원본은 운영자 암호 관리자다 |
| 3 | `bootstrap/argocd/`로 Argo CD(KSOPS 포함)를 Helm으로 넣고 root Application을 적용한다. 이 뒤의 `platform/`은 전부 Argo CD가 넣는다 (SDD 4.1.2) | 운영자 | 끝 (2026-11-30). chart 10.20.0 첫 `helm install`은 repo-server init container가 `CreateContainerConfigError`로 10분 timeout에 걸렸다(KSOPS image의 user가 이름 `nonroot`라 kubelet이 `runAsNonRoot`를 확인하지 못함). `runAsUser: 65532`를 넣은 `helm upgrade`가 32초에 끝났다(PR #48). root를 적용하자 `argocd`는 처음에 AppProject `platform`이 아직 없다는 `InvalidSpecError`였고, 새로 읽힌 뒤 수동 sync 한 번에 `Synced`, `Healthy`가 됐다. repo-server 안 kustomize `v5.3.0+ksops.v4.5.1` |
| 4 | Image Updater용 deploy key를 만든다. 공개 키는 레포 설정의 deploy key(쓰기)로, 비밀 키는 SOPS Secret `argocd-image-updater-git`으로 넣는다 (SDD 10) | 개발자, 운영자 | 안 함 |
| 5 | GitHub Actions secret을 등록한다: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_ZONE_ID`(3.7의 6에서 받는다), `HOSTNAME_DENYLIST`(운영 도메인을 줄마다 하나, control plane endpoint 이름 포함), `PROJECT_BY_HOST`(3.10에서 채운다) (SDD 10) | 개발자 | 끝 (2026-11-30, `HOSTNAME_DENYLIST` 빼고. 그것을 읽는 `check:addresses`가 아직 없다. `PROJECT_BY_HOST`는 `{}`로 넣었다) |
| 6 | `check.yml`이 `main`에 들어가 check 이름이 생긴 뒤, `main` branch protection에 필수 check 여섯(`secrets`, `sops`, `cidr`, `manifests`, `unit`, `cluster`)을 걸고 bypass 목록에 4의 deploy key만 넣는다 (STP 7.2, SDD 4.5.5) | 개발자 | 안 함 |
| 7 | 레포 설정에서 Actions runner가 GitHub 호스팅만인지 본다. self-hosted runner를 등록하지 않는다 (NFR-5) | 개발자 | 안 함 |
| 8 | 모든 Application이 `Synced`, `Healthy`이고 `projects/test-smoke/`를 넣는 PR로 namespace와 Application이 생기는지 본다 (FR-27, UC-4) | 운영자 | 끝 (2026-11-30). `projects/test-smoke/`는 구현 순서 3의 PR #50이 넣었고, 그 폴더로 ApplicationSet이 Application `test-smoke`를 만들었다(`Synced`, `Healthy`). namespace에 PSA `restricted` label, ResourceQuota, LimitRange, NetworkPolicy 2개, gateway 허용 CiliumNetworkPolicy가 생겼고, KSOPS가 HTTPRoute hostname 1개를 풀었다(cluster 값에 `ENC[` 0개). 같은 때(07:22) `argocd`, `root`, `test-smoke`는 `Synced`, `Healthy`, `gateway`는 `Synced`, `Progressing`(구현 순서 3 몫) |

### 3.7 Cloudflare (구현 순서 3)

노드에는 `cloudflared`를 깔지 않는다. Tunnel을 만들고 DNS를 붙이는 명령은 운영자 노트북의 `cloudflared` CLI로 하고, connector는 cluster 안 Deployment다 (1.2, SDD 4.3.2).

| 순서 | 하는 일 | 누가 | 상태 |
| --- | --- | --- | --- |
| 1 | 운영 Tunnel 하나를 locally managed로 만든다(`cloudflared tunnel create <이름>`). 생긴 자격 증명 JSON을 `platform/cloudflared/tunnel.sops.yaml`(Secret `cloudflared-tunnel`의 `credentials.json`)에 넣고 노트북의 평문 파일은 지운다. ingress 규칙(`config.yaml`)은 같은 SOPS 파일이고 처음에는 시험 hostname 한 줄과 마지막 `http_status:404`만 둔다 (FR-15, FR-20, SDD 4.3.1) (2026-11-29 kibotos-blog SIP 3.3:27에서 옮김. 자격 증명 자리를 서버 설정 폴더에서 SOPS Secret으로 바꿨다) | 개발자, SOPS 파일은 운영자 | 끝 (2026-11-30, PR #59). Tunnel은 Claude가 `cloudflared tunnel create`로 만들었고, 자격 증명 암호화는 개발자가 script를 직접 돌렸다(값은 화면에 안 나옴, 복호화 대조 뒤 평문 파일 삭제) |
| 2 | 시험 hostname의 DNS 레코드를 `cloudflared tunnel route dns <tunnel> <hostname>`으로 만든다. 대시보드 Tunnel 화면의 public hostname은 쓰지 않는다 (SDD 4.3.3) | 개발자 | 끝 (2026-11-30, 개발자 위임, `cloudflared tunnel route dns`) |
| 3 | 1의 PR을 머지하고 `cloudflared tunnel info`에 connector가 2개인지 본다 (FR-14) | 운영자 | 끝 (2026-11-30). `cloudflared tunnel info`에 connector 2개(2026.11.2), 둘 다 `http2`. 시험 hostname `/` 200. Gateway 요청이 503이던 것은 노드의 `src_valid_mark` 때문이었고 `bootstrap/node/setup.sh`에 고쳐 두 노드에 적용했다(PR #64, SDD 12.1) |
| 4 | zone 기능 설정을 SDD 4.3.6 표대로 둔다: Always Use HTTPS 켬, Browser Cache TTL은 Respect Existing Headers, Bot Fight Mode·Email Obfuscation·Rocket Loader·Automatic HTTPS Rewrites·관리형 robots.txt와 AI 봇 차단은 끔. 켜야 할 것이 생기면 SDD 4.3.6 표를 먼저 고친다 (2026-11-29 kibotos-blog SIP 3.3:30에서 옮김. 원문의 블로그 쪽 이유(쿠키, CSP)는 블로그 contract가 갖는다) | 개발자 | 끝 (2026-11-30, 블로그 zone 하나(SDD 12.1). 개발자 승인 "고쳐". 바꾼 것 4개: Always Use HTTPS off → on, Browser Cache TTL 4시간 → Respect Existing Headers, Email Obfuscation on → off, Automatic HTTPS Rewrites on → off. Bot Fight Mode, Rocket Loader, 관리형 robots.txt, AI 봇 차단은 이미 끔. 바꾼 뒤 블로그 첫 화면 200, `http://` 요청은 HTTPS로 308, 첫 화면 HTML의 `http://` src·href 0건) |
| 5 | `cloudflare/zone.yaml`이 들어간 뒤 `npm run check:zone`이 차이 0건인지 본다 (FR-19) | 운영자 | 끝 (2026-11-30, PR #39 CI `zone` job: 바꾸기 전 차이 4건, 바꾼 뒤 0건) |
| 6 | Cloudflare API token을 Workers 편집과 그 zone 읽기 권한(Zone Settings 읽기, Bot Management 읽기. `check:zone`이 두 API를 읽는다, 2026-11-30 추가)만으로 만들고, account ID, zone ID와 함께 3.6의 5에 넣는다 (SDD 10) | 개발자 | 끝 (2026-11-30, 개발자가 User API Token `seren-infra-ci`로 만듦. Account policy Workers Scripts Edit, Zone policy 블로그 zone 한정 Zone Settings Read·Bot Management Read, 만료 90일) |
| 7 | `workers/`가 `main`에 들어가면 `worker-deploy.yml`이 Worker를 올린다. route는 시험 hostname(`<hostname>/*`)에 대시보드나 CLI로 붙이고, 한도를 넘었을 때 Fail open으로 둔다 (SDD 4.4.1) | 개발자 | 끝 (2026-11-30). 시험 hostname에 route `<hostname>/*`를 대시보드에서 붙이고 Fail open을 골랐다. `PROJECT_BY_HOST`에 시험 hostname 하나를 넣고 `worker-deploy`를 다시 돌려 성공(26초). STP 8 순서 4에서 FR-22를 고쳤고(PR #65) NFR-19는 못 넘었다(SDD 12.1) |

### 3.8 monitoring (구현 순서 4)

| 순서 | 하는 일 | 누가 | 상태 |
| --- | --- | --- | --- |
| 1 | alert를 보낼 메일 계정의 SMTP 앱 비밀번호를 만들고, SMTP 서버·계정·앱 비밀번호·받는 주소를 `platform/monitoring/alertmanager.sops.yaml`에 넣는다 (SDD 12.1 메일 결정) | 개발자, SOPS 파일은 운영자 | 끝 (2026-11-30) |
| 2 | Grafana admin 비밀번호를 만들어 SOPS Secret `grafana-admin`에 넣는다 | 운영자 | 끝 (2026-11-30) |
| 3 | `platform/monitoring/` PR을 머지하고 Prometheus, Alertmanager Pod가 `provider=homelab` 노드에 있는지 본다 (FR-38) | 운영자 | 끝 (2026-11-30, PR #61. Prometheus·Alertmanager Pod가 homelab 노드. target 21/21 up, rule 9/9 정상. 시험 alert 메일이 31초 뒤 도착, 실패 0) |
| 4 | control plane과 같은 Google Cloud 프로젝트에서 Cloud Monitoring 메일 notification channel을 만들고, 프로젝트마다 uptime check를 만든다: 대상은 프로젝트 contract의 `uptimeCheck.path`, 간격 5분, checker 지역 `USA`와 `ASIA_PACIFIC`, alert policy는 그 메일 channel. 콘솔 설정이라 레포 밖이다 (FR-51, SDD 4.6.5) | 개발자 | 끝 (2026-11-30, `test-smoke` 하나. 첫 결과 18건 중 12건 통과, 한 checker 지역의 실패는 SDD 12.2) |

### 3.9 백업 (구현 순서 4)

Velero는 Cloud Storage bucket, 콘텐츠 백업은 rclone CronJob이 Google Drive로 보낸다 (SDD 4.7). 노드에 rclone이나 systemd timer를 두지 않는다 (1.2).

| 순서 | 하는 일 | 누가 | 상태 |
| --- | --- | --- | --- |
| 1 | control plane 프로젝트에 bucket을 만든다: 서울 region, Standard, 공개 접근 막음. 이름은 (운영 노트) | 개발자 | 끝 (2026-11-30) |
| 2 | service account를 만들고 그 bucket 하나에만 쓰기 권한을 준다. key를 하나 만들어 `platform/velero/gcs.sops.yaml`(Secret `velero-gcs`, bucket 이름도 같은 파일)에 넣고 노트북의 평문 key를 지운다. Kopia repository 암호를 만들어 `velero-repo-credentials`에 넣는다 (SDD 10) | 개발자, SOPS 파일은 운영자 | 끝 (2026-11-30) |
| 3 | `platform/velero/` PR을 머지하고 `velero backup create --from-schedule daily`로 한 번 돌려 `Completed`인지 본다 (FR-43) | 운영자 | 끝 (2026-11-30, PR #58. 첫 backup `Completed` 573/573 7초. 시험 namespace를 지우고 되살리기 `Completed` 5/5 3초, 값의 hash 같음, warning 1. PV file system backup은 시험 namespace의 50 MiB PV로 함: 첫 시도는 `hostPath` type이라 건너뜀, PR #72로 고친 뒤 백업 13초·복구 16초, hash 같음) |
| 4 | 백업 전용 Google Cloud 프로젝트를 만든다(billing account 연결 없음). OAuth 동의 화면을 사용자 유형 External로 만들고 범위 `drive.file`을 넣은 뒤 Production으로 게시한다. 게시할 때 앱 검증을 요구하지 않는지 화면에서 본다. Testing으로 두면 refresh token이 7일 뒤 끊긴다. 사용자 인증 정보에서 OAuth client(데스크톱 앱)를 만든다 (SDD 12.1 rclone 인증 결정) (2026-11-29 kibotos-blog SIP 3.4:46에서 옮김) | 개발자 | 끝 (2026-11-30, Production 게시, 검증 요구 없음) |
| 5 | 운영자 노트북에서 `rclone authorize "drive" <client ID> <client secret>`로 Google 로그인을 한 번 하고, 받은 token과 client ID·secret, 범위 `drive.file`로 `rclone.conf`를 만든다. 그 파일을 `platform/backup-content/rclone.sops.yaml`(Secret `rclone-drive`)에 넣고 평문 파일은 지운다 (2026-11-29 kibotos-blog SIP 3.4:47에서 옮김. 넣는 자리를 서버 `rclone config`에서 SOPS Secret으로 바꿨다) | 개발자, SOPS 파일은 운영자 | 끝 (2026-11-30, 일회용 스크립트로 함, SDD 12.1) |
| 6 | `platform/backup-content/` PR을 머지하고 `kubectl create job --from=cronjob/content-backup -n backup content-backup-first`로 한 번 돌린다. Job `Complete`, Drive `current/`의 파일 목록이 콘텐츠 폴더와 같고, Pushgateway의 `content_backup_last_success_timestamp_seconds`가 갱신됐는지 본다 (FR-45, FR-47) (2026-11-29 kibotos-blog SIP 3.4:48 ~ 49에서 옮김. timer enable과 `deploy status` 확인을 CronJob과 metric으로 바꿨다) | 운영자 | PR #63 머지(2026-11-30). 시험 폴더(`.mdx` 10개)와 따로 둔 Drive 경로로 2회: 두 번째 Job `Complete` 34초, `current/` 차이 0, 바뀐 파일과 지운 파일 2개가 `changed/`에, Pushgateway metric 갱신. 실제 콘텐츠 백업은 안 함(폴더가 순서 5에 옴, CronJob suspend) |
| 7 | 되살리기 확인은 4.2 | 운영자 | 안 함 |

### 3.10 프로젝트 올리기 (구현 순서 5의 블로그, 6의 Stairno)

프로젝트 하나를 cluster에 올릴 때마다 한다. 프로젝트 쪽 image, contract 값, hostname 전환 순서(옛 호스팅에서 DNS를 넘기는 날의 일)는 그 프로젝트의 SIP다.

| 순서 | 하는 일 | 누가 | 상태 |
| --- | --- | --- | --- |
| 1 | `projects/<project>/`(`values.yaml`, `route-hostnames.sops.yaml`, `manifests/`)를 PR로 넣는다. contract 값은 SDD 4.9의 표를 따른다 | 운영자, Claude | 블로그 안 함 |
| 2 | 그 프로젝트의 운영 hostname을 `HOSTNAME_DENYLIST`와 `PROJECT_BY_HOST`에 더한다 (SDD 10) | 개발자 | 블로그 안 함 |
| 3 | Tunnel SOPS 파일의 ingress 규칙에 hostname을 더한 PR을 머지한다. 규칙은 모두 Gateway Service 하나로 보낸다 (SDD 4.3.1) | 운영자 | 블로그 안 함 |
| 4 | 점검 Worker 프로젝트 설정 `workers/maintenance/projects/<project>/config.json`(화면 아닌 경로 규칙, locale prefix 목록과 기본 언어)을 PR로 넣는다. 프로젝트가 낸 파일을 그대로 넣고 `workers/maintenance/src/bundle.ts`에 import 한 줄을 더한다(2026-11-30 추가). 빌드가 locale마다 `workers/maintenance/pages/`에 화면이 있는지 본다 (FR-21, FR-53). (2026-11-30 변경. 이전에는 넣는 것이 "경로 패턴, 언어별 점검 HTML"이었고 배포 job의 `check:maintenance-html`(FR-50)을 적었다. 점검 HTML은 프로젝트마다 넣지 않는다) | 운영자, Claude | 블로그 안 함 |
| 5 | 3.8의 4대로 그 프로젝트 uptime check를 만든다 | 개발자 | 블로그 안 함 |
| 6 | 그 프로젝트 SIP의 전환 순서에 맞춰 `cloudflared tunnel route dns`로 hostname 레코드를 Tunnel로 돌리고 Worker route `<hostname>/*`를 붙인다. 옛 레코드를 지우고 다시 만드는 순서와 되돌리기는 프로젝트 SIP가 정한다 | 개발자 | 블로그 안 함 |
| 7 | 전환 7일 뒤 Cloudflare Workers 하루 요청 수를 본다(4.2) | 운영자 | 블로그 안 함 |

### 3.11 cloud worker (구현 순서 6)

시작 조건은 SDD 12.1의 "cloud worker를 준비하며 정한 것" 첫 항목이다: `PodUnschedulable` 메일이 오고 이유가 자원 부족이다. 그 전에는 VM이나 instance를 만들지 않는다. (2026-11-30 추가)

| 순서 | 하는 일 | 누가 | 상태 |
| --- | --- | --- | --- |
| 1 | Google Cloud worker VM이나 AWS EC2를 만든다. machine type과 instance 크기는 붙일 때 SPMP 4에 정한다. AWS는 남은 크레딧과 무료 플랜 기간(2027-04-26까지)을 먼저 본다 (SPMP 3) | 개발자 | 안 함 |
| 2 | 들어오는 규칙을 두지 않는다: Google Cloud는 3.2의 5와 같고, AWS security group은 ingress 규칙 0개 (SDD 4.8.3). AWS는 budget alert도 건다 (NFR-16) | 개발자 | 안 함 |
| 3 | (2026-11-30 변경. 이전에는 "3.5의 2 ~ 3과 같다. `node-labels`는 `provider=gcp`나 `provider=aws`, storage는 그 노드에 맞게"였다) tailnet에 붙기 전의 첫 접속은 Google Cloud가 3.2의 8의 IAP 임시 rule(대상은 새 VM 하나), AWS가 SSM Session Manager다 (SDD 12.1). 들어가서 3.3의 2의 일회용 auth key로 `bootstrap/node/setup.sh`를 돌린다(새 VM이라 3.5의 2의 tag 바꾸기는 없고, 스크립트가 key를 물어 `tailscale up`까지 한다). SSM session은 `tailscale up` 뒤 sshd와 방화벽 설정이 바뀌어도 끊기지 않을 것으로 보지만 해 보지 않았다. 운영자 PC에서 tailnet SSH가 되면 임시 rule이나 instance profile을 지운다. 그다음 3.5의 3대로 join한다(token Secret과 CA hash는 SMP 3.2). `PROVIDER`는 `gcp`나 `aws`, `STORAGE`는 `/srv/local-path`에 둘 전용 disk나 partition이 있으면 `local-disk`, 없으면 `none`이다. 3.5의 4(`content` label)는 하지 않고, 3.5의 5로 확인한다. `kubelet` minor가 control plane과 같은지 본다 | 운영자 | 안 함 |
| 4 | 붙인 날 첫 확인으로 STP 8 순서 12(`npm run rehearse:cross-site`. 사이트가 다른 노드, FR-13, NFR-14)를 돌리고, homelab ↔ cloud 노드 `tailscale ping` 지연을 재 SDD 12.2의 Pod 배치 항목에 적는다 (SRS 7.1) | 운영자, Claude | 안 함 |
| 5 | 새 사이트가 생겼으니 STP 8 순서 1(포트 스캔)을 그 노드까지 다시 돈다 (SDD 12.2) | 운영자 | 안 함 |
| 6 | worker가 둘 이상이 된 뒤 STP 8 순서 18(`npm run rehearse:node-loss`. 노드 하나가 빠질 때)을 돈다 | 운영자 | 안 함 |
