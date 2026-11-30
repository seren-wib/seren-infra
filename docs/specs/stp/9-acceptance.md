## 9. 인수 체크리스트

구현과 배포(SPMP 3의 구현 순서 1 ~ 5)가 끝났을 때 다 채운다. 구현 순서 6(cloud worker, 두 번째 worker)을 기다리는 항목은 미룬다고 적고 그때 채운다. 항목마다 날짜와 근거(테스트 통과 수, 잰 값, 손으로 본 것, 미룬 것과 이유)를 적는다. (2026-11-30 변경. 이전에는 구현 전이라 전부 비어 있었다. 구현 순서 1 ~ 5에서 확인한 항목과 미결·보류 항목을 날짜와 잰 값으로 적는다).

- ☑ 단위 테스트 (2절): (2026-11-30) CI `unit`(18 ~ 40초), `manifests`(5 ~ 11초) PR #82 ~ #106 중 13개 PR에서 13/13 통과. Vitest 104 통과·6 skip·1 todo(PR #70 기준), Kyverno CLI `tests/policy/` 33/33(PR #66 기준, PR #106 테스트 추가 뒤 CI `manifests` 통과), promtool 9/9(PR #61 기준).
- ☑ 통합 테스트 (3절): (2026-11-30) CI `cluster` PR #82 ~ #106 중 13개 PR에서 13/13 통과(5분 22초 ~ 6분 37초, kind Chainsaw 8/8 통과).
- ☐ 정적 검사 (NFR-3, NFR-4, NFR-13, FR-30, NFR-5): (2026-11-30 부분 완료) CI `sops` 통과(10 ~ 17초, 270파일 0건 기준 PR #82 및 PR #106 통과), `check:maintenance-html` 통과(`unit` 안). `secrets`, `cidr` CI job은 미구현.
- ☐ 운영 cluster 종단 (5.1, 5.2): `npm run test:cluster:live` 미실행.
- ☐ 사용사례 UC-1 ~ UC-9 (5.3): 개별 리허설로 일부 확인했으나 시나리오별 전체 표 기록은 미완.
- ☐ 포트 (NFR-1, NFR-2): 8절 순서 1. 사이트 밖 회선 포트 스캔 미실행 (SDD 12.2 미결).
- ☑ Tunnel (FR-14, FR-15, FR-20): (2026-11-30) 8절 순서 2. `cloudflared` connector 2개 Ready(`2026.11.2`), `tunnel.sops.yaml` SOPS 암호화 확인, PR #73(404 5/5) → PR #74(200 5/5), `--protocol http2` 고정(PR #76, ready 11초·2초, quic 에러 0건), 노드 `cloudflared` systemd unit 0개.
- ☐ 새 image 배포 (FR-31, FR-32): (2026-11-30 부분 완료) `ImageUpdater` CR `kibotos-blog` `Ready: True` 활성화(PR #102). write-back 경로는 2026-12-01 PR #110으로 고쳤다(errors 0, SDD 12.1). PR #108의 `bea1cfc-6387da4`는 손으로 올린 값이고, 2026-12-01 03:58 KST 머지 뒤 첫 자동 갱신(2026-11-30 UTC 시각): `blog-build-poll-29934430` Job 끝 19:14:19Z → Image Updater write-back 커밋 `85b673b`(`bea1cfc-6387da4` → `6f8dba3-6387da4`) 19:15:26Z(+67초) → Argo CD sync 시작 19:17:52Z(+146초) → 새 ReplicaSet 19:17:54Z → rollout 끝, Pod 2/2 Ready 19:18:25Z. 빌드 Job 끝에서 rollout 끝까지 4분 6초, write-back 커밋에서 rollout 끝까지 2분 59초다. 앞 단계까지 넣으면 블로그 PR(kibotos-blog #109) 머지 19:08:24Z → poll Job 시작 19:10:00Z(+1분 36초) → 빌드 Pod `push` container 끝(GHCR push 완료) 19:14:13Z(+5분 49초) → rollout 끝 19:18:25Z(+10분 1초)이고, FR-31의 GHCR push에서 Deployment rollout 끝까지는 4분 12초다. 측정은 1회라 8절 순서 3의 반복 측정은 남았다.
- ☐ 점검 Worker와 점검 화면 (FR-21 ~ FR-26, FR-52, FR-53, NFR-19): (2026-11-30 부분 완료) 8절 순서 4. PR #78(`envoy.xdsMode: ads`) 뒤 `test-smoke` replica 0에서 503 6건 **0.62 ~ 0.92초**(NFR-19 5초 통과), 화면 3/3 점검 화면·언어 일치, 비화면 3/3 0 byte, `Retry-After: 60`, `Cache-Control: no-store`, 복구 뒤 200 3/3(0.67 ~ 0.97초). FR-26 `wrangler dev` 로컬 예외 시험과 브라우저 "다시 시도" 클릭은 미실행.
- ☑ zone 기본값 (FR-19): (2026-11-30) CI `zone`(`npm run check:zone`) PR마다 통과(3 ~ 8초, PR #39로 기본값 적용 완료).
- ☐ alert 전송 (FR-39 ~ FR-41, NFR-11): (2026-11-30 부분 완료) 8절 순서 6. 시험 alert → 운영자 Gmail 도착 **31초**(실패 0건). kubelet 중지·disk alert·Pushgateway 만료 개별 리허설은 미완.
- ☐ dashboard (FR-42): (2026-11-30 부분 완료) monitoring Pod 8/8 Running, target 21/21 up, rule 9/9 정상. Grafana 화면과 Prometheus 수동 대조 리허설 기록은 미완.
- ☑ 백업 (FR-43, FR-45 ~ FR-47): (2026-11-30) 8절 순서 8. Velero `daily-first` `Completed` 573/573(7초, bucket 3,500,717 bytes)·시험 ns 복구 `Completed` 5/5(3초). PV 복구 시험(PR #72 후) backup `Completed` 16/16(**13초**, PodVolumeBackup 52,428,821 bytes)·restore `Completed` 8/8(Restore **16초**, 대기 포함 19초, 파일 4개 hash 일치). 실제 콘텐츠 첫 백업 `content-backup-first` Complete **9m53s**(35.641 MiB, 209 posts), Drive `current/` **808/808** matching(0 differences), Pushgateway metric 갱신 확인(실제 콘텐츠 복원 확인은 미완).
- ☐ 다시 세우기 (FR-44, NFR-17): 8절 순서 9. 다른 cluster 복구 리허설 미실행.
- ☐ 가용성 (NFR-6, NFR-9, FR-6): 8절 순서 10. 미실행.
- ☐ 반영 시간 (NFR-10): 8절 순서 11. 5회 연속 측정 리허설 미실행.
- ☐ 사이트가 다른 노드 (FR-13, NFR-14): 8절 순서 12. cloud worker가 붙을 때까지 미룬다.
- ☑ 요청 기록 (FR-17, FR-18): (2026-11-30) 8절 순서 13. PR #79(`envoy.log.accessLogEnabled=false`, `route.accessLog: const false`) 적용 뒤 `test-smoke` 공개 시험 hostname 10건 200 10/10, Envoy access log 0건, `l7Flow: false` Hubble HTTP flow 0건(`l7Flow: true` 임시 CNP 2건 요청에서 Hubble HTTP 4건·Envoy 로그 0건 확인).
- ☐ 운영 접근 (FR-48, FR-49): (2026-11-30 부분 완료) 8절 순서 14. tailnet SSH·kube-apiserver 200 확인, tailnet 차단·외부 회선 SSH 차단 리허설 기록은 미완.
- ☐ 비용 (NFR-15, NFR-16): (2026-11-30 부분 완료) 8절 순서 15. Google Cloud budget ₩52,295(50/90/100% 알림) 설정, AWS 무료 플랜·크레딧 확인. 블로그 전환 뒤 7일 Workers 하루 요청 수는 2026-12-07 확인 예정.
- ☐ control plane memory (NFR-12): (2026-11-30 측정 중) 8절 순서 16. monitoring 배포 직후 64.9% 확인, 7일 최댓값 측정 중.
- ☐ branch protection (NFR-18, NFR-5): (2026-11-30 부분 완료) 8절 순서 17. `main` ruleset 활성, 필수 check는 `unit`·`sops`였고 2026-12-01 `manifests`·`cluster`를 더했다(strict). `DeployKey` bypass 적용, self-hosted runner 0개. `secrets`, `cidr`은 job이 생긴 뒤 추가.
- ☑ workload 권한 (NFR-20 ~ NFR-23): (2026-11-30) PR #62·#66·#80·#106으로 Kyverno CLI `tests/policy/` 통과(33/33+·CI `manifests` 13/13), `namespace-pod-security`·`build-namespace-pods` VAP(`initContainers` 포함) 적용, server dry-run으로 `privileged`·`nodeName`·`AppArmor Unconfined` Pod 거절 확인, 프로젝트별 `AppProject` destination 격리 완료.
- ☐ 취약점 (NFR-24, NFR-25): CI `audit` job 미구현, 8절 순서 20 미실행.
- ☐ 노드 하나가 빠질 때 (NFR-7, NFR-8): 8절 순서 18. 두 번째 worker를 붙일 때까지 미룬다 (SRS 7.1).
- ☐ cluster 밖 확인 (FR-51): (2026-11-30 부분 완료) 8절 순서 19. Google Cloud Monitoring uptime check·메일 alert policy 생성 완료(`test-smoke` 및 블로그 운영 hostname `/healthz.txt`). replica 0 메일 도착 시간 리허설 미완, `test-smoke` 간헐 실패 조사 중.
