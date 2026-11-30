### 4.9 workload contract (SRS 6.4)

프로젝트가 이 cluster에 올라오며 주는 값과 cluster가 주는 값이다. 항목은 SRS 6.4가 원본이고 여기서는 자리와 형식, cluster 쪽 값을 정한다. 프로젝트 쪽 값은 그 프로젝트 문서가 정하고 `projects/<project>/values.yaml`에 적는다.

| 항목 | 내용 |
| --- | --- |
| 책임 | 프로젝트와 cluster 사이에 오가는 값을 한 곳(`values.yaml`)에 모으고 형식을 schema로 검사한다 |
| 제공 인터페이스 | `charts/project/values.schema.json`, 아래 두 표. FR-8, FR-16 ~ FR-18, FR-21, FR-31, FR-41, FR-45, FR-46 |
| 의존 | 프로젝트 격리, 방문자 경로, 점검 Worker, GitOps, monitoring, 백업 |
| 구현 모듈 | `charts/project/values.schema.json`, `projects/<project>/values.yaml`, `workers/maintenance/projects/<project>/` |

#### 4.9.1 프로젝트 → cluster

| 값 | `values.yaml` 자리 | 형식 | 블로그(kibotos-blog) |
| --- | --- | --- | --- |
| container port | `route.port` | 숫자 | 블로그 SDD가 정함 |
| readiness·liveness 경로 | manifest의 probe | HTTP 경로 | 블로그 SDD가 정함 |
| cluster 밖 확인 경로 | `uptimeCheck.path` | 공개 hostname에서 200을 주고 `Cache-Control: no-store`인 경로 하나 (2026-11-30 추가) | 블로그 SDD가 정함 |
| requests | manifest | CPU, memory (DR-10) | 블로그 SDD가 정함 |
| 환경 변수와 Secret 이름 | `projects/<project>/manifests/*.sops.yaml` | Secret 이름과 key 이름은 평문(DR-3) | 블로그 SDD가 정함 |
| image 이름과 tag 규칙 | `image.name`, `image.tagPattern` | GHCR 경로, 정규식 | `<코드 sha7>-<콘텐츠 hash7>` (12.1) |
| hostname | `route.hostnamesFile` | SOPS 파일 | 레포 밖 |
| 화면이 아닌 경로 규칙 | Worker 설정 `nonPagePrefixes`, `nonPageHeaders` | 경로 prefix 목록, 헤더 이름 | `/_next/`, `/data/`, `/og/`, `/static/`, 헤더 `RSC` (kibotos-blog FR-286) |
| locale prefix 목록과 기본 언어 | Worker 설정 `localePrefixes`, `defaultLocale` | `/<언어>/` 목록, 언어 이름. 언어마다 `workers/maintenance/pages/`에 점검 화면이 있어야 한다 (FR-53) | `/kr/`, `/en/`, 기본 `kr` (kibotos-blog FR-285) |
| 백업 대상 폴더, 검사 규칙, 주기 | `backup.path`, `backup.check`, `backup.schedule` | 노드 경로, 스크립트 이름, cron | 콘텐츠 폴더, 백업 부품의 검사 규칙, 하루 한 번 |
| 마지막 성공 시각 metric과 기준 | `alerts.lastSuccess[]` | metric 이름, 기준 시간 | `content_backup_last_success_timestamp_seconds`, 26시간 |
| access log·L7 flow | `route.accessLog`, `route.l7Flow` | `accessLog`는 `false` 고정(cluster 전체 끔, 12.1), `l7Flow`는 true/false 기본 false | false (블로그 DR-12) |
| Cache Rule·Redirect | 이 레포에 없음 | 프로젝트가 Cloudflare에 직접 둔다 | 블로그 SDD가 정함 |

(2026-11-30 변경. "점검 HTML (언어별)" 행(Worker 설정 `locales`, 한·영 두 벌)과 "주소 → 언어 규칙" 행(`pickLocale`, `/en` → `en`)을 "locale prefix 목록과 기본 언어" 행 하나로 바꿨다. 점검 화면은 이 레포가 갖고 모든 프로젝트가 같이 쓴다(SRS 7.1). 블로그는 이 두 Worker 설정 행을 `dist/maintenance/config.json` 하나로 내고, 운영자가 이 레포에 PR로 넣는다(kibotos-blog SDD 12.1))

점검 Worker 설정 키 넷(`localePrefixes`, `defaultLocale`, `nonPagePrefixes`, `nonPageHeaders`)은 모든 프로젝트가 같은 이름으로 낸다. 파일은 `workers/maintenance/projects/<project>/config.json` 하나이고, 이 네 키 말고 다른 키가 있으면 Worker 빌드가 실패한다 (FR-21, 12.1). (2026-11-30 추가)

#### 4.9.2 cluster → 프로젝트

| 값 | 내용 |
| --- | --- |
| namespace | 폴더 이름과 같다 |
| Gateway와 route 형식 | Gateway `edge`(ns `gateway`), HTTP listener 80. 프로젝트는 `route` 값만 적고 HTTPRoute는 chart가 만든다 |
| SOPS 공개 키 | `.sops.yaml`의 age 공개 키 |
| StorageClass 이름 | `local-path` |
| 콘텐츠 폴더 (블로그) | platform이 만드는 `local` PersistentVolume `kibotos-blog-content`(노드 경로, `content=kibotos-blog` node affinity, `ReadOnlyMany`). 블로그 빌드 Job은 빌드 namespace `kibotos-blog-build`의 PVC로 읽는다(PV는 PVC 하나에만 묶인다). hostPath를 쓰지 않는다(DR-8) (2026-11-30 변경. 이전에는 "블로그는 자기 ns의 PVC로 읽는다") |
| 빌드 namespace (2026-11-30 추가) | `build.enabled: true`면 `<project>-build`. Pod Security `privileged` enforce 위에 ValidatingAdmissionPolicy가 NFR-20을 다시 걸고, container `image`의 seccomp `Unconfined`·`allowPrivilegeEscalation`·`SETUID`/`SETGID` 세 칸과 AppArmor `Localhost` `rootlesskit`만 예외이고, 그 container는 Secret을 받지 않는다(push는 다른 container가 한다). 빌드 Pod는 `nodeSelector: content=<project>`가 있어야 한다 (NFR-26, 4.2.6). 빌드 manifest는 `manifests/build/` |
| GHCR push 권한 (2026-11-30 추가) | 빌드 namespace의 `ghcr-push` Secret(SOPS, dockerconfigjson, `write:packages`만). BuildKit이 도는 `image` container가 아니라 push만 하는 container에 mount한다 (kibotos-blog NFR-42. 2026-11-30 같은 날 변경. 이전에는 "`image` container에만") |
| node label 이름 | `provider`, `storage`, `content` (cluster와 노드) |
| GHCR pull 권한 | public image는 없음. private image는 프로젝트 ns의 `ghcr-pull` Secret(SOPS, dockerconfigjson) |
| zone 기본값 목록 | 방문자 경로의 zone 기본값 표 |
| PodDisruptionBudget | replica 2 이상인 workload는 PDB `maxUnavailable: 1`을 manifest에 둔다(NFR-7) |
| egress 허용 | 기본은 kube-dns뿐. 밖으로 나가야 하면 `egressTo`에 대상을 적는다 |

- 블로그의 빌드 Job(콘텐츠 폴더를 읽어 image를 만드는 것)은 빌드 namespace `kibotos-blog-build`에서 돌고 위 PVC를 mount한다. PV의 node affinity 때문에 Job은 콘텐츠 노드에 놓인다. 빌드 방식은 블로그 SDD가 정했다(BuildKit rootless, kibotos-blog SDD 12.1). (2026-11-30 변경. 이전에는 "블로그 namespace에서 돌고", "빌드 방식(BuildKit, Kaniko)과 GHCR push token은 블로그 SDD가 정한다"였다) 공유 카드 cache 폴더처럼 Job 사이에 남아야 하는 것은 PVC(`local-path`)로 요청한다(블로그 NFR-35).
- 블로그 Node.js 버전은 블로그 Dockerfile의 base image가 정한다. cluster는 버전을 묻지 않는다.
