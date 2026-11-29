## 2. 도메인 요구사항

어디서나 지키는 규칙이다. ID는 DR-n이고 다시 매기지 않는다.

| ID | 요구사항 |
| --- | --- |
| DR-1 | cluster의 원하는 상태는 이 레포가 원본이다. cluster에 직접 적용한 변경은 레포에 들어오기 전까지 drift로 친다. |
| DR-2 | 레포에는 hostname, IP 주소, tailnet 주소, tunnel ID, 계정 ID, Secret 평문, 운영자 runbook을 넣지 않는다. Pod·Service CIDR처럼 어느 cluster에서나 쓰는 사설 대역 선언은 예외다. |
| DR-3 | Secret 값은 SOPS + age로 암호화한 파일로만 레포에 들어간다. Secret 이름과 key 이름은 평문으로 남으므로 그 이름에도 민감 정보를 넣지 않는다. |
| DR-4 | manifest는 노드를 IP 주소로 가리키지 않는다. 노드는 label로, endpoint는 DNS 이름으로 가리킨다. |
| DR-5 | control plane은 workload를 돌리지 않고 workload 데이터를 저장하지 않으며 방문자 경로에 끼지 않는다. |
| DR-6 | 프로젝트 하나는 namespace 하나를 갖고, 프로젝트의 workload, Secret, NetworkPolicy는 그 namespace 안에만 둔다. |
| DR-7 | workload는 특정 노드에 묶지 않는다. 묶어야 하는 이유가 있는 workload(콘텐츠 폴더를 읽는 Job 같은 것)만 node label로 고른다. |
| DR-8 | workload의 저장 공간은 PVC와 StorageClass 이름으로만 요청한다. 프로젝트 namespace의 workload는 hostPath volume을 쓰지 않는다. |
| DR-9 | workload manifest의 image는 바뀌지 않는 tag나 digest로 고정한다. `latest` 같은 움직이는 tag는 쓰지 않는다. |
| DR-10 | 프로젝트 namespace의 모든 container는 CPU와 memory requests를 갖는다. |
