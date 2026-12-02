## 1. 환경

운영 환경은 cluster 하나다. staging cluster는 두지 않고, 시험은 운영 cluster의 시험 namespace(`test-` 접두어)와 CI runner 안의 kind cluster에서 한다 (SDD 10, SDD 11.2, STP 1). 주소 칸에는 이름과 값이 어디 있는지만 적는다. hostname, IP 주소, tailnet 주소, tunnel ID, 계정 ID는 이 레포에 넣지 않는다 (DR-2).

```mermaid
flowchart LR
  subgraph laptop[운영자 노트북]
    kubectl[kubectl, helm, sops, age]
    kind[(kind 시험 cluster)]
  end
  subgraph ci[GitHub Actions]
    check[check.yml: 검사, kind]
    wd[worker-deploy.yml]
  end
  subgraph cf[Cloudflare]
    worker[점검 Worker]
    tunnel[Tunnel]
  end
  subgraph gcp[Google Cloud 서울]
    cp["control plane VM (e2-medium, taint)"]
    gcs[(Cloud Storage bucket)]
  end
  subgraph home[homelab]
    w1["worker node (provider=homelab)"]
  end
  subgraph later[구현 순서 6]
    gw["Google Cloud worker VM (provider=gcp)"]
    aw["AWS EC2 (provider=aws)"]
  end
  kubectl -- Tailscale 6443 --> cp
  w1 -- Tailscale --> cp
  gw -. Tailscale .-> cp
  aw -. Tailscale .-> cp
  worker --> tunnel --> w1
  w1 -- Velero --> gcs
  w1 -- rclone --> drive[(Google Drive)]
  wd --> worker
  w1 -- Argo CD pull --> repo[(seren-infra main)]
```

| 환경 | 주소 | 용도 | 배포 방법 |
| --- | --- | --- | --- |
| 로컬 | 운영자 노트북 | 단위 테스트(`npm test`), kind 시험 cluster(STP 3, STP 8 순서 9), 점검 Worker의 `wrangler dev` | 운영자가 명령으로 돌린다. 운영 cluster에 닿지 않는다 |
| CI | GitHub Actions의 GitHub 호스팅 runner | PR과 `main` push 검사(STP 7.1의 1 ~ 7), runner 안 kind cluster | 배포하지 않는다. cluster 자격 증명이 없다 (NFR-5). 점검 Worker만 `worker-deploy.yml`이 올린다 |
| 운영 cluster | kube-apiserver는 고정 endpoint DNS 이름의 6443, Tailscale 안에서만 닿는다. 이름은 운영자 DNS에 있다 (SDD 10) | 모든 프로젝트 workload와 platform 구성 요소 | `main` 머지 → Argo CD 자동 sync (2절). `bootstrap/`만 운영자가 손으로 적용한다 (3절) |
| 운영 cluster의 시험 namespace | 같은 cluster, namespace `test-*`. 시험 hostname 하나(이름은 레포 밖) | 종단 테스트(STP 5)와 리허설(STP 8). 시험 프로젝트 `projects/test-smoke/` | 프로젝트와 같다(PR 머지) |
| Cloudflare | 운영 zone 하나. Worker route는 프로젝트 hostname마다 | 방문자 경로의 앞단(Tunnel, 점검 Worker, zone 설정) | Worker는 `worker-deploy.yml`, Tunnel ingress는 SOPS 파일(Argo CD), zone 설정은 운영자가 대시보드에서 (2절) |

preview 환경은 두지 않는다. 프로젝트 레포의 preview는 그 프로젝트의 SIP가 정한다.

### 1.1 노드

| 노드 | provider label | 어디 | 역할 | 언제 |
| --- | --- | --- | --- | --- |
| control plane VM | 없음 (control plane) | Google Cloud 서울 region(asia-northeast3), e2-medium(4 GB). 체험 크레딧이 끝난 뒤에도 유지한다 (SPMP 8.1) | kube-apiserver, stacked etcd, scheduler, controller-manager. taint `node-role.kubernetes.io/control-plane:NoSchedule`을 유지하고 workload를 올리지 않는다 (FR-2, DR-5) | 구현 순서 1 |
| homelab worker | `homelab` | 집 | 모든 workload. Prometheus 계열은 여기에만 둔다 (FR-38). 콘텐츠 폴더가 있는 노드는 `content=kibotos-blog` | 구현 순서 1 |
| Google Cloud worker VM | `gcp` | Google Cloud. machine type 미정 (SPMP 4, 8.2) | Pod 자리가 모자랄 때 worker | 구현 순서 6 |
| AWS EC2 | `aws` | AWS. instance 크기 미정 | 크레딧이 있는 동안 worker | 구현 순서 6. 무료 플랜 기간 2027-04-26까지 (SPMP 3) (2026-11-30 변경. 이전에는 "크레딧 잔액과 만료일 확인 전"이었다) |

- 모든 노드는 Tailscale 주소를 node IP로 쓰고(FR-3), `provider`와 `storage` label을 join 때 받는다(FR-4, SDD 4.1.1).
- 노드 OS는 모든 노드가 Ubuntu Server 26.04 LTS다. kibotos-blog 스파이크가 기본 노드와 추가 노드 둘 다 26.04로 돌렸고, control plane과 worker가 같은 노드 기본 설정 스크립트를 쓴다 (SPMP 8.1의 Ubuntu 결정). kubeadm, containerd, Cilium이 이 버전에서 도는지는 5절에서 cluster를 세운 뒤 적는다. (2026-11-29 kibotos-blog SIP 1.2:43에서 옮김) (Claude Opus 5.5 결정, 개발자 위임. 버전 번호만 위임받아 정했고 Ubuntu는 SPMP 8.1의 개발자 결정이다)

### 1.2 소프트웨어

버전은 구현 순서 1 ~ 4에서 고르고 이 표에 적는다. CI의 kind node image와 Cilium chart는 운영 값과 같은 버전으로 고정한다 (STP 7.1). 버전 칸이 빈 행은 아직 고르지 않은 것이다. (2026-11-30 변경. 구현 순서 1에서 containerd, Kubernetes, Tailscale, Cilium 버전을 정했다. 고른 이유는 SDD 12.1 "control plane을 세우며 정한 것")

| 소프트웨어 | 어디에 | 버전과 설치 방법 |
| --- | --- | --- |
| containerd | 모든 노드 | 배포판 패키지. `bootstrap/node/setup.sh`가 깐다. Docker Engine은 없다. control plane은 2.2.2(Ubuntu 26.04 패키지, 2026-11-30) |
| kubelet, kubeadm, kubectl | 모든 노드 | Kubernetes 공식 apt 저장소(`pkgs.k8s.io`). minor를 고정하고 `apt-mark hold`로 자동 갱신을 막는다. 올리는 것은 SMP 1. minor는 1.36(`setup.sh`의 `K8S_MINOR`), control plane 버전은 1.36.7(`init.yaml`의 `kubernetesVersion`) (2026-11-30) |
| Tailscale | 모든 노드, 운영자 노트북 | Tailscale apt 저장소. 노드는 `tag:k8s-node`. control plane은 1.104.7 (2026-11-30) |
| open-iscsi, NFS client | 모든 노드 | 배포판 패키지. 지금은 쓰지 않고 Longhorn을 들일 때 쓴다 (SPMP 8.1) |
| ufw | 모든 노드 | 배포판 패키지. `tailscale0` 말고 들어오는 연결을 막고, Pod CIDR로 나가는 Tailscale UDP 41641을 막는다 (SDD 4.1.3, SDD 12.1) |
| Cilium | cluster | Helm chart, `bootstrap/cilium/values.yaml`. 운영자가 한 번 넣는다. chart 1.20.5, Gateway API CRD v1.6.3 standard channel (2026-11-30) |
| Argo CD, KSOPS, Argo CD Image Updater | cluster | Helm chart, `bootstrap/argocd/`. 그 뒤로는 Argo CD가 자기를 관리한다 (`platform/argocd/`). chart `argo/argo-cd` 10.20.0(Argo CD v3.6.3), KSOPS image `viaductoss/ksops:v4.5.1`(2026-11-30). Image Updater chart 1.5.0(v1.5.0), `platform/argocd/image-updater.yaml` |
| local-path-provisioner | cluster | `platform/storage/` (Argo CD) |
| `cloudflared` | cluster | container image, 버전 tag 고정, `--no-autoupdate` (`platform/cloudflared/`) |
| kube-prometheus-stack, Pushgateway | cluster | Helm chart (`platform/monitoring/`) |
| Velero, node-agent | cluster | Helm chart (`platform/velero/`) |
| rclone | cluster | container image `rclone/rclone`, 버전 tag 고정. 콘텐츠 백업 CronJob (`platform/backup-content/`) |
| `wrangler` | CI, 운영자 노트북 | 레포 `package.json`의 개발 의존성 |
| `cloudflared` CLI, `sops`, `age`, `helm`, `velero`, `argocd`, `gcloud` | 운영자 노트북 | 각 배포본. Tunnel 만들기와 DNS route(`cloudflared tunnel ...`)는 노트북에서 한다 |

- 노드에는 `cloudflared`, Node.js, nginx, rclone을 깔지 않는다. 결정과 버린 안은 SDD 12.1의 2026-11-30 "노드 설치물" 항목이다.
