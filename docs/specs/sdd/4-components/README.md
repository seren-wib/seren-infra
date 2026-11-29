## 4. 컴포넌트 설계

<!-- [composition, dependency, interface, interaction, state dynamics] 큰 부품마다 파일 하나: <번호>-<part>.md. 클래스·메서드 명세는 5절. -->

SRS 3의 기능 영역마다 파일 하나이고, 프로젝트와 주고받는 값(SRS 6.4)을 마지막 파일에 둔다. 상태가 있는 부품(Application sync, rollout)은 Kubernetes와 Argo CD의 상태를 그대로 쓰므로 따로 상태도를 그리지 않는다.

| 파일 | 부품 | FR |
| --- | --- | --- |
| [1-cluster.md](1-cluster.md) | cluster와 노드 | FR-1 ~ FR-7 |
| [2-isolation.md](2-isolation.md) | 프로젝트 격리와 Pod 네트워크 | FR-8 ~ FR-13, NFR-20 ~ NFR-23, NFR-26 |
| [3-edge.md](3-edge.md) | 방문자 경로 | FR-14 ~ FR-20 |
| [4-maintenance-worker.md](4-maintenance-worker.md) | 점검 Worker | FR-21 ~ FR-26, FR-50, FR-52, FR-53, NFR-19 |
| [5-gitops.md](5-gitops.md) | GitOps와 배포 | FR-27 ~ FR-35, NFR-20, NFR-22 ~ NFR-25 |
| [6-monitoring.md](6-monitoring.md) | monitoring | FR-36 ~ FR-42, FR-51 |
| [7-backup.md](7-backup.md) | 백업 | FR-43 ~ FR-47 |
| [8-access.md](8-access.md) | 운영 접근 | FR-48, FR-49 |
| [9-contract.md](9-contract.md) | workload contract | SRS 6.4 |
