### 3.3 방문자 경로

| ID | 요구사항 | 검증 |
| --- | --- | --- |
| FR-14 | Cloudflare Tunnel의 connector는 cluster 안 `cloudflared` Deployment이고 replica가 2 이상이다. 노드에는 `cloudflared`를 설치하지 않는다. | Deployment의 ready replica가 2 이상이고, Tunnel 상태 조회에서 connector가 2개 이상 붙어 있다. 노드의 systemd unit 목록에 `cloudflared`가 없다. |
| FR-15 | Tunnel의 ingress 규칙(hostname과 보낼 곳)은 레포의 manifest에서 온다. Cloudflare 대시보드에서 관리하지 않는다. | 레포에 시험 hostname 규칙을 더하고 sync하면 그 hostname 요청이 시험 Service에 닿고, 규칙을 지우고 sync하면 닿지 않는다. |
| FR-16 | 프로젝트는 자기 namespace의 route manifest로 hostname을 자기 Service에 붙인다. | 시험 namespace의 route에 적은 hostname으로 요청하면 그 namespace 시험 Service의 응답이 온다. |
| FR-17 | 프로젝트는 자기 route의 요청 단위 access log를 끌 수 있다. 끈 route의 요청은 Gateway 로그에 남지 않는다. (kibotos-blog DR-12 "요청 단위 기록 없음"을 지키려는 contract 항목) | access log를 끈 시험 route에 요청 10개를 보낸 뒤 Gateway Pod 로그에 그 hostname이 0줄이다. |
| FR-18 | 프로젝트는 자기 namespace의 L7 flow 기록(Hubble)을 끌 수 있다. (kibotos-blog DR-12 contract 항목) | L7 flow를 끈 시험 namespace에 HTTP 요청을 보낸 뒤 Hubble flow 조회에서 그 namespace의 L7 HTTP flow가 0건이다. |
| FR-19 | Cloudflare zone 설정의 기본값은 레포의 선언 파일이 정한다. 검사 명령은 zone의 실제 설정과 선언 파일의 차이를 보여준다. 기본값 목록은 SDD에서 정한다. | zone 설정 하나를 대시보드에서 바꾼 뒤 검사 명령을 돌리면 그 항목이 차이로 나오고, 되돌린 뒤에는 차이가 0건이다. |
| FR-20 | Tunnel 자격 증명은 SOPS 파일로만 레포에 있고, cluster 안에서 `cloudflared`에 Secret으로 들어간다. | 레포의 자격 증명 파일이 SOPS로 암호화돼 있고, `cloudflared` Pod가 그 Secret을 mount한 채 Tunnel에 붙어 있다. |
