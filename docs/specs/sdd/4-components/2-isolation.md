### 4.2 프로젝트 격리와 Pod 네트워크 (FR-8 ~ FR-13, NFR-20 ~ NFR-23, NFR-26)

| 항목 | 내용 |
| --- | --- |
| 책임 | 프로젝트마다 namespace 하나와 그 안의 ResourceQuota, LimitRange, 기본 차단 NetworkPolicy를 한 template으로 만든다. 노드가 달라도 Pod끼리 통신하게 한다 |
| 제공 인터페이스 | Helm chart `charts/project`의 values(아래 구성). FR-8 ~ FR-13, NFR-21, NFR-22, NFR-26 |
| 의존 | cluster와 노드(Cilium), GitOps(ApplicationSet이 chart를 프로젝트마다 적용), 방문자 경로(Gateway에서 들어오는 허용 정책) |
| 구현 모듈 | `charts/project/templates/namespace.yaml`, `serviceaccount.yaml`, `resourcequota.yaml`, `limitrange.yaml`, `networkpolicy.yaml`, `ciliumnetworkpolicy.yaml`, `httproute.yaml`, `build.yaml`, `_helpers.tpl`(기본 차단·kube-dns·`egressTo` 정책을 두 namespace가 같이 쓴다), `charts/project/values.schema.json`, `platform/argocd/build-namespace-pods.yaml`, `platform/argocd/namespace-pod-security.yaml` (2026-11-30 추가: `build.yaml`, `_helpers.tpl`, `platform/argocd/build-namespace-pods.yaml`, `platform/argocd/namespace-pod-security.yaml`) |

#### 4.2.1 구성

`projects/<project>/values.yaml`의 namespace 부분이다. 값이 없으면 chart 기본값을 쓴다.

```yaml
namespace: <project>               # 폴더 이름과 같다
quota:
  requests.cpu: "2"                # chart 기본값
  requests.memory: 4Gi
  limits.memory: 8Gi
  pods: "20"
limitRange:
  defaultRequest: { cpu: 100m, memory: 128Mi }   # FR-11
  default:        { memory: 256Mi }               # CPU limit은 두지 않는다
ingressFrom:                       # 기본 차단에 더하는 허용
  - gateway                        # Gateway에서 오는 요청만 받는다 (프로젝트 경로가 있을 때)
egressTo: []                       # 기본 빈 목록. 필요한 대상은 프로젝트가 적는다
build:                             # 빌드 namespace (4.2.6, 2026-11-30 추가)
  enabled: false                   # 기본 끔
  quota: { requests.cpu: "1", requests.memory: 2Gi, limits.memory: 4Gi, pods: "3" }
  egressTo: []                     # 빌드 Pod가 나가는 대상. 프로젝트 namespace의 egressTo와 따로다
```

- CPU limit을 기본으로 두지 않는 것은 CPU throttling이 응답 지연을 만들기 때문이다. memory는 limit을 둬서 노드 OOM을 막는다. (협의 결정. 값은 첫 workload 뒤 다시 본다)
- quota 기본값은 homelab 한 대(할당 가능 자원을 아직 안 쟀다)에 프로젝트 둘이 들어간다는 가정의 잠정값이다. 노드 자원을 잰 뒤 고친다 (12.2).

#### 4.2.2 namespace 만들기 (FR-8)

- 경로: `projects/<project>/` 폴더가 `main`에 들어오면 ApplicationSet이 그 프로젝트 Application을 만들고 Application이 `charts/project`를 적용한다 (GitOps).
- 처리: Namespace, ResourceQuota 1개, LimitRange 1개, NetworkPolicy 2개(기본 차단, kube-dns 허용), `ingressFrom`마다 허용 정책 하나(`gateway`는 CiliumNetworkPolicy, 나머지는 NetworkPolicy)가 같은 sync에 생긴다. `route.l7Flow: true`면 L7 규칙이 있는 CiliumNetworkPolicy가 하나 더 생긴다(방문자 경로).
- 권한 (2026-11-30 추가): Namespace에 label `pod-security.kubernetes.io/enforce: restricted`와 같은 값의 `warn`, `audit` label을 단다(NFR-21). `default` ServiceAccount를 chart가 `automountServiceAccountToken: false`로 덮어쓴다(NFR-22). chart는 Role, RoleBinding을 만들지 않는다(NFR-23). values로 이 셋을 끄는 칸은 두지 않는다. 프로젝트 manifest가 지킬 container 규칙(NFR-20)은 CI 정책 검사가 본다(GitOps의 CI manifest 검사).
- 응답: Application `Synced`, `Healthy`.
- 오류: values가 schema(`charts/project/values.schema.json`)에 안 맞으면 Helm이 렌더링을 거절하고 Application이 `Unknown`이다.

#### 4.2.3 기본 차단 NetworkPolicy (FR-9, FR-10)

```yaml
# 기본 차단: 들어오고 나가는 것 모두
kind: NetworkPolicy
spec: { podSelector: {}, policyTypes: [Ingress, Egress] }
---
# kube-dns 53만 나가기 허용 (FR-10)
kind: NetworkPolicy
spec:
  podSelector: {}
  policyTypes: [Egress]
  egress:
    - to:
        - namespaceSelector: { matchLabels: { kubernetes.io/metadata.name: kube-system } }
          podSelector: { matchLabels: { k8s-app: kube-dns } }
      ports: [{ port: 53, protocol: UDP }, { port: 53, protocol: TCP }]
```

- 표준 Kubernetes NetworkPolicy만 쓴다. Cilium 전용 CiliumNetworkPolicy는 L7 규칙이나 FQDN 규칙이 필요할 때만 프로젝트가 더한다.
- Gateway(Cilium Gateway API)는 Cilium이 `reserved:ingress` identity로 보내므로 `ingressFrom: gateway`는 그 identity를 허용하는 CiliumNetworkPolicy 하나로 렌더링한다. 이 정책으로 Gateway 요청이 들어오는지는 3.3의 시험 route에서 같이 본다.

#### 4.2.4 LimitRange와 ResourceQuota (FR-11, FR-12)

- LimitRange `default`·`defaultRequest`가 requests를 적지 않은 container에 들어간다. 그래도 DR-10은 manifest에 requests를 직접 적게 하고 CI가 검사한다 (GitOps와 배포의 CI manifest 검사).
- ResourceQuota가 있으면 requests 없는 Pod는 LimitRange 기본값으로 채워진 뒤 quota 합계로 판정된다. 넘으면 API가 `exceeded quota`로 거절한다.

#### 4.2.5 노드 사이 Pod 통신 (FR-13)

- Cilium이 VXLAN으로 Pod 사이 packet을 노드의 Tailscale 주소 사이에 싣는다. 사이트가 달라도 같은 경로다.
- 오류: MTU가 크면 큰 응답이 잘린다. 3.2에서 잰다 (NFR-14).
- 자주 통신하는 Pod를 같은 `provider`에 두는 affinity는 미결이다 (12.2).

#### 4.2.6 빌드 namespace (NFR-26)

2026-11-30 추가. 콘텐츠가 노드에만 있어 cluster 안에서 image를 만드는 프로젝트(지금은 블로그, kibotos-blog SDD 4.9.2)의 빌드 Job이 도는 자리다. 결정과 버린 안은 12.1 "블로그 빌드 자리를 정하며 정한 것"이다.

- 경로: `projects/<project>/values.yaml`에 `build.enabled: true`를 적으면 같은 Application의 `charts/project`가 Namespace `<project>-build`를 같이 만든다. 빌드 Job manifest는 `projects/<project>/manifests/build/`에 `namespace: <project>-build`로 두고 같은 Application이 적용한다. ApplicationSet은 그대로다.
- 처리: 빌드 namespace에 Namespace, token 없는 `default` ServiceAccount, ResourceQuota `build`(`build.quota`), LimitRange `build`(프로젝트의 `limitRange`), 기본 차단과 kube-dns 허용 NetworkPolicy, `build.egressTo`의 정책이 생긴다. 들어오는 허용 정책은 없다(`ingressFrom`은 프로젝트 namespace에만 걸린다).
- 권한: Namespace label은 `pod-security.kubernetes.io/enforce: privileged`, `warn`과 `audit`은 `restricted`, 그리고 `seren-infra/build: "true"`다. values로 바꾸는 칸은 없다. BuildKit rootless가 쓰는 seccomp `Unconfined`는 Pod Security `baseline`부터 거절해 enforce를 `privileged`로 둔다. 대신 ValidatingAdmissionPolicy `build-namespace-pods`(`platform/argocd/build-namespace-pods.yaml`, label `seren-infra/build=true`인 namespace에 binding)가 Pod 생성과 ephemeral container 추가를 본다. 요구하는 것: NFR-20의 규칙(`privileged` 아님, `allowPrivilegeEscalation: false`, `runAsNonRoot`, `capabilities.drop: [ALL]`, Pod의 seccomp `RuntimeDefault`나 `Localhost`, `hostNetwork`·`hostPID`·`hostIPC` 없음), volume은 `restricted` 목록(configMap, csi, downwardAPI, emptyDir, ephemeral, persistentVolumeClaim, projected, secret)뿐, `nodeName` 없음, `nodeSelector`에 `content`, `node-role.kubernetes.io/` toleration과 key 없는 toleration 없음, Pod의 AppArmor는 `RuntimeDefault`나 없음, hostPort·sysctl·ephemeral container 없음, `procMount: Default`, `automountServiceAccountToken: false`. 예외는 이름이 `image`인 container의 세 칸(seccomp `Unconfined`, `allowPrivilegeEscalation`, `capabilities.add`의 `SETUID`·`SETGID`)과 그 container의 AppArmor `Localhost` `rootlesskit`다. 세 칸 모두 3.4 스파이크에서 필요했다(하나라도 빼면 빌드가 시작하지 못했다). AppArmor는 `Unconfined` 없이 `rootlesskit`으로 된다. `image` container는 Secret을 env(`secretKeyRef`, `envFrom.secretRef`)나 volume(`secret`, `projected`의 `secret`)으로 받지 않는다. push는 `ghcr-push`를 받은 다른 container가 `restricted` 규칙 그대로 한다(kibotos-blog NFR-42). (2026-11-30 같은 날 변경. 이전에는 네 칸이었고 AppArmor `Unconfined`도 허용했다. 3.4 스파이크 결과로 줄였다) Pod Security `restricted`보다 좁은 곳(volume은 같고, Pod의 AppArmor `Localhost`, sysctl, ephemeral container, 노드 고르기)은 빌드 Pod에 쓸 일이 없어서 막았다.
- 담는 것: 콘텐츠 PVC(콘텐츠 PV는 PVC 하나에만 묶이므로 빌드 namespace에 두고, PV의 `claimRef` namespace도 `<project>-build`다), 공유 카드 cache PVC, GHCR push Secret `ghcr-push`. 프로젝트 namespace(블로그 Pod)에는 push token이 없다. LimitRange 기본 memory limit(256Mi)은 빌드에 작으므로 빌드 container는 limit을 직접 적는다(DR-10).
- 응답: Application `Synced`, `Healthy`. 규칙을 어긴 Pod는 kube-apiserver가 policy 이름과 `message`를 담은 오류로 거절한다. admission 거절은 Pod 실패가 아니라서 Job은 `Failed`가 되지 않고 `FailedCreate` event를 남기며 Pod 만들기를 다시 시도한다. 그래서 빌드 Job template에는 `activeDeadlineSeconds`가 있어야 한다(블로그 manifest가 정한다). (2026-11-30 같은 날 변경. 이전에는 "Job은 Pod를 못 만들어 `Failed`가 된다"였다. 설계 리뷰에서 틀린 것으로 나왔다)
- 오류: policy 평가가 오류를 내면 `failurePolicy: Fail`이라 Pod가 거절된다(빌드가 멈추고 사이트는 그대로다). policy가 없으면 빌드 namespace에는 `privileged`만 남는다. 그래서 policy와 binding은 root Application이 sync하는 `platform/argocd/`에 sync-wave `-1`로 두어 ApplicationSet(과 그것이 만드는 프로젝트 Application)보다 먼저 들어가게 한다. 같은 wave `-1`의 `platform/argocd/namespace-pod-security.yaml`(ValidatingAdmissionPolicy `namespace-pod-security`, `CREATE`·`UPDATE`, `failurePolicy: Fail`)은 non-platform Namespace가 `pod-security.kubernetes.io/enforce: restricted`와 `warn`·`audit: restricted`를 지키는지 검사하며, `<project>-build` 이름에 `seren-infra/build: "true"`와 `enforce` 값을 갖춘 빌드 namespace만 예외로 둔다(label 약화와 `*-version` 하향 고정도 차단, 2026-11-30 추가).

