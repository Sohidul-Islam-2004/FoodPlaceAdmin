// মূল ভাণ্ডার: ইনভেন্টরি শিটের হুবহু একই চেহারা (.inv স্টাইল)। শুধু "নতুন ক্রয়" ও "দর" লেখা হয়;
// খরচ নিজে থেকে আসে (ক্যাটাগরিতে দেওয়া − ফেরত), অবশিষ্ট = মোট − খরচ।
(function () {
  // ম্যানেজার: সাইডবারের বোতাম; স্টাফ পোর্টাল: অনুমতি থাকলে আলাদা ট্যাব (portal-tabs.js)
  const admin = location.pathname.startsWith('/manager');
  if (!admin && !location.pathname.startsWith('/staff')) return;
  const nav = admin ? document.querySelector('aside nav') : null, main = document.querySelector(admin ? '#app main' : '.po-main');
  if (!main || (admin && !nav)) return;
  const call = (url, method, body) => (admin ? api : portalApi)(url, method, body);

  const today = () => new Date(Date.now() + 6 * 36e5).toISOString().slice(0, 10);
  const bnDigits = v => String(v).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[Number(d)]);
  const parse = v => String(v).trim().replace(/,/g, '').replace(/৳/g, '').replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d));
  const fmt = n => Number(Number(n || 0).toFixed(2)).toLocaleString('bn-BD');
  const esc = t => String(t ?? '').replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
  const banglify = el => {
    const s = el.selectionStart, e = el.selectionEnd, v = bnDigits(el.value);
    if (v !== el.value) { el.value = v; if (s != null) el.setSelectionRange(s, e); }
  };
  const DEL = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
  const DRAG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="8" cy="5" r="1.5"/><circle cx="16" cy="5" r="1.5"/><circle cx="8" cy="12" r="1.5"/><circle cx="16" cy="12" r="1.5"/><circle cx="8" cy="19" r="1.5"/><circle cx="16" cy="19" r="1.5"/></svg>';
  const longDate = d => new Date(d + 'T00:00:00').toLocaleDateString('bn-BD', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  const UNITS = [['pcs', 'পিস'], ['gram', 'গ্রাম'], ['kg', 'কেজি']];
  const unitLabel = k => (UNITS.find(u => u[0] === k) || UNITS[0])[1];
  const unitOpts = sel => UNITS.map(([k, l]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${l}</option>`).join('');

  const S = { date: today(), data: null };
  const sec = document.createElement('section');
  sec.className = 'inv inv-ms'; sec.hidden = true; main.appendChild(sec);
  sec.innerHTML = `<div class="inv-bar"><div class="inv-date"><button type="button" data-step="-1" aria-label="আগের দিন">‹</button><input type="date" aria-label="তারিখ"><button type="button" data-step="1" aria-label="পরের দিন">›</button></div>
      <span class="inv-status" role="status"></span><button type="button" class="inv-print">প্রিন্ট করুন</button></div>
      <div class="inv-head"><h3>মূল ভাণ্ডার — ইনভেন্টরি</h3><span></span></div>
      <div class="inv-card"><div class="inv-scroll"><table><colgroup><col class="c-no"><col class="c-name"><col><col><col><col><col><col><col class="c-money"></colgroup><thead><tr><th rowspan="2" class="hx-green">ক্রমিক<br>নং</th><th rowspan="2" class="hx-green">আইটেমের নাম</th><th colspan="3" class="hx-blue">স্টক</th><th colspan="2" class="hx-purple">ব্যবহার</th><th rowspan="2" class="hx-teal">দর</th><th rowspan="2" class="hx-brown">মোট টাকা</th></tr><tr><th class="hx-blue">পূর্বের</th><th class="hx-blue">নতুন ক্রয়</th><th class="hx-blue">মোট</th><th class="hx-purple">অবশিষ্ট</th><th class="hx-purple">খরচ</th></tr></thead><tbody></tbody><tfoot><tr><td colspan="8">সর্বমোট খরচের টাকা</td><td><b class="inv-sum"></b></td></tr></tfoot></table></div>
      <p class="inv-empty" hidden>এখনো কোনো আইটেম নেই। নিচে নাম লিখে সারি যোগ করুন।</p>
      <form class="inv-add"><input placeholder="নতুন আইটেমের নাম" maxlength="80" required enterkeyhint="done" aria-label="নতুন আইটেমের নাম"><select class="ms-unit" aria-label="একক">${unitOpts('pcs')}</select><button>+ সারি যোগ করুন</button></form></div>`;

  const searchBar = document.createElement('div');
  searchBar.className = 'ms-searchbar';
  searchBar.innerHTML = '<input class="ms-search" type="search" placeholder="আইটেম খুঁজুন" aria-label="মূল ভাণ্ডারের আইটেম খুঁজুন">';
  const noResults = document.createElement('p');
  noResults.className = 'ms-no-results';
  noResults.setAttribute('role', 'status');
  noResults.textContent = 'কোনো আইটেম পাওয়া যায়নি।';
  noResults.hidden = true;
  const card = sec.querySelector('.inv-card');
  card.insertBefore(searchBar, card.querySelector('.inv-scroll'));
  card.insertBefore(noResults, card.querySelector('.inv-empty'));

  const $ = s => sec.querySelector(s);
  const status = t => { $('.inv-status').textContent = t; };
  const fail = e => { status(e.message); if (window.toast) toast(e.message); };
  const cell = (f, label, v, ph, name) => `<td data-l="${label}"><input data-f="${f}" value="${v ? bnDigits(v) : ''}" inputmode="decimal" data-calc placeholder="${ph || 'লিখুন'}" enterkeyhint="next" autocomplete="off" aria-label="${esc(name)} ${label}"></td>`;
  const rowsEls = () => [...sec.querySelectorAll('tbody tr[data-id]')];
  function filterRows() {
    const query = $('.ms-search').value.trim().toLowerCase().replace(/\s+/g, ' ');
    let visible = 0;
    for (const tr of rowsEls()) {
      const name = tr.querySelector('.inv-name').value.trim().toLowerCase().replace(/\s+/g, ' ');
      tr.hidden = !!query && !name.includes(query);
      if (!tr.hidden) visible++;
    }
    $('.ms-no-results').hidden = !query || visible > 0 || !S.data || !S.data.rows.length;
  }

  function paint(tr, r) { // হিসাবের ঘর (ইনপুট না ছুঁয়ে)
    const n = Number(parse(tr.querySelector('[data-f="n"]').value)) || 0, total = r.p + n, left = total - r.useQ;
    tr.querySelector('.p0').textContent = fmt(r.p);
    tr.querySelector('.t').textContent = fmt(total);
    const lq = tr.querySelector('.lq'); lq.textContent = fmt(left); lq.classList.toggle('neg', left < 0);
    tr.querySelector('.u').textContent = fmt(r.useQ);
    tr.querySelector('.m').textContent = r.useQ ? fmt(r.useM) : '—';
  }
  const total = () => { $('.inv-sum').textContent = '৳ ' + fmt(S.data.totals.useM); };
  function render() {
    const d = S.data;
    $('.inv-head span').textContent = longDate(d.date);
    $('tbody').innerHTML = d.rows.map(r => `<tr data-id="${r.id}"><th>${fmt(r.no)}</th>
      <td class="name" data-l="আইটেম"><div class="inv-nm"><button type="button" class="ms-drag" draggable="true" title="টেনে আইটেম সাজান" aria-label="${esc(r.name)} টেনে সাজান">${DRAG}</button><input class="inv-name" value="${esc(r.name)}" maxlength="80" aria-label="আইটেমের নাম"><select class="inv-unit" aria-label="${esc(r.name)} একক" title="একক">${unitOpts(r.unit)}</select><button type="button" class="inv-del" data-item="${r.id}" title="সারি মুছুন" aria-label="${esc(r.name)} সারি মুছুন">${DEL}</button></div></td>
      <td class="auto p0" data-l="পূর্বের"></td>${cell('n', 'নতুন ক্রয়', r.inQ, '', r.name)}<td class="auto t" data-l="মোট"></td>
      <td class="auto lq" data-l="অবশিষ্ট"></td><td class="auto u" data-l="খরচ"></td>${cell('r', 'দর', r.inR, r.rate ? 'গড় ' + fmt(r.rate) + '/' + unitLabel(r.unit) : '', r.name)}<td class="auto m" data-l="মোট টাকা"></td></tr>`).join('');
    $('.inv-empty').hidden = d.rows.length > 0;
    d.rows.forEach(r => paint($(`tbody tr[data-id="${r.id}"]`), r));
    total();
  }
  async function load(keep) {
    const d = await call('/mainstock?date=' + S.date);
    S.data = d; S.date = d.date;
    const box = $('[type=date]'); box.value = d.date;
    if (keep && d.rows.length === rowsEls().length && d.rows.every((r, i) => String(r.id) === rowsEls()[i].dataset.id && rowsEls()[i].querySelector('.inv-unit').value === r.unit)) {
      $('.inv-head span').textContent = longDate(d.date);
      d.rows.forEach(r => paint($(`tbody tr[data-id="${r.id}"]`), r)); total();
    } else render();
    filterRows();
  }

  const timers = new Map(); let queue = Promise.resolve();
  function save(tr) {
    const q = parse(tr.querySelector('[data-f="n"]').value), rt = parse(tr.querySelector('[data-f="r"]').value);
    if (q !== '' && !(Number(q) >= 0)) return status('ভুল সংখ্যা, সংরক্ষণ হয়নি');
    if (q !== '' && Number(q) > 0 && !(Number(rt) > 0)) return status('দর লিখুন');
    status('সংরক্ষণ হচ্ছে…');
    queue = queue.then(() => call('/mainstock/purchase', 'PUT', { date: S.date, item: Number(tr.dataset.id), qty: q, rate: rt }))
      .then(() => load(true)).then(() => status('সংরক্ষিত ✓'), e => { fail(e); setTimeout(() => load().catch(fail), 0); });
  }
  const later = tr => { clearTimeout(timers.get(tr)); timers.set(tr, setTimeout(() => { timers.delete(tr); save(tr); }, 700)); };
  const flush = () => { for (const [tr, t] of timers) { clearTimeout(t); timers.delete(tr); save(tr); } };

  function print() {
    flush();
    const d = S.data, rows = d.rows.map(r => { const n = r.inQ, t = r.p + n;
      return `<tr><td>${fmt(r.no)}</td><td>${esc(r.name)} (${esc(r.unitLabel)})</td><td>${fmt(r.p)}</td><td>${n ? fmt(n) : '—'}</td><td>${fmt(t)}</td><td>${fmt(t - r.useQ)}</td><td>${r.useQ ? fmt(r.useQ) : '—'}</td><td>${r.inR ? fmt(r.inR) : '—'}</td><td>${r.useQ ? fmt(r.useM) : '—'}</td></tr>`; }).join('');
    const frame = document.createElement('iframe');
    frame.title = 'মূল ভাণ্ডার PDF';
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:1100px;height:800px;border:0';
    frame.onload = async () => {
      try { const w = frame.contentWindow; if (frame.contentDocument.fonts) await frame.contentDocument.fonts.ready; w.addEventListener('afterprint', () => frame.remove(), { once: true }); w.focus(); w.print(); }
      catch (e) { frame.remove(); fail(e); }
    };
    frame.srcdoc = `<!doctype html><html lang="bn"><head><meta charset="utf-8"><title>ফুড প্লেস - মূল ভাণ্ডার - ${esc(d.date)}</title><style>
      @page{size:A4 landscape;margin:12mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      body{font-family:'Noto Sans Bengali','Nirmala UI',sans-serif;color:#17231c}header{text-align:center;margin:0 0 16px}h1{margin:0 0 4px;color:#1d6f42;font-size:19px}p{margin:0;color:#526357;font-size:12px}
      table{width:100%;border-collapse:collapse;font-size:11px}thead{display:table-header-group}th,td{padding:7px 5px;border:1px solid #cfd8d3;text-align:right}
      th{background:#1d6f42;color:#fff;text-align:center}th.b{background:#7f571a}th.p{background:#70675e}th.t{background:#0f7b78}tbody td:nth-child(2){text-align:left}
      tbody tr:nth-child(even){background:#f1f7f3}tr{break-inside:avoid}tfoot td{background:#fff1c7;color:#6b4300;font-weight:700}</style></head><body>
      <header><h1>ফুড প্লেস — মূল ভাণ্ডার ইনভেন্টরি</h1><p>${longDate(d.date)}</p></header>
      <table><thead><tr><th rowspan="2">ক্রমিক নং</th><th rowspan="2">আইটেমের নাম</th><th colspan="3" class="b">স্টক</th><th colspan="2" class="p">ব্যবহার</th><th rowspan="2" class="t">দর</th><th rowspan="2" class="b">মোট টাকা</th></tr>
      <tr><th class="b">পূর্বের</th><th class="b">নতুন ক্রয়</th><th class="b">মোট</th><th class="p">অবশিষ্ট</th><th class="p">খরচ</th></tr></thead>
      <tbody>${rows}</tbody><tfoot><tr><td colspan="8">সর্বমোট খরচের টাকা</td><td>${fmt(d.totals.useM)}</td></tr></tfoot></table></body></html>`;
    document.body.appendChild(frame);
  }

  let draggedRow = null;
  sec.addEventListener('dragstart', e => {
    const handle = e.target.closest('.ms-drag');
    if (!handle) return;
    draggedRow = handle.closest('tr[data-id]');
    if (!draggedRow) return;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', draggedRow.dataset.id);
    draggedRow.classList.add('ms-dragging');
  });
  sec.addEventListener('dragover', e => {
    const target = e.target.closest('tbody tr[data-id]');
    if (!draggedRow || !target || target === draggedRow) return;
    e.preventDefault();
  });
  sec.addEventListener('drop', async e => {
    const source = draggedRow, target = e.target.closest('tbody tr[data-id]'), y = e.clientY;
    if (!source || !target || source === target) return;
    e.preventDefault();
    flush();
    await queue;
    if (!source.isConnected || !target.isConnected) return;
    const previous = rowsEls().map(row => row.dataset.id);
    const rect = target.getBoundingClientRect();
    const after = y > rect.top + rect.height / 2;
    target.parentNode.insertBefore(source, after ? target.nextSibling : target);
    const ids = rowsEls().map(row => Number(row.dataset.id));
    if (ids.every((id, i) => String(id) === previous[i])) return;
    status('আইটেমের ক্রম সংরক্ষণ হচ্ছে…');
    try {
      await call('/mainstock/order', 'PUT', { ids });
      await load();
      status('আইটেমের ক্রম সংরক্ষিত ✓');
    } catch (err) {
      fail(err);
      load().catch(fail);
    }
  });
  sec.addEventListener('dragend', e => {
    const row = e.target.closest('.ms-drag')?.closest('tr[data-id]');
    if (row) row.classList.remove('ms-dragging');
    draggedRow = null;
  });
  sec.addEventListener('input', e => {
    const t = e.target, tr = t.closest('tbody tr[data-id]');
    if (t.matches('.ms-search')) { filterRows(); return; }
    if (!tr || !t.dataset.f) return;
    banglify(t);
    const r = S.data.rows.find(x => String(x.id) === tr.dataset.id); if (r) paint(tr, r);
    status('সংরক্ষণ হচ্ছে…'); later(tr);
  });
  sec.addEventListener('change', e => {
    const t = e.target;
    if (t.type === 'date') { if (t.value) { flush(); S.date = t.value; load().catch(fail); } return; }
    const tr = t.closest('tbody tr[data-id]'); if (!tr) return;
    if (t.matches('.inv-unit')) {
      const row = S.data.rows.find(x => String(x.id) === tr.dataset.id);
      call('/mainstock/item', 'PUT', { id: Number(tr.dataset.id), name: tr.querySelector('.inv-name').value.trim() || (row && row.name), unit: t.value })
        .then(() => load().then(() => status('একক সংরক্ষিত ✓')), err => { fail(err); load().catch(fail); });
    } else if (t.matches('.inv-name')) {
      const name = t.value.trim();
      if (!name) return load().catch(fail);
      call('/mainstock/item', 'PUT', { id: Number(tr.dataset.id), name }).then(() => { filterRows(); status('সংরক্ষিত ✓'); }, err => { fail(err); load().catch(fail); });
    } else if (t.dataset.f) { clearTimeout(timers.get(tr)); timers.delete(tr); save(tr); }
  });
  sec.addEventListener('keydown', e => {
    const tr = e.target.closest('tbody tr[data-id]'); if (e.key !== 'Enter' || !tr) return;
    e.preventDefault();
    const next = tr.nextElementSibling?.querySelector(e.target.dataset.f ? `[data-f="${e.target.dataset.f}"]` : '.inv-name');
    if (next) next.focus(); else e.target.blur();
  });
  sec.addEventListener('focusin', e => { if (e.target.matches('tbody input[data-f]')) setTimeout(() => { if (document.activeElement === e.target) e.target.select(); }); });
  sec.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = e.target.querySelector('button'), box = e.target.querySelector('input'), unit = e.target.querySelector('.ms-unit');
    if (btn.disabled) return; btn.disabled = true;
    try { await call('/mainstock/item', 'PUT', { name: box.value.trim(), unit: unit.value }); box.value = ''; unit.value = 'pcs'; await load(); status('সংরক্ষিত ✓'); const s = $('.inv-scroll'); s.scrollTop = s.scrollHeight; }
    catch (err) { fail(err); } finally { btn.disabled = false; }
  });
  sec.addEventListener('click', async e => {
    const t = e.target;
    if (t.closest('.inv-print')) return print();
    const step = t.closest('[data-step]');
    if (step) { flush(); const day = new Date(S.date + 'T00:00:00Z'); day.setUTCDate(day.getUTCDate() + Number(step.dataset.step)); S.date = day.toISOString().slice(0, 10); load().catch(fail); return; }
    const del = t.closest('.inv-del'); if (!del) return;
    const name = del.closest('tr').querySelector('.inv-name').value;
    if (!confirm(`"${name}" সারিটি মুছবেন?`)) return;
    try { await call('/mainstock/item?id=' + del.dataset.item, 'DELETE'); await load(); status('সারি মুছে ফেলা হয়েছে'); } catch (err) { fail(err); }
  });

  // ---- সাইডবার বোতাম ----
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'ms-open';
  btn.innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 10l9-6 9 6v10H3zM8 20v-6h8v6M3 10h18"/></svg><span>মূল ভাণ্ডার</span>';
  if (admin) {
  const after = nav.querySelector('.inv-open');
  after ? after.after(btn) : nav.appendChild(btn);
  const hide = () => { flush(); sec.hidden = true; main.classList.remove('ms-on'); btn.classList.remove('on'); };
  nav.addEventListener('click', e => { const b = e.target.closest('button'); if (b && b !== btn) hide(); }, true);
  btn.onclick = e => {
    e.stopPropagation();
    document.querySelectorAll('main > section.inv:not(.inv-ms)').forEach(x => { x.hidden = true; });
    main.classList.remove('inv-on');
    document.querySelectorAll('aside nav button').forEach(b => b.classList.toggle('on', b === btn));
    ['staff', 'att', 'logins', 'acct', 'menu', 'bsheet'].forEach(id => { const el = document.getElementById(id); if (el) el.hidden = true; });
    document.getElementById('pageToolbar') && (document.getElementById('pageToolbar').hidden = true);
    document.getElementById('navClose')?.click();
    main.classList.add('ms-on'); sec.hidden = false; window.scrollTo(0, 0);
    S.date = today(); status('খরচ নিজে থেকে আসে: ক্যাটাগরিতে দেওয়া হলে বাড়ে, ফেরত এলে কমে');
    load().catch(fail);
  };
  } else {
    window.PortalTabs && PortalTabs.add({ key: 'ms', cls: 'po-ms', need: 'mainstock', label: 'মূল ভাণ্ডার', sec,
      icon: btn.querySelector('svg').outerHTML.replace(' class="nav-icon"', ''),
      show() { S.date = today(); sec.hidden = false; status('খরচ নিজে থেকে আসে: ক্যাটাগরিতে দেওয়া হলে বাড়ে, ফেরত এলে কমে'); load().catch(fail); },
      hide() { flush(); sec.hidden = true; } });
  }
  setInterval(() => { if (!sec.hidden && !document.hidden && !timers.size && !sec.contains(document.activeElement)) load(true).catch(() => {}); }, 6000);
})();
