## 2. 디렉터리 구조

cluster 설정을 커밋하기 전의 목표 구조다. SRS와 SDD가 확정되기 전에는 `docs/`와 `.github/` 말고 아무것도 커밋하지 않는다 (SPMP 3). 폴더 이름은 Claude Opus 5.5가 정했다(개발자가 맡긴 작은 선택). `tests/`, `tools/rehearsal/`, `package.json`, `worker-deploy.yml`은 STP가 쓰는 자리다 (2026-11-30 추가).

```
seren-infra/
  bootstrap/              # Argo CD가 뜨기 전에 손으로 한 번 넣는 것 (FR-1, FR-3)
    kubeadm/              #   kubeadm init·join 설정 파일. endpoint는 DNS 이름, CIDR, etcd (FR-1, NFR-13)
    node/                 #   노드 기본 설정 스크립트: containerd, kubelet, Tailscale, open-iscsi, NFS client
    cilium/               #   Cilium Helm values (MTU, kube-proxy 대체, Hubble, Gateway API)
    argocd/               #   Argo CD 설치 values와 root Application
  platform/               # cluster 공용 구성 요소. Argo CD가 적용한다 (DR-1)
    argocd/               #   Argo CD 자기 관리, ApplicationSet, AppProject, KSOPS, Image Updater(`image-updater/`의 `kibotos-blog.yaml` CR과 `git.sops.yaml` 포함, 2026-11-30 추가), ValidatingAdmissionPolicy(build-namespace-pods, namespace-pod-security) (NFR-21, NFR-26, 2026-11-30 추가)
    cloudflared/          #   Tunnel connector Deployment, tunnel.sops.yaml(ingress 규칙과 자격 증명) (FR-14, FR-15, FR-20)
    gateway/              #   Gateway 하나와 GatewayClass (FR-16)
    monitoring/           #   kube-prometheus-stack values, alert rule (FR-36 ~ FR-42)
    velero/               #   Velero values, Schedule (FR-43)
    backup-content/       #   rclone CronJob, 검사 스크립트 ConfigMap (FR-45 ~ FR-47)
    storage/              #   local-path StorageClass, 콘텐츠 폴더 local PV(kibotos-blog-content-pv.yaml) (FR-7)
  charts/
    appproject/           # 프로젝트별 격리 AppProject Helm chart: destination `<project>`, `<project>-build` (DR-6, NFR-23, NFR-26, 2026-11-30 추가)
    project/              # namespace template Helm chart: Namespace, ResourceQuota, LimitRange, NetworkPolicy, CiliumNetworkPolicy, HTTPRoute (FR-8)
      values.schema.json  #   projects/<project>/values.yaml 검사 (6절)
  projects/
    <project>/            # 프로젝트마다 폴더 하나. 폴더를 더하면 Application이 생긴다 (FR-27)
      values.yaml         #   namespace template 값과 contract 값 (workload contract)
      route-hostnames.sops.yaml  # HTTPRoute hostname. SOPS로 암호화 (DR-2)
      manifests/          #   그 프로젝트의 Deployment, Service, PostSync cache purge Job(`blog-cache-purge.yaml`, 2026-11-30 추가) 같은 workload manifest
        build/            #   빌드 namespace `<project>-build`의 빌드 Job·CronJob·PVC·환경 설정·`ghcr-push.sops.yaml` manifest (NFR-26, 2026-11-30 추가)
  workers/
    maintenance/          # 공용 점검 Worker 코드와 프로젝트 설정 (FR-21 ~ FR-26, FR-50, FR-53)
      pages/              #   모든 프로젝트가 같이 쓰는 점검 화면 HTML, 언어마다 하나 (FR-52, 2026-11-30 추가)
  cloudflare/
    zone.yaml             # zone 기본값 선언 파일 (FR-19)
  tools/                  # 검사 스크립트: zone 차이, CIDR 겹침, manifest 정책, 주소·hostname, 점검 HTML, cluster 전체 권한 허용 목록(rbac/) (FR-19, FR-35, FR-50, NFR-3, NFR-13, NFR-23)
    rehearsal/            #   STP 8 리허설 스크립트
  tests/                  # 테스트 (STP): unit, policy(Kyverno CLI. 2026-11-30 추가: build-namespace/), rules, cluster, fixtures
  spikes/<name>/          # 스파이크 코드 (3절)
  docs/
    specs/                # 단계 문서
    images/               # 시스템 아키텍처 그림
  .sops.yaml              # SOPS 규칙: 어느 경로를 어느 age 공개 키로 암호화하는지 (DR-3)
  .github/workflows/      # check.yml(CI 검사), worker-deploy.yml(점검 Worker 배포), docs-sync
  package.json            # 단위 테스트와 Worker 빌드 도구 (STP 1)
  package-lock.json       # 의존성 고정. `npm audit`가 본다 (NFR-24, 2026-11-30 추가)
```

- `bootstrap/`은 cluster가 없을 때 쓰는 것이라 Argo CD가 관리하지 않는다. 나머지는 전부 Argo CD가 `main`에서 읽는다.
- `projects/<project>/manifests/`의 image tag는 Argo CD Image Updater가 바꾼다 (FR-31). 프로젝트 레포의 코드는 이 레포에 오지 않는다.
- 레포에는 hostname, IP 주소, tailnet 주소, tunnel ID, 계정 ID를 넣지 않는다 (DR-2). hostname이 필요한 자리(HTTPRoute, Tunnel ingress, Worker 설정)는 SOPS 파일이나 GitHub Actions secret으로 넣는다 (6절 SOPS 파일, 10절).
