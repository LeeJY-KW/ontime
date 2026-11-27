// ontime 프록시 (Cloudflare Worker)
//
// 브라우저는 보안 정책(CORS) 때문에 다른 사이트의 응답 헤더(Date, 상태 코드)를 읽을 수 없어서,
// 이 Worker가 대신 요청을 보내고 결과만 JSON으로 돌려줍니다.
//
// 사용법:  GET https://<워커주소>/check?url=https://example.com
// 응답 예: { ok: true, status: 200, latencyMs: 85, serverDate: "Fri, 27 Nov 2026 01:23:45 GMT", ... }

// 내 GitHub Pages 주소만 허용하려면 여기에 적으세요. 비워 두면 어디서나 사용 가능.
// 예: ["https://내아이디.github.io"]
const ALLOWED_ORIGINS = ["https://leejy-kw.github.io"];

const TIMEOUT_MS = 10000;

// 대소문자·끝의 / 차이로 막히지 않도록 정리 (브라우저는 항상 소문자로 보냄)
const ALLOWED = ALLOWED_ORIGINS.map((o) => o.trim().toLowerCase().replace(/\/+$/, ""));

export default {
  async fetch(request) {
    const origin = (request.headers.get("Origin") || "").toLowerCase();
    const cors = {
      "Access-Control-Allow-Origin": ALLOWED.length ? origin || "*" : "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin",
    };

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    // 다른 웹사이트가 내 Worker를 가져다 쓰는 것만 막음.
    // 주소창에 직접 입력한 요청(Origin 없음)은 테스트용으로 허용.
    if (ALLOWED.length && origin && !ALLOWED.includes(origin)) {
      return json({ ok: false, error: "허용되지 않은 사이트에서 온 요청이에요" }, 403, cors);
    }

    const reqUrl = new URL(request.url);
    if (reqUrl.pathname !== "/check") {
      return json({ ok: true, service: "ontime-proxy", usage: "/check?url=https://example.com" }, 200, cors);
    }

    let target;
    try {
      target = new URL(reqUrl.searchParams.get("url") || "");
    } catch {
      return json({ ok: false, error: "올바른 URL이 아니에요" }, 400, cors);
    }
    if (target.protocol !== "http:" && target.protocol !== "https:") {
      return json({ ok: false, error: "http/https 주소만 확인할 수 있어요" }, 400, cors);
    }

    let res, latencyMs, method = "HEAD";
    try {
      let started = Date.now();
      res = await fetchTarget(target, "HEAD");
      latencyMs = Date.now() - started;
      // HEAD를 거부하는 서버는 GET으로 다시
      if (res.status === 405 || res.status === 501) {
        method = "GET";
        started = Date.now();
        res = await fetchTarget(target, "GET");
        latencyMs = Date.now() - started;
      }
    } catch (e) {
      const timeout = e && (e.name === "TimeoutError" || e.name === "AbortError");
      return json({ ok: false, url: target.href, error: timeout ? "응답 시간 초과" : `접속 실패 (${e && e.message})` }, 200, cors);
    }
    if (res.body) res.body.cancel().catch(() => {}); // 본문은 필요 없음

    return json({
      ok: true,
      url: target.href,
      method,
      status: res.status,
      statusText: res.statusText,
      latencyMs,
      serverDate: res.headers.get("date"),
      server: res.headers.get("server"),
      location: res.headers.get("location"),
    }, 200, cors);
  },
};

async function fetchTarget(url, method) {
  const init = {
    method,
    redirect: "manual", // 리다이렉트 전 첫 응답의 상태/시간을 그대로 사용
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; ontime/1.0)",
      "Cache-Control": "no-cache",
      "Pragma": "no-cache",
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  };
  try {
    return await fetch(url, { ...init, cache: "no-store" });
  } catch (e) {
    // 오래된 Worker 런타임은 cache 옵션을 지원하지 않음 → 옵션 없이 다시 시도
    if (/cache/i.test(String(e && e.message))) return fetch(url, init);
    throw e;
  }
}

function json(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}
