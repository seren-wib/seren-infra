## 2. 배포 절차

이 레포 `main`이 cluster의 원하는 상태이고, 머지가 곧 배포다 (DR-1, FR-28, SDD 11.1). 운영자가 cluster에 명령을 돌려 배포하는 일은 없고, 예외는 `bootstrap/`(3절에서 손으로 적용)과 zone 설정(대시보드)뿐이다. 바뀌는 것마다 길이 다르다.

| 바뀌는 것 | 길 | 운영자가 보는 것 |
| --- | --- | --- |
| `platform/`, `projects/`, `charts/` | PR → CI → 머지 → Argo CD 자동 sync (3분 주기) | Argo CD에서 그 Application이 `Synced`, `Healthy` |
| 프로젝트 image | 프로젝트 CI가 GHCR에 올림 → Image Updater가 `main`에 tag 커밋 → sync (FR-31) | 그 Application의 image가 새 tag |
| `workers/` | PR → CI → 머지 → `worker-deploy.yml`이 `check:maintenance-html`과 Worker 단위 테스트를 다시 돌고 `wrangler deploy` (STP 7.1의 8) | workflow 성공, `wrangler deployments list`의 맨 위가 그 커밋 |
| `cloudflare/zone.yaml` | PR → 머지. 값은 운영자가 대시보드에서 바꾼다 (FR-19) | CI `zone` 차이 0건 |
| `bootstrap/` | PR → 머지. cluster에는 운영자가 3절의 해당 순서를 다시 돌려야 들어간다 | 3절 그 순서의 확인 |

1. 작업 브랜치에서 바꾸고 PR을 연다. PR 본문에 SRS ID를 적는다.
2. CI의 필수 check(`secrets`, `sops`, `cidr`, `manifests`, `unit`, `cluster`, STP 7.2)가 통과한 뒤 머지한다. `projects/<project>/` 폴더를 지우는 PR은 prune으로 그 namespace의 resource가 다 지워지므로 운영자가 따로 한 번 더 확인한다 (SDD 4.5.2).
3. 머지 뒤 5분 안에 Argo CD에서 바뀐 Application이 `Synced`, `Healthy`인지 본다(NFR-10의 5분). 새 platform 구성 요소나 버전 올림이면 먼저 시험 namespace와 수동 sync로 본다 (SDD 11.2).
4. 4.3의 릴리스 확인을 돈다.

### 2.1 멈추는 조건

| 조건 | cluster에 생기는 일 | 운영자가 하는 일 |
| --- | --- | --- |
| 필수 check 실패 | 머지되지 않는다. cluster는 그대로다 | CI 출력의 파일을 고친다 |
| sync 실패 (`SyncFailed`, `ComparisonError`) | 그 Application은 이전 상태로 남는다. alert가 메일로 온다 (SDD 4.5.3) | `argocd app get`의 오류를 본다. SOPS 복호화 오류면 `sops-age` Secret이 있는지 본다 (SDD 4.5.4) |
| 새 Pod가 readiness를 통과하지 못한다 | 이전 Pod가 계속 요청을 받는다. 600초 뒤 health `Degraded` (FR-32) | 2.2의 image나 manifest 되돌리기 |
| `OutOfSync`인데 레포 변경이 없다 | cluster에 직접 한 변경이 남아 있다. `selfHeal: false`라 덮지 않는다 (FR-29) | 레포에 같은 변경을 넣거나 Argo CD에서 sync해 되돌린다 |
| Worker 배포 job 실패 | 이전 Worker가 그대로 돈다 | workflow 출력을 보고 고친 PR을 머지한다 |
| zone 검사 차이 | 대시보드 값이 이미 바뀌어 있다 | `zone.yaml`과 대시보드 중 맞는 쪽으로 맞춘다 (FR-19) |

### 2.2 롤백

| 대상 | 방법 | 비고 |
| --- | --- | --- |
| manifest, chart 값 | 그 커밋을 `git revert`한 PR을 머지한다 (FR-34) | 지운 PV의 데이터는 되돌아오지 않는다. Velero 백업에서 되살린다 (SMP 3) |
| 프로젝트 image | Image Updater 커밋을 revert하고, 되돌린 동안 Application annotation에 `ignore-tags`를 넣는다 (SDD 4.5.5) | 절차는 SMP 3.2 |
| 점검 Worker | `wrangler rollback`으로 직전 버전 (SDD 4.4.1). 급하면 그 프로젝트 route를 먼저 뗀다 | route를 떼면 origin 응답이 그대로 나가지만 origin이 멈춘 동안 Cloudflare 오류 화면이 된다 |
| Tunnel ingress 규칙 | SOPS 파일 변경을 revert한 PR을 머지한다. `cloudflared`가 Secret 해시 annotation으로 다시 뜬다 (SDD 4.3.3) | DNS 레코드는 따로 지우지 않으면 남는다 |
| zone 설정 | 대시보드에서 되돌리고 CI `zone`을 다시 돌린다 | |
| `bootstrap/` (Cilium values, Argo CD 설치 values) | 이전 values로 `helm upgrade`, 또는 `helm rollback` | kubeadm 설정(endpoint, CIDR, etcd)은 cluster를 만든 뒤 그 자리에서 바꾸지 않는다. 바꿔야 하면 SMP 3.2의 "운영 cluster를 통째로 다시 세우기"다 |
