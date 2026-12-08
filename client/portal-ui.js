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
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
