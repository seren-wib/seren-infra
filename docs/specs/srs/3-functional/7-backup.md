### 3.7 백업

cluster 백업(Velero)과 블로그 콘텐츠 백업(rclone)은 다른 일이다. 콘텐츠 백업은 대상과 검사 규칙을 kibotos-blog가 정하고 실행을 이 cluster가 맡는다 (SPMP 8.1).

| ID | 요구사항 | 검증 |
| --- | --- | --- |
| FR-43 | Velero는 하루 한 번 cluster의 Kubernetes resource를 Google Cloud Storage bucket에 백업한다. | Velero 백업 목록의 마지막 `Completed` 백업이 24시간 안이고 bucket에 그 백업이 있다. |
| FR-44 | Velero 백업은 다른 cluster에 되살릴 수 있다. | 시험 cluster에 마지막 백업을 restore하면 백업한 시험 namespace와 그 resource가 생긴다. |
| FR-45 | 블로그 콘텐츠 백업은 콘텐츠 노드에 고정된 CronJob이 rclone으로 Google Drive에 보낸다. 대상 폴더와 주기는 kibotos-blog contract를 따른다. | CronJob이 한 번 돈 뒤 Drive 대상 폴더의 파일 목록이 콘텐츠 폴더와 같다. |
| FR-46 | 백업 전 폴더 검사가 실패하면 그 회차는 Drive에 아무것도 보내지 않는다. 검사 규칙은 kibotos-blog contract가 정한다. | 콘텐츠 폴더를 검사가 실패하게 바꾼 뒤 CronJob을 돌리면 Job이 실패하고 Drive 대상 폴더가 바뀌지 않는다. |
| FR-47 | 콘텐츠 백업 CronJob은 성공할 때마다 마지막 성공 시각을 metric으로 낸다. FR-41이 이 metric에 alert를 건다. | CronJob 성공 뒤 Prometheus의 그 metric 값과 Job이 끝난 시각의 차이가 1분 안이다. |
