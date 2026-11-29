## 7. 확정과 미결

요구사항 수준의 정책을 적는다. 범위, 비용, 진행 방식은 SPMP 확정 사항과 미결에, 기술 선택의 근거는 SDD 설계 근거에 적는다. kibotos-blog SRS 7.1의 결정을 그대로 옮긴 항목은 끝에 "(kibotos-blog SRS 7.1:n에서 옮김)"을 단다. kibotos-blog 요구사항을 다시 쓰거나 나눈 항목은 그 ID를 본문에 적는다. kibotos-blog 쪽 원문은 그 레포 `main` 301a0e7 기준이다.

### 7.1 확정

- 2026-11-29: homelab 노드가 있는 사이트의 공유기에 들어오는 포트를 열지 않는다 (NFR-1). 버린 것: 포트 포워딩 (사이트의 공인 주소가 드러나고 공격 면이 생긴다). 여는 방식은 Cloudflare Tunnel이다 (SPMP 8.1 구조 결정). 이유: 보안. (Claude 결정, 개발자 위임) (kibotos-blog SRS 7.1:26에서 옮김. 그쪽은 집 한 곳이었고, 노드가 여러 사이트에 생길 수 있어 모든 사이트로 넓혔다. 출처 표시는 그쪽 원문 그대로다)
- 2026-11-29: kube-apiserver는 인터넷에 내지 않고 Tailscale로만 닿는다 (NFR-2, FR-48). 버린 것: apiserver를 공인 주소에 내고 접속 주소로 제한하기 (운영자 노트북의 주소가 장소마다 바뀌고, 열린 6443이 인터넷 스캔 대상이 된다). 이유: 보안, 유지보수성. (개발자 결정)
- 2026-11-29: 노드 SSH도 Tailscale로만 닿게 해, Google Cloud와 AWS 노드의 공인 주소에 열린 포트를 두지 않는다 (NFR-2, FR-49). 버린 것: SSH만 공인 주소에 열기 (Tailscale이 끊겼을 때의 비상 길이 되지만 열린 22가 스캔 대상이 되고, Google Cloud 직렬 콘솔이 비상 길을 대신한다). 이유: 보안. (Claude Opus 5.5 제안, 협의 전)
- 2026-11-29: kibotos-blog의 노드 요구사항은 같은 목적의 Kubernetes 요구사항으로 다시 쓴다. kibotos-blog FR-239 → FR-3, kibotos-blog FR-240 → FR-5, kibotos-blog FR-238 → FR-32, kibotos-blog FR-241 → FR-33, kibotos-blog NFR-36 → NFR-7, kibotos-blog NFR-38 → NFR-8. kibotos-blog NFR-37(모든 노드가 같은 release)은 Deployment rollout이 끝나면 저절로 성립해 따로 두지 않고 FR-32의 검증에 넣었다. kibotos-blog NFR-26(Google Cloud 노드가 없는 달 0원)은 무료 플랜 부분만 NFR-15로 옮기고, Google Cloud 부분은 늘 켜진 control plane 때문에 성립하지 않아 NFR-16(budget alert)으로 바꿨다. 버린 것: 블로그 전용 노드 명령의 요구사항을 그대로 옮기기 (노드를 붙이고 빼는 일과 배포가 kubeadm, Kubernetes, Argo CD의 일로 바뀌었다. SPMP 8.1 구조 결정), 옮기지 않고 지우기 (노드를 붙이고 뺄 때 요청이 실패하지 않아야 한다는 목적은 남는다). 이유: 유지보수성(목적이 같은 요구사항을 두 레포가 따로 들지 않는다), 테스트 용이성. (Claude Opus 5.5 제안, 협의 전)
- 2026-11-29: 점검 화면의 방문자 규칙(문구, 언어, 상태 코드, 응답 시간)은 각 프로젝트 SRS가 정하고, 이 문서는 공용 점검 Worker가 프로젝트 설정을 받아 동작하는 방식만 정한다 (3.4). 경계는 SPMP 8.1에 있다. 버린 것: kibotos-blog FR-232 ~ kibotos-blog FR-237, kibotos-blog FR-248, kibotos-blog NFR-33을 이 레포로 옮기기 (Stairno가 오면 프로젝트마다 화면 규칙이 달라지고, 그 규칙의 주인은 프로젝트다). 이유: 확장성, 유지보수성. (Claude Opus 5.5 결정, 개발자 위임)
- 2026-11-29: Gateway access log와 Hubble L7 flow 기록은 프로젝트가 자기 route와 namespace에서 끌 수 있다 (FR-17, FR-18). kibotos-blog DR-12("요청 단위 기록 없음")가 cluster에서도 지켜지게 하려는 것이다. 버린 것: cluster 전체에서 늘 끄기 (Stairno처럼 요청 기록이 필요한 프로젝트가 생길 수 있고, 운영자가 장애를 볼 길이 줄어든다), 늘 켜기 (kibotos-blog DR-12를 어긴다). 기본값은 7.2. 이유: 확장성(프로젝트마다 다른 개인정보 정책을 받는다). (Claude Opus 5.5 제안, 협의 전)
- 2026-11-29: worker node가 한 대인 동안 NFR-7과 NFR-8은 확인하지 않는다. 두 번째 worker node를 붙인 뒤 확인한다. 버린 것: 시험 동안만 control plane taint를 풀어 노드 둘로 시험하기 (control plane에 workload를 올리지 않는다는 결정과 어긋나고, 4 GB에서 apiserver·etcd와 메모리를 다툰다. SPMP 8.1), 시험용 VM을 잠깐 붙이기 (가능하지만 사이트가 다른 노드 사이의 지연까지 섞여 homelab 두 대일 때의 값이 아니다). 이유: 비용, 테스트 용이성(잴 값이 실제 구성의 값이어야 한다). (Claude Opus 5.5 제안, 협의 전)

### 7.2 미결

- NFR-8의 60초: 노드가 끊긴 뒤 Kubernetes가 그 노드의 Pod를 Service에서 빼기까지의 시간(node 상태 판정 기본 40초)에 여유를 둔 잠정값이다. 지금 안 정하는 이유: worker node가 한 대라 잴 수 없다. 다시 정하는 신호: 두 번째 worker node를 붙이고 첫 측정을 했을 때. 줄여야 하면 kube-controller-manager의 판정 시간을 줄이는 안을 SDD에서 본다. (Claude Opus 5.5 제안, 협의 전)
- NFR-10과 NFR-11의 5분: NFR-10은 Argo CD가 레포를 보는 기본 주기 3분에 sync 시간을 더한 값, NFR-11은 Alertmanager 묶음 대기와 전송 시간을 더한 값으로 잡은 잠정값이다. 지금 안 정하는 이유: 아직 안 쟀다. 다시 정하는 신호: cluster를 세우고 첫 측정을 했을 때. NFR-10을 줄이려면 GitHub webhook을 SDD에서 본다. (Claude Opus 5.5 제안, 협의 전)
- NFR-12의 80%: control plane memory 사용률 기준이다. 4 GB에서 시작해 monitoring까지 올린 뒤 재고 모자라면 machine type을 올린다는 결정(SPMP 8.1)의 "모자라면"을 숫자로 둔 잠정값이다. 지금 안 정하는 이유: Argo CD, Cilium, apiserver의 실제 memory를 안 쟀다. 다시 정하는 신호: 첫 workload를 올리고 7일을 잰 뒤. (Claude Opus 5.5 제안, 협의 전)
- access log와 L7 flow 기록의 기본값(FR-17, FR-18): 프로젝트가 아무것도 적지 않았을 때 켤지 끌지 정하지 않았다. 안은 "끔"이다. 개인정보를 덜 남기는 쪽이 기본이 되고, 필요한 프로젝트가 켠다. 지금 안 정하는 이유: Stairno가 요청 기록을 어디까지 쓸지 아직 모른다. 다시 정하는 신호: SDD에서 Gateway와 Hubble 설정을 쓸 때. (Claude Opus 5.5 제안, 협의 전)
- etcd snapshot 백업: Velero는 Kubernetes resource를 백업하고 etcd 자체를 담지 않는다. 지금은 레포와 Velero 백업으로 cluster를 다시 세우는 것(NFR-17)을 복구 길로 두고, etcd snapshot은 요구사항에 넣지 않았다. 지금 안 정하는 이유: GitOps로 대부분이 레포에서 다시 생기고, snapshot을 어디에 둘지(Cloud Storage bucket을 같이 쓸지)는 SDD 백업 설계의 일이다. 다시 정하는 신호: SDD 백업 설계, 또는 NFR-17의 첫 측정에서 개발자가 받아들이기 어려운 시간이 나올 때. (Claude Opus 5.5 제안, 협의 전)
