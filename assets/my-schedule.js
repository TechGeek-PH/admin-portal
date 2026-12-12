// Shared by Employee Home and the Time In / Time Out page.
(() => {
  'use strict';
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const columns = 'user_id,work_load,mon,tue,wed,thu,fri,sat,sun';
  const weekday = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', weekday: 'short' });
  const node = (tag, text) => {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
  };

  function render(body, row) {
    const today = weekday.format(new Date());
    const shifts = days.map(day => row?.[day.toLowerCase()] || '');
    if (!shifts.some(Boolean) && !row?.work_load) {
      body.replaceChildren(node('p', 'No schedule assigned yet.'));
      return;
    }
    const status = shifts[days.indexOf(today)] || 'Unassigned';
    const summary = node('p', [row.work_load, 'Today · ' + status].filter(Boolean).join('   /   '));
    const week = node('ul', '');
    for (const [i, day] of days.entries()) {
      const item = node('li', '');
      if (day === today) item.setAttribute('aria-current', 'date');
      const shift = node('strong', shifts[i] || '—');
      if (!shifts[i]) shift.setAttribute('aria-label', 'Unassigned');
      item.dataset.duty = shifts[i];
      item.append(node('span', day), shift);
      week.append(item);
    }
    body.replaceChildren(summary, week);
  }

  window.mountMySchedule = function (id, read) {
    const root = document.getElementById('my-schedule');
    if (!root || !id) return;
    const body = node('div', '');
    body.setAttribute('aria-live', 'polite');
    const refresh = node('button', 'Refresh');
    refresh.type = 'button';
    refresh.setAttribute('aria-label', 'Refresh my schedule');
    const heading = node('div', '');
    heading.className = 'ms-heading';
    heading.append(node('h2', 'My Schedule'), refresh);
    body.append(node('p', 'Loading schedule…'));
    root.replaceChildren(heading, body);
    root.hidden = false;

    let stopped = false;
    async function load() {
      if (stopped || refresh.disabled || document.hidden || !root.getClientRects().length) return;
      refresh.disabled = true;
      try {
        const row = await read(id, columns);
        if (row && row.user_id !== id) throw new Error('Schedule account mismatch');
        if (!stopped) render(body, row);
      } catch {
        if (!stopped) body.replaceChildren(node('p', 'Schedule unavailable. Tap Refresh to try again.'));
      } finally {
        refresh.disabled = false;
      }
    }
    refresh.onclick = load;
    const timer = setInterval(load, 60000);
    document.addEventListener('visibilitychange', load);
    const stop = () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener('storage', changed);
      root.hidden = true;
      root.replaceChildren();
    };
    function changed(e) {
      if (!e.key || e.key === 'tg_session_v3' || e.key === 'sb-tcexzfztdgximrzuosqs-auth-token') {
        try { if (JSON.parse(e.newValue)?.user?.id !== id) stop(); }
        catch { stop(); }
      }
    }
    window.addEventListener('storage', changed);
    void load();
    return { load, stop };
  };
})();
