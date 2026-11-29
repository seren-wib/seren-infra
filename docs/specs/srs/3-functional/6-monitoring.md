### 3.6 monitoring

monitoring은 Prometheus 계열이고 범위 안의 필수 항목이다 (SPMP 8.1). alert를 보내는 길, 보관 기간, exporter 종류, Grafana 위치는 SDD에서 정한다.

| ID | 요구사항 | 검증 |
| --- | --- | --- |
| FR-36 | Prometheus는 모든 노드(control plane 포함)의 CPU, memory, disk, network metric을 모은다. | Prometheus에서 노드 metric을 노드 이름으로 묶어 조회한 수가 `kubectl get nodes`의 노드 수와 같다. |
| FR-37 | Prometheus는 Kubernetes object 상태(Pod 재시작, Deployment ready replica, node condition)를 모은다. | Prometheus에서 시험 Deployment의 ready replica metric이 `kubectl` 값과 같다. |
| FR-38 | Prometheus는 homelab worker node에서 돈다. control plane에는 올라가지 않는다. | Prometheus Pod가 있는 노드의 provider label이 집이다. |
| FR-39 | 노드가 `Ready`가 아닌 상태로 기준 시간을 넘으면 alert가 운영자에게 간다. 기준 시간은 SDD에서 정한다. | 시험 노드의 kubelet을 멈추고 기준 시간이 지나면 alert가 운영자 메일로 온다. (2026-11-30 변경. 이전에는 "수신 채널"이었다. 채널이 메일로 정해졌다, SDD 12.1) |
| FR-40 | 노드의 disk 사용률이나 memory 사용률이 기준을 넘으면 alert가 운영자에게 간다. 기준은 SDD에서 정한다. | 기준을 낮춘 시험 rule로 alert가 운영자 메일로 온다. (2026-11-30 변경. 이전에는 "수신 채널"이었다. 채널이 메일로 정해졌다, SDD 12.1) |
| FR-41 | workload가 내는 "마지막 성공 시각" metric이 그 workload가 contract에 적은 기준보다 오래되면 alert가 운영자에게 간다. 블로그 콘텐츠 백업이 첫 사용처다 (FR-47). | 시험 workload가 마지막 성공 시각을 기준보다 이전 값으로 내면 alert가 운영자 메일로 온다. (2026-11-30 변경. 이전에는 "수신 채널"이었다. 채널이 메일로 정해졌다, SDD 12.1) |
| FR-42 | 운영자는 노드별, namespace별 CPU와 memory 사용량을 dashboard에서 본다. | dashboard에 노드별, namespace별 그래프가 있고 값이 Prometheus 조회와 같다. |
| FR-51 | Prometheus가 있는 homelab worker node가 멈춰 cluster 안 alert가 나가지 못해도, cluster 밖 확인이 프로젝트의 공개 주소 실패를 운영자 메일로 알린다. 확인할 공개 경로는 프로젝트가 contract에 적는다. (2026-11-30 추가. 이전에는 이 경로를 확인하는 요구사항이 없었다, SPMP 8.1) | 시험 프로젝트를 replica 0으로 줄여 확인 경로가 503이 되면, cluster 밖 확인이 실패하고 운영자 메일이 온다. 되돌리면 확인이 다시 성공한다. |
