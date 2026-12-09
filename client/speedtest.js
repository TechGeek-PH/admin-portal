/* TechGeekPH Client Portal — M-Lab NDT7 Speed Test.
   Uses Measurement Lab's official ndt7-js 0.1.5 worker source, embedded unchanged below.
   Upstream: https://github.com/m-lab/ndt7-js ; Apache-2.0 license included at end.
   Client-side tests only, after explicit consent; no customer account data sent. */
(() => {
  'use strict';
  if (window.__tgSpeedTest) return;
  window.__tgSpeedTest = true;

  const MLAB_LOCATE = 'https://locate.measurementlab.net/v2/nearest/ndt/ndt7';
  const WORKER_SOURCE = { download: "// workerMain is the WebWorker function that runs the ndt7 download test.\nconst workerMain = function(ev) {\n  'use strict';\n  const url = ev.data['///ndt/v7/download'];\n  const sock = new WebSocket(url, 'net.measurementlab.ndt.v7');\n  let now;\n  if (typeof performance !== 'undefined' &&\n      typeof performance.now === 'function') {\n    now = () => performance.now();\n  } else {\n    now = () => Date.now();\n  }\n  downloadTest(sock, postMessage, now);\n};\n\n/**\n * downloadTest is a function that runs an ndt7 download test using the\n * passed-in websocket instance and the passed-in callback function.  The\n * socket and callback are passed in to enable testing and mocking.\n *\n * @param {WebSocket} sock - The WebSocket being read.\n * @param {function} postMessage - A function for messages to the main thread.\n * @param {function} now - A function returning a time in milliseconds.\n */\nconst downloadTest = function(sock, postMessage, now) {\n  sock.onclose = function() {\n    postMessage({\n      MsgType: 'complete',\n    });\n  };\n\n  sock.onerror = function(ev) {\n    postMessage({\n      MsgType: 'error',\n      Error: ev.type,\n    });\n  };\n\n  let start = now();\n  let previous = start;\n  let total = 0;\n\n  sock.onopen = function() {\n    start = now();\n    previous = start;\n    total = 0;\n    postMessage({\n      MsgType: 'start',\n      Data: {\n        ClientStartTime: start,\n      },\n    });\n  };\n\n  sock.onmessage = function(ev) {\n    total +=\n        (typeof ev.data.size !== 'undefined') ? ev.data.size : ev.data.length;\n    // Perform a client-side measurement 4 times per second.\n    const t = now();\n    const every = 250; // ms\n    if (t - previous > every) {\n      postMessage({\n        MsgType: 'measurement',\n        ClientData: {\n          ElapsedTime: (t - start) / 1000, // seconds\n          NumBytes: total,\n          // MeanClientMbps is calculated via the logic:\n          //  (bytes) * (bits / byte) * (megabits / bit) = Megabits\n          //  (Megabits) * (1/milliseconds) * (milliseconds / second) = Mbps\n          // Collect the conversion constants, we find it is 8*1000/1000000\n          // When we simplify we get: 8*1000/1000000 = .008\n          MeanClientMbps: (total / (t - start)) * 0.008,\n        },\n        Source: 'client',\n      });\n      previous = t;\n    }\n\n    // Pass along every server-side measurement.\n    if (typeof ev.data === 'string') {\n      postMessage({\n        MsgType: 'measurement',\n        ServerMessage: ev.data,\n        Source: 'server',\n      });\n    }\n  };\n};\n\n// Node and browsers get onmessage defined differently.\nif (typeof self !== 'undefined') {\n  self.onmessage = workerMain;\n} else if (typeof this !== 'undefined') {\n  this.onmessage = workerMain;\n} else if (typeof onmessage !== 'undefined') {\n  onmessage = workerMain;\n}\n", upload: "// WebWorker that runs the ndt7 upload test\nconst workerMain = function(ev) {\n  const url = ev.data['///ndt/v7/upload'];\n  const sock = new WebSocket(url, 'net.measurementlab.ndt.v7');\n  let now;\n  if (typeof performance !== 'undefined' &&\n      typeof performance.now === 'function') {\n    now = () => performance.now();\n  } else {\n    now = () => Date.now();\n  }\n  uploadTest(sock, postMessage, now);\n};\n\nconst uploadTest = function(sock, postMessage, now) {\n  let closed = false;\n  sock.onclose = function() {\n    if (!closed) {\n      closed = true;\n      postMessage({\n        MsgType: 'complete',\n      });\n    }\n  };\n\n  sock.onerror = function(ev) {\n    postMessage({\n      MsgType: 'error',\n      Error: ev.type,\n    });\n  };\n\n  sock.onmessage = function(ev) {\n    if (typeof ev.data !== 'undefined') {\n      postMessage({\n        MsgType: 'measurement',\n        Source: 'server',\n        ServerMessage: ev.data,\n      });\n    }\n  };\n\n  /**\n   * uploader is the main loop that uploads data in the web browser. It must\n   * carefully balance a bunch of factors:\n   *   1) message size determines measurement granularity on the client side,\n   *   2) the JS event loop can only fire off so many times per second, and\n   *   3) websocket buffer tracking seems inconsistent between browsers.\n   *\n   * Because of (1), we need to have small messages on slow connections, or\n   * else this will not accurately measure slow connections. Because of (2), if\n   * we use small messages on fast connections, then we will not fill the link.\n   * Because of (3), we can't depend on the websocket buffer to \"fill up\" in a\n   * reasonable amount of time.\n   *\n   * So on fast connections we need a big message size (one the message has\n   * been handed off to the browser, it runs on the browser's fast compiled\n   * internals) and on slow connections we need a small message. Because this\n   * is used as a speed test, we don't know before the test which strategy we\n   * will be using, because we don't know the speed before we test it.\n   * Therefore, we use a strategy where we grow the message exponentially over\n   * time. In an effort to be kind to the memory allocator, we always double\n   * the message size instead of growing it by e.g. 1.3x.\n   *\n   * @param {*} data\n   * @param {*} start\n   * @param {*} end\n   * @param {*} previous\n   * @param {*} total\n   */\n  function uploader(data, start, end, previous, total) {\n    if (closed) {\n      // socket.send() with too much buffering causes socket.close(). We only\n      // observed this behaviour with pre-Chromium Edge.\n      return;\n    }\n    const t = now();\n    if (t >= end) {\n      sock.close();\n      // send one last measurement.\n      postClientMeasurement(total, sock.bufferedAmount, start);\n      return;\n    }\n\n    const maxMessageSize = 8388608; /* = (1<<23) = 8MB */\n    const clientMeasurementInterval = 250; // ms\n\n    // Message size is doubled after the first 16 messages, and subsequently\n    // every 8, up to maxMessageSize.\n    const nextSizeIncrement =\n        (data.length >= maxMessageSize) ? Infinity : 16 * data.length;\n    if ((total - sock.bufferedAmount) >= nextSizeIncrement) {\n      data = new Uint8Array(data.length * 2);\n    }\n\n    // We keep 7 messages in the send buffer, so there is always some more\n    // data to send. The maximum buffer size is 8 * 8MB - 1 byte ~= 64M.\n    const desiredBuffer = 7 * data.length;\n    if (sock.bufferedAmount < desiredBuffer) {\n      sock.send(data);\n      total += data.length;\n    }\n\n    if (t >= previous + clientMeasurementInterval) {\n      postClientMeasurement(total, sock.bufferedAmount, start);\n      previous = t;\n    }\n\n    // Loop the uploader function in a way that respects the JS event handler.\n    setTimeout(() => uploader(data, start, end, previous, total), 0);\n  }\n\n  /** Report measurement back to the main thread.\n   *\n   * @param {*} total\n   * @param {*} bufferedAmount\n   * @param {*} start\n   */\n  function postClientMeasurement(total, bufferedAmount, start) {\n    // bytes sent - bytes buffered = bytes actually sent\n    const numBytes = total - bufferedAmount;\n    // ms / 1000 = seconds\n    const elapsedTime = (now() - start) / 1000;\n    // bytes * bits/byte * megabits/bit * 1/seconds = Mbps\n    const meanMbps = numBytes * 8 / 1000000 / elapsedTime;\n    postMessage({\n      MsgType: 'measurement',\n      ClientData: {\n        ElapsedTime: elapsedTime,\n        NumBytes: numBytes,\n        MeanClientMbps: meanMbps,\n      },\n      Source: 'client',\n      Test: 'upload',\n    });\n  }\n\n  sock.onopen = function() {\n    const initialMessageSize = 8192; /* (1<<13) = 8kBytes */\n    // TODO(bassosimone): fill this message - see above comment\n    const data = new Uint8Array(initialMessageSize);\n    const start = now(); // ms since epoch\n    const duration = 10000; // ms\n    const end = start + duration; // ms since epoch\n\n    postMessage({\n      MsgType: 'start',\n      Data: {\n        StartTime: start / 1000, // seconds since epoch\n        ExpectedEndTime: end / 1000, // seconds since epoch\n      },\n    });\n\n    // Start the upload loop.\n    uploader(data, start, end, start, 0);\n  };\n};\n\n// Node and browsers get onmessage defined differently.\nif (typeof self !== 'undefined') {\n  self.onmessage = workerMain;\n} else if (typeof this !== 'undefined') {\n  this.onmessage = workerMain;\n} else if (typeof onmessage !== 'undefined') {\n  onmessage = workerMain;\n}\n" };
  const TOKEN_KEY = 'tg_client_portal_token';
  const PANE = 'speedPane';
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const account = () => ($('topAccount')?.textContent || '').trim();

  const TICKS = [0, 5, 10, 25, 50, 100, 200, 300, 500];
  const R = 90;
  const C = 2 * Math.PI * R;
  const SWEEP = 0.75; // 270° gauge
  const HISTORY_MAX = 5;

  const st = {
    engine: null, phase: 'idle', running: false, shown: 0, target: 0, raf: 0,
    down: null, up: null, ping: null, jitter: null, errors: 0, plan: null, planAcct: '', server: '',
    result: null, message: '',
  };

  /* ------------------------------------------------------------------ helpers */
  
  const fmt = (v) => (v == null ? '—' : v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : String(Math.round(v)));
  const fmtMs = (v) => (v == null ? '—' : String(Math.round(v)));
  function frac(v) {
    if (!(v > 0)) return 0;
    const top = TICKS[TICKS.length - 1];
    if (v >= top) return 1;
    for (let i = 1; i < TICKS.length; i++) {
      if (v <= TICKS[i]) return (i - 1 + (v - TICKS[i - 1]) / (TICKS[i] - TICKS[i - 1])) / (TICKS.length - 1);
    }
    return 1;
  }
  function parsePlan(speed) {
    const m = String(speed || '').match(/(\d+(?:\.\d+)?)\s*(g|m)/i);
    if (!m) return null;
    const v = Number(m[1]) * (m[2].toLowerCase() === 'g' ? 1000 : 1);
    return v > 0 ? v : null;
  }
  function when(ts) {
    try { return new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(ts)); }
    catch (_) { return ''; }
  }
  const histKey = () => `tg_speedtest_history_${account() || 'device'}`;
  function history() {
    try { const h = JSON.parse(localStorage.getItem(histKey()) || '[]'); return Array.isArray(h) ? h : []; }
    catch (_) { return []; }
  }
  function remember(r) {
    try { localStorage.setItem(histKey(), JSON.stringify([r, ...history()].slice(0, HISTORY_MAX))); } catch (_) { /* storage full or blocked */ }
  }
  function navButton(pane) {
    return document.querySelector(`.client-drawer .nav button[data-pane="${pane}"]`) || document.querySelector(`.nav button[data-pane="${pane}"]`);
  }
  function openPane(pane) {
    const b = navButton(pane);
    if (b) b.click();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  /* ------------------------------------------------------------------ data */
  async function loadPlan() {
    const acc = account();
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token || !window.TechGeekSupabase || (st.planAcct === acc && st.plan !== null)) return;
    try {
      const { data } = await window.TechGeekSupabase.rpc('client_portal_get_data', { p_token: token });
      if (data?.ok) {
        st.plan = parsePlan(data.client?.speed);
        st.planAcct = acc;
        renderInfo();
      }
    } catch (_) { /* plan is optional */ }
  }
  /* ------------------------------------------------------------------ gauge */
  function gaugeSvg() {
    const cx = 120;
    const cy = 120;
    const labels = TICKS.map((t, i) => {
      const a = (135 + 270 * (i / (TICKS.length - 1))) * Math.PI / 180;
      const x = cx + (R + 21) * Math.cos(a);
      const y = cy + (R + 21) * Math.sin(a);
      return `<text x="${x.toFixed(1)}" y="${(y + 3.5).toFixed(1)}" text-anchor="middle">${t}${i === TICKS.length - 1 ? '+' : ''}</text>`;
    }).join('');
    return `<svg viewBox="0 0 240 240" class="st-svg" aria-hidden="true">
        <defs>
          <linearGradient id="stGradDown" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#1596c8"/><stop offset="1" stop-color="#14c2b0"/></linearGradient>
          <linearGradient id="stGradUp" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#6d4de6"/><stop offset="1" stop-color="#b061e8"/></linearGradient>
        </defs>
        <circle class="st-track" cx="${cx}" cy="${cy}" r="${R}" stroke-dasharray="${(C * SWEEP).toFixed(2)} ${C.toFixed(2)}" transform="rotate(135 ${cx} ${cy})"/>
        <circle id="stArc" class="st-arc" stroke="url(#stGradDown)" cx="${cx}" cy="${cy}" r="${R}" stroke-dasharray="0 ${C.toFixed(2)}" transform="rotate(135 ${cx} ${cy})"/>
        <g class="st-ticks">${labels}</g>
      </svg>`;
  }
  function drawGauge() {
    const arc = $('stArc');
    if (arc) {
      arc.setAttribute('stroke-dasharray', `${(C * SWEEP * frac(st.shown)).toFixed(2)} ${C.toFixed(2)}`);
      arc.setAttribute('stroke', st.phase === 'upload' ? 'url(#stGradUp)' : 'url(#stGradDown)');
    }
    const n = $('stNum');
    if (n) n.textContent = fmt(st.shown > 0 ? st.shown : 0);
  }
  function animate() {
    cancelAnimationFrame(st.raf);
    const step = () => {
      const d = st.target - st.shown;
      st.shown = Math.abs(d) < 0.01 ? st.target : st.shown + d * 0.12;
      drawGauge();
      if (st.shown !== st.target || st.running) st.raf = requestAnimationFrame(step);
    };
    st.raf = requestAnimationFrame(step);
  }

  /* ------------------------------------------------------------------ render */
  function pane() {
    let p = $(PANE);
    if (!p) {
      const wrap = document.querySelector('.wrap');
      if (!wrap) return null;
      p = document.createElement('section');
      p.id = PANE;
      p.className = 'pane';
      const billing = $('billingPane');
      if (billing) wrap.insertBefore(p, billing); else wrap.appendChild(p);
    }
    return p;
  }

  function render() {
    const p = pane();
    if (!p) return;
    p.innerHTML = `
      <div class="pane-heading"><div><h1>Speed Test</h1><p>Check your TechGeekPH internet speed right here in the app.</p></div></div>
      <section class="section st-card">
        <div class="st-top">
          <div class="st-brand">
            <span class="st-logo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17a8 8 0 1 1 16 0"/><path d="m12 17 4.5-5"/><circle cx="12" cy="17" r="1.3"/></svg></span>
            <div><b>TechGeekPH Speed Test</b><small id="stServer"></small></div>
          </div>
          <span class="st-plan" id="stPlan" hidden></span>
        </div>
        <div class="st-stage">
          <div class="st-gauge">${gaugeSvg()}<div class="st-center" id="stCenter"></div></div>
        </div>
        <div class="st-stats">
          <div class="st-stat st-down"><small><i></i>Download</small><b id="stDown">—</b><em>Mbps</em></div>
          <div class="st-stat st-up"><small><i></i>Upload</small><b id="stUp">—</b><em>Mbps</em></div>
          <div class="st-stat st-ping"><small><i></i>Ping</small><b id="stPing">—</b><em id="stJitter">ms</em></div>
        </div>
        <div id="stVerdict" class="st-verdict" role="status" hidden></div>
        <div class="st-actions" id="stActions" hidden>
          <button type="button" class="btn primary" id="stAgain">Test again</button>
          <button type="button" class="btn secondary" id="stReport">Message Support</button>
        </div>
        <label class="st-note" style="display:flex;align-items:flex-start;gap:8px"><input id="stConsent" type="checkbox" style="flex:none;margin-top:3px"><span>I agree to the <a href="https://www.measurementlab.net/privacy/" target="_blank" rel="noopener noreferrer">M-Lab data policy</a>, including retention and public release of my IP address and measurement results.</span></label>
        <p class="st-note">Powered by Measurement Lab (NDT7). Allow about 20–40 seconds. This test may use substantial mobile data; connect to Wi-Fi first.</p>
      </section>
      <section class="section st-card" id="stHistory"></section>
      <section class="section st-card st-tips">
        <h2>For the most accurate result</h2>
        <ul>
          <li>Connect to your TechGeekPH Wi-Fi and stay close to the modem — walls and distance lower Wi-Fi speed.</li>
          <li>Use the 5GHz Wi-Fi if your phone supports it; it is much faster than 2.4GHz.</li>
          <li>Pause downloads, streaming and video calls on other devices while testing.</li>
          <li>For your full plan speed, test from a computer connected to the modem by LAN cable.</li>
        </ul>
      </section>`;
    $('stAgain').addEventListener('click', start);
    $('stReport').addEventListener('click', report);
    renderInfo();
    renderCenter();
    renderStats();
    renderVerdict();
    renderHistory();
    drawGauge();
  }

  function renderInfo() {
    const s = $('stServer');
    if (s) s.textContent = st.server ? `Test server: ${st.server} · M-Lab` : 'Powered by Measurement Lab (NDT7)';
    const pl = $('stPlan');
    if (pl) { pl.hidden = !st.plan; pl.textContent = st.plan ? `Your plan: ${st.plan} Mbps` : ''; }
  }

  function renderCenter() {
    const c = $('stCenter');
    if (!c) return;
    if (st.running) {
      const label = st.phase === 'latency' ? 'Ping' : st.phase === 'upload' ? 'Upload' : st.phase === 'download' ? 'Download' : 'Starting';
      c.innerHTML = `<div class="st-phase ${esc(st.phase)}">${esc(label)}</div><div class="st-num" id="stNum">${fmt(st.shown)}</div><div class="st-unit">Mbps</div>
        <button type="button" class="st-stop" id="stStop">Stop</button>`;
      $('stStop').addEventListener('click', () => stop('Test stopped. Tap GO to test again.'));
    } else if (st.result) {
      c.innerHTML = `<div class="st-phase done">Download</div><div class="st-num" id="stNum">${fmt(st.result.down)}</div><div class="st-unit">Mbps</div>`;
    } else {
      c.innerHTML = `<button type="button" class="st-go" id="stGo" aria-label="Start speed test">GO</button>`;
      $('stGo').addEventListener('click', start);
    }
  }

  function renderStats() {
    const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
    set('stDown', fmt(st.down));
    set('stUp', fmt(st.up));
    set('stPing', fmtMs(st.ping));
    set('stJitter', 'ms · min RTT');
    document.querySelectorAll('.st-stat').forEach((el) => el.classList.remove('is-live'));
    const live = st.running && ({ download: '.st-down', upload: '.st-up', latency: '.st-ping' })[st.phase];
    if (live) document.querySelector(live)?.classList.add('is-live');
  }

  function renderVerdict() {
    const v = $('stVerdict');
    const a = $('stActions');
    if (!v || !a) return;
    a.hidden = st.running || !(st.result || st.message);
    const rep = $('stReport');
    if (st.message && !st.result) {
      v.hidden = false; v.className = 'st-verdict warn'; v.textContent = st.message;
      if (rep) rep.hidden = true;
      return;
    }
    if (!st.result) { v.hidden = true; return; }
    const r = st.result;
    let kind = 'ok';
    let text;
    if (r.plan && r.down != null) {
      const pct = Math.round((r.down / r.plan) * 100);
      if (pct >= 80) text = `This single-stream test measured about ${pct}% of your ${r.plan} Mbps plan.`;
      else if (pct >= 50) { kind = 'mid'; text = `This single-stream test measured about ${pct}% of your ${r.plan} Mbps plan. Wi-Fi and the network path can affect the result.`; }
      else { kind = 'warn'; text = `Measured ${pct}% of your ${r.plan} Mbps plan on this single-stream test. Try 5GHz Wi-Fi or a wired test. If still slow, contact Support; this result alone does not prove a line fault.`; }
    } else if (r.down != null) {
      text = r.down >= 25 ? 'Test complete. Results reflect the single-stream network path to M-Lab.' : 'Low measured throughput. Try a wired or 5GHz Wi-Fi test and contact Support if needed.';
      if (r.down < 25) kind = 'warn';
    }
    v.hidden = !text;
    v.className = `st-verdict ${kind}`;
    v.textContent = text || '';
    if (rep) rep.hidden = kind === 'ok';
  }

  function renderHistory() {
    const box = $('stHistory');
    if (!box) return;
    const h = history();
    if (!h.length) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = `<h2>Recent tests</h2><p class="section-sub">Saved on this device.</p>
      <div class="st-hist"><div class="st-hrow st-hhead"><span>When</span><span>Download</span><span>Upload</span><span>Ping</span></div>
      ${h.map((r) => `<div class="st-hrow"><span>${esc(when(r.at))}<br><small>${r.provider === 'mlab' ? 'M-Lab' : 'Cloudflare (prior)'}</small></span><span><b>${fmt(r.down)}</b> Mbps</span><span><b>${fmt(r.up)}</b> Mbps</span><span>${fmtMs(r.ping)} ms</span></div>`).join('')}</div>`;
  }

  function renderAll() {
    renderCenter();
    renderStats();
    renderVerdict();
    drawGauge();
  }

  /* ------------------------------------------------------------------ test */
  // Run the upstream NDT7 workers in the client's browser. Blob workers keep
  // the worker same-origin even when the portal JS is served from GitHub Pages.
  function direction(run, type, urls) {
    return new Promise((resolve, reject) => {
      if (st.engine !== run) { reject(new Error('Stopped')); return; }
      let worker, objectURL, timer, latest = null, serverRate = null, settled = false;
      const finish = (err, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (worker) worker.terminate();
        if (objectURL) URL.revokeObjectURL(objectURL);
        if (run.cancelDirection === cancel) run.cancelDirection = null;
        if (err) reject(err); else resolve(value);
      };
      const cancel = () => finish(new Error('Stopped'));
      run.cancelDirection = cancel;
      try {
        objectURL = URL.createObjectURL(new Blob([WORKER_SOURCE[type]], { type: 'text/javascript' }));
        worker = new Worker(objectURL);
        timer = setTimeout(() => finish(new Error('Test server timed out')), 15000);
        worker.onerror = () => finish(new Error('Test worker could not run'));
        worker.onmessage = ({data:m}) => {
          if (st.engine !== run || settled) return;
          if (m.MsgType === 'error') return finish(new Error('Test server connection failed'));
          if (m.MsgType === 'start') {
            clearTimeout(timer);
            timer = setTimeout(() => finish(new Error('Test server timed out')), 15000);
          }
          if (m.MsgType === 'measurement') {
            if (m.Source === 'client') {
              const v = m.ClientData?.MeanClientMbps;
              if (Number.isFinite(v) && v >= 0) latest = v;
            } else if (m.Source === 'server') {
              try {
                const data = JSON.parse(m.ServerMessage);
                const rtt = data.TCPInfo?.MinRTT;
                if (Number.isFinite(rtt) && rtt > 0) st.ping = Math.min(st.ping ?? Infinity, rtt / 1000);
                const bytes = data.AppInfo?.NumBytes, elapsed = data.AppInfo?.ElapsedTime;
                if (type === 'upload' && Number.isFinite(bytes) && bytes >= 0 && Number.isFinite(elapsed) && elapsed > 0) serverRate = 8 * bytes / elapsed;
              } catch (_) { /* optional diagnostics */ }
            }
            const value = type === 'upload' ? (serverRate ?? latest) : latest;
            if (value !== null) {
              if (type === 'download') st.down = value; else st.up = value;
              st.target = value;
            }
            renderStats();
          }
          if (m.MsgType === 'complete') {
            const value = type === 'upload' ? (serverRate ?? latest) : latest;
            if (value === null) finish(new Error('No measurement received'));
            else finish(null, value);
          }
        };
        worker.postMessage(urls);
      } catch (err) { finish(err); }
    });
  }
  async function start() {
    if (st.running) return;
    if (!$('stConsent')?.checked) {
      st.message = 'Please agree to the M-Lab data policy before starting.';
      renderVerdict();
      $('stConsent')?.focus();
      return;
    }
    const run = { controller: new AbortController(), cancelDirection: null, account: account() };
    st.engine = run;
    st.running = true; st.phase = 'starting'; st.result = null; st.message = '';
    st.down = st.up = st.ping = st.jitter = null;
    st.server = ''; st.shown = st.target = 0;
    renderInfo(); renderAll(); animate(); loadPlan();
    let locateTimer;
    try {
      const locate = new URL(MLAB_LOCATE);
      locate.searchParams.set('client_name','techgeekph-client');
      locate.searchParams.set('client_version','20261209-mlab1');
      locateTimer = setTimeout(() => run.controller.abort(), 12000);
      const res = await fetch(locate, { signal: run.controller.signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
      if (!res.ok) throw new Error('M-Lab is temporarily unavailable');
      const choice = (await res.json()).results?.[0];
      clearTimeout(locateTimer);
      if (st.engine !== run) return;
      const urls = {};
      for (const type of ['download','upload']) {
        const raw = choice?.urls?.['wss:///ndt/v7/' + type];
        const url = new URL(raw);
        if (url.protocol !== 'wss:' || !url.hostname.endsWith('.measurement-lab.org') || url.pathname !== '/ndt/v7/' + type) throw new Error('Invalid M-Lab server');
        urls['///ndt/v7/' + type] = url.href;
      }
      st.server = [choice.location?.city, choice.location?.country].filter(Boolean).join(', ') || new URL(urls['///ndt/v7/download']).hostname;
      renderInfo();
      st.phase = 'download'; renderCenter(); renderStats();
      st.down = await direction(run, 'download', urls);
      if (st.engine !== run) return;
      st.phase = 'upload'; st.shown = st.target = 0; renderCenter(); renderStats();
      st.up = await direction(run, 'upload', urls);
      if (st.engine !== run || run.account !== account()) return;
      const r = { at: Date.now(), down: st.down, up: st.up, ping: st.ping, plan: st.plan, provider: 'mlab' };
      st.engine = null; st.running = false; st.result = r; st.phase = 'done'; st.target = r.down || 0;
      remember({ at:r.at, down:r.down, up:r.up, ping:r.ping, provider:r.provider });
      renderHistory(); renderAll(); animate();
    } catch (_) {
      if (st.engine === run) stop('M-Lab test could not finish. Check your connection and try again.');
    } finally { clearTimeout(locateTimer); }
  }

  function stop(message) {
    const run = st.engine;
    st.engine = null;
    if (run) { run.controller.abort(); run.cancelDirection?.(); }
    st.running = false; st.phase = 'idle'; st.result = null; st.message = message || '';
    st.down = st.up = st.ping = st.jitter = null; st.target = 0;
    renderAll(); animate();
  }

  function report() {
    const r = st.result;
    const text = r
      ? `Hi TechGeekPH, my M-Lab speed test shows ${fmt(r.down)} Mbps download, ${fmt(r.up)} Mbps upload, ${fmtMs(r.ping)} ms ping${r.plan ? ` (plan: ${r.plan} Mbps)` : ''}. Can you check my connection?`
      : 'Hi TechGeekPH, my internet seems slow. Can you check my connection?';
    openPane('chatPane');
    let tries = 0;
    const fill = () => {
      const box = $('tgChatText');
      if (box && !box.disabled) {
        if (!box.value.trim()) { box.value = text; box.dispatchEvent(new Event('input', { bubbles: true })); }
        box.focus({ preventScroll: true });
      } else if (++tries < 20) setTimeout(fill, 150);
    };
    setTimeout(fill, 150);
  }

  /* ------------------------------------------------------------------ start */
  function init() {
    if (!document.querySelector('.wrap')) { setTimeout(init, 200); return; }
    render();
    // "Run Speed Test" buttons (Home) and anything else marked data-open-pane.
    document.addEventListener('click', (e) => {
      const t = e.target.closest && e.target.closest('[data-open-pane]');
      if (t) { e.preventDefault(); openPane(t.dataset.openPane); return; }
      const nav = e.target.closest && e.target.closest(`[data-pane="${PANE}"]`);
      if (nav) { loadPlan(); }
    });
    // A test left running in the background would report wrong numbers.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && st.running) stop('Test stopped because the app was in the background. Tap Test again.');
    });
    const top = $('topAccount');
    if (top) new MutationObserver(() => {
      if (st.engine && st.engine.account !== account()) stop('Account changed. Please test again.');
      if (account() !== st.planAcct) { st.plan = null; renderInfo(); renderHistory(); }
    }).observe(top, { childList: true, characterData: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();

/* Upstream ndt7-js license:
                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "{}"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright {yyyy} {name of copyright owner}

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.

*/
