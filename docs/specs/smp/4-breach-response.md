## 4. 개인정보 유출 사고 대응

이 cluster 자체는 방문자 개인정보를 모으지 않는다. Gateway 요청 기록과 Hubble L7 flow는 기본으로 꺼져 있고(FR-17, FR-18), metric label에 방문자 IP, 경로, User-Agent를 넣지 않는다 (SDD 9). 이 레포가 다루는 개인정보는 alert를 받는 운영자 메일 주소(SOPS)뿐이다. 다만 프로젝트가 개인정보를 가지면(계정이나 DB가 있는 프로젝트) 그 데이터가 이 cluster의 PV와 Velero 백업 bucket에 들어온다.

그래서 역할을 나눈다. 정보주체 통지와 기관 신고, 무엇이 얼마나 새었는지의 판단은 그 개인정보를 가진 프로젝트의 SMP가 맡는다. 이 문서는 인프라 쪽에서 막고, 시크릿을 바꾸고, 어디까지 닿았는지 사실을 모아 그 프로젝트에 넘기는 일을 맡는다.

1. 차단: 새는 길을 먼저 끊는다. 공개 경로면 그 프로젝트 workload를 replica 0으로 줄인다(점검 Worker가 점검 화면을 낸다, FR-22). Tunnel 자체가 의심되면 Tunnel ingress에서 그 hostname을 빼는 PR을 머지하거나, 급하면 Worker route는 두고 DNS 레코드를 지운다. 노드가 의심되면 tailnet에서 그 기기를 지우고 `kubectl cordon`, `drain`. bucket이 의심되면 Velero service account key를 콘솔에서 바로 지운다. 무엇을 언제 끊었는지 시각을 적는다.
2. 시크릿 교체: 닿았을 수 있는 시크릿을 SMP 1.3의 표대로 바꾼다. age 키가 새었으면 그 표의 첫 행대로 모든 시크릿을 바꾼다. 교체 전 값은 git 이력에 남으므로 지우는 것으로 끝내지 않는다 (SDD 9).
3. 범위 확인: 그 프로젝트 namespace의 Pod와 Secret, 그 프로젝트 PV가 든 Velero 백업 목록과 날짜, bucket과 Drive 접근 기록(Cloud Storage 데이터 접근 감사 로그는 기본으로 꺼져 있어 없을 수 있다), Tailscale 관리 화면의 기기와 접속 기록, GitHub 레포의 deploy key와 Actions 실행 기록, Cloudflare 감사 로그를 본다. kube-apiserver audit log는 두지 않아 cluster 안 API 호출 기록은 없다 (SDD 9). 확인한 것과 확인할 수 없던 것을 같이 적는다.
4. 72시간 안에 신고·통지: 개인정보 보호법의 유출 신고와 통지(알게 된 때부터 72시간 안)는 그 개인정보를 가진 프로젝트가 그 프로젝트 SMP대로 한다. 이 레포는 3의 사실을 그 시간 안에 그 프로젝트에 넘긴다. 신고 대상과 기한은 그때 법령 원문으로 다시 본다. 운영자 메일 주소만 새었으면 신고 대상이 아니고 2만 한다.
5. 보고: 무엇이 언제부터 언제까지 열려 있었는지, 차단 시각, 바꾼 시크릿, 닿은 데이터의 종류와 범위를 그 프로젝트와 개발자에게 보고한다. hostname, IP 주소, 계정 ID는 이 레포에 쓰지 않는다 (DR-2).
6. 기록: 원인이 이 레포의 설정이면 고친 뒤 SDD 12.1에 날짜 항목(무엇이 열려 있었고 무엇으로 막았는지)을 단다. 고치기 전의 보안 구멍은 public 레포에 적지 않고 GitHub private security advisory에 둔다.
