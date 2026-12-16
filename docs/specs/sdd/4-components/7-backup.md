### 4.7 백업 (FR-43 ~ FR-47)

| 항목 | 내용 |
| --- | --- |
| 책임 | cluster의 Kubernetes resource와 고른 PV를 Cloud Storage bucket에, 블로그 콘텐츠 폴더를 Google Drive에 백업한다. 콘텐츠 백업의 마지막 성공 시각을 metric으로 낸다 |
| 제공 인터페이스 | Velero Schedule `daily`, PV를 백업에 넣는 annotation `backup.velero.io/backup-volumes`, 콘텐츠 백업 CronJob과 contract 값(대상, 검사 규칙, 주기, 기준). FR-43 ~ FR-47 |
| 의존 | cluster와 노드(`content=kibotos-blog` 노드), monitoring(Pushgateway, alert), GitOps(SOPS Secret) |
| 구현 모듈 | `platform/velero/values.yaml`, `platform/velero/schedule.yaml`, `platform/velero/gcs.sops.yaml`, `platform/backup-content/cronjob.yaml`, `platform/backup-content/check.sh`(ConfigMap), `platform/backup-content/rclone.sops.yaml`, `platform/storage/kibotos-blog-content-pv.yaml` |

#### 4.7.1 구성

| 백업 | 무엇을 | 어디로 | 언제 | 보관 |
| --- | --- | --- | --- | --- |
| Velero | 모든 namespace의 resource (Secret 포함, 이미 cluster 안에서는 평문) | Cloud Storage bucket, 서울 region, Standard | 매일 03:00 KST | 30일 (`ttl: 720h`) |
| Velero file system backup | annotation을 단 PV만 (Kopia) | 같은 bucket | 같은 Schedule | 같은 보관 |
| 콘텐츠 백업 | 블로그 콘텐츠 폴더 | Google Drive `current/`, 바뀐 파일은 `changed/<날짜>/` | contract 주기 (블로그는 하루 한 번) | `changed/` 정리 시점은 SMP |

- bucket 이름과 프로젝트 ID는 레포에 없다. Velero의 `BackupStorageLocation`은 SOPS 파일에서 bucket 이름을 받는다.
- Velero의 Google Cloud 인증은 bucket 하나에만 쓰기 권한이 있는 service account key다(SOPS Secret `velero-gcs`). cluster가 Google Cloud 밖(homelab)에서도 돌아 GKE Workload Identity를 쓸 수 없다. key 교체는 SMP. (협의 결정. 12.1)
- Prometheus TSDB PV는 백업하지 않는다(annotation 없음). 15일 보관 metric은 잃어도 다시 쌓인다.
- Velero 백업 안의 Secret은 bucket 안에서 평문이다. bucket은 비공개이고 접근은 그 service account와 운영자뿐이다. Velero가 쓰는 Kopia repository 암호화 키는 SOPS Secret이다.
- etcd snapshot은 두지 않는다. 복구 길은 레포 + age 키 + Velero 백업이다 (NFR-17). SRS 7.2 미결을 이 설계로 닫지 않고 12.2에 둔다.

#### 4.7.2 cluster 백업 (FR-43)

- 경로: Velero Schedule `daily`(cron `0 18 * * *` UTC = 03:00 KST).
- 처리: Velero가 모든 resource를 tar로 묶어 bucket에 올리고, annotation이 달린 PV는 node-agent(DaemonSet)가 Kopia로 올린다.
- 응답: `velero backup get`에 `Completed`. Velero metric `velero_backup_last_successful_timestamp`에 alert를 건다(26시간, monitoring의 `LastSuccessTooOld`와 같은 방식).
- 오류: `PartiallyFailed`도 alert 대상이다. 마지막 성공 시각이 갱신되지 않아 `VeleroBackupTooOld`가 된다 (2026-11-30, 12.1).
- Argo CD health: Schedule에 `argocd.argoproj.io/ignore-healthcheck: "true"`를 달아 Schedule과 거기서 나온 Backup을 Application `velero`의 health 집계에서 뺀다. backup 실패는 `VeleroBackupTooOld`만 알린다 (2026-12-16, 12.1).

#### 4.7.3 다른 cluster에 되살리기 (FR-44)

- 경로: 새 cluster에 Velero를 같은 bucket(읽기 전용 `BackupStorageLocation`)으로 넣고 `velero restore create --from-backup <이름>`.
- 처리: Argo CD가 레포에서 다시 만드는 것과 겹치는 resource는 Velero가 건너뛴다(이미 있으면 덮지 않음). 되살리는 순서와 시간은 SMP와 NFR-17 측정이 정한다.
- 시험 cluster에 되살릴 때는 `cloudflared`와 Argo CD Image Updater를 replica 0으로 둔다. 실제 Tunnel에 connector로 붙거나 이 레포 `main`에 커밋하지 않게 하려는 것이다 (STP 8의 NFR-17 리허설). SMP의 복구 절차도 같다.

#### 4.7.4 콘텐츠 백업 (FR-45, FR-46, FR-47)

- 경로: CronJob `content-backup`(ns `backup`), `nodeSelector: content=kibotos-blog`, `concurrencyPolicy: Forbid`, `startingDeadlineSeconds: 86400`(노드가 꺼져 있다 켜진 날 한 번 돈다. systemd `Persistent=true`를 대신한다).
- 입력: 콘텐츠 폴더(노드 경로, 읽기 전용 hostPath. 이 ns는 platform이라 DR-8의 프로젝트 namespace 규칙 밖이다), rclone 설정 SOPS Secret `rclone-drive`(OAuth client ID·secret·token), contract의 대상 폴더와 검사 규칙.
- 처리:

| 순서 | 하는 일 | 실패하면 |
| --- | --- | --- |
| 1 | 검사 스크립트를 돈다. 블로그 규칙: 폴더가 있고 `category-tree.json`이 있고 `.mdx` 수가 직전 성공 때의 절반 이상 | Job 실패, rclone을 돌리지 않는다 (FR-46) |
| 2 | `current/`에만 있는 파일 수를 세고 50개를 넘으면 멈춘다. 아니면 `rclone sync <폴더> <remote>/current --backup-dir <remote>/changed/<날짜> --max-delete 50` (2026-11-30 변경. 이전에는 `--max-delete 50`만 두고 "rclone이 아무것도 지우지 않는다"였다, 12.1) | Job 실패. 50개 넘게 지울 상황이면 `sync`를 돌리지 않는다 |
| 3 | 글 파일 수를 ConfigMap이 아니라 Drive의 `last-count` 파일에 쓰고, Pushgateway에 `content_backup_last_success_timestamp_seconds`를 push한다 (FR-47) | Job 실패 |

- 스크립트는 지금 시각을 환경 변수 `BACKUP_NOW`(없으면 실제 현재 시각)로 받는다. 단위 테스트가 날짜 폴더 이름과 metric 값을 고정하려는 것이다 (STP 1.2).
- 직전 성공 때 글 수는 Job 사이에 남아야 해서 Drive의 `last-count` 파일에 둔다. 노드 디스크에 두지 않는 것은 노드가 바뀌어도 이어지게 하려는 것이다.
- 응답: Job `Complete`, Pushgateway metric 갱신.
- 오류: 실패하면 metric이 갱신되지 않고 26시간 뒤 `LastSuccessTooOld`가 운영자에게 간다 (FR-41). Job 실패 자체도 alert한다(monitoring의 `JobFailed`).
- rclone image는 `rclone/rclone` 버전 tag 고정이다. 노드에 rclone 패키지를 깔지 않는다.

#### 4.7.5 시퀀스

콘텐츠 백업 한 회차.

```mermaid
sequenceDiagram
  participant CJ as CronJob (content 노드)
  participant F as 콘텐츠 폴더
  participant D as Google Drive
  participant PG as Pushgateway
  participant P as Prometheus
  CJ->>F: 검사 (폴더, category-tree.json, 글 수)
  CJ->>D: last-count 읽기
  alt 검사 실패
    CJ-->>CJ: exit 1 (Drive 안 바꿈)
  else 검사 통과
    CJ->>D: rclone sync current, --backup-dir changed/날짜
    CJ->>D: last-count 쓰기
    CJ->>PG: last_success_timestamp push
  end
  P->>PG: scrape
  Note over P: 26시간 넘게 안 바뀌면 alert
```
