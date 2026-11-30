## 7. CI

CI는 GitHub Actions의 GitHub 호스팅 runner다. 레포 파일과 runner 안 kind cluster만 시험하고 운영 cluster에 닿지 않는다 (NFR-5, SDD 9). cluster에 반영하는 것은 Argo CD의 pull이다 (SDD 11.1).

| 브랜치 | 어디서 따서 | 어디로 | CI |
| --- | --- | --- | --- |
| 작업 브랜치 (`docs/…`, `feat/…`, `fix/…`) | `main` | `main` (PR) | PR마다 7.1의 1 ~ 6과 9. `cloudflare/`를 바꾼 같은 레포 브랜치의 PR은 7도 (2026-11-30 변경. 이전에는 9가 없었다) |
| `main` | | cluster (Argo CD 자동 sync) | push마다 1 ~ 6과 9(9는 하루 한 번 schedule로도). `workers/` 변경이면 Worker 배포, `cloudflare/` 변경이면 7, 문서 변경이면 `docs-sync` |
| Image Updater 커밋 | | `main`에 직접 | branch protection을 건너뛴다 (SDD 4.5.5). push 뒤 1 ~ 6과 9가 돌지만 막지는 않는다 |

### 7.1 작업

워크플로 파일은 `.github/workflows/check.yml`(검사), `.github/workflows/worker-deploy.yml`(Worker 배포), 이미 있는 `docs-sync.yml` 셋이다. `check.yml`에서는 `unit`, `manifests`, `sops`, `cluster`, `zone` 5개 작업이 구현돼 PR #82 ~ #106 중 check가 돈 PR 13개에서 작업마다 13/13 통과했고, 실측 시간(GitHub Actions job 시작·끝 시각)은 `unit` 18 ~ 40초, `manifests` 5 ~ 11초, `sops` 10 ~ 17초, `zone` 3 ~ 8초, `cluster` 5분 22초 ~ 6분 37초다 (`secrets`, `cidr`, `audit`는 아직 `check.yml`에 추가 전이다) (2026-11-30 변경. 이전에는 "1 ~ 6과 9는 같이 돌고 6만 오래 걸린다. 작업마다 걸리는 시간은 아직 안 쟀다"였다).

1. `secrets`: gitleaks (NFR-3), `npm run check:addresses` (NFR-3, DR-2), `npm run check:workflows` (NFR-5). `check:addresses`의 hostname 검사는 GitHub Actions secret `HOSTNAME_DENYLIST`를 읽는다. fork PR에는 secret이 없어 그 부분만 건너뛰고 `main` push에서 다시 본다 (2026-11-30 추가). gitleaks는 PR에서 그 PR의 커밋 범위를, `main` push에서 전체 이력을 본다. checkout은 `fetch-depth: 0`이다.
2. `sops`: `npm run check:sops` (NFR-4, DR-3)와 age 비밀 키 검사 (FR-30). 둘 다 `tools/sops-check/`의 한 명령이다 (2026-11-30 변경. 이전에는 키 검사를 따로 적었다)
3. `cidr`: `npm run check:cidr` (NFR-13).
4. `manifests`: `npm run check:manifests`와 `npm run test:policy` (FR-35, DR-4, DR-6 ~ DR-10, NFR-26). (2026-11-30 진행: 지금은 `kyverno test tests/policy/`만 돈다. Kyverno CLI v1.20.0을 release 파일 SHA-256으로 확인하고 받는다. `check:manifests`는 아직 없다)
5. `unit`: `npm test`, `npm run test:rules`, `npm run check:maintenance-html` (FR-50, 2026-11-30 추가), `npm run check:test-names`, `npm run check:trace`.
6. `cluster`: `npm run test:cluster:kind` (3절). 실패하면 Chainsaw 보고서와 `kubectl get events -A`를 artifact로 올린다. kind v0.33.0, node image `kindest/node:v1.36.4`(digest 고정), kubectl v1.36.7, Chainsaw v0.2.15는 sha256을 확인해 받는다 (2026-11-30 추가)
7. `zone`: `npm run check:zone` (FR-19). 매일 한 번(schedule), `cloudflare/`를 바꾼 `main` push와 같은 레포 브랜치의 PR에서 돈다. GitHub Actions secret `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ZONE_ID`를 쓰는 유일한 검사 작업이다. fork에서 온 PR에는 secret이 없어 돌지 않는다.
8. Worker 배포(`worker-deploy.yml`): `workers/` 변경이 `main`에 들어오면 `npm test`의 2.1과 `npm run check:maintenance-html`(FR-50, 2026-11-30 추가)을 다시 돌고 `wrangler deploy`를 한다. `PROJECT_BY_HOST`는 secret에서 Worker 환경 변수로 넣는다 (SDD 10).
9. `audit` (2026-11-30 추가): `npm audit --audit-level=high` (NFR-24)와 Trivy image scan `--severity CRITICAL --ignore-unfixed --exit-code 1` (NFR-25, 대상은 `projects/`와 `platform/`을 렌더링한 manifest의 image 전부). PR, `main` push, 하루 한 번 schedule에서 돈다. 필수 check가 아니다(SDD 12.1). npm registry와 image registry에서 취약점 정보를 받으므로 외부로 나간다.

공통 규칙.

- 워크플로 권한은 `contents: read`뿐이다. 시크릿이 필요한 것은 1의 hostname 검사, 7, 8이다. 7과 8은 fork PR에서 돌지 않고, 1은 hostname 검사만 건너뛴다 (2026-11-30 변경. 이전에는 7과 8뿐이었다).
- `runs-on`은 GitHub 호스팅 runner만 쓴다. `self-hosted`는 `check:workflows`가 막는다 (NFR-5).
- 남이 만든 action은 commit SHA로 고정한다. kind node image, Cilium chart, Kyverno CLI, kubeconform, promtool, Chainsaw, gitleaks, Trivy(2026-11-30 추가)도 버전을 고정하고, Kubernetes와 Cilium 버전은 운영 값과 같게 둔다 (1.2).
- 테스트는 외부로 요청을 보내지 않는다 (1.2). 외부로 나가는 것은 도구와 image 내려받기, 7의 Cloudflare API, 8의 배포, 9의 취약점 정보뿐이다 (2026-11-30 변경. 이전에는 9가 없었다).
- 2026-11-30: 문서만 바뀐 PR에서도 작업을 건너뛰지 않는다. 버린 것: `paths` 필터로 건너뛰기 (필수 check가 건너뛴 상태로 남으면 merge가 막힌다). 6이 길면 구현 뒤 시간을 재고 그때 줄이는 방법을 정한다. 이유: 유지보수성(필수 check 상태가 늘 하나로 정해진다). (Claude Opus 5.5 제안, 협의 전)

### 7.2 필수 검사

- 2026-11-30: `main`의 branch protection 필수 check는 `secrets`, `sops`, `cidr`, `manifests`, `unit`, `cluster`다. NFR-18이 요구하는 넷(secret scan, SOPS 검사, CIDR 검사, manifest 검사)이 앞의 넷이고, `unit`과 `cluster`를 더한다. SDD 11.1은 이 목록을 가리킨다 (2026-11-30 변경. 이전에는 "NFR-18과 SDD 11.1이 요구하는 넷"이었다. SDD 11.1이 여섯을 이 절로 넘겼다). 버린 것: 넷만 걸기 (실패하는 테스트가 있는 채로 머지돼 TDD 순서가 지켜지는지 CI가 보지 못한다). 이유: 테스트 용이성, 유지보수성. `cluster`가 너무 길면 이 결정을 다시 본다. (Claude Opus 5.5 제안, 협의 전)
- `zone`은 필수가 아니다. zone 설정은 대시보드에서 바뀌므로 PR과 상관없이 실패할 수 있다. 실패는 매일 실행의 알림으로 본다.
- Image Updater의 deploy key만 bypass 목록에 넣는다 (SDD 4.5.5).
- branch protection은 `main` ruleset으로 활성화했다. 필수 check는 처음에 `unit`과 `sops`(strict)였고 2026-12-01 `manifests`, `cluster`를 더했다(strict). Image Updater의 `DeployKey`만 bypass 목록에 들어 있다. 나머지 `secrets`, `cidr`은 그 job이 `check.yml`에 생긴 뒤 더한다 (2026-12-01 변경) (2026-11-30 변경. 이전에는 설정 전이었다).
