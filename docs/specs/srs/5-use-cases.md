## 5. 사용사례

### 5.1 행위자

- 방문자: workload 주소로 요청을 보내는 사람이나 프로그램.
- 운영자: 노드를 붙이고 빼고, alert를 받아 대응하고, cluster를 다시 세우는 사람. 개발자다.
- workload 프로젝트: kibotos-blog, Stairno. 자기 레포의 CI가 image를 GHCR에 올리고, 이 레포에 namespace와 route manifest를 둔다.
- Cloudflare: edge, Tunnel, 점검 Worker.
- Argo CD: 레포를 cluster에 적용하는 cluster 안 시스템. Image Updater를 포함한다.

### UC-1 방문자 요청이 workload에 닿는다

1. 방문자가 workload hostname으로 요청을 보낸다.
2. Cloudflare edge가 cache에 없는 요청을 Tunnel로 보낸다.
3. cluster 안 `cloudflared` Pod 하나가 요청을 받아 Gateway로 넘긴다 (FR-14, FR-15).
4. Gateway가 hostname에 맞는 프로젝트 Service로 보낸다 (FR-16). 그 route의 access log가 꺼져 있으면 요청을 기록하지 않는다 (FR-17).
   - 4a. `cloudflared` Pod 하나가 내려가 있으면 다른 `cloudflared` Pod가 받는다 (NFR-6).
   - 4b. origin 전체가 응답하지 못하면 UC-7로 간다.
5. workload Pod가 응답한다. control plane이 멈춰 있어도 이미 떠 있는 Pod는 응답한다 (NFR-9).

### UC-2 worker node 붙이기

1. 운영자가 새 컴퓨터(homelab, Google Cloud VM, AWS EC2)에 노드 기본 설정을 올리고 tailnet에 붙인다.
2. 운영자가 join 절차를 돌린다 (FR-3). 노드가 provider label과 storage label을 받는다 (FR-4).
3. scheduler가 그 노드에 새 Pod를 배치하기 시작한다. manifest는 고치지 않는다 (DR-4, DR-7).
4. Prometheus가 그 노드의 metric을 모으기 시작한다 (FR-36).

### UC-3 worker node 빼기

1. 운영자가 그 노드를 drain한다. Pod가 다른 노드로 옮겨지고 요청은 실패하지 않는다 (FR-5, NFR-7).
   - 1a. worker node가 그 노드 하나뿐이면 옮길 곳이 없다. 운영자는 점검 시간을 각 프로젝트의 공지로 먼저 알리고 진행하며, 그동안 방문자는 점검 화면을 받는다 (UC-7).
2. 운영자가 노드를 cluster에서 지운다.
3. cloud 노드였다면 운영자가 VM과 disk와 외부 주소를 지운다 (NFR-16의 budget으로 남은 청구를 본다).

### UC-4 새 프로젝트 올리기

1. 운영자가 namespace template으로 프로젝트 namespace를 만든다 (FR-8). 기본 차단 정책이 같이 생긴다 (FR-9, FR-10).
2. 운영자가 레포에 프로젝트 폴더를 더한다. Argo CD가 Application을 만든다 (FR-27).
3. 프로젝트가 contract대로 workload manifest와 route를 둔다. CI가 규칙을 검사한다 (FR-35).
   - 3a. 검사가 실패하면 `main`에 합쳐지지 않는다 (NFR-18).
4. 운영자가 Tunnel ingress 규칙에 hostname을 더하고 (FR-15), 점검 Worker 설정에 프로젝트를 더한다 (FR-21).
5. 프로젝트가 필요한 허용 NetworkPolicy를 자기 namespace에 더한다.

### UC-5 새 image 배포

1. 프로젝트 CI가 새 image를 GHCR에 올린다.
2. Image Updater가 이 레포에 새 tag를 커밋한다 (FR-31).
3. Argo CD가 sync하고 Deployment가 rollout한다 (FR-28, NFR-10).
   - 3a. 새 Pod가 readiness를 통과하지 못하면 이전 Pod가 계속 응답한다 (FR-32). 운영자는 Argo CD에서 상태를 보고 (FR-33) 커밋을 되돌린다 (FR-34).

### UC-6 Secret 더하기와 바꾸기

1. 운영자가 운영자 노트북에서 Secret 값을 SOPS로 암호화해 파일로 만든다 (DR-3).
2. CI가 암호화되지 않은 Secret이 없는지 검사한다 (NFR-4).
3. `main`에 합쳐지면 Argo CD가 복호화해 cluster에 넣는다 (FR-30).

### UC-7 origin이 응답하지 못할 때 방문

1. 노드가 꺼지거나 workload가 모두 내려가 origin이 응답하지 못한다.
2. 방문자가 cache에 없는 주소를 요청한다.
3. 점검 Worker가 점검 화면과 503을 5초 안에 준다 (FR-22, FR-23, FR-52, NFR-19). 화면의 언어는 주소를 따른다 (FR-53). (2026-11-30 변경. 이전에는 "점검 Worker가 그 프로젝트의 점검 HTML과 503을 준다 (FR-22, FR-23)"였다) 화면이 아닌 경로면 503만 준다 (FR-24).
   - 3a. 점검 Worker에서 예외가 나면 요청은 origin으로 그대로 간다 (FR-26).
4. origin이 돌아오면 점검 Worker는 origin의 응답을 그대로 넘긴다 (FR-25).

### UC-8 장애 alert 받고 대응

1. 노드가 `Ready`가 아니게 되거나, disk·memory가 기준을 넘거나, 백업이 기준 시간 안에 성공하지 못한다.
2. 운영자 메일로 alert가 온다 (FR-39, FR-40, FR-41, NFR-11). (2026-11-30 변경. 이전에는 "수신 채널"이었다)
3. 운영자가 운영자 노트북에서 Tailscale로 `kubectl`과 dashboard를 본다 (FR-48, FR-42).
4. 운영자가 노드를 다시 켜거나 빼고 (UC-3), 백업을 다시 돌린다.
   - 4a. Prometheus가 있는 homelab 노드가 꺼진 것이면 alert가 오지 않는다. 이 경우는 cluster 밖 Google Cloud Monitoring uptime check가 메일로 알린다 (FR-51) (2026-11-30 변경. 이전에는 SPMP 8.2 미결이었다. SPMP 8.1. FR-51은 같은 날 추가).

### UC-9 cluster 다시 세우기

1. control plane VM을 잃었거나, 새 cluster로 옮기기로 한다.
2. 운영자가 빈 VM에서 kubeadm 설정 파일로 control plane을 만든다 (FR-1).
3. 운영자가 worker node를 붙인다 (UC-2).
4. 운영자가 Argo CD를 올리고 age 비밀 키를 넣는다. Argo CD가 레포 전체를 sync한다.
5. 운영자가 Velero로 레포에 없는 resource를 되살린다 (FR-44).
6. 모든 Application이 `Synced`이고 `Healthy`다 (NFR-17).

### 5.2 행위자와 사용사례

```mermaid
flowchart LR
  visitor([방문자]) --- uc1((UC-1 방문자 요청이 workload에 닿는다))
  visitor --- uc7((UC-7 origin이 응답하지 못할 때 방문))
  operator([운영자]) --- uc2((UC-2 worker node 붙이기))
  operator --- uc3((UC-3 worker node 빼기))
  operator --- uc4((UC-4 새 프로젝트 올리기))
  operator --- uc6((UC-6 Secret 더하기와 바꾸기))
  operator --- uc8((UC-8 장애 alert 받고 대응))
  operator --- uc9((UC-9 cluster 다시 세우기))
  project([workload 프로젝트]) --- uc4
  project --- uc5((UC-5 새 image 배포))
  operator --- uc5
  cloudflare([Cloudflare]) --- uc1
  cloudflare --- uc7
  argocd([Argo CD]) --- uc4
  argocd --- uc5
  argocd --- uc6
  argocd --- uc9
```
