### 4.4 점검 Worker (FR-21 ~ FR-26, FR-50, FR-52, FR-53, NFR-19)

kibotos-blog SDD 4.12(301a0e7)를 공용으로 바꾼 것이다. 대비 hostname 경로(`fallbackRequest`, `restoreLocation`, WAF 규칙)는 버렸다 (12.1).

| 항목 | 내용 |
| --- | --- |
| 책임 | 여러 프로젝트 hostname의 요청을 origin으로 그대로 넘기고, origin에 닿지 못한 응답만 점검 응답(503)으로 바꾼다. 점검 화면은 모든 프로젝트가 같이 쓴다 |
| 제공 인터페이스 | Cloudflare Worker 하나. route는 프로젝트마다 `<hostname>/*`. 프로젝트 설정 `workers/maintenance/projects/<project>/config.json`, 점검 화면 `workers/maintenance/pages/`. 순수 함수 `handle`, `isOriginDown`, `isPageRequest`, `pickLocale`, `maintenanceResponse`. FR-21 ~ FR-26, FR-50, FR-52, FR-53 |
| 의존 | 방문자 경로(Tunnel 뒤 origin), workload contract(프로젝트의 화면 아닌 경로 규칙, locale prefix 목록) |
| 구현 모듈 | `workers/maintenance/src/index.ts`(얇은 껍데기), `handle.ts`(순수 함수), `projects.ts`(프로젝트 설정 검사와 hostname 대응), `bundle.ts`(빌드 때 묶는 프로젝트 설정과 점검 화면), `wrangler.toml`(route 없음, Worker 이름 `seren-maintenance`), `.github/workflows/worker-deploy.yml` (2026-11-30 구현하며 `bundle.ts`를 나눴다. 이전에는 `projects.ts`가 묶는 일도 맡았다) |

#### 4.4.1 구성

```json
// workers/maintenance/projects/kibotos-blog/config.json (프로젝트마다. 프로젝트가 낸 파일을 그대로 넣는다. 주석은 여기 설명용이고 실제 파일에는 없다)
{
  "localePrefixes": ["/kr/", "/en/"],                         // FR-53, kibotos-blog FR-285
  "defaultLocale": "kr",
  "nonPagePrefixes": ["/_next/", "/data/", "/og/", "/static/"],  // FR-24, kibotos-blog FR-286
  "nonPageHeaders": ["RSC"]                                   // 이 헤더가 있으면 화면 아님
}
```

```
workers/maintenance/pages/   # 모든 프로젝트가 같이 쓰는 점검 화면 (FR-52, 7.1)
  kr.html
  en.html
```

(2026-11-30 변경. 이전에는 프로젝트 설정이 `config.ts`였고 `locales: { kr: "./kr.html", en: "./en.html" }`로 프로젝트마다 점검 HTML을 갖고, 언어 규칙이 `pickLocale: [{ prefix: "/en", locale: "en" }]`였다. 점검 화면은 이 레포가 정하고 모든 프로젝트가 같이 쓴다(SRS 7.1). 설정 키는 kibotos-blog가 내는 `dist/maintenance/config.json`(kibotos-blog SDD 4.12의 `MaintenanceRules`)과 같은 이름이라, 블로그가 낸 파일을 고치지 않고 넣는다. 12.1)

- hostname → 프로젝트 대응은 레포에 두지 않는다 (DR-2). `PROJECT_BY_HOST`(JSON)를 GitHub Actions secret에서 배포 때 Worker secret으로 넣는다(`wrangler deploy --secrets-file`). 일반 환경 변수(`--var`)는 대시보드에 평문으로 보여 쓰지 않는다 (10절, 2026-11-30 구현하며 정함. 이전에는 "Worker 환경 변수").
- prefix `/<언어>/`의 언어는 slash 사이 글자다(`/en/` → `en`). `bundle.ts`가 `projects/*/config.json`과 `pages/*.html`을 import하고, `projects.ts`의 `buildProjects`가 Worker 모듈을 읽을 때 프로젝트마다 키가 네 개인지, prefix가 `/<언어>/` 모양인지, `localePrefixes`의 언어와 `defaultLocale`이 `pages/`에 HTML로 있는지 본다. 어긋나면 단위 테스트(STP 2.1)와 Worker 업로드가 실패한다 (FR-21, FR-53). 프로젝트를 더할 때는 `bundle.ts`에 import 한 줄을 더하고, 빠뜨리면 STP 2.1 `FR-53 every project config in the repo builds`가 실패한다 (2026-11-30 구현하며 바꿈. 이전에는 "`projects.ts`는 빌드 때 ... 본다").
- `index.ts`는 맨 먼저 `ctx.passThroughOnException()`을 부르고 `handle(request, fetch, config)`를 돌린다.
- 배포: `workers/` 변경이 `main`에 들어오면 GitHub Actions가 `wrangler deploy`를 돌린다. route는 `wrangler.toml`에 없고 운영자가 프로젝트를 더할 때 CLI로 붙인다. 되돌리기는 `wrangler rollback`이다 (12.1).
- route 실패 처리는 Fail open이다(하루 한도를 넘으면 Worker를 건너뛴다).

#### 4.4.2 요청 처리 (FR-22, FR-24, FR-25)

- 경로: 프로젝트 hostname의 모든 요청.
- 입력: 요청, origin 응답(`fetch(request)`), 그 hostname의 프로젝트 설정.

| 순서 | 조건 | 응답 |
| --- | --- | --- |
| 1 | origin 응답을 받는다 | |
| 2 | `fetch`가 던지거나 `isOriginDown(status)`가 참이다 | `maintenanceResponse(request, config)` |
| 3 | 그 밖 | 받은 응답 그대로 (FR-25) |

- `isOriginDown(status)`가 참인 코드: 502, 504, 520 ~ 527, 530 (kibotos-blog 목록 그대로). 530은 Tunnel이 끊겼을 때, 502는 `cloudflared`가 Gateway에 닿지 못할 때다. Gateway가 backend 없을 때 내는 코드는 3.3에서 재서 목록에 넣을지 정한다 (12.2). 프로젝트가 직접 낸 500, 503은 바꾸지 않는다.
- `isPageRequest(request, config)`: 경로의 마지막 조각에 점이 없고, `nonPagePrefixes`로 시작하지 않고, `nonPageHeaders`가 없으면 화면 요청이다. `Accept`는 보지 않는다 (12.1).
- 응답: 2나 3.
- 오류: Worker가 던지면 `passThroughOnException` 때문에 origin 응답이 나간다 (FR-26).
- hostname이 `PROJECT_BY_HOST`에 없으면 origin 응답을 그대로 준다(점검 응답을 내지 않는다).

- (2026-11-30 추가) 위 목록 밖에서, 본문이 `upstream connect error or disconnect/reset before headers`나 `no healthy upstream`으로 시작하는 503(Gateway가 backend에 닿지 못해 스스로 낸 것)도 origin에 닿지 못한 것으로 친다. 그 밖의 503은 그대로 보낸다 (12.1).

#### 4.4.3 점검 응답 (FR-21, FR-22, FR-23, FR-24, FR-52, FR-53)

- `pickLocale(path, config)`: 경로가 `localePrefixes` 중 하나로 시작하면 그 언어, 아니면 `defaultLocale`이다 (FR-53). `/en`처럼 끝 slash가 없는 경로는 prefix에 맞지 않아 기본 언어다.
- `maintenanceResponse`: 화면 요청이면 `pickLocale`이 고른 언어의 `pages/` HTML, 아니면 빈 본문 `text/plain`이다.
- 응답 시간 (NFR-19): Worker는 `pages/`의 HTML을 빌드 때 묶어 두고 그대로 내므로 점검 응답에 드는 시간은 대부분 origin 실패 응답이 Worker에 오기까지다. Tunnel connector가 없을 때의 530은 바로 온다(kibotos-blog 스파이크에서 cache에 없는 주소의 점검 응답 0.44 ~ 1.03초). origin이 연결을 받고 응답하지 않으면 Cloudflare가 100초 뒤 524를 주고 그때 점검 응답이 나간다(524는 `isOriginDown` 목록에 있다). 이 경우는 NFR-19 밖이고 `fetch`에 timeout을 두지 않는다 (SRS 7.1). (2026-11-30 추가. 같은 날 변경: 이전에는 "NFR-19의 5초를 넘는다. `fetch`에 timeout을 둘지는 12.2 미결이다"였다)
- 헤더: 상태 503, `Retry-After: 60`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`.
- `Retry-After`는 60초다. kibotos-blog의 두 값(스파이크 60, SDD 600) 중 짧은 쪽을 고른다. 이 cluster에서 origin이 못 받는 흔한 경우는 rollout이나 노드 장애이고 NFR-8의 목표가 60초라, 크롤러가 10분 뒤에야 다시 오게 할 이유가 없다. (협의 결정. 12.2를 닫는다)
- HTML 파일의 원본은 이 레포 `workers/maintenance/pages/`이고, 문구는 SRS FR-52, 모양은 7.1을 따른다 (2026-11-30 변경. 처음에는 "HTML 내용(문구, 모양)은 프로젝트가 준다"였고, 같은 날 "원본은 `workers/maintenance/projects/<project>/`이고 문구와 모양은 그 프로젝트 SRS의 규칙을 따른다"로 바꿨다가, 점검 화면을 이 레포가 정하기로 해(SRS 7.1) 다시 바꿨다). Worker는 HTML을 바꾸지 않는다. HTML은 외부 파일(script, CSS, 글꼴, 그림)을 부르지 않아야 한다(contract). `npm run check:maintenance-html`(`tools/maintenance-html/`)이 `workers/maintenance/pages/`의 HTML에서 `src`, `href`, CSS `url()`, `@import`가 `data:`, `#` 조각, 빈 주소 말고 다른 곳을 가리키면 실패한다 (2026-11-30 변경. 이전에는 대상이 `workers/maintenance/projects/*/`였고 빈 주소가 허용 목록에 없었다). CI `unit` 작업과 `worker-deploy.yml`의 `wrangler deploy` 앞에서 돈다 (FR-50, 2026-11-30 추가).

#### 4.4.4 단위 테스트 자리

`handle`은 `fetch`를 인자로 받아 가짜 응답으로 돌린다. FR-22 ~ FR-25, FR-52, FR-53의 검증이 이 단위 테스트다 (2026-11-30 FR-52, FR-53 추가). FR-26은 단위 테스트가 `passThroughOnException`을 부르는 순서를 보고, 예외 뒤 origin 응답이 나가는지는 `wrangler dev`에서 본다 (2026-11-30 변경. 이전에는 "FR-22 ~ FR-26의 검증이 전부 이 단위 테스트다"였다. SRS FR-26 검증이 바뀌었다). kibotos-blog STP 2.7의 FR 행 7개 중 블로그에 남는 kibotos-blog FR-235(점검 HTML 내용)를 뺀 6개를 새 FR ID로 옮기는 것은 STP 몫이다. (2026-11-30 변경. kibotos-blog FR-235도 이 레포로 와 FR-50이 받았고, 화면 내용은 FR-52 테스트가 본다)

#### 4.4.5 시퀀스

origin이 응답하지 못할 때 방문 (UC-7).

```mermaid
sequenceDiagram
  participant V as 방문자
  participant W as 점검 Worker
  participant E as edge cache
  participant T as Tunnel
  V->>W: GET /path
  W->>E: fetch(request)
  alt cache에 있음
    E-->>W: 200
    W-->>V: 200 (그대로)
  else cache에 없음
    E->>T: origin으로
    T-->>E: 530 (connector 없음)
    E-->>W: 530
    W-->>V: 503 점검 HTML, Retry-After 60, no-store
  end
```
