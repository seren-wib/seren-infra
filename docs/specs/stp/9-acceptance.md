## 9. 인수 체크리스트

구현과 배포(SPMP 3의 구현 순서 1 ~ 5)가 끝났을 때 다 채운다. 구현 순서 6(cloud worker, 두 번째 worker)을 기다리는 항목은 미룬다고 적고 그때 채운다. 항목마다 날짜와 근거(테스트 통과 수, 잰 값, 손으로 본 것, 미룬 것과 이유)를 적는다. 아직 구현 전이라 전부 비어 있다.

- ☐ 단위 테스트 (2절): CI `unit`, `manifests` 통과. 근거로 적을 것: Vitest·Kyverno·promtool 각각의 통과 수와 실패 0
- ☐ 통합 테스트 (3절): CI `cluster` 통과. 근거로 적을 것: Chainsaw 통과 수, 걸린 시간
- ☐ 정적 검사 (NFR-3, NFR-4, NFR-13, FR-30, NFR-5): CI `secrets`, `sops`, `cidr` 통과. 근거로 적을 것: gitleaks 0건, 주소 패턴 0건, `HOSTNAME_DENYLIST` hostname 0건, SOPS 없는 Secret 0개, CIDR 겹침 0건, 점검 HTML 외부 파일 0건(FR-50, CI `unit`) (2026-11-30 변경. 이전에는 hostname과 점검 HTML 근거가 없었다)
- ☐ 운영 cluster 종단 (5.1, 5.2): `npm run test:cluster:live` 통과. 근거로 적을 것: 통과 수, 건너뛴 테스트와 이유(worker 한 대면 `fr-13`)
- ☐ 사용사례 UC-1 ~ UC-9 (5.3): 시나리오마다 날짜와 결과
- ☐ 포트 (NFR-1, NFR-2): 8절 순서 1. 사이트 수와 스캔한 포트 수, 전부 닫힘. 주소는 적지 않는다
- ☐ Tunnel (FR-14, FR-15, FR-20): 8절 순서 2. connector 수
- ☐ 새 image 배포 (FR-31, FR-32): 8절 순서 3. GHCR push부터 Deployment image 바뀜까지 걸린 시간
- ☐ 점검 Worker와 점검 화면 (FR-21 ~ FR-26, FR-52, FR-53, NFR-19): 자동 2.1, 8절 순서 4. 주소 종류별 상태 코드와 화면 언어, 점검 응답 시간 5개(NFR-19), replica 0일 때 Gateway 응답 코드 (2026-11-30 변경. 이전에는 "점검 Worker (FR-21 ~ FR-26): 8절 순서 4"였다)
- ☐ zone 기본값 (FR-19): 8절 순서 5. 차이 1건 → 0건
- ☐ alert 전송 (FR-39 ~ FR-41, NFR-11): 8절 순서 6. 메일 도착까지 걸린 시간 셋 (2026-11-30 변경. 이전에는 heartbeat 메일을 보고 수신 채널이 정해질 때까지 돌릴 수 없다고 적었다)
- ☐ dashboard (FR-42): 8절 순서 7
- ☐ 백업 (FR-43, FR-45 ~ FR-47): 8절 순서 8. 마지막 백업 시각과의 차이, Drive 파일 수, metric 시각 차이
- ☐ 다시 세우기 (FR-44, NFR-17): 8절 순서 9. 걸린 시간
- ☐ 가용성 (NFR-6, NFR-9, FR-6): 8절 순서 10. 경우마다 요청 수와 5xx 수
- ☐ 반영 시간 (NFR-10): 8절 순서 11. 다섯 번의 값과 최댓값
- ☐ 사이트가 다른 노드 (FR-13, NFR-14): 8절 순서 12. cloud worker가 붙을 때까지 미룬다
- ☐ 요청 기록 (FR-17, FR-18): 8절 순서 13. SDD 3.3 스파이크 뒤
- ☐ 운영 접근 (FR-48, FR-49): 8절 순서 14
- ☐ 비용 (NFR-15, NFR-16): 8절 순서 15. Workers 하루 요청 7일 최댓값, budget 금액
- ☐ control plane memory (NFR-12): 8절 순서 16. 7일 최댓값
- ☐ branch protection (NFR-18, NFR-5): 8절 순서 17. 필수 check 목록
- ☐ workload 권한 (NFR-20 ~ NFR-23): 자동 2.2, 2.3, 3.2, 5.2. 근거로 적을 것: 정책 fixture 통과·실패 수, PSA 거절 메시지, 허용 목록과 실제 주체의 차이 0개 (2026-11-30 추가)
- ☐ 취약점 (NFR-24, NFR-25): CI `audit` 통과와 8절 순서 20. 근거로 적을 것: `npm audit` 0건, Trivy 수정판 있는 critical 0건, 리허설에서 쓴 권고 ID (2026-11-30 추가)
- ☐ 노드 하나가 빠질 때 (NFR-7, NFR-8): 8절 순서 18. 두 번째 worker를 붙일 때까지 미룬다 (SRS 7.1)
- ☐ cluster 밖 확인 (FR-51): 8절 순서 19. 메일 도착까지 걸린 시간 (2026-11-30 추가)
