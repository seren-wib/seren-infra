### 4.2 프로젝트 격리와 Pod 네트워크 (FR-8 ~ FR-13, NFR-20 ~ NFR-23)

| 항목 | 내용 |
| --- | --- |
| 책임 | 프로젝트마다 namespace 하나와 그 안의 ResourceQuota, LimitRange, 기본 차단 NetworkPolicy를 한 template으로 만든다. 노드가 달라도 Pod끼리 통신하게 한다 |
| 제공 인터페이스 | Helm chart `charts/project`의 values(아래 구성). FR-8 ~ FR-13, NFR-21, NFR-22 |
| 의존 | cluster와 노드(Cilium), GitOps(ApplicationSet이 chart를 프로젝트마다 적용), 방문자 경로(Gateway에서 들어오는 허용 정책) |
| 구현 모듈 | `charts/project/templates/namespace.yaml`, `serviceaccount.yaml`, `resourcequota.yaml`, `limitrange.yaml`, `networkpolicy.yaml`, `ciliumnetworkpolicy.yaml`, `httproute.yaml`, `charts/project/values.schema.json` |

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
