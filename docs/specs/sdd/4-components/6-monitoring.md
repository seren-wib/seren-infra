### 4.6 monitoring (FR-36 ~ FR-42, FR-51)

| 항목 | 내용 |
| --- | --- |
| 책임 | 노드와 Kubernetes object의 metric을 모으고, 기준을 넘으면 운영자에게 alert를 보내고, dashboard를 보여 준다. monitoring 자신이 멈춘 것도 cluster 밖에서 알게 한다 |
| 제공 인터페이스 | Prometheus(scrape 대상은 ServiceMonitor·PodMonitor), alert rule(PrometheusRule), "마지막 성공 시각" metric 규칙(contract), Grafana(Tailscale 안), cluster 밖 uptime check(2026-11-30 추가). FR-36 ~ FR-42, FR-51 |
| 의존 | cluster와 노드(`provider=homelab` 노드, local-path PV), GitOps, 운영 접근(Grafana는 Tailscale로만) |
| 구현 모듈 | `platform/monitoring/values.yaml`(kube-prometheus-stack Helm chart), `platform/monitoring/rules/`, `platform/monitoring/alertmanager.sops.yaml` |

#### 4.6.1 구성

kube-prometheus-stack 하나로 Prometheus Operator, Prometheus, Alertmanager, node-exporter(DaemonSet), kube-state-metrics, Grafana를 넣고, prometheus-pushgateway chart를 같은 폴더에 둔다.

| 구성 요소 | 어디서 | 설정 |
| --- | --- | --- |
| Prometheus | `provider=homelab` 노드 (FR-38) | replica 1, 보관 15일, PV `local-path` 20 GiB, scrape 간격 30초 |
| Alertmanager | `provider=homelab` 노드 | replica 1. 수신 채널은 메일 (12.1) |
| node-exporter | 모든 노드 (control plane 포함, toleration) | FR-36 |
| kube-state-metrics | `provider=homelab` 노드 | FR-37 |
| Pushgateway | `provider=homelab` 노드 | 끝나고 사라지는 Job(CronJob)이 "마지막 성공 시각"을 push한다. Prometheus가 이것을 긁는다 (FR-41, FR-47) |
| Grafana | `provider=homelab` 노드 | 기본 dashboard(노드, namespace별 compute resources). 외부 노출 없음 |
| control plane 구성 요소 | control plane static Pod | etcd, scheduler, controller-manager metric 주소를 `0.0.0.0`이 아닌 Tailscale 주소로 열어 Prometheus가 긁는다 |

- 보관 15일과 PV 20 GiB는 Prometheus 기본값과 노드 셋(1 + 1 + later) 규모의 추정이다. 재지 않았다. 첫 7일의 TSDB 크기를 보고 고친다 (12.2).
- Prometheus를 control plane에 두지 않는 근거는 SPMP 8.1에 있다.

#### 4.6.2 metric 모으기 (FR-36, FR-37)

- 처리: node-exporter가 CPU, memory, disk, network를, kube-state-metrics가 Pod 재시작, Deployment ready replica, node condition을 낸다. 프로젝트 namespace의 기본 차단 NetworkPolicy가 Prometheus의 scrape를 막으므로, 프로젝트가 metric을 내면 `charts/project`가 ns `monitoring`의 Prometheus에서 오는 ingress를 metric 포트만 허용한다.
- 오류: scrape 실패는 `up == 0` alert(`TargetDown`)로 나간다.

#### 4.6.3 alert 기준 (FR-39, FR-40, FR-41)

| alert | 조건 | 기준 시간 | 요구사항 |
| --- | --- | --- | --- |
| `NodeNotReady` | `kube_node_status_condition{condition="Ready",status="true"} == 0` | 5분 | FR-39 |
| `NodeDiskHigh` | 노드 filesystem 사용률 > 85% | 10분 | FR-40 |
| `NodeMemoryHigh` | 노드 memory 사용률(`MemAvailable` 기준) > 90% | 10분 | FR-40 |
| `ControlPlaneMemoryHigh` | control plane 노드 memory 사용률 > 80% | 30분 | NFR-12 |
| `LastSuccessTooOld` | `time() - <metric> > <contract 기준>` | 0 | FR-41 |
| `JobFailed` | `kube_job_failed{condition="true"} > 0` (platform과 프로젝트 namespace) | 0 | FR-46 |
| `ArgoAppUnhealthy` | Application health가 `Degraded`이거나 sync 실패 | 15분 | FR-28 (적용이 실패한 것을 알린다. 이 alert에 딱 맞는 FR은 SRS에 없다) |
| `PodUnschedulable` (2026-11-30 추가) | `kube_pod_status_unschedulable == 1` | 15분 | FR-37 (cloud worker를 붙일지 보는 신호, 12.1) |

- 숫자는 Claude Opus 5.5가 내고 개발자가 동의했다(협의 결정). kube-prometheus-stack 기본 rule(노드 NotReady 15분 같은 것)보다 짧게 잡은 것은 노드가 한두 대라 노드 하나가 곧 서비스 전부이기 때문이다. 첫 한 달 alert 수를 보고 고친다 (12.2).
- `LastSuccessTooOld`의 metric 이름과 기준은 workload contract에서 받는다. 콘텐츠 백업은 `content_backup_last_success_timestamp_seconds`, 기준 26시간이다(하루 한 번 + 2시간 여유, 백업).

#### 4.6.4 alert 보내기 (NFR-11)

- Alertmanager `group_wait` 30초, `group_interval` 5분, `repeat_interval` 12시간. NFR-11(조건 뒤 5분 안)은 `group_wait`와 전송 시간이 받는다.
- 수신 채널은 메일이다(`email_configs`, 개발자 결정, 12.1). SMTP 서버, 계정, 앱 비밀번호, 받는 주소는 SOPS 파일 `alertmanager.sops.yaml`에 둔다. 받는 주소는 개인정보라 평문으로 두지 않는다.

#### 4.6.5 homelab이 멈춘 것 알기 (FR-51)

- homelab이 한 대인 동안 그 노드가 멈추면 Prometheus와 Alertmanager도 같이 멈춰 alert가 나가지 않는다.
- cluster 밖에서 Google Cloud Monitoring uptime check가 프로젝트의 공개 주소를 확인한다. 대상은 프로젝트마다 edge cache에 남지 않는 공개 경로 하나다(workload contract의 `uptimeCheck.path`). homelab이 멈추면 점검 Worker가 503을 주므로 check가 실패한다. 실패하면 alert policy가 운영자 메일로 알린다. (개발자 결정, 12.1)
- 설정 자리: control plane과 같은 Google Cloud 프로젝트의 콘솔이다. 대상 hostname이 들어가므로 레포에 두지 않는다. checker는 최소 셋이다(Google Cloud 문서). 지역은 `USA`(checker 셋)와 `EUROPE`, `SOUTH_AMERICA`, `ASIA_PACIFIC`(하나씩)이 있다. 확인 간격은 5분으로 두고, check는 프로젝트마다 하나, 지역은 `USA`와 `ASIA_PACIFIC`이다(checker 넷. origin에 가까운 지역을 하나 넣었다. Claude Opus 5.5 제안, 협의 전). 이 구성이면 무료 한도(Google Cloud 프로젝트마다 월 100만 회) 안이다. 계산은 SPMP 4에 있다. uptime metric을 쓰는 alert policy는 요금이 붙지 않는다 (2026-11-30 변경. 이전에는 "확인 간격과 무료 한도는 확인 전"이었다).
- 못 잡는 것: 사이트는 응답하는데 Alertmanager만 멈춘 경우. 받아들였다 (SPMP 8.1). monitoring 이중화는 미룬 것이다 (SPMP 2.2.2).

#### 4.6.6 dashboard (FR-42)

- Grafana 기본 dashboard "Kubernetes / Compute Resources / Node", "… / Namespace (Pods)"를 쓴다. 접근은 `kubectl port-forward`로만 한다(운영 접근). admin 암호는 SOPS Secret `grafana-admin`.

#### 4.6.7 시퀀스

장애 alert (UC-8).

```mermaid
sequenceDiagram
  participant N as 노드
  participant P as Prometheus
  participant AM as Alertmanager
  participant CH as 메일 (SMTP)
  participant O as 운영자
  P->>N: scrape (30초)
  Note over P: 조건이 기준 시간 동안 참
  P->>AM: alert firing
  AM->>CH: group_wait 30초 뒤 전송
  CH-->>O: 메일
  participant UC as Cloud Monitoring uptime check
  UC->>N: 공개 주소 확인 (Cloudflare, Tunnel 경유)
  Note over UC: 실패하면 운영자에게 메일 (homelab이 멈춰 Prometheus도 멈춘 경우)
```
