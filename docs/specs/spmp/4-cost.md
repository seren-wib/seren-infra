## 4. 비용 산정

### 4.1 외부 비용

Google Cloud 단가는 2026-11-29에 Google Cloud SKU 목록(https://cloud.google.com/skus, USD, on-demand)에서 asia-northeast3 행을 읽은 값이다. 월 금액은 한 달 730시간으로 곱한 계산값이고 청구서로 확인한 값이 아니다. Google Cloud 지출에서 달마다 10달러는 크레딧으로 무료인 몫이고 지출 한도가 아니다. 그것을 넘는 금액은 추가 지출로 적는다 (8.1).

| 항목 | 비용 | 비고 |
| --- | --- | --- |
| control plane VM (e2-medium, 2 vCPU 공유 코어, 4 GB) | 월 31.38달러 (시간당 0.04298달러) | E2 Instance Core 시간당 0.02802642달러 × 1 + E2 Instance Ram GiB 시간당 0.00373911달러 × 4. e2-medium은 vCPU 1개 몫으로 청구된다. 제3자 집계(gcloud-compute.com e2-medium, asia-northeast3 시간당 0.043달러, 월 31.38달러)와 같다 |
| control plane 부팅 디스크 | GiB당 월 0.13달러 (Balanced PD), 0.052달러 (Standard PD) | 크기와 종류는 SDD에서 정한다. 30 GiB Balanced면 월 3.90달러다(계산값). etcd가 디스크 지연에 민감해 Standard PD는 스파이크로 확인한 뒤에만 고른다 (5.2) |
| control plane 외부 IPv4 주소 | 월 3.65달러 (시간당 0.005달러) | External IP Charge on a Standard VM. 고정 주소로 예약만 해 두고 안 쓰면 다른 SKU(Static Ip Charge)로 청구된다. 외부 주소가 필요한지(Tailscale 연결, 패키지 받기)는 SDD에서 정한다 |
| control plane에서 나가는 트래픽 | GiB당 0.19달러 (서울 → 한국, 월 1,024 GiB까지) | Network Internet Data Transfer Out from Seoul to South Korea. homelab 노드와 주고받는 apiserver·kubelet·Cilium 트래픽이 Tailscale을 거쳐 인터넷으로 나간다. 양은 안 쟀다. cluster를 띄우고 1주 뒤 청구 보고서로 잰다 |
| control plane 합계 (추정) | 월 38.93달러 + 나가는 트래픽 | VM 31.38 + 30 GiB Balanced 3.90 + 외부 주소 3.65. 무료 몫 10달러를 빼면 추가 지출은 월 28.93달러 + 트래픽이다. 체험 크레딧이 남은 동안(만료 2027-02-28, 콘솔 표시)은 크레딧에서 나가고, 그 뒤에는 유료 계정에서 나간다 (8.1) |
| Google Cloud worker VM | 미정 | 붙일 때 정한다 (8.2). 참고 단가(VM만, 디스크·주소 별도): e2-small(공유 코어 0.5 vCPU 과금, 2 GB) 월 약 15.69달러(계산값, 2026-11-30 추가. 20 GiB Balanced 2.60달러와 외부 주소 3.65달러를 더하면 21.94달러), e2-medium 월 31.38달러, e2-standard-2(2 vCPU, 8 GB) 월 62.75달러(0.02802642 × 2 + 0.00373911 × 8 = 시간당 0.08597달러, 계산값) |
| AWS EC2 worker node | 미정 (크레딧에서 낼 예정) | AWS 크레딧은 2026-11-30 기준 119.33달러(사용분 반영 예상 117.70달러)이고, 무료 플랜 기간은 2027-04-26까지다(3의 외부 선행 조건). (2026-11-30 변경. 이전에는 잔액과 만료일이 "확인 전"이었다) instance 크기와 region을 정하지 않아 시간당 단가와 outbound data transfer 단가를 아직 안 쟀다. homelab·control plane과 주고받는 Tailscale 트래픽도 EC2 outbound data transfer로 청구된다. region을 정할 때 AWS 요금표에서 재서 적는다 (8.2) |
| Cloud Storage bucket (Velero) | GiB당 월 0.023달러 | Standard Storage Seoul. 쓰기·목록 작업(Class A)은 월 5,000건까지 무료, 그 뒤 1,000건당 0.005달러. 읽기 작업(Class B)은 월 50,000건까지 무료, 그 뒤 1,000건당 0.0004달러. 백업 크기는 안 쟀다 |
| 시험용 e2-micro VM (kibotos-blog) | 안 잼 | kibotos-blog Google Cloud 프로젝트와 함께 2026-11-29에 지웠다. 띄워 둔 동안의 하루 청구액은 2026-11-30 이후 청구 보고서에서 본다 |
| Tailscale | 0원 | Personal 플랜: 사용자 6명, 사용자 기기 무제한, tag를 단 리소스(서버, subnet router 같은 것) 50개 포함, 넘으면 하나에 달마다 1달러 (https://tailscale.com/pricing, 2026-11-29 읽음). cluster 노드는 서버라 tag 리소스로 센다. 같은 페이지에 tag 리소스 한도는 아직 강제하지 않는다고 적혀 있다 |
| Google Cloud Monitoring uptime check와 메일 alert | 0원 (무료 한도 안) | (2026-11-30 추가, 같은 날 변경. 이전에는 "확인 전, 가격 페이지를 읽지 못했다"였다) uptime check 실행은 확인하는 지역마다 한 번으로 센다(세 지역에서 돌면 세 번). 가격의 지역은 checker 위치 하나다: 콘솔의 `USA`는 `USA_OREGON`, `USA_IOWA`, `USA_VIRGINIA` 셋이라 세 번, `ASIA_PACIFIC`은 한 번이다(Google Cloud 문서 "uptime-checks"). Google Cloud 프로젝트마다 월 100만 회까지 무료이고, 넘으면 1,000회당 0.30달러다. alert policy 요금은 2027-09-01보다 이르지 않게 시작하고, uptime metric을 쓰는 alert policy에는 붙지 않는다. 출처: https://cloud.google.com/products/observability/pricing ("Execution of Monitoring uptime checks", "Pricing for alerting", 2026-11-30 읽음). checker는 check마다 최소 셋이다(Google Cloud 문서 "uptime-checks"). 계산값: SDD 4.6.5 구성(5분 간격, checker 넷)이면 check 하나에 30일 8,640 × 4 = 34,560회다. 프로젝트 둘(블로그, Stairno)이면 69,120회로 한도의 6.9%다. 가장 촘촘하게(1분 간격, 지역 전체 checker 여섯) 잡아도 check 하나에 259,200회라 셋까지 한도 안이다. 허용되는 간격 값은 문서에서 확인하지 못했다(문서 예시는 5분) |
| Cloudflare Tunnel, zone 설정 | 0원 | 무료 플랜. kibotos-blog 스파이크에서 무료 플랜으로 돌렸다 |
| Cloudflare Workers (점검 화면) | 무료 플랜을 목표로 한다 | 무료 한도는 하루 요청 10만 건이고 zone 전체 합이다(블로그 + Stairno). 하루 요청 수는 안 쟀다. 하루 요청 수를 7일 재서 한도의 절반을 넘으면 다시 정한다 (5.2) |
| GitHub (레포, Actions, GHCR) | 0원 | public 레포와 public package |
| Google Drive (콘텐츠 백업 대상) | 0원 추가 목표 | 용량은 kibotos-blog 몫이다 (kibotos-blog SPMP 4) |
| homelab 하드웨어 | 0원 (가지고 있던 노트북) | 첫 worker node. 배터리 완충 용량이 설계의 43%(15.98 / 37.13 Wh, 2026-11-28 실측)라 정전 때 버티는 시간이 짧다 (5.2) |
| homelab 전기 | 안 잼 | 노드별 소비 전력을 아직 안 쟀다 |
| 인터넷 회선 | 0원 추가 (가정 회선) | 회선 약관의 서버 운영 조항은 확인 전 (5.2) |

환율은 넣지 않았다. 체험 크레딧 잔액은 원화(₩402,976, 2026-11-29 콘솔)라 몇 달을 덮는지는 청구 화면의 원화 금액으로 확인한다. 1달러 1,400원으로 가정하면 약 288달러이고, control plane만으로 2026-12 ~ 2027-02 석 달에 약 117달러다(가정한 환율에 따른 추정).

### 4.2 규모

기능 점수와 LOC는 SRS를 쓰기 전에 2.1 범위 목록으로 센 추정치다. EI는 외부 입력, EO는 외부 출력, EQ는 외부 조회, ILF는 내부 파일, EIF는 외부 인터페이스다. LOC는 YAML(manifest, Helm values, kubeadm config)과 검사 스크립트 줄 수의 추정이다. Helm chart 본문처럼 남이 만든 것은 세지 않는다.

| 범위 | EI | EO | EQ | ILF | EIF | LOC |
| --- | --- | --- | --- | --- | --- | --- |
| 전체 | 5 (git push → Argo CD sync, Secret 추가, 노드 join, image tag write-back, 점검 전환) | 4 (alert, 점검 화면, cluster 백업, 콘텐츠 백업) | 4 (`kubectl` 조회, metric 조회, Hubble flow 조회, Argo CD 상태) | 4 (etcd 상태, Prometheus 데이터, Velero 백업, SOPS Secret 파일) | 7 (Google Cloud, Cloud Storage, AWS EC2, Tailscale, Cloudflare, GHCR, Google Drive) | 2,000 ~ 3,500 |

부분별 LOC 추정:

| 부분 | LOC |
| --- | --- |
| kubeadm config, 노드 기본 설정 | 200 ~ 400 |
| Cilium, Gateway, `cloudflared` | 200 ~ 400 |
| Argo CD, ApplicationSet, Image Updater, SOPS 설정 | 300 ~ 500 |
| namespace template (ResourceQuota, LimitRange, NetworkPolicy) | 150 ~ 300 |
| monitoring | 400 ~ 700 |
| Velero, 콘텐츠 백업 Job | 200 ~ 400 |
| 점검 Worker | 150 ~ 300 |
| 검사 스크립트와 CI | 400 ~ 500 |
