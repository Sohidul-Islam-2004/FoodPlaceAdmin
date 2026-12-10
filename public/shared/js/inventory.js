(function () {
  const admin = location.pathname.startsWith('/manager');
  const today = () => new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10);
  const call = (url, method, body) => (admin ? api : portalApi)(url, method, body);
  const fmt = n => Number(n.toFixed(2)).toLocaleString('bn-BD');
  const parse = v => v.trim().replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d));
  const S = { sections: [], section: '', date: '', rows: [] };
  let dlg, queue = Promise.resolve(), loadId = 0;

  const esc = t => String(t).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
  const cell = (r, f, label, v) => `<td data-l="${label}"><input data-f="${f}" value="${v ?? ''}" inputmode="decimal" enterkeyhint="next" autocomplete="off" aria-label="${esc(r.name)} ${label}"></td>`;
  const DEL = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
  function calc(tr) {
    const r = S.rows[tr.dataset.i];
    const el = f => tr.querySelector(`[data-f="${f}"]`);
    const val = f => Number(parse(el(f) ? el(f).value : String(r[f] ?? ''))) || 0;
    const total = val('p') + val('n'), counted = el('l').value.trim() !== '';
    const used = counted ? total - val('l') : 0;
    tr.querySelector('.t').textContent = fmt(total);
    tr.querySelector('.u').textContent = counted ? fmt(used) : '—';
    tr.querySelector('.u').classList.toggle('neg', used < 0);
    r.money = used * val('r');
    tr.querySelector('.m').textContent = counted ? fmt(r.money) : '—';
    dlg.querySelector('.inv-sum').textContent = '৳ ' + fmt(S.rows.reduce((a, x) => a + (x.money || 0), 0));
  }
  async function load() {
    const id = ++loadId, body = dlg.querySelector('tbody');
    body.innerHTML = '';
    await queue;
    const d = await call(`/inventory?section=${S.section}` + (admin ? `&date=${S.date}` : ''));
    if (id !== loadId) return;
    S.rows = d.rows; S.date = d.date;
    dlg.querySelector('[type=date]').value = d.date;
    dlg.querySelector('.inv-head h3').textContent = S.sections.find(x => x.key === S.section).label + ' — ইনভেন্টরি';
    dlg.querySelector('.inv-head span').textContent = new Date(d.date + 'T00:00:00').toLocaleDateString('bn-BD', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    body.innerHTML = d.rows.map((r, i) => `<tr data-i="${i}"><th>${r.no.toLocaleString('bn-BD')}</th>
      <td class="name"><div class="inv-nm">${admin ? `<input class="inv-name" value="${esc(r.name)}" maxlength="80" aria-label="আইটেমের নাম">` : `<span>${esc(r.name)}</span>`}${admin ? `<button type="button" class="inv-del" title="সারি মুছুন" aria-label="${esc(r.name)} সারি মুছুন">${DEL}</button>` : ''}</div></td>
      ${r.history ? `<td class="auto" data-l="পূর্বের স্টক">${fmt(r.p)}</td>` : cell(r, 'p', 'পূর্বের স্টক', r.p)}
      ${cell(r, 'n', 'নতুন ক্রয়', r.n)}<td class="auto t" data-l="মোট স্টক"></td>${cell(r, 'l', 'অবশিষ্ট স্টক', r.l)}<td class="auto u" data-l="খরচ"></td>
      ${cell(r, 'r', 'দর', r.r || '')}<td class="auto m" data-l="মোট টাকা"></td></tr>`).join('');
    dlg.querySelector('.inv-empty').hidden = d.rows.length > 0;
    [...body.rows].forEach(calc);
  }
  function status(text) { dlg.querySelector('.inv-status').textContent = text; }
  function save(tr) {
    const data = { section: S.section, id: S.rows[tr.dataset.i].id, date: S.date };
    for (const el of tr.querySelectorAll('[data-f]')) {
      const v = parse(el.value), bad = v !== '' && !(Number(v) >= 0);
      el.classList.toggle('bad', bad);
      if (bad) return status('ভুল সংখ্যা, সংরক্ষণ হয়নি');
      data[el.dataset.f] = v;
    }
    status('সংরক্ষণ হচ্ছে…');
    queue = queue.then(() => call('/inventory', 'PUT', data)).then(() => status(tr.querySelector('.u.neg') ? 'সংরক্ষিত, তবে অবশিষ্ট স্টক মোট স্টকের চেয়ে বেশি' : 'সংরক্ষিত ✓'), e => status('সংরক্ষণ হয়নি: ' + e.message));
  }
  const fail = e => status(e.message);
  async function saveItem(id, name) {
    await queue;
    await call('/inventory/item', 'PUT', { section: S.section, id, name });
    status('সংরক্ষিত ✓');
  }

  async function removeRow(tr) {
    const r = S.rows[tr.dataset.i];
    if (!confirm(`"${r.name}" সারি এবং এই আইটেমের সব দিনের স্টক হিসাব স্থায়ীভাবে মুছে ফেলবেন?`)) return;
    try {
      await queue;
      const query = new URLSearchParams({ section: S.section, id: String(r.id) });
      await call('/inventory/item?' + query, 'DELETE');
      status('সারি মুছে ফেলা হয়েছে');
      await load();
    } catch (e) { fail(e); }
  }

  function build() {
    dlg = document.createElement(admin ? 'section' : 'dialog');
    dlg.className = 'inv';
    dlg.innerHTML = `<div class="inv-bar"><div class="inv-date"><button type="button" data-step="-1" aria-label="আগের দিন">‹</button><input type="date" aria-label="তারিখ"><button type="button" data-step="1" aria-label="পরের দিন">›</button></div>
      <span class="inv-status" role="status"></span>${admin ? '<button type="button" class="inv-print">প্রিন্ট করুন</button>' : '<button type="button" class="inv-close">বন্ধ করুন</button>'}<button type="button" class="inv-save">সংরক্ষণ করুন</button></div>
      <nav></nav><label class="inv-pick"><span>ক্যাটাগরি</span><select aria-label="ক্যাটাগরি"></select></label><div class="inv-head"><h3></h3><span></span></div>
      <div class="inv-card"><div class="inv-scroll"><table><thead><tr><th>নং</th><th>আইটেম</th><th>পূর্বের স্টক</th><th>নতুন ক্রয়</th><th>মোট স্টক</th><th>অবশিষ্ট স্টক</th><th>খরচ</th><th>দর</th><th>মোট টাকা</th></tr></thead><tbody></tbody></table></div>
      <p class="inv-empty" hidden>এই ক্যাটাগরিতে এখনো কোনো আইটেম নেই। নিচে নাম লিখে সারি যোগ করুন।</p>
      <form class="inv-add"><input placeholder="নতুন আইটেমের নাম" maxlength="80" required enterkeyhint="done" aria-label="নতুন আইটেমের নাম"><button>+ সারি যোগ করুন</button></form></div>
      <div class="inv-total"><span>সর্বমোট খরচের টাকা</span><b class="inv-sum"></b></div>`;
    if (admin) {
      dlg.hidden = true;
      document.querySelector('#app main').appendChild(dlg);
      document.querySelectorAll('aside nav button:not(.inv-open)').forEach(b => b.addEventListener('click', hide));
    } else document.body.appendChild(dlg);
    if (!admin) dlg.querySelectorAll('[data-step], [type=date]').forEach(el => { el.disabled = true; });
    dlg.addEventListener('input', e => { const tr = e.target.closest('tbody tr'); if (tr) calc(tr); });
    dlg.addEventListener('change', e => {
      if (e.target.matches('.inv-pick select')) return pick(e.target.value);
      if (e.target.type === 'date') { if (e.target.value) { S.date = e.target.value; load().catch(fail); } return; }
      const tr = e.target.closest('tbody tr'); if (!tr) return;
      if (!e.target.matches('.inv-name')) return save(tr);
      const r = S.rows[tr.dataset.i], name = e.target.value.trim();
      if (!name) { e.target.value = r.name; return; }
      saveItem(r.id, name).then(() => { r.name = name; }, fail);
    });
    dlg.addEventListener('keydown', e => {
      const tr = e.target.closest('tbody tr');
      if (e.key !== 'Enter' || !tr) return;
      e.preventDefault();
      const next = tr.nextElementSibling?.querySelector(e.target.dataset.f ? `[data-f="${e.target.dataset.f}"]` : '.inv-name'); // Enter = একই কলামের নিচের ঘর
      if (next) next.focus(); else e.target.blur();
    });
    dlg.addEventListener('submit', e => {
      e.preventDefault();
      const box = e.target.querySelector('input'), name = box.value.trim(), btn = e.target.querySelector('button');
      if (!name || btn.disabled) return;
      btn.disabled = true;
      saveItem(null, name).then(() => { box.value = ''; return load(); })
        .then(() => { const s = dlg.querySelector('.inv-scroll'); s.scrollTop = s.scrollHeight; }).catch(fail)
        .finally(() => { btn.disabled = false; });
    });
    dlg.addEventListener('click', e => {
      if (e.target.closest('.inv-close')) return dlg.close();
      if (e.target.closest('.inv-print')) return window.print();
      const del = e.target.closest('.inv-del');
      if (del) { removeRow(del.closest('tr')); return; }
      if (e.target.closest('.inv-save')) { queue.then(() => { if (!/হয়নি/.test(dlg.querySelector('.inv-status').textContent)) status('সংরক্ষিত ✓'); }); return; }
      const step = e.target.closest('[data-step]');
      if (step) { const day = new Date(S.date + 'T00:00:00Z'); day.setUTCDate(day.getUTCDate() + Number(step.dataset.step)); S.date = day.toISOString().slice(0, 10); load().catch(fail); return; }
      const b = e.target.closest('[data-s]'); if (b) pick(b.dataset.s);
    });
  }
  function pick(key) {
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
    } else dlg.showModal();
    pick(S.sections.some(x => x.key === S.section) ? S.section : S.sections[0].key);
  }
  function hide() {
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

  if (admin) {
    const nav = document.querySelector('aside nav'); if (nav) addButton(nav);
    return;
  }
  const portal = document.getElementById('portal'); if (!portal) return;
  let busy = false;
  async function setup() {
    const nav = document.querySelector('.po-nav');
    if (busy || portal.hidden || !nav || nav.dataset.inv || !localStorage.ptoken) return;
    busy = true;
    try { await portalApi('/inventory/sections'); addButton(nav); } catch { /* অনুমতি নেই */ }
    nav.dataset.inv = '1'; busy = false;
  }
  new MutationObserver(setup).observe(portal, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  setup();
})();
