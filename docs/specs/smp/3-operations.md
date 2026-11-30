## 3. 운영 절차

alert는 메일로 오고(SDD 4.6.4), homelab이 통째로 멈춘 것은 cluster 밖 uptime check 메일로 안다(FR-51). 운영자가 cluster에 닿는 길은 Tailscale뿐이고, Tailscale이 끊겼을 때 control plane VM은 Google Cloud 직렬 콘솔, homelab은 노드 앞에서 직접 들어간다 (SRS 7.1, SDD 4.8.3).

### 3.1 장애 전환

이 cluster는 자동 failover가 없다(control plane 하나, SPMP 8.1). 장애마다 사이트가 어떻게 보이는지와 운영자가 할 일이다.

| 장애 | 보이는 것 | 운영자가 하는 일 |
| --- | --- | --- |
| homelab worker 하나가 멈춤 (worker가 그 하나뿐) | 모든 프로젝트가 origin에 닿지 못한다. edge cache에 없는 화면 요청은 점검 Worker의 503 점검 화면이다 (FR-22). Prometheus도 같이 멈춰 cluster 안 alert가 없고 uptime check 메일이 온다 (FR-51) | 노드 전원, 네트워크, `tailscale status`를 본다. 되살아나면 노드 `Ready`와 Pod `Ready`를 보고 SIP 4.2의 재부팅 확인처럼 시험 hostname 200을 본다. 하루 넘게 못 살리면 Google Cloud worker VM을 붙일지 정한다 (SIP 3.11) |
| worker가 둘 이상일 때 하나가 멈춤 | `NodeNotReady` 메일(5분). replica 2 workload는 다른 노드에서 계속 응답한다(NFR-8, 60초 안). `local-path` PV를 쓰는 Pod는 옮겨 가지 못하고 `Pending`이다 | 살릴 수 있으면 살린다. 버릴 노드면 2절의 "worker node 빼기". PV가 걸린 Pod는 Velero 백업에서 다른 노드로 되살린다(3.2) |
| `cloudflared` replica가 모두 내려감 | Cloudflare가 530을 주고 점검 Worker가 점검 화면을 낸다 (SDD 4.3.2) | `kubectl -n cloudflared get pods`, 로그. 자격 증명 오류면 SOPS 파일과 `cloudflared tunnel info`를 본다 |
| control plane VM이 멈춤 (디스크는 그대로) | 떠 있는 workload는 계속 응답한다 (NFR-9). 배포, 재배치, 장애 노드 Pod 옮기기가 멈춘다. Prometheus의 `TargetDown`(control plane 대상) 메일 | Google Cloud 콘솔에서 VM 상태를 보고 다시 시작한다. Tailscale로 닿지 않으면 직렬 콘솔로 들어간다. 다시 켠 뒤 모든 노드 `Ready`, Application 목록이 같은지 본다 |
| control plane VM 디스크를 잃음 | 위와 같은데 VM을 다시 켤 수 없다 | 3.2의 "control plane VM 바꾸기"의 계획 없는 경우 |
| Tailscale(SaaS) 장애 | 방문자 경로는 Tunnel이라 이미 연결된 노드는 계속 응답한다. 노드끼리 새 연결과 운영자 접근이 안 된다 | 기다린다. 급하면 control plane은 직렬 콘솔, homelab은 노드 앞에서. 공인 주소에 포트를 여는 우회는 하지 않는다 (NFR-1, NFR-2) |
| 새 image가 readiness를 통과하지 못함 | 이전 Pod가 요청을 계속 받는다. 600초 뒤 health `Degraded`가 되고 15분 더 이어지면 `ArgoAppUnhealthy` 메일 (FR-32, SDD 4.6.3) | 3.2의 "image 되돌리기" |
| sync 실패 | `ArgoAppUnhealthy` 메일. 그 Application은 이전 상태다 | SIP 2.1 |
| `NodeDiskHigh`, `NodeMemoryHigh` | 메일 | 어느 Pod인지 Grafana node dashboard로 본다. disk면 image 정리(`crictl rmi --prune`)와 Prometheus TSDB 크기, memory면 requests와 실제 사용을 견준다. 반복되면 2절의 alert 기준값이나 노드 더하기 |
| `ControlPlaneMemoryHigh` | 메일 (NFR-12, 80% 30분) | 2절의 "control plane machine type 바꾸기" |
| `LastSuccessTooOld` (콘텐츠 백업) | 메일. 26시간 넘게 성공이 없다 (FR-41) | `content-backup`은 매일 04:00 Asia/Seoul 실행된다 (2026-11-30 추가). `kubectl -n backup logs job/<마지막 Job>`. 폴더 검사에서 멈췄으면 콘텐츠 폴더를 본다(FR-46, Drive는 그대로다). `invalid_grant`면 token이 끊긴 것이라 SMP 1.3의 `rclone-drive`. 고친 뒤 `kubectl create job --from=cronjob/content-backup`으로 한 번 돌린다 |
| Velero 백업 `PartiallyFailed`이거나 26시간 넘게 성공 없음 | 메일 (SDD 4.7.2) | `velero` `daily` schedule은 매일 03:00 KST (18:00 UTC) 실행된다 (2026-11-30 추가). `velero backup describe <이름> --details`, `velero backup logs`. 인증 오류면 SMP 1.3의 `velero-gcs` |
| `PodUnschedulable` (2026-11-30 추가) | 메일. Pod가 15분 넘게 배치되지 못함 | `kubectl -n <ns> describe pod`의 `FailedScheduling` 이유를 본다. 자원 부족(`Insufficient cpu`, `Insufficient memory`, `Too many pods`)이고 requests를 낮출 수 없으면 cloud worker를 붙인다 (SDD 12.1, SIP 3.11). 다른 이유면 그 원인을 고친다 |
| `JobFailed` | 메일 | 그 Job의 로그. 프로젝트 Job이면 그 프로젝트에 넘긴다 |
| uptime check 실패 메일인데 cluster 안 alert가 없음 | homelab이 멈췄거나, 프로젝트만 응답하지 않거나, Alertmanager가 멈춤 | 시험 hostname과 그 프로젝트 주소를 `curl`해 어느 쪽인지 가른다. Alertmanager만 멈춘 경우는 이 check가 못 잡는다는 것을 받아들였다 (SDD 4.6.5) |

### 3.2 운영자 작업

#### 시험 cluster에 Velero 백업 되살리기 (복구 연습, NFR-17)

STP 8 순서 9의 절차다. 시험 cluster에서는 `cloudflared`와 Argo CD Image Updater를 replica 0으로 둔다. 둘이 뜨면 `cloudflared`가 실제 Tunnel에 connector로 붙어 방문자 요청을 받고, Image Updater가 이 레포 `main`에 커밋한다 (SDD 4.7.3).

1. 운영자 노트북에 kind cluster를 띄우고 worker에 운영과 같은 label(`provider`, `storage`, `content`)을 붙인다.
2. `bootstrap/`의 Argo CD와 `sops-age`를 넣는다. root Application은 시험 cluster용 값으로 넣어 `cloudflared`와 Image Updater를 replica 0으로 둔다. 운영 값 그대로 넣으면 Argo CD가 레포의 replica 2를 바로 적용하므로, 그 값을 바꾸는 자리를 구현 때 `bootstrap/argocd/`에 둔다.
3. Velero를 같은 bucket에 읽기 전용 `BackupStorageLocation`으로 붙이고 `velero restore create --from-backup <마지막 백업>`. 복원 대상에서 `cloudflared`, `argocd` namespace의 Image Updater를 뺀다(`--exclude-namespaces cloudflared`와 Image Updater resource 제외).
4. 모든 Application이 `Synced`, `Healthy`인지, 시험 namespace와 resource가 생겼는지 본다. 시작부터 걸린 시간을 STP 9에 적는다.
5. 끝나면 kind cluster를 지운다. 노트북에 받은 백업 파일이 있으면 지운다(Secret이 평문이다).

#### 운영 cluster를 통째로 다시 세우기 (NFR-17, UC-9)

control plane과 모든 worker를 잃었거나 overlay 단계 2로 옮길 때다. 시험 cluster와 달리 `cloudflared`와 Image Updater를 정상으로 둔다. 옛 cluster가 아직 Tunnel에 붙어 있으면 옛 쪽 `cloudflared`를 먼저 내린다(두 cluster가 같은 Tunnel에 붙으면 요청이 어느 쪽으로 갈지 모른다).

1. SIP 3.2 ~ 3.5대로 control plane과 worker를 세운다. endpoint DNS 이름은 그대로 쓰고 새 VM 주소로 바꾼다.
2. SIP 3.6의 2 ~ 3(`sops-age`, Argo CD)을 한다. Argo CD가 레포의 모든 `platform/`과 `projects/`를 다시 만든다.
3. Velero가 뜬 뒤 마지막 백업에서 PV 데이터와 레포에 없는 resource를 되살린다. 레포가 만든 resource와 겹치는 것은 Velero가 건너뛴다 (SDD 4.7.3).
4. `npm run test:cluster:live`, SIP 4.2의 확인. 걸린 시간을 적는다.

#### control plane VM 바꾸기 (디스크가 바뀜)

정기 etcd snapshot은 두지 않는다(SDD 12.2). 계획해서 바꿀 때만 그 자리에서 snapshot을 한 번 뜨고, 계획 없이 디스크를 잃으면 위의 다시 세우기로 간다. 결정과 버린 안은 SDD 12.1의 2026-11-30 "control plane VM 교체" 항목이다.

계획한 교체(옛 VM이 살아 있음):

1. 새 VM을 SIP 3.2의 4 ~ 5, 3.4의 1까지 만든다. 아직 `kubeadm init`은 하지 않는다.
2. 옛 VM에서 kubeadm의 etcd 인증서로 `etcdctl snapshot save`를 뜨고, `/etc/kubernetes/pki`와 함께 운영자 노트북을 거쳐 새 VM으로 옮긴다. snapshot에는 Secret이 평문으로 들어 있으므로 노트북 사본은 끝나면 지운다.
3. 옛 VM을 멈춘다. 새 VM에 `pki`를 같은 자리에 두고 `etcdutl snapshot restore`로 `/var/lib/etcd`를 만든 뒤, 새 Tailscale 주소로 채운 `init.yaml`로 `kubeadm init --ignore-preflight-errors=DirAvailable--var-lib-etcd`.
4. endpoint DNS 레코드를 새 VM의 Tailscale 주소로 바꾼다. CA가 같고 endpoint 이름이 같아 worker는 다시 join하지 않는다.
5. `kubectl delete node <옛 control plane>`. 모든 노드 `Ready`, Application 목록이 같은지 본다. 옛 VM과 디스크를 지운다.

#### image 되돌리기 (FR-34)

Image Updater는 `--interval=2m`으로 GHCR tag를 확인해 `ImageUpdater` CR(`platform/argocd/image-updater/<project>.yaml`)의 `writeBackConfig`(`method: git`)로 `projects/<project>/manifests/kustomization.yaml`에 커밋한다 (2026-11-30 추가).

1. Image Updater가 만든 그 프로젝트의 tag 커밋을 `git revert`한 PR을 머지한다. 이전 tag로 sync된다.
2. 같은 PR이나 바로 뒤 PR에서 그 프로젝트의 `ImageUpdater` CR(`platform/argocd/image-updater/<project>.yaml`) `ignoreTags`에 문제 tag를 넣는다. 넣지 않으면 Image Updater가 2분 주기로 다시 새 tag를 올린다 (SDD 4.5.5) (2026-11-30 변경. 이전에는 "Application의 Image Updater annotation에 ignore-tags로"였다).
3. 프로젝트 쪽이 고친 image를 올리면 `ignoreTags`를 빼는 PR을 머지한다.

#### PV 하나 되살리기

1. `velero backup describe <백업> --details`에서 그 PV가 file system backup에 들어 있는지 본다(annotation이 있는 PV만 들어간다, SDD 4.7.1).
2. 그 workload를 replica 0으로 줄이고 PVC를 지운다.
3. `velero restore create --from-backup <백업> --include-namespaces <ns> --include-resources persistentvolumeclaims,persistentvolumes`로 되살리고 replica를 되돌린다.

#### 콘텐츠 폴더 되살리기

1. 콘텐츠 노드의 폴더를 다른 이름으로 옮겨 둔다.
2. Drive `current/`를 그 자리로 받는다(`rclone copy`). 지워진 파일이 필요하면 `changed/<날짜>/`에서 그 파일만 받는다.
3. 블로그 콘텐츠 검사를 돌리고 파일 수를 옮겨 둔 폴더와 견준다. 콘텐츠가 어떤 상태여야 하는지는 블로그 SMP가 정한다.

#### kubeadm join 값 만들기

(2026-11-30 변경. 이전에는 제목이 "kubeadm join 값 다시 받기"이고 "bootstrap token은 24시간 유효하고 저장하지 않는다. 노드를 붙일 때마다 control plane에서 `kubeadm token create --print-join-command`로 받는다"였다. VM에 admin kubeconfig가 없어 그 명령이 안 된다, SIP 3.4의 4, 3.5의 3)

노드를 붙일 때마다 만들고, join이 끝나면 지운다. 값은 저장하지 않고 커밋하지 않는다 (SDD 10).

1. 운영자 노트북의 kubectl로 `kube-system`에 Secret `bootstrap-token-<token id>`를 만든다. `type`은 `bootstrap.kubernetes.io/token`이고 `stringData`는 `token-id`(소문자와 숫자 6자), `token-secret`(같은 글자 16자, 난수로 만든다), `expiration`(지금부터 1시간, RFC 3339 UTC), `usage-bootstrap-authentication: "true"`, `usage-bootstrap-signing: "true"`, `auth-extra-groups: system:bootstrappers:kubeadm:default-node-token`이다. manifest는 파일로 남기지 않고 `kubectl apply -f -`에 바로 넣는다. join의 token은 `<token id>.<token secret>`이다.
2. CA hash는 control plane에서 `sudo openssl x509 -pubkey -noout -in /etc/kubernetes/pki/ca.crt | openssl pkey -pubin -outform DER | openssl dgst -sha256`로 구하고 앞에 `sha256:`을 붙인다.
3. 새 노드에서 `bootstrap/kubeadm/join.yaml`을 채워 join한다 (SIP 3.5의 3).
4. 채운 파일을 지우고 `kubectl -n kube-system delete secret bootstrap-token-<token id>`.
