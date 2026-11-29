# seren-infra 요구사항 명세서 (SRS)

작성일 2026-11-29. seren-infra Kubernetes cluster가 workload 프로젝트(kibotos-blog, Stairno)와 운영자에게 해야 하는 일을 적는다: cluster와 노드, 프로젝트 격리, 방문자 경로, 공용 점검 Worker, GitOps, monitoring, 백업, 운영 접근. kibotos-blog에서 옮긴 요구사항은 이 레포의 새 번호를 받고 원래 ID를 한 줄로 남긴다. 요구사항에는 ID가 붙고, 테스트 이름과 PR 본문이 그 ID를 적는다. 이 문서가 확정되면 SDD로 넘어간다.

Google Docs: https://docs.google.com/document/d/1nPV8rzFeuULTaM9shlBd0Cha8CgZ7akYndyVVLclJdM/edit

| 파일 | 내용 | ID |
| --- | --- | --- |
| [1-overview.md](1-overview.md) | 개요 | |
| [2-domain.md](2-domain.md) | 도메인 요구사항 | DR-1 ~ DR-10 |
| [3-functional/](3-functional/README.md) | 기능 요구사항 | FR-1 ~ FR-51 |
| [4-nonfunctional.md](4-nonfunctional.md) | 비기능 요구사항 | NFR-1 ~ NFR-18 |
| [5-use-cases.md](5-use-cases.md) | 사용사례 | UC-1 ~ UC-9 |
| [6-interfaces.md](6-interfaces.md) | 외부 인터페이스 | |
| [7-decisions.md](7-decisions.md) | 확정과 미결 | |
