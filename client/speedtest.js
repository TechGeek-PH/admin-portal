/* TechGeekPH Client Portal — Speed Test (pane "speedPane").
   A TechGeekPH-branded speed test that runs inside the portal / app instead of sending clients to speedtest.net.
   Measurement: the open-source @cloudflare/speedtest engine (MIT, vendored in client/vendor/), which measures
   ping, jitter, download and upload against Cloudflare's nearest server — no TechGeekPH server needed.
   Shows the result against the client's plan speed (from client_portal_get_data), keeps the last 5 results on the
   device, and can hand a slow result to Chat Support. Nothing is downloaded until the client taps GO. */
(() => {
  'use strict';
  if (window.__tgSpeedTest) return;
  window.__tgSpeedTest = true;

  const LIB = 'https://techgeek-ph.github.io/admin-portal/client/vendor/cf-speedtest-1.17.0.js';
  const TOKEN_KEY = 'tg_client_portal_token';
  const PANE = 'speedPane';
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const account = () => ($('topAccount')?.textContent || '').trim();

  // Ping first, then every download size, then every upload size (like the speed tests clients know).
  // Each direction stops growing once a single request takes ≥1 s, so slow lines use little data.
  const MEASUREMENTS = [
    { type: 'latency', numPackets: 1 },
    { type: 'download', bytes: 1e5, count: 1, bypassMinDuration: true },
    { type: 'latency', numPackets: 20 },
    { type: 'download', bytes: 1e5, count: 8 },
    { type: 'download', bytes: 1e6, count: 8 },
    { type: 'download', bytes: 1e7, count: 6 },
    { type: 'download', bytes: 2.5e7, count: 4 },
    { type: 'download', bytes: 1e8, count: 3 },
    { type: 'upload', bytes: 1e5, count: 8 },
    { type: 'upload', bytes: 1e6, count: 6 },
    { type: 'upload', bytes: 1e7, count: 4 },
    { type: 'upload', bytes: 2.5e7, count: 3 },
    { type: 'upload', bytes: 5e7, count: 2 },
  ];
  const TICKS = [0, 5, 10, 25, 50, 100, 200, 300, 500];
  const R = 90;
  const C = 2 * Math.PI * R;
  const SWEEP = 0.75; // 270° gauge
  const HISTORY_MAX = 5;

  const st = {
    lib: null, engine: null, phase: 'idle', running: false, shown: 0, target: 0, raf: 0,
    down: null, up: null, ping: null, jitter: null, errors: 0, plan: null, planAcct: '', server: '',
    result: null, message: '',
  };

  /* ------------------------------------------------------------------ helpers */
  const mbps = (bps) => (Number.isFinite(bps) && bps > 0 ? bps / 1e6 : null);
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
  async function loadServer() {
    if (st.server) return;
    try {
      const r = await fetch('https://speed.cloudflare.com/meta', { cache: 'no-store', credentials: 'omit' });
      const m = r.ok ? await r.json() : null;
      const place = [m?.city, m?.country].filter(Boolean).join(', ');
      if (place) { st.server = place; renderInfo(); }
    } catch (_) { /* keep the generic label */ }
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
        <p class="st-note">Tap GO to start. A test takes about 30 seconds. On mobile data it uses roughly 30–150 MB, depending on your speed.</p>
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
    if (s) s.textContent = st.server ? `Test server: ${st.server} · Cloudflare network` : 'Test server: nearest Cloudflare server';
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
    set('stJitter', st.jitter != null ? `ms · jitter ${Math.round(st.jitter)} ms` : 'ms');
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
      if (pct >= 80) text = `Great — you're getting ${Math.min(pct, 100)}% of your ${r.plan} Mbps plan.`;
      else if (pct >= 50) { kind = 'mid'; text = `Good — about ${pct}% of your ${r.plan} Mbps plan. Wi-Fi distance, walls and other devices can lower the speed you see on a phone.`; }
      else { kind = 'warn'; text = `Slower than your ${r.plan} Mbps plan (${pct}%). Move closer to the modem or switch to 5GHz Wi-Fi, then test again. Still slow? Message Support and we'll check your line.`; }
    } else if (r.down != null) {
      text = r.down >= 25 ? 'Your connection is working well.' : 'Your connection looks slow. Move closer to the modem and test again, or message Support.';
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
      ${h.map((r) => `<div class="st-hrow"><span>${esc(when(r.at))}</span><span><b>${fmt(r.down)}</b> Mbps</span><span><b>${fmt(r.up)}</b> Mbps</span><span>${fmtMs(r.ping)} ms</span></div>`).join('')}</div>`;
  }

  function renderAll() {
    renderCenter();
    renderStats();
    renderVerdict();
    drawGauge();
  }

  /* ------------------------------------------------------------------ test */
  async function start() {
    if (st.running) return;
    st.running = true;
    st.phase = 'starting';
    st.result = null;
    st.message = '';
    st.down = st.up = st.ping = st.jitter = null;
    st.errors = 0;
    st.shown = st.target = 0;
    renderAll();
    animate();
    loadPlan();
    loadServer();
    try {
      if (!st.lib) st.lib = (await import(LIB)).default;
    } catch (_) {
      return stop("The speed test couldn't load. Check your internet connection and try again.");
    }
    if (!st.running) return; // stopped while loading
    const engine = new st.lib({
      autoStart: false,
      measurements: MEASUREMENTS,
      logAimApiUrl: null,
      abortTestDuration: 75000,
      abortRequestDuration: 20000,
    });
    st.engine = engine;
    engine.onPhaseChange = ({ measurement }) => {
      if (st.engine !== engine) return;
      const t = measurement?.type;
      if (t && t !== st.phase) {
        st.phase = t;
        if (t === 'upload') { st.target = 0; st.shown = 0; }
        renderCenter();
        renderStats();
      }
    };
    engine.onResultsChange = ({ type }) => {
      if (st.engine !== engine) return;
      const res = engine.results;
      if (type === 'latency') {
        st.ping = res.getUnloadedLatency() ?? st.ping;
        st.jitter = res.getUnloadedJitter() ?? st.jitter;
      } else if (type === 'download') {
        const pts = res.getDownloadBandwidthPoints();
        st.down = mbps(res.getDownloadBandwidth()) ?? mbps(pts[pts.length - 1]?.bps) ?? st.down;
        if (st.phase === 'download') st.target = st.down || 0;
      } else if (type === 'upload') {
        const pts = res.getUploadBandwidthPoints();
        st.up = mbps(res.getUploadBandwidth()) ?? mbps(pts[pts.length - 1]?.bps) ?? st.up;
        if (st.phase === 'upload') st.target = st.up || 0;
      }
      renderStats();
    };
    engine.onError = () => { st.errors += 1; };
    engine.onFinish = (results) => {
      if (st.engine !== engine) return;
      const s = results.getSummary();
      const r = {
        at: Date.now(),
        down: mbps(s.download) ?? st.down,
        up: mbps(s.upload) ?? st.up,
        ping: s.latency ?? st.ping,
        jitter: s.jitter ?? st.jitter,
        plan: st.plan,
      };
      st.engine = null;
      st.running = false;
      if (r.down == null && r.up == null) {
        st.message = "We couldn't reach the test server. Check that you're online, then tap Test again.";
        st.target = 0;
      } else {
        st.result = r;
        st.down = r.down; st.up = r.up; st.ping = r.ping; st.jitter = r.jitter;
        st.phase = 'done';
        st.target = r.down || 0;
        remember({ at: r.at, down: r.down, up: r.up, ping: r.ping });
        renderHistory();
      }
      renderAll();
      animate();
    };
    engine.play();
  }

  function stop(message) {
    const e = st.engine;
    st.engine = null;
    if (e) { try { e.pause(); } catch (_) { /* ignore */ } }
    st.running = false;
    st.phase = 'idle';
    st.result = null;
    st.message = message || '';
    st.target = 0;
    renderAll();
    animate();
  }

  function report() {
    const r = st.result;
    const text = r
      ? `Hi TechGeekPH, my speed test shows ${fmt(r.down)} Mbps download, ${fmt(r.up)} Mbps upload, ${fmtMs(r.ping)} ms ping${r.plan ? ` (plan: ${r.plan} Mbps)` : ''}. Can you check my connection?`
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
      if (nav) { loadPlan(); loadServer(); }
    });
    // A test left running in the background would report wrong numbers.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && st.running) stop('Test stopped because the app was in the background. Tap Test again.');
    });
    const top = $('topAccount');
    if (top) new MutationObserver(() => {
      if (account() !== st.planAcct) { st.plan = null; renderInfo(); renderHistory(); }
    }).observe(top, { childList: true, characterData: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
