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
  const HINT = 'দেওয়া হলে মূল ভাণ্ডারের খরচ বাড়ে, ফেরত আনলে কমে';
  const S = { sections: [], section: '', date: '', rows: [], catalog: [] };
  let dlg, queue = Promise.resolve(), loadId = 0;

  const esc = t => String(t).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
  const cell = (r, f, label, v) => `<td data-l="${label}"><input data-f="${f}" value="${v == null ? '' : bnDigits(v)}" inputmode="decimal" data-calc placeholder="লিখুন" enterkeyhint="next" autocomplete="off" aria-label="${esc(r.name)} ${label}"></td>`;
  const DEL = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';

  function fillCatalog() {
    const sel = dlg.querySelector('.inv-add select'), btn = dlg.querySelector('.inv-add button');
    sel.innerHTML = S.catalog.length
      ? '<option value="">মূল ভাণ্ডারের আইটেম বেছে নিন</option>' + S.catalog.map(i => `<option value="${i.id}">${esc(i.name)} (${esc(i.unitLabel || 'পিস')})</option>`).join('')
      : '<option value="">যোগ করার মতো আইটেম নেই (মূল ভাণ্ডারে নতুন আইটেম যোগ করুন)</option>';
    sel.disabled = btn.disabled = !S.catalog.length;
  }
  async function load() {
    const id = ++loadId, body = dlg.querySelector('tbody');
    body.innerHTML = '';
    await queue;
    const d = await call(`/inventory?section=${S.section}&date=${S.date}`);
    if (id !== loadId) return;
    S.rows = d.rows; S.catalog = d.catalog || []; S.date = d.date; S.snap = JSON.stringify([d.rows, d.catalog]);
    dlg.querySelector('[type=date]').value = d.date;
    limitDate();
    dlg.querySelector('.inv-head h3').textContent = S.sections.find(x => x.key === S.section).label + ' — ইনভেন্টরি';
    dlg.querySelector('.inv-head span').textContent = new Date(d.date + 'T00:00:00').toLocaleDateString('bn-BD', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    body.innerHTML = d.rows.map((r, i) => `<tr data-i="${i}"><th>${r.no.toLocaleString('bn-BD')}</th>
      <td class="name" data-l="আইটেম"><div class="inv-nm"><span>${esc(r.name)}</span><small class="inv-u">${esc(r.unitLabel || 'পিস')}</small><button type="button" class="inv-del" title="সারি সরান" aria-label="${esc(r.name)} সারি সরান">${DEL}</button></div></td>
      ${cell(r, 'given', 'দেওয়া হয়েছে', r.given)}${cell(r, 'returned', 'ফেরত আনা হয়েছে', r.returned)}</tr>`).join('');
    dlg.querySelector('.inv-empty').hidden = d.rows.length > 0;
    dlg.querySelector('.inv-scroll').scrollTop = 0;
    fillCatalog();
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
    dlg.querySelectorAll('tbody tr').forEach(tr => {
      const r = S.rows[tr.dataset.i], val = f => { const v = parse(tr.querySelector(`[data-f="${f}"]`).value); return v === '' ? '—' : fmt(Number(v)); };
      rows.push(`<tr><td>${r.no.toLocaleString('bn-BD')}</td><td>${esc(r.name)} (${esc(r.unitLabel || 'পিস')})</td><td>${val('given')}</td><td>${val('returned')}</td></tr>`);
    });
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
    frame.srcdoc = `<!doctype html><html lang="bn"><head><meta charset="utf-8"><title>ফুড প্লেস - ${esc(label)} ইনভেন্টরি - ${esc(S.date)}</title>
      <style>
        @page{size:A4 portrait;margin:12mm}
        *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
        body{font-family:'Noto Sans Bengali','Nirmala UI',sans-serif;color:#17231c}
        header{text-align:center;margin:0 0 16px}
        h1{margin:0 0 4px;color:#1d6f42;font-size:19px}
        p{margin:0;color:#526357;font-size:12px}
        table{width:100%;border-collapse:collapse;font-size:12px}
        thead{display:table-header-group}
        th,td{padding:8px 6px;border:1px solid #cfd8d3;text-align:center}
        th{background:#1d6f42;color:#fff;font-weight:700}
        th.g{background:#7f571a}th.r{background:#70675e}
        tbody td:nth-child(2){text-align:left}
        tbody tr:nth-child(even){background:#f1f7f3}
        tr{break-inside:avoid}
      </style></head><body>
      <header><h1>ফুড প্লেস — ${esc(label)} ইনভেন্টরি</h1><p>${new Date(S.date + 'T00:00:00').toLocaleDateString('bn-BD', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></header>
      <table><thead><tr><th>ক্রমিক নং</th><th>আইটেমের নাম</th><th class="g">দেওয়া হয়েছে</th><th class="r">ফেরত আনা হয়েছে</th></tr></thead>
      <tbody>${rows.join('')}</tbody></table>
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
    const data = { section: S.section, id: S.rows[tr.dataset.i].id, date: S.date };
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
    queue = queue.then(() => call('/inventory', 'PUT', data)).then(() => status('সংরক্ষিত ✓'), e => {
      status('সংরক্ষণ হয়নি: ' + e.message);
      if (window.toast) toast(e.message);
      setTimeout(() => load().then(() => status('সংরক্ষণ হয়নি: ' + e.message)).catch(fail), 0); // সার্ভারের আসল সংখ্যা ফিরিয়ে আনে
    });
  }
  const fail = e => status(e.message);

  async function removeRow(tr) {
    const r = S.rows[tr.dataset.i];
    if (!confirm(`"${r.name}" সারিটি এই ক্যাটাগরি থেকে সরাবেন? (মূল ভাণ্ডারের আইটেম থেকে যাবে)`)) return;
    try {
      await queue;
      const query = new URLSearchParams({ section: S.section, id: String(r.id) });
      await call('/inventory/item?' + query, 'DELETE');
      await load();
      status('সারি সরানো হয়েছে');
    } catch (e) { fail(e); if (window.toast) toast(e.message); }
  }

  function build() {
    dlg = document.createElement('section');
    dlg.className = 'inv';
    dlg.innerHTML = `<div class="inv-bar"><div class="inv-date"><button type="button" data-step="-1" aria-label="আগের দিন">‹</button><input type="date" aria-label="তারিখ"><button type="button" data-step="1" aria-label="পরের দিন">›</button></div><label class="inv-pick"><span>ক্যাটাগরি</span><select aria-label="ক্যাটাগরি"></select></label>
      <span class="inv-status" role="status"></span><button type="button" class="inv-print">প্রিন্ট করুন</button></div>
      <nav></nav><div class="inv-head"><h3></h3><span></span></div>
      <div class="inv-card"><div class="inv-scroll"><table class="inv-give"><colgroup><col class="c-no"><col class="c-name"><col><col></colgroup><thead><tr><th class="hx-green">ক্রমিক<br>নং</th><th class="hx-green">আইটেমের নাম</th><th class="hx-blue">দেওয়া হয়েছে</th><th class="hx-purple">ফেরত আনা হয়েছে</th></tr></thead><tbody></tbody></table></div>
      <p class="inv-empty" hidden>এই ক্যাটাগরিতে এখনো কোনো আইটেম নেই। নিচের তালিকা থেকে মূল ভাণ্ডারের আইটেম বেছে সারি যোগ করুন।</p>
      <form class="inv-add"><select required aria-label="মূল ভাণ্ডারের আইটেম"></select><button>+ সারি যোগ করুন</button></form></div>`;
    if (admin) {
      dlg.hidden = true;
      document.querySelector('#app main').appendChild(dlg);
      document.querySelectorAll('aside nav button:not(.inv-open)').forEach(b => b.addEventListener('click', hide));
    } else { dlg.hidden = true; document.querySelector('.po-main').appendChild(dlg); }
    dlg.addEventListener('input', e => {
      const tr = e.target.closest('tbody tr');
      if (!tr) return;
      banglifyInput(e.target);
      if (e.target.dataset.f) autosave(tr, e.target.dataset.f);
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden) flushPending(); });
    window.addEventListener('pagehide', flushPending);
    // ঘরে ঢুকলেই পুরনো সংখ্যা সিলেক্ট হয়, তাই সরাসরি নতুন সংখ্যা লেখা যায়
    dlg.addEventListener('focusin', e => { if (e.target.matches('tbody input[data-f]')) setTimeout(() => { if (document.activeElement === e.target) e.target.select(); }); });
    dlg.addEventListener('change', e => {
      if (e.target.matches('.inv-pick select')) return pick(e.target.value);
      if (e.target.type === 'date') { if (e.target.value) { flushPending(); S.date = e.target.value > today() ? today() : e.target.value; load().catch(fail); } return; }
      const tr = e.target.closest('tbody tr'); if (!tr) return;
      if (e.target.dataset.f) { clearTimeout(pending.get(tr)); pending.delete(tr); dirty.set(tr, (dirty.get(tr) || new Set()).add(e.target.dataset.f)); save(tr); }
    });
    dlg.addEventListener('keydown', e => {
      const tr = e.target.closest('tbody tr');
      if (e.key !== 'Enter' || !tr) return;
      e.preventDefault();
      const next = tr.nextElementSibling?.querySelector(`[data-f="${e.target.dataset.f}"]`); // Enter = একই কলামের নিচের ঘর
      if (next) next.focus(); else e.target.blur();
    });
    dlg.addEventListener('submit', e => {
      e.preventDefault();
      const sel = e.target.querySelector('select'), btn = e.target.querySelector('button'), item = Number(sel.value);
      if (!item || btn.disabled) return;
      btn.disabled = true;
      flushPending();
      queue.then(() => call('/inventory/item', 'PUT', { section: S.section, item })).then(() => load())
        .then(() => { const s = dlg.querySelector('.inv-scroll'); s.scrollTop = s.scrollHeight; }).catch(fail)
        .finally(() => { btn.disabled = !S.catalog.length; });
    });
    dlg.addEventListener('click', e => {
      if (e.target.closest('.inv-close')) { flushPending(); return dlg.close(); }
      if (e.target.closest('.inv-print')) { download().catch(fail); return; }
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
    if (pending.size || dirty.size || typing()) return;
    syncing = true;
    try {
      await queue;
      const id = loadId, d = await call(`/inventory?section=${S.section}&date=${S.date}`);
      if (id !== loadId || pending.size || dirty.size || typing()) return;
      if (JSON.stringify([d.rows, d.catalog]) === S.snap) return;
      const top = dlg.querySelector('.inv-scroll').scrollTop, win = window.scrollY;
      await load();
      dlg.querySelector('.inv-scroll').scrollTop = top; window.scrollTo(0, win);
      status('অন্যের আপডেট এসেছে ✓');
    } catch { /* পরের বারে আবার চেষ্টা */ } finally { syncing = false; }
  }
  setInterval(sync, 5000);
  window.addEventListener('focus', sync);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  function pick(key) {
    flushPending();
    S.section = key; status('');
    dlg.querySelector('nav').innerHTML = S.sections.map(x => `<button type="button" data-s="${x.key}" aria-pressed="${x.key === key}">${x.label}</button>`).join('');
    dlg.querySelector('.inv-pick select').innerHTML = S.sections.map(x => `<option value="${x.key}"${x.key === key ? ' selected' : ''}>${x.label}</option>`).join('');
    load().catch(fail);
  }
  async function open() {
    if (!dlg) build();
    const d = await call('/inventory/sections');
    S.sections = d.sections; S.date = today();
    if (admin) {
      dlg.hidden = false;
      dlg.parentElement.classList.add('inv-on');
      document.querySelectorAll('aside nav button').forEach(b => b.classList.toggle('on', b.classList.contains('inv-open')));
      document.getElementById('navClose')?.click();
      window.scrollTo(0, 0);
    } else dlg.hidden = false;
    pick(S.sections.some(x => x.key === S.section) ? S.section : S.sections[0].key);
  }
  function hide() {
    flushPending();
    dlg.hidden = true;
    dlg.parentElement.classList.remove('inv-on');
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
    try { await portalApi('/inventory/sections'); addStaffTab(nav); } catch { /* অনুমতি নেই */ }
    nav.dataset.inv = '1'; busy = false;
  }
  new MutationObserver(setup).observe(portal, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  setup();
})();
