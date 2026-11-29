## 5. 조직과 위험 관리

### 5.1 조직

| 역할 | 맡는 일 |
| --- | --- |
| 개발자 | 범위 결정, 단계별 문서 확인, 결정 기록 승인, PR 머지 승인, Google Cloud·Cloudflare·Tailscale 계정 작업과 비용 지출 결정, homelab 컴퓨터 준비 |
| Claude | AI 코딩 에이전트. 개발자와 같이 문서 작성, 스파이크, TDD 구현, 검사 스크립트를 한다. 낸 안은 개발자가 동의해야 결정이 된다 |
| 운영자 | cluster 상태 확인, 노드 추가·제거, 백업 복구, 장애 대응. 개발자가 맡고 Tailscale 원격 접속으로 다룬다 |
| workload 프로젝트 (kibotos-blog, Stairno) | 이 cluster에 올라오는 쪽. SDD의 workload contract(port, health URL, 환경 변수, image tag 규칙)를 지키고 자기 image를 만든다. 이 프로젝트 범위 밖이다 |

### 5.2 위험

| 위험 | 영향 | 대응 |
| --- | --- | --- |
| control plane이 VM 1대다 | VM이 죽으면 apiserver가 멈춰 배포, 재배치, 장애 노드의 Pod 옮기기가 안 된다. 이미 떠 있는 Pod는 계속 응답한다 | etcd snapshot과 Velero 백업으로 다시 세울 수 있게 하고, 복구 절차를 SMP에 넣는다. 다중화는 미결 (8.2) |
| control plane VM의 RAM 4 GB가 모자랄 수 있다 | apiserver·etcd가 메모리 압박을 받아 cluster 전체가 느려지거나 멈춘다 | control plane에 workload를 올리지 않는다(taint 유지). monitoring까지 올린 뒤 메모리를 재고 모자라면 machine type을 올린다 (8.1) |
| etcd가 디스크 지연에 민감하다 | fsync가 느리면 leader 선출이 흔들리고 apiserver 응답이 늦어진다 | 설계 전에 스파이크로 확인한다: 고른 디스크 종류에서 fsync 지연을 재고 etcd 권장값과 비교한다 |
| control plane(서울)과 homelab 사이가 Tailscale overlay다 | 지연이나 MTU가 맞지 않으면 노드가 NotReady가 되거나 Pod 사이 통신에서 패킷이 잘린다 | 설계 전에 스파이크로 확인한다: VM을 만든 뒤 `tailscale ping`으로 왕복 지연을 재고, Cilium MTU(안 1230 = Tailscale 1280 − VXLAN 50)로 큰 패킷이 통과하는지 본다 |
| Google Cloud 체험 크레딧이 2027-02-28에 끝난다 | 체험 계정을 유료로 올리지 않으면 리소스가 멈춘다고 알고 있다(문서는 확인 전). control plane이 멈추면 cluster를 다룰 수 없다 | control plane은 크레딧이 끝난 뒤에도 계속 둔다 (8.1). 개발자가 늦어도 2027-02-13까지 billing account를 유료 계정으로 올린다 |
| Google Cloud 지출이 무료 몫(달마다 10달러)을 넘는다 | control plane만으로 월 약 38.93달러(4.1 추정)라 무료 몫을 넘는 추가 지출이 생긴다 | 추가 지출은 개발자가 받아들였다 (8.1). 예산 알림을 4.1의 월 추정액에 걸어(budget 하나, 50%, 90%, 100%. SDD 12.1), 추정을 넘으면 원인(트래픽, 디스크)을 본다. (2026-11-30 변경. 이전에는 "예산 알림을 무료 몫 10달러와 4.1의 월 추정액에 걸어"였다. budget을 만들며 하나로 정했다) |
| control plane에서 나가는 트래픽 양을 모른다 | 서울 → 한국 GiB당 0.19달러라 apiserver watch나 metric 수집이 많으면 비용이 예상보다 커진다 | cluster를 띄우고 1주 뒤 청구 보고서로 양을 잰다. 크면 metric 수집 경로를 SDD에서 다시 본다 |
| homelab worker가 한 대뿐인 동안 | 그 노드가 꺼지면 workload와 Prometheus가 같이 멈춰 alert도 나가지 않는다 | 방문자에게는 점검 화면이 나간다. cluster 밖 Google Cloud Monitoring uptime check가 메일로 알린다 (2026-11-30 변경. 이전에는 미결이었다, 8.1) |
| 첫 homelab 노드(노트북) 배터리가 설계 용량의 43% | 정전 때 금방 꺼진다 | 꺼지면 점검 화면이 나간다. 배터리 교체는 운영자가 따로 판단한다 |
| 가정 회선으로 서버를 밖에 여는 방식 | 공유기 포트를 열면 공격 면이 넓어지고, 회선 약관의 서버 운영 조항에 걸릴 수 있다 | Cloudflare Tunnel만 쓰고 공유기 포트를 열지 않는다(kibotos-blog 스파이크에서 확인한 방식). 회선 약관은 확인 전이다 |
| 점검 화면을 Cloudflare Worker로 낸다 | 무료 한도(하루 요청 10만 건, zone 전체 합)를 넘으면 그날 점검 화면이 안 나온다. Stairno가 들어오면 합이 커진다 | 한도를 넘으면 Worker를 건너뛰고 원래 응답이 나가게 설정한다. 하루 요청 수를 7일 재서 한도의 절반을 넘으면 다시 정한다 (SDD 미결) |
| public 레포에 식별 정보나 Secret이 들어간다 | hostname, IP, tunnel ID, 계정 ID, 평문 Secret이 공개 기록에 남는다 | Secret은 SOPS로 암호화하고, 식별 정보 금지 규칙(CONTRIBUTING)과 비밀 검사(gitleaks 같은 도구, STP에서 정함)를 CI에 둔다. 들어간 Secret은 지우는 것이 아니라 교체한다 |
| age 개인 키를 잃는다 | 레포의 Secret을 하나도 풀 수 없어 cluster를 다시 세울 수 없다 | 키는 cluster 밖 두 곳에 보관한다. 보관 위치와 교체 절차는 SMP에 적는다(위치 값은 레포에 넣지 않는다) |
| 상태 있는 workload가 노드를 옮길 수 없다 | 지금 storage는 노드 로컬(local-path)이라 그 노드가 죽으면 Pod가 다른 노드에서 뜨지 못한다 | 상태 있는 workload는 node label로 노드를 고정하고 백업으로 복구한다. shared storage 신호는 8.1 |
| Kubernetes minor 버전이 해마다 세 번쯤 나온다 | 갱신을 미루면 kubeadm이 한 번에 한 minor씩만 올릴 수 있어 밀린 만큼 작업이 커진다 | 갱신 주기와 절차를 SMP에 넣는다 |
