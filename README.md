# ontime

**https://leejy-kw.github.io/ontime/**

GitHub Pages에서 동작하는 두 가지 도구입니다.

1. **서버 상태 확인** – 여러 사이트가 정상적으로 응답하는지, HTTP 상태 코드와 응답 시간(ms)을 보여 줍니다. 자동으로 반복 확인할 수도 있어요.
2. **서버 시간 보기** – 네이비즘처럼 사이트의 서버 시간을 밀리초 단위로 보여 줍니다. 티켓팅·수강신청 전에 정확한 시간을 맞출 때 씁니다.

## 구조

```
index.html        화면
css/style.css     스타일 (라이트/다크 모드)
js/config.js      설정 (프록시 주소, 기본 사이트 목록)
js/app.js         기능
worker/worker.js  Cloudflare Worker 프록시 (Cloudflare에 따로 배포)
```

### 왜 프록시(Cloudflare Worker)가 필요한가요?

GitHub Pages는 정적 파일만 올리는 곳이라 서버 코드가 돌지 않고, 브라우저는 보안 정책(CORS) 때문에
다른 사이트 응답의 **Date 헤더(서버 시간)** 나 **상태 코드** 를 읽을 수 없습니다.
그래서 무료인 Cloudflare Worker가 대신 요청을 보내고 결과만 돌려주도록 했습니다.

| 기능 | 프록시 없음 | 프록시 있음 |
|---|---|---|
| 서버 상태 | 응답 여부·응답 시간만 (간이) | 상태 코드·응답 시간까지 정확히 |
| 서버 시간 | 사용 불가 | 사용 가능 |

## 배포 방법

### 1. GitHub Pages 켜기

1. 저장소 **Settings → Pages → Build and deployment** 에서
   Source: `Deploy from a branch`, Branch: `main` / `/ (root)` 선택 후 Save.
2. 1~2분 뒤 https://leejy-kw.github.io/ontime/ 에서 열립니다.
   (`leejy-kw.github.io` 의 CV 사이트와는 별개로 `/ontime/` 아래에 열립니다.)

### 2. Cloudflare Worker 만들기 (무료)

1. https://dash.cloudflare.com 가입/로그인
2. **Workers & Pages → Create → Create Worker** (Hello World 템플릿) → 이름: `ontime-proxy` → Deploy
3. **Edit code** 를 눌러 기존 코드를 모두 지우고 `worker/worker.js` 내용을 붙여넣은 뒤 **Deploy**
4. 표시되는 주소(예: `https://ontime-proxy.<cloudflare아이디>.workers.dev`)를 복사

브라우저에서 `https://ontime-proxy.<cloudflare아이디>.workers.dev/check?url=https://www.naver.com` 을 열어
`"ok": true` 와 `serverDate` 가 보이면 성공입니다.

### 3. 사이트에 프록시 주소 넣기

`js/config.js` 의 `PROXY_URL` 을 2번에서 복사한 주소로 바꾸고 다시 push 합니다.

```js
PROXY_URL: "https://ontime-proxy.<cloudflare아이디>.workers.dev",
```

### (선택) 내 사이트에서만 프록시 쓰게 하기

Worker 코드 맨 위의 `ALLOWED_ORIGINS` 를 아래처럼 바꾸고 다시 Deploy 하세요. (끝에 `/` 나 `/ontime` 을 붙이지 않습니다.)

```js
const ALLOWED_ORIGINS = ["https://leejy-kw.github.io"];
```

## 서버 시간은 어떻게 정확하게 맞추나요?

서버가 보내는 Date 헤더는 **초 단위**라서 한 번만 받으면 최대 1초가 틀릴 수 있습니다.
그래서 여러 번(최대 9번) 요청하면서

- 요청을 보낸 시각과 응답이 온 시각 사이 어딘가에서 서버 시계가 `D초` 였다는 사실로 가능한 오차 범위를 계산하고,
- 이후에는 **서버의 초가 바뀌는 순간**을 노려 요청해 그 범위를 반씩 좁힙니다.

화면의 `오차 ±xxms` 가 그 결과 범위이며, 네트워크 왕복 시간이 짧을수록 정확해집니다.

## 알아 둘 점

- 브라우저는 ICMP **ping** 을 보낼 수 없어서, "서버 상태"는 HTTP 요청에 응답하는지로 판단합니다.
- 일부 사이트는 Cloudflare 같은 데이터센터에서 오는 요청을 막아서 403 등이 나올 수 있습니다 (서버 자체는 살아 있다는 뜻이라 노란색으로 표시).
- CDN을 쓰는 사이트는 원본 서버가 아니라 CDN 서버의 시간이 표시됩니다 (네이비즘도 동일).
- Cloudflare Worker 무료 플랜은 하루 10만 요청까지입니다. 서버 시간 1번 맞추기에 약 9번 요청합니다.
- 공유 링크: https://leejy-kw.github.io/ontime/?time=ticket.interpark.com 처럼 열면 바로 그 사이트 시간을 맞춥니다.
