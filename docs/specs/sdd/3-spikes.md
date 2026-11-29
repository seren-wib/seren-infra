## 3. 스파이크

<!-- [interaction] SPMP가 핵심 불확실성을 적었을 때만. 코드는 spikes/<name>/. -->

SPMP 5가 "설계 전에 스파이크로 확인한다"고 적은 위험 둘과, SDD를 쓰며 나온 Gateway 질문 하나, 블로그 빌드 자리를 정하며 나온 BuildKit 질문 하나(3.4, 2026-11-30 추가)다. 셋 다 control plane VM과 homelab worker가 있어야 돌릴 수 있어 아직 돌리지 않았다. 구현 순서 1(SPMP 3)에서 VM을 만든 직후, cluster 설정을 커밋하기 전에 돌린다. 결과가 나오면 결론과 결과 표를 채우고, 설계를 바꿔야 하면 12절에 새 항목을 단다.

이미 확인한 것은 kibotos-blog 스파이크에 있고 여기서 다시 돌리지 않는다: Tunnel로 공유기 포트 없이 HTTPS 200 (kibotos-blog SDD 3.2), 점검 Worker가 origin이 꺼졌을 때 503을 주고 켜졌을 때 응답을 바꾸지 않음 (kibotos-blog SDD 3.3, 13/13), 같은 Tunnel의 connector 둘에 요청이 나뉘지 않음과 `cloudflared`가 SIGTERM에 진행 중 요청을 끝냄 (kibotos-blog SDD 3.4).

### 3.1 control plane 디스크의 fsync 지연

- 질문: control plane VM의 Balanced PD와 Standard PD에서 etcd WAL fsync 지연이 etcd 권장값(fsync 99번째 백분위 10 ms 미만) 안에 드는가.
- 결론: **두 디스크 모두 `fio` fdatasync 99번째 백분위가 10 ms 미만이다(Balanced PD 2.21 ~ 2.28 ms, Standard PD 2.38 ~ 2.47 ms). `kubeadm init` 뒤 하루 측정(3단계)은 아직이다.** (2026-11-30 변경. 이전에는 "아직 돌리지 않았다"였다)
- 방법: control plane VM(e2-medium, 서울)에 두 디스크를 붙이고 etcd 문서가 권하는 `fio` 명령(`--fdatasync=1`, 블록 2300 바이트, 22 MiB)을 디스크마다 3회 돌린다. 그다음 고른 디스크에서 `kubeadm init` 뒤 `etcd_disk_wal_fsync_duration_seconds` 99번째 백분위를 하루 잰다.
- 결과:

| 단계 | 확인 | 결과 |
| --- | --- | --- |
| 1 | Balanced PD `fio` fdatasync 99번째 백분위 | 2.278, 2.212, 2.245 ms. 3/3 통과 (2026-11-30) |
| 2 | Standard PD `fio` fdatasync 99번째 백분위 | 2.474, 2.409, 2.376 ms. 3/3 통과 (2026-11-30) |
| 3 | 고른 디스크에서 하루 동안 etcd WAL fsync 99번째 백분위 | 진행 중. `kubeadm init` 직후(2026-11-30 04:01 KST) etcd metrics(`127.0.0.1:2381`)의 `etcd_disk_wal_fsync_duration_seconds` bucket을 기록했다(fsync 872회). 24시간 뒤 다시 받아 두 시점의 bucket 차이로 99번째 백분위를 낸다 |

- 1·2단계 조건 (2026-11-30): Ubuntu Server 26.04 LTS, fio 3.41. 시험 디스크는 부팅 디스크와 따로 붙인 30 GiB 두 개(ext4)이고, VM에 다른 workload가 없었다(kubeadm 전). 명령은 `fio --rw=write --ioengine=sync --fdatasync=1 --directory=<mount>/test-data --size=22m --bs=2300 --name=mytest`이고 startup script로 디스크마다 3회 돌려 직렬 포트 1 로그에서 읽었다. 한 회차는 12 ~ 13초다. fdatasync 최댓값은 회차마다 5.7 ~ 208 ms였다. 부하가 있을 때와 더 긴 구간은 안 쟀다.
- 설계에 반영한 사실: 부팅 디스크는 Balanced PD 30 GiB다 (12.1, 2026-11-30). 두 디스크가 다 통과했고, Standard PD를 고르지 않은 이유는 12.1에 있다.
- 남은 선택: 없음. 3단계 결과가 10 ms를 넘으면 SSD PD를 본다(단가는 SPMP 4에 없다). (2026-11-30 변경. 이전에는 "디스크 종류와 크기 (12.2). 둘 다 10 ms를 넘으면 SSD PD를 본다(단가는 SPMP 4에 없다)"였다)

### 3.2 서울 control plane과 homelab 사이 Tailscale 지연과 MTU

- 질문: 서울 VM과 homelab 사이 Tailscale 왕복 지연이 kubelet과 kube-apiserver 통신에 문제가 없는 수준이고, Cilium MTU 1230에서 큰 응답이 잘리지 않는가 (NFR-14).
- 결론: **아직 돌리지 않았다.**
- 방법: VM과 homelab 노드에 Tailscale을 올리고 `tailscale ping` 100회로 왕복 지연과 direct·DERP 여부를 본다. 외부 IPv4가 있을 때와 없을 때(Cloud NAT) 각각 잰다. cluster를 세운 뒤 두 노드의 시험 Pod 사이에서 10 MB 응답 `curl`을 10회 받는다.
- 결과:

| 단계 | 확인 | 결과 |
| --- | --- | --- |
| 1 | `tailscale ping` 왕복 지연 중앙값과 최댓값, direct 여부 (외부 IPv4 있음) | 안 돌림 |
| 2 | 같은 값 (외부 IPv4 없음, Cloud NAT) | 안 돌림 |
| 3 | MTU 1230에서 10 MB 응답 10회가 끝까지 받아지는가 | 안 돌림 |

- 참고 (스파이크가 아님, 2026-11-30): control plane VM이 tailnet에 붙은 직후 개발자 데스크톱에서 VM으로 `tailscale ping` 5회를 했다. 처음 4회는 DERP relay를 거쳐 64 ~ 66 ms, 5회째는 직접 연결이 맺혀 7 ms였다. 외부 IPv4는 있는 상태였다. 1단계(homelab 노드와 100회)는 아직이다.
- 설계에 반영한 사실: 없음.
- 남은 선택: control plane VM 외부 IPv4 (12.2), MTU 값 (12.2).

### 3.3 Cilium Gateway API의 route별 access log와 backend 없을 때 응답

- 질문: Cilium의 Gateway API 구현에서 (1) route나 namespace마다 요청 기록을 끌 수 있는가 (FR-17, FR-18), (2) backend Pod가 0개일 때 Gateway가 어떤 상태 코드를 주고 그것이 Tunnel을 거쳐 Worker에 어떤 코드로 닿는가 (FR-22), (3) 기본 차단 namespace가 Gateway 요청만 받는 정책이 맞는가 (FR-9).
- 결론: **아직 돌리지 않았다.**
- 방법: cluster에 Cilium Gateway API를 켜고 시험 namespace 둘에 HTTPRoute를 단다. 한쪽만 기록을 끄고 각 10건을 보낸 뒤 Gateway(Envoy) 로그와 Hubble flow를 센다. 시험 Deployment의 replica를 0으로 줄이고 Tunnel을 거쳐 Worker 단위 테스트용으로 상태 코드를 기록한다.
- 결과:

| 단계 | 확인 | 결과 |
| --- | --- | --- |
| 1 | 기록을 끈 route의 Gateway 로그 줄 수 (목표 0) | 안 돌림 |
| 2 | 기록을 끈 namespace의 Hubble L7 HTTP flow 수 (목표 0) | 안 돌림 |
| 3 | replica 0일 때 Gateway 응답 코드와 Worker가 받는 코드 | 안 돌림 |
| 4 | 기본 차단 namespace에 `reserved:ingress` 허용 CiliumNetworkPolicy만 두고 Gateway 경유 요청이 200인가 | 안 돌림 |

- 설계에 반영한 사실: 없음.
- 남은 선택: route별 기록 끄기가 안 되면 Gateway 구현을 Envoy Gateway로 바꿀지 (12.2). origin-down 코드 목록 (12.2).

### 3.4 콘텐츠 노드에서 BuildKit rootless (2026-11-30 추가)

- 질문: 콘텐츠 노드(homelab-01, Ubuntu 26.04, `kernel.apparmor_restrict_unprivileged_userns = 1`)의 빌드 namespace에서 BuildKit rootless가 블로그 Dockerfile을 빌드하려면 NFR-26의 예외 네 칸 중 무엇이 필요한가. 빌드 Pod가 실제로 연결하는 대상은 어디인가.
- 결론: **아직 돌리지 않았다.**
- 방법: `platform/argocd/build-namespace-pods.yaml`과 빌드 namespace가 cluster에 들어간 뒤, `moby/buildkit` rootless image로 COPY만 있는 시험 Dockerfile을 push 없이 빌드한다. 모든 변형은 `capabilities.drop: [ALL]`이다. 실패하면 오류 문구로 seccomp, AppArmor, capability 중 어디서 막혔는지 가른다. 각 Pod의 Hubble flow로 나가는 대상을 센다.
- 결과:

| 단계 | 확인 | 결과 |
| --- | --- | --- |
| 1 | seccomp·AppArmor `Unconfined`, `add: [SETUID, SETGID]`, `allowPrivilegeEscalation` 기본값으로 빌드 성공 | 안 돌림 |
| 2 | 1에서 AppArmor를 `Localhost` `rootlesskit`으로 | 안 돌림 |
| 3 | 2에서 `add`를 빼고 | 안 돌림 |
| 4 | 2에서 `allowPrivilegeEscalation: false`로 | 안 돌림 |
| 5 | 2에서 seccomp를 노드에 둔 `Localhost` profile로 (되면 `baseline` 후보, 12.2) | 안 돌림 |
| 6 | RUN 단계에서 buildkitd의 registry 인증 파일이 읽히는지 (가짜 token) | 안 돌림 |
| 7 | 빌드 Pod가 연결한 FQDN 목록 | 안 돌림 |

- 설계에 반영한 사실: 없음.
- 남은 선택: 성공한 가장 좁은 조합으로 `build-namespace-pods`의 예외와 NFR-26을 줄인다 (12.2). 5가 되면 빌드 namespace를 `baseline` enforce로 올린다. 6이 읽히면 push를 다른 container로 뺀다 (12.2).
