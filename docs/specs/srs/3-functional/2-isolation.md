### 3.2 프로젝트 격리와 Pod 네트워크

| ID | 요구사항 | 검증 |
| --- | --- | --- |
| FR-8 | 새 프로젝트 namespace는 namespace template 하나로 만들고, ResourceQuota, LimitRange, 기본 차단 NetworkPolicy가 같이 생긴다. | template으로 만든 시험 namespace에 ResourceQuota 1개, LimitRange 1개, 기본 차단 NetworkPolicy가 있다. |
| FR-9 | 프로젝트 namespace의 Pod는 허용 정책이 없으면 다른 namespace에서 오는 연결을 받지 않는다. | 다른 namespace의 시험 Pod에서 그 namespace의 시험 Service로 `curl`하면 연결되지 않는다. 허용 정책을 더하면 연결된다. |
| FR-10 | 프로젝트 namespace의 Pod는 허용 정책이 없으면 밖으로 나가는 연결을 열지 못한다. cluster DNS(kube-dns 53)만 예외다. | 시험 Pod에서 `nslookup kubernetes.default`는 답을 받고, Pod 네트워크 밖 주소(노드 주소에서 연 시험 HTTP 서버)로 가는 `curl`은 연결되지 않는다. 인터넷 주소로의 확인은 운영 cluster에서 한 번 한다. (2026-11-30 변경. 이전에는 "cluster 밖 주소로 가는 `curl`"이었다. 정책이 틀리면 테스트가 실제 외부 호출을 하게 돼 대상을 Pod 네트워크 밖 시험 서버로 바꿨다) |
| FR-11 | requests를 적지 않은 container는 LimitRange의 기본 requests와 limits를 받는다. | requests 없이 만든 시험 Pod의 spec에 LimitRange 기본값이 들어 있다. |
| FR-12 | 프로젝트 namespace의 requests 합이 ResourceQuota를 넘게 하는 Pod는 만들어지지 않는다. | quota를 넘는 requests의 Pod를 만들면 API가 `exceeded quota`로 거절한다. |
| FR-13 | 서로 다른 worker node에 있는 Pod끼리 Pod IP로 통신한다. 사이트가 달라도(집과 Google Cloud) 같다. | 두 노드에 하나씩 띄운 시험 Pod 사이에서 `curl`이 200이다. 사이트가 다른 두 노드(집과 cloud) 사이의 확인은 cloud worker node를 붙인 뒤 한다 (7.1). (2026-11-30 변경. 이전에는 사이트가 다른 경우를 언제 확인하는지 적지 않았다) |
