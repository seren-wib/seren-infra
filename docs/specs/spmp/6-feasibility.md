## 6. 타당성 분석

- 기술: kubeadm, Cilium, Argo CD, SOPS, Velero는 upstream이 문서화한 구성이고, 방문자 경로(Cloudflare Tunnel, 공유기 포트 없음)와 점검 Worker는 kibotos-blog 스파이크에서 무료 플랜으로 돌려 봤다. 새로운 위험은 Tailscale 위에서 control plane과 worker를 잇는 것(지연, MTU)과 etcd 디스크 지연 둘이고, 설계 전에 스파이크로 확인한다 (5.2). 첫 worker node(노트북)는 Ryzen 5 3500U, RAM 17 GiB(OS 인식), SSD 238.5 GB다(2026-11-28 실측. 부하는 아직 안 쟀다). control plane은 kubeadm 최소 사양(2 vCPU, RAM 2 GB)을 넘는 e2-medium으로 시작한다.
- 경제: 고정으로 드는 돈은 control plane 월 약 38.93달러와 나가는 트래픽이다(4.1 추정). 무료 몫 10달러를 넘는 금액은 추가 지출로 받아들였다 (8.1). 체험 크레딧이 남은 2027-02-28까지는 크레딧에서 나가고, 그 뒤에도 control plane을 계속 둬 같은 금액을 낸다 (8.1). homelab 전기 요금은 안 쟀다. Tailscale, Cloudflare, GitHub는 무료 플랜 안이다.
- 법적: 쓰는 구성 요소는 오픈 소스 라이선스(Apache-2.0 등)이고, 이 레포는 자기 설정만 담는다. 가정 회선 약관의 서버 운영 조항은 확인 전이다. 개인 데이터는 workload가 다루고, 이 레포는 그 값을 담지 않는다. 법률 자문을 받은 것은 아니다.
- 운영: 운영자 혼자 Tailscale 원격 접속으로 다룬다. homelab 노드가 꺼지면 사람이 직접 켜야 하므로 그동안은 점검 화면이 방문자에게 나가고, 다른 노드가 있으면 scheduler가 Pod를 옮긴다. 모든 설정이 레포에 있어 cluster를 새로 세울 때 Argo CD와 Velero로 되살린다.
- 일정: 마감이 없어 일정 압박은 없다. 옛 블로그가 지금 배포에서 그대로 돌고 있고 새 블로그는 kibotos-blog에서 구현 전이므로, 구현 순서 1 ~ 4(3절)가 끝나고 설치 테스트가 통과하기 전에는 블로그를 옮기지 않는다.
