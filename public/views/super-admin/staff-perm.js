(() => {
  const $ = s => document.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let rows = [];

  async function call(url, method = 'GET', body) {
    const res = await fetch('/super-admin/api' + url, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (sessionStorage.getItem('foodPlaceSuperAdminToken') || '') },
      body: body && JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'অনুরোধটি সম্পন্ন করা যায়নি');
    return data;
  }

  const check = (key, label, on) => `<label><input type="checkbox" data-key="${key}"${on ? ' checked' : ''}>${label}</label>`;
  const MODULES = { staff: 'কর্মী', att: 'হাজিরা', pay: 'বেতন শিট', logins: 'কর্মী লগইন (PIN)', acct: 'দৈনিক হিসাব', menu: 'রেস্টুরেন্ট মেনু', inventory: 'ইনভেন্টরি', mainstock: 'মূল ভাণ্ডার', shop: 'দোকান', balance: 'ব্যালেন্স শিট' };
  const LEVELS = [['none', 'বন্ধ'], ['view', 'শুধু দেখা'], ['edit', 'এডিট']];
  const isCashierOn = r => { const a = r.cashierPerm?.access || 'auto'; return a === 'on' || (a === 'auto' && r.isCashier); };

  function rowHtml(r) {
    const p = r.cashierPerm || {}, m = r.managerPerm || {};
    const grid = Object.entries(MODULES).map(([k, t]) => `<label>${t}<select data-mod="${k}">${LEVELS
      .map(([v, l]) => `<option value="${v}"${(m[k] || 'none') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`).join('');
    return `<div class="perm-row" data-id="${esc(r._id)}">
      <div class="perm-head">
        <div><b>${esc(r.name)}</b><small>${esc(r.staffId)} · ${esc(r.role)}</small></div>
        ${check('manager', 'ব্যবস্থাপক', m.on)}${check('cashier', 'ক্যাশিয়ার', isCashierOn(r))}
        ${r.isWaiter ? check('show_in_pos', 'POS-এ ওয়েটার', r.show_in_pos) : ''}
      </div>
      ${m.on ? `<div class="perm-box"><b>ব্যবস্থাপক কী কী পাবে</b><div class="perm-grid">${grid}</div></div>` : ''}
      ${isCashierOn(r) ? `<div class="perm-box"><b>ক্যাশিয়ার কী করতে পারবে</b><div class="perm-sub">${check('bill', 'বিল করা', p.bill !== false)}${check('edit', 'বিল এডিট', p.edit !== false)}${check('report', 'রিপোর্ট', p.report !== false)}</div></div>` : ''}
    </div>`;
  }

  function render() {
    const q = $('#permQ').value.trim().toLowerCase();
    $('#permList').innerHTML = rows.filter(r => `${r.name} ${r.staffId} ${r.role || ''}`.toLowerCase().includes(q)).map(rowHtml).join('');
  }

  async function load() {
    try { rows = await call('/staff'); $('#permMsg').textContent = ''; render(); }
    catch (e) { $('#permMsg').textContent = e.message; }
  }

  $('#permQ').oninput = render;
  $('#permList').onchange = async e => {
    const el = e.target, box = el.closest('.perm-row'), row = rows.find(r => r._id === box.dataset.id);
    const { key, mod } = el.dataset;
    let body, patch;
    if (mod || key === 'manager') {
      const manager = { ...row.managerPerm, ...(mod ? { [mod]: el.value } : { on: el.checked }) };
      body = { manager }; patch = { managerPerm: manager };
    } else if (key === 'show_in_pos') {
      body = patch = { show_in_pos: el.checked };
    } else {
      const change = key === 'cashier' ? { access: el.checked ? 'on' : 'off' } : { [key]: el.checked };
      body = change; patch = { cashierPerm: { ...row.cashierPerm, ...change } };
    }
    try {
      await call('/staff/' + row._id, 'PUT', body);
      Object.assign(row, patch);
      $('#permMsg').textContent = `${row.name}: সেভ হয়েছে`;
    } catch (err) { $('#permMsg').textContent = err.message; }
    box.outerHTML = rowHtml(row);
  };

  const dashboard = $('#dashboard');
  new MutationObserver(() => { if (!dashboard.hidden) load(); }).observe(dashboard, { attributes: true, attributeFilter: ['hidden'] });
  if (!dashboard.hidden) load();
})();
