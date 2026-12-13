/* TechGeekPH Payment Center: receipt reader.
 * When the client picks a payment screenshot, the phone itself reads the text
 * (Tesseract OCR, loaded only when needed) and fills in the reference number,
 * the amount and the payment date. The picture is only sent when the client
 * submits the form. If reading fails, the client can still type everything. */
(function () {
  'use strict';

  var V = '7.0.0', CDN = 'https://cdn.jsdelivr.net/npm/';
  var OCR = {
    lib: CDN + 'tesseract.js@' + V + '/dist/tesseract.min.js',
    workerPath: CDN + 'tesseract.js@' + V + '/dist/worker.min.js',
    corePath: CDN + 'tesseract.js-core@' + V,
    langPath: CDN + '@tesseract.js-data/eng/4.0.0_best_int'
  };
  var READY_KEY = 'tg_receipt_reader_ready';
  var MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

  /* ---------- Reading the text ---------- */

  var REF_LABELS = [
    [/\b(?:ref(?:erence)?|rf)\s*\.?\s*(?:no|number|num|nbr|#|id|code)\b\.?/i, 3],
    [/\breference\b/i, 3],
    [/\btransaction\s*(?:id|no|number|#)\b\.?/i, 2],
    [/\b(?:trace|confirmation|approval)\s*(?:no|number|#|code)?\b\.?/i, 1]
  ];
  // Prefer the transfer itself over a total that may include bank fees.
  var AMT_LABELS = [
    [/\btotal(?:\s*amount)?(?:\s*(?:sent|paid|transferred))?\b/i, 2],
    [/\b(?:amount\s*(?:sent|paid|transferred|received|to send)|(?:transfer|transaction|payment|sent|principal|net|received|send)\s*amount|(?:money|funds)\s*sent|you\s*(?:have\s*)?(?:sent|paid|transferred))\b/i, 5],
    [/\b(?:amount|sent|paid|transferred)\b/i, 4]
  ];
  var AMT_SKIP = /\b(?:fees?|charges?|balance|available|discount|cash\s*back|points|rebate|limit|remaining|wallet|due|debit(?:ed)?|savings|rewards?|tax|commission|interest|change)\b/i;
  var NOT_MONEY = /\b(?:ref(?:erence)?|date|time|account|mobile|phone|transaction\s*(?:id|no|number))\b/i;
  var CURRENCY = /(?:₱|\bPHP|\bP)(?=\s*\d)/i;

  function digitToken(t) {
    if (!/^[0-9OoIlSB|]+$/.test(t) || !/[0-9]/.test(t)) return '';
    if (t.replace(/[^0-9]/g, '').length * 2 < t.length) return '';
    return t.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1').replace(/S/g, '5').replace(/B/g, '8');
  }

  // The reference starts right after its label: "Ref No. 1001 543 610110 Dec 9, 2026",
  // "Reference ID aa59 a630 d8b8". Letters are kept; look-alike letters (O, I, S, B) become
  // digits only when the rest of the reference is all digits.
  function refAfter(rest) {
    var toks = rest.replace(/^[\s:.#\-]+/, '').split(/\s+/), raw = [];
    for (var i = 0; i < toks.length; i++) {
      var t = toks[i].replace(/[:.,;]+$/, '').replace(/-/g, '');
      if (!t) continue;
      if (/^[A-Za-z0-9|]+$/.test(t) && /[0-9]/.test(t)) { raw.push(t); continue; }
      break;
    }
    if (!raw.length) return '';
    var numeric = raw.every(function (t) { return !!digitToken(t); });
    var out = numeric ? raw.map(digitToken).join('') : raw.join('').replace(/\|/g, '1');
    return /^[A-Za-z0-9]{8,24}$/.test(out) ? out : '';
  }

  function findReference(lines, flat) {
    var best = null;
    lines.forEach(function (line, i) {
      for (var k = 0; k < REF_LABELS.length; k++) {
        var m = REF_LABELS[k][0].exec(line);
        if (!m) continue;
        var got = refAfter(line.slice(m.index + m[0].length));
        if (!got && lines[i + 1]) got = refAfter(lines[i + 1]);
        if (got && (!best || REF_LABELS[k][1] > best.w)) best = { ref: got, w: REF_LABELS[k][1] };
        break;
      }
    });
    if (!best) {
      // GCash numbers are 13 digits, printed 4-3-6: "1001 543 610110".
      var g = /(?:^|[^0-9+])(\d{4})\s?(\d{3})\s?(\d{6})(?![0-9])/.exec(flat);
      if (g) best = { ref: g[1] + g[2] + g[3], w: 1 };
    }
    return best ? best.ref : '';
  }

  function receiptValue(line, labelled) {
    // Match the entire value. A date, reference or two competing numbers
    // must never be interpreted as a partial peso amount.
    var s = line.trim().replace(/^[:=]\s*/, '').replace(/\s*PHP$/i, '');
    if (!labelled && !CURRENCY.test(line)) return null;
    s = s.replace(/^(?:₱|PHP|P)\s*/i, '').replace(/\s*([.,])\s*/g, '$1');
    var m = /^(\d{1,3}(?:[, ]\d{3})+|\d{1,6})(?:[.,](\d{2}))?$/.exec(s);
    if (!m) return null;
    var v = Number(m[1].replace(/[, ]/g, '') + '.' + (m[2] || '00'));
    return v > 0 && v < 1000000 ? v : null;
  }

  function findAmount(lines, reference) {
    var best = 0, amount = null;
    var hasDeductions = lines.some(function (s) { return /\b(?:fees?|charges?|tax)\b/i.test(s); });
    function consider(v, rank) {
      if (!v || rank < best) return;
      if (rank > best) { best = rank; amount = v; }
      else if (v !== amount) amount = null;
    }
    lines.forEach(function (line, i) {
      // Some OCR layouts put "Amount PHP 799.00 Service Fee PHP 15.00" together.
      line = line.replace(/\s+(?:(?:service|transfer|transaction|processing|bank|convenience)\s+)?(?:fees?|charges?|balance|total)\b.*$/i, '');
      if (AMT_SKIP.test(line) || NOT_MONEY.test(line)) return;
      for (var k = 0; k < AMT_LABELS.length; k++) {
        var match = AMT_LABELS[k][0].exec(line);
        if (!match) continue;
        var rank = AMT_LABELS[k][1];
        if (rank === 2 && hasDeductions) return;
        var rest = line.replace(match[0], '').trim()
          .replace(/^\(PHP\)\s*/i, '').replace(/\s+to\s+.*$/i, '').trim();
        var value = receiptValue(rest, true);
        if (value) consider(value, rank);
        else if (/^[:=]?\s*(?:₱|PHP|P)?$/i.test(rest)) {
          // A fee/balance label may own the value directly above this label.
          var offset = /^(?:₱|PHP|P)$/i.test(lines[i + 1]) ? 2 : 1;
          var below = receiptValue(lines[i + offset] || '', true);
          var above = AMT_SKIP.test(lines[i - 2] || '') || NOT_MONEY.test(lines[i - 2] || '') ? null : receiptValue(lines[i - 1] || '', true);
          if (above && below && above !== below) {
            if (AMT_SKIP.test(lines[i + offset + 1] || '')) consider(above, rank);
            else { consider(above, rank); consider(below, rank); }
          } else consider(below || above, rank);
        }
        return;
      }
      var prev = lines[i - 1] || '', next = lines[i + 1] || '';
      var headline = /^(?:transfer|payment|transaction)\s+successful\b/i;
      if ((!hasDeductions || headline.test(prev) || headline.test(next)) &&
          !AMT_SKIP.test(prev) && !NOT_MONEY.test(prev)) {
        consider(receiptValue(line, false), 1);
      }
    });
    // A missing peso symbol can leave a single decimal value on its own.
    // Require a receipt reference and no fee, balance or other money line.
    if (!best && reference && !lines.some(function (s) { return AMT_SKIP.test(s); })) {
      var prices = lines.filter(function (s) { return /\d[.,]\d{2}\b/.test(s); });
      if (prices.length === 1 && /^\d[\d, ]*\.\d{2}$/.test(prices[0])) {
        return receiptValue(prices[0], true);
      }
    }
    return amount;
  }

  function isoDate(y, m, d) {
    if (!(y >= 2000 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return '';
    var dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCMonth() !== m - 1) return '';
    return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  }

  function manilaToday() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  }

  function findDate(flat, today) {
    var found = [], m, re;
    re = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})\b/gi;
    while ((m = re.exec(flat))) found.push([m.index, isoDate(+m[3], MONTHS[m[1].toLowerCase()], +m[2])]);
    re = /\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(\d{4})\b/gi;
    while ((m = re.exec(flat))) found.push([m.index, isoDate(+m[3], MONTHS[m[2].toLowerCase()], +m[1])]);
    re = /\b(\d{4})[\-\/.](\d{1,2})[\-\/.](\d{1,2})\b/g;
    while ((m = re.exec(flat))) found.push([m.index, isoDate(+m[1], +m[2], +m[3])]);
    re = /\b(\d{1,2})[\-\/.](\d{1,2})[\-\/.](\d{4})\b/g;
    while ((m = re.exec(flat))) {
      var a = +m[1], b = +m[2]; // Philippine apps print month first; day first only when it must be.
      found.push([m.index, a > 12 ? isoDate(+m[3], b, a) : isoDate(+m[3], a, b)]);
    }
    found.sort(function (x, y) { return x[0] - y[0]; });
    var min = new Date(Date.parse(today + 'T00:00:00Z') - 120 * 864e5).toISOString().slice(0, 10);
    for (var i = 0; i < found.length; i++) if (found[i][1] && found[i][1] <= today && found[i][1] >= min) return found[i][1];
    return '';
  }

  function parse(text, today) {
    var lines = String(text || '').split(/\r?\n/).map(function (l) { return l.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
    var flat = lines.join('\n');
    var reference = findReference(lines, flat);
    return {
      reference: reference,
      amount: findAmount(lines, reference),
      date: findDate(flat, today || manilaToday())
    };
  }

  /* ---------- OCR (loaded only when a screenshot is picked) ---------- */

  var libP = null, workerP = null, idleTimer = 0;

  function loadLib() {
    if (window.Tesseract) return Promise.resolve();
    if (libP) return libP;
    libP = new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = OCR.lib; s.async = true;
      s.onload = function () { window.Tesseract ? res() : rej(Error('reader unavailable')); };
      s.onerror = function () { libP = null; rej(Error('reader unavailable')); };
      document.head.appendChild(s);
    });
    return libP;
  }

  function getWorker() {
    if (workerP) return workerP;
    workerP = loadLib().then(function () {
      return window.Tesseract.createWorker('eng', 1, { workerPath: OCR.workerPath, corePath: OCR.corePath, langPath: OCR.langPath });
    }).then(function (w) {
      return w.setParameters({ tessedit_pageseg_mode: '4', preserve_interword_spaces: '1', user_defined_dpi: '300' }).then(function () { return w; });
    });
    workerP.catch(function () { workerP = null; });
    return workerP;
  }

  function scheduleIdle() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () {
      var p = workerP; workerP = null;
      if (p) p.then(function (w) { return w.terminate(); }).catch(function () {});
    }, 120000);
  }

  function decode(file) {
    if (window.createImageBitmap) return createImageBitmap(file).catch(function () { return viaImage(file); });
    return viaImage(file);
  }
  function viaImage(file) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); res(img); };
      img.onerror = function () { URL.revokeObjectURL(url); rej(Error('unreadable image')); };
      img.src = url;
    });
  }

  // Phone screenshots read best around 1000 px wide; dark-mode receipts are turned light.
  function toCanvas(src) {
    var w = src.width, h = src.height;
    var scale = w > 1000 ? 1000 / w : (w < 700 ? Math.min(2, 1000 / w) : 1);
    if (h * scale > 3200) scale = 3200 / h;
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * scale)); c.height = Math.max(1, Math.round(h * scale));
    var ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(src, 0, 0, c.width, c.height);
    if (src.close) try { src.close(); } catch (_) {}
    var img = ctx.getImageData(0, 0, c.width, c.height), p = img.data, sum = 0, n = p.length / 4;
    for (var i = 0; i < p.length; i += 4) {
      var y = (p[i] * 299 + p[i + 1] * 587 + p[i + 2] * 114) / 1000;
      p[i] = p[i + 1] = p[i + 2] = y; sum += y;
    }
    // Dark mode is flipped to dark-on-light; then grey text is darkened so small print stays readable.
    var invert = sum / n < 110, lut = new Uint8ClampedArray(256);
    for (var v = 0; v < 256; v++) { var x = (invert ? 255 - v : v) / 255; lut[v] = Math.round(255 * x * x); }
    for (var j = 0; j < p.length; j += 4) p[j] = p[j + 1] = p[j + 2] = lut[p[j] | 0];
    ctx.putImageData(img, 0, 0);
    return c;
  }

  function withTimeout(p, ms) {
    return new Promise(function (res, rej) {
      var t = setTimeout(function () { rej(Error('timeout')); }, ms);
      p.then(function (v) { clearTimeout(t); res(v); }, function (e) { clearTimeout(t); rej(e); });
    });
  }

  // First pass keeps each label and value on one line; if the reference or amount is missing,
  // a second pass looks for scattered text, and the two results are combined.
  function read(file) {
    clearTimeout(idleTimer);
    var worker, canvas, first;
    return Promise.all([getWorker(), decode(file).then(toCanvas)]).then(function (r) {
      worker = r[0]; canvas = r[1];
      return withTimeout(worker.recognize(canvas), 45000);
    }).then(function (res) {
      try { localStorage.setItem(READY_KEY, '1'); } catch (_) {}
      first = parse(res && res.data ? res.data.text : '');
      if (first.reference && first.amount) return first;
      return worker.setParameters({ tessedit_pageseg_mode: '11' })
        .then(function () { return withTimeout(worker.recognize(canvas), 30000); })
        .then(function (res2) {
          var second = parse(res2 && res2.data ? res2.data.text : '');
          return {
            reference: first.reference || second.reference,
            amount: first.amount && second.amount && first.amount !== second.amount ? null : first.amount || second.amount,
            date: first.date || second.date
          };
        }, function () { return first; })
        .then(function (out) { return worker.setParameters({ tessedit_pageseg_mode: '4' }).then(function () { return out; }, function () { return out; }); });
    }).then(function (out) { scheduleIdle(); return out; }, function (e) { scheduleIdle(); throw e; });
  }

  /* ---------- Payment form ---------- */

  var $ = function (id) { return document.getElementById(id); };
  var seq = 0, thumbUrl = '';

  var CSS = '' +
    '.rr-zone [hidden]{display:none!important}' +
    '#rrZone,#rrStatus{min-width:0;max-width:100%}' +
    '.rr-zone{position:relative;display:flex;align-items:center;gap:12px;padding:13px 14px;border:1.5px dashed #9cc3e6;border-radius:12px;background:#fff;min-height:72px;transition:border-color .15s,background-color .15s}' +
    '.rr-zone:hover,.rr-zone.rr-focus{border-color:var(--b);background:#f4faff}' +
    '.rr-zone.rr-has{border-style:solid;border-color:#cad9e8}' +
    '#gcashForm .rr-zone input[type=file]{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;padding:0;border:0;margin:0;z-index:2}' +
    '.rr-ico{flex:0 0 44px;width:44px;height:44px;border-radius:12px;background:#e8f2fc;color:var(--b);display:grid;place-items:center}' +
    '.rr-ico svg{width:24px;height:24px}' +
    '.rr-thumb{flex:0 0 44px;width:44px;height:58px;border-radius:8px;object-fit:cover;object-position:top;border:1px solid var(--line);background:#f3f6fa}' +
    '.rr-copy{min-width:0;flex:1;display:flex;flex-direction:column;gap:3px}' +
    '.rr-copy b{font-size:.9rem;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.rr-copy small{font-size:.72rem;color:var(--m);line-height:1.4}' +
    '.rr-change{flex:0 0 auto;font-size:.74rem;font-weight:800;color:var(--b);padding:7px 11px;border-radius:8px;background:#eef6fd}' +
    '.rr-status{display:none;gap:9px;padding:10px 12px;border-radius:10px;font-size:.78rem;line-height:1.5}' +
    '.rr-status.show{display:flex}' +
    '.rr-status.reading{background:#eef6fd;color:#0b4f86}' +
    '.rr-status.ok{background:#eefaf5;color:#126247}' +
    '.rr-status.warn{background:#fff6e5;color:#7a4a00}' +
    '.rr-status .rr-dot{flex:0 0 16px;width:16px;height:16px;margin-top:2px}' +
    '.rr-spin{border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:rrspin .8s linear infinite;box-sizing:border-box;width:15px;height:15px;flex-basis:15px}' +
    '@keyframes rrspin{to{transform:rotate(360deg)}}' +
    '@media (prefers-reduced-motion:reduce){.rr-spin{animation:none}}' +
    '.rr-found{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}' +
    '.rr-found span{background:#fff;border:1px solid #bfe6d2;border-radius:7px;padding:2px 8px;font-weight:700;color:#0f5a3e}' +
    '.rr-tag{display:inline-block;margin-left:8px;padding:2px 8px;border-radius:999px;background:#e6f7ed;color:#14764a;font-size:.65rem;font-weight:800;vertical-align:1px}' +
    '#gcashForm input.rr-auto{border-color:#7fcfa9;background:#f6fcf9}';

  var ICON_UP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="1.6"/><path d="M21 15l-4.5-4.5L8 19"/></svg>';
  var ICON_OK = '<svg class="rr-dot" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M7.5 12.5l3 3 6-6.5"/></svg>';
  var ICON_WARN = '<svg class="rr-dot" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 7v6M12 16.5v.5"/></svg>';

  function peso(v) { return '₱' + Number(v).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function niceDate(iso) {
    var d = new Date(iso + 'T00:00:00Z');
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  }
  function niceRef(r) { return /^\d{13}$/.test(r) ? r.slice(0, 4) + ' ' + r.slice(4, 7) + ' ' + r.slice(7) : r.replace(/([A-Za-z0-9]{4})(?=[A-Za-z0-9])/g, '$1 '); }
  function size(b) { return b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }

  function status(kind, message, chips) {
    var el = $('rrStatus');
    if (!el) return;
    el.className = 'rr-status' + (kind ? ' show ' + kind : '');
    el.replaceChildren();
    if (!kind) return;
    var icon = document.createElement('span');
    if (kind === 'reading') icon.className = 'rr-dot rr-spin';
    else icon.innerHTML = kind === 'ok' ? ICON_OK : ICON_WARN;
    var body = document.createElement('div'), p = document.createElement('div');
    p.textContent = message; body.append(p);
    if (chips && chips.length) {
      var row = document.createElement('div'); row.className = 'rr-found';
      chips.forEach(function (c) { var s = document.createElement('span'); s.textContent = c; row.append(s); });
      body.append(row);
    }
    el.append(kind === 'reading' ? icon : icon.firstChild, body);
  }

  function tag(input, on) {
    var label = document.querySelector('label[for="' + input.id + '"]');
    var t = label && label.querySelector('.rr-tag');
    if (on && label && !t) { t = document.createElement('span'); t.className = 'rr-tag'; t.textContent = '✓ From receipt'; label.append(t); }
    if (t) t.hidden = !on;
    input.classList.toggle('rr-auto', !!on);
    if (on) input.dataset.rrAuto = '1'; else delete input.dataset.rrAuto;
  }

  function fill(input, value) {
    if (!input || input.dataset.rrUser === '1') return false;
    input.value = value;
    tag(input, true);
    return true;
  }

  function submittedRefs() {
    var out = [];
    document.querySelectorAll('#gcashRows p').forEach(function (p) {
      var m = /Ref:\s*([A-Za-z0-9]{8,24})/.exec(p.textContent || '');
      if (m) out.push(m[1].toUpperCase());
    });
    return out;
  }

  function apply(r) {
    var ref = $('gcashRef'), amt = $('gcashAmount'), date = $('gcashDate');
    var chips = [], notes = [];
    if (r.reference) {
      if (ref.dataset.rrUser === '1' && ref.value && ref.value.toUpperCase() !== r.reference.toUpperCase()) notes.push('Your receipt shows reference ' + niceRef(r.reference) + ', but the number typed below is different. Please check it.');
      else { fill(ref, r.reference); chips.push('Ref ' + niceRef(r.reference)); }
      if (submittedRefs().indexOf(r.reference.toUpperCase()) >= 0) notes.push('This reference number was already submitted. Check your payment verification history below. Do not pay again.');
    }
    if (r.amount) {
      var max = Number(amt.max);
      if (fill(amt, r.amount.toFixed(2))) chips.push(peso(r.amount));
      else if (Number(amt.value) !== r.amount) notes.push('Your receipt shows ' + peso(r.amount) + '. Check the amount you entered.');
      if (max > 0 && r.amount > max) notes.push('The receipt amount exceeds your balance of ' + peso(max) + '. Check the receipt or contact support before submitting.');
    } else if (!amt.value) {
      notes.push('Please enter the amount sent from your receipt, excluding transfer fees.');
    }
    if (r.date && (!date.max || r.date <= date.max) && fill(date, r.date)) chips.push(niceDate(r.date));
    if (chips.length) $('gcashConfirm').checked = false;
    if (!r.reference && !ref.value) notes.push('Please type the reference number from your receipt.');
    if (notes.length) {
      status('warn', notes.join(' '), chips);
    } else {
      status('ok', 'Check the amount, reference and date against your receipt before submitting.', chips);
    }
  }

  function reset() {
    seq++;
    $('gcashAmount').value = '';
    ['gcashRef', 'gcashAmount', 'gcashDate'].forEach(function (id) {
      var el = $(id); if (!el) return;
      tag(el, false); delete el.dataset.rrUser;
    });
    showFile(null);
    status('');
  }

  function showFile(file) {
    var zone = $('rrZone'); if (!zone) return;
    if (thumbUrl) { URL.revokeObjectURL(thumbUrl); thumbUrl = ''; }
    var thumb = $('rrThumb'), ico = $('rrIco');
    zone.classList.toggle('rr-has', !!file);
    $('rrChange').hidden = !file;
    if (file) {
      thumbUrl = URL.createObjectURL(file);
      thumb.src = thumbUrl; thumb.hidden = false; ico.hidden = true;
      $('rrTitle').textContent = file.name || 'Payment screenshot';
      $('rrSub').textContent = size(file.size);
    } else {
      thumb.removeAttribute('src'); thumb.hidden = true; ico.hidden = false;
      $('rrTitle').textContent = 'Upload your receipt';
      $('rrSub').textContent = 'We’ll read the amount, reference and date';
    }
  }

  function onFile() {
    var input = $('gcashProof'), file = input.files && input.files[0], mine = ++seq;
    // A replacement screenshot starts a fresh transaction. Keep edits made
    // during this scan, but never reuse the previous receipt's details.
    var replacing = !!thumbUrl;
    $('gcashConfirm').checked = false;
    ['gcashRef', 'gcashAmount', 'gcashDate'].forEach(function (id) {
      var el = $(id);
      if (id !== 'gcashAmount' && !replacing) return;
      if (id === 'gcashAmount' || el.dataset.rrAuto === '1' || el.dataset.rrUser === '1') {
        el.value = id === 'gcashDate' ? el.max : '';
      }
      delete el.dataset.rrUser;
      tag(el, false);
    });
    if (!file) { showFile(null); status(''); return; }
    showFile(file);
    var first = true;
    try { first = localStorage.getItem(READY_KEY) !== '1'; } catch (_) {}
    status('reading', first ? 'Reading your receipt… The first time takes a few seconds.' : 'Reading your receipt…');
    var prep = window.tgPrepareImage ? window.tgPrepareImage(file, { keepUnder: 4 * 1024 * 1024 }).catch(function () { return file; }) : Promise.resolve(file);
    prep.then(read).then(function (r) {
      if (mine === seq) apply(r);
    }, function () {
      if (mine === seq) status('warn', 'We couldn’t read this receipt automatically. Please enter the amount and reference number, then check the payment date.');
    });
  }

  function warm() { getWorker().catch(function () {}); }

  function setup() {
    var input = $('gcashProof');
    if (!input || input.dataset.rrReady) return;
    input.dataset.rrReady = '1';

    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.append(style);

    var zone = document.createElement('div');
    zone.className = 'rr-zone'; zone.id = 'rrZone';
    zone.innerHTML = '<span class="rr-ico" id="rrIco">' + ICON_UP + '</span>' +
      '<img class="rr-thumb" id="rrThumb" alt="" hidden>' +
      '<span class="rr-copy"><b id="rrTitle"></b><small id="rrSub"></small></span>' +
      '<span class="rr-change" id="rrChange" hidden>Change</span>';
    input.parentNode.insertBefore(zone, input);
    zone.append(input);
    var st = document.createElement('div');
    st.id = 'rrStatus'; st.className = 'rr-status'; st.setAttribute('role', 'status'); st.setAttribute('aria-live', 'polite');
    zone.parentNode.insertBefore(st, zone.nextSibling);
    showFile(null);

    input.addEventListener('change', onFile);
    if (input.files && input.files.length) onFile();
    input.addEventListener('focus', function () { zone.classList.add('rr-focus'); });
    input.addEventListener('blur', function () { zone.classList.remove('rr-focus'); });
    zone.addEventListener('pointerdown', warm, { once: true });
    input.addEventListener('keydown', warm, { once: true });

    ['gcashRef', 'gcashAmount', 'gcashDate'].forEach(function (id) {
      var el = $(id); if (!el) return;
      el.addEventListener('input', function () {
        if (id === 'gcashRef') {
          var clean = el.value.replace(/[\s\-]/g, '');
          if (clean !== el.value) el.value = clean;
        }
        el.dataset.rrUser = '1'; tag(el, false);
        $('gcashConfirm').checked = false;
      });
    });
  }

  window.tgReceipt = { parse: parse, read: read, reset: reset, _canvas: function (f) { return decode(f).then(toCanvas); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup); else setup();
})();
