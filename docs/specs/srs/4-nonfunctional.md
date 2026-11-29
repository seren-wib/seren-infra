## 4. 비기능 요구사항

수치는 cluster를 세우기 전에 잡은 목표다. 잰 값은 STP 인수 체크리스트에 적는다. 잠정값은 7.2에 적었다. 공인 주소와 hostname은 측정 기록에도 레포에 남기지 않는다 (DR-2).

| ID | 분류 | 요구사항 | 측정 |
| --- | --- | --- | --- |
| NFR-1 | 보안 | homelab 노드가 있는 사이트의 공유기에는 들어오는 포트를 열지 않는다. (2026-11-29 kibotos-blog NFR-9에서 옮김. 그쪽은 집 한 곳이었고 여기서는 homelab 노드가 있는 모든 사이트로 넓혔다) | 사이트 밖 회선에서 그 사이트 공인 주소의 TCP 22, 80, 443, 6443 포트 스캔 결과가 전부 닫힘이다 |
| NFR-2 | 보안 | Google Cloud와 AWS 노드의 공인 주소로 들어오는 TCP 연결은 어느 포트로도 열리지 않는다. kube-apiserver와 SSH도 Tailscale로만 닿는다. | VM의 방화벽(Google Cloud firewall rule, AWS security group)에 인터넷 전체(`0.0.0.0/0`)에서 들어오는 TCP 허용 규칙이 0개이고, tailnet 밖에서 공인 주소의 22, 6443 포트 스캔 결과가 닫힘이다 |
| NFR-3 | 보안 | 레포에 시크릿, hostname, IP 주소, tailnet 주소, tunnel ID, 계정 ID가 없다 (DR-2). | CI의 secret scan 0건, 100.64.0.0/10 안의 개별 주소(대역 표기 `100.64.0.0/10` 자체는 뺌)와 tunnel ID(UUID) 패턴 grep 0건, IPv4 주소 grep(사설과 공인 모두)에서 대역 표기(Pod·Service CIDR 선언, NFR-13의 세 대역)와 문서 예시 대역(RFC 5737) 말고 0건, 레포 밖에 둔 운영 도메인 목록(CI secret)으로 grep 0건. (2026-11-30 변경. 이전에는 사설 IP 대역만 grep했고 공인 IPv4와 hostname은 측정에 없었다) |
| NFR-4 | 보안 | 레포의 Secret manifest는 전부 SOPS로 암호화돼 있다 (DR-3). | CI 검사: `kind: Secret`인 파일 중 `sops` metadata가 없는 것 0개 |
| NFR-5 | 보안 | cluster 노드에서 GitHub Actions self-hosted runner를 돌리지 않는다. public 레포의 PR 코드가 cluster 노드에서 돌게 되기 때문이다. | 레포 설정의 self-hosted runner 0개, 노드의 프로세스 목록에 runner 0개 |
| NFR-6 | 가용성 | `cloudflared` Pod 하나가 내려가도 방문자 요청이 실패하지 않는다. | cache에 없는 시험 주소로 1초 간격 `curl`을 보내며 `cloudflared` Pod 하나를 지우는 경우와 그 Pod의 container를 강제 종료(SIGKILL)하는 경우를 한 번씩 돌면 둘 다 5xx 0건 |
| NFR-7 | 가용성 | worker node가 2대 이상일 때, 노드 하나를 drain하는 동안 replica 2 이상인 workload의 요청이 실패하지 않는다. (2026-11-29 kibotos-blog NFR-36에서 옮김. 그쪽은 노드 붙이기·빼기 명령 중의 요구였다) | replica 2인 시험 workload에 1초 간격 `curl`을 보내며 그 Pod 하나가 있는 노드를 drain하면 5xx 0건 |
| NFR-8 | 가용성 | worker node가 2대 이상일 때, 노드 하나가 예고 없이 끊겨도 replica 2 이상인 workload는 60초 안에 다시 모든 요청에 응답한다. (2026-11-29 kibotos-blog NFR-38에서 옮김. 그쪽의 장애 대비 노드와 5초 failover가 replica와 scheduler로 바뀌었다. 60초는 잠정값, 7.2) | 1초 간격 `curl`을 보내며 시험 Pod 하나가 있는 노드의 네트워크를 끊으면, 끊은 지 60초 뒤부터 5xx 0건 |
| NFR-9 | 가용성 | control plane VM이 멈춰도 이미 떠 있는 workload는 방문자 요청에 계속 응답한다. | control plane VM을 멈춘 채 10분 동안 cache에 없는 시험 주소로 1초 간격 `curl`을 보내면 5xx 0건 |
| NFR-10 | 성능 | `main`에 들어온 manifest 변경은 5분 안에 cluster에 적용된다. | 시험 ConfigMap 값을 바꾼 커밋이 `main`에 들어간 시각부터 cluster 값이 바뀐 시각까지, 5회 중 최댓값 |
| NFR-11 | 운영 | alert 조건이 생긴 뒤 5분 안에 운영자 메일로 alert가 온다. rule의 기준 시간은 빼고 잰다. (2026-11-30 변경. 이전에는 "수신 채널"이었다. 채널이 메일로 정해졌다, SDD 12.1) | FR-39의 시험에서 기준 시간이 지난 시각부터 메일이 받은 편지함에 도착한 시각(메일의 `Received` 헤더 시각)까지 |
| NFR-12 | 운영 | monitoring까지 올린 상태에서 control plane VM의 memory 사용률이 80% 이하다. 넘으면 machine type을 올린다. (80%는 잠정값, 7.2) | 첫 workload를 올린 뒤 7일 동안 control plane 노드 memory 사용률(page cache 제외)의 최댓값 |
| NFR-13 | 호환 | Pod CIDR과 Service CIDR은 192.168.0.0/16, 172.16.0.0/12, 100.64.0.0/10과 겹치지 않는다. 집 LAN, WSL·Docker, Tailscale 대역이다. | kubeadm 설정 파일의 두 CIDR을 세 대역과 비교하는 CI 검사가 겹침 0건 |
| NFR-14 | 신뢰성 | 사이트가 다른 노드의 Pod 사이에서 큰 응답이 잘리지 않는다. Cilium MTU는 Tailscale MTU(1280)에서 캡슐화 헤더를 뺀 값 이하다. | 레포 Cilium 설정의 MTU 값이 기준 이하이고, cloud worker node를 붙인 뒤 집 노드와 cloud 노드의 시험 Pod 사이에서 10 MB 응답 `curl` 10회가 전부 끝까지 받아진다. 그 전에는 control plane VM과 homelab 노드 사이 Tailscale 경로의 큰 packet 전송을 SDD 3.2 스파이크로 본다 (7.1). (2026-11-30 변경. 이전에는 측정 시점을 적지 않았다) |
| NFR-15 | 비용 | Cloudflare(Tunnel, Workers 포함), GitHub(Actions, GHCR), Tailscale은 무료 플랜 안에서 쓴다. (2026-11-29 kibotos-blog NFR-26에서 옮긴 부분. 그쪽 Google Cloud 0원 조건은 늘 켜진 control plane 때문에 성립하지 않아 NFR-16으로 바꿨다) | 세 서비스의 요금제 화면이 무료 플랜이고, Workers 하루 요청 수 7일 최댓값이 무료 한도(10만 건)의 절반 이하 |
| NFR-16 | 비용 | Google Cloud와 AWS에는 SPMP 4.1의 추정 월 비용에 맞춘 budget alert가 걸려 있다. | 두 콘솔의 budget 목록에 금액이 SPMP 4.1 추정값인 budget이 있고, 알림 대상이 운영자다 |
| NFR-17 | 유지보수 | 빈 cluster에 레포, age 비밀 키, 마지막 Velero 백업만으로 모든 workload를 다시 세운다. | 시험 cluster에서 bootstrap 절차를 돌린 뒤 모든 Argo CD Application이 `Synced`이고 `Healthy`, 걸린 시간을 기록 |
| NFR-18 | 유지보수 | `main`에 합치려면 CI의 manifest 검사(FR-35), SOPS 검사(NFR-4), secret scan(NFR-3), CIDR 검사(NFR-13)가 통과해야 한다. | branch protection의 필수 check 목록에 네 검사가 있다 |
| NFR-19 | 가용성 | origin이 응답하지 못할 때 cache에 없는 주소의 점검 응답은 요청한 지 5초 안에 온다. (2026-11-30 추가. kibotos-blog NFR-33에서 옮김. 그쪽은 "서버가 응답하지 못할 때"였고, 여기서는 점검 Worker가 맡는 모든 프로젝트 hostname으로 넓혔다. 5초는 잠정값, 7.2) | 시험 hostname에서 origin을 내린 상태로 cache에 없는 주소 5개(화면 주소와 화면 아닌 주소를 섞음)의 `curl` 전체 시간이 전부 5초 이하 |
