(function () {
  const admin = location.pathname.startsWith('/manager');
  const today = () => new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10);
  const call = (url, method, body) => (admin ? api : portalApi)(url, method, body);
  const fmt = n => Number(n.toFixed(2)).toLocaleString('bn-BD');
  const parse = v => v.trim().replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d));
  const S = { sections: [], section: '', date: '', rows: [] };
  let dlg, queue = Promise.resolve(), loadId = 0;

  const input = (r, f, v) => `<td><input data-f="${f}" value="${v ?? ''}" inputmode="decimal" autocomplete="off" aria-label="${r.name}"></td>`;
  function calc(tr) {
    const r = S.rows[tr.dataset.i], val = f => { const el = tr.querySelector(`[data-f="${f}"]`); return Number(parse(el.value || el.placeholder)) || 0; };
    const total = val('p') + val('n'), left = total - val('u');
    tr.querySelector('.t').textContent = fmt(total);
    tr.querySelector('.l').textContent = fmt(left);
    tr.querySelector('.l').classList.toggle('neg', left < 0);
    r.money = left * val('r');
    tr.querySelector('.m').textContent = fmt(r.money);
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
    body.innerHTML = d.rows.map((r, i) => `<tr data-i="${i}"><th>${r.id.toLocaleString('bn-BD')}. ${r.name}</th><td><input data-f="p" value="${r.p ?? ''}" placeholder="${r.carry}" inputmode="decimal" aria-label="${r.name}"></td>${input(r, 'n', r.n)}<td class="t"></td>${input(r, 'u', r.u)}<td class="l"></td>${input(r, 'r', r.r || '')}<td class="m"></td></tr>`).join('');
    [...body.rows].forEach(calc);
  }
  function status(text) { dlg.querySelector('.inv-status').textContent = text; }
  function save(tr) {
    const data = { section: S.section, id: S.rows[tr.dataset.i].id, date: S.date };
    for (const el of tr.querySelectorAll('input')) {
      const v = parse(el.value), bad = v !== '' && !(Number(v) >= 0);
      el.classList.toggle('bad', bad);
      if (bad) return status('ভুল সংখ্যা, সংরক্ষণ হয়নি');
      data[el.dataset.f] = v;
    }
    status('সংরক্ষণ হচ্ছে…');
    queue = queue.then(() => call('/inventory', 'PUT', data)).then(() => status('সংরক্ষিত ✓'), e => status('সংরক্ষণ হয়নি: ' + e.message));
  }
  const fail = e => status(e.message);

  function build() {
    dlg = document.createElement('dialog');
    dlg.className = 'inv';
    dlg.innerHTML = `<header><h2>ইনভেন্টরি</h2><input type="date" aria-label="তারিখ" ${admin ? '' : 'disabled'}><button type="button" class="inv-close">বন্ধ করুন</button></header>
      <nav></nav><div class="inv-scroll"><table><thead><tr><th>আইটেম</th><th>পূর্বের স্টক</th><th>নতুন ক্রয়</th><th>মোট স্টক</th><th>খরচ</th><th>অবশিষ্ট স্টক</th><th>দর</th><th>মোট টাকা</th></tr></thead><tbody></tbody></table></div>
      <footer><span class="inv-status" role="status"></span><span>মোট টাকা <b class="inv-sum"></b></span></footer>`;
    document.body.appendChild(dlg);
    dlg.addEventListener('input', e => { const tr = e.target.closest('tbody tr'); if (tr) calc(tr); });
    dlg.addEventListener('change', e => {
      if (e.target.type === 'date') { if (e.target.value) { S.date = e.target.value; load().catch(fail); } return; }
      const tr = e.target.closest('tbody tr'); if (tr) save(tr);
    });
    dlg.addEventListener('click', e => {
      if (e.target.closest('.inv-close')) return dlg.close();
      const b = e.target.closest('[data-s]'); if (b) pick(b.dataset.s);
    });
  }
  function pick(key) {
    S.section = key; status('');
    dlg.querySelector('nav').innerHTML = S.sections.map(x => `<button type="button" data-s="${x.key}" aria-pressed="${x.key === key}">${x.label}</button>`).join('');
    load().catch(fail);
  }
  async function open() {
    if (!dlg) build();
    const d = await call('/inventory/sections');
    S.sections = d.sections; S.date = today();
    dlg.showModal();
    pick(S.sections.some(x => x.key === S.section) ? S.section : S.sections[0].key);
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
