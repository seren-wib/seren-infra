### 4.5 GitOps와 배포 (FR-27 ~ FR-35, NFR-20, NFR-22 ~ NFR-25)

| 항목 | 내용 |
| --- | --- |
| 책임 | 이 레포 `main`의 상태를 cluster에 적용하고, 다르면 보여 주고, 새 image tag를 레포에 적는다. SOPS 파일을 sync 때 푼다. manifest 규칙을 CI에서 검사한다 |
| 제공 인터페이스 | `projects/<project>/` 폴더 규칙, `platform/<part>/` 폴더 규칙, Argo CD UI·CLI(Tailscale 안), Image Updater annotation. FR-27 ~ FR-35 |
| 의존 | cluster와 노드, 운영 접근(Argo CD UI는 Tailscale로만), 프로젝트 레포의 CI(image를 GHCR에 올림) |
| 구현 모듈 | `bootstrap/argocd/`, `platform/argocd/projects.yaml`, `platform/argocd/applicationsets.yaml`, `platform/argocd/namespace-pod-security.yaml`, `platform/argocd/image-updater/`, `charts/appproject/`, `.sops.yaml`, `.github/workflows/check.yml`, `tools/manifest-policy/` |

#### 4.5.1 구성

```yaml
# platform/argocd/applicationsets.yaml
kind: ApplicationSet
metadata: { name: project-appprojects }
spec:
  generators:
    - git:
        repoURL: https://github.com/seren-wib/seren-infra
        revision: main
        directories: [{ path: projects/* }]
  template:
    metadata: { name: "appproject-{{ .path.basename }}" }
    spec:
      project: appprojects
      source:
        path: charts/appproject
        helm:
          parameters:
            - { name: name, value: "{{ .path.basename }}" }
            - { name: repoURL, value: https://github.com/seren-wib/seren-infra }
      destination: { namespace: argocd }
---
kind: ApplicationSet
metadata: { name: projects }
spec:
  generators:
    - git:
        repoURL: https://github.com/seren-wib/seren-infra
        revision: main
        directories: [{ path: projects/* }]
  template:
    metadata: { name: "{{ .path.basename }}" }
    spec:
      project: "project-{{ .path.basename }}"
      sources:
        - chart: charts/project                 # namespace template (프로젝트 격리)
          valueFiles: ["../../projects/{{ .path.basename }}/values.yaml"]
        - path: "projects/{{ .path.basename }}/manifests"   # workload manifest, KSOPS
      destination: { namespace: "{{ .path.basename }}" }
      syncPolicy:
        automated: { prune: true, selfHeal: false }       # FR-28, FR-29
        syncOptions: [CreateNamespace=false]
```

- 프로젝트마다 전용 AppProject `project-<project>`를 둔다(2026-11-30 변경. 이전에는 공용 AppProject `projects` 하나였다, 12.1). `ApplicationSet` `project-appprojects`가 `AppProject` `appprojects`(`argocd` namespace의 `argoproj.io/AppProject`만 허용, cluster resource 없음) 아래에서 `charts/appproject`를 렌더링해 만든다. 각 `project-<project>`의 destination은 `<project>`와 `<project>-build` 둘뿐이고 `Role`·`RoleBinding`을 금지한다(DR-6, NFR-23, NFR-26). `charts/appproject/values.schema.json`은 platform namespace 이름과 `-build` 접미어 이름을 거절한다. `appproject-<project>` template에는 `resources-finalizer`를 두지 않고, `project-appprojects`는 `spec.syncPolicy.preserveResourcesOnDeletion: true`다(2026-11-30 변경. 이전에는 template에서 finalizer만 뺐다. Argo CD 3.6 ApplicationSet controller는 template finalizer가 없고 이 값이 false면 `resources-finalizer.argocd.argoproj.io`를 붙인다. 그 finalizer가 AppProject를 먼저 지우면 Application `<project>`의 refresh가 sync·health를 Unknown으로 두고 namespace를 prune하지 않는다). 남은 AppProject는 지워진 `<project>`와 `<project>-build`만 허용한다.
- `platform/*`도 같은 방식의 ApplicationSet `platform` 하나가 폴더마다 Application을 만든다.
- `selfHeal: false`: cluster에 직접 한 변경을 Argo CD가 바로 덮지 않고 `OutOfSync`로 남겨 운영자가 보게 한다(DR-1의 drift를 숨기지 않는다). 레포 변경은 자동으로 적용된다. (협의 결정)
- 레포는 public이라 Argo CD가 읽는 데 자격 증명이 없다. 쓰기(Image Updater write-back)만 deploy key를 쓴다.
- 레포 확인 주기는 Argo CD 기본 3분이다. NFR-10(5분)을 못 맞추면 GitHub webhook을 단다(SRS 7.2).

#### 4.5.2 프로젝트 폴더 → Application (FR-27)

- 경로: `projects/<project>/`가 `main`에 들어온다.
- 처리: ApplicationSet git generator가 폴더를 보고 Application `<project>`를 만든다. 폴더를 지우면 Application과 그 안의 resource가 지워진다(prune). 지우는 PR은 운영자가 따로 확인한다.
- 응답: Application 목록에 `<project>`.

#### 4.5.3 적용과 drift (FR-28, FR-29)

- 처리: 자동 sync가 `main`의 변경을 적용한다. `kubectl`로 직접 고친 것은 `OutOfSync`로 보인다. 운영자는 레포에 같은 변경을 넣거나 Argo CD에서 sync해 되돌린다.
- 오류: sync가 실패하면 Application이 `Degraded`나 `SyncFailed`이고 monitoring이 alert를 낸다(Argo CD metric `argocd_app_info`의 sync·health 상태).

#### 4.5.4 SOPS 풀기 (FR-30)

- 처리: Argo CD repo-server에 KSOPS(kustomize exec plugin)와 age 비밀 키를 둔다. 비밀 키는 bootstrap 때 운영자가 Secret `sops-age`(ns `argocd`)로 손으로 넣는다. 레포에는 공개 키만 `.sops.yaml`에 있다.
- `.sops.yaml` 규칙: `*.sops.yaml` 파일만 암호화 대상이고, Secret은 `data`·`stringData`, 그 밖의 resource는 `hostnames` 같은 지정 칸만(`encrypted_regex`) 암호화한다.
- 오류: 비밀 키가 없으면 manifest 생성이 실패하고 Application이 `ComparisonError`다.

#### 4.5.5 image tag write-back (FR-31, FR-34)

- 경로: 프로젝트 CI(블로그는 빌드 namespace의 빌드 Job, 4.2.6, 2026-11-30 추가)가 GHCR에 image를 올린다 → Argo CD Image Updater가 2분마다 GHCR tag를 본다 → 새 tag가 있으면 이 레포 `main`에 커밋한다 → 자동 sync.
- 입력: `argocd` namespace의 `ImageUpdater` CR(프로젝트마다 `platform/argocd/image-updater/` 아래 하나, image 이름과 tag 규칙), tag 규칙(contract). (2026-11-30 변경. 이전에는 Application annotation `argocd-image-updater.argoproj.io/image-list`였다, 12.1) 블로그는 `<코드 sha7>-<콘텐츠 hash7>`, 그 밖은 커밋 sha 전체.
- 처리: tag가 sha라 순서가 없으므로 update strategy는 `newest-build`(image 생성 시각)다. write-back은 `git` 방식이고, `projects/<project>/manifests/kustomization.yaml`의 `images` 칸 한 곳만 바꾼다(`writeBackTarget: kustomization`). (2026-11-30 변경. 이전에는 `.argocd-source-<project>.yaml`이었다, 12.1)
- 오류: `main`의 branch protection(NFR-18)이 Image Updater의 직접 커밋을 막는다. Image Updater의 deploy key만 bypass 목록에 넣는다. 그 커밋은 tag 파일 하나만 바꾸고 CI 검사를 거치지 않는다. (협의 결정. 12.1)
- 되돌리기: 그 커밋을 revert하면 이전 tag로 sync된다. 그 뒤 Image Updater가 다시 새 tag로 올리지 않게, 되돌린 동안은 Application annotation에 `ignore-tags`를 넣는다 (SMP 절차).

#### 4.5.6 rollout (FR-32)

- Deployment는 `RollingUpdate`(`maxUnavailable: 0`, `maxSurge: 1`)이고 readiness probe가 있다(contract, CI 검사). 새 Pod가 `Ready`가 안 되면 이전 Pod가 남아 요청을 받는다. `progressDeadlineSeconds` 600초가 지나면 Argo CD health가 `Degraded`다.

#### 4.5.7 운영자 화면 (FR-33)

- Argo CD UI와 CLI는 운영자가 `kubectl port-forward`로 `argocd-server`에 붙는다(운영 접근). Service를 밖에 내지 않는다. `argocd app list`에 sync, health가 나오고 image는 `argocd app get`의 summary에 나온다.

#### 4.5.8 CI manifest 검사 (FR-35, NFR-20, NFR-22 ~ NFR-25)

- `.github/workflows/check.yml`이 PR마다 돈다. 정책 검사의 대상은 `projects/`의 프로젝트 manifest다(SRS FR-35). `platform/`의 구성 요소(콘텐츠 백업 CronJob의 hostPath 같은 것)는 정책 검사 대상이 아니고 schema 검사만 받는다: `kubeconform`(schema), 정책 검사(`tools/manifest-policy/`, readiness probe 없음·requests 없음·`latest`나 tag 없는 image·hostPath volume·다른 namespace를 쓰는 resource(DR-6. 자기 빌드 namespace `<project>-build`는 허용, 2026-11-30 추가)·`nodeName`과 `kubernetes.io/hostname` nodeSelector와 IP `hostAliases`(DR-4, DR-7). 뒤의 둘은 STP 2.2가 더했고 2026-11-30 SRS FR-35에 들어갔다. 2026-11-30 추가: container 권한 규칙 여덟 개(`privileged`, `allowPrivilegeEscalation`, `runAsNonRoot`, `capabilities.drop: [ALL]`, `seccompProfile.type: RuntimeDefault`, `hostNetwork`, `hostPID`, `hostIPC`, NFR-20. PSA `restricted`의 요구와 같게 맞췄다), Pod의 `automountServiceAccountToken: false`(NFR-22), RoleBinding·ClusterRoleBinding(NFR-23)), SOPS 검사(`kind: Secret`인데 `sops` metadata가 없음, NFR-4), secret scan(gitleaks, NFR-3), CIDR 겹침(NFR-13). 정책 검사 도구는 Kyverno CLI다 (STP 1.4). 빌드 namespace의 manifest(`manifests/build/`)에는 NFR-20 대신 NFR-26의 예외 규칙을 건다. 같은 규칙을 cluster에서는 `platform/argocd/build-namespace-pods.yaml`의 ValidatingAdmissionPolicy가 보고, 그 policy는 `tests/policy/build-namespace/`의 Kyverno CLI 시험이 본다 (2026-11-30 추가). 필수 check 목록은 STP 7.2에 있다.
- 의존성과 image 취약점 (2026-11-30 추가, NFR-24, NFR-25): `check.yml`의 `audit` 작업이 `npm audit --audit-level=high`(레포 루트 `package.json` 하나, 점검 Worker와 `tools/`가 같이 쓴다)와 Trivy image scan을 돌린다. Trivy는 `projects/`와 `platform/`을 렌더링한 manifest에서 image 목록을 뽑아 `--severity CRITICAL --ignore-unfixed --exit-code 1`로 본다. PR과 `main` push 말고 하루 한 번 schedule로도 돈다(새 취약점은 레포가 바뀌지 않아도 생긴다). 필수 check가 아니다(12.1).

#### 4.5.9 시퀀스

새 image 배포 (UC-5).

```mermaid
sequenceDiagram
  participant D as 개발자
  participant PCI as 프로젝트 CI
  participant R as GHCR
  participant IU as Image Updater
  participant G as seren-infra main
  participant A as Argo CD
  participant K as cluster
  D->>PCI: 프로젝트 레포 push
  PCI->>R: image push (tag 규칙)
  IU->>R: tag 조회 (2분마다)
  IU->>G: .argocd-source 파일 커밋 (deploy key)
  A->>G: 변경 감지 (3분마다)
  A->>K: sync (Deployment image)
  K->>R: kubelet image pull
  Note over K: 새 Pod Ready 뒤 이전 Pod 종료
```
