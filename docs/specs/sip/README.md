# seren-infra 설치 계획서 (SIP)

작성일 2026-11-30. kubeadm cluster(Google Cloud 서울 control plane VM 1대와 worker node들), 그 위의 platform 구성 요소(Cilium, Argo CD, SOPS + age, `cloudflared`, Gateway, monitoring, Velero, 콘텐츠 백업), Cloudflare의 점검 Worker와 zone 설정을 각 환경에 올리고 거기서 동작을 확인하는 방법을 적는다. 설치 순서는 SPMP 3의 구현 순서이고, 각 부품이 무엇을 하는지는 SDD 4, 실제 환경에서 돌리는 확인의 내용과 통과 기준은 STP 8이 원본이다. 이 문서는 그 순서에 운영자가 하는 일과 확인 시점을 붙인다. 구현 전에 쓴 계획이라 상태 칸은 이미 끝낸 몇 행(스파이크 정리, homelab 기본 설정 일부, tailnet)을 빼면 "안 함"이고, 설치하면서 날짜를 채운다. cluster를 세워야 잴 수 있는 값(4절의 결과, 5절의 호환 확인)은 비워 두고 언제 재는지만 적는다. 이 문서와 SMP가 확정되면 구현(SPMP 3의 3 구현)으로 넘어간다.

Google Docs: https://docs.google.com/document/d/1kl7p4QIgMbx7XdvVhgg25ouxbC_pZ776WCDGXSY63T0/edit

| 파일 | 내용 | ID |
| --- | --- | --- |
| [1-environments.md](1-environments.md) | 환경 | DR-2, DR-5, FR-2 ~ FR-4, FR-38, NFR-5 |
| [2-deployment.md](2-deployment.md) | 배포 절차 | DR-1, FR-19, FR-28, FR-29, FR-31, FR-32, FR-34, NFR-10 |
| [3-installation.md](3-installation.md) | 설치 절차 | DR-2, FR-1 ~ FR-4, FR-13 ~ FR-15, FR-19 ~ FR-21, FR-27, FR-30, FR-38, FR-43, FR-45, FR-47, FR-48, FR-50, FR-51, FR-53, NFR-5, NFR-14, NFR-16, UC-4 |
| [4-installation-test.md](4-installation-test.md) | 설치 테스트 | FR-45, FR-48, FR-49, NFR-1, NFR-2, NFR-15, UC-2 |
| [5-compatibility.md](5-compatibility.md) | 호환 확인 기록 | FR-17, NFR-13, NFR-14 |
