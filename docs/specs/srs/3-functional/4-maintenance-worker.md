### 3.4 점검 Worker

점검 화면의 문구, 언어, 상태 코드처럼 방문자에게 보이는 규칙은 각 프로젝트 SRS가 정한다(kibotos-blog FR-232 ~ kibotos-blog FR-237, kibotos-blog FR-248, kibotos-blog NFR-33). 여기에는 공용 Worker가 프로젝트 설정을 받아 동작하는 방식만 적는다 (SPMP 8.1 kibotos-blog와의 경계).

| ID | 요구사항 | 검증 |
| --- | --- | --- |
| FR-21 | 점검 Worker 하나가 여러 프로젝트 hostname을 맡는다. 프로젝트마다 화면이 아닌 경로 패턴, 언어별 점검 HTML, 주소에서 언어를 고르는 규칙을 설정으로 받는다. | 설정이 다른 시험 프로젝트 둘을 붙이고 origin을 내리면 각 hostname이 자기 설정의 HTML을 준다. |
| FR-22 | origin이 응답하지 못하고 cache에도 없는 화면 요청에 점검 Worker는 503과 그 프로젝트 설정의 점검 HTML을 준다. HTML의 언어는 설정의 언어 규칙을 따른다. origin이 응답하지 못한 것으로 치는 상태 코드 목록은 SDD에서 정한다. | origin 응답을 목록의 코드로 바꾼 단위 테스트에서 응답이 503이고 본문이 설정의 HTML이다. 언어 규칙이 고르는 주소마다 그 언어의 HTML이다. |
| FR-23 | 점검 응답은 `Retry-After` 헤더를 갖고 `Cache-Control: no-store`다. | 점검 응답에 `Retry-After`가 있고 `Cache-Control`이 `no-store`다. |
| FR-24 | 화면이 아닌 경로 패턴에 맞는 요청이 같은 상황이면 점검 HTML 없이 503만 준다. | 설정의 화면 아닌 경로로 보낸 요청이 503이고 본문이 HTML이 아니다. |
| FR-25 | origin이 응답하는 동안에는 점검 Worker가 origin의 응답을 그대로 넘긴다. 목록에 없는 상태 코드(200, 3xx, 404, 500 같은 것)도 그대로다. | 단위 테스트에서 origin 응답이 목록에 없는 코드일 때 상태 코드, 헤더, 본문이 바뀌지 않는다. |
| FR-26 | 점검 Worker 코드에서 예외가 나면 요청은 origin으로 그대로 간다(fail open). | 예외를 내게 만든 단위 테스트에서 응답이 origin의 응답이다. |
