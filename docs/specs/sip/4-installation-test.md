## 4. 설치 테스트

같은 확인을 두 번 적지 않는다. 실제 환경에서 도는 확인의 하는 일과 통과 기준은 STP 8의 리허설 표(순서 번호)와 STP 5의 종단 테스트에 있고, 결과(날짜, 잰 값)는 STP 9 인수 체크리스트에 적는다. 여기에는 언제 어느 확인을 도는지와, 리허설 표에 없는 설치 확인만 적는다. 아직 cluster가 없어 전부 비어 있다.

### 4.1 control plane VM을 만든 직후

- ☐ SDD 3의 스파이크 셋(etcd fsync, Tailscale 지연·MTU, Cilium Gateway)을 돌렸고 결과를 SDD 3에 적었다 (3.2의 6, SDD 3 머리말) (2026-11-30 추가: SDD 3.1의 1·2단계 `fio`만 끝났고, 3.1의 3단계와 3.2·3.3은 미완).
- ☑ VM의 VPC firewall rule에 `0.0.0.0/0` 허용 ingress가 없다. 직렬 콘솔로 VM에 들어갈 수 있다 (3.2의 5). 포트 스캔 자체는 4.2의 STP 8 순서 1이다. 2026-11-30: 3.2의 8 임시 rule을 지운 뒤 방화벽 목록에 남은 ingress는 `default-allow-internal`(VPC 내부 대역) 하나다. 개발자가 VM 로컬 계정 비밀번호를 직접 정해 암호 관리자에 두고 직렬 콘솔로 로그인했다(개발자 "로그인했어"). VM journal에 ttyS0 로그인과 login session 열림이 있고 `who`에 ttyS0 세션이 보였다(tailnet SSH로 읽음). SSH 비밀번호 로그인은 꺼져 있다(`sshd -T`의 `passwordauthentication no`).

### 4.2 첫 설치가 끝난 뒤 (구현 순서 1 ~ 5)

- ☐ 구현 순서 묶음 하나가 끝날 때마다 `npm run test:cluster:live`가 통과한다 (STP 5).
- ☐ STP 8 순서 1 ~ 11, 13 ~ 17, 19를 돈다. 12와 18은 4.4에서 돈다. 13은 SDD 3.3 스파이크 뒤다 (2026-11-30 추가: 순서 2·4·5, Velero PV 복구 13초·16초, NFR-19 0.62~0.92초, FR-17·18 실측은 끝났고 전체 결과는 STP 9).
- ☐ 포트: STP 8 순서 1을 돌려 SDD 12.2의 "모든 사이트의 공인 주소 포트 스캔"을 닫는다. 밖에서 들어오는 길은 Tunnel(방문자)과 Tailscale(운영자) 둘뿐이고, kube-apiserver는 Tailscale 밖에 열려 있지 않다(순서 1, 14). 주소는 어디에도 적지 않는다 (NFR-1, NFR-2, FR-48, FR-49) (2026-11-29 kibotos-blog SIP 4.1:9에서 옮김. loopback 바인딩 확인은 버렸다. 프로세스가 노드가 아니라 Pod 안에서 돈다)
- ☐ 재부팅: homelab worker를 재부팅한 뒤 손대지 않고 노드가 `Ready`로 돌아오고, 그 노드에 있던 Pod가 다시 `Ready`이고, 시험 hostname이 200이다. control plane VM 재부팅은 STP 8 순서 10이 본다 (kibotos-blog SIP 4.1:8의 cluster판)
- ☐ 노드 설치물: 모든 노드의 systemd unit과 패키지 목록에 `cloudflared`, Node.js, nginx, rclone이 없다 (1.2).
- ☐ 콘텐츠 백업 되살리기: Drive의 `current/`를 빈 폴더로 한 번 받아 파일 수가 콘텐츠 폴더와 같고, 블로그의 콘텐츠 검사가 통과한다 (FR-45) (2026-11-29 kibotos-blog SIP 3.4:50에서 옮김) (2026-11-30 추가: 첫 백업 `content-backup-first` 9m53s·35.641 MiB·209 posts와 Drive `current/` 808/808 대조는 끝났고, 빈 폴더 되살리기와 콘텐츠 검사는 미완).
- ☑ zone 설정이 `cloudflare/zone.yaml`과 같다(CI `zone` 차이 0건, 3.7의 5, STP 8 순서 5) (2026-11-30 추가: PR #39에서 차이 4건을 0건으로 맞췄고 이후 PR #82·#100·#102·#104 CI `zone` job 모두 0건 통과).
- ☐ 블로그 전환 7일 뒤 Cloudflare Workers 하루 요청 수의 7일 최댓값을 STP 8 순서 15에 적는다. 한도(하루 10만 건, zone 전체 합)의 절반을 넘으면 SDD 12.2의 "공용 Worker의 하루 요청 수"를 다시 정한다 (NFR-15) (2026-11-29 kibotos-blog SIP 2.5:70에서 옮김. 한도를 블로그와 Stairno가 나눠 쓴다)
- ☐ STP 9의 항목이 전부 `☑`이거나, 구현 순서 6을 기다린다고 적혀 있다.

### 4.3 릴리스마다

- ☐ PR의 필수 check 여섯이 통과했다 (STP 7.2).
- ☐ 머지 뒤 5분 안에 모든 Application이 `Synced`, `Healthy`다. `OutOfSync`가 남으면 2.1을 따른다.
- ☐ Kubernetes, Cilium, Argo CD 버전을 올린 release면 `npm run test:cluster:live`를 돈다 (STP 5). 업그레이드 절차는 SMP 1.1.
- ☐ Tunnel, 점검 Worker, Image Updater, 백업 경로를 바꾼 release면 STP 8에서 그 경로의 순서를 다시 돈다 (STP 8 머리말). 그 경로는 순서 2(Tunnel), 3(Image Updater), 4(Worker), 8(백업)이다.
- ☐ 프로젝트를 더했으면 3.10의 순서가 다 끝났고, 그 hostname이 `HOSTNAME_DENYLIST`에 있다.

### 4.4 노드를 붙인 뒤

- ☐ STP 5.3의 UC-2가 통과한다(STP 5.2의 `fr-3-fr-4`와 STP 5.1).
- ☐ cloud worker면 3.11의 4 ~ 5(STP 8 순서 12, 순서 1 다시).
- ☐ worker가 둘 이상이 되면 STP 8 순서 18. 그 뒤 `fr-13`이 건너뛰지 않고 돈다 (STP 5.1).
