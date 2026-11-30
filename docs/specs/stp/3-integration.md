## 3. 통합 테스트

CI runner 안의 kind cluster에서 Chainsaw로 돈다. 테스트마다 label `kind: "true"`가 붙고, 운영 cluster에서도 도는 테스트는 `live: "true"`도 붙는다. 고르는 것은 `--selector kind=true`, `--selector live=true`다 (5절). 아래 표의 `env=kind,live`는 이 두 label을 뜻한다 (2026-11-30 변경. 이전에는 label 하나 `env`에 `kind`와 `live`를 같이 붙인다고 적었는데 label key 하나에는 값이 하나뿐이다)

2026-11-30 진행: `tests/cluster/kind/`와 3.1의 FR-2, 3.2의 FR-8 ~ FR-13, NFR-21 여덟 개를 넣었다(PR #60). 첫 CI 실행에서 8/8 통과, cluster 준비 102초, 작업 전체 2분 19초. chart가 먼저 있어서 실패하는 단계 없이 처음부터 통과했다. FR-7은 `platform/storage/`가 생긴 뒤, 3.3과 3.4는 다음 PR이다.

kind cluster는 `npm run test:cluster:kind`가 CI 작업 한 번에 하나 만든다.

1. `tests/cluster/kind/cluster.yaml`로 control plane 1, worker 3을 만든다. kube-proxy는 끄고(`kubeProxyMode: none`) 기본 CNI를 뺀다. worker 셋에 `provider=homelab`, `storage=local-disk`를 붙인다.
2. Gateway API CRD, Cilium(`bootstrap/cilium/values.yaml` + kind 덮어쓰기, Hubble과 Gateway API 켬), local-path StorageClass(`platform/storage/`)를 넣는다.
3. 3.4가 쓸 Gitea와 Argo CD(`bootstrap/argocd/`, KSOPS 포함)를 넣는다. `age-keygen`으로 그 실행만의 키를 만들어 Secret `sops-age`로 넣는다.
4. Chainsaw가 테스트를 돈다. 테스트마다 namespace를 만들고 끝나면 지운다. FR-5는 worker 하나를 지우므로 마지막에 돈다.
5. cluster를 지운다.

kind의 노드는 한 runner 안의 container라 사이트가 다른 노드, Tailscale 주소, control plane VM은 여기서 보지 못한다. 그것은 5절과 8절이다.

### 3.1 cluster와 노드

| 테스트 | SRS | 기대 |
| --- | --- | --- |
| `fr-2-control-plane-runs-no-test-pods` (`env=kind,live`) | FR-2, DR-5 | control plane 노드 taint에 `node-role.kubernetes.io/control-plane:NoSchedule`이 있고, toleration 없는 시험 Deployment replica 3이 전부 worker node에 있다 |
| `fr-7-pvc-binds-and-keeps-data` (`env=kind,live`) | FR-7, DR-8 | `local-path`로 만든 시험 PVC가 `Bound`이고, Pod가 쓴 파일이 Pod를 지웠다 다시 띄운 뒤에도 있다. PV가 `storage=local-disk` 노드에 있다 |
| `fr-5-drain-moves-pods-and-delete-removes-node` (`env=kind`) | FR-5 | 시험 Deployment(replica 2, PDB `maxUnavailable: 1`)가 있는 worker를 drain하면 그 노드의 DaemonSet 아닌 Pod가 0개이고 Deployment ready replica가 2로 돌아온다. 노드를 지운 뒤 `kubectl get nodes`에 없다 |

### 3.2 격리와 Pod 네트워크

시험 namespace는 `charts/project`를 Helm으로 설치해 만든다. 운영 프로젝트와 같은 template이다.

| 테스트 | SRS | 기대 |
| --- | --- | --- |
| `fr-8-template-creates-quota-limitrange-policies` (`env=kind,live`) | FR-8 | 설치한 시험 namespace에 ResourceQuota 1개, LimitRange 1개, 기본 차단과 kube-dns 허용 NetworkPolicy, `ingressFrom` 허용 정책이 있다 |
| `fr-9-blocks-ingress-from-another-namespace` (`env=kind,live`) | FR-9 | 다른 시험 namespace의 Pod에서 시험 Service로 `curl`이 5초 안에 연결되지 않는다. 그 namespace를 허용하는 NetworkPolicy를 더하면 200이다 |
| `fr-10-allows-dns-and-blocks-other-egress` (`env=kind,live`) | FR-10 | 시험 Pod에서 `nslookup kubernetes.default`가 답을 받고, 노드 주소의 `hostNetwork` 시험 서버(운영 cluster에서는 cluster 밖 주소)로 `curl`이 5초 안에 연결되지 않는다 |
| `fr-11-fills-default-requests` (`env=kind,live`) | FR-11 | requests 없이 만든 시험 Pod의 spec에 CPU 100m, memory 128Mi requests와 memory 256Mi limit이 들어 있다 |
| `fr-12-rejects-pod-over-quota` (`env=kind,live`) | FR-12 | quota를 넘는 requests의 시험 Pod 생성이 `exceeded quota`로 거절된다 |
| `nfr-21-rejects-privileged-pods-in-project-namespaces` (`env=kind,live`) | NFR-21 | 시험 namespace에서 `privileged: true` Pod와 `runAsNonRoot`가 없는 Pod의 생성이 `violates PodSecurity "restricted"`로 거절되고, NFR-20 규칙을 지킨 Pod는 `Running`이다. FR-10의 `hostNetwork` 시험 서버는 시험 namespace 밖(`privileged` 수준의 시험 전용 namespace)에 둔다 (2026-11-30 추가) |
| `nfr-26-build-namespace-admits-only-the-image-exception` (`env=kind,live`) | NFR-26 | `build.enabled: true`로 설치한 시험 빌드 namespace에서 `privileged: true` Pod와 seccomp `Unconfined`를 `image` 아닌 container에 둔 Pod가 `build-namespace-pods`로 거절되고, `image` container만 예외를 쓴 Pod는 만들어진다 (2026-11-30 추가) |
| `fr-13-pods-on-two-workers-reach-each-other` (`env=kind,live`) | FR-13 | 서로 다른 worker에 하나씩 둔 시험 Pod 사이에서 Pod IP로 `curl`이 200이다. kind에서는 같은 runner 안이라 사이트가 다른 경우는 cloud worker를 붙인 뒤 8절 순서 12 (SRS 7.1) (2026-11-30 변경. 이전에는 "5절"이었다) |

### 3.3 Gateway와 요청 기록

Tunnel은 kind에 없다. 테스트는 Gateway `edge`의 Service에 `Host` 헤더를 붙여 cluster 안 시험 Pod에서 보낸다. hostname은 `test-<무작위>.invalid`처럼 실제로 없는 이름을 쓴다.

(2026-11-30 진행: `fr-16`을 kind `cluster` job에 넣었다. 테스트는 `platform/gateway/gateway.yaml`을 적용하고 지우지 않는다(다른 Gateway 테스트와 같이 쓸 수 있고, 운영 cluster에서 실수로 돌려도 Gateway가 남는다). `fr-18`은 써서 kind에서 돌렸고 실패해 넣지 않았다(PR #67 첫 실행): Gateway를 거친 요청 뒤 `hubble observe --protocol http`가 `l7Flow: false` namespace에서 22건, `true`에서 44건이었다. 꺼도 남는 것은 Gateway Envoy의 요청 기록이었다(3.3 실측으로 확인). `envoy.log.accessLogEnabled: false` 적용 뒤 `fr-17`과 `fr-18` kind 테스트는 후속 PR로 넣는다. `fr-16`의 `env=live` label은 안 달았다. 운영 cluster의 같은 확인은 STP 8 순서 2의 시험 hostname으로 한다. FR-18의 L7 policy는 Pod port를 고르므로 `route.port`는 Service port와 Pod port가 같아야 한다. kind 노드에는 `tailscaled`가 없어 `src_valid_mark`로 Gateway 요청이 503이 되던 것(SDD 12.1)은 kind에서 재현되지 않는다. 그 수정은 단위 테스트(2절)와 운영 cluster 측정이 본다)

| 테스트 | SRS | 기대 |
| --- | --- | --- |
| `fr-16-route-sends-host-to-project-service` (`env=kind,live`) | FR-16 | 시험 namespace route의 hostname으로 보낸 요청에 그 namespace 시험 Service의 본문이 온다. 다른 hostname은 404다 |
| `fr-17-access-log-off-leaves-no-gateway-log` (`env=kind`) | FR-17 | `envoy.log.accessLogEnabled: false` 상태에서 `l7Flow: false` 시험 route에 요청 10개를 보낸 뒤 Gateway(Envoy) Pod 로그와 Hubble L7 HTTP flow에 그 hostname이 0줄이다 (2026-11-30 변경. 이전에는 "켠 route는 10줄이다"가 있었으나 Cilium 1.20.5에서 Envoy access log는 cluster 전체 끔이고 프로젝트별 L7 관측은 `fr-18`이 본다, SDD 3.3·12.1) |
| `fr-18-l7-flow-off-leaves-no-hubble-http-flow` (`env=kind`) | FR-18 | `l7Flow: false` 시험 namespace에 HTTP 요청 10개를 보낸 뒤 `hubble observe --namespace <ns> --protocol http`가 0건이다. `l7Flow: true` namespace는 10건 이상이다 |

### 3.4 GitOps

Gitea의 시험 레포에 PR의 작업 트리를 push한다. `platform/argocd/applicationsets.yaml`은 `repoURL`만 Gitea 주소로 바꿔 적용한다. 테스트가 Gitea에 커밋을 더하고, Argo CD가 기다리지 않게 `argocd app get --refresh`로 다시 읽게 한다. 시험 image는 `tests/fixtures/images/`의 Dockerfile로 runner에서 빌드해 `kind load`로 넣는다.

| 테스트 | SRS | 기대 |
| --- | --- | --- |
| `fr-27-project-folder-creates-application` (`env=kind`) | FR-27 | `projects/test-app/`을 Gitea에 커밋하면 Application `test-app`이 생기고 `Synced`, `Healthy`다. 폴더를 지운 커밋 뒤 Application이 없다 |
| `fr-28-commit-changes-configmap` (`env=kind`) | FR-28 | 시험 ConfigMap 값을 바꾼 커밋 뒤 손으로 sync하지 않아도 cluster의 값이 바뀐다 |
| `fr-29-direct-edit-shows-out-of-sync` (`env=kind`) | FR-29, DR-1 | `kubectl`로 시험 ConfigMap을 고치면 Application이 `OutOfSync`이고, 값은 Argo CD가 덮지 않아 고친 값 그대로다(`selfHeal: false`) |
| `fr-30-sops-file-becomes-secret` (`env=kind`) | FR-30 | 그 실행의 공개 키로 암호화한 시험 SOPS 파일을 커밋하면 cluster Secret의 값이 원래 평문과 같다. `sops-age`를 지우면 Application이 `ComparisonError`다 |
| `fr-32-failing-readiness-keeps-old-pods` (`env=kind`) | FR-32 | readiness가 늘 실패하는 시험 image로 바꾼 커밋 뒤 rollout이 끝나지 않고, 이전 Pod가 `Ready`로 남아 Service 요청이 200이다. 정상 image로 바꾸면 rollout이 끝나고 Pod image가 한 가지다 |
| `fr-34-revert-restores-previous-image` (`env=kind`) | FR-34 | image tag를 바꾼 커밋을 `git revert`하면 sync 뒤 Deployment의 image가 이전 tag다 |
| `fr-33-argocd-shows-sync-health-image` (`env=kind,live`) | FR-33 | `argocd app list`에 Application마다 sync와 health가 있고, `argocd app get`의 summary에 image가 있다 (2026-11-30 변경. 이전에는 SRS 검증과 SDD 4.5.7이 어긋난다고 적었다. SRS FR-33 검증을 SDD에 맞췄다) |
| `dr-6-project-isolation` (`env=kind`) | DR-6, NFR-21, NFR-26 | 프로젝트 A의 manifest가 프로젝트 B의 `-build` namespace에 ConfigMap을 넣으려 하면 전용 AppProject `project-<A>`가 거절하고 ConfigMap이 생기지 않는다. `namespace-pod-security`가 `seren-infra/build=true` 없는 `privileged` Namespace 생성과 기존 프로젝트·빌드 Namespace label 약화를 거절한다 (2026-11-30 추가) |

FR-31(Image Updater와 GHCR)은 실제 GHCR와 이 레포 `main`에 쓰는 일이라 8절에서 본다.
