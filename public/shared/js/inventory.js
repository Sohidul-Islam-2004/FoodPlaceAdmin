(function () {
  const admin = location.pathname.startsWith('/manager');
  const today = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10); // স্টকের দিন বাংলাদেশ সময় রাত ৩টায় বদলায় (UTC+6 − ৩ ঘণ্টা)
  const call = (url, method, body) => (admin ? api : portalApi)(url, method, body);
  const fmt = n => Number(Number(n).toFixed(3)).toLocaleString('bn-BD');
  const bnDigits = v => String(v).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[Number(d)]);
  const parse = v => String(v).trim().replace(/,/g, '').replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d));
  const banglifyInput = input => {
    if (!input || !input.dataset.f) return;
    const start = input.selectionStart, end = input.selectionEnd;
    const value = bnDigits(input.value);
    if (value !== input.value) {
      input.value = value;
      if (start != null && end != null) input.setSelectionRange(start, end);
    }
  };
  const HINT = 'নতুন স্টক ও অবশিষ্ট লিখুন, খরচ নিজে হিসাব হবে';
  const S = { sections: [], section: '', group: 'grocery', date: '', rows: [] };
  let dlg, queue = Promise.resolve(), loadId = 0;

  const esc = t => String(t).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
  const cell = (r, f, label, v) => `<td data-l="${label}"><input data-f="${f}" value="${v == null ? '' : bnDigits(v)}" inputmode="decimal" data-calc placeholder=" " enterkeyhint="next" autocomplete="off" aria-label="${esc(r.name)} ${label}"></td>`;
  const DEL = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';

  const DRAG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="8" cy="5" r="1.5"/><circle cx="16" cy="5" r="1.5"/><circle cx="8" cy="12" r="1.5"/><circle cx="16" cy="12" r="1.5"/><circle cx="8" cy="19" r="1.5"/><circle cx="16" cy="19" r="1.5"/></svg>';
  const UNITS = [['kg', 'কেজি'], ['gram', 'গ্রাম'], ['liter', 'লিটার'], ['pcs', 'পিস'], ['packet', 'প্যাকেট'], ['bottle', 'বোতল'], ['dozen', 'ডজন'], ['hali', 'হালি'], ['ati', 'আঁটি'], ['bosta', 'বস্তা'], ['carton', 'কার্টন'], ['tin', 'টিন']];
  const unitOpts = sel => UNITS.map(([k, l]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${l}</option>`).join('');
  const GROUPS = [['grocery', 'মুদি মাল'], ['kacha', 'কাঁচা বাজার'], ['meat', 'মাছ-মাংস-ডিম'], ['drinks', 'ড্রিংকস'], ['packaging', 'প্যাকেজিং'], ['cleaning', 'পরিষ্কার সামগ্রী'], ['other', 'অন্যান্য']];
  const $ = x => dlg.querySelector(x);
  const rowsEls = () => [...dlg.querySelectorAll('tbody tr[data-id]')];
  const groupOfRow = tr => S.rows[tr.dataset.i].group;
  const inGroup = g => rowsEls().filter(tr => groupOfRow(tr) === g);
  const addRow = g => dlg.querySelector(`tr.inv-new[data-g="${g}"]`);
  const drafts = {}; // লেখা চলছে এমন নতুন আইটেম; পাতা নতুন করে আঁকলেও থাকে
  // প্রতিটি ভাগের ক্রমিক ১ থেকে; order দিলে সেই ক্রমে বসায়, নতুন আইটেমের সারি সবার নিচে
  function layout(order = rowsEls()) {
    const body = $('tbody');
    GROUPS.forEach(([g]) => {
      order.filter(tr => groupOfRow(tr) === g).forEach((tr, i) => { tr.querySelector('.ms-no').textContent = fmt(i + 1); body.appendChild(tr); });
    });
    GROUPS.forEach(([g]) => body.appendChild(addRow(g)));
  }
  function filterRows() {
    const query = $('.ms-search').value.trim(), all = rowsEls(), rows = inGroup(S.group); // শুধু বাছাই করা ভাগ দেখায়
    const found = bnSearch(query, rows.map(tr => tr.querySelector('.inv-name').value));
    all.forEach(tr => { tr.hidden = true; });
    rows.forEach((tr, i) => { tr.hidden = !found.has(i); });
    GROUPS.forEach(([g]) => { const add = addRow(g); if (add) add.hidden = !!query || g !== S.group; });
    dlg.classList.toggle('ms-filtering', !!query);
    $('.ms-clear').hidden = !query;
    $('.ms-count').textContent = query ? fmt(found.size) + 'টি' : '';
    $('.ms-no-results').hidden = !query || found.size > 0 || !rows.length;
  }
  const clearSearch = () => { $('.ms-search').value = ''; filterRows(); };
  const COLS = ['ক্রমিক নং', 'আইটেমের নাম', 'পূর্বের স্টক', 'নতুন স্টক', 'মোট', 'অবশিষ্ট', 'খরচ', 'দর', 'মোট টাকা (অবশিষ্ট × দর)'];
  const money = n => '৳ ' + Number(n).toLocaleString('bn-BD', { maximumFractionDigits: 2 });
  const out = (k, label, v) => `<td data-l="${label}" data-o="${k}">${v}</td>`;
  // টাইপ করার সাথে সাথে মোট, খরচ ও টাকা হিসাব
  function recalc() {
    let stock = 0, spent = 0;
    rowsEls().forEach(tr => {
      const r = S.rows[tr.dataset.i], val = f => { const v = parse(tr.querySelector(`[data-f="${f}"]`).value); return v === '' || !(Number(v) >= 0) ? null : Number(v); };
      const total = r.prev + (val('added') || 0), left = val('left') ?? total, rate = val('rate') ?? r.rate, used = total - left;
      tr.querySelector('[data-o="total"]').textContent = fmt(total);
      const u = tr.querySelector('[data-o="used"]'); u.textContent = fmt(used); u.classList.toggle('neg', used < -1e-9);
      tr.querySelector('[data-o="amount"]').textContent = rate == null ? '' : money(left * rate);
      if (r.group !== S.group) return;
      stock += left * (rate || 0); spent += Math.max(used, 0) * (rate || 0);
    });
    $('.inv-sum').textContent = money(stock); $('.inv-use').textContent = money(spent);
  }
  // fresh = আগেই আনা ডাটা (sync থেকে)। একই ক্যাটাগরি ও তারিখ হলে টেবিল না মুছে চুপচাপ বদলায়।
  async function load(fresh) {
    const id = ++loadId, body = dlg.querySelector('tbody');
    const same = S.shown === S.section + '|' + S.date;
    const note = t => { body.innerHTML = `<tr><td colspan="${COLS.length}">${esc(t)}</td></tr>`; };
    if (!same) { S.shown = null; note('লোড হচ্ছে…'); }
    await queue;
    let d = fresh;
    try { if (!d) d = await call(`/inventory?section=${S.section}&date=${S.date}`); }
    catch (e) { if (id === loadId && !same) note('লোড হয়নি: ' + e.message); throw e; }
    if (id !== loadId || drag) return;
    // আনার ফাঁকে কিছু লেখা হয়ে থাকলে আগে সেভ, তারপর আবার আনা; যাতে লেখাটা হারিয়ে না যায়
    if (same && pending.size) { flushPending(); return load(); }
    const act = document.activeElement, keep = same && body.contains(act) && act.dataset.f ? { id: act.closest('tr').dataset.id, f: act.dataset.f } : null;
    S.rows = d.rows; S.date = d.date; S.snap = JSON.stringify(d.rows);
    dlg.querySelector('[type=date]').value = d.date;
    limitDate();
    dlg.querySelector('.inv-head h3').textContent = S.sections.find(x => x.key === S.section).label + ' — ইনভেন্টরি';
    dlg.querySelector('.inv-head .ms-date').textContent = new Date(d.date + 'T00:00:00').toLocaleDateString('bn-BD', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    body.innerHTML = d.rows.map((r, i) => `<tr data-i="${i}" data-id="${r.id}"><th><button type="button" class="ms-no" title="নম্বর লিখে জায়গা বদলান" aria-label="${esc(r.name)} ক্রমিক বদলান">${r.no.toLocaleString('bn-BD')}</button></th>
      <td class="name" data-l="আইটেম"><div class="inv-nm"><button type="button" class="ms-drag" title="টেনে সাজান (কিবোর্ডে ↑ ↓)" aria-label="${esc(r.name)} টেনে সাজান">${DRAG}</button><input class="inv-name" value="${esc(r.name)}" maxlength="80" aria-label="আইটেমের নাম"><select class="inv-unit" aria-label="${esc(r.name)} একক">${unitOpts(r.unit)}</select><button type="button" class="inv-del" title="সারি সরান" aria-label="${esc(r.name)} সারি সরান">${DEL}</button></div></td>
      <td class="auto p0" data-l="পূর্বের" data-o="prev">${fmt(r.prev)}</td>${cell(r, 'added', 'নতুন স্টক', r.added)}<td class="auto t" data-l="মোট" data-o="total"></td>${cell(r, 'left', 'অবশিষ্ট', r.left)}<td class="auto u" data-l="খরচ" data-o="used"></td>${cell(r, 'rate', 'দর', r.rate)}<td class="auto m" data-l="মোট টাকা" data-o="amount"></td></tr>`).join('') + GROUPS.map(([g, l]) => `<tr class="inv-new" data-g="${g}"><td colspan="${COLS.length}"><div><input class="inv-new-name" value="${esc(drafts[g]?.name || '')}" maxlength="80" autocomplete="off" placeholder="${l}-এ নতুন আইটেমের নাম" aria-label="${l}-এ নতুন আইটেমের নাম"><select class="inv-new-unit" aria-label="${l} একক">${unitOpts(drafts[g]?.unit || 'kg')}</select><button type="button" class="inv-new-add">+ যোগ করুন</button></div></td></tr>`).join('');
    layout();
    if (!same) dlg.querySelector('.inv-scroll').scrollTop = 0;
    S.shown = S.section + '|' + d.date;
    recalc();
    filterRows();
    if (keep) body.querySelector(`tr[data-id="${keep.id}"] [data-f="${keep.f}"]`)?.focus({ preventScroll: true });
    status(HINT);
  }
  function limitDate() { // আজকের পরের দিনে যাওয়া যাবে না
    const t = today(), box = dlg.querySelector('[type=date]'), next = dlg.querySelector('[data-step="1"]');
    box.max = t;
    next.disabled = S.date >= t;
  }
  async function download() {
    flushPending();
    await queue;
    const label = S.sections.find(x => x.key === S.section).label;
    const rows = [];
    inGroup(S.group).forEach(tr => {
      const r = S.rows[tr.dataset.i];
      const cells = [...tr.children].slice(2).map(td => { const i = td.querySelector('input'); return (i ? i.value : td.textContent); });
      rows.push(`<tr><td>${esc(tr.querySelector('.ms-no').textContent)}</td><td>${esc(r.name)} (${esc(r.unitLabel)})</td>${cells.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`);
    });
    const groupLabel = GROUPS.find(g => g[0] === S.group)[1];
    const frame = document.createElement('iframe');
    frame.title = 'ইনভেন্টরি PDF';
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:900px;height:800px;border:0';
    frame.onload = async () => {
      try {
        const win = frame.contentWindow;
        if (frame.contentDocument.fonts) await frame.contentDocument.fonts.ready;
        win.addEventListener('afterprint', () => frame.remove(), { once: true });
        win.focus();
        win.print();
      } catch (error) {
        frame.remove();
        fail(error);
      }
    };
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--fp-accent').trim() || '#a26f21';
    frame.srcdoc = `<!doctype html><html lang="bn"><head><meta charset="utf-8"><title>ফুড প্লেস - ${esc(label)} ইনভেন্টরি - ${esc(S.date)}</title>
      <style>
        @page{size:A4 landscape;margin:12mm}
        *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
        body{font-family:'Noto Sans Bengali','Nirmala UI',sans-serif;color:#201e1e}
        header{text-align:center;margin:0 0 16px}
        h1{margin:0 0 4px;color:${accent};font-size:19px}
        p{margin:0;color:#5f574e;font-size:12px}
        table{width:100%;border-collapse:collapse;font-size:12px}
        thead{display:table-header-group}
        th,td{padding:8px 6px;border:1px solid #d9d0c1;text-align:center}
        th{background:color-mix(in srgb,${accent} 52%,#14100a);color:#fff;font-weight:700}
        tbody td:nth-child(2){text-align:left}
        tbody tr:nth-child(even){background:#f8f5f0}
        tr{break-inside:avoid}
      </style></head><body>
      <header><h1>ফুড প্লেস — ${esc(label)} ইনভেন্টরি (${groupLabel})</h1><p>${new Date(S.date + 'T00:00:00').toLocaleDateString('bn-BD', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></header>
      <table><thead><tr><th rowspan="2">ক্রমিক নং</th><th rowspan="2">আইটেমের নাম</th><th colspan="3">স্টক</th><th colspan="2">ব্যবহার</th><th rowspan="2">দর</th><th rowspan="2">মোট টাকা (অবশিষ্ট × দর)</th></tr><tr><th>পূর্বের</th><th>নতুন স্টক</th><th>মোট</th><th>অবশিষ্ট</th><th>খরচ</th></tr></thead>
      <tbody>${rows.join('')}</tbody></table><p>সর্বমোট টাকা: ${esc($('.inv-sum').textContent)} | খরচের টাকা: ${esc($('.inv-use').textContent)}</p>
      </body></html>`;
    document.body.appendChild(frame);
  }
  const pending = new Map(); // টাইপ করতে করতেই অটো সেভ (থামার ০.৫ সেকেন্ড পরে)
  const dirty = new Map(); // সারি → যে ঘরগুলো বদলানো হয়েছে
  function autosave(tr, f) {
    if (f) dirty.set(tr, (dirty.get(tr) || new Set()).add(f));
    clearTimeout(pending.get(tr));
    status('সংরক্ষণ হচ্ছে…');
    pending.set(tr, setTimeout(() => { pending.delete(tr); save(tr); }, 500));
  }
  function flushPending() { for (const [tr, t] of pending) { clearTimeout(t); pending.delete(tr); save(tr); } }
  function status(text) { dlg.querySelector('.inv-status').textContent = text; }
  function save(tr) {
    const row = S.rows[tr.dataset.i];
    const data = { section: S.section, id: row.id, date: S.date };
    const fields = dirty.get(tr) || new Set(); dirty.delete(tr);
    if (!fields.size) return;
    for (const el of tr.querySelectorAll('[data-f]')) {
      if (!fields.has(el.dataset.f)) continue;
      const v = parse(el.value), bad = v !== '' && !(Number(v) >= 0);
      el.classList.toggle('bad', bad);
      if (bad) { dirty.set(tr, fields); return status('ভুল সংখ্যা, সংরক্ষণ হয়নি'); }
      data[el.dataset.f] = v;
    }
    status('সংরক্ষণ হচ্ছে…');
    queue = queue.then(() => call('/inventory', 'PUT', data)).then(() => { remember(row, data); status('সংরক্ষিত ✓'); }, e => {
      status('সংরক্ষণ হয়নি: ' + e.message);
      if (window.toast) toast(e.message);
      setTimeout(() => load().then(() => status('সংরক্ষণ হয়নি: ' + e.message)).catch(fail), 0); // সার্ভারের আসল সংখ্যা ফিরিয়ে আনে
    });
  }
  const fail = e => status(e.message);
  // নিজের সেভ করা সংখ্যা মনে রাখে, যাতে পরের sync এটাকে "অন্যের আপডেট" ভেবে টেবিল আবার না আঁকে
  function remember(row, data) {
    const round = n => Math.round(n * 1000) / 1000;
    for (const f of ['added', 'left', 'rate']) if (data[f] !== undefined) row[f] = data[f] === '' ? null : Number(data[f]);
    row.total = round(row.prev + (row.added || 0));
    row.used = round(row.total - (row.left ?? row.total));
    S.snap = JSON.stringify([...S.rows].sort((a, b) => a.no - b.no));
  }

  async function removeRow(tr) {
    const r = S.rows[tr.dataset.i];
    if (!confirm(`"${r.name}" সারিটি এই ক্যাটাগরি থেকে সরাবেন? `)) return;
    try {
      await queue;
      const query = new URLSearchParams({ section: S.section, id: String(r.id) });
      await call('/inventory/item?' + query, 'DELETE');
      await load();
      status('সারি সরানো হয়েছে');
    } catch (e) { fail(e); if (window.toast) toast(e.message); }
  }

  // ---- ক্রম সাজানো: টেনে, নম্বর লিখে, অথবা কিবোর্ডে ↑ ↓ ----
  let drag = null;
  // tr-কে নিজের ভাগের at নম্বর জায়গায় (০ থেকে) বসায়: সাথে সাথে দেখায়, তারপর সার্ভারে রাখে
  function moveRow(tr, at) {
    const group = groupOfRow(tr), list = inGroup(group), from = list.indexOf(tr);
    at = Math.max(0, Math.min(list.length - 1, at));
    if (from < 0 || from === at) return;
    flushPending();
    list.splice(from, 1); list.splice(at, 0, tr);
    const order = GROUPS.flatMap(([g]) => g === group ? list : inGroup(g));
    layout(order);
    order.forEach((row, i) => { S.rows[row.dataset.i].no = i + 1; });
    tr.classList.remove('ms-moved'); void tr.offsetWidth; tr.classList.add('ms-moved');
    S.snap = JSON.stringify([...S.rows].sort((a, b) => a.no - b.no));
    const ids = order.map(row => Number(row.dataset.id));
    const section = S.section;
    status('ক্রম সংরক্ষণ হচ্ছে…');
    queue = queue.then(() => call('/inventory/order', 'PUT', { section, ids }))
      .then(() => status(`ক্রম সংরক্ষিত ✓ (${fmt(at + 1)} নম্বরে)`), e => { fail(e); setTimeout(() => load().catch(fail), 0); });
  }

  function editNumber(btn) {
    const tr = btn.closest('tr'), now = inGroup(groupOfRow(tr)).indexOf(tr) + 1;
    const input = document.createElement('input');
    input.className = 'ms-no-edit'; input.inputMode = 'numeric'; input.value = bnDigits(now);
    input.setAttribute('aria-label', 'নতুন ক্রমিক নম্বর');
    btn.hidden = true; btn.after(input); input.focus(); input.select();
    let done = false;
    const finish = (commit, refocus) => {
      if (done) return; done = true;
      const n = Number(parse(input.value));
      input.remove(); btn.hidden = false;
      if (commit && Number.isInteger(n) && n > 0 && tr.isConnected) {
        moveRow(tr, n - 1);
        if (!dlg.classList.contains('ms-filtering')) tr.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
      if (refocus) btn.focus({ preventScroll: true });
    };
    input.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      e.preventDefault(); e.stopPropagation(); finish(e.key === 'Enter', true);
    });
    input.addEventListener('blur', () => finish(true));
  }

  // টানার সময় কোথায় বসবে: নিজেকে বাদ দিয়ে প্রথম যে সারির মাঝখান পয়েন্টারের নিচে
  function aim() {
    const others = inGroup(S.group).filter(r => r !== drag.tr);
    let i = others.findIndex(r => { const b = r.getBoundingClientRect(); return drag.y < b.top + b.height / 2; });
    if (i < 0) i = others.length;
    drag.to = i;
    const b = (others[i] || addRow(S.group)).getBoundingClientRect(), box = $('.inv-scroll').getBoundingClientRect();
    Object.assign(drag.line.style, { top: b.top - 2 + 'px', left: box.left + 'px', width: box.width + 'px' });
    drag.ghost.style.transform = `translate(${drag.x + 14}px, ${drag.y - 20}px)`;
    drag.ghost.querySelector('b').textContent = fmt(i + 1);
  }
  function autoScroll() {
    if (!drag || !drag.line) return;
    const box = $('.inv-scroll'), b = box.getBoundingClientRect();
    const top = Math.max(0, $('.inv-bar').getBoundingClientRect().bottom), EDGE = 70;
    const speed = (lo, hi) => drag.y < lo + EDGE ? -Math.min(22, (lo + EDGE - drag.y) / 3) : drag.y > hi - EDGE ? Math.min(22, (drag.y - hi + EDGE) / 3) : 0;
    if (box.scrollHeight > box.clientHeight + 1) box.scrollTop += speed(Math.max(top, b.top), Math.min(innerHeight, b.bottom));
    const page = dlg.closest('.po-main'), inner = page && page.scrollHeight > page.clientHeight + 1; // স্টাফ পোর্টালে পাতাটি নিজের ভেতরে স্ক্রল করে
    (inner ? page : window).scrollBy({ top: speed(top, innerHeight), behavior: 'instant' });
    aim();
    drag.frame = requestAnimationFrame(autoScroll);
  }
  function onMove(e) {
    if (e.pointerId !== drag.id) return;
    drag.x = e.clientX; drag.y = e.clientY;
    if (drag.line) return aim();
    if (Math.hypot(drag.x - drag.sx, drag.y - drag.sy) < 5) return;
    drag.line = document.createElement('div'); drag.line.className = 'ms-dropline';
    drag.ghost = document.createElement('div'); drag.ghost.className = 'ms-ghost';
    drag.ghost.innerHTML = `<b></b><span>${esc(drag.tr.querySelector('.inv-name').value)}</span>`;
    document.body.append(drag.line, drag.ghost);
    drag.tr.classList.add('ms-dragging'); document.body.classList.add('ms-grabbing');
    autoScroll();
  }
  function endDrag(commit) {
    if (!drag) return;
    const { tr, to, line, ghost, frame } = drag;
    drag = null;
    removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp);
    removeEventListener('pointercancel', onCancel); removeEventListener('keydown', onEsc);
    cancelAnimationFrame(frame); line?.remove(); ghost?.remove();
    tr.classList.remove('ms-dragging'); document.body.classList.remove('ms-grabbing');
    if (commit && line && tr.isConnected) moveRow(tr, to);
  }
  const onUp = e => { if (e.pointerId === drag.id) endDrag(true); };
  const onCancel = e => { if (e.pointerId === drag.id) endDrag(false); };
  const onEsc = e => { if (e.key === 'Escape') endDrag(false); };

  function editItem(tr) {
    const r = S.rows[tr.dataset.i], name = tr.querySelector('.inv-name').value.trim(), section = S.section;
    const unit = tr.querySelector('.inv-unit').value;
    const top = $('.inv-scroll').scrollTop;
    if (!name) { tr.querySelector('.inv-name').value = r.name; return; }
    flushPending();
    const saved = queue.then(() => call('/inventory/item', 'PUT', { section, id: r.id, name, unit }));
    queue = saved.catch(() => {});
    saved.then(() => load()).then(() => { $('.inv-scroll').scrollTop = top; }).then(() => status('সংরক্ষিত ✓'), e => { fail(e); if (window.toast) toast(e.message); setTimeout(() => load().catch(fail), 0); });
  }
  function addItem(tr) {
    const group = tr.dataset.g, btn = tr.querySelector('.inv-new-add'), box = tr.querySelector('.inv-new-name');
    const name = box.value.trim(), unit = tr.querySelector('.inv-new-unit').value, section = S.section;
    if (!name) return box.focus();
    if (btn.disabled) return;
    btn.disabled = true;
    flushPending();
    const saved = queue.then(() => call('/inventory/item', 'PUT', { section, name, unit, group }));
    queue = saved.catch(() => {});
    saved.then(() => { delete drafts[group]; box.value = ''; clearSearch(); return load(); })
      .then(() => { const next = addRow(group); next.querySelector('.inv-new-unit').value = unit; next.querySelector('.inv-new-name').focus(); next.scrollIntoView({ block: 'nearest' }); })
      .catch(e => { fail(e); if (window.toast) toast(e.message); })
      .finally(() => { btn.disabled = false; });
  }
  function build() {
    dlg = document.createElement('section');
    dlg.className = 'inv inv-ms inv-cat';
    dlg.innerHTML = `<div class="inv-bar"><div class="inv-date"><button type="button" data-step="-1" aria-label="আগের দিন">‹</button><input type="date" aria-label="তারিখ"><button type="button" data-step="1" aria-label="পরের দিন">›</button></div><label class="inv-pick"><span>ক্যাটাগরি</span><select aria-label="ক্যাটাগরি"></select></label><label class="inv-pick inv-sub"><span>ভাগ</span><select aria-label="ভাগ">${GROUPS.map(([g, l]) => `<option value="${g}"${g === S.group ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <div class="ms-find"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input class="ms-search" type="text" inputmode="search" enterkeyhint="search" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="খুঁজুন: chal, tel, চিনি" aria-label="আইটেম খুঁজুন"><span class="ms-count" role="status"></span><button type="button" class="ms-clear" aria-label="খোঁজা মুছুন" hidden>×</button></div><button type="button" class="inv-print">প্রিন্ট করুন</button></div>
      <div class="inv-head"><h3></h3><span class="ms-date"></span><span class="inv-status" role="status"></span></div>
      <div class="inv-card"><div class="inv-scroll"><table><colgroup><col class="c-no"><col class="c-name"><col><col><col><col><col><col><col class="c-money"></colgroup><thead class="inv-sheet-head"><tr><th rowspan="2" class="hx-green">ক্রমিক<br>নং</th><th rowspan="2" class="hx-green">আইটেমের নাম</th><th colspan="3" class="hx-blue">স্টক</th><th colspan="2" class="hx-purple">ব্যবহার</th><th rowspan="2" class="hx-teal">দর</th><th rowspan="2" class="hx-brown">মোট টাকা<br><small>অবশিষ্ট × দর</small></th></tr><tr><th class="hx-blue">পূর্বের</th><th class="hx-blue">নতুন স্টক</th><th class="hx-blue">মোট</th><th class="hx-purple">অবশিষ্ট</th><th class="hx-purple">খরচ</th></tr></thead><tbody></tbody></table></div>
      <div class="inv-totals"><div class="inv-tcard"><span>সর্বমোট টাকা<small>অবশিষ্ট × দর</small></span><b class="inv-sum"></b></div><div class="inv-tcard use"><span>সর্বমোট খরচের টাকা<small>খরচ × দর</small></span><b class="inv-use"></b></div></div>
      <p class="ms-no-results" role="status" hidden>কোনো আইটেম পাওয়া যায়নি।</p>
      <p class="inv-empty" hidden>এই ক্যাটাগরিতে এখনো কোনো আইটেম নেই। নিচে নাম লিখে সারি যোগ করুন।</p></div>`;
    if (admin) {
      dlg.hidden = true;
      document.querySelector('#app main').appendChild(dlg);
      document.querySelectorAll('aside nav button:not(.inv-open)').forEach(b => b.addEventListener('click', hide));
    } else { dlg.hidden = true; document.querySelector('.po-main').appendChild(dlg); }
    dlg.addEventListener('input', e => {
      if (e.target.matches('.ms-search')) return filterRows();
      const added = e.target.closest('tr.inv-new');
      if (added) { drafts[added.dataset.g] = { name: added.querySelector('.inv-new-name').value, unit: added.querySelector('.inv-new-unit').value }; return; }
      const tr = e.target.closest('tbody tr');
      if (!tr) return;
      banglifyInput(e.target);
      if (e.target.dataset.f) { recalc(); autosave(tr, e.target.dataset.f); }
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden) flushPending(); });
    window.addEventListener('pagehide', flushPending);
  dlg.addEventListener('pointerdown', e => {
      const handle = e.target.closest('.ms-drag');
      if (!handle || e.button !== 0 || drag) return;
      if (dlg.classList.contains('ms-filtering')) return status('খোঁজার সময় টানা যায় না; ক্রমিক নম্বরে চাপ দিয়ে নতুন নম্বর লিখুন');
      e.preventDefault(); handle.focus({ preventScroll: true });
      drag = { tr: handle.closest('tr'), id: e.pointerId, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY };
      addEventListener('pointermove', onMove); addEventListener('pointerup', onUp);
      addEventListener('pointercancel', onCancel); addEventListener('keydown', onEsc);
    });
    dlg.addEventListener('keydown', e => {
      const handle = e.target.closest('.ms-drag');
      if (!handle || !['ArrowUp', 'ArrowDown'].includes(e.key) || dlg.classList.contains('ms-filtering')) return;
      e.preventDefault();
      const tr = handle.closest('tr');
      moveRow(tr, inGroup(S.group).indexOf(tr) + (e.key === 'ArrowUp' ? -1 : 1));
      handle.focus({ preventScroll: true }); tr.scrollIntoView({ block: 'nearest' });
    });
    $('.ms-search').addEventListener('keydown', e => { if (e.key === 'Escape') clearSearch(); });
    document.addEventListener('keydown', e => { // "/" চাপলে খোঁজার ঘরে যায়
      if (e.key !== '/' || !dlg || dlg.hidden || e.target.matches('input, textarea, select')) return;
      e.preventDefault(); $('.ms-search').focus();
    });
    // ঘরে ঢুকলেই পুরনো সংখ্যা সিলেক্ট হয়, তাই সরাসরি নতুন সংখ্যা লেখা যায়
    dlg.addEventListener('focusin', e => { if (e.target.matches('tbody input[data-f]')) setTimeout(() => { if (document.activeElement === e.target) e.target.select(); }); });
    dlg.addEventListener('change', e => {
      if (e.target.matches('.inv-sub select')) {
        flushPending(); S.group = e.target.value; clearSearch(); recalc(); $('.inv-scroll').scrollTop = 0; return;
      }
      if (e.target.matches('.inv-pick select')) return pick(e.target.value);
      if (e.target.type === 'date') { if (e.target.value) { flushPending(); S.date = e.target.value > today() ? today() : e.target.value; load().catch(fail); } return; }
      const tr = e.target.closest('tbody tr'); if (!tr) return;
      if (e.target.matches('.inv-unit, .inv-name')) return editItem(tr);
      if (e.target.dataset.f) { clearTimeout(pending.get(tr)); pending.delete(tr); dirty.set(tr, (dirty.get(tr) || new Set()).add(e.target.dataset.f)); save(tr); }
    });
    dlg.addEventListener('keydown', e => {
      const tr = e.target.closest('tbody tr');
      if (e.key !== 'Enter' || !tr) return;
      e.preventDefault();
      if (tr.matches('.inv-new')) return addItem(tr);
      // Enter = একই সারির পরের লেখার ঘর (নতুন স্টক → অবশিষ্ট → দর), শেষে পরের সারি
      const boxes = rowsEls().filter(r => !r.hidden).flatMap(r => [...r.querySelectorAll('input[data-f]')]);
      const next = e.target.dataset.f ? boxes[boxes.indexOf(e.target) + 1] : tr.querySelector('input[data-f]');
      if (next) next.focus(); else e.target.blur();
    });
    dlg.addEventListener('click', e => {
      if (e.target.closest('.inv-close')) { flushPending(); return dlg.close(); }
      if (e.target.closest('.inv-print')) { download().catch(fail); return; }
      if (e.target.closest('.ms-clear')) { clearSearch(); return $('.ms-search').focus(); }
      if (e.target.closest('.inv-new-add')) return addItem(e.target.closest('tr'));
      if (e.target.closest('.ms-no')) return editNumber(e.target.closest('.ms-no'));
      const del = e.target.closest('.inv-del');
      if (del) { removeRow(del.closest('tr')); return; }
      const step = e.target.closest('[data-step]');
      if (step) { flushPending(); const day = new Date(S.date + 'T00:00:00Z'); day.setUTCDate(day.getUTCDate() + Number(step.dataset.step)); const nd = day.toISOString().slice(0, 10); if (nd > today()) return; S.date = nd; load().catch(fail); return; }
      const b = e.target.closest('[data-s]'); if (b) pick(b.dataset.s);
    });
  }
  // অ্যাডমিন ও স্টাফের আপডেট একে অপরের স্ক্রিনে নিজে থেকে আসে (কেউ টাইপ করতে থাকলে বা সেভ বাকি থাকলে ঘর ধরা হয় না)
  const typing = () => dlg.contains(document.activeElement) && document.activeElement.matches('tbody input');
  let syncing = false;
  async function sync() {
    if (syncing || !dlg || !S.section || document.hidden || dlg.hidden) return;
    if (pending.size || dirty.size || drag || typing()) return;
    syncing = true;
    try {
      await queue;
      const id = loadId, d = await call(`/inventory?section=${S.section}&date=${S.date}`);
      if (id !== loadId || pending.size || dirty.size || typing()) return;
      if (JSON.stringify(d.rows) === S.snap) return;
      const top = dlg.querySelector('.inv-scroll').scrollTop, win = window.scrollY;
      await load(d);
      dlg.querySelector('.inv-scroll').scrollTop = top; window.scrollTo(0, win);
      status('অন্যের আপডেট এসেছে ✓');
    } catch { /* পরের বারে আবার চেষ্টা */ } finally { syncing = false; }
  }
  setInterval(sync, 30000); // এখন একজনই লেখেন, তাই ঘন ঘন দেখার দরকার নেই
  window.addEventListener('focus', sync);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  function pick(key) {
    flushPending();
    S.section = key; Object.keys(drafts).forEach(k => delete drafts[k]); status(''); clearSearch();
    dlg.querySelector('.inv-pick select').innerHTML = S.sections.map(x => `<option value="${x.key}"${x.key === key ? ' selected' : ''}>${x.label}</option>`).join('');
    load().catch(fail);
  }
  async function open() {
    if (!dlg) build();
    const d = await call('/inventory/sections');
    S.sections = d.sections; S.date = today();
    if (admin) {
      dlg.hidden = false;
      dlg.parentElement.classList.add('inv-on', 'ms-on');
      document.querySelectorAll('aside nav button').forEach(b => b.classList.toggle('on', b.classList.contains('inv-open')));
      document.getElementById('navClose')?.click();
      window.scrollTo(0, 0);
    } else dlg.hidden = false;
    pick(S.sections.some(x => x.key === S.section) ? S.section : S.sections[0].key);
  }
  function hide() {
    flushPending();
    if (dlg.hidden) return; // অন্য পাতা আগেই দায়িত্ব নিয়েছে
    dlg.hidden = true;
    dlg.parentElement.classList.remove('inv-on', 'ms-on');
    document.querySelector('.inv-open').classList.remove('on');
  }
  function addButton(nav) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'inv-open';
    b.innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10"/></svg><span>ইনভেন্টরি</span>';
    b.onclick = e => { e.stopPropagation(); open().catch(err => toast(err.message)); };
    nav.appendChild(b);
  }

  // স্টাফ পোর্টাল: সাইডবারে আলাদা "ইনভেন্টরি" ট্যাব; চাপলে নিজের স্ক্রিনে খোলে, সাইডবার থেকে যায়
  let wrapped = false, opening = false;
  function addStaffTab(nav) {
    if (nav.querySelector('[data-potab="inv"]')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.potab = 'inv';
    b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10"/></svg><span>ইনভেন্টরি</span>';
    nav.appendChild(b);
    if (wrapped) return;
    wrapped = true;
    const base = window.setPoTab;
    window.setPoTab = function (tab) {
      base(tab);
      const main = document.querySelector('.po-main'); if (!main) return;
      const on = tab === 'inv';
      main.classList.toggle('po-inv', on);
      if (on) {
        main.scrollTop = 0;
        if (!opening && (!dlg || dlg.hidden)) { opening = true; open().catch(err => toast(err.message)).finally(() => { opening = false; }); }
      } else if (dlg && !dlg.hidden) { flushPending(); dlg.hidden = true; }
    };
  }
  function teardown() { // লগআউটের পর পরের জনের জন্য পুরনো স্ক্রিন রাখা হয় না
    if (!dlg) return;
    flushPending(); dlg.remove(); dlg = null; S.section = '';
    document.querySelector('.po-main')?.classList.remove('po-inv');
    if (typeof poTab !== 'undefined' && poTab === 'inv') poTab = 'att';
  }

  if (admin) {
    const nav = document.querySelector('aside nav'); if (nav) addButton(nav);
    return;
  }
  const portal = document.getElementById('portal'); if (!portal) return;
  let busy = false;
  async function setup() {
    const nav = document.querySelector('.po-nav');
    if (portal.hidden) teardown();
    if (busy || portal.hidden || !nav || nav.dataset.inv || !localStorage.ptoken) return;
    busy = true;
    let failed = false;
    try { await portalApi('/inventory/sections'); addStaffTab(nav); }
    catch (err) { failed = err.status !== 401 && err.status !== 403; }
    nav.dataset.inv = '1'; busy = false;
    if (failed) setTimeout(recheck, 10000); // নেট বা সার্ভার সমস্যা হলে আবার চেষ্টা
  }
  function recheck() {
    const nav = document.querySelector('.po-nav');
    if (nav) { delete nav.dataset.inv; setup(); }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) recheck(); });
  new MutationObserver(setup).observe(portal, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  setup();
})();
