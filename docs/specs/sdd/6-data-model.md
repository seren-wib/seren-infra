## 6. 데이터 모델

<!-- [information] 맨 위에 ERD. 제약마다 어느 요구사항을 지키는지. -->

이 레포에는 DB가 없다. ERD 대신 cluster의 원하는 상태를 담는 설정 파일과 label, metric의 모양을 적는다. 값은 4절 부품 파일에 있고 여기서는 칸과 제약만 적는다.

### 6.1 `projects/<project>/values.yaml`

`charts/project/values.schema.json`이 검사한다. 칸의 뜻은 workload contract에 있다.

| 칸 | 타입 | 제약 | 요구사항 |
| --- | --- | --- | --- |
| `namespace` | 문자열 | 폴더 이름과 같다. DNS label 형식 | DR-6, FR-27 |
| `quota` | 객체 | `requests.cpu`, `requests.memory`, `limits.memory`, `pods` 필수 | FR-8, FR-12 |
| `limitRange.defaultRequest` | 객체 | `cpu`, `memory` 필수 | FR-11, DR-10 |
| `limitRange.default` | 객체 | `memory`만. CPU limit 기본값은 두지 않는다(12.1) | FR-11 |
| `ingressFrom` | 문자열 목록 | `gateway`, `monitoring`, 다른 namespace 이름만 | FR-9 |
| `egressTo` | 객체 목록 | CIDR이나 FQDN. 노드 IP 금지 | FR-10, DR-4 |
| `route.service`, `route.port` | 문자열, 숫자 | `route`가 있으면 필수 | FR-16 |
| `route.hostnamesFile` | 경로 | 이름이 `.sops.yaml`로 끝난다. 내용은 `hostnames`만 암호화한 HTTPRoute 하나다 (4.3.4) (2026-11-30 변경. 이전에는 파일 내용을 적지 않았다). 평문 hostname 칸은 schema에 없다 | DR-2 |
| `route.accessLog`, `route.l7Flow` | 불리언 | `accessLog`는 `false`만 허용(cluster 전체 끔, 4.3.5), `l7Flow`는 기본 `false` | FR-17, FR-18 |
| `uptimeCheck.path` | 문자열 | `/`로 시작. `route`가 있으면 필수 | (SPMP 8.1의 uptime check 결정) |
| `image.name`, `image.tagPattern` | 문자열 | `latest`와 맞는 패턴 금지 | DR-9, FR-31 |
| `backup.path`, `backup.check`, `backup.schedule` | 문자열 | 셋 다 있거나 셋 다 없다 | FR-45, FR-46 |
| `alerts.lastSuccess[]` | 객체 목록 | `metric`, `maxAge` 필수 | FR-41 |

### 6.2 node label

| label | 값 | 제약 | 요구사항 |
| --- | --- | --- | --- |
| `provider` | `homelab`, `gcp`, `aws` | 모든 worker node에 하나 | FR-4, FR-38 |
| `storage` | `local-disk`, `none` | 모든 worker node에 하나 | FR-4, FR-7 |
| `content` | 프로젝트 이름 | 콘텐츠 폴더가 있는 노드에만 | DR-7, FR-45 |

### 6.3 SOPS 파일

| 파일 | 암호화하는 칸 | 요구사항 |
| --- | --- | --- |
| `kind: Secret`인 `*.sops.yaml` | `data`, `stringData` | DR-3, NFR-4 |
| hostname이 든 `*.sops.yaml`(HTTPRoute, Tunnel 설정, Velero bucket 위치) | `hostnames`, `config.yaml`, `bucket` (`encrypted_regex`) | DR-2 |

- 평문으로 남는 Secret 이름과 key 이름 목록은 10절에 있다. 이름에 hostname이나 계정 정보를 넣지 않는다.

### 6.4 metric 이름

| metric | 낸 곳 | 뜻 | 요구사항 |
| --- | --- | --- | --- |
| `content_backup_last_success_timestamp_seconds{project}` | 콘텐츠 백업 CronJob → Pushgateway | 마지막 성공 시각(Unix 초) | FR-47 |
| `velero_backup_last_successful_timestamp{schedule}` | Velero | 마지막 성공 백업 시각 | FR-43 |

- 프로젝트가 "마지막 성공 시각" metric을 더 내려면 이름이 `_last_success_timestamp_seconds`로 끝나야 한다. alert rule 하나가 그 접미사로 모두를 본다.
