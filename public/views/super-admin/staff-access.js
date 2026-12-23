// Super Admin: সব কর্মীর অনুমতি এক জায়গায়
(() => {
  const $ = s => document.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const code = r => String(r.staffId || '').replace(/^EMP-/, '');
  let data = { staff: [], sections: [], areas: [] }, visible = false;
  const status = t => { $('#sxStatus').textContent = t; };

  async function request(url, method = 'GET', body) {
    const res = await fetch('/super-admin/api/staff-access' + url, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (sessionStorage.getItem('foodPlaceSuperAdminToken') || '') },
      body: body && JSON.stringify(body)
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'অনুরোধটি সম্পন্ন করা যায়নি');
    return out;
  }
  const box = (kind, value, label, on) => `<label><input type="checkbox" data-kind="${kind}" value="${value}"${on ? ' checked' : ''}> ${esc(label)}</label>`;
  const list = () => {
    const q = $('#sxSearch').value.trim().toLowerCase();
    return data.staff.filter(r => `${r.name} ${code(r)} ${r.role}`.toLowerCase().includes(q));
  };
  function render() {
    $('#sxShow').textContent = visible ? 'PIN লুকান' : 'PIN দেখান';
    $('#sxList').innerHTML = list().map(r => `<article class="sx-row" data-id="${esc(r.id)}">
      <div class="sx-head"><b>${esc(r.name)}</b><small>আইডি ${esc(code(r))} · ${esc(r.role)} · PIN: ${r.pin ? (visible ? esc(r.pin) : '••••••') : 'নেই'}</small>
        <button type="button" class="secondary" data-act="pin">${r.pin ? 'নতুন PIN' : 'লগইন তৈরি'}</button></div>
      <div class="sx-boxes">${r.pin ? box('enabled', 1, 'লগইন চালু', r.enabled) : ''}${box('cashier', 1, 'ক্যাশিয়ার', r.cashier)}${box('waiter', 1, 'ওয়েটার (বিলে দেখাবে)', r.waiter)}${box('portalAccess', 'mainstock', 'মূল ভাণ্ডার', r.portalAccess.includes('mainstock'))}${box('portalAccess', 'shop', 'দোকান', r.portalAccess.includes('shop'))}</div>
      <details data-part="inv"><summary>ইনভেন্টরি (${r.invAccess.length.toLocaleString('bn-BD')}টি সেকশন)</summary><div class="sx-boxes">${data.sections.map(s => box('invAccess', s.key, s.label, r.invAccess.includes(s.key))).join('')}</div></details>
      <details data-part="mgr"><summary>ম্যানেজার পোর্টাল (${Object.values(r.perms).filter(v => v !== 'none').length.toLocaleString('bn-BD')}টি বিভাগ খোলা)</summary><div class="perm-grid">${data.areas.map(a => `<label class="field"><span>${esc(a.label)}</span><select data-area="${esc(a.key)}">${[['none', 'বন্ধ'], ['read', 'শুধু দেখা'], ['write', 'দেখা ও বদলানো']].map(([v, t]) => `<option value="${v}"${r.perms[a.key] === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`).join('')}</div></details>
    </article>`).join('') || '<p class="muted">কোনো কর্মী পাওয়া যায়নি।</p>';
  }
  async function load() {
    try { data = await request(''); render(); status(''); }
    catch (e) { status(e.message); }
  }
  async function save(row, body) {
    const open = [...document.querySelectorAll('.sx-row details[open]')].map(d => [d.closest('.sx-row').dataset.id, d.dataset.part]);
    status('সংরক্ষণ হচ্ছে…');
    let message = 'সংরক্ষিত ✓';
    try { await request('/' + row.id, 'PUT', body); } catch (e) { message = e.message; }
    await load();
    open.forEach(([id, part]) => document.querySelector(`.sx-row[data-id="${id}"] details[data-part="${part}"]`)?.setAttribute('open', ''));
    status(message);
  }
  const rowOf = el => data.staff.find(r => r.id === el.closest('.sx-row').dataset.id);
  $('#sxList').addEventListener('change', e => {
    const el = e.target, kind = el.dataset.kind, row = rowOf(el);
    if (el.dataset.area && row) return save(row, { perm: { area: el.dataset.area, level: el.value } });
    if (!kind || !row) return;
    const many = kind === 'invAccess' || kind === 'portalAccess';
    save(row, { [kind]: many ? [...el.closest('.sx-row').querySelectorAll(`[data-kind="${kind}"]:checked`)].map(x => x.value) : el.checked });
  });
  $('#sxList').addEventListener('click', e => {
    const button = e.target.closest('[data-act="pin"]');
    if (!button) return;
    const row = rowOf(button);
    if (row.pin && !confirm(`${row.name}-এর আগের PIN আর কাজ করবে না। নতুন PIN বানাবেন?`)) return;
    save(row, { regenerate: true });
  });
  $('#sxSearch').oninput = render;
  $('#sxShow').onclick = () => { visible = !visible; render(); };
  $('#sxPrint').onclick = () => {
    const rows = list().filter(r => r.pin && r.enabled);
    if (!rows.length) return status('প্রিন্ট করার মতো লগইন নেই');
    const w = window.open('', '_blank');
    if (!w) return status('প্রিন্ট করতে পপ-আপ চালু করুন');
    w.document.write(`<!doctype html><meta charset="utf-8"><title>কর্মী লগইন</title><style>body{font:13px/1.45 'Noto Sans Bengali','Nirmala UI',sans-serif}div{display:inline-block;width:30%;border:1px dashed #555;padding:4mm;break-inside:avoid}</style>${rows.map(r => `<div><b>${esc(r.name)}</b><br>আইডি: ${esc(code(r))}<br>PIN: <b>${esc(r.pin)}</b><br>${esc(location.origin)}</div>`).join('')}`);
    w.document.close(); w.print();
  };
  const dashboard = $('#dashboard');
  new MutationObserver(() => { if (!dashboard.hidden) load(); else { data = { staff: [], sections: [], areas: [] }; $('#sxList').innerHTML = ''; } })
    .observe(dashboard, { attributes: true, attributeFilter: ['hidden'] });
  if (!dashboard.hidden) load();
})();
