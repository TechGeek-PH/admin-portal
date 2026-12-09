/* TechGeekPH Client Portal — navigation shell for the refreshed design.
   Phone / app: a bottom tab bar (Home, Wi-Fi, Billing, Chat, More). "More" opens the existing menu drawer.
   Desktop: the drawer stays open as a sidebar (CSS). Every tab just clicks the matching .nav button, so app.js and
   chat-center.js keep doing the pane switching; this file only mirrors which pane is active. */
(() => {
  'use strict';
  if (window.__tgPortalUi) return;
  window.__tgPortalUi = true;

  const TABS = [
    ['homePane', 'Home'],
    ['wifiPane', 'Wi-Fi'],
    ['billingPane', 'Billing'],
    ['chatPane', 'Chat'],
    ['more', 'More'],
  ];
  const NAMES = { homePane: 'Home', wifiPane: 'My Wi-Fi', billingPane: 'Billing', chatPane: 'Chat', supportPane: 'My Ticket', notifPane: 'Alerts', accountPane: 'Account' };

  /* ---------- Home "apps": big, colourful, easy-to-tap shortcuts like a phone home screen ---------- */
  const SVG = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const APP_ICONS = {
    pay: SVG('<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10.5h18"/><path d="M7 15h4"/>'),
    wifi: SVG('<path d="M2.5 8.6a14 14 0 0 1 19 0"/><path d="M5.6 12a9.5 9.5 0 0 1 12.8 0"/><path d="M8.8 15.3a5 5 0 0 1 6.4 0"/><circle cx="12" cy="18.6" r="1.2" class="f"/>'),
    devices: SVG('<rect x="2.5" y="5" width="13" height="9.5" rx="1.6"/><path d="M6 18h6"/><rect x="16.5" y="8" width="5" height="11" rx="1.4"/>'),
    key: SVG('<circle cx="8" cy="12" r="4"/><path d="M12 12h9M18 12v3M21 12v2"/>'),
    chat: SVG('<path d="M4 5h16v11H9l-5 4z"/><path d="M8 10h8M8 13h5"/>'),
    bill: SVG('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>'),
    receipt: SVG('<path d="M4 7h16v12H4z"/><path d="M4 7l2-3h12l2 3"/><path d="M9 13l2 2 4-4"/>'),
    speed: SVG('<path d="M4 17a8 8 0 1 1 16 0"/><path d="m12 17 4.5-5"/><circle cx="12" cy="17" r="1.2" class="f"/>'),
    ticket: SVG('<path d="M14.7 6.3a4 4 0 0 0-5.2 5.2L4 17l3 3 5.5-5.5a4 4 0 0 0 5.2-5.2l-2.3 2.3-2.4-.6-.6-2.4z"/>'),
    bell: SVG('<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>'),
    accounts: SVG('<circle cx="9" cy="8.5" r="3.3"/><path d="M2.8 19a6.2 6.2 0 0 1 12.4 0"/><path d="M16 5.3a3.3 3.3 0 0 1 0 6.4M18.5 14.5a6 6 0 0 1 2.7 4.5"/>'),
    profile: SVG('<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>'),
  };
  const APPS = [
    { id: 'pay', label: 'Pay Bill', href: '/payment', c: 'blue' },
    { id: 'wifi', label: 'My Wi-Fi', pane: 'wifiPane', c: 'teal' },
    { id: 'devices', label: 'Devices', pane: 'wifiPane', target: '#wfDevices', c: 'indigo' },
    { id: 'key', label: 'Wi-Fi Password', pane: 'wifiPane', target: '#wfChange', focus: '#wfPw24, #wfConnect', c: 'amber' },
    { id: 'chat', label: 'Chat Support', pane: 'chatPane', c: 'green' },
    { id: 'bill', label: 'Billing', pane: 'billingPane', c: 'sky' },
    { id: 'receipt', label: 'Payments', pane: 'billingPane', target: '#paymentRows', c: 'emerald' },
    { id: 'speed', label: 'Speed Test', href: 'https://www.speedtest.net/', ext: true, c: 'violet' },
    { id: 'ticket', label: 'Repair & Ticket', pane: 'supportPane', c: 'orange' },
    { id: 'bell', label: 'Alerts', pane: 'notifPane', c: 'rose' },
    { id: 'accounts', label: 'My Accounts', pane: 'accountPane', target: '#linkedAccountsList', c: 'slate' },
    { id: 'profile', label: 'Profile', pane: 'accountPane', target: '#profileFirstName', c: 'navy' },
  ];

  function openApp(app) {
    if (app.href) {
      if (app.ext) window.open(app.href, '_blank', 'noopener');
      else location.href = app.href;
      return;
    }
    const b = navButton(app.pane);
    if (b) b.click();
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (!app.target) return;
    let tries = 0;
    const go = () => {
      const el = document.querySelector(app.target);
      if (!el) { if ((tries += 1) < 15) setTimeout(go, 120); return; }
      const box = el.closest('.section') || el;
      box.scrollIntoView({ behavior: 'smooth', block: 'start' });
      const f = app.focus && document.querySelector(app.focus);
      if (f && !f.disabled) setTimeout(() => f.focus({ preventScroll: true }), 350);
    };
    setTimeout(go, 80);
  }

  function buildApps() {
    const home = document.getElementById('homePane');
    if (!home || document.getElementById('tgApps')) return;
    const box = document.createElement('section');
    box.id = 'tgApps';
    box.className = 'section tg-apps';
    box.setAttribute('aria-label', 'Quick menu');
    box.innerHTML = `<div class="tg-apps-grid">${APPS.map((a) => `
      <button type="button" class="tg-app" data-app="${a.id}">
        <span class="tg-app-ico c-${a.c}">${APP_ICONS[a.id]}<i class="tg-app-badge" hidden></i></span>
        <span class="tg-app-label">${a.label}</span>
      </button>`).join('')}</div>`;
    const hero = home.querySelector('.hero');
    if (hero) hero.after(box); else home.prepend(box);
    box.addEventListener('click', (e) => {
      const b = e.target.closest('.tg-app');
      const app = b && APPS.find((x) => x.id === b.dataset.app);
      if (app) openApp(app);
    });
    syncAppBadges();
    setInterval(syncAppBadges, 3000);
  }

  // Small red counters: unread chat, unpaid balance, alerts.
  function syncAppBadges() {
    const set = (id, text) => {
      const i = document.querySelector(`.tg-app[data-app="${id}"] .tg-app-badge`);
      if (!i) return;
      i.textContent = text || '';
      i.hidden = !text;
    };
    const chat = document.getElementById('tgChatBadge');
    set('chat', chat && chat.classList.contains('show') ? chat.textContent.trim() : '');
    const bal = (document.getElementById('balance')?.textContent || '').replace(/[^\d.]/g, '');
    set('pay', Number(bal) > 0 ? '!' : '');
    const alerts = document.querySelectorAll('#notifRows .row').length;
    set('bell', alerts ? String(alerts) : '');
  }

  function navButton(pane) {
    return document.querySelector(`.client-drawer .nav button[data-pane="${pane}"]`) || document.querySelector(`.nav button[data-pane="${pane}"]`);
  }

  function activePane() {
    const p = document.querySelector('.wrap > .pane.active');
    return p ? p.id : 'homePane';
  }

  function sync(bar) {
    const cur = activePane();
    const inBar = TABS.some(([p]) => p === cur);
    bar.querySelectorAll('button').forEach((b) => {
      const on = b.dataset.pane === cur || (!inBar && b.dataset.pane === 'more');
      b.classList.toggle('active', on);
      b.setAttribute('aria-current', on ? 'page' : 'false');
    });
    document.querySelectorAll('.nav button[data-pane]').forEach((b) => b.classList.toggle('active', b.dataset.pane === cur));
    const label = document.getElementById('pageLabel');
    if (label) label.textContent = NAMES[cur] || 'Client Portal';
    const badge = document.getElementById('tgChatBadge');
    const tabBadge = bar.querySelector('.tg-tab-badge');
    if (badge && tabBadge) {
      const n = badge.classList.contains('show') ? badge.textContent : '';
      tabBadge.textContent = n;
      tabBadge.hidden = !n;
    }
  }

  function build() {
    const app = document.getElementById('appView');
    if (!app || document.querySelector('.tg-tabbar')) return;
    const bar = document.createElement('nav');
    bar.className = 'tg-tabbar';
    bar.setAttribute('aria-label', 'Client portal sections');
    bar.innerHTML = TABS.map(([pane, label]) => `<button type="button" data-pane="${pane}">${label}${pane === 'chatPane' ? '<span class="tg-tab-badge" hidden></span>' : ''}</button>`).join('');
    app.appendChild(bar);
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-pane]');
      if (!b) return;
      if (b.dataset.pane === 'more') {
        document.getElementById('menuFab')?.click();
        return;
      }
      const target = navButton(b.dataset.pane);
      if (target) target.click();
      window.scrollTo({ top: 0, behavior: 'auto' });
      setTimeout(() => sync(bar), 30);
    });
    const wrap = document.querySelector('.wrap');
    if (wrap) new MutationObserver(() => sync(bar)).observe(wrap, { subtree: true, attributes: true, attributeFilter: ['class'] });
    const badge = document.getElementById('tgChatBadge');
    if (badge) new MutationObserver(() => sync(bar)).observe(badge, { attributes: true, childList: true, characterData: true, subtree: true });
    else setTimeout(() => { const b2 = document.getElementById('tgChatBadge'); if (b2) new MutationObserver(() => sync(bar)).observe(b2, { attributes: true, childList: true, subtree: true }); }, 1500);
    sync(bar);
  }

  function start() {
    // chat-center.js adds its Chat button/pane after load; wait for it so the tab bar can drive it.
    if (!document.querySelector('.nav') || (!document.getElementById('chatPane') && (start.tries = (start.tries || 0) + 1) < 25)) {
      setTimeout(start, 200);
      return;
    }
    build();
    buildApps();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
