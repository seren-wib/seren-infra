## 2. 단위 테스트

cluster 없이 도는 테스트다. CI의 `unit` 작업(2.1, 2.3 ~ 2.7)과 `manifests` 작업(2.2)이 돌린다 (7절).

### 2.1 점검 Worker (`workers/maintenance/`)

`handle(request, fetch, config)`에 가짜 `fetch`와 시험 프로젝트 설정 둘을 넣는다. 시험 설정은 locale prefix 목록이 서로 다르다. 점검 화면은 실제 `workers/maintenance/pages/`의 HTML을 쓰고, 그 내용(문구, 링크)은 FR-52 행이 본다. 배포되는 HTML이 외부 파일을 부르지 않는지는 2.4의 FR-50 검사가 본다 (SRS 3.4) (2026-11-30 변경. 처음에는 외부 파일을 부르지 않는지도 프로젝트 테스트 몫이었다. 같은 날 다시 바꿈: 이전에는 "시험 설정의 점검 HTML은 `tests/fixtures/maintenance/`의 짧은 HTML이다. 프로젝트의 실제 HTML 내용(문구, 언어)은 그 프로젝트 SRS의 규칙을 따르고"였다. 점검 화면은 이 레포가 정한다, SRS 7.1). kibotos-blog STP 2.7(301a0e7)의 FR 행 7개 중 6개를 옮긴 것이다. (2026-11-30 변경: 문구를 보던 부분은 FR-52 행으로, kibotos-blog FR-235(점검 HTML이 다른 파일을 부르지 않음)는 2.4의 FR-50으로 옮겼다. 이전에는 그 둘을 블로그에 남긴다고 적었다)  대비 hostname 테스트 4개(kibotos-blog NFR-38)는 대비 경로를 버렸으므로 옮기지 않는다 (SDD 4.4).

| 테스트 | SRS | 기대 |
| --- | --- | --- |
| `FR-21 handle applies each project's own config by host` | FR-21 | `PROJECT_BY_HOST`에 시험 프로젝트 둘이 있고 `fetch`가 530을 주면, 각 hostname에서 자기 설정의 화면 아닌 경로가 HTML 없는 503이고 자기 locale prefix로 시작하는 주소가 그 언어의 점검 화면이다 (2026-11-30 변경. 이전 이름은 `FR-21 handle serves each project its own maintenance page by host`였고, 기대는 "각 hostname의 응답 본문이 자기 설정의 HTML이다"였다) |
| `FR-21 handle passes the origin response through for a host with no project` | FR-21 | `PROJECT_BY_HOST`에 없는 hostname은 `fetch`가 530을 줘도 응답이 그 530 그대로다 |
| `FR-22 handle returns 503 with the page when the origin is down` | FR-22 | `fetch`가 던지거나 502, 504, 520 ~ 527, 530을 주면 상태가 503이고 본문이 점검 화면 HTML이다(2026-11-30 변경. 이전에는 "설정의 HTML"). 코드 목록은 SDD 4.4.2의 것이고, Gateway의 backend 없음 코드가 정해지면(SDD 3.3) 이 행에 더한다 (kibotos-blog FR-232 테스트에서 옮김) |
| `FR-22 handle shows the page for a 503 that the Gateway made itself` | FR-22 | 본문이 `upstream connect error or disconnect/reset before headers`나 `no healthy upstream`으로 시작하는 503이면 점검 응답이다 (2026-11-30 추가) |
| `FR-22 handle passes a 503 that the project made itself` | FR-22 | 그 밖의 503은 origin 응답 객체가 그대로 나간다 (2026-11-30 추가) |
| `FR-53 pickLocale follows the locale prefixes of the config` | FR-53 | kibotos-blog 설정(`/kr/`, `/en/`, 기본 `kr`)에서 `/en/...` 화면 요청은 `en` HTML, `/kr/...`와 `/`와 `/en`은 `kr` HTML이다 (kibotos-blog FR-233 테스트에서 옮김. 2026-11-30 변경. 이전 이름은 `FR-22 pickLocale follows the locale rules of the config`였다. 언어 선택이 FR-53으로 나뉘었다) |
| `FR-53 the build fails for a locale prefix with no page` | FR-53 | `pages/`에 없는 언어(`/ja/`)를 prefix로 넣은 시험 설정은 `projects.ts` 빌드가 그 언어 이름을 담은 오류로 실패한다 (2026-11-30 추가) |
| `FR-21 the build fails for a config with an unknown or missing key` | FR-21 | 설정 키 넷(SDD 4.9.1) 말고 다른 키(`pickLocale`)가 있거나 키 하나(`nonPageHeaders`)가 빠지거나 locale prefix가 `/<언어>/` 모양이 아니면(`/en`) `projects.ts` 빌드가 그 키나 값을 담은 오류로 실패한다 (2026-11-30 추가) |
| `FR-53 every project config in the repo builds` | FR-53 | `workers/maintenance/projects/*/config.json` 전부가 실제 `pages/`로 빌드되고, 폴더마다 `src/bundle.ts`가 그 설정을 묶는다 (2026-11-30 추가) |
| `FR-52 the maintenance pages show the message and a retry link` | FR-52 | `pages/kr.html`에 "서버 점검 중이에요", "잠시 뒤 다시 와 주세요", "다시 시도"가, `pages/en.html`에 "The server is under maintenance", "Please come back in a little while", "Try again"이 있다. 두 파일의 다시 시도 링크가 `href=""`인 `a`이고 `<script>`가 0개다. `<html lang>`이 `ko`, `en`이다 (2026-11-30 추가. 문구는 kibotos-blog STP 2.7이 블로그에 남겼던 부분이다) |
| `FR-23 maintenanceResponse sets Retry-After and no-store` | FR-23 | 점검 응답에 `Retry-After: 60`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`가 있다 (kibotos-blog FR-234 테스트에서 옮김) |
| `FR-24 maintenanceResponse returns a bare 503 for non-page requests` | FR-24 | `nonPagePrefixes`로 시작하는 경로, 마지막 조각에 점이 있는 경로, `RSC` 헤더가 있는 요청은 503이고 `Content-Type`이 `text/plain`이며 본문이 비었다 (kibotos-blog FR-236 테스트에서 옮김) |
| `FR-25 handle passes responses outside the down list through` | FR-25 | `fetch`가 200, 301, 304, 404, 500, 503을 주면 상태 코드, 헤더, 본문 바이트가 받은 것과 같다 (kibotos-blog FR-237 테스트에서 옮김) |
| `FR-25 handle returns the origin response again once the origin answers` | FR-25 | 가짜 `fetch`가 530을 주다가 200을 주기 시작하면 같은 주소의 다음 응답이 200이고 본문이 origin의 것이다 (kibotos-blog FR-248 테스트에서 옮김) |
| `FR-26 the fetch handler calls passThroughOnException before handle` | FR-26 | 가짜 `ctx`가 호출 순서를 기록한다. `handle`이 던지게 만든 요청에서 `passThroughOnException`이 `handle`보다 먼저 한 번 불렸다. 예외 뒤 실제로 origin 응답이 나가는지는 Workers runtime의 일이라 이 테스트가 못 본다 (8절 순서 4) |

### 2.2 manifest 정책 (`tools/manifest-policy/`)

`tests/policy/kyverno-test.yaml`이 정책과 fixture와 기대 결과(통과, 실패)를 묶는다. fixture는 규칙마다 어긴 것 하나와 지킨 것 하나다. 정책은 `projects/*/manifests/`와 `charts/project`의 렌더링 결과에 걸고, `platform/`에는 schema 검사만 건다. 콘텐츠 백업 CronJob의 hostPath는 platform namespace라 규칙 밖이다 (SDD 4.7.4).

| 테스트 | SRS | 기대 |
| --- | --- | --- |
| `FR-35 rejects a container without a readiness probe` | FR-35 | readiness probe 없는 Deployment fixture가 실패, 있는 것이 통과 |
| `FR-35, DR-10 rejects a container without cpu and memory requests` | FR-35, DR-10 | CPU나 memory requests가 빠진 container(init container 포함)가 실패 |
| `FR-35, DR-9 rejects latest and untagged images` | FR-35, DR-9 | `:latest`, tag 없음이 실패. 고정 tag와 `@sha256:` digest가 통과 |
| `FR-35, DR-8 rejects hostPath volumes in project namespaces` | FR-35, DR-8 | 프로젝트 manifest의 hostPath volume이 실패. PVC volume이 통과 |
| `FR-35 kubeconform rejects a manifest that breaks the schema` | FR-35 | 필드 이름이 틀린 Deployment와 CRD schema에 안 맞는 HTTPRoute가 실패 |
| `FR-35 passes a manifest that keeps every rule` | FR-35, NFR-20, NFR-22 | FR-35의 일곱 규칙과 NFR-20, NFR-22 규칙을 다 지킨 fixture가 정책과 schema 검사를 모두 통과 (2026-11-30 변경. 이전에는 다섯 규칙이었다. SRS FR-35에 DR-4, DR-6, DR-7 규칙이 들어갔다) (2026-11-30 같은 날 변경. 이전에는 SRS 칸이 FR-35뿐이었고 기대가 "일곱 규칙을 다 지킨 fixture가"였다. NFR-20, NFR-22 규칙을 더했다) |
| `FR-35, DR-6 rejects a project manifest that names another namespace` | FR-35, DR-6 | `projects/<p>/manifests/`의 resource가 `metadata.namespace`에 `<p>`와 `<p>-build` 말고 다른 값을 적으면 실패. `<p>-build`는 `manifests/build/` 안에서만 통과 (2026-11-30 변경. 이전에는 `<p>`만 통과, NFR-26) |
| `NFR-26 build namespace pods keep the restricted rules except three fields on the image container` | NFR-26 | `tests/policy/build-namespace/`: `platform/argocd/build-namespace-pods.yaml`(ValidatingAdmissionPolicy)을 Pod fixture 서른세 개에 돌린다. 규칙마다 하나씩 어긴 스물아홉 개(`image`의 AppArmor `Unconfined`, `image`에 Secret을 volume·projected volume·`secretKeyRef`·`envFrom`으로 준 것 포함)가 fail, 다 지킨 것, `add: [SETUID, SETGID]`를 쓴 것, push container에 Secret을 준 것 셋이 pass, label 없는 namespace의 하나가 skip. `npm run test:policy` (2026-11-30 추가. 첫 실행 28/28, mutation 네 번에서 2, 1, 1, 2개가 어긋났다. 같은 날 변경: 3.4 결과로 fixture 다섯을 더해 red 5 → green 33/33) |
| `NFR-21, NFR-26 non-platform namespaces enforce restricted unless named <project>-build with seren-infra/build=true` | NFR-21, NFR-26 | `tests/policy/namespace-pod-security/`: `platform/argocd/namespace-pod-security.yaml`(ValidatingAdmissionPolicy)을 Namespace fixture 스물여덟 개에 돌린다. restricted 프로젝트·유효한 `-build`·platform 목록 열둘이 pass, label 없음·`privileged`·`baseline`·`-build` 아닌 이름의 build label·build label 누락/`false`·`-build` 단독 이름·`warn`/`audit`/`enforce` 약화·구버전 `*-version` 고정 열여섯이 fail. `npm run test:policy` (2026-11-30 추가, 28/28) |
| `FR-35, DR-4, DR-7 rejects pinning a project workload to a node name or address` | FR-35, DR-4, DR-7 | 프로젝트 manifest의 `nodeName`, `kubernetes.io/hostname` nodeSelector나 affinity, IP 주소가 든 `hostAliases`가 실패. `content` label nodeSelector는 통과 |
| `NFR-20 rejects containers that can gain privileges` | NFR-20 | `privileged: true`, `allowPrivilegeEscalation`이 없거나 true, `runAsNonRoot`가 없거나 false, `capabilities.drop`에 `ALL` 없음, `seccompProfile.type`이 없거나 `Unconfined`, `hostNetwork: true`, `hostPID: true`, `hostIPC: true`인 fixture 여덟 개가 각각 실패. init container에 규칙을 어긴 fixture도 실패 (2026-11-30 추가) |
| `NFR-22 rejects a pod spec that mounts the service account token` | NFR-22 | Pod template에 `automountServiceAccountToken`이 없거나 true인 Deployment, CronJob fixture가 실패, false가 통과 (2026-11-30 추가) |
| `NFR-23 rejects role bindings in project manifests` | NFR-23 | 프로젝트 manifest의 RoleBinding, ClusterRoleBinding fixture가 각각 실패 (2026-11-30 추가) |

### 2.3 namespace template (`charts/project`)

Vitest가 `helm template charts/project -f <fixture values>`를 돌리고 결과 YAML을 읽는다. fixture values는 기본값만 쓴 것, route가 있는 것, `l7Flow: true`인 것, schema를 어긴 것 넷이다. (2026-11-30 진행: 구현 순서 2에서 `tests/unit/charts/project.test.ts`와 fixture 셋(`defaults`, `ingress`(`ingressFrom` 셋과 quota 변경), `broken`)을 넣었다. route가 있는 것과 `l7Flow: true`인 것, FR-16 ~ FR-18 세 행은 HTTPRoute 렌더링과 함께 구현 순서 3에서 넣고 그때까지 `it.todo`다 (SDD 12.1)) (2026-11-30 진행: 구현 순서 3에서 fixture `route`, `l7flow`와 FR-16, FR-18 행을 넣었다. FR-17만 `it.todo`다) (2026-11-30 진행: 구현 순서 5에서 fixture `build`, `build-broken`과 NFR-26 행 여섯을 넣었다. red 3개(빌드 namespace가 없어 schema 오류) → green 16/16) (2026-11-30 진행: SDD 3.3 실측 뒤 `FR-17` `it.todo`를 `route.accessLog: true` schema 거절 테스트로 바꿨다)

| 테스트 | SRS | 기대 |
| --- | --- | --- |
| `FR-8 renders a namespace with one quota, one limit range and its network policies` | FR-8 | Namespace 1, ResourceQuota 1, LimitRange 1, NetworkPolicy 2(기본 차단, kube-dns 허용), `ingressFrom`마다 허용 정책 1. `gateway`는 CiliumNetworkPolicy, 다른 namespace는 NetworkPolicy다 (SDD 4.2.2) (2026-11-30 변경. 이전에는 테스트 이름이 "three network policies"였고, SDD 4.2.2와 4.2.3이 허용 정책 종류를 다르게 적어 종류를 비워 뒀다. SDD가 맞춰졌다) |
| `FR-8 rejects values that break the schema` | FR-8 | `values.schema.json`에 안 맞는 values에서 `helm template`이 0이 아닌 코드로 끝난다 |
| `FR-9, FR-10 the default policy denies ingress and egress for every pod` | FR-9, FR-10 | 기본 차단 정책이 `podSelector: {}`이고 `policyTypes`가 Ingress, Egress 둘이며 규칙이 없다 |
| `FR-10 the dns policy allows only kube-dns on port 53` | FR-10 | 허용 대상이 `kube-system`의 `k8s-app: kube-dns`뿐이고 포트가 53 UDP, 53 TCP뿐이다 |
| `FR-11 the limit range carries the default requests and memory limit` | FR-11 | `defaultRequest`가 CPU 100m, memory 128Mi, `default`가 memory 256Mi이고 CPU limit이 없다 |
| `FR-12 the resource quota carries the chart defaults` | FR-12 | ResourceQuota의 `hard`가 SDD 4.2.1의 기본값과 같고, values로 바꾸면 그 값이다 |
| `FR-16 leaves the HTTPRoute to the encrypted file next to the values` | FR-16 | route가 있는 values의 렌더링 결과에 HTTPRoute가 0개다 (2026-11-30 변경. 이전에는 `FR-16 renders an HTTPRoute on Gateway edge from the route values`였고 chart가 HTTPRoute를 그렸다, SDD 12.1) |
| `FR-16 the HTTPRoute matches the route values and attaches to Gateway edge` | FR-16 | `tests/unit/platform/gateway.test.ts`. `test-smoke`의 HTTPRoute 파일의 `parentRefs`가 ns `gateway`의 `edge`이고 backend가 `route.service`와 `route.port`이며 `ingressFrom`에 `gateway`가 있다 (2026-11-30 추가) |
| `DR-2 FR-16 the HTTPRoute hostnames are encrypted and KSOPS decrypts the file` | DR-2, FR-16 | 그 파일에 `sops` metadata가 있고 `hostnames` 값이 모두 `ENC[`로 시작하며, `manifests/`의 KSOPS generator가 그 파일을 가리킨다 (2026-11-30 추가) |
| `FR-16 declares one Gateway edge with one HTTP listener open to every namespace` | FR-16 | `platform/gateway/`에 Gateway `edge` 하나, class `cilium`, listener HTTP 80, `allowedRoutes.namespaces.from: All` (2026-11-30 추가) |
| `DR-7 DR-8 the content PV points at the content folder on the content node, read only and kept, for the build claim` | DR-7, DR-8 | `tests/unit/platform/storage.test.ts`. `platform/storage/kibotos-blog-content-pv.yaml`의 PV `kibotos-blog-content`가 콘텐츠 백업 CronJob의 hostPath와 같은 경로를 `local`로 가리키고, `ReadOnlyMany`, `Retain`, StorageClass `""`, `claimRef`가 `kibotos-blog-build/blog-content`, node affinity가 `content In [kibotos-blog]`다 (2026-11-30 추가. red 1 → green) |
| `NFR-21 the test workload runs two replicas under the restricted pod security level` | NFR-21 | `test-smoke` Deployment가 replica 2이고 restricted level의 securityContext와 버전 tag image를 쓴다 (2026-11-30 추가) |
| `NFR-7 FR-32 the blog workload rolls two replicas without dropping requests` | NFR-7, FR-32 | `tests/unit/projects/kibotos-blog.test.ts`. `projects/kibotos-blog/manifests/`의 Deployment가 replica 2, `RollingUpdate` `maxUnavailable: 0`·`maxSurge: 1`, hostname spread `ScheduleAnyway`, readiness `GET /kr/`, liveness `GET /healthz.txt`, requests CPU 100m·memory 256Mi, memory limit 512Mi(CPU limit 없음), `preStop` 5초, `terminationGracePeriodSeconds: 30`이다. PDB는 `maxUnavailable: 1`, Service port는 80 → 3000이다 (2026-11-30 추가. kibotos-blog SDD 4.9.8) |
| `NFR-20 NFR-22 the blog pod stays restricted with a read-only root filesystem` | NFR-20, NFR-22 | `runAsNonRoot`, `runAsUser: 1000`, seccomp `RuntimeDefault`, `allowPrivilegeEscalation: false`, `capabilities.drop: [ALL]`, `automountServiceAccountToken: false`, `readOnlyRootFilesystem: true`, volume은 `/app/.next/cache`의 emptyDir 하나다. env는 없다 (2026-11-30 추가) |
| `FR-35 the blog workload is applied with the image tag and the encrypted route` | FR-35 | `kustomization.yaml`의 `resources`가 Deployment, Service, PDB이고 `images.newTag`가 `d1d9f2e-6387da4`다. KSOPS generator가 `route-hostnames.sops.yaml`을 푼다. container image 줄에는 tag가 없다. `values.yaml`의 `route`는 Service `blog` port 80, `uptimeCheck.path`는 `/healthz.txt`이고 `image`는 없다 (2026-11-30 변경. 이전에는 tag가 생기기 전이라 `resources`가 `[]`였다) |
| `FR-18 renders an L7 policy only when l7Flow is on` | FR-18 | 기본 values, `ingressFrom`만 있는 values, route values에는 L7 규칙이 있는 CiliumNetworkPolicy가 0개, `l7Flow: true`면 1개이고 `reserved:ingress`에서 `route.port`로 오는 HTTP 규칙이다 |
| `NFR-21 labels the namespace with pod security restricted` | NFR-21 | Namespace에 `pod-security.kubernetes.io/enforce`, `warn`, `audit` label이 모두 `restricted`다 (2026-11-30 추가) |
| `NFR-22 NFR-23 renders a default service account without a token and no role bindings` | NFR-22, NFR-23 | `default` ServiceAccount가 `automountServiceAccountToken: false`이고, 렌더링 결과에 Role, RoleBinding이 0개다 (2026-11-30 추가) |
| `NFR-26 renders no build namespace unless build.enabled is on` | NFR-26 | fixture `defaults`, `ingress`, `route`, `l7flow`의 Namespace가 각각 1개이고 `-build`로 끝나지 않는다 (2026-11-30 추가) |
| `NFR-26 labels the build namespace privileged for enforce, restricted for warn and audit, and marks it for the admission policy` | NFR-26 | fixture `build`에서 Namespace가 `<ns>`, `<ns>-build` 둘이다. 프로젝트 namespace는 셋 다 `restricted`이고 `seren-infra/build` label이 없다. 빌드 namespace는 enforce `privileged`, warn·audit `restricted`, `seren-infra/build: "true"` (2026-11-30 추가) |
| `NFR-26 FR-9 FR-10 the build namespace starts from deny-all with kube-dns and its own egress, and takes no ingress` | NFR-26, FR-9, FR-10 | 빌드 namespace의 NetworkPolicy가 기본 차단과 kube-dns 허용 둘이고, CiliumNetworkPolicy는 `build.egressTo`의 FQDN 정책 하나에 ingress 규칙이 없다. 프로젝트 namespace의 FQDN 정책에는 빌드 대상이 없다 (2026-11-30 추가) |
| `NFR-26 NFR-22 NFR-23 the build namespace has its own quota, limit range and a default service account without a token` | NFR-26, NFR-22, NFR-23 | 빌드 namespace의 ResourceQuota가 하나이고 `build.quota`와 같다. LimitRange 1개, `default` ServiceAccount `automountServiceAccountToken: false`, Role·RoleBinding 0개 (2026-11-30 추가) |
| `NFR-26 FR-8 projects/kibotos-blog renders its project namespace and its build namespace` | NFR-26, FR-8 | 레포의 `projects/kibotos-blog/values.yaml`로 렌더링한 Namespace가 `kibotos-blog`, `kibotos-blog-build`이고 뒤의 것에 `seren-infra/build` label이 있다 (2026-11-30 추가) |
| `NFR-26 rejects build values outside the schema` | NFR-26 | fixture `build-broken`(`build.podSecurity`)에서 `helm template`이 schema 오류로 끝난다 (2026-11-30 추가) |
| `FR-17 rejects route.accessLog true because Envoy access log is off cluster-wide` | FR-17 | `route.accessLog=true`를 넘기면 `values.schema.json`이 거절해 `helm template`이 0이 아닌 코드로 끝난다 (2026-11-30 변경. 이전에는 `FR-17 renders no access log setting unless accessLog is on` `it.todo`였다, SDD 3.3·12.1) |

### 2.4 레포 검사 (`tools/`)

검사 함수는 fixture 문자열로 시험하고, 같은 명령을 CI가 레포 전체에 돌린다 (7절).

| 테스트 | SRS | 기대 |
| --- | --- | --- |
| `NFR-13 cidrOverlap finds overlaps with the reserved ranges` | NFR-13 | Pod·Service CIDR 안 두 값은 겹침 없음. 세 예약 대역 안에 하나씩 둔 값은 각각 겹침. 세 대역의 경계 바로 밖과 안의 값이 맞게 갈린다. 시험 값은 테스트 코드 안에서 octet 숫자로 만들어 레포에 주소 문자열을 남기지 않는다 (`check:addresses`에 걸리지 않게) |
| `NFR-13 the kubeadm config CIDRs overlap no reserved range` | NFR-13 | `bootstrap/kubeadm/init.yaml`의 `podSubnet`, `serviceSubnet`이 세 대역과 겹침 0건 |
| `NFR-3, DR-2 findAddresses reports tailnet addresses, tunnel IDs and IPv4 literals` | NFR-3, DR-2 | 테스트 코드가 octet 숫자로 만든 100.64.0.0/10 안 개별 주소, 사설·공인 IPv4 주소, 무작위로 만든 UUID 모양 문자열이 보고된다. 대역 표기 `100.64.0.0/10`, NFR-13의 세 대역 표기, kubeadm `networking`의 CIDR 선언, 문서 예시 대역(`192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24`)은 보고되지 않는다 (2026-11-30 변경. 이전에는 NFR-13의 세 대역 표기를 빼지 않아 SRS 본문이 걸렸다) |
| `NFR-3, DR-2 findAddresses reports hostnames from the deny list` | NFR-3, DR-2 | 시험 deny list(`example.test` 같은 예약 도메인)를 환경 변수 `HOSTNAME_DENYLIST`로 넣으면 그 도메인과 하위 이름이 보고되고, 비슷하지만 다른 이름(`notexample.test`)은 보고되지 않는다. 환경 변수가 없으면 hostname 검사를 건너뛰었다고 출력한다 (2026-11-30 추가, SRS NFR-3 측정) |
| `NFR-14 the cilium values set an mtu at or below 1230` | NFR-14 | `bootstrap/cilium/values.yaml`의 `MTU`가 있고 1230 이하다 (2026-11-30 추가. 사이트가 다른 노드 사이의 전송은 8절 순서 12) (2026-11-30 변경. 이전에는 키를 `mtu`로 적었다. chart의 키는 `MTU`다) |
| `NFR-13 the cilium values take pod CIDRs from the kubeadm config` | NFR-13 | `bootstrap/cilium/values.yaml`의 `ipam.mode`가 `kubernetes`다. 다른 모드면 Cilium이 kubeadm `podSubnet` 밖의 대역을 쓸 수 있다 (2026-11-30 추가, SDD 12.1) |
| `NFR-19 the cilium values use ads so Envoy drops endpoints that are gone` | NFR-19 | `bootstrap/cilium/values.yaml`의 `envoy.xdsMode`가 `ads`다 (2026-11-30 추가, PR #78) |
| `FR-17 the cilium values turn off Gateway Envoy access log forwarding cluster-wide` | FR-17 | `bootstrap/cilium/values.yaml`의 `envoy.log.accessLogEnabled`가 `false`다 (2026-11-30 추가, SDD 3.3·12.1) |
| `FR-27 the projects ApplicationSet makes one isolated Application per projects folder` | FR-27 | `platform/argocd/applicationsets.yaml`의 `project-appprojects`가 `projects/*`마다 `charts/appproject`로 전용 AppProject를 만들고 `preserveResourcesOnDeletion: true`이며, `projects`는 그 필드가 없고 각 폴더마다 `project-<project>` AppProject와 이름·namespace가 폴더 이름인 Application을 만든다(source는 `charts/project`와 `projects/<project>/manifests` 둘) (2026-11-30 추가, 같은 날 갱신: 전용 AppProject. 같은 날 변경: `preserveResourcesOnDeletion`. 이전에는 template에서 finalizer만 뺐다) |
| `FR-28, FR-29 project and platform Applications sync on their own with prune and without self heal` | FR-28, FR-29 | 세 ApplicationSet(`project-appprojects`, `projects`, `platform`)의 `automated`가 `prune: true`, `selfHeal: false`이고 `projects`는 `CreateNamespace=false`다 (2026-11-30 추가, 같은 날 갱신) |
| `DR-1 the platform ApplicationSet covers every platform folder but Argo CD itself` | DR-1 | `platform`이 `platform/*`에서 `platform/argocd`만 빼고, Application `argocd`가 `bootstrap/argocd/values.yaml`로 Argo CD chart를 관리하며, root Application이 `platform/argocd`를 본다 (2026-11-30 추가) |
| `FR-30 the repo server runs KSOPS with the age key from sops-age` | FR-30 | `bootstrap/argocd/values.yaml`에 kustomize `--enable-alpha-plugins --enable-exec`, 버전 고정 KSOPS init container, Secret `sops-age` volume, 그 mount 안 `keys.txt`를 가리키는 `SOPS_AGE_KEY_FILE`이 있다 (2026-11-30 추가) |
| `FR-33 the Argo CD server is not exposed outside the cluster` | FR-33 | `argocd-server` Service가 `ClusterIP`이고 ingress가 꺼져 있다 (2026-11-30 추가) |
| `DR-6, NFR-23, NFR-26 removes the wildcard projects AppProject and restricts appprojects to AppProject in argocd` | DR-6, NFR-23, NFR-26 | 공용 `AppProject/projects`가 없고 `AppProject/appprojects`가 `argocd` namespace의 `argoproj.io/AppProject`만 허용하며 cluster resource 허용이 비어 있다 (2026-11-30 변경. 이전에는 공용 `AppProject/projects` denylist 검증이었다) |
| `DR-6, NFR-23, NFR-26 charts/appproject scopes each project to its own namespace and -build namespace` | DR-6, NFR-23, NFR-26 | `charts/appproject`가 `project-<name>`의 destination을 `<name>`과 `<name>-build` 둘로 묶고 `Namespace` cluster resource 허용과 `Role`·`RoleBinding` 금지를 렌더링하며 `projects/*` 전부가 통과한다 (2026-11-30 추가) |
| `DR-6, NFR-26 charts/appproject rejects platform namespaces, -build names and invalid names` | DR-6, NFR-26 | `charts/appproject/values.schema.json`이 모든 platform namespace와 `-build` 접미어·대문자·길이 초과 이름을 거절한다 (2026-11-30 추가) |
| `NFR-21, NFR-26 namespace-pod-security policy runs at wave -1 and covers every platform namespace` | NFR-21, NFR-26 | `platform/argocd/namespace-pod-security.yaml`의 policy·binding이 sync-wave `-1`, `failurePolicy: Fail`, `CREATE`·`UPDATE` on `namespaces`, `Deny`이며 `platform/*` 폴더와 시스템 platform namespace 전부가 `isPlatform` 목록에 있다 (2026-11-30 추가) |
| `FR-31 Image Updater runs next to Argo CD from a pinned chart` | FR-31 | Application `argocd-image-updater`가 project `platform`, namespace `argocd`, 버전 고정 chart, `platform/argocd/image-updater/values.yaml`이고 `SkipDryRunOnMissingResource=true`다 (2026-11-30 추가) |
| `FR-31 Image Updater reads tags from GHCR every two minutes and commits as itself` | FR-31 | values에 `ghcr.io` registry, `--interval=2m`, commit 사용자 `argocd-image-updater`와 noreply 주소가 있다 (2026-11-30 추가) |
| `FR-50 checkMaintenanceHtml reports external resources` | FR-50 | 외부 `<script src>`, 외부 글꼴을 부르는 `@font-face url()`, `<link rel=stylesheet href>`, 상대 경로 `<img src>`, CSS `@import`가 든 fixture가 각각 보고되고, `data:` 주소, `#` 조각, 빈 주소(`href=""`)만 쓴 fixture는 통과한다 (2026-11-30 추가. 같은 날 변경: 빈 주소를 더했다, SRS FR-50) |
| `FR-50 the deployed maintenance pages load nothing external` | FR-50 | `workers/maintenance/pages/`의 HTML 전부에서 보고 0건 (2026-11-30 추가. 같은 날 변경. 이전에는 대상이 `workers/maintenance/projects/*/`였다) |
| `NFR-4, DR-3 findUnencryptedSecrets reports a Secret without sops metadata` | NFR-4, DR-3 | `kind: Secret`인데 `sops` 블록이 없는 파일과 `*.sops.yaml`인데 `ENC[` 값이 없는 파일이 보고된다 |
| `FR-30 the repository holds no age secret key` | FR-30 | 레포 전체에서 age 비밀 키 모양(`AGE-SECRET-KEY-1` 뒤 bech32 58자) 0건. 테스트가 실행 중에 만든 키 모양 문자열은 보고되고, 문서의 접두사 `AGE-SECRET-KEY-`만으로는 보고되지 않는다 (2026-11-30 변경. 이전에는 접두사 0건이었다. STP와 SDD 본문이 접두사를 적어 그것만으로 걸렸다) |
| `NFR-4, DR-3 the repository Secrets are all encrypted` | NFR-4, DR-3 | 레포의 추적 파일 전체에 `findUnencryptedSecrets` 보고 0건 (2026-11-30 추가) |
| `DR-3 the sops rules encrypt only *.sops.yaml files and the listed fields` | DR-3 | `.sops.yaml`의 규칙이 하나이고 `path_regex`가 `*.sops.yaml`, `encrypted_regex`가 `data`, `stringData`, `hostnames`에 맞고 `metadata`, `kind` 같은 칸에 안 맞으며, `age`가 공개 키 모양이다 (2026-11-30 추가) |
| `NFR-5 no workflow runs on a self-hosted runner` | NFR-5 | `.github/workflows/*.yml`의 `runs-on`에 `self-hosted`가 0건. fixture의 `self-hosted`는 보고된다 |
| `FR-1, FR-2 the kubeadm init config uses a DNS name and keeps the control plane taint` | FR-1, FR-2 | `init.yaml`을 시험 이름으로 `envsubst`한 결과의 `controlPlaneEndpoint` 호스트 부분이 IP 형식이 아니고, `nodeRegistration.taints`에 `node-role.kubernetes.io/control-plane:NoSchedule`이 있다 |
| `FR-1 the kubeadm init config has no placeholder other than the endpoint and node address` | FR-1 | `init.yaml`의 `${...}` 자리가 `CONTROL_PLANE_ENDPOINT`, `NODE_IP` 둘뿐이다. SIP 3.4의 2가 그 둘만 `envsubst`로 채운다 (2026-11-30 추가) |
| `FR-3 the kubeadm init config puts the control plane on its Tailscale address` | FR-3 | 시험 주소로 채운 `init.yaml`의 `localAPIEndpoint.advertiseAddress`와 `kubeletExtraArgs`의 `node-ip`가 그 주소다 (2026-11-30 추가, SDD 12.1) |
| `FR-3, FR-4 the join config sets the node ip and both labels` | FR-3, FR-4 | `join.yaml`의 `kubeletExtraArgs`에 `node-ip`와 `node-labels`(`provider=`, `storage=`)가 있다 |
| `FR-1 the join config reaches the API server by the DNS name` | FR-1 | 시험 값으로 채운 `join.yaml`의 `apiServerEndpoint` 호스트 부분이 IP 형식이 아니고 포트가 6443, `caCertHashes`가 채운 hash 하나, `unsafeSkipCAVerification`이 켜져 있지 않다 (2026-11-30 추가) |
| `FR-1 the join config has only the listed placeholders` | FR-1 | `join.yaml`의 `${...}` 자리가 `CONTROL_PLANE_ENDPOINT`, `NODE_IP`, `JOIN_TOKEN`, `CA_CERT_HASH`, `PROVIDER`, `STORAGE` 여섯뿐이다. SIP 3.5의 3이 그 여섯만 `envsubst`로 채운다 (2026-11-30 추가) |
| `FR-14 the node setup script installs no cloudflared` | FR-14 | `bootstrap/node/setup.sh`의 주석 아닌 줄에 `cloudflared`가 0건 |
| `FR-16 the node setup script keeps src_valid_mark off so the Gateway gets Pod replies` | FR-16 | `configure_src_valid_mark`가 `net.ipv4.conf.all.src_valid_mark`를 5초마다 0으로 되돌리는 systemd service를 쓰고 켜며, `main`이 그 함수를 부른다 (SDD 12.1) (2026-11-30 추가) |
| `FR-13 the node setup script routes VXLAN over the tailnet whatever mark the packet carries` | FR-13 | `configure_vxlan_route`가 UDP 8472를 mark와 상관없이 table 52로 보내는 `ip rule`(priority 5190)을 지키는 systemd service를 쓰고 켜며, `main`이 그 함수를 부른다 (SDD 12.1) (2026-11-30 추가) |
| `FR-14 runs two connectors that roll without a gap` | FR-14 | `tests/unit/platform/cloudflared.test.ts`. replica 2, `maxUnavailable: 0`·`maxSurge: 1`, 종료 유예 60초, hostname topology spread, image 버전 tag, `--no-autoupdate`, `--protocol http2` (2026-11-30 추가, SDD 12.1), readiness `/ready`, token 자동 mount 끔, PDB `minAvailable: 1` (2026-11-30 추가) |
| `FR-15 the connector reads its ingress rules from the Secret that KSOPS builds` | FR-15 | Deployment가 Secret `cloudflared-tunnel`을 `/etc/cloudflared`에 읽기 전용으로 mount하고 그 `config.yaml`로 뜬다. kustomization의 KSOPS generator가 `tunnel.sops.yaml`을 가리킨다 (2026-11-30 추가) |
| `FR-15 FR-20 the tunnel file is a SOPS Secret that rolls the Pods when it changes` | FR-15, FR-20 | `tunnel.sops.yaml`에 `sops` metadata가 있고 `credentials.json`, `config.yaml` 값이 `ENC[`로 시작하며 `needs-hash` annotation이 있다 (2026-11-30 추가) |

`setup.sh`의 함수는 Vitest가 `SETUP_SH_LIB=1`로 스크립트를 source해 하나씩 부른다. `tailscale`, `ufw`, `containerd`, `swapoff`는 받은 인자를 기록하는 가짜 명령이고, 파일은 `SETUP_ROOT` 아래 임시 폴더에 쓴다 (2026-11-30 추가).

| 테스트 | SRS | 기대 |
| --- | --- | --- |
| `FR-3 the node setup script skips tailscale up on a node already tagged in the tailnet` | FR-3 | `tailscale status --json`이 `Running`이고 `Tags`에 `tag:k8s-node`가 있으면 상태가 `tagged`다 (SIP 3.4의 1) |
| `FR-3 the node setup script stops on a node in the tailnet under another tag` | FR-3 | `Running`인데 tag가 다르거나 없으면 `other`이고, 그때 `main`은 아무것도 바꾸기 전에 멈춘다 (SIP 3.5의 2 재태그) |
| `FR-3 the node setup script joins a node that is not in the tailnet yet` | FR-3 | `NeedsLogin`이면 `none`이다 |
| `FR-3 the node setup script comments out swap entries and leaves the rest of fstab` | FR-3 | swap 줄만 `#`로 막히고 나머지 줄과 이미 주석인 줄은 그대로다 |
| `FR-3 the node setup script sets the systemd cgroup driver in containerd` | FR-3 | `containerd config default` 출력의 `SystemdCgroup = false` 한 줄이 `true`가 된다 |
| `FR-3 the node setup script fails when containerd has no cgroup setting to change` | FR-3 | 그 줄이 없으면 0이 아닌 코드로 끝난다 |
| `NFR-2 the node setup script makes sshd listen on the Tailscale address only` | NFR-2 | `ListenAddress`가 시험 Tailscale 주소 하나이고, `ssh.socket`의 `FreeBind=yes`와 `ssh.service`의 tailscaled 뒤 시작 drop-in이 있다 (SDD 12.1) |
| `NFR-2 the node setup script lets in only tailscale0 and the pod network` | NFR-2 | `ufw` 호출에 incoming·routed `deny`가 있고, 허용 규칙이 `tailscale0`과 Pod CIDR(들어옴, forward 양방향)뿐이며, 마지막 호출이 `--force enable`이다 |
| `NFR-13 the node setup script uses the pod CIDR of the kubeadm config` | NFR-13 | `setup.sh`의 `POD_CIDR` 기본값이 `init.yaml`의 `podSubnet`과 같다 |

### 2.5 zone 검사 (`tools/zone-check`)

Cloudflare API 응답은 `tests/fixtures/cloudflare/`의 JSON이다. zone ID와 계정 ID 자리에는 가짜 값을 둔다.

| 테스트 | SRS | 기대 |
| --- | --- | --- |
| `FR-19 zoneDiff reports a setting that differs from zone.yaml` | FR-19 | Rocket Loader가 켜진 응답에서 차이 1건(항목 이름, 원하는 값, 실제 값)이 나온다 |
| `FR-19 zoneDiff reports nothing when the zone matches` | FR-19 | SDD 4.3.6 표와 같은 응답에서 차이 0건 |
| `FR-19 zone-check exits non-zero and lists every difference` | FR-19 | 차이 2건인 응답에서 명령이 0이 아닌 코드로 끝나고 두 항목을 모두 출력한다 |
| `FR-19 zone-check checks every zone in CLOUDFLARE_ZONE_ID` | FR-19 | `CLOUDFLARE_ZONE_ID`에 zone 둘을 쉼표로 넣고 둘째 zone만 Rocket Loader가 켜져 있으면, 명령이 1로 끝나고 차이가 `zone 2`로 표시되며 출력에 zone ID가 없다 (2026-11-30 추가, SDD 4.3.6)

### 2.6 alert rule (`platform/monitoring/rules/`)

`tests/rules/*.test.yaml`이 가짜 시계열과 평가 시각, 기대 alert를 적는다. 기준 시간 직전에는 firing이 없고 직후에는 있는지를 함께 본다.

| 테스트 | SRS | 기대 |
| --- | --- | --- |
| `FR-39 NodeNotReady fires after five minutes not ready` | FR-39 | Ready 조건이 0이 된 지 4분 59초에는 없고 5분에 `NodeNotReady`가 그 노드 label로 firing |
| `FR-40 NodeDiskHigh fires above 85 percent for ten minutes` | FR-40 | 86%가 10분 이어지면 firing, 84%면 없음 |
| `FR-40 NodeMemoryHigh fires above 90 percent for ten minutes` | FR-40 | `MemAvailable` 기준 91%가 10분 이어지면 firing, 89%면 없음 |
| `FR-41, FR-47 LastSuccessTooOld fires when the content backup is older than 26 hours` | FR-41, FR-47 | `content_backup_last_success_timestamp_seconds`가 26시간 1분 전 값이면 firing, 25시간 59분 전이면 없음. metric 이름과 기준은 contract 값을 읽는다 |
| `NFR-12 ControlPlaneMemoryHigh fires above 80 percent for 30 minutes` | NFR-12 | control plane 노드 81%가 30분 이어지면 firing, worker 노드 81%면 없음. NFR-12의 측정(7일 최댓값)은 8절 순서 16이 본다 |
| `FR-28 ArgoAppUnhealthy fires after 15 minutes degraded or failing to sync` | FR-28 | `argocd_app_info`의 health가 `Degraded`이거나 sync 상태가 실패로 15분이면 firing, 14분이면 없음. SDD 4.6.3이 이 alert를 FR-28에 붙였다 |
| `FR-43 the Velero backup alert fires 26 hours after the last success` | FR-43 | `velero_backup_last_successful_timestamp`가 26시간 넘게 그대로면 firing. FR-43의 검증(마지막 `Completed`가 24시간 안)은 8절 순서 8이 본다 |
| `FR-37 PodUnschedulable fires after a pod is unschedulable for 15 minutes` (2026-11-30 추가) | FR-37 | `kube_pod_status_unschedulable`이 1인 지 14분에는 firing이 없고 16분에는 있다. 10분 뒤 0이 되면 firing이 없다 |

### 2.7 콘텐츠 백업 Job (`platform/backup-content/`)

Vitest가 Job의 스크립트를 임시 폴더에서 `sh`로 돌린다. 콘텐츠 폴더는 `tests/fixtures/content/`를 복사한 것, remote는 rclone local backend의 임시 폴더, Pushgateway는 테스트 안 HTTP 서버다. `BACKUP_NOW`를 고정한다.

| 테스트 | SRS | 기대 |
| --- | --- | --- |
| `FR-46 the check fails when the folder or category-tree.json is missing` | FR-46 | 폴더가 없거나 `category-tree.json`이 없으면 0이 아닌 코드로 끝난다 |
| `FR-46 the check fails when the post count drops below half of the last success` | FR-46 | remote의 `last-count`가 10이고 `.mdx`가 4개면 실패, 5개면 통과 |
| `FR-46 a failed check sends nothing to the remote` | FR-46 | 검사가 실패한 실행 뒤 remote의 파일 목록과 내용이 실행 전과 같고 Pushgateway가 받은 요청이 0건 |
| `FR-45 a run mirrors the folder to current and keeps changed files under changed/<date>` | FR-45 | 실행 뒤 `current/`의 파일 목록이 콘텐츠 폴더와 같고, 바뀌거나 지운 파일의 이전 판이 `changed/<BACKUP_NOW 날짜>/`에 있다 |
| `FR-45 a run deletes nothing when more than 50 files would go` | FR-45 | 콘텐츠 폴더에서 51개를 지우고 돌리면 0이 아닌 코드로 끝나고 remote에서 지워진 파일이 0개다 |
| `FR-47 a successful run pushes the last success time and the post count` | FR-47 | Pushgateway가 받은 `content_backup_last_success_timestamp_seconds` 값이 `BACKUP_NOW`이고 remote `last-count`가 `.mdx` 수다 |
| `FR-45 stays suspended until the content folder is on the node` (2026-11-30 추가) | FR-45 | CronJob이 `suspend: true`다. SPMP 3 순서 5에서 콘텐츠 폴더를 옮길 때 이 테스트와 함께 바꾼다 |
| `FR-45 DR-3 ships the scripts as a ConfigMap and the rclone config as a SOPS Secret` (2026-11-30 추가) | FR-45 | 두 스크립트가 ConfigMap이 되고 Secret `rclone-drive`의 값이 암호화돼 있다 |

### 2.8 리허설 도구 (`tools/rehearsal/`) (2026-11-30 추가)

8절 순서 12와 18의 판정 규칙을 가짜 `kubectl`, 가짜 요청과 시계로 본다. cluster에 대고 돌리는 것은 8절이다.

| 테스트 | SRS | 기대 |
| --- | --- | --- |
| `FR-13 only ready nodes without the control-plane role count as workers` | FR-13 | control plane과 `Ready`가 아닌 노드는 worker가 아니다 |
| `FR-13 the cross-site check picks a homelab worker and a cloud worker` | FR-13 | `homelab` 하나와 `gcp`나 `aws` 하나를 고른다 |
| `FR-13 the cross-site check fails without a cloud worker, and the control plane does not count` | FR-13 | `provider=gcp`인 control plane만 있으면 실패 |
| `NFR-14 passes when 10 downloads of 10 MB finish in each direction` | NFR-14 | 실패 0건, 받기 20번, 마지막 호출이 namespace 삭제 |
| `NFR-14 fails on a download cut short and on a status other than 200` | NFR-14 | 1 byte 모자란 응답과 503이 각각 실패 1건 |
| `NFR-14 fails when the Cilium MTU is above 1230` | NFR-14 | MTU 1280이 실패 |
| `FR-13 creates nothing in the cluster when there is no cloud worker` | FR-13 | `kubectl` 호출이 노드 조회 하나다 |
| `FR-13 removes the test namespace when a pod never gets ready` | FR-13 | 실패해도 namespace를 지운다 |
| `FR-13 pins one test pod to each node` | FR-13 | Pod 둘의 `nodeName`이 고른 두 노드이고 service account token을 mount하지 않는다 |
| `NFR-7 refuses to run with one worker` | NFR-7 | worker 1대면 실패 사유가 난다 |
| `NFR-7 refuses to run unless both named nodes hold a ready test replica` | NFR-7 | 두 노드에 `Ready` replica가 하나씩 없거나 같은 노드를 두 번 주면 실패 |
| `NFR-7 the drain passes only with no 5xx and no unanswered request` | NFR-7 | 5xx, 응답 없음, 요청 0건이 각각 실패 |
| `NFR-8 errors are allowed only in the first 60 seconds after the network cut` | NFR-8 | 59초의 5xx는 통과, 60초부터는 실패 |
| `NFR-8 a run that stops within 60 seconds of the cut proves nothing` | NFR-8 | 60초 뒤 요청이 없으면 실패 |
| `NFR-8 the probe sends one request each second to a new address and records no response as null` | NFR-8 | 1초 간격, 주소가 매번 다르고 실패한 요청은 상태가 `null` |
