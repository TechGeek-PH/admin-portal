/* TechGeekPH client portal — "My Devices": the phones, laptops and other devices TechGeekPH last saw on the
   client's own modem/router (saved by the Remote Access router check). Read-only; shows only device names and
   how they connect. Hidden when there is no session or the server has no device list feature. */
(() => {
  'use strict';
  const TOKEN_KEY = 'tg_client_portal_token';
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const when = (v) => {
    if (!v) return '—';
    try {
      return new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(v));
    } catch (_) { return v; }
  };
  const BANDS = [
    { key: '2.4GHz', label: 'Wi-Fi 2.4GHz', cls: 'b24' },
    { key: '5GHz', label: 'Wi-Fi 5GHz', cls: 'b5' },
    { key: 'LAN', label: 'Cable (LAN)', cls: 'blan' },
    { key: 'Wi-Fi', label: 'Wi-Fi', cls: 'bwifi' },
    { key: '', label: 'Connected', cls: 'bother' },
  ];
  const bandOf = (b) => BANDS.find((x) => x.key === (b || '')) || BANDS[BANDS.length - 1];
  let lastAccount = null;
  let busy = false;

  function section() {
    let s = $('tgDevicesSection');
    if (!s) {
      const home = $('homePane');
      if (!home) return null;
      s = document.createElement('section');
      s.id = 'tgDevicesSection';
      s.className = 'section devices-section';
      s.hidden = true;
      home.appendChild(s);
    }
    return s;
  }

  function render(s, d) {
    const list = Array.isArray(d.devices) ? d.devices : [];
    const head = '<div class="dev-head"><div><h2>My Devices</h2>'
      + '<p class="section-sub">Phones, laptops and other devices on your modem the last time TechGeekPH checked it.</p></div>'
      + (list.length ? `<div class="dev-count"><b>${list.length}</b><span>device${list.length === 1 ? '' : 's'}</span></div>` : '')
      + '</div>';
    if (!list.length) {
      s.innerHTML = head + '<div class="dev-empty">No device list yet. It appears here after TechGeekPH checks your modem.</div>';
      s.hidden = false;
      return;
    }
    const counts = {};
    list.forEach((x) => { const b = bandOf(x.band); counts[b.key] = (counts[b.key] || 0) + 1; });
    const chips = BANDS.filter((b) => counts[b.key])
      .map((b) => `<span class="dev-chip ${b.cls}"><i></i>${esc(b.label)} · ${counts[b.key]}</span>`).join('');
    const rows = list.map((x) => {
      const b = bandOf(x.band);
      return `<div class="row dev-row"><div><b>${esc(x.name || 'Unnamed device')}</b><small>${esc(b.label)}</small></div>`
        + `<div class="dev-band ${b.cls}"><i></i>${esc(b.key || 'Connected')}</div></div>`;
    }).join('');
    s.innerHTML = head
      + `<div class="dev-chips">${chips}</div>`
      + `<div class="rows">${rows}</div>`
      + `<div class="dev-foot">Last checked ${esc(when(d.updated_at))}. Don't recognise a device? Message TechGeekPH Support and we can change your Wi-Fi password.</div>`;
    s.hidden = false;
  }

  async function load() {
    const s = section();
    if (!s) return;
    const token = localStorage.getItem(TOKEN_KEY);
    const db = window.TechGeekSupabase;
    if (!token || !db || typeof db.rpc !== 'function') { s.hidden = true; return; }
    if (busy) return;
    busy = true;
    try {
      const { data, error } = await db.rpc('client_portal_get_devices', { p_token: token });
      if (error || !data || data.ok !== true) { s.hidden = true; return; }
      render(s, data);
    } catch (_) {
      s.hidden = true;
    } finally {
      busy = false;
    }
  }

  function watchAccount() {
    const acct = $('topAccount');
    if (!acct) return false;
    new MutationObserver(() => {
      const a = acct.textContent.trim();
      if (a && a !== lastAccount) { lastAccount = a; load(); }
    }).observe(acct, { childList: true, characterData: true, subtree: true });
    const a = acct.textContent.trim();
    if (a) { lastAccount = a; load(); }
    return true;
  }

  function start() {
    if (!watchAccount()) {
      let tries = 0;
      const t = setInterval(() => { tries += 1; if (watchAccount() || tries > 30) clearInterval(t); }, 1000);
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden && lastAccount) load(); });
    setInterval(() => { if (!document.hidden && lastAccount) load(); }, 300000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
