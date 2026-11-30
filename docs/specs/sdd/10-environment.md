## 10. 환경과 시크릿

<!-- 이름과 어디 있는지만. 값은 절대 안 쓴다. -->

환경은 cluster 하나다. 따로 staging cluster를 두지 않고, 시험은 시험 namespace에서 한다(STP). "레포 SOPS"는 `.sops.yaml` 규칙으로 암호화한 파일이고 Argo CD가 KSOPS로 푼다. Secret과 key 이름은 평문이다 (DR-3).

| 이름 | 종류 | 설정 위치 | 환경 |
| --- | --- | --- | --- |
| `sops-age` (ns `argocd`, key `keys.txt`) | 시크릿. age 비밀 키 | 운영자가 bootstrap 때 손으로 넣음. 원본은 운영자 암호 관리자. 레포에 없음 (FR-30) | cluster |
| `.sops.yaml` age 공개 키 | 설정 (비밀 아님) | 레포 | 레포 |
| `cloudflared-tunnel` (ns `cloudflared`, key `credentials.json`, `config.yaml`) | 시크릿. Tunnel 자격 증명과 ingress 규칙 | 레포 SOPS `platform/cloudflared/tunnel.sops.yaml` (FR-15, FR-20) | cluster |
| `route-hostnames` (프로젝트마다) | 설정. HTTPRoute hostname | 레포 SOPS `projects/<project>/route-hostnames.sops.yaml` (DR-2) | cluster |
| `alertmanager-config` (ns `monitoring`, 2026-11-30 변경. 이전에는 `alertmanager-receiver`) | 시크릿. SMTP 서버·계정·앱 비밀번호, 받는 메일 주소 | 레포 SOPS `platform/monitoring/alertmanager.sops.yaml` | cluster |
| `grafana-admin` (ns `monitoring`, key `admin-password`) | 시크릿 | 레포 SOPS | cluster |
| `velero-gcs` (ns `velero`, key `cloud`) | 시크릿. bucket 하나에 쓰기만 되는 service account key | 레포 SOPS `platform/velero/gcs.sops.yaml`. bucket 이름도 같은 파일 | cluster |
| `velero-repo-credentials` (ns `velero`) | 시크릿. Kopia repository 암호 | 레포 SOPS | cluster |
| `rclone-drive` (ns `backup`, key `rclone.conf`) | 시크릿. OAuth client ID·secret과 refresh token, 범위 `drive.file` | 레포 SOPS `platform/backup-content/rclone.sops.yaml`. client는 백업 전용 Google Cloud 프로젝트 (12.1) | cluster |
| `argocd-image-updater-git` (ns `argocd`) | 시크릿. 이 레포 쓰기 deploy key | 레포 SOPS `platform/argocd/image-updater/git.sops.yaml` (2026-11-30 추가). GitHub 레포 설정의 deploy key와 branch protection `DeployKey` bypass 목록 (GitOps) | cluster |
| `ghcr-pull` (프로젝트 ns, private image일 때만) | 시크릿. dockerconfigjson | 레포 SOPS `projects/<project>/manifests/` | cluster |
| `ghcr-push` (빌드 ns `<project>-build`, key `.dockerconfigjson`) | 시크릿. 그 프로젝트 image package에 push하는 GitHub token, 범위 `write:packages`만. 빌드 Pod의 push container에만 mount한다. BuildKit이 도는 `image` container는 Secret을 받지 않는다 (2026-11-30 추가, kibotos-blog SDD 10.1. 같은 날 변경. 이전에는 "`image` container에만") | 레포 SOPS `projects/<project>/manifests/build/ghcr-push.sops.yaml` (2026-11-30 추가. 2026-12-01 PR #110부터 `manifests/ksops.yaml` generator로 Argo CD가 적용한다. 이전에는 `kustomization.yaml`에 없어 손으로 적용했다). 원본은 운영자 암호 관리자 | cluster |
| `CLOUDFLARE_API_TOKEN` | 시크릿. Worker 배포와 zone 읽기 권한 | GitHub Actions secret | CI |
| `CLOUDFLARE_ACCOUNT_ID` | 계정 ID. 비밀은 아니지만 레포에 넣지 않음 (DR-2) | GitHub Actions secret | CI |
| `CLOUDFLARE_ZONE_ID` | zone ID (DR-2). 4.3.6의 대상 zone이 여럿이면 쉼표로 나열한다 (2026-11-30 추가) | GitHub Actions secret | CI |
| `HOSTNAME_DENYLIST` | 설정. 레포에 나오면 안 되는 운영 도메인 목록(줄마다 하나). `npm run check:addresses`가 읽는다 (NFR-3, DR-2, 2026-11-30 추가) | GitHub Actions secret. fork PR에는 secret이 없어 그 PR은 이 부분을 건너뛰고 `main` push에서 다시 본다 | CI |
| `PROJECT_BY_HOST` | 설정. hostname → 프로젝트 이름 JSON | GitHub Actions secret, `wrangler deploy --secrets-file`로 Worker secret으로 넣음 (FR-21, 2026-11-30 변경. 이전에는 "Worker 환경 변수로 넣음") | CI → Worker |
| 고정 endpoint DNS 이름 | 설정. `controlPlaneEndpoint` | 운영자 DNS. `bootstrap/kubeadm/init.yaml`은 `envsubst` 자리만 가짐 | bootstrap |
| kubeadm bootstrap token | 시크릿. 1시간 유효 (2026-11-30 변경. 이전에는 24시간 유효) | control plane VM에 admin kubeconfig가 없어 운영자 노트북에서 `kubectl`로 1시간 유효 Secret을 만들고 사용한 뒤 삭제한다. 저장하지 않음 (2026-11-30 변경. 이전에는 "control plane에서 그때 만듦") | bootstrap |
| kubeconfig (운영자) | 시크릿. cluster-admin 인증서 | 운영자 노트북. 레포에 없음 | 운영자 |
| Tailscale auth key | 시크릿. 노드를 tailnet에 붙임, `tag:k8s-node` | tailnet 관리 화면에서 그때 만듦(일회용). 저장하지 않음 | bootstrap |
| Google Cloud와 AWS budget alert | 설정 (NFR-16) | 각 콘솔 | 레포 밖 |
| uptime check와 alert policy, 메일 notification channel | 설정. 대상 hostname과 받는 주소가 들어감 | control plane과 같은 Google Cloud 프로젝트 콘솔 | 레포 밖 |
