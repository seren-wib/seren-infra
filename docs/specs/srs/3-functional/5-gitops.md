### 3.5 GitOps와 배포

| ID | 요구사항 | 검증 |
| --- | --- | --- |
| FR-27 | 레포에 프로젝트 폴더를 더하면 Argo CD가 그 프로젝트의 Application을 만든다. | Argo CD가 보는 branch(운영에서는 `main`)에 시험 프로젝트 폴더를 넣으면 Argo CD Application 목록에 그 이름이 생긴다. (2026-11-30 변경. 이전에는 "`main`에 넣으면"이었다. 시험마다 실제 `main`에 시험 커밋이 쌓이지 않게, 시험 레포를 보는 Argo CD에서도 같은 확인이 되게 했다) |
| FR-28 | `main`에 들어온 manifest 변경은 사람이 명령을 돌리지 않아도 cluster에 적용된다. | Argo CD가 보는 branch(운영에서는 `main`)에 시험 ConfigMap 값을 바꾼 커밋을 넣은 뒤 cluster의 그 ConfigMap 값이 바뀐다. (2026-11-30 변경. 이전에는 "`main`에 … 커밋을 넣은 뒤"였다. 이유는 FR-27과 같다) |
| FR-29 | cluster가 레포와 다르면 Argo CD가 그 Application을 `OutOfSync`로 보여준다. | `kubectl`로 시험 ConfigMap을 직접 고치면 그 Application이 `OutOfSync`가 된다. |
| FR-30 | SOPS 파일은 sync 때 복호화돼 cluster에 Secret으로 들어간다. age 비밀 키는 레포에 없다. | 시험 SOPS 파일을 sync한 뒤 cluster Secret의 값이 원래 평문과 같고, 레포 전체에서 age 비밀 키 형식(`AGE-SECRET-KEY-`)이 0건이다. |
| FR-31 | 프로젝트 CI가 GHCR에 새 image tag를 올리면 Argo CD Image Updater가 그 tag를 이 레포에 커밋하고 sync가 따른다. tag 규칙은 프로젝트 contract를 따른다. | 시험 image에 새 tag를 push하면 이 레포에 Image Updater 커밋이 생기고, 그 뒤 Deployment의 image가 새 tag다. |
| FR-32 | 새 image의 Pod가 readiness를 통과하지 못하면 이전 Pod가 계속 요청을 받는다. rollout이 끝나면 한 Deployment의 Pod는 모두 같은 image다. (2026-11-29 kibotos-blog FR-238에서 옮김. 그쪽은 모든 노드에 같은 release를 올린 뒤 전환하는 배포 명령이었다. kibotos-blog NFR-37 "모든 노드가 같은 release"도 이 FR의 둘째 문장이 받는다) | readiness가 늘 실패하는 image로 바꾸면 rollout이 끝나지 않고 이전 Pod가 `Ready`로 남아 요청이 200이다. 정상 image로 rollout이 끝나면 Pod의 image가 한 가지뿐이다. |
| FR-33 | 운영자는 Argo CD에서 Application마다 sync 상태, health 상태, 지금 나가는 image tag를 본다. (2026-11-29 kibotos-blog FR-241에서 옮김) | Argo CD CLI의 Application 목록(`argocd app list`)에 Application마다 sync와 health가 나오고, Application 상세(`argocd app get`)에 지금 나가는 image가 나온다. (2026-11-30 변경. 이전에는 "Application 목록에 sync, health, image가 나온다"였다. image는 목록에 나오지 않고 상세에만 나온다, SDD 4.5.7) |
| FR-34 | 운영자는 `main`에서 커밋을 되돌려 workload를 이전 image와 설정으로 되돌린다. | image tag 커밋을 revert하면 sync 뒤 Deployment의 image가 이전 tag다. |
| FR-35 | CI는 프로젝트 namespace의 workload manifest가 규칙을 어기면 실패한다: readiness probe 없음, requests 없음, 움직이는 image tag, hostPath volume, Kubernetes schema 위반 (DR-8, DR-9, DR-10), 자기 namespace와 그 빌드 namespace(NFR-26)가 아닌 namespace의 resource (DR-6), 노드 이름이나 IP 주소로 노드를 고르기(`nodeName`, `kubernetes.io/hostname` selector, IP 주소가 든 `hostAliases`) (DR-4, DR-7). (2026-11-30 변경. 이전에는 앞의 다섯 규칙만 있었고 DR-4, DR-6, DR-7을 확인하는 요구사항이 없었다) (2026-11-30 같은 날 변경. 이전에는 "자기 namespace가 아닌 namespace의 resource"였고 빌드 namespace가 없었다) | 규칙마다 하나씩 어긴 시험 manifest 일곱 개가 CI 검사에서 각각 실패하고, 다 지킨 manifest는 통과한다. `content` label로 노드를 고른 manifest는 통과한다. (2026-11-30 변경. 이전에는 "시험 manifest 다섯 개"였다) |
