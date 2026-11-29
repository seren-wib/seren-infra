### 4.1 cluster와 노드 (FR-1 ~ FR-7)

| 항목 | 내용 |
| --- | --- |
| 책임 | control plane 하나와 worker node들을 만들고 붙이고 뺀다. 노드 label로 provider와 storage를 가른다. PVC에 volume을 붙인다 |
| 제공 인터페이스 | kube-apiserver(Tailscale 안 6443), node label `provider`·`storage`·`content`, StorageClass `local-path`. FR-1 ~ FR-7 |
| 의존 | Tailscale(node IP, 운영 접근), 프로젝트 격리(Cilium 위에서 NetworkPolicy), Argo CD(설치 뒤 나머지 구성) |
| 구현 모듈 | `bootstrap/kubeadm/init.yaml`, `bootstrap/kubeadm/join.yaml`, `bootstrap/node/setup.sh`, `bootstrap/cilium/values.yaml`, `platform/storage/` |

#### 4.1.1 구성

```yaml
# bootstrap/kubeadm/init.yaml (값의 모양. 실제 이름과 주소는 레포 밖)
apiVersion: kubeadm.k8s.io/v1beta4
kind: ClusterConfiguration
controlPlaneEndpoint: <고정 DNS 이름>:6443   # IP 아님 (FR-1)
networking:
  podSubnet: 10.32.0.0/12                     # NFR-13 검사 대상
  serviceSubnet: 10.96.0.0/12
etcd:
  local: {}                                   # stacked etcd
---
kind: InitConfiguration
localAPIEndpoint:
  advertiseAddress: <그 노드의 Tailscale 주소>      # kube-apiserver와 etcd도 tailnet 주소 (2026-11-30 추가)
nodeRegistration:
  kubeletExtraArgs:
    - name: node-ip
      value: <그 노드의 Tailscale 주소>      # FR-3
  taints:
    - key: node-role.kubernetes.io/control-plane
      effect: NoSchedule                      # FR-2, kubeadm 기본값을 명시
skipPhases: [addon/kube-proxy]                # Cilium이 대신한다
```

- `<고정 DNS 이름>`은 Tailscale MagicDNS 이름이 아니라 운영자가 가진 DNS 레코드다. control plane VM을 바꾸면 레코드만 새 VM의 Tailscale 주소로 바꾼다 (FR-6). 이름과 주소는 레포에 넣지 않고, `init.yaml`은 `envsubst`로 채워 쓴다 (DR-2).
- Cilium: `kubeProxyReplacement: true`, `k8sServiceHost: auto`, `routingMode: tunnel`, `tunnelProtocol: vxlan`, `MTU: 1230`, `ipam.mode: kubernetes`, `hubble.enabled: true`, `gatewayAPI.enabled: true`. MTU는 3.2에서 잰다. (2026-11-30 변경. 이전에는 MTU 키를 `mtu`로 적었는데 chart의 키는 `MTU`다. `k8sServiceHost: auto`(kubeadm이 만든 `kube-public/cluster-info`에서 endpoint를 읽음)와 `ipam.mode: kubernetes`(Pod CIDR을 kubeadm `podSubnet`에서 받음)를 더했다, 12.1)
- node label (Claude Opus 5.5 결정, 개발자 위임. 12.1):

| label | 값 | 누가 붙이나 | 쓰는 곳 |
| --- | --- | --- | --- |
| `provider` | `homelab`, `gcp`, `aws` | join 절차 (FR-4) | Prometheus 배치 (FR-38), 비용과 지연 구분 |
| `storage` | `local-disk` (storage 전용 disk나 partition이 있음), `none` | join 절차 (FR-4) | local-path PV를 둘 노드 고르기 |
| `content` | `kibotos-blog` | 운영자, 콘텐츠 폴더가 있는 노드에만 | 콘텐츠 백업 CronJob과 블로그 빌드 Job의 nodeSelector (DR-7) |

#### 4.1.2 control plane 만들기 (FR-1, FR-2)

- 경로: 운영자가 control plane VM에서 `kubeadm init --config init.yaml`을 한 번 돌린다.
- 입력: 빈 Ubuntu VM(노드 기본 설정 스크립트를 돌린 뒤), 채운 `init.yaml`.
- 처리: kubeadm이 인증서, stacked etcd, kube-apiserver, kube-scheduler, controller-manager를 static Pod로 띄운다. 그 뒤 운영자가 `bootstrap/cilium`을 Helm으로 넣고 `bootstrap/argocd`로 Argo CD와 root Application을 넣는다. 이후 설정은 전부 Argo CD가 넣는다.
- 응답: control plane 노드 `Ready`, taint `node-role.kubernetes.io/control-plane:NoSchedule`.
- 오류: Cilium 전에는 노드가 `NotReady`다(CNI 없음). 정상이다. `kubeadm init`이 실패하면 `kubeadm reset` 뒤 다시 한다.

#### 4.1.3 worker node 붙이기 (FR-3, FR-4)

- 경로: 운영자가 새 노드에서 `bootstrap/node/setup.sh`를 돌리고 `kubeadm join --config join.yaml`을 돌린다.
- 입력: 노드의 provider와 storage 값, 만료 1시간짜리 bootstrap token(레포 밖)과 control plane `ca.crt` 공개 키의 sha256. (2026-11-30 변경. 이전에는 "control plane이 낸 bootstrap token(24시간 유효, 레포 밖)"이었다. SIP 3.4의 4에서 VM의 admin kubeconfig를 지워 VM의 `kubeadm token create`가 안 된다)
- 처리: `setup.sh`가 swap 끄기, containerd, kubelet·kubeadm, Tailscale(노드 tag `tag:k8s-node`), open-iscsi, NFS client를 깔고, sshd를 Tailscale 주소에서만 듣게 하고, 호스트 방화벽(ufw)에서 `tailscale0`과 Pod CIDR 말고 들어오는 연결을 막는다(운영 접근). (2026-11-30 변경. 이전에는 Pod CIDR 허용이 없었다. Pod가 노드의 kubelet과 kube-apiserver에 닿아야 한다, 12.1) homelab, Google Cloud, AWS 모두 같은 스크립트다. 노드가 이미 `tag:k8s-node`로 tailnet에 붙어 있으면 `tailscale up`을 건너뛴다(control plane VM은 스크립트보다 먼저 손으로 붙인다, SIP 3.4의 1, 12.1) (2026-11-30 추가). `join.yaml`의 `kubeletExtraArgs`가 `node-ip`(Tailscale 주소)와 `node-labels`(`provider=<값>,storage=<값>`)를 준다.
- 응답: 노드 `Ready`, `InternalIP`가 `100.64.0.0/10` 안, `kubectl get nodes -L provider,storage`에 두 칸이 찬다.
- 오류: token이 만료되면 운영자 노트북에서 token Secret을 새로 만든다 (SMP 3.2). (2026-11-30 변경. 이전에는 "control plane에서 `kubeadm token create --print-join-command`로 새로 받는다"였다) kubelet이 `node-labels`로 `node-role` 같은 예약 label은 못 붙이므로 그런 label은 쓰지 않는다.

#### 4.1.4 worker node 빼기 (FR-5)

- 경로: 운영자가 `kubectl drain <node> --ignore-daemonsets --delete-emptydir-data` → `kubectl delete node <node>` → 그 노드에서 `kubeadm reset`과 Tailscale 기기 삭제.
- 처리: drain이 PodDisruptionBudget을 지키며 Pod를 다른 노드로 옮긴다. replica 2 이상인 workload는 PDB `maxUnavailable: 1`을 manifest에 둔다(workload contract).
- 오류: local-path PV를 쓰는 Pod는 다른 노드로 옮겨 가지 못하고 `Pending`이 된다. 그런 workload가 있는 노드는 빼기 전에 Velero로 그 PV를 백업하고 운영자가 옮긴다 (백업).

#### 4.1.5 control plane machine type 바꾸기 (FR-6)

- 경로: Google Cloud 콘솔이나 `gcloud`로 VM 정지 → machine type 변경 → 시작.
- 처리: 디스크와 Tailscale 주소가 그대로라 endpoint DNS를 바꿀 필요가 없다. etcd 데이터와 인증서도 디스크에 남는다.
- 응답: 모든 노드 `Ready`, Argo CD Application 목록이 같다. 정지한 동안 떠 있던 workload는 계속 응답한다 (NFR-9).
- 오류: VM을 다른 VM으로 바꾸는 경우(디스크가 바뀜)는 이 절차가 아니라 etcd snapshot 복원이다. 절차는 SMP에 둔다.

#### 4.1.6 PVC와 StorageClass (FR-7)

- StorageClass `local-path`(rancher local-path-provisioner)를 기본 StorageClass로 둔다. 경로는 노드의 storage 전용 disk나 partition 아래이고, `storage=local-disk` 노드에만 PV를 만든다(`nodePathMap`과 `allowedTopologies`). (2026-11-30 변경. 이전에는 "storage 전용 disk 아래"였다. homelab 노드는 partition이고 경로는 `/srv/local-path`다, 12.1) PV의 type은 `local`이다(`defaultVolumeType: local`). `hostPath` type이면 Velero file system backup이 건너뛴다 (2026-11-30 추가, 12.1).
- PVC는 StorageClass 이름으로만 요청한다 (DR-8). Longhorn으로 바꿀 때는 StorageClass만 바꾼다 (SPMP 8.1).
- local-path PV는 노드에 묶여 있어 그 노드가 없어지면 데이터도 없다. 백업은 백업 부품이 맡는다.

#### 4.1.7 시퀀스

worker node 붙이기 (UC-2).

```mermaid
sequenceDiagram
  participant O as 운영자
  participant N as 새 노드
  participant TS as Tailscale
  participant CP as kube-apiserver
  O->>N: setup.sh (containerd, kubelet, Tailscale, iSCSI, NFS)
  N->>TS: tailscale up (tag:k8s-node)
  O->>CP: bootstrap token Secret 만들기 (kubectl)
  O->>CP: ca.crt 공개 키 sha256 (SSH)
  O->>N: kubeadm join (node-ip, node-labels)
  N->>CP: TLS bootstrap (Tailscale 위 6443)
  CP-->>N: kubelet 인증서
  N->>CP: Node 등록 (provider, storage label)
  Note over N: Cilium DaemonSet이 뜨면 Ready
```
