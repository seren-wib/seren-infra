### 4.3 방문자 경로 (FR-14 ~ FR-20)

| 항목 | 내용 |
| --- | --- |
| 책임 | 방문자 요청을 Cloudflare Tunnel로 받아 프로젝트 Service로 보낸다. 공유기 포트를 열지 않는다. Cloudflare zone 기본값을 선언 파일로 지킨다 |
| 제공 인터페이스 | Tunnel ingress 규칙(SOPS 파일), Gateway `edge`(namespace `gateway`)에 붙는 HTTPRoute, zone 선언 파일 `cloudflare/zone.yaml`과 검사 명령. FR-14 ~ FR-20 |
| 의존 | 프로젝트 격리(HTTPRoute를 렌더링하는 chart, NetworkPolicy), GitOps(KSOPS로 SOPS 파일 풀기), 점검 Worker(Tunnel 앞단) |
| 구현 모듈 | `platform/cloudflared/`, `platform/gateway/`, `cloudflare/zone.yaml`, `tools/zone-check` |

#### 4.3.1 구성

```
방문자 ─HTTPS─> Cloudflare edge ─> 점검 Worker ─> Tunnel ═══ cloudflared (replica 2, ns cloudflared)
                                                                  │ HTTP, Host 그대로
                                                                  ▼
                                                    Gateway edge (Cilium, ns gateway)
                                                                  │ HTTPRoute (프로젝트 ns)
                                                                  ▼
                                                           프로젝트 Service → Pod
```

- `cloudflared`: Deployment replica 2, `topologySpreadConstraints`로 노드가 둘 이상이면 다른 노드에 둔다. PDB `minAvailable: 1`. `--no-autoupdate`, image는 버전 tag 고정. readiness는 `cloudflared`의 `/ready`(metrics 포트).
- Tunnel ingress 규칙은 모든 hostname을 Gateway Service 하나로 보낸다(`service: http://cilium-gateway-edge.gateway.svc:80`). hostname마다 Service를 따로 적지 않고 HTTPRoute가 나눈다. 마지막 규칙은 `http_status:404`다.
- hostname은 공개 도메인이지만 레포에 평문으로 두지 않는다 (DR-2). Tunnel 설정 파일(ingress 규칙 + 자격 증명)은 SOPS로 암호화한 Secret 하나이고, HTTPRoute의 `hostnames` 칸도 SOPS로 암호화한 파일에 두고 KSOPS가 푼다. (2026-11-29 추가. 이 때문에 SDD 1의 "ingress 규칙은 ConfigMap"을 고쳤다, 12.1)
- Gateway: `GatewayClass cilium`, Gateway `edge` 하나, listener HTTP 80 하나. TLS는 Cloudflare edge에서 끝나고 Tunnel 안은 `cloudflared`가 연 연결이라 cluster 안 TLS를 두지 않는다. HTTPRoute는 프로젝트 namespace에 있고 Gateway의 `allowedRoutes.namespaces.from: All`이다.

#### 4.3.2 Tunnel connector (FR-14, FR-20)

- 경로: Argo CD가 `platform/cloudflared/`를 적용한다.
- 입력: SOPS Secret `cloudflared-tunnel`(key `credentials.json`, `config.yaml`).
- 처리: 각 replica가 Cloudflare에 연결 4개를 연다. Cloudflare는 같은 Tunnel의 connector 중 한 곳으로 요청을 보낸다(kibotos-blog SDD 3.4, 나뉘지 않음). 한 replica가 내려가면 다른 replica의 연결로 간다. rolling update는 `maxUnavailable: 0`, `maxSurge: 1`이고 `cloudflared`는 SIGTERM에 진행 중 요청을 끝낸다. `terminationGracePeriodSeconds: 60`.
- 응답: Tunnel 상태 조회에 connector 2개.
- 오류: 자격 증명이 틀리면 Pod가 `CrashLoopBackOff`이고 readiness가 실패한다. 두 replica가 모두 내려가면 Cloudflare가 530을 주고 점검 Worker가 받는다.
- 노드에는 `cloudflared`를 설치하지 않는다(`bootstrap/node/setup.sh`에 없다).

#### 4.3.3 ingress 규칙 (FR-15)

- 경로: 운영자가 SOPS 파일을 `sops` 명령으로 고쳐 `main`에 넣는다 → Argo CD sync → `cloudflared` Pod가 설정 변경을 보고 재시작한다(Secret 이름에 kustomize가 내용 해시를 붙여 Deployment의 참조가 바뀌고 rollout이 돈다). (2026-11-30 변경. 이전에는 "Secret 해시 annotation으로 rollout"이었다. 12.1)
- 처리: Cloudflare 대시보드의 public hostname은 쓰지 않는다(locally managed Tunnel). 새 hostname의 DNS 레코드(Tunnel로 가는 CNAME)는 운영자가 `cloudflared tunnel route dns`로 한 번 만든다. 레코드 이름과 tunnel ID는 레포에 없다.
- 오류: 규칙에 없는 hostname은 404다.

#### 4.3.4 HTTPRoute (FR-16)

- 경로: HTTPRoute는 `projects/<project>/route-hostnames.sops.yaml` 파일 하나이고 `hostnames` 칸만 SOPS로 암호화한다. 프로젝트의 `manifests/` kustomization이 KSOPS generator로 그 파일을 풀어 적용한다. `values.yaml`의 `route`는 그 HTTPRoute의 backend Service와 port, `accessLog`, `l7Flow`를 적는다. (2026-11-30 변경. 이전에는 "`route` 부분을 `charts/project`가 HTTPRoute로 렌더링한다"였다. 12.1)

```yaml
route:
  service: <Service 이름>
  port: 3000
  hostnamesFile: route-hostnames.sops.yaml   # SOPS로 암호화. 평문 hostname 금지
  accessLog: false                            # FR-17, cluster 전체 끔 (false만 허용, 12.1)
  l7Flow: false                               # FR-18, 기본 끔 (12.2)
```

- 오류: 다른 namespace의 route와 hostname이 겹치면 Gateway API 규칙상 먼저 만든 route가 이긴다. CI가 hostname 중복을 검사하지 않으므로(암호화돼 있다) 운영자가 프로젝트를 더할 때 확인한다.

#### 4.3.5 요청 기록 끄기 (FR-17, FR-18)

- access log: Cilium 1.20.5 Gateway Envoy의 access log 전송은 `bootstrap/cilium/values.yaml`의 `envoy.log.accessLogEnabled: false`로 cluster 전체에서 끈다(2026-11-30 변경. 이전에는 "route별로 끄는 방법이 Cilium에 있는지 3.3에서 확인한다. 없으면 Envoy Gateway로 바꾸는 안을 본다"였다. 3.3, 12.1). `values.schema.json`은 `route.accessLog: false`만 허용해 `true`가 조용히 무시되지 않게 막는다.
- L7 flow: Hubble의 L7 HTTP 관측은 CiliumNetworkPolicy에 L7 규칙이 있는 Pod에서만 생긴다. 기본 차단 정책이 표준 NetworkPolicy라 L7 flow가 생기지 않는다. `envoy.log.accessLogEnabled: false` 상태에서도 `l7Flow: true` 프로젝트의 L7 규칙 CiliumNetworkPolicy는 Hubble HTTP flow를 정상 기록한다(3.3 실측).
- 기본값은 끔이다 (SRS 7.2 안을 따른다. 12.2).

#### 4.3.6 zone 기본값 (FR-19)

- 경로: `cloudflare/zone.yaml`이 원하는 값이고, `tools/zone-check`가 Cloudflare API로 zone 설정을 읽어 차이를 낸다. CI는 매일 한 번과 `cloudflare/` 변경 때 돈다. 적용은 운영자가 대시보드에서 한다(Terraform을 두지 않는다, 12.1).
- 기본값 목록:

| 설정 | 값 | 이유 |
| --- | --- | --- |
| Always Use HTTPS | 켬 | HTTP 요청을 HTTPS로 올린다 (kibotos-blog `9-deploy.md:59`) |
| Browser Cache TTL | Respect Existing Headers | 12.1 |
| Bot Fight Mode | 끔 | edge가 `__cf_bm` 쿠키를 붙인다 (kibotos-blog `sip/3-installation.md:30`) |
| Email Obfuscation | 끔 | HTML을 바꾸고 script를 넣는다 (같은 줄) |
| Rocket Loader | 끔 | script 실행 순서를 바꾼다 (같은 줄) |
| Automatic HTTPS Rewrites | 끔 | HTML을 바꾼다 (같은 줄) |
| 관리형 robots.txt, AI 봇 차단 | 끔 | 프로젝트의 robots.txt를 덮는다 (같은 줄) |

- API 자리: Always Use HTTPS, Browser Cache TTL, Email Obfuscation, Rocket Loader, Automatic HTTPS Rewrites는 `GET /zones/{zone_id}/settings`의 `always_use_https`, `browser_cache_ttl`(0이 Respect Existing Headers), `email_obfuscation`, `rocket_loader`, `automatic_https_rewrites`이고, Bot Fight Mode와 관리형 robots.txt, AI 봇 차단은 `GET /zones/{zone_id}/bot_management`의 `fight_mode`, `is_robots_txt_managed`, `ai_bots_protection`(`disabled`)이다. `cloudflare/zone.yaml`이 이 이름 그대로 두 절(`settings`, `bot_management`)로 적는다. 필드 이름은 Cloudflare API 문서를 보고 정했고 실제 zone 응답으로는 아직 안 맞춰 봤다(SIP 3.7의 5) (2026-11-30 구현하며 추가)
- 대상 zone: 이 cluster가 방문자 요청을 받는 프로젝트 hostname이 있는 zone만이다. 지금은 블로그 zone 하나이고, 프로젝트가 다른 zone으로 cluster에 올라오면(SIP 3.10) 그 zone을 더하기 전에 이 표가 그 프로젝트에도 맞는지 다시 본다. control plane endpoint DNS 레코드만 있는 zone은 대상이 아니다(DNS only라 이 설정이 닿지 않는다). zone ID는 `CLOUDFLARE_ZONE_ID`에 쉼표로 나열한다 (10절, 12.1, 2026-11-30 추가)
- 프로젝트가 꼭 필요한 값은 workload contract에 적고, 이 표와 부딪치면 이 레포에서 다시 정한다.
- 입력: Cloudflare API token(zone 읽기 권한)과 zone ID. 둘 다 GitHub Actions secret이다 (10절).
- 오류: 차이가 있으면 CI가 실패하고 차이 목록을 낸다.

#### 4.3.7 시퀀스

cache에 없는 방문 요청 (UC-1).

```mermaid
sequenceDiagram
  participant V as 방문자
  participant E as Cloudflare edge
  participant W as 점검 Worker
  participant C as cloudflared
  participant G as Gateway
  participant P as 프로젝트 Pod
  V->>E: GET https://<hostname>/path
  E->>W: route <hostname>/*
  W->>E: fetch(request)
  E->>C: Tunnel 연결로 요청
  C->>G: HTTP, Host 그대로
  G->>P: HTTPRoute → Service → Pod
  P-->>G: 200
  G-->>C: 200
  C-->>E: 200
  E-->>W: 200
  W-->>V: 200 (그대로)
```
