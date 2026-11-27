// ontime 설정
// Cloudflare Worker(worker/worker.js)를 배포한 뒤, 그 주소를 PROXY_URL에 넣으세요.
// 예: "https://ontime-proxy.내아이디.workers.dev"
// 비워 두면 서버 상태는 브라우저 직접 모드로만 동작하고, 서버 시간 기능은 꺼집니다.
window.ONTIME_CONFIG = {
  PROXY_URL: "https://ontime-proxy.zxcasdedc1128.workers.dev",

  // 처음 접속했을 때 서버 상태 목록에 들어갈 사이트
  DEFAULT_SITES: [
    "https://www.google.com",
    "https://www.naver.com",
    "https://github.com",
  ],
};
