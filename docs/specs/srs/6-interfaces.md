## 6. 외부 인터페이스

### 6.1 사이트맵

이 프로젝트가 방문자에게 보이는 화면은 점검 화면 하나다. 주소가 따로 없고, origin이 응답하지 못한 프로젝트 주소에서 그 주소 그대로 나온다 (FR-22, FR-52). (2026-11-30 변경. 이전에는 "해당 없음. 이 프로젝트는 방문자에게 보이는 화면을 갖지 않는다. 점검 화면의 HTML은 각 프로젝트가 준다 (3.4)"였다)

### 6.2 API

해당 없음. 이 프로젝트가 내는 HTTP API는 없다. 운영자는 kube-apiserver와 Argo CD를 Tailscale로만 쓴다 (FR-48).

### 6.3 외부 서비스

| 서비스 | 방향 | 용도 |
| --- | --- | --- |
| Cloudflare edge, Tunnel | 방문자 → Cloudflare → cluster 안 `cloudflared` (연결은 `cloudflared`가 먼저 연다) | 방문자 요청을 받아 cluster로 보낸다 (FR-14) |
| Cloudflare Workers | 방문자 → Worker → origin | 점검 Worker (3.4) |
| Cloudflare API | CI·운영자 → Cloudflare | Worker 배포, zone 설정 검사 (FR-19) |
| Google Cloud Compute Engine | 운영자 → Google Cloud | control plane VM, worker VM 후보 |
| Google Cloud Storage | Velero → bucket | cluster 백업 (FR-43) |
| AWS EC2 | 운영자 → AWS | worker node 후보 |
| Tailscale | 노드 ↔ 노드, 운영자 노트북 → 노드 | node IP, 운영 접근 (FR-3, FR-48) |
| GitHub | Argo CD → 레포, Image Updater → 레포 | 원하는 상태를 읽고 image tag를 쓴다 (FR-28, FR-31) |
| GHCR | 노드 → GHCR | container image를 받는다 |
| Google Drive | 백업 CronJob → Drive | 블로그 콘텐츠 백업 (FR-45) |
| alert 수신 채널 (메일) | Alertmanager → 운영자 | alert (FR-39). 채널은 메일이다 (2026-11-30 변경. 이전에는 "SDD에서 고른다"였다, SDD 12.1) |

### 6.4 workload contract

workload 프로젝트가 이 cluster에 주는 값과 cluster가 프로젝트에 주는 값이다. 항목만 적고 값은 SDD에 적는다.

```
프로젝트 → cluster   container port, readiness와 liveness 경로, requests, 환경 변수와 Secret 이름,
                     image 이름과 tag 규칙, hostname, 화면이 아닌 경로 규칙, locale prefix 목록과 기본 언어,
                     백업 대상 폴더와 검사 규칙과 주기, 마지막 성공 시각 metric 이름과 기준,
                     cluster 밖 확인 경로(FR-51, 2026-11-30 추가),
                     access log·L7 flow를 끌지, Cache Rule·Redirect 목록(프로젝트 몫)
cluster → 프로젝트   namespace, Gateway와 route 형식, SOPS 공개 키, StorageClass 이름, node label 이름,
                     GHCR pull 권한, zone 기본값 목록
```


(2026-11-30 변경. 프로젝트 → cluster의 "화면이 아닌 경로 패턴, 점검 HTML(언어별), 주소 → 언어 규칙"을 "화면이 아닌 경로 규칙, locale prefix 목록과 기본 언어"로 바꿨다. 점검 HTML은 이 레포가 갖는다 (3.4))
