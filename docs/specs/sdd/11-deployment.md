## 11. 배포

<!-- 브랜치 모델, 환경, 배치. 자세한 건 SIP. -->

### 11.1 브랜치와 반영

- `main` 하나가 cluster의 원하는 상태다 (DR-1). 변경은 branch → PR → CI 검사 통과 → 머지다. 머지가 곧 배포다(Argo CD 자동 sync, FR-28).
- `main`의 branch protection 필수 check는 STP 7.2의 목록이다: NFR-18의 넷(manifest 검사, SOPS 검사, secret scan, CIDR 검사)에 단위 테스트와 cluster 검사를 더한 여섯. 예외는 Image Updater의 tag 커밋 하나다 (GitOps와 배포, 12.1).
- `bootstrap/`은 머지해도 cluster에 바로 들어가지 않는다. 운영자가 SIP 절차로 손으로 적용한다.
- 점검 Worker는 `workers/` 변경이 `main`에 들어오면 GitHub Actions가 `wrangler deploy`로 올린다. route는 운영자가 붙인다.
- zone 설정은 운영자가 대시보드에서 바꾸고, CI의 zone 검사가 선언 파일과 맞는지 본다 (FR-19).

### 11.2 환경

cluster 하나다. staging cluster는 없다. 새 platform 구성 요소나 버전 올림은 시험 namespace와 Argo CD의 수동 sync로 먼저 본다. Kubernetes minor 갱신은 SMP 절차다.

### 11.3 배치

| 무엇 | 어디 | 어떻게 고르나 |
| --- | --- | --- |
| kube-apiserver, etcd, scheduler, controller-manager | control plane VM | kubeadm static Pod |
| Cilium agent, node-exporter, Velero node-agent | 모든 노드 | DaemonSet (control plane toleration은 Cilium과 node-exporter만) |
| `cloudflared`, Gateway, Argo CD, Image Updater | worker node 어디나 | scheduler. `cloudflared`는 노드가 둘 이상이면 다른 노드로 퍼짐 |
| Prometheus, Alertmanager, Pushgateway, Grafana, kube-state-metrics | `provider=homelab` | nodeSelector (FR-38) |
| 콘텐츠 백업 CronJob(ns `backup`), 블로그 빌드 Job(ns `kibotos-blog-build`, 2026-11-30 추가) | `content=kibotos-blog` 노드 | nodeSelector, PV node affinity (DR-7) |
| 프로젝트 workload | worker node 어디나 | scheduler. 노드에 묶지 않음 (DR-7) |
| 점검 Worker | Cloudflare | `wrangler deploy` |

- 설치 순서는 SPMP 3의 구현 순서이고, 단계별 명령과 확인은 SIP에 둔다.
