## 5. 호환 확인 기록

실제 노드와 cluster에서만 볼 수 있는 runtime 위험이다. 아직 cluster가 없어 결과 칸은 비어 있다. 날짜 칸의 "cluster 구축 뒤"는 그 확인을 하는 시점이고, 하면 날짜와 잰 값으로 바꾼다. 스파이크로 보는 것(etcd fsync, Tailscale MTU, Gateway 동작)의 방법은 SDD 3이고, 결과는 SDD 3에 적고 여기에는 결론 한 줄만 둔다.

| 날짜 | 환경 | 확인 | 결과 |
| --- | --- | --- | --- |
| control plane VM을 만든 직후 | Google Cloud 서울 | Ubuntu Server 26.04 LTS image가 Compute Engine 공개 image에 있고, 고른 Kubernetes minor의 kubeadm, kubelet, containerd 패키지가 그 OS에 설치된다 (1.1) | 일부. image는 있다(2026-11-30, 그 image로 VM을 만들었다). 패키지 설치는 안 잼 |
| control plane VM을 만든 직후 | control plane VM | 디스크 종류마다 `fio` fdatasync 99번째 백분위가 10 ms 미만인지 (SDD 3.1, SDD 12.2) | 통과 (2026-11-30). Balanced PD 2.21 ~ 2.28 ms, Standard PD 2.38 ~ 2.47 ms, 3회씩 6회 모두 10 ms 미만 (SDD 3.1) |
| cluster 구축 뒤 | 모든 노드 | 노드 kernel이 고른 Cilium 버전의 요구(eBPF, kube-proxy 대체)를 채우고 `cilium status`가 오류 없다 | 안 잼 |
| cluster 구축 뒤 | homelab ↔ control plane | Tailscale 경로 MTU와 Cilium MTU 1230에서 큰 packet이 조각나지 않는다. 직접 연결인지 DERP relay인지 (SDD 3.2, NFR-14) | 안 잼 |
| cluster 구축 뒤 | homelab | 각 사이트 LAN 대역이 Pod CIDR `10.32.0.0/12`, Service CIDR `10.96.0.0/12`와 겹치지 않는다 (NFR-13, SDD 12.2) | 안 잼 |
| cluster 구축 뒤 | cluster | Cilium Gateway가 backend 없을 때 내는 응답 코드와, 그 코드가 점검 Worker의 "origin에 닿지 못함" 목록에 있는지 (SDD 3.3, SDD 12.2) | 안 잼 |
| cluster 구축 뒤 | cluster | Cilium Gateway에서 route나 namespace마다 요청 기록을 끌 수 있는지 (FR-17, SDD 3.3) | 안 잼 |
| cluster 구축 뒤 | 모든 노드 | 노드 CPU 아키텍처와 쓰는 image(`cloudflared`, `rclone/rclone`, platform chart의 image, 프로젝트 image)의 아키텍처가 맞는다 | 안 잼 |
| cluster 구축 뒤 | homelab | 노트북 덮개를 닫고 충전 한도를 건 상태로 7일 돌려 노드가 `NotReady`가 된 적이 없다 (3.5의 1) | 안 잼 |
| cloud worker를 붙인 날 | homelab ↔ cloud | 사이트가 다른 노드 사이 Pod 통신과 지연 (STP 8 순서 12, SDD 12.2) | 안 잼 |

### 5.1 발견

확인하다 문제가 나오면 번호를 붙여 적고, 설계를 바꾸면 SDD 12.1에 새 항목을 단다. (2026-11-30 변경. 이전에는 앞에 "아직 없다."가 있었다)

1. (2026-11-30, homelab 노트북에 SSH로 접속해 잼) 디스크는 SATA SSD 하나(238.5 GB)이고 partition은 EFI system partition 1 GiB와 `/` 237.4 GiB 둘이다(`/` 사용 14 GB). 3.5의 1과 SDD 4.1.6이 전제한 storage 전용 disk나 partition이 없다. 어떻게 둘지(`/`를 줄여 partition을 나누기, disk 더하기)는 3.5의 1을 하면서 정하고, 정하면 SDD 12.1에 항목을 단다. 같은 날 잰 것: 충전 한도는 kernel의 `charge_control_end_threshold`로 걸 수 있고 값은 80이다(그 값에서 실제로 충전이 멈추는지는 안 쟀고, 개발자가 재지 않기로 했다). 덮개는 logind 설정이 덮개 닫힘을 무시한다. 같은 날 덮개를 닫고 2분 22초 뒤 suspend 0회이고 새 SSH 접속이 됐다. (2026-11-30 변경. 이전에는 충전 한도 괄호가 "그 값에서 실제로 충전이 멈추는지는 안 쟀다"였고 덮개 문장 끝에 "(덮개를 닫은 채 SSH가 유지되는지는 안 쟀다)"가 있었다) 3.5의 1 상태 칸은 남은 확인이 끝난 뒤 고친다. (2026-11-30 진행: `/`를 줄여 나누기로 정했고 했다. 2, 3.5의 1, SDD 12.1)
2. (2026-11-30, `/` 축소와 storage partition) 방법: Ubuntu Server 26.04.1 live 환경(설치는 진행하지 않음, `e2fsck` 1.47.2로 노드와 같음)으로 부팅해 `e2fsck -f -p` → `resize2fs` 80G → `sfdisk`로 partition 2를 같은 시작 sector에서 80 GiB로 줄였다. 전에 `/etc`, `/home`, `/root`와 partition table을 운영자 PC에 받았다(1,865개 항목, 노드의 파일 수와 같음. 복원은 시험하지 않았다). 줄인 직후 `e2fsck -f -n`이 block bitmap 차이 1개(사용 중 표시인데 가진 inode가 없는 block)를 내 종료 코드 4였다. `dmesg`의 I/O·ext4 error는 0건이었고 원인은 모른다(줄이기 전 `e2fsck`는 종료 코드 0이었다). 개발자 승인 뒤 `e2fsck -f -y`로 고치자(extent tree 최적화 3개 포함) 다시 검사한 종료 코드가 0이었다. 읽기 전용 mount에서 `dpkg --verify` 출력 0줄(패키지 769개), `md5sum`으로 따로 대조한 115,379개 중 115,377개가 일치했고 나머지 2개는 `dpkg-divert`된 vim 문서라 divert를 반영한 기대값과 같았다. `/etc`, `/home`, `/root`는 백업과 차이 0건이었다. 그 뒤 partition 3을 만들어 ext4로 format했다. 재부팅 뒤 `lsblk`: ESP 1 GiB `/boot/efi`, 80 GiB `/`, 157.4 GiB `/srv/local-path`. `df -B1`: `/`는 83,418,832,896 byte 중 13,301,096,448 사용, `/srv/local-path`는 165,241,868,288 byte 중 2,125,824 사용, 156,771,340,288 가용. `fstab`에는 filesystem UUID로 `/srv/local-path ext4 defaults,nofail 0 2` 한 줄을 더했고 mount 전의 빈 디렉터리에는 `chattr +i`를 걸었다. 마지막 재부팅은 161초 뒤 tailnet SSH가 됐고 `/srv/local-path`가 자동으로 붙었다. 같이 본 것: 부팅의 userspace 2분 6.6초 동안 `systemd-networkd-wait-online`이 실패로 끝났고(줄이기 전 부팅에도 실패 상태였다), 화면 backlight를 끄는 unit은 이 재부팅에서 backlight 장치가 생기기 전에 실행돼 실패했다(그 앞 부팅에서는 성공). 둘 다 이번에 고치지 않았다. LAN 주소는 DHCP라 작업 중에 바뀌었다
