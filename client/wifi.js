/* TechGeekPH Client Portal — "My Wi-Fi".
   The client's own Wi-Fi: network names, the password on record (hidden until Show), the devices TechGeekPH last saw on
   the modem, and a form to change the Wi-Fi name / password from anywhere (mobile data included).
   Data: client_portal_get_wifi + client_portal_get_devices (session token checked by the database).
   Changes and device refreshes go to the TechGeekPH router service, which checks the same token, applies the change on
   the modem, limits it (3 changes a day, one refresh every 10 minutes) and notifies the client's chat and staff.
   Opening this tab (or returning to it) does the "Connect to my modem" read by itself whenever the modem is already
   known online and there isn't a fresh enough read on hand — see maybeAutoConnect(). The manual button stays as a
   fallback for when that can't run (modem offline, rate-limited) or needs a retry. */
(() => {
  'use strict';
  if (window.__tgWifiPortal) return;
  window.__tgWifiPortal = true;

  const TOKEN_KEY = 'tg_client_portal_token';
  const AGENT = 'https://168-144-140-192.sslip.io/api/portal/wifi';
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const token = () => localStorage.getItem(TOKEN_KEY) || '';
  const when = (v) => {
    if (!v) return '';
    try { return new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(v)); }
    catch (_) { return String(v); }
  };
  const ago = (v) => {
    if (!v) return '';
    const m = Math.round((Date.now() - new Date(v).getTime()) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h} hr ago`;
    return when(v);
  };
  const ICON = {
    wifi: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 8.6a14 14 0 0 1 19 0M5.6 12a9.5 9.5 0 0 1 12.8 0M8.8 15.3a5 5 0 0 1 6.4 0"/><circle cx="12" cy="18.6" r="1.3"/></svg>',
    lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.2"/><path d="M8.3 10.5V7.8a3.7 3.7 0 0 1 7.4 0v2.7"/></svg>',
    phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="2.8" width="10" height="18.4" rx="2.2"/><path d="M10.8 17.8h2.4"/></svg>',
    lan: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4" width="17" height="11" rx="1.8"/><path d="M9 20h6M12 15v5"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.3-4.6L4 8.5M4 4v4.5h4.5M4 13a8 8 0 0 0 14.3 4.6L20 15.5M20 20v-4.5h-4.5"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    router: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 16.5h.01M10.5 16.5h.01M15.5 13V8.5"/><path d="M12.6 6.4a4 4 0 0 1 5.8 0M10.5 4.2a7 7 0 0 1 10 0"/></svg>',
    link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  };
  // Changing the Wi-Fi starts with "Connect to my modem": a live read of the modem (the same as Refresh in
  // Connected devices) that loads the current Wi-Fi name. A read in the last 10 minutes counts as connected,
  // and a connection made on this page stays open for 30 minutes (longer while the client is typing).
  const READ_FRESH_MS = 10 * 60 * 1000;
  const CONNECT_KEEP_MS = 30 * 60 * 1000;
  const CONNECT_CLEARS = new Set(['NOT_CHECKED']); // reasons a live read can resolve
  const STEPS = [[0, 'Connecting to your modem'], [6, 'Signing in securely'], [14, 'Loading your Wi-Fi settings']];
  const BANDS = [
    { key: '2.4GHz', label: 'Wi-Fi 2.4GHz', cls: 'b24', icon: 'phone' },
    { key: '5GHz', label: 'Wi-Fi 5GHz', cls: 'b5', icon: 'phone' },
    { key: 'LAN', label: 'Cable (LAN)', cls: 'blan', icon: 'lan' },
    { key: 'Wi-Fi', label: 'Wi-Fi', cls: 'bwifi', icon: 'phone' },
    { key: '', label: 'Connected', cls: 'bother', icon: 'phone' },
  ];
  const bandOf = (b) => BANDS.find((x) => x.key === (b || '')) || BANDS[BANDS.length - 1];
  const REASONS = {
    DISCONNECTED: 'This account is disconnected.',
    NO_ROUTER_LOGIN: "Online Wi-Fi changes aren't set up for your modem yet. Message TechGeekPH Support and we'll change it for you.",
    NOT_CHECKED: "Your modem is being checked for online Wi-Fi changes. Please try again later, or message Support and we'll change it for you.",
    ROUTER_NOT_SUPPORTED: "Your modem model can't be changed online yet. Message TechGeekPH Support and we'll change it for you.",
    OFFLINE: 'Your modem looks offline right now. Make sure it is powered on, then try again.',
    DAILY_LIMIT: "You've reached today's limit of 3 Wi-Fi changes. You can change it again tomorrow.",
  };

  const st = {
    wifi: null, devices: null, missing: false, account: null, loading: false, saving: false, refreshing: false, shown: {},
    conn: { at: 0, touched: 0, acct: '' }, connecting: false, connStarted: 0, connErr: '',
  };

  async function rpc(name, args) {
    const db = window.TechGeekSupabase;
    if (!db) throw new Error('not ready');
    const { data, error } = await db.rpc(name, args);
    if (error) throw error;
    return data;
  }

  async function agent(body) {
    const r = await fetch(AGENT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: token(), ...body }),
      credentials: 'omit',
      cache: 'no-store',
    });
    let out = {};
    try { out = await r.json(); } catch (_) { /* empty */ }
    if (!r.ok) throw new Error(typeof out.detail === 'string' ? out.detail : 'The Wi-Fi service is not available right now. Please try again later.');
    return out;
  }

  /* ------------------------------------------------------------------ data */
  // `auto` lets a caller ask for the "Connect to my modem" read to start by itself right after
  // the data loads, instead of waiting for a tap — see maybeAutoConnect() below.
  async function load(force = false, auto = false) {
    if (!token() || st.loading) return;
    const acc = ($('topAccount')?.textContent || '').trim();
    if (!force && st.wifi && acc === st.account && Date.now() - (st.at || 0) < 30000) return;
    st.loading = true;
    try {
      const [w, d] = await Promise.all([
        rpc('client_portal_get_wifi', { p_token: token() }).catch((e) => ({ __error: e })),
        rpc('client_portal_get_devices', { p_token: token() }).catch(() => null),
      ]);
      if (w && w.__error) {
        st.missing = /could not find|function|schema cache/i.test(String(w.__error?.message || ''));
        st.wifi = null;
      } else if (w && w.ok) {
        st.wifi = w;
        st.missing = false;
      } else {
        st.wifi = null;
      }
      st.devices = d && d.ok ? d : null;
      st.account = acc;
      st.at = Date.now();
    } finally {
      st.loading = false;
      render();
      if (auto) maybeAutoConnect();
    }
  }

  /* ------------------------------------------------------------------ helpers */
  // When the modem was last read (0 = not connected): this page's own connection, or any read in the last 10 minutes.
  function connectedAt() {
    const now = Date.now();
    const c = st.conn;
    const mine = c.acct === st.account && now - Math.max(c.at, c.touched) < CONNECT_KEEP_MS ? c.at : 0;
    const read = st.devices?.updated_at ? new Date(st.devices.updated_at).getTime() : 0;
    return Math.max(mine, read && now - read < READ_FRESH_MS ? read : 0);
  }
  // Seconds until the modem may be read again (one read every 10 minutes), counted from when the data was loaded.
  function waitLeft() {
    const w = Number(st.wifi?.refresh_wait_s || 0);
    return Math.max(0, Math.ceil(w - (Date.now() - (st.at || Date.now())) / 1000));
  }
  function wifiPaneActive() {
    const p = $('wifiPane');
    return Boolean(p && p.classList.contains('active'));
  }
  // Does, by itself, what the "Connect to my modem" button would do — so most clients never have
  // to tap it. Fires only when the client is actually looking at My Wi-Fi (not from the quiet
  // 5-minute background refresh), and only in exactly the cases where that button would be live
  // and enabled: modem already known online, not rate-limited, not already connected/connecting,
  // and the form would otherwise be waiting on a fresh read. A failed attempt still shows its
  // usual message and the manual button right under it, in case the client wants to try again.
  function maybeAutoConnect() {
    if (!wifiPaneActive()) return;
    const w = st.wifi;
    if (!w || st.connecting || st.refreshing || st.saving) return;
    if (!w.online || waitLeft() > 0) return;
    const showsConnect = (!w.can_change && CONNECT_CLEARS.has(w.reason)) || (w.can_change && !connectedAt());
    if (showsConnect) connectModem('auto');
  }
  async function loadFresh() {
    for (let i = 0; i < 100 && st.loading; i++) await new Promise((r) => setTimeout(r, 150));
    await load(true);
  }

  function deviceStats() {
    const list = st.devices?.devices || [];
    const counts = {};
    for (const d of list) counts[bandOf(d.band).key] = (counts[bandOf(d.band).key] || 0) + 1;
    return { list, counts, online: list.filter((d) => d.online !== false).length };
  }

  function copy(text, btn) {
    const done = () => { if (btn) { const t = btn.textContent; btn.textContent = 'Copied'; setTimeout(() => { btn.textContent = t; }, 1300); } };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    else fallbackCopy(text, done);
  }
  function fallbackCopy(text, done) {
    const a = document.createElement('textarea');
    a.value = text; a.setAttribute('readonly', ''); a.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(a); a.select();
    try { document.execCommand('copy'); done(); } catch (_) { /* ignore */ }
    a.remove();
  }

  function openPane() {
    const b = document.querySelector('.nav button[data-pane="wifiPane"]');
    if (b) b.click();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ------------------------------------------------------------------ home summary */
  function renderSummary() {
    const home = $('homePane');
    if (!home) return;
    let card = $('tgWifiSummary');
    if (!card) {
      card = document.createElement('section');
      card.id = 'tgWifiSummary';
      card.className = 'section wifi-summary';
      const after = home.querySelector('.cards');
      if (after && after.nextSibling) home.insertBefore(card, after.nextSibling); else home.appendChild(card);
    }
    const w = st.wifi;
    if (!w) { card.hidden = true; return; }
    card.hidden = false;
    const ds = deviceStats();
    const names = [w.ssid_24, w.ssid_5 && w.ssid_5 !== w.ssid_24 ? w.ssid_5 : null].filter(Boolean);
    card.innerHTML = `
      <div class="ws-main">
        <span class="ws-icon">${ICON.wifi}</span>
        <div class="ws-text">
          <small>My Wi-Fi</small>
          <b>${names.length ? esc(names.join(' · ')) : 'Wi-Fi name not on record yet'}</b>
          <span>${st.devices?.updated_at ? `${ds.list.length} device${ds.list.length === 1 ? '' : 's'} connected · checked ${esc(ago(st.devices.updated_at))}` : 'Connected devices appear after the next modem check'}</span>
        </div>
      </div>
      <button type="button" class="btn secondary ws-btn">Manage Wi-Fi ${ICON.arrow}</button>`;
    card.querySelector('.ws-btn').addEventListener('click', openPane);
  }

  /* ------------------------------------------------------------------ Wi-Fi pane */
  function pane() {
    let p = $('wifiPane');
    if (!p) {
      const wrap = document.querySelector('.wrap');
      if (!wrap) return null;
      p = document.createElement('section');
      p.id = 'wifiPane';
      p.className = 'pane';
      const billing = $('billingPane');
      if (billing) wrap.insertBefore(p, billing); else wrap.appendChild(p);
    }
    return p;
  }

  function netRow(band, name, pw) {
    const id = `pw${band.replace(/\W/g, '')}`;
    const shown = Boolean(st.shown[id]);
    return `
      <div class="wf-net">
        <div class="wf-net-band"><span class="wf-band ${band === '5GHz' ? 'b5' : 'b24'}">${band}</span></div>
        <div class="wf-net-cell">
          <small>Network name</small>
          <div class="wf-val"><b>${name ? esc(name) : '<em>Not on record</em>'}</b>${name ? `<button type="button" class="wf-mini" data-copy="${esc(name)}">Copy</button>` : ''}</div>
        </div>
        <div class="wf-net-cell">
          <small>Password</small>
          <div class="wf-val">${pw
            ? `<b class="wf-mono">${shown ? esc(pw) : '••••••••••'}</b><button type="button" class="wf-mini" data-show="${id}">${shown ? 'Hide' : 'Show'}</button><button type="button" class="wf-mini" data-copy="${esc(pw)}">Copy</button>`
            : '<em>Not on record</em>'}</div>
        </div>
      </div>`;
  }

  function devicesHtml() {
    const d = st.devices;
    const ds = deviceStats();
    const wait = waitLeft();
    const canRefresh = Boolean(st.wifi?.online) && wait <= 0 && !st.refreshing;
    const head = `
      <div class="wf-head">
        <div><h2>Connected devices</h2><p class="section-sub">${d?.updated_at ? `Last checked ${esc(when(d.updated_at))} (${esc(ago(d.updated_at))})` : 'No device list yet — tap Refresh to check your modem.'}</p></div>
        <button type="button" class="btn secondary wf-refresh" ${canRefresh ? '' : 'disabled'} title="${wait > 0 ? `Available again in ${Math.ceil(wait / 60)} min` : st.wifi?.online ? 'Check your modem now' : 'Your modem looks offline'}">${ICON.refresh}<span>${st.refreshing ? 'Checking…' : 'Refresh'}</span></button>
      </div>`;
    if (!ds.list.length) {
      return `${head}<div class="wf-empty">${d?.updated_at ? 'No devices were connected the last time we checked.' : 'Device list will appear here after your modem is checked.'}</div>`;
    }
    const chips = BANDS.filter((b) => ds.counts[b.key]).map((b) => `<span class="wf-chip"><i class="wf-dot ${b.cls}"></i>${esc(b.label)} · ${ds.counts[b.key]}</span>`).join('');
    const rows = ds.list.map((x) => {
      const b = bandOf(x.band);
      return `<div class="wf-dev">
        <span class="wf-dev-ico ${b.cls}">${ICON[b.icon]}</span>
        <div class="wf-dev-main"><b>${esc(x.name || 'Unnamed device')}</b><small>${esc(b.label)}${x.online === false ? ' · offline' : ''}</small></div>
      </div>`;
    }).join('');
    return `${head}<div class="wf-chips">${chips}</div><div class="wf-devs">${rows}</div>
      <p class="wf-foot">Don't recognise a device? Change your Wi-Fi password above — every device will need the new password to reconnect.</p>`;
  }

  function formHtml(w) {
    const used = Number(w.changes_today || 0);
    const left = Math.max(0, Number(w.change_limit || 3) - used);
    const same = !w.ssid_5 || w.ssid_5 === w.ssid_24;
    const head = `
      <div class="wf-head">
        <div><h2>Change Wi-Fi name or password</h2><p class="section-sub">Applied directly to your modem — works even when you're on mobile data.</p></div>
        <span class="wf-limit ${left ? '' : 'is-out'}">${left} of ${Number(w.change_limit || 3)} changes left today</span>
      </div>`;
    // Accounts that can't change online (disconnected, daily limit, unsupported modem…) only see the reason.
    if (!w.can_change && !CONNECT_CLEARS.has(w.reason)) {
      return `${head}<div class="wf-note wf-warn">${esc(REASONS[w.reason] || 'Online Wi-Fi changes are not available for this account right now.')}</div>`;
    }
    const at = connectedAt();
    if (!w.can_change || !at) return head + connectHtml(w);
    return `${head}
      <div class="wf-connected" role="status"><span class="wf-live"></span><div><b>Connected to your modem</b><small>${w.router_model ? `${esc(w.router_model)} · ` : ''}Wi-Fi settings loaded ${esc(ago(at))}</small></div></div>
      <form id="wfForm" class="wf-form" novalidate>
        <div class="wf-grid">
          <div class="field"><label for="wfSsid24">Wi-Fi name${same ? '' : ' (2.4GHz)'}</label><input id="wfSsid24" maxlength="32" autocomplete="off" spellcheck="false" value="${esc(w.ssid_24 || '')}" placeholder="e.g. Reyes Family WiFi"></div>
          <div class="field"><label for="wfPw24">New password${same ? '' : ' (2.4GHz)'}</label><div class="wf-pw"><input id="wfPw24" type="password" maxlength="63" autocomplete="new-password" spellcheck="false" placeholder="Leave blank to keep current"><button type="button" class="wf-mini" data-reveal="wfPw24">Show</button></div></div>
        </div>
        <label class="wf-check"><input id="wfSame" type="checkbox" ${same ? 'checked' : ''}><span>Use the same name and password for 5GHz</span></label>
        <div class="wf-grid wf-five" ${same ? 'hidden' : ''}>
          <div class="field"><label for="wfSsid5">Wi-Fi name (5GHz)</label><input id="wfSsid5" maxlength="32" autocomplete="off" spellcheck="false" value="${esc(w.ssid_5 || '')}"></div>
          <div class="field"><label for="wfPw5">New password (5GHz)</label><div class="wf-pw"><input id="wfPw5" type="password" maxlength="63" autocomplete="new-password" spellcheck="false" placeholder="Leave blank to keep current"><button type="button" class="wf-mini" data-reveal="wfPw5">Show</button></div></div>
        </div>
        <p class="wf-hint">Name: up to 32 letters, numbers or symbols. Password: 8–63 characters. Your devices will disconnect for a moment and must reconnect — with the new password if you change it.</p>
        <div id="wfMsg" class="notice" role="status"></div>
        <button id="wfSave" type="submit" class="btn primary wf-save">Save Wi-Fi changes</button>
      </form>`;
  }

  function stepsHtml() {
    const s = (Date.now() - st.connStarted) / 1000;
    const cur = STEPS.reduce((n, step, i) => (s >= step[0] ? i : n), 0);
    return STEPS.map(([, label], i) => {
      const cls = i < cur ? 'is-done' : i === cur ? 'is-on' : '';
      const text = i === STEPS.length - 1 && i === cur && s > 45 ? 'Your modem is slow to answer — still working (up to 2 minutes)' : label;
      return `<li class="${cls}"><i></i><span>${esc(text)}</span></li>`;
    }).join('');
  }

  function connectHtml(w) {
    const wait = waitLeft();
    let label = `${ICON.link}<span>Connect to my modem</span>`;
    let disabled = false;
    if (st.connecting) { label = '<span class="wf-spin"></span><span>Connecting…</span>'; disabled = true; }
    else if (!w.online) disabled = true;
    else if (wait > 0) { label = `<span>Try again in ${Math.ceil(wait / 60)} min</span>`; disabled = true; }
    const note = !w.online && !st.connecting ? `<div class="wf-note wf-warn">${esc(REASONS.OFFLINE)}</div>`
      : st.connErr && !st.connecting ? `<div class="notice show err">${esc(st.connErr)}</div>` : '';
    return `
      <div class="wf-connect" id="wfConnectBox">
        <div class="wf-connect-row">
          <span class="wf-connect-ico">${ICON.router}</span>
          <div class="wf-connect-text">
            <b>${st.connecting ? 'Connecting to your modem…' : 'Connect to your modem first'}</b>
            <span>${st.connecting ? 'This usually takes about 30 seconds. Please keep this page open.'
              : "We'll securely connect to your TechGeekPH modem and load your current Wi-Fi name. Then you can change your Wi-Fi name or password."}</span>
          </div>
        </div>
        ${st.connecting ? `<ol class="wf-steps" id="wfSteps">${stepsHtml()}</ol>` : ''}
        ${note}
        <button type="button" id="wfConnect" class="btn primary wf-connect-btn" ${disabled ? 'disabled' : ''}>${label}</button>
      </div>`;
  }

  function renderPane() {
    const p = pane();
    if (!p) return;
    const w = st.wifi;
    const heading = `<div class="pane-heading"><div><h1>My Wi-Fi</h1><p>See what's connected to your modem and change your Wi-Fi name or password anytime.</p></div></div>`;
    if (!w) {
      p.innerHTML = `${heading}<section class="section"><div class="wf-empty">${st.loading ? 'Loading your Wi-Fi details…' : st.missing ? 'Wi-Fi details will be available here soon.' : 'Wi-Fi details are not available right now. Pull to refresh or try again later.'}</div></section>`;
      return;
    }
    const keepForm = p.querySelector('#wfForm') && st.saving;
    if (keepForm) return; // don't wipe the form while a change is running
    const draft = takeDraft();
    const status = w.online ? '<span class="wf-status ok">Modem online</span>' : '<span class="wf-status bad">Modem offline</span>';
    p.innerHTML = `${heading}
      <section class="section wf-card">
        <div class="wf-head">
          <div><h2>Wi-Fi network</h2><p class="section-sub">${w.router_model ? `Modem: ${esc(w.router_model)}` : 'Your TechGeekPH modem'}</p></div>
          ${status}
        </div>
        <div class="wf-nets">
          ${netRow('2.4GHz', w.ssid_24, w.password_24)}
          ${netRow('5GHz', w.ssid_5, w.password_5)}
        </div>
        ${!w.ssid_24 && !w.ssid_5 ? '<p class="wf-foot">Your Wi-Fi details will show here after TechGeekPH checks your modem.</p>'
          : !w.password_24 && !w.password_5 ? '<p class="wf-foot">Your modem keeps its Wi-Fi password hidden. Forgot it? Set a new one below.</p>' : ''}
        ${w.last_change_at ? `<p class="wf-foot">Last change from the portal: ${esc(when(w.last_change_at))}${w.last_change_status === 'FAILED' ? ' (not completed)' : ''}.</p>` : ''}
      </section>
      <section class="section wf-card" id="wfChange">${formHtml(w)}</section>
      <section class="section wf-card" id="wfDevices">${devicesHtml()}</section>`;
    bindPane(p);
    putDraft(draft);
  }

  // What the client has typed survives the automatic reloads (every 5 minutes, on returning to the app).
  const DRAFT_IDS = ['wfSsid24', 'wfPw24', 'wfSsid5', 'wfPw5'];
  function takeDraft() {
    const form = $('wfForm');
    if (!form || form.dataset.dirty !== '1') return null;
    const d = { same: $('wfSame')?.checked };
    DRAFT_IDS.forEach((id) => { d[id] = $(id)?.value ?? ''; });
    return d;
  }
  function putDraft(d) {
    const form = $('wfForm');
    if (!d || !form) return;
    DRAFT_IDS.forEach((id) => { if ($(id)) $(id).value = d[id]; });
    const same = $('wfSame');
    if (same && same.checked !== d.same) { same.checked = d.same; same.dispatchEvent(new Event('change')); }
    form.dataset.dirty = '1';
  }

  function msg(text, kind = 'err') {
    const n = $('wfMsg');
    if (!n) return;
    n.textContent = text;
    n.className = text ? `notice show ${kind}` : 'notice';
  }

  function bindPane(p) {
    p.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => copy(b.dataset.copy, b)));
    p.querySelectorAll('[data-show]').forEach((b) => b.addEventListener('click', () => { st.shown[b.dataset.show] = !st.shown[b.dataset.show]; renderPane(); }));
    p.querySelectorAll('[data-reveal]').forEach((b) => b.addEventListener('click', () => {
      const i = $(b.dataset.reveal);
      if (!i) return;
      i.type = i.type === 'password' ? 'text' : 'password';
      b.textContent = i.type === 'password' ? 'Show' : 'Hide';
    }));
    const same = $('wfSame');
    if (same) same.addEventListener('change', () => {
      p.querySelector('.wf-five').hidden = same.checked;
      p.querySelector('label[for="wfSsid24"]').textContent = same.checked ? 'Wi-Fi name' : 'Wi-Fi name (2.4GHz)';
      p.querySelector('label[for="wfPw24"]').textContent = same.checked ? 'New password' : 'New password (2.4GHz)';
    });
    const form = $('wfForm');
    if (form) {
      form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
      form.addEventListener('input', () => { form.dataset.dirty = '1'; st.conn.touched = Date.now(); });
    }
    const ref = p.querySelector('.wf-refresh');
    if (ref) ref.addEventListener('click', () => connectModem('devices'));
    const con = $('wfConnect');
    if (con) con.addEventListener('click', () => connectModem('connect'));
  }

  const byteLen = (v) => new TextEncoder().encode(v).length;
  const PRINTABLE = /^[\x20-\x7E]+$/;

  function collect() {
    const w = st.wifi || {};
    const same = $('wfSame')?.checked;
    const s24 = ($('wfSsid24')?.value || '').trim();
    const p24 = $('wfPw24')?.value || '';
    const s5 = same ? s24 : ($('wfSsid5')?.value || '').trim();
    const p5 = same ? p24 : ($('wfPw5')?.value || '');
    for (const [v, label] of [[s24, 'Wi-Fi name'], [s5, '5GHz Wi-Fi name']]) {
      if (!v) return { error: `${label} can't be empty.` };
      if (byteLen(v) > 32 || !PRINTABLE.test(v)) return { error: `${label} must be up to 32 standard letters, numbers or symbols (no emoji).` };
    }
    for (const [v, label] of [[p24, 'Password'], [p5, '5GHz password']]) {
      if (v && (v.length < 8 || v.length > 63 || !PRINTABLE.test(v))) return { error: `${label} must be 8–63 standard characters (letters, numbers, symbols; no spaces at the ends).` };
      if (v && v !== v.trim()) return { error: `${label} can't start or end with a space.` };
    }
    const body = {};
    if (s24 !== (w.ssid_24 || '')) body.ssid_24 = s24;
    if (p24) body.wifi_password = p24;
    if (s5 !== (w.ssid_5 || '')) body.ssid_5 = s5;
    if (p5) body.wifi_password_5 = p5;
    if (!Object.keys(body).length) return { error: 'Nothing to change — type a new Wi-Fi name or password first.' };
    return { body };
  }

  function confirmBox(lines) {
    return new Promise((resolve) => {
      const wrap = document.createElement('div');
      wrap.className = 'wf-confirm';
      wrap.innerHTML = `<div class="wf-confirm-card" role="dialog" aria-modal="true" aria-labelledby="wfcT">
          <h3 id="wfcT">Change your Wi-Fi?</h3>
          <ul>${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
          <p>All devices will disconnect for a moment. Reconnect them${lines.some((l) => /password/i.test(l)) ? ' using the new password' : ''}. This can take up to 2 minutes — keep this page open.</p>
          <div class="wf-confirm-actions"><button type="button" class="btn secondary" data-no>Cancel</button><button type="button" class="btn primary" data-yes>Change Wi-Fi</button></div>
        </div>`;
      const done = (v) => { wrap.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
      const onKey = (e) => { if (e.key === 'Escape') done(false); };
      wrap.addEventListener('click', (e) => { if (e.target === wrap) done(false); });
      wrap.querySelector('[data-no]').addEventListener('click', () => done(false));
      wrap.querySelector('[data-yes]').addEventListener('click', () => done(true));
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(wrap);
      wrap.querySelector('[data-yes]').focus();
    });
  }

  async function submit() {
    if (st.saving || !$('wfForm')) return;
    msg('');
    const { body, error } = collect();
    if (error) return msg(error);
    const lines = [];
    if (body.ssid_24 !== undefined && body.ssid_24 === body.ssid_5) lines.push(`Wi-Fi name: ${body.ssid_24}`);
    else {
      if (body.ssid_24 !== undefined) lines.push(`2.4GHz name: ${body.ssid_24}`);
      if (body.ssid_5 !== undefined) lines.push(`5GHz name: ${body.ssid_5}`);
    }
    if (body.wifi_password && body.wifi_password === body.wifi_password_5) lines.push('New password for both bands');
    else {
      if (body.wifi_password) lines.push('New 2.4GHz password');
      if (body.wifi_password_5) lines.push('New 5GHz password');
    }
    if (!(await confirmBox(lines))) return;
    st.saving = true;
    const btn = $('wfSave');
    const form = $('wfForm');
    form?.querySelectorAll('input,button').forEach((x) => { x.disabled = true; });
    if (btn) btn.textContent = 'Updating your modem… (up to 2 minutes)';
    try {
      const r = await agent({ action: 'change', ...body });
      st.saving = false;
      if (form) form.dataset.dirty = ''; // show the modem's new settings, not what was typed
      st.conn.touched = Date.now();
      await loadFresh();
      msg(r.message || 'Wi-Fi updated.', 'ok');
    } catch (e) {
      st.saving = false;
      form?.querySelectorAll('input,button').forEach((x) => { x.disabled = false; });
      if (btn) btn.textContent = 'Save Wi-Fi changes';
      msg(e.message || 'Unable to change your Wi-Fi right now.');
      load(true).then(() => msg(e.message || 'Unable to change your Wi-Fi right now.'));
    }
  }

  // "Connect to my modem", "Refresh" in Connected devices, and maybeAutoConnect() above all start
  // the same live read of the modem — it fills in both the Wi-Fi form and the device list together.
  async function connectModem(source) {
    if (st.refreshing || st.connecting) return;
    const acct = st.account;
    st.refreshing = true;
    st.connecting = true;
    st.connErr = '';
    st.connStarted = Date.now();
    renderPane();
    const tick = setInterval(() => { const ol = $('wfSteps'); if (ol) ol.innerHTML = stepsHtml(); }, 1000);
    let ok = false;
    let note = '';
    try {
      const r = await agent({ action: 'refresh' });
      ok = true;
      note = r.message || 'Device list updated.';
    } catch (e) {
      note = e.message || "We couldn't reach your modem just now. Please try again later.";
    }
    clearInterval(tick);
    st.refreshing = false;
    st.connecting = false;
    if (ok) st.conn = { at: Date.now(), touched: 0, acct };
    else st.connErr = note;
    await loadFresh();
    if (source === 'devices') {
      const box = $('wfDevices');
      if (box) {
        const n = document.createElement('div');
        n.className = `notice show ${ok ? 'ok' : 'err'}`;
        n.textContent = note;
        box.querySelector('.wf-head')?.after(n);
      }
    } else if (ok && $('wfForm')) {
      msg('Connected. Your current Wi-Fi settings are loaded — type a new Wi-Fi name or password below.', 'ok');
      // Only move focus (and so pop the keyboard on phones) when the client tapped Connect
      // themselves — not when this ran by itself on page entry.
      if (source === 'connect') $('wfSsid24')?.focus({ preventScroll: true });
    }
  }

  function render() {
    renderSummary();
    renderPane();
  }

  /* ------------------------------------------------------------------ start */
  function start() {
    if (!window.TechGeekSupabase || !document.querySelector('.wrap')) { setTimeout(start, 200); return; }
    pane();
    load(true, true);
    const top = $('topAccount');
    if (top) new MutationObserver(() => {
      const acc = (top.textContent || '').trim();
      if (acc && acc !== st.account) load(true, true);
    }).observe(top, { childList: true, characterData: true, subtree: true });
    document.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('[data-pane="wifiPane"]');
      if (b) load(false, true);
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) load(false, true); });
    setInterval(() => { if (!document.hidden && !st.saving) load(true); }, 5 * 60 * 1000);
    // Keep the "Try again in N min" countdown and the connected state current.
    setInterval(() => {
      if (document.hidden || st.saving || st.connecting || !st.wifi) return;
      const showsConnect = Boolean($('wfConnect'));
      if ((showsConnect && waitLeft() >= 0) || (!showsConnect && $('wfForm') && !connectedAt())) renderPane();
    }, 20000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
