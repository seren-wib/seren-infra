## 1. 정기 작업

주기가 있는 일과 날짜가 정해진 일이다. 출처(SDD, SPMP, STP)를 적지 않은 주기와 기준은 개발자가 맡겨 Claude Opus 5.5가 정했다(개발자 원문 "알아서 잘 하라니까 위임한거잖아"). 큰 것에는 행마다 표시를 달았고, 1.3의 시크릿 교체 주기는 SDD 12.1에 근거가 있다. 구현 뒤 한 번씩 해 보고 걸린 시간을 적은 다음 주기를 다시 정한다.

### 1.1 의존성 업데이트

버전 올림은 모두 PR이다. 먼저 CI의 kind와 시험 namespace에서 보고(CI의 kind node image와 Cilium chart는 운영 값과 같은 버전으로 고정한다, STP 7.1), 머지 뒤 Argo CD 수동 sync로 넣는다 (SDD 11.2). 끝나면 `npm run test:cluster:live`를 돈다 (STP 5).

| 대상 | 주기 | 절차 | 다시 돌릴 것 |
| --- | --- | --- | --- |
| Kubernetes minor (kubeadm, kubelet, kubectl) | 새 minor가 나온 뒤 3개월 안에 하나씩 올리고, 운영 버전이 최신 minor보다 둘 이상 뒤처지지 않게 한다. kubeadm은 한 번에 한 minor씩만 올린다 (SPMP 5) (Claude Opus 5.5 결정, 개발자 위임) | control plane: apt hold를 풀고 kubeadm만 올림 → `kubeadm upgrade plan` → `kubeadm upgrade apply v<버전>` → kubelet·kubectl 올림, 재시작 → hold. worker마다: `kubectl drain` → kubeadm 올림 → `kubeadm upgrade node` → kubelet 올림, 재시작 → `kubectl uncordon`. control plane을 올리는 동안 떠 있는 workload는 계속 응답한다 (NFR-9) | STP 5 전부, STP 8 순서 10. CI kind node image를 같은 버전으로 |
| Cilium | Kubernetes minor를 올리기 전, 그 minor를 지원하는 버전으로 | `bootstrap/cilium/values.yaml`의 chart 버전을 올린 PR → 운영자가 `helm upgrade`. Cilium 문서의 upgrade 전 점검(`cilium preflight`)을 먼저 | SDD 3.2(MTU), SDD 3.3(Gateway 응답 코드, 요청 기록), STP 8 순서 2, 4, 12, 13 |
| Argo CD, KSOPS, Image Updater | minor마다, 보안 patch는 나온 주 | `platform/argocd/` chart 버전 PR. Argo CD가 자기를 갱신한다. Image Updater는 `--interval=2m`으로 GHCR tag를 확인해 `ImageUpdater` CR의 `writeBackConfig`(`method: git`)로 `main`에 write-back한다 (2026-11-30 추가) | STP 8 순서 3, 11 |
| kube-prometheus-stack, Pushgateway | 분기마다 (Claude Opus 5.5 결정, 개발자 위임) | `platform/monitoring/` chart 버전 PR. CRD는 chart가 자동으로 올리지 않으므로 release note의 CRD 단계를 먼저 | `npm run test:rules`, STP 8 순서 6, 7 |
| Velero | minor마다 | `platform/velero/` chart 버전 PR. plugin(`velero-plugin-for-gcp`)을 같은 표의 짝 버전으로 | STP 8 순서 8, 9 |
| `cloudflared`, `rclone/rclone` image | 분기마다, 보안 patch는 나온 주 (Claude Opus 5.5 결정, 개발자 위임) | manifest의 tag를 올린 PR | `cloudflared`: STP 8 순서 2, 10. rclone: STP 8 순서 8 |
| local-path-provisioner | minor마다 | `platform/storage/` PR | STP 3의 FR-7 |
| 노드 OS 패키지 | 보안 갱신은 `unattended-upgrades`로 매일. kubelet, kubeadm, kubectl, containerd는 hold라 빠진다 | kernel 갱신 뒤 재부팅은 노드 하나씩 `kubectl drain` → 재부팅 → `uncordon` | SIP 4.2의 재부팅 확인 |
| Tailscale | 나오면 | apt 갱신. 노드 하나씩 | SDD 3.2 |
| Ubuntu LTS 판 올리기 | 쓰는 LTS의 표준 지원이 끝나기 1년 전 (Claude Opus 5.5 결정, 개발자 위임) | 노드를 새 판으로 다시 깔고 2절의 "worker node 더하기"로 다시 붙인 뒤 옛 노드를 뺀다. 그 자리에서 판을 올리지 않는다 | SIP 5의 OS 행 다시 |
| 점검 Worker 의존성(`wrangler`, Workers 타입) | 분기마다 | `package.json` PR. STP 7.1의 8(Worker 배포)이 올린다 | STP 8 순서 4 |

### 1.2 스키마 변경

이 레포에는 DB가 없다. 대신 바뀌면 이미 있는 것과 어긋날 수 있는 형식이 둘이다.

- CRD 버전(Gateway API, Velero, Prometheus Operator, Argo CD): chart를 올릴 때 release note에서 CRD 변경과 없어지는 API 버전을 보고, 레포의 manifest를 새 API 버전으로 바꾼 PR을 먼저 머지한다. `kubeconform`이 CI에서 새 schema로 검사한다 (SDD 4.5.8).
- `charts/project/values.schema.json`(프로젝트 contract 값): 칸을 더하거나 이름을 바꾸면 모든 `projects/<project>/values.yaml`을 같은 PR에서 고친다. 칸을 빼기 전에는 SDD 4.9 contract 표를 먼저 고치고 프로젝트 쪽에 알린다 (2절).

### 1.3 시크릿 교체

노출되면 값을 지우는 것으로 끝내지 않고 교체한다(git 이력에 남는다, SDD 9). 아래 "언제"에 노출은 모두 들어간다. 정기 교체 주기는 SDD 12.1의 2026-11-30 "시크릿 교체 주기" 항목이 정했다: 밖에서 그대로 쓸 수 있는 장기 key인 Velero service account key와 Cloudflare API token만 90일마다 바꾸고, 만료가 있는 것은 만료 전에, 나머지는 노출 때 바꾼다. 매달 1.5의 점검에서 두 key의 만든 날을 본다. 새 값은 SOPS 파일에 넣고, 평문 파일은 노트북에서 지운다.

| 시크릿 | 언제 | 절차 |
| --- | --- | --- |
| age 키 (`sops-age`, `.sops.yaml`) | 노출, 운영자가 바뀔 때 | 새 키 쌍을 만든다 → `.sops.yaml`에 새 공개 키를 더하고 `sops updatekeys`로 모든 `*.sops.yaml`을 다시 암호화한 PR → cluster의 `sops-age` Secret에 새 비밀 키를 넣는다 → 모든 Application이 `Synced`인지 본다 → `.sops.yaml`에서 옛 공개 키를 빼고 다시 `updatekeys` → 새 비밀 키를 cluster 밖 두 곳에 두고 옛 사본을 지운다. 옛 키는 git 이력의 옛 파일을 계속 풀 수 있으므로, 옛 키가 새어 나갔으면 아래 모든 시크릿 값도 교체한다 |
| `velero-gcs` (bucket 쓰기 service account key) | 90일마다와 노출 (Claude Opus 5.5 결정, 개발자 위임) | 같은 service account에 새 key 만들기 → SOPS 파일 교체 PR → `velero backup create --from-schedule daily`가 `Completed`인지 본다 → 콘솔에서 옛 key 지우기 (SDD 4.7.1) |
| `velero-repo-credentials` (Kopia 암호) | 노출 | 그 자리에서 암호를 바꾸는 절차가 Velero에 있는지는 그때 Velero 문서로 본다. 없으면 새 bucket 경로로 새 repository를 시작하고, 옛 경로는 보관 30일이 지난 뒤 지운다 |
| `cloudflared-tunnel` (Tunnel 자격 증명) | 노출 | 새 Tunnel을 만든다 → 자격 증명과 같은 ingress 규칙을 SOPS 파일에 넣은 PR → connector 2개가 붙은 것을 본 뒤 hostname마다 `cloudflared tunnel route dns --overwrite-dns <새 tunnel> <hostname>` → 옛 Tunnel 지우기. 바꾸는 동안 두 Tunnel이 같이 떠 있어 요청이 끊기지 않는다 |
| `CLOUDFLARE_API_TOKEN` | 90일마다와 노출 (Claude Opus 5.5 결정, 개발자 위임) | 대시보드에서 같은 권한으로 새 token을 만들어 GitHub Actions secret을 바꾸고 옛 token을 지운다. 대시보드의 Roll은 옛 token을 바로 무효로 만들어 그 사이 CI가 실패하므로 쓰지 않는다. CI `zone` 한 번 돌려 확인 |
| `argocd-image-updater-git` (deploy key) | 노출 | 새 key 쌍 → 레포 deploy key와 bypass 목록을 새 key로 → SOPS 교체 → 옛 deploy key 지우기. STP 8 순서 3을 돈다 |
| `rclone-drive` (OAuth client와 token) | 노출, token이 끊겼을 때 | client secret이 새면 콘솔에서 secret을 다시 만들고 SIP 3.9의 5를 다시 한다. token만 끊겼으면(`invalid_grant`) SIP 3.9의 5만 |
| `alertmanager-receiver` (SMTP 앱 비밀번호) | 노출, 메일 계정 비밀번호를 바꿨을 때 | 메일 계정에서 앱 비밀번호를 새로 만들고 옛 것을 취소 → SOPS 교체 → 시험 alert로 메일 도착 확인 (STP 8 순서 6) |
| `grafana-admin` | 노출 | SOPS 교체 뒤 Grafana Pod 재시작 |
| `ghcr-pull` | token 만료 전, 노출 | 새 token → SOPS 교체 → 그 프로젝트 Pod가 image를 받는지 본다 |
| kubeadm 인증서 (apiserver, etcd, kubelet client 등) | 1년 유효. `kubeadm upgrade`가 갱신한다. 매달 `kubeadm certs check-expiration`을 보고 30일 안 남았으면 `kubeadm certs renew all` 뒤 control plane static Pod 재시작 | 갱신하면 운영자 노트북의 kubeconfig(admin 인증서)도 다시 꺼내 바꾼다 |
| Tailscale 노드 key | tag가 붙은 노드는 만료가 꺼져 있다. 노드를 뺄 때 tailnet에서 지운다 | 노출이면 그 기기를 tailnet에서 지우고 새 auth key로 다시 붙인다 |

### 1.4 날짜가 정해진 일

| 날짜 | 하는 일 | 누가 |
| --- | --- | --- |
| 2026-12-29 전 | 끝 (2026-11-30 확인). 지운 kibotos-blog Google Cloud 프로젝트에 콘텐츠 백업 OAuth client가 없었는지 본다. 개발자 Google 계정의 연결된 앱 목록(Google 계정으로 로그인 34개, 계정 액세스 권한 보유 10개)에 rclone이나 백업 client가 0개였고, kibotos-blog SIP 3.4의 순서 1(client 만들기)도 "안 함"이었다. client와 token이 만들어진 적이 없어 프로젝트를 복구하지 않는다 (2026-11-29 kibotos-blog `sdd/12-rationale.md:143`에서 옮김) | 개발자 확인, Claude |
| 2027-02-13까지 | 끝 (2026-11-30, 콘솔 결제 개요가 "유료 계정"). billing account를 체험에서 유료 계정으로 올린다. control plane은 체험 크레딧이 끝난(2027-02-28) 뒤에도 유지한다 (SPMP 8.1, SIP 3.2의 7) | 개발자 |
| 2027-02-28 전 | Google Cloud worker VM을 붙였다면 크레딧이 끝난 뒤에도 유지할지 정한다 (SPMP 8.2) | 개발자 |
| 2027-04-26 전 | AWS 무료 플랜 기간이 끝나는 날이다(크레딧 만료는 2027-10-26, SPMP 3). EC2 worker를 붙였으면 이 날 전에 빼고 지울지, 유료 플랜으로 올릴지 정한다. 붙이지 않았으면 할 일이 없다. (2026-11-30 변경. 이전에는 "AWS 크레딧 만료일 전"이고 만료일이 확인 전이었다) | 개발자 |

### 1.5 백업과 점검

| 일 | 주기 | 절차 |
| --- | --- | --- |
| Velero 일일 백업 | 매일 03:00 KST (18:00 UTC) | `platform/velero/schedule.yaml`의 `daily` schedule(`0 18 * * *`, TTL 720h, `defaultVolumesToFsBackup: false`)로 돈다. annotation이 있는 PV만 file system backup에 들어간다 (2026-11-30 추가) |
| 콘텐츠 백업 (`content-backup`) | 매일 04:00 Asia/Seoul | `platform/backup-content/cronjob.yaml`(`0 4 * * *`, `timeZone: Asia/Seoul`, `suspend: false`)로 돈다. homelab 노드의 `/srv/local-path/content/kibotos-blog`를 Drive `current/`와 맞춘다 (2026-11-30 추가) |
| 백업 복구 연습 | 6개월마다와 Velero·Argo CD major를 올린 뒤 (Claude Opus 5.5 결정, 개발자 위임) | STP 8 순서 9(시험 cluster에 되살리기)와 SIP 4.2의 콘텐츠 되살리기를 돈다. 걸린 시간을 STP 9에 이어 적는다. 시험 cluster 주의는 3.2의 첫 항목 |
| 백업 알림 | 상시 | Velero `velero_backup_last_successful_timestamp`와 콘텐츠 백업 `content_backup_last_success_timestamp_seconds`가 26시간보다 오래되면 메일이 온다 (FR-41, SDD 4.7.2). 받으면 3.1. kibotos-blog가 미뤘던 백업 알림은 이것으로 대신한다 (2026-11-29 kibotos-blog `sdd/4-components/9-deploy.md:187`에서 옮김) |
| Drive `changed/` 정리 | 매달 첫 주 (Claude Opus 5.5 결정, 개발자 위임) | `changed/<날짜>/` 중 90일이 지난 폴더를 운영자가 `rclone purge`로 지운다. 지우기 전에 `rclone lsf --dirs-only`로 지울 목록을 본다. 90일은 Velero 보관 30일보다 길게, Drive 무료 용량을 넘지 않게 고른 안이다. 잰 값이 아니다 (2026-11-29 kibotos-blog `sdd/4-components/9-deploy.md:188`에서 옮김) |
| Drive 용량 | 매달 | Drive 사용량이 무료 용량의 80%를 넘으면 `changed/` 보관 기간을 줄이거나 용량을 늘릴지 정한다 |
| 비용 | 매달 | Google Cloud와 AWS 청구 보고서를 SPMP 4.1 추정값과 견준다. budget alert가 걸려 있는지 본다 (NFR-16). Cloudflare, GitHub, Tailscale이 무료 플랜인지 본다 (NFR-15) |
| control plane memory | 매달 | 지난 달 control plane 노드 memory 사용률(page cache 제외) 최댓값이 80% 이하인지 본다. 넘으면 SMP 2의 machine type 바꾸기 (NFR-12) |
| alert 기준값과 Prometheus 보관 | 첫 한 달 뒤 한 번 | 한 달의 alert 수와 첫 7일 TSDB 크기를 보고 SDD 12.2의 그 항목을 닫는다 |
