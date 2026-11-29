## 1. 테스트 전략

구현은 TDD로 한다. 설정 변경마다 실패하는 검사를 먼저 쓰고, 그다음 설정을 쓰고, 마지막에 정리한다. 커밋도 같은 순서다: `test:` → `feat:` → `refactor:` (SPMP 3). 이 레포에서 "실패하는 검사"는 2 ~ 3절의 단위 테스트, 정책 검사 fixture, alert rule 테스트, cluster 테스트 중 그 변경에 맞는 것이다. 테스트 없는 설정 커밋은 없다.

테스트 이름은 확인하는 요구사항 ID로 시작한다. 예: `FR-22 handle returns 503 with the page when the origin is down`. 한 테스트가 여러 요구사항을 보면 ID를 쉼표로 잇는다. 이름은 영어로 쓴다. Kubernetes 이름 규칙을 따라야 하는 Chainsaw 테스트는 소문자와 `-`로 쓴다(`fr-9-blocks-ingress-from-another-namespace`). DR은 그 규칙을 직접 검사하는 테스트에만 적는다. PR 본문은 그 PR이 다룬 ID를 적는다.

이 레포에는 DB와 화면이 없다. 시험 대상은 manifest와 Helm chart, 검사 스크립트, 점검 Worker 코드, alert rule, cluster 위의 동작이다. CI는 cluster 자격 증명을 갖지 않으므로 (NFR-5) 운영 cluster에 닿는 테스트는 CI에서 돌지 않는다. CI는 runner 안에 매번 새로 만드는 kind cluster에서 돌고, 운영 cluster에서는 운영자가 Tailscale로 같은 Chainsaw 테스트를 돌린다 (5절).

### 1.1 계층

"DB" 열은 그 계층이 무엇 위에서 도는지로 읽는다. 걸리는 시간은 아직 안 쟀다. 구현 뒤 CI 실행 기록에서 재어 이 표에 적는다.

| 계층 | 도구 | 대상 | DB | 속도 |
| --- | --- | --- | --- | --- |
| 단위 (코드) | Vitest (Node 환경) | 점검 Worker의 `handle`과 순수 함수, `tools/`의 검사 함수, `charts/project` 렌더링 결과, 콘텐츠 백업 Job 스크립트 | 테스트 안에서 만든 값, fixture 파일, 임시 폴더 | 아직 안 쟀다 |
| 단위 (정책) | Kyverno CLI(`kyverno test`), kubeconform | `tools/manifest-policy/`의 정책을 fixture manifest에 돌린 결과 | `tests/policy/` fixture | 아직 안 쟀다 |
| 단위 (alert rule) | `promtool test rules` | `platform/monitoring/rules/`의 PrometheusRule | 테스트 파일 안의 가짜 시계열 | 아직 안 쟀다 |
| 통합 | kind + Cilium + Chainsaw | 격리, Pod 네트워크, Gateway route, PVC, drain, Argo CD sync와 SOPS 풀기, rollout | CI runner 안의 kind cluster (control plane 1, worker 3) | 아직 안 쟀다 |
| 종단 | Chainsaw, `kubectl`, `curl` | 운영 cluster 위의 같은 동작과 사용사례 흐름 | 운영 cluster의 시험 namespace | 아직 안 쟀다 |
| 정적 검사 | gitleaks, `tools/`의 검사 명령, Helm, kubeconform, Kyverno CLI | 레포 전체: 시크릿, 주소, SOPS, CIDR, manifest 규칙, 테스트 이름 | 레포 파일 | 아직 안 쟀다 |
| 손으로 하는 확인 | 리허설 도구(`tools/rehearsal/`), `curl`, 포트 스캔, 각 서비스 콘솔 | 실제 Cloudflare, Tunnel, Google Drive, Cloud Storage, 운영자 메일, Cloud Monitoring uptime check(2026-11-30 변경. 이전에는 "수신 채널"이었다), VM, 사이트 공인 주소가 있어야 하는 것 (8절) | 운영 cluster와 외부 서비스 | 해당 없음 |

도구 한 줄 설명.

- Vitest: Node.js 테스트 실행기다. 테스트 파일을 찾아 돌리고 가짜 함수와 가짜 타이머를 준다.
- Kyverno CLI: Kubernetes 정책을 YAML로 적고, cluster 없이 manifest 파일에 돌려 통과·실패를 내는 명령이다. `kyverno test`는 정책과 fixture와 기대 결과를 묶어 돌린다.
- kubeconform: manifest를 Kubernetes API schema(CRD schema 포함)와 비교하는 검사기다.
- promtool: Prometheus에 딸린 명령이다. `test rules`는 가짜 시계열을 넣고 정해진 시각에 어떤 alert가 firing인지 비교한다.
- kind: Docker container를 노드로 삼아 로컬이나 CI runner 안에 Kubernetes cluster를 띄우는 도구다.
- Chainsaw: Kubernetes용 선언형 테스트 도구다. YAML로 resource를 만들고(apply), 상태를 비교하고(assert), 명령을 돌리고(script), 끝나면 테스트마다 만든 namespace를 지운다. 대상 cluster는 kubeconfig로 고른다.
- gitleaks: 커밋 내용에서 토큰과 키 모양의 문자열을 찾는 도구다.

테스트 폴더는 계층마다 하나다. SDD 2의 디렉터리 구조에 `tests/`와 레포 루트 `package.json`(Vitest와 검사 명령)을 더한다.

```
tests/
  unit/          # Vitest. *.test.ts (점검 Worker, tools, chart 렌더링, 백업 스크립트)
  policy/        # Kyverno CLI 테스트. kyverno-test.yaml과 fixture manifest
  rules/         # promtool 테스트. *.test.yaml
  cluster/       # Chainsaw 테스트. 폴더 하나가 테스트 하나
    kind/        #   kind cluster 설정과 kind용 Cilium values 덮어쓰기
  fixtures/      # 가짜 Cloudflare API 응답, 콘텐츠 폴더 표본, 시험 image Dockerfile
tools/
  rehearsal/     # 8절의 리허설 도구 (요청 반복과 5xx 세기, 시간 재기)
```

### 1.2 원칙

- 테스트에서 외부 호출 없음. 가짜로 두는 것은 다음과 같다.

| 외부 서비스 | 가짜로 두는 방법 | 요구사항 |
| --- | --- | --- |
| Cloudflare edge와 origin | 점검 Worker의 `handle`에 가짜 `fetch`를 넣는다. Worker runtime은 띄우지 않는다. FR-26의 예외 뒤 origin 응답은 8절 순서 4의 `wrangler dev`에서 본다 (2026-11-30 추가) | FR-21 ~ FR-26, FR-52, FR-53 (2026-11-30 FR-52, FR-53 추가) |
| Cloudflare API (zone 설정) | `tests/fixtures/cloudflare/`의 응답 JSON을 가짜 HTTP client로 돌려준다 | FR-19 |
| Cloudflare Tunnel | kind에서는 Tunnel 없이 Gateway Service에 `Host` 헤더를 붙여 직접 보낸다. Tunnel이 낀 경로는 5절과 8절 | FR-14 ~ FR-16 |
| GitHub (Argo CD가 읽는 레포) | kind 안에 Gitea를 띄우고 PR의 작업 트리를 push한다. ApplicationSet은 `repoURL`만 Gitea 주소로 바꿔 적용한다 | FR-27 ~ FR-30, FR-34 |
| GHCR | 시험 image를 runner에서 빌드해 `kind load`로 노드에 넣는다. Image Updater는 kind에서 돌리지 않는다 | FR-32, FR-34 |
| Google Drive | rclone의 local backend를 remote로 쓴다. 같은 rclone 명령과 옵션이 임시 폴더를 대상으로 돈다 | FR-45, FR-46 |
| Pushgateway | 테스트가 띄운 HTTP 서버가 push 요청을 받아 기록한다 | FR-47 |
| alert 메일 | 단위에서는 promtool이 firing 여부만 본다. 메일 전송과 cluster 밖 uptime check는 8절 (2026-11-30 변경. 이전에는 "alert 수신 채널", 전송만 8절이었다) | FR-39 ~ FR-41, FR-51 |
| cluster 밖 주소 (egress 차단 확인) | kind에서는 `hostNetwork` 시험 Pod가 노드 주소에서 연 HTTP 서버를 대상으로 쓴다. Pod 네트워크 밖이라 cluster 밖 주소와 같은 정책을 탄다. 인터넷 주소로의 확인은 5절에서 한 번 | FR-10 |

- 테스트 cluster와 운영 cluster를 맞추는 방법: kind node image의 Kubernetes minor 버전과 Cilium chart 버전은 `bootstrap/`에 적힌 운영 값과 같게 둔다. Cilium values는 `bootstrap/cilium/values.yaml`을 그대로 쓰고, kind에서만 다른 값(`k8sServiceHost`, MTU)만 `tests/cluster/kind/cilium-values.yaml`로 덮는다. kind worker에도 운영과 같은 label(`provider=homelab`, `storage=local-disk`)을 붙인다. kind에서 확인할 수 없는 것(Tailscale 주소, 사이트가 다른 노드, control plane VM)은 5절과 8절이 본다.
- 시간: Vitest의 가짜 타이머, promtool의 가짜 시계열을 쓴다. 콘텐츠 백업 스크립트는 날짜와 현재 시각을 환경 변수로 받을 수 있게 짠다(`BACKUP_NOW`, 없으면 `date`). 테스트는 그 값을 고정한다.
- 시크릿은 가짜 값만. kind의 SOPS 시험은 실행마다 `age-keygen`으로 새 키를 만들어 쓰고 버린다. 레포의 `.sops.yaml` 공개 키로 암호화된 실제 파일은 kind에서 풀지 않는다(비밀 키가 CI에 없다). CI의 시크릿은 Cloudflare 쪽 값(`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_ZONE_ID`, `PROJECT_BY_HOST`, SDD 10)와 운영 도메인 목록(`HOSTNAME_DENYLIST`, 2026-11-30 추가)뿐이고, zone 검사와 Worker 배포 작업만 쓴다 (7절). 테스트 작업은 시크릿을 쓰지 않는다.
- 시험 resource: 테스트가 만드는 namespace, Pod, Deployment, Application은 이름이 `test-`로 시작하고 테스트가 끝나면 지운다. Chainsaw가 테스트마다 만드는 namespace도 같다. 운영 cluster의 시험 namespace는 namespace template(`charts/project`)으로 만든다. 그래야 운영 프로젝트와 같은 정책 아래에서 잰다.
- 공인 주소, hostname, tailnet 주소, tunnel ID, 계정 ID는 테스트 코드, fixture, 측정 기록에도 넣지 않는다 (DR-2). 리허설 도구는 그 값을 환경 변수로 받고 결과에는 수와 상태 코드만 남긴다.

### 1.3 명령

| 명령 | 내용 |
| --- | --- |
| `npm test` | Vitest 단위 테스트 전부 (2.1, 2.3 ~ 2.5, 2.7) |
| `npm run test:policy` | `kyverno test tests/policy/`와 kubeconform fixture 검사 (2.2) |
| `npm run test:rules` | `promtool test rules tests/rules/*.test.yaml` (2.6) |
| `npm run check` | 정적 검사 전부: gitleaks, `check:addresses`, `check:sops`, `check:cidr`, `check:manifests`, `check:workflows`, `check:maintenance-html`(2026-11-30 추가), `check:test-names`, `check:trace` |
| `npm run check:manifests` | `charts/project`를 `projects/*/values.yaml`마다 `helm template`으로 렌더링하고 `platform/`과 함께 kubeconform과 Kyverno 정책을 돌린다 (FR-35) |
| `npm run check:test-names` | 테스트 이름(Vitest, Kyverno, promtool, Chainsaw)이 SRS에 있는 ID로 시작하는지 본다 |
| `npm run check:trace` | SRS의 FR·NFR마다 이 문서에 테스트 행이나 인수 항목이 있는지, 이 문서의 ID가 전부 SRS에 있는지 본다 |
| `npm run test:cluster:kind` | kind cluster를 만들고 Cilium, Gateway API CRD, Gitea, Argo CD, KSOPS를 넣은 뒤 `chainsaw test tests/cluster/ --selector env=kind`를 돌리고 cluster를 지운다 (3절) |
| `npm run test:cluster:live` | 운영자 노트북에서만. 지금 kubeconfig의 cluster에 `chainsaw test tests/cluster/ --selector env=live`를 돌린다 (5절) |
| `npm run check:zone` | `tools/zone-check`로 실제 zone 설정과 `cloudflare/zone.yaml`을 비교한다. Cloudflare token이 있어야 해서 CI의 `zone` 작업과 운영자만 돌린다 (FR-19) |

### 1.4 도구 결정

- 2026-11-30: manifest 정책 검사 도구는 Kyverno CLI다 (FR-35, SDD 4.5.8이 STP에 맡긴 선택). 버린 것: conftest (정책을 Rego로 써야 해 이 레포에 언어가 하나 더 늘고, 같은 정책을 cluster의 admission controller로 올리려면 OPA Gatekeeper용으로 다시 써야 한다), 손으로 짠 스크립트 (Kubernetes 필드 해석을 직접 유지해야 한다). 이유: 유지보수성(정책이 manifest와 같은 YAML이다), 확장성(같은 정책 파일을 나중에 cluster 안 Kyverno admission controller로 올릴 수 있다), 테스트 용이성(`kyverno test`가 fixture와 기대 결과를 한 파일로 묶는다). (Claude Opus 5.5 제안, 협의 전)
- 2026-11-30: cluster 위 동작은 Chainsaw 테스트로 쓰고, CI에서는 kind, 운영 cluster에서는 운영자 노트북에서 같은 파일을 돌린다 (FR-2 ~ FR-34, NFR-5). 버린 것: kuttl (Chainsaw가 이어받은 도구이고 개발이 멈췄다), bats와 `kubectl` 셸 스크립트 (assert와 정리를 테스트마다 손으로 짜야 하고, 실패한 테스트가 시험 resource를 남긴다), Vitest와 Kubernetes client library (기대 상태 비교를 코드로 다시 써야 한다), CI에서 운영 cluster로 직접 시험 (CI에 cluster 자격 증명을 둬야 해 NFR-5와 SDD 9의 "CI는 cluster 자격 증명을 갖지 않는다"를 어긴다). 이유: 테스트 용이성(만든 resource를 Chainsaw가 지운다), 유지보수성(한 테스트 파일이 두 cluster에서 돈다), 종속성(CI가 외부 cluster에 기대지 않는다). (Claude Opus 5.5 제안, 협의 전)
- 2026-11-30: 코드와 검사 스크립트의 단위 테스트는 Vitest 하나로 하고, `tools/`의 검사 명령은 TypeScript로 쓴다. 콘텐츠 백업의 셸 스크립트도 Vitest가 임시 폴더에서 실행해 본다 (FR-19, FR-21 ~ FR-26, FR-45 ~ FR-47, NFR-3, NFR-13). 버린 것: 점검 Worker를 `@cloudflare/vitest-pool-workers`로 Workers runtime에서 돌리기 (`handle`이 `fetch`를 인자로 받는 순수 함수라 runtime이 필요 없고, runtime 동작은 8절이 실제 Worker로 본다), 셸 스크립트에 bats 따로 두기 (실행기가 둘이 된다). 이유: 유지보수성(실행기와 언어가 하나), 종속성(kibotos-blog STP와 같은 실행기라 점검 Worker 테스트를 옮겨 쓴다). (Claude Opus 5.5 제안, 협의 전)
- 2026-11-30: alert rule은 `promtool test rules`로 시험한다 (FR-39 ~ FR-41, NFR-12). 버린 것: kind에 kube-prometheus-stack을 올려 실제로 firing시키기 (기준 시간 5분 ~ 26시간을 기다려야 하고 CI 시간이 늘어난다). 이유: 테스트 용이성(가짜 시계열로 기준 시간 직전과 직후를 바로 본다). 전송까지의 확인은 8절이다. (Claude Opus 5.5 제안, 협의 전)
