(() => {
  "use strict";

  // ---------- 설정 & 공통 유틸 ----------
  const CFG = window.ONTIME_CONFIG || {};
  const PROXY = String(CFG.PROXY_URL || "").trim().replace(/\/+$/, "");
  const HAS_PROXY = PROXY.length > 0;

  const $ = (sel) => document.querySelector(sel);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const store = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem("ontime:" + key);
        return v == null ? fallback : JSON.parse(v);
      } catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem("ontime:" + key, JSON.stringify(value)); } catch { /* 저장 불가 환경 */ }
    },
  };

  function timeoutSignal(ms) {
    if (typeof AbortSignal !== "undefined" && AbortSignal.timeout) return AbortSignal.timeout(ms);
    const c = new AbortController();
    setTimeout(() => c.abort(), ms);
    return c.signal;
  }

  /** 사용자가 입력한 주소를 https://... 형태로 정리. 잘못된 주소면 null */
  function normalizeUrl(input) {
    let s = String(input || "").trim();
    if (!s) return null;
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = "https://" + s;
    try {
      const u = new URL(s);
      if (u.protocol !== "http:" && u.protocol !== "https:") return null;
      if (!u.hostname.includes(".") && u.hostname !== "localhost") return null;
      return u.href;
    } catch { return null; }
  }

  const prettyUrl = (url) => url.replace(/^https:\/\//, "").replace(/\/$/, "");
  const pad = (n, w = 2) => String(n).padStart(w, "0");
  const fmtClock = (d, ms) =>
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` + (ms ? `.${pad(d.getMilliseconds(), 3)}` : "");
  const WEEK = ["일", "월", "화", "수", "목", "금", "토"];
  const fmtDate = (d) => `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEK[d.getDay()]})`;

  // ---------- 서버 확인 (프록시 / 브라우저 직접) ----------
  async function proxyCheck(url) {
    let res;
    try {
      res = await fetch(`${PROXY}/check?url=${encodeURIComponent(url)}`, {
        cache: "no-store",
        signal: timeoutSignal(15000),
      });
    } catch {
      return { ok: false, error: "프록시(Worker)에 연결하지 못했어요", proxyError: true };
    }
    try {
      return await res.json();
    } catch {
      return { ok: false, error: `프록시 응답 오류 (HTTP ${res.status})`, proxyError: true };
    }
  }

  /** 프록시 없이 브라우저에서 직접: 응답 내용은 못 보지만 '응답이 왔는지'와 걸린 시간은 알 수 있음 */
  async function browserCheck(url) {
    const t0 = performance.now();
    try {
      await fetch(url, { mode: "no-cors", cache: "no-store", signal: timeoutSignal(10000) });
      return { ok: true, status: null, latencyMs: Math.round(performance.now() - t0) };
    } catch (e) {
      let error = e && (e.name === "TimeoutError" || e.name === "AbortError") ? "응답 시간 초과" : "접속 실패";
      if (location.protocol === "https:" && url.startsWith("http:")) {
        error = "https 페이지에서는 http 사이트를 직접 확인할 수 없어요 (프록시 필요)";
      }
      return { ok: false, error, latencyMs: Math.round(performance.now() - t0) };
    }
  }

  const checkSite = (url) => (HAS_PROXY ? proxyCheck(url) : browserCheck(url));

  function classify(r) {
    if (!r) return { state: "idle", label: "대기" };
    if (r.checking) return { state: "checking", label: "확인 중" };
    if (!r.ok) return { state: "down", label: "접속 불가" };
    if (r.status == null) return { state: "up", label: "응답 있음" };
    if (r.status < 300) return { state: "up", label: "정상" };
    if (r.status < 400) return { state: "up", label: "정상 (리다이렉트)" };
    if (r.status < 500) return { state: "warn", label: "응답 (오류 코드)" };
    return { state: "down", label: "서버 오류" };
  }

  // ---------- 탭 ----------
  const tabs = document.querySelectorAll('[role="tab"]');
  function showTab(name) {
    tabs.forEach((t) => {
      const on = t.dataset.tab === name;
      t.setAttribute("aria-selected", String(on));
      $("#panel-" + t.dataset.tab).hidden = !on;
    });
    store.set("tab", name);
  }
  tabs.forEach((t) => t.addEventListener("click", () => showTab(t.dataset.tab)));

  // ---------- 1. 서버 상태 ----------
  let sites = store.get("sites", null);
  if (!Array.isArray(sites)) sites = (CFG.DEFAULT_SITES || []).map(normalizeUrl).filter(Boolean);
  const results = new Map();
  const listEl = $("#site-list");

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function renderSites() {
    listEl.replaceChildren();
    $("#site-empty").hidden = sites.length > 0;
    for (const url of sites) {
      const r = results.get(url);
      const { state, label } = classify(r);
      const li = el("li", "site");
      li.dataset.state = state;

      li.append(el("span", "dot"));
      const main = el("div", "site-main");
      main.append(el("div", "site-url", prettyUrl(url)));
      const meta = [];
      if (r && !r.checking) {
        if (r.status != null) meta.push(`HTTP ${r.status}`);
        if (r.latencyMs != null) meta.push(`${r.latencyMs}ms`);
        if (!r.ok && r.error) meta.push(r.error);
        if (r.at) meta.push(`${fmtClock(r.at, false)} 확인`);
      }
      main.append(el("div", "site-meta", meta.join(" · ") || (r && r.checking ? "확인 중…" : "아직 확인 전")));
      li.append(main);
      li.append(el("span", "badge", label));

      const timeBtn = el("button", "icon-btn", "◷");
      timeBtn.type = "button";
      timeBtn.title = "이 사이트 서버 시간 보기";
      timeBtn.setAttribute("aria-label", `${prettyUrl(url)} 서버 시간 보기`);
      timeBtn.addEventListener("click", () => { showTab("time"); startSync(url); });

      const delBtn = el("button", "icon-btn", "✕");
      delBtn.type = "button";
      delBtn.title = "목록에서 삭제";
      delBtn.setAttribute("aria-label", `${prettyUrl(url)} 삭제`);
      delBtn.addEventListener("click", () => {
        sites = sites.filter((s) => s !== url);
        results.delete(url);
        store.set("sites", sites);
        renderSites();
      });
      li.append(timeBtn, delBtn);
      listEl.append(li);
    }
  }

  async function runCheck(url) {
    results.set(url, { ...(results.get(url) || {}), checking: true });
    renderSites();
    const r = await checkSite(url);
    if (!sites.includes(url)) return; // 확인 도중 삭제됨
    results.set(url, { ...r, at: new Date() });
    renderSites();
  }
  const checkAll = () => Promise.all(sites.map(runCheck));

  $("#status-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = $("#status-url");
    const url = normalizeUrl(input.value);
    if (!url) { input.setCustomValidity("올바른 사이트 주소를 입력해 주세요"); input.reportValidity(); return; }
    input.value = "";
    if (!sites.includes(url)) { sites.unshift(url); store.set("sites", sites); }
    runCheck(url);
  });
  $("#status-url").addEventListener("input", (e) => e.target.setCustomValidity(""));
  $("#check-all").addEventListener("click", checkAll);

  let autoTimer = null;
  const autoSel = $("#auto-interval");
  function setAuto(sec) {
    clearInterval(autoTimer);
    autoTimer = sec > 0 ? setInterval(checkAll, sec * 1000) : null;
    store.set("auto", sec);
  }
  autoSel.value = String(store.get("auto", 0));
  if (!autoSel.value) autoSel.value = "0";
  autoSel.addEventListener("change", () => setAuto(Number(autoSel.value)));

  $("#status-mode").textContent = HAS_PROXY ? "프록시 모드 (HTTP 상태 코드까지 확인)" : "직접 모드 (응답 여부만 확인)";

  // ---------- 2. 서버 시간 ----------
  // 원리: 서버의 Date 헤더는 '초' 단위라서, 한 번 받으면 오차가 최대 1초.
  // 그래서 여러 번 요청해 '서버 시간 - 내 PC 시간'(offset)이 될 수 있는 구간을 계속 좁힌다.
  //   요청 시작 t0, 응답 도착 t1, 받은 Date 값 D 라면
  //   서버는 [t0, t1] 사이 어느 순간 시각이 [D, D+1000) 이었으므로
  //   offset ∈ [D - t1, D + 1000 - t0]
  // 처음 몇 번은 무작위 간격, 이후에는 '서버 초가 바뀌는 순간'을 노려 요청해서 구간을 반씩 줄인다.
  let sync = null;      // { url, offset, half, rough, done }
  let syncToken = 0;
  const showMs = $("#show-ms");
  showMs.checked = store.get("showMs", true);
  showMs.addEventListener("change", () => store.set("showMs", showMs.checked));

  async function takeSample(url) {
    const t0 = Date.now();
    const r = await proxyCheck(url);
    const t1 = Date.now();
    if (!r.ok) throw new Error(r.error || "접속 실패");
    const D = Date.parse(r.serverDate || "");
    if (!r.serverDate || Number.isNaN(D)) throw new Error("이 사이트는 서버 시간(Date 헤더)을 보내 주지 않아요");
    return { t0, t1, D, rtt: t1 - t0 };
  }

  const median = (arr) => {
    const a = [...arr].sort((x, y) => x - y);
    const m = a.length >> 1;
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  };

  function estimate(samples) {
    let lo = -Infinity, hi = Infinity;
    for (const s of samples) {
      lo = Math.max(lo, s.D - s.t1);
      hi = Math.min(hi, s.D + 1000 - s.t0);
    }
    if (lo <= hi) return { offset: (lo + hi) / 2, half: (hi - lo) / 2, rough: false, lo, hi };
    // 구간이 엇갈림 = 서버가 여러 대이고 시계가 서로 다를 때 등 → 대략적인 값으로 대체
    const offset = median(samples.map((s) => s.D + 500 - (s.t0 + s.t1) / 2));
    return { offset, half: 500 + median(samples.map((s) => s.rtt)) / 2, rough: true };
  }

  const PHASE1 = 3, PHASE2 = 6;
  function setProgress(n) {
    const p = $("#sync-progress");
    p.hidden = n == null;
    if (n != null) p.firstElementChild.style.width = `${Math.min(100, (n / (PHASE1 + PHASE2)) * 100)}%`;
  }

  async function startSync(url) {
    const token = ++syncToken;
    const alive = () => token === syncToken;
    $("#time-url").value = prettyUrl(url);
    $("#clock-site").textContent = prettyUrl(url);
    $("#clock-offset").textContent = "서버 시간을 맞추는 중…";
    $("#clock-offset").className = "clock-offset";
    $("#resync").disabled = true;
    sync = null;
    setProgress(0);
    rememberRecent(url);
    try { history.replaceState(null, "", `?time=${encodeURIComponent(prettyUrl(url))}`); } catch { /* file:// 등 */ }

    const samples = [];
    const publish = (done) => {
      const est = estimate(samples);
      sync = { url, ...est, done };
      renderOffset();
      setProgress(done ? null : samples.length);
    };

    try {
      // 1단계: 무작위 간격으로 몇 번
      for (let i = 0; i < PHASE1; i++) {
        samples.push(await takeSample(url));
        if (!alive()) return;
        publish(false);
        await sleep(150 + Math.random() * 350);
      }
      // 2단계: 서버의 '초가 바뀌는 순간'에 맞춰 요청해서 구간 좁히기
      for (let i = 0; i < PHASE2; i++) {
        const est = estimate(samples);
        const rtt = median(samples.map((s) => s.rtt));
        if (est.rough || est.half <= rtt / 2 + 10) break; // 네트워크 한계까지 좁혀짐
        const now = Date.now();
        const boundary = Math.ceil((now + est.offset + rtt + 300) / 1000) * 1000; // 다음 서버 정각(초)
        const startAt = boundary - est.offset - rtt / 2; // 서버가 처리하는 순간이 정각에 오도록
        await sleep(Math.max(0, startAt - Date.now()));
        if (!alive()) return;
        samples.push(await takeSample(url));
        if (!alive()) return;
        publish(false);
      }
      publish(true);
    } catch (e) {
      if (!alive()) return;
      setProgress(null);
      if (samples.length) {
        publish(true);
      } else {
        sync = null;
        $("#clock-offset").textContent = e.message || "서버 시간을 가져오지 못했어요";
        $("#clock-offset").className = "clock-offset error";
      }
    } finally {
      if (alive()) $("#resync").disabled = false;
    }
  }

  function renderOffset() {
    if (!sync) return;
    const o = $("#clock-offset");
    const sec = (Math.abs(sync.offset) / 1000).toFixed(3);
    const dir = sync.offset >= 0 ? "빠름" : "느림";
    const err = `오차 ±${Math.max(1, Math.round(sync.half))}ms`;
    o.textContent = `내 PC보다 ${sec}초 ${dir} · ${err}` + (sync.rough ? " (대략값)" : "") + (sync.done ? "" : " · 보정 중…");
    o.className = "clock-offset" + (sync.rough ? " warn" : "");
  }

  // 최근 본 사이트
  function rememberRecent(url) {
    const list = [url, ...store.get("recent", []).filter((u) => u !== url)].slice(0, 8);
    store.set("recent", list);
    renderRecent();
  }
  function renderRecent() {
    const box = $("#time-recent");
    box.replaceChildren();
    for (const url of store.get("recent", [])) {
      const b = el("button", "chip", prettyUrl(url));
      b.type = "button";
      b.addEventListener("click", () => startSync(url));
      box.append(b);
    }
  }

  $("#time-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = $("#time-url");
    const url = normalizeUrl(input.value);
    if (!url) { input.setCustomValidity("올바른 사이트 주소를 입력해 주세요"); input.reportValidity(); return; }
    startSync(url);
  });
  $("#time-url").addEventListener("input", (e) => e.target.setCustomValidity(""));
  $("#resync").addEventListener("click", () => sync && startSync(sync.url));

  // 시계 그리기
  const clockEl = $("#clock"), dateEl = $("#clock-date"), localEl = $("#local-clock");
  let lastText = "";
  function tick() {
    const now = Date.now();
    localEl.textContent = fmtClock(new Date(now), showMs.checked);
    if (sync) {
      const d = new Date(now + sync.offset);
      const t = fmtClock(d, showMs.checked);
      if (t !== lastText) { clockEl.textContent = t; lastText = t; }
      dateEl.textContent = fmtDate(d);
    }
    requestAnimationFrame(tick);
  }

  // ---------- 시작 ----------
  if (!HAS_PROXY) {
    $("#proxy-banner").hidden = false;
    $("#time-url").disabled = true;
    $("#time-submit").disabled = true;
    $("#clock-site").textContent = "서버 시간 기능은 프록시(Cloudflare Worker) 설정 후 사용할 수 있어요";
  }

  renderSites();
  renderRecent();
  checkAll();
  setAuto(Number(autoSel.value));
  requestAnimationFrame(tick);

  const params = new URLSearchParams(location.search);
  const sharedTime = normalizeUrl(params.get("time"));
  if (sharedTime && HAS_PROXY) {
    showTab("time");
    startSync(sharedTime);
  } else {
    showTab(store.get("tab", "status") === "time" ? "time" : "status");
  }
})();
