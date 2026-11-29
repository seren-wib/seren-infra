## 5. 호환 확인 기록

실제 노드와 cluster에서만 볼 수 있는 runtime 위험이다. 아직 cluster가 없어 결과 칸은 비어 있다. 날짜 칸의 "cluster 구축 뒤"는 그 확인을 하는 시점이고, 하면 날짜와 잰 값으로 바꾼다. 스파이크로 보는 것(etcd fsync, Tailscale MTU, Gateway 동작)의 방법은 SDD 3이고, 결과는 SDD 3에 적고 여기에는 결론 한 줄만 둔다.

| 날짜 | 환경 | 확인 | 결과 |
| --- | --- | --- | --- |
| control plane VM을 만든 직후 | Google Cloud 서울 | Ubuntu Server 26.04 LTS image가 Compute Engine 공개 image에 있고, 고른 Kubernetes minor의 kubeadm, kubelet, containerd 패키지가 그 OS에 설치된다 (1.1) | 안 잼 |
| control plane VM을 만든 직후 | control plane VM | 디스크 종류마다 `fio` fdatasync 99번째 백분위가 10 ms 미만인지 (SDD 3.1, SDD 12.2) | 안 잼 |
| cluster 구축 뒤 | 모든 노드 | 노드 kernel이 고른 Cilium 버전의 요구(eBPF, kube-proxy 대체)를 채우고 `cilium status`가 오류 없다 | 안 잼 |
| cluster 구축 뒤 | homelab ↔ control plane | Tailscale 경로 MTU와 Cilium MTU 1230에서 큰 packet이 조각나지 않는다. 직접 연결인지 DERP relay인지 (SDD 3.2, NFR-14) | 안 잼 |
| cluster 구축 뒤 | homelab | 각 사이트 LAN 대역이 Pod CIDR `10.32.0.0/12`, Service CIDR `10.96.0.0/12`와 겹치지 않는다 (NFR-13, SDD 12.2) | 안 잼 |
| cluster 구축 뒤 | cluster | Cilium Gateway가 backend 없을 때 내는 응답 코드와, 그 코드가 점검 Worker의 "origin에 닿지 못함" 목록에 있는지 (SDD 3.3, SDD 12.2) | 안 잼 |
| cluster 구축 뒤 | cluster | Cilium Gateway에서 route나 namespace마다 요청 기록을 끌 수 있는지 (FR-17, SDD 3.3) | 안 잼 |
| cluster 구축 뒤 | 모든 노드 | 노드 CPU 아키텍처와 쓰는 image(`cloudflared`, `rclone/rclone`, platform chart의 image, 프로젝트 image)의 아키텍처가 맞는다 | 안 잼 |
| cluster 구축 뒤 | homelab | 노트북 덮개를 닫고 충전 한도를 건 상태로 7일 돌려 노드가 `NotReady`가 된 적이 없다 (3.5의 1) | 안 잼 |
| cloud worker를 붙인 날 | homelab ↔ cloud | 사이트가 다른 노드 사이 Pod 통신과 지연 (STP 8 순서 12, SDD 12.2) | 안 잼 |

### 5.1 발견

아직 없다. 확인하다 문제가 나오면 번호를 붙여 적고, 설계를 바꾸면 SDD 12.1에 새 항목을 단다.
