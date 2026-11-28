const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const bnNum = (n, options = {}) => Number(n || 0).toLocaleString('bn-BD', options);
const money = n => bnNum(n, { maximumFractionDigits: 0 });
const pad = n => String(n).padStart(2, '0');
const localDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = localDate(new Date());
let staff = [], editId = null, payRows = [];

// ---- role categories (shared by Staff + Attendance) ----
let roleSel = 'all';
const CATS = ['বাংলা রেস্টুরেন্ট', 'চাইনিজ রেস্টুরেন্ট']; // দুটি বিভাগ
const HEAD_OFFICE = 'হেড অফিস', ALL_DEPARTMENTS = 'সব বিভাগ';
let catSel = CATS.includes(localStorage.cat) ? localStorage.cat : 'all', curTab = 'dash';
const sectionList = value => (Array.isArray(value) ? value : value ? [value] : []).filter(section => CATS.includes(section));
const sectionText = value => {
  const sections = sectionList(value);
  return sections.length === 0 ? HEAD_OFFICE : sections.length > 1 ? ALL_DEPARTMENTS : sections[0];
};
const catQ = () => catSel === 'all' ? '' : 'section=' + encodeURIComponent(catSel);
const ROLE_LABELS = { chef: 'রাঁধুনি', cook: 'রাঁধুনি', cleaner: 'পরিচ্ছন্নতাকর্মী', waiter: 'পরিবেশনকর্মী', cashier: 'ক্যাশিয়ার', manager: 'ব্যবস্থাপক', helper: 'সহকারী', dishwasher: 'বাসন পরিষ্কারক' };
const rKey = r => {
  const value = (r || '').normalize('NFC').replace(/[\u200c\u200d]/g, '').replace(/\s+/g, ' ').trim().toLowerCase(); // একই পদ আলাদা ভাবে টাইপ হলেও এক ধরা হয়
  return ROLE_LABELS[value] || value || '-';
};
const rLabel = r => { const value = (r || '').trim(); return value ? ROLE_LABELS[value.toLowerCase()] || value : 'পদ উল্লেখ নেই'; };
const isOfficeWideRole = role => {
  const key = rKey(role);
  return ['ব্যবস্থাপক', 'ম্যানেজার', 'জেনারেল ম্যানেজার', 'জিএম', 'ডেপুটি ম্যানেজার', 'উপব্যবস্থাপক', 'একাউন্ট', 'অ্যাকাউন্ট', 'হিসাবরক্ষক', 'account', 'accounts', 'accountant', 'accounting', 'deputy manager', 'gm', 'general manager'].includes(key);
};
const catOk = r => {
  const sections = sectionList(r.section);
  return catSel === 'all' || isOfficeWideRole(r.role) || (sections.length === 1 && sections[0] === catSel);
};
const roleOk = r => catOk(r) && (roleSel === 'all' || rKey(r.role) === roleSel);
const PRESET = ['রাঁধুনি', 'পরিচ্ছন্নতাকর্মী', 'পরিবেশনকর্মী', 'ক্যাশিয়ার', 'ব্যবস্থাপক', 'সহকারী', 'বাসন পরিষ্কারক'];
const roleChoice = $('#roleChoice'), customRole = $('#customRole'), customRoleWrap = $('#customRoleWrap');
const syncCustomRole = () => {
  const custom = roleChoice.value === '__custom__';
  customRoleWrap.hidden = !custom; customRole.disabled = !custom; customRole.required = custom;
};
roleChoice.onchange = () => {
  if (roleChoice.value !== '__custom__') customRole.value = '';
  syncCustomRole();
};
const fillRoles = items => {
  const roles = new Map(PRESET.map(role => [rKey(role), role]));
  items.forEach(item => {
    const role = String(item.role || '').trim();
    if (role && !roles.has(rKey(role))) roles.set(rKey(role), role);
  });
  roleChoice.innerHTML = `<option value="">পদ বাছুন</option>${[...roles.values()].map(role => `<option value="${esc(role)}">${esc(rLabel(role))}</option>`).join('')}<option value="__custom__">অন্যান্য পদ লিখুন</option>`;
};
function chipsHTML(items) {
  items = items.filter(catOk);
  const m = new Map(); items.forEach(x => { const k = rKey(x.role), e = m.get(k) || { label: rLabel(x.role), n: 0 }; e.n++; m.set(k, e); });
  if (roleSel !== 'all' && !m.has(roleSel)) roleSel = 'all';
  if (m.size < 2) return '';
  const c = (k, l, n) => `<button type="button" class="chip ${roleSel === k ? 'on' : ''}" data-role="${esc(k)}">${esc(l)}<small>${bnNum(n)}</small></button>`;
  return c('all', 'সব', items.length) + [...m].sort((a, b) => a[1].label.localeCompare(b[1].label, 'bn')).map(([k, e]) => c(k, e.label, e.n)).join('');
}

const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2400); };
async function api(url, method = 'GET', body) {
  const r = await fetch('/api' + url, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (localStorage.token || '') }, body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && !url.startsWith('/auth/login')) { logout(); throw new Error('আপনার সেশনের মেয়াদ শেষ হয়েছে। আবার প্রবেশ করুন।'); }
  if (!r.ok) throw new Error(d.error || 'অনুরোধটি সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।');
  return d;
}
async function apiFile(url, file) {
  const r = await fetch('/api' + url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', Authorization: 'Bearer ' + (localStorage.token || '') },
    body: file
  });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) { logout(); throw new Error('আপনার সেশনের মেয়াদ শেষ হয়েছে। আবার প্রবেশ করুন।'); }
  if (!r.ok) throw new Error(d.error || 'Excel ফাইলটি পড়া যায়নি।');
  return d;
}
const safe = f => async (...a) => { try { await f(...a); } catch (e) { toast(e.message); } };

// ---- auth ----
function logout() { localStorage.removeItem('token'); $('#app').hidden = true; $('#login').hidden = false; }
function boot() { $('#login').hidden = true; $('#app').hidden = false; show('dash'); }
$('#loginForm').onsubmit = async e => {
  e.preventDefault();
  try { localStorage.token = (await api('/auth/login', 'POST', { username: $('#user').value, password: $('#pass').value })).token; $('#pass').value = ''; $('#loginErr').textContent = ''; boot(); }
  catch (err) { $('#loginErr').textContent = err.message; }
};
$('#logout').onclick = logout;
$('#pwBtn').onclick = () => $('#pwDlg').showModal();
$('#pwForm').onsubmit = safe(async e => { e.preventDefault(); await api('/auth/password', 'POST', Object.fromEntries(new FormData(e.target))); $('#pwDlg').close(); e.target.reset(); toast('পাসওয়ার্ড বদলানো হয়েছে'); });
$$('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());

// ---- tabs ----
function show(tab) {
  curTab = tab; renderCats();
  $$('aside nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab && (!b.dataset.view || b.dataset.view === attView)));
  ['dash', 'staff', 'att'].forEach(id => $('#' + id).hidden = id !== tab);
  ({ dash: loadDash, staff: loadStaff, att: loadAtt })[tab]();
}
$$('aside nav button').forEach(b => b.onclick = () => {
  if (b.dataset.view) {
    attView = b.dataset.view;
    if (attView === 'day') $('#attMonth').value = today.slice(0, 7);
  }
  show(b.dataset.tab);
});

// ---- বিভাগ (বাংলা / চাইনিজ রেস্টুরেন্ট) ----
function renderCats() { $('#catBar').innerHTML = ['all', ...CATS].map(c => `<button type="button" class="${catSel === c ? 'on' : ''}" data-cat="${c}">${c === 'all' ? 'সব বিভাগ' : c}</button>`).join(''); }
function setCat(c) { catSel = c; c === 'all' ? localStorage.removeItem('cat') : localStorage.cat = c; roleSel = 'all'; show(curTab); }
$('#catBar').onclick = e => { const b = e.target.closest('[data-cat]'); if (b) setCat(b.dataset.cat); };

// ---- dashboard ----
function gotoSalarySheet(m) { $('#attMonth').value = m; attView = 'sheet'; show('att'); }
function gotoAttendance() { $('#attMonth').value = today.slice(0, 7); attView = 'day'; show('att'); }
let dashD = null, dashP = null;
const shiftYm = (m, n) => { const [Y, M] = m.split('-').map(Number), d = new Date(Y, M - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
async function dashGo(m) { try { dashP = await api('/summary?month=' + m + (catQ() ? '&' + catQ() : '')); renderDash(); } catch (e) { toast(e.message); } }
const loadDash = async () => {
  try { dashD = await api('/dashboard' + (catQ() ? '?' + catQ() : '')); dashP = dashD.pay.prev.count ? dashD.pay.prev : dashD.pay.cur; renderDash(); }
  catch (e) { $('#dash').innerHTML = `<div class="panel"><h3>সারসংক্ষেপ দেখানো যাচ্ছে না</h3><p class="bad">${esc(e.message)}</p><button class="btn" onclick="window.loadDash()">আবার চেষ্টা করুন</button></div>`; }
};
function renderDash() {
  const d = dashD, p = dashP, hr = new Date().getHours(), hi = hr < 12 ? 'শুভ সকাল' : hr < 17 ? 'শুভ বিকেল' : 'শুভ সন্ধ্যা';
  const present = d.total - d.off.length;
  $('#dash').innerHTML = `<div class="head"><div class="title-block"><h2>${hi}</h2><p class="page-caption">আজকের হাজিরা ও বেতনের সারসংক্ষেপ${catSel === 'all' ? '' : ' · ' + catSel}</p></div><span class="date-chip">${new Date().toLocaleDateString('bn-BD', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}</span></div>
  <section class="dsec"><h3 class="dsec-t">আজকের হাজিরা</h3>
    <div class="stat3">
      <div class="stat s-blue"><span>মোট কর্মী</span><b>${bnNum(d.total)}</b></div>
      <div class="stat s-green"><span>উপস্থিত</span><b>${bnNum(present)}</b></div>
      <div class="stat s-red"><span>অনুপস্থিত</span><b>${bnNum(d.off.length)}</b></div>
    </div>
    ${d.off.length ? `<p class="absent-line"><i class="dot bad"></i>অনুপস্থিত: ${d.off.map(s => esc(s.name)).join(', ')}</p>` : ''}
  </section>
  <section class="dsec"><h3 class="dsec-t">বেতন</h3>
    <div class="pay-card">
      <div class="pay-top">
        <div class="mpick"><button class="mn" onclick="dashGo('${shiftYm(p.month, -1)}')" ${p.count ? '' : 'disabled'} aria-label="আগের মাস">‹</button><b>${monthName(p.month)}</b><button class="mn" onclick="dashGo('${shiftYm(p.month, 1)}')" ${p.month >= today.slice(0, 7) ? 'disabled' : ''} aria-label="পরের মাস">›</button></div>
        ${p.count ? `<button class="btn" onclick="gotoSalarySheet('${p.month}')">বেতন শিট দেখুন</button>` : ''}
      </div>
      ${p.count ? `<div class="pay-body">
        <div class="pay-hero"><span>প্রদেয় বেতন</span><b>৳ ${money(p.net)}</b><small>${bnNum(p.count)} জন কর্মী${p.month === today.slice(0, 7) ? ' · চলতি মাস, হিসাব বদলাতে পারে' : ''}</small></div>
        <dl class="pay-lines">
          <div><dt>মোট বেতন</dt><dd>৳ ${money(p.base)}</dd></div>
          <div><dt>ভাতা</dt><dd class="plus">+ ৳ ${money(p.bonus)}</dd></div>
          <div><dt>লোন বাবদ কর্তন</dt><dd class="minus">− ৳ ${money(p.loan)}</dd></div>
          <div><dt>অগ্রিম প্রদান</dt><dd class="minus">− ৳ ${money(p.advance)}</dd></div>
        </dl>
      </div>` : '<p class="empty-sal">এই মাসের কোনো হিসাব নেই।</p>'}
    </div>
  </section>`;
}

// ---- staff ----
const loadStaff = safe(async () => { staff = await api('/staff?status=active'); fillRoles(staff); renderStaff(); });
const fmtD = d => new Date(d).toLocaleDateString('bn-BD', { day: 'numeric', month: 'short', year: 'numeric' });
function renderStaff() {
  $('#roleChipsStaff').innerHTML = chipsHTML(staff);
  const q = $('#q').value.toLowerCase(), list = staff.filter(s => roleOk(s) && `${s.name} ${rLabel(s.role)}`.toLowerCase().includes(q));
  const stCard = s => `<article class="st-card" data-id="${s._id}" tabindex="0" role="button" aria-label="বিস্তারিত দেখুন: ${esc(s.name)}">
    <header><div class="nm"><h3>${esc(s.name)}</h3><div class="sub">${s.age ? bnNum(s.age) + ' বছর · ' : ''}${esc(rLabel(s.role))} · ${esc(sectionText(s.section))}</div></div><span class="chev">›</span></header>
    <div class="meta"><div><span>বেতন</span><b>৳ ${money(s.salary)}</b></div><div><span>দৈনিক কাজ</span><b>${s.dutyHour ? bnNum(s.dutyHour) + ' ঘণ্টা' : '-'}</b></div><div><span>যোগদান</span><b>${fmtD(s.joinDate)}</b></div></div></article>`;
  const bySec = catSel === 'all', ord = label => label === ALL_DEPARTMENTS ? 0 : CATS.includes(label) ? CATS.indexOf(label) + 1 : label === HEAD_OFFICE ? 3 : 4;
  const roleOrder = role => {
    const key = rKey(role);
    if (['gm', 'জিএম', 'জেনারেল ম্যানেজার'].includes(key) || key.includes('general manager')) return 0;
    if (key === 'deputy manager' || key === 'ডেপুটি ম্যানেজার' || key === 'উপব্যবস্থাপক') return 1;
    if (['account', 'accounts', 'accountant', 'accounting', 'একাউন্ট', 'অ্যাকাউন্ট', 'হিসাবরক্ষক'].includes(key)) return 2;
    return 3;
  };
  const g = new Map(); list.forEach(s => {
    const sections = sectionList(s.section);
    const k = bySec ? (sections.length === 0 ? HEAD_OFFICE : sections.length > 1 ? ALL_DEPARTMENTS : sections[0]) : rKey(s.role);
    if (!g.has(k)) g.set(k, { label: bySec ? k : rLabel(s.role), items: [] });
    g.get(k).items.push(s);
  });
  if (bySec && g.has(ALL_DEPARTMENTS)) g.get(ALL_DEPARTMENTS).items.sort((a, b) => roleOrder(a.role) - roleOrder(b.role) || a.name.localeCompare(b.name, 'bn'));
  $('#staffGrid').innerHTML = !list.length ? `<div class="panel empty" style="padding:2rem;text-align:center">${staff.length ? 'কোনো কর্মী মেলেনি।' : 'এখনো কোনো কর্মী যোগ করা হয়নি। প্রথম কর্মী যোগ করুন।'}</div>`
    : g.size > 1 && (bySec || roleSel === 'all') ? [...g.values()].sort((a, b) => bySec ? ord(a.label) - ord(b.label) : a.label.localeCompare(b.label, 'bn')).map(x => `<section class="grp"><h4 class="grp-h">${esc(x.label)}<span>${bnNum(x.items.length)}</span></h4><div class="staff-cards">${x.items.map(stCard).join('')}</div></section>`).join('')
      : `<div class="staff-cards">${list.map(stCard).join('')}</div>`;
}
const ICON_X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const ICON_TEL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg>';
const openView = id => {
  const s = staff.find(x => x._id === id); if (!s) return;
  const call = (l, p) => `<div class="pf-row"><div class="t"><span>${l}</span><b>${p ? esc(p) : 'দেওয়া নেই'}</b></div>${p ? `<a class="callbtn2" href="tel:${esc(p)}" aria-label="কল করুন">${ICON_TEL}</a>` : ''}</div>`;
  $('#viewBody').innerHTML = `<div class="pf-head"><button type="button" class="x abs" data-vclose aria-label="বন্ধ করুন">${ICON_X}</button><h3>${esc(s.name)}</h3><div class="pf-tags"><span class="tag">${esc(rLabel(s.role))}</span><span class="tag soft">${esc(sectionText(s.section))}</span>${s.age ? `<span class="tag soft">${bnNum(s.age)} বছর</span>` : ''}</div></div>
  <div class="pf-body">
    <div class="pf-pay"><span>মাসিক বেতন</span><b>৳ ${money(s.salary)}</b></div>
    <div class="pf-two"><div class="pf-box"><span>যোগদান</span><b>${fmtD(s.joinDate)}</b></div><div class="pf-box"><span>দৈনিক কাজ</span><b>${s.dutyHour ? bnNum(s.dutyHour) + ' ঘণ্টা' : 'দেওয়া নেই'}</b></div></div>
    <section><h4>যোগাযোগ</h4>${call('নিজের ফোন', s.phonePersonal)}${call('পরিবারের ফোন', s.phoneFamily)}</section>
    <section><h4>ঠিকানা</h4><div class="addr"><span>বর্তমান</span><p>${esc(s.presentAddress || 'দেওয়া নেই')}</p></div><div class="addr"><span>স্থায়ী</span><p>${esc(s.permanentAddress || 'দেওয়া নেই')}</p></div></section>
  </div>
  <div class="pf-foot"><button type="button" class="btn ghost danger" data-rm="${s._id}">কর্মী সরান</button><button type="button" class="btn" data-edit="${s._id}">তথ্য বদলান</button></div>`;
  $('#viewDlg').showModal();
};
$('#staffGrid').onclick = e => { const c = e.target.closest('.st-card'); if (c) openView(c.dataset.id); };
$('#staffGrid').onkeydown = e => { if (e.key === 'Enter' && e.target.matches('.st-card')) openView(e.target.dataset.id); };
$('#viewDlg').onclick = e => {
  const t = e.target, d = $('#viewDlg');
  if (t === d || t.closest('[data-vclose]')) return d.close();
  const ed = t.closest('[data-edit]'), rm = t.closest('[data-rm]');
  if (ed) { d.close(); window.openForm(ed.dataset.edit); }
  if (rm) { d.close(); window.setStatus(rm.dataset.rm, 'archived'); }
};
$('#roleChipsStaff').onclick = e => { const b = e.target.closest('.chip'); if (b) { roleSel = b.dataset.role; renderStaff(); } };
$('#roleChipsAtt').onclick = e => { const b = e.target.closest('.chip'); if (b) { roleSel = b.dataset.role; renderAtt(); } };
$('#q').oninput = renderStaff; $('#addBtn').onclick = () => openForm();
window.openForm = id => {
  editId = id || null; const f = $('#form'); f.reset();
  $('#dlgTitle').textContent = id ? 'কর্মীর তথ্য বদলান' : 'কর্মী যোগ করুন';
  const s = staff.find(x => x._id === id) || {};
  [...f.elements].forEach(el => {
    if (el.name === 'section' && el.type === 'checkbox') el.checked = sectionList(s.section).includes(el.value);
    else if (el.id !== 'customRole' && el.name) el.value = el.name === 'joinDate' ? String(s.joinDate || today).slice(0, 10) : (s[el.name] ?? '');
  });
  const knownRole = [...roleChoice.options].some(option => option.value === s.role);
  roleChoice.value = s.role ? knownRole ? s.role : '__custom__' : '';
  if (!knownRole && s.role) customRole.value = s.role;
  syncCustomRole();
  if (!id) {
    f.elements.trackFrom.value = today.slice(0, 7);
    if (catSel !== 'all') [...f.querySelectorAll('input[name="section"]')].forEach(el => { el.checked = el.value === catSel; });
  } else if (!s.trackFrom) f.elements.trackFrom.value = String(s.joinDate).slice(0, 7);
  $('#dlg').showModal();
};
$('#form').onsubmit = safe(async e => {
  e.preventDefault(); const formData = new FormData(e.target), d = Object.fromEntries(formData);
  d.section = formData.getAll('section');
  d.role = roleChoice.value === '__custom__' ? customRole.value.trim() : roleChoice.value;
  if (!d.role) { toast('পদ বাছুন'); return; }
  ['age', 'dutyHour'].forEach(k => d[k] = d[k] === '' ? null : +d[k]);
  d.salary = d.salary === '' ? 0 : +d.salary; d.openLeave = d.openLeave === '' ? 0 : +d.openLeave; if (!d.trackFrom) delete d.trackFrom;
  await api(editId ? '/staff/' + editId : '/staff', editId ? 'PUT' : 'POST', d); $('#dlg').close(); toast('কর্মীর তথ্য সংরক্ষণ করা হয়েছে'); loadStaff();
});
let importRows = [], importCompleted = false;
const renderImportRows = rows => {
  if (!rows.length) return '<p>দেখানোর মতো row নেই।</p>';
  const visible = rows.slice(0, 12);
  return `<table><thead><tr><th>Excel row</th><th>নাম</th><th>পদ</th><th>বিভাগ</th><th>বেতন</th><th>অবস্থা</th></tr></thead><tbody>${visible.map(row => `<tr><td>${bnNum(row.rowNumber)}</td><td>${esc(row.record?.name || '')}</td><td>${esc(row.record?.role || '')}</td><td>${esc(sectionText(row.record?.section))}</td><td>${row.record?.salary === undefined ? '—' : money(row.record.salary)}</td><td class="${row.error ? 'import-error' : ''}">${esc(row.error || 'যোগ হবে')}</td></tr>`).join('')}</tbody></table>${rows.length > visible.length ? `<p>${bnNum(rows.length - visible.length)}টি row আরও আছে।</p>` : ''}`;
};
$('#importBtn').onclick = () => $('#importFile').click();
$('#importFile').onchange = safe(async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    if (!/\.(xlsx|xls)$/i.test(file.name)) throw new Error('শুধু .xlsx বা .xls ফাইল বাছুন');
    const result = await apiFile('/staff/import/preview', file);
    importRows = result.rows;
    importCompleted = false;
    $('#importSummary').textContent = `মোট ${bnNum(result.rows.length)}টি row · যোগ হবে ${bnNum(result.validCount)} জন · বাদ যাবে ${bnNum(result.rows.length - result.validCount)} জন`;
    $('#importPreview').innerHTML = renderImportRows(importRows);
    $('#importConfirm').textContent = 'বৈধ কর্মীদের যোগ করুন';
    $('#importConfirm').disabled = !result.validCount;
    $('#importDlg').showModal();
  } finally {
    e.target.value = '';
  }
});
$('#importConfirm').onclick = safe(async () => {
  if (importCompleted) { $('#importDlg').close(); return; }
  const result = await api('/staff/import', 'POST', { rows: importRows.filter(row => !row.error) });
  importCompleted = true;
  $('#importSummary').textContent = `${bnNum(result.imported)} জন যোগ হয়েছে · ${bnNum(result.skipped.length)} জন আগে থেকেই থাকায় বাদ · ${bnNum(result.failed.length)} জনের তথ্য সঠিক না হওয়ায় যোগ হয়নি`;
  const results = [
    ...result.skipped.map(row => ({ rowNumber: row.rowNumber, record: { name: row.name }, error: row.reason })),
    ...result.failed.map(row => ({ rowNumber: row.rowNumber, record: { name: row.name }, error: row.reason }))
  ];
  $('#importPreview').innerHTML = results.length ? renderImportRows(results) : '<p>সব কর্মীর তথ্য সফলভাবে যোগ হয়েছে।</p>';
  $('#importConfirm').textContent = 'সম্পন্ন';
  $('#importConfirm').disabled = false;
  if (result.imported) loadStaff();
});
window.setStatus = safe(async (id, status) => {
  const s = staff.find(x => x._id === id);
  if (status === 'archived' && !confirm(`সক্রিয় কর্মী তালিকা থেকে ${s.name}-কে সরাবেন? পরে আবার ফিরিয়ে আনতে পারবেন।`)) return;
  await api('/staff/' + id, 'PUT', { status }); toast(status === 'active' ? 'কর্মীকে আবার তালিকায় ফিরিয়ে আনা হয়েছে' : 'কর্মীকে সক্রিয় তালিকা থেকে সরানো হয়েছে'); loadStaff();
});

// ---- attendance, leave and salary sheet ----
$('#attMonth').value = today.slice(0, 7); $('#attMonth').onchange = () => loadAtt();
const shiftMonth = n => { const [Y, M] = $('#attMonth').value.split('-').map(Number), d = new Date(Y, M - 1 + n, 1); $('#attMonth').value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; loadAtt(); };
$('#mPrev').onclick = () => shiftMonth(-1); $('#mNext').onclick = () => shiftMonth(1);
const W = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];
let offSet = new Set();
const secOf = r => ' · ' + esc(sectionText(r.section));
// ক্যালেন্ডার: শুধু হাজিরা ও ছুটি (কোনো বেতন নেই)
function calCard(r, i) {
  const m = $('#attMonth').value, [Y, M] = m.split('-').map(Number), first = new Date(Y, M - 1, 1).getDay(), join = String(r.joinDate || '').slice(0, 10), left = r.carry;
  const days = Array.from({ length: r.days }, (_, k) => {
    const date = `${m}-${pad(k + 1)}`, o = offSet.has(r.id + date);
    const st = date < join ? 'pre' : date > today ? 'fut' : o ? 'off' : 'ok', lock = st === 'pre' || st === 'fut';
    const tip = { pre: 'যোগদানের আগে', fut: 'সামনের দিন', off: 'অনুপস্থিত', ok: 'উপস্থিত' }[st];
    return `<button class="day ${st} ${date === today ? 'today' : ''}" data-s="${r.id}" data-d="${date}" ${lock ? 'disabled' : ''} title="${tip}" aria-label="${esc(r.name)} — ${date}, ${tip}">${bnNum(k + 1)}</button>`;
  }).join('');
  return `<article class="att-card" data-i="${i}">
  <header><div class="nm"><b>${esc(r.name)}</b><div class="sub">${esc(rLabel(r.role))}${secOf(r)}</div></div><div class="np ${left ? 'lv-ok' : 'lv-no'}"><span>বাকি ছুটি</span><b>${left ? bnNum(left) + ' দিন' : 'নেই'}</b></div></header>
  <div class="cal">${W.map((w, k) => `<i class="dow ${k === 5 ? 'wk' : ''}">${w}</i>`).join('')}${'<span></span>'.repeat(first)}${days}</div>
  <div class="leave-line"><span class="leave-used">${r.used ? `${bnNum(r.used)} দিন ছুটি নিয়েছেন` : 'এ মাসে ছুটি নেননি'}</span>${r.unpaid ? `<span class="leave-overuse" role="status">অতিরিক্ত ছুটি <b>${bnNum(r.unpaid)} দিন</b></span>` : ''}</div></article>`;
}
// বেতন শিট (Excel): সব কর্মী Excel-এর ক্রমে (কর্মী নম্বর অনুযায়ী); নতুন কর্মী যোগ হলে নিজে থেকে শেষে যোগ হয়
// মোট উপস্থিতি = আজ পর্যন্ত যত দিন এসেছেন; বেতনের দিন = যত দিনের বেতন ধরা হয়েছে (বেতনের হিসাব আগের মতোই)
function attDays(r) {
  const m = $('#attMonth').value, cur = today.slice(0, 7);
  const upto = m < cur ? r.days : m === cur ? +today.slice(8) : 0;
  return { present: Math.max(0, upto - r.pre - r.used), paid: Math.max(0, r.days - r.pre - r.unpaid) };
}
function xlRow(r, i, n) {
  const d = attDays(r);
  const inp = (k, l) => `<input class="n" data-k="${k}" type="number" min="0" value="${r[k]}" aria-label="${esc(r.name)} — ${l}">`;
  const sections = sectionList(r.section), shortSection = sections.length === 0 ? HEAD_OFFICE : sections.length > 1 ? ALL_DEPARTMENTS : sections[0].replace(' রেস্টুরেন্ট', '');
  return `<tr data-i="${i}"><td class="c seq">${bnNum(n)}</td><td class="nm">${esc(r.name)}</td><td class="role">${esc(rLabel(r.role))}</td><td class="secn"><span class="sec-tag" title="${esc(sectionText(sections))}">${esc(shortSection)}</span></td>
  <td class="num daily" data-l="দৈনিক বেতন">${bnNum(r.daily, { maximumFractionDigits: 2 })}</td><td class="c att present" data-l="মোট উপস্থিতি">${bnNum(d.present)}</td><td class="c att off${r.used ? ' has' : ''}" data-l="মোট ছুটি">${bnNum(r.used)}</td><td class="c att paid" data-l="বেতনের দিন">${bnNum(d.paid)}</td><td class="num salary-c" data-l="বেতন">${money(r.salary)}</td><td class="num base-c" data-l="মোট বেতন">${money(r.base)}</td>
  <td class="adj" data-l="ভাতা">${inp('bonus', 'ভাতা')}</td><td class="adj" data-l="লোন কর্তন">${inp('loan', 'লোন কর্তন')}</td><td class="adj" data-l="অগ্রিম">${inp('advance', 'অগ্রিম প্রদান')}</td>
  <td class="num net" data-l="প্রদেয় বেতন">${money(r.net)}</td><td class="sign print-only"></td>
  <td class="act noprint"><button class="small" onclick="window.slip(${i})">বেতনপত্র</button></td></tr>`;
}
const visRows = () => payRows.map((r, i) => [r, i]).filter(([r]) => roleOk(r)).sort((x, y) => idNo(x[0]) - idNo(y[0]));
function xlFoot(vis) {
  const S = f => vis.reduce((a, [r]) => a + (+f(r) || 0), 0), K = k => money(S(r => r[k]));
  const cell = (c, l, v) => `<td class="${c}" data-l="${l}">${v}</td>`;
  return `<tr><td colspan="4" class="ttl">সর্বমোট</td>${cell('num daily', 'দৈনিক বেতন', bnNum(S(r => r.daily), { maximumFractionDigits: 2 }))}<td colspan="3" class="days-total-empty"></td>${cell('num salary-c', 'বেতন', K('salary'))}${cell('num base-c', 'মোট বেতন', K('base'))}${cell('num bonus-c', 'ভাতা', K('bonus'))}${cell('num loan-c', 'লোন কর্তন', K('loan'))}${cell('num adv-c', 'অগ্রিম', K('advance'))}${cell('num net', 'প্রদেয় বেতন', K('net'))}<td class="sign print-only"></td><td class="noprint act"></td></tr>`;
}
function xlTable() {
  const vis = visRows();
  if (!vis.length) return '<div class="panel empty" style="padding:2rem">এই মাসে কোনো কর্মীর হিসাব নেই।</div>';
  const th = (t, c = '', extra = 'rowspan="2"') => `<th class="${c}" ${extra}>${t}</th>`;
  return `<div class="xl-book"><div class="xl-title"><b>ফুড প্লেস</b><span>প্রধান সড়ক, কোনাপাড়া, পাড়াডগাইর, ডেমরা, ঢাকা-১৩৬২</span><h3>কর্মকর্তা ও কর্মচারিদের ${monthName($('#attMonth').value)} মাসের বেতন কাঠামোর বিস্তারিত বিবরণ</h3>${catSel === 'all' ? '' : `<span class="xl-cat">${esc(catSel)}</span>`}</div>
  <div class="xl-scroll"><table class="xl"><thead><tr>${th('ক্রমিক নং')}${th('নাম')}${th('পদবী')}${th('সেকশন / বিভাগ')}${th('দৈনিক বেতন', 'g-pay')}${th('হাজিরা', 'g-att', 'colspan="3"')}${th('বেতন', 'g-pay')}${th('মোট বেতন', 'g-pay')}${th('ভাতা', 'g-add')}${th('লোন কর্তন', 'g-cut')}${th('অগ্রিম প্রদান', 'g-cut')}${th('প্রদেয় বেতন', 'g-net')}${th('স্বাক্ষর', 'g-misc print-only')}${th('বেতনপত্র', 'g-misc noprint')}</tr>
  <tr>${['মোট উপস্থিতি', 'মোট ছুটি', 'বেতনের দিন'].map(h => th(h, 'g-att', '')).join('')}</tr></thead><tbody>${vis.map(([r, i], k) => xlRow(r, i, k + 1)).join('')}</tbody>
  <tfoot>${xlFoot(vis)}</tfoot></table></div>
  <div class="xl-tabs">${['all', ...CATS].map(c => `<button type="button" class="tab${catSel === c ? ' on' : ''}" data-cat="${c}">${c === 'all' ? 'সব কর্মী' : c}</button>`).join('')}<em>${bnNum(vis.length)} জন কর্মী</em></div></div>`;
}
const EMPTY = '<div class="panel empty" style="padding:2rem">এই মাসে কোনো কর্মীর হিসাব নেই।</div>';
const calList = () => payRows.map((r, i) => roleOk(r) ? calCard(r, i) : '').join('') || EMPTY;
const idNo = r => parseInt(String(r.staffId).slice(4)) || 0; // EMP-০০১ ক্রমে = Excel-এর সারির ক্রম
const monthName = m => new Date(m + '-01T00:00').toLocaleDateString('bn-BD', { month: 'long', year: 'numeric' });
const loadAtt = safe(async () => {
  const m = $('#attMonth').value; if (!m) return;
  $('#mNext').disabled = m >= today.slice(0, 7);
  const [rows, recs] = await Promise.all([api('/payroll?month=' + m), api('/attendance?month=' + m)]);
  payRows = rows.filter(r => r.inMonth); offSet = new Set(recs.map(r => r.staff + r.date));
  fillRoles(payRows); renderAtt();
});
const renderAtt = () => {
  $('#roleChipsAtt').innerHTML = chipsHTML(payRows);
  $('#attGrid').innerHTML = calList(); $('#sheetView').innerHTML = xlTable();
  applyView();
  if (isDayView()) renderDay();
};
const refreshCard = async el => {
  const i = +el.dataset.i;
  payRows = (await api('/payroll?month=' + $('#attMonth').value)).filter(r => r.inMonth);
  el.outerHTML = calCard(payRows[i], i);
  $('#sheetView').innerHTML = xlTable();
};
// ---- daily attendance: one line per staff, one tap ----
let attView = 'day', saving = false;
const isDayView = () => attView === 'day';
function renderDay() {
  const date = today;
  const list = payRows.filter(roleOk);
  let present = 0, absent = 0;
  const rows = list.map(r => {
    const pre = date < String(r.joinDate || '').slice(0, 10), off = offSet.has(r.id + date);
    if (!pre) off ? absent++ : present++;
    const btn = (isOff, label) => `<button type="button" class="${off === isOff ? (isOff ? 'on off' : 'on ok') : ''}" data-s="${r.id}" data-off="${isOff ? 1 : 0}" aria-pressed="${off === isOff}" aria-label="${esc(r.name)} — ${label}">${label}</button>`;
    return `<li class="roll"><div class="roll-nm"><b>${esc(r.name)}</b><span class="sub">${esc(rLabel(r.role))}${secOf(r)}</span></div>${pre ? '<span class="sub">যোগদানের আগে</span>' : `<div class="att-seg">${btn(false, 'উপস্থিত')}${btn(true, 'অনুপস্থিত')}</div>`}</li>`;
  }).join('');
  const title = new Date(date + 'T00:00').toLocaleDateString('bn-BD', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  $('#dayView').innerHTML = !list.length ? '<div class="panel empty" style="padding:2rem">এই মাসে কোনো কর্মীর হিসাব নেই।</div>'
    : `<div class="panel day-panel"><div class="day-head"><div class="day-title"><span>আজকের হাজিরা</span><h3>${title}</h3></div><div class="day-counts"><span class="count ok">উপস্থিত ${bnNum(present)}</span><span class="count off">অনুপস্থিত ${bnNum(absent)}</span></div></div><p class="sub day-tip">সবাই উপস্থিত ধরা আছে। শুধু যারা আসেনি, তাদের অনুপস্থিত চিহ্নিত করুন।</p><ul class="rolls">${rows}</ul></div>`;
}
const HINT = {
  cal: 'যে দিনে আসেনি সেই দিনে চাপ দিন। প্রতি মাসে ২ দিন ছুটি আছে—না নিলে জমা হয়ে পরের মাসে যোগ হয়।',
  sheet: 'হলুদ ঘরে ভাতা, লোন কর্তন ও অগ্রিম লিখলেই নিজে থেকে সংরক্ষণ হয়। বেতনের দিন = যত দিনের বেতন ধরা হয়েছে।'
};
const TITLES = {
  day: ['দিনের হাজিরা', 'শুধু আজকের হাজিরা নিন।'], cal: ['মাসের ক্যালেন্ডার', 'কার কোন দিন অনুপস্থিত আর কত দিন ছুটি বাকি।'],
  sheet: ['বেতন শিট (Excel)', 'সব কর্মীর মাসের বেতন Excel-এর মতো এক শিটে।']
};
function applyView() {
  const V = attView;
  $$('aside nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === 'att' && b.dataset.view === V));
  $('#attTitle').textContent = TITLES[V][0]; $('#attCap').textContent = TITLES[V][1];
  $('#dayView').hidden = V !== 'day'; $('#attGrid').hidden = V !== 'cal'; $('#sheetView').hidden = V !== 'sheet';
  $('#att .monthnav').hidden = V === 'day'; $('#att .hint').hidden = V === 'day'; $('#att .legend').hidden = V !== 'cal'; if (HINT[V]) $('#att .hint').textContent = HINT[V];
  $('#printBtn').hidden = V !== 'sheet';
}
// আগের তারিখ বদলাতে নিশ্চিতকরণ
async function confirmPast(r, d, absent) {
  if (d >= today) return true;
  const label = new Date(d + 'T00:00').toLocaleDateString('bn-BD', { weekday: 'short', day: 'numeric', month: 'short' });
  return askConfirm('আগের দিনের হাজিরা বদলাবেন?', absent ? `${label} তারিখে ${r.name}-কে অনুপস্থিত দেখানো আছে। উপস্থিত করবেন?` : `${label} তারিখে ${r.name}-কে অনুপস্থিত করবেন? এতে এই মাসের বেতনের হিসাব বদলাবে।`, absent ? 'উপস্থিত করুন' : 'অনুপস্থিত করুন');
}
$('#dayView').onclick = safe(async e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  const { s, off } = b.dataset; if (!s || saving) return;
  const d = today, absent = offSet.has(s + d);
  if ((off === '1') === absent) return; // আগে থেকেই এই অবস্থায় আছে
  saving = true; // দুইবার চাপ পড়লে হাজিরা যেন উল্টে না যায়
  try {
    const res = await api('/attendance', 'PUT', { staff: s, date: d });
    res.off ? offSet.add(s + d) : offSet.delete(s + d);
    payRows = (await api('/payroll?month=' + $('#attMonth').value)).filter(x => x.inMonth);
    renderAtt();
  } finally { saving = false; }
});

$('#cfX').onclick = () => $('#cfNo').click();
const askConfirm = (title, text, yes) => new Promise(res => {
  const d = $('#cfDlg'); $('#cfTitle').textContent = title; $('#cfText').textContent = text; $('#cfYes').textContent = yes;
  const done = v => { d.onclose = null; d.close(); res(v); };
  $('#cfYes').onclick = () => done(true); $('#cfNo').onclick = () => done(false); d.onclose = () => res(false);
  d.showModal();
});
const gridClick = safe(async e => {
  const c = e.target.closest('.day'); if (!c || c.disabled) return;
  const { s, d } = c.dataset, el = c.closest('.att-card'), r = payRows[+el.dataset.i];
  if (!await confirmPast(r, d, c.classList.contains('off'))) return;
  const res = await api('/attendance', 'PUT', { staff: s, date: d }), k = s + d;
  res.off ? offSet.add(k) : offSet.delete(k);
  await refreshCard(el);
});
$('#attGrid').onclick = gridClick;
// শুধু বদলানো সারি ও সর্বমোট হালনাগাদ হয়, যাতে স্ক্রল ও কার্সর জায়গায় থাকে
$('#sheetView').onclick = e => { const b = e.target.closest('[data-cat]'); if (b) setCat(b.dataset.cat); };
$('#sheetView').onchange = safe(async e => {
  if (!e.target.matches('input.n')) return;
  const tr = e.target.closest('tr'), v = k => tr.querySelector(`[data-k="${k}"]`).value;
  const id = payRows[+tr.dataset.i].id, month = $('#attMonth').value;
  try { await api('/adjust', 'PUT', { staff: id, month, bonus: v('bonus'), loan: v('loan'), advance: v('advance') }); }
  catch (err) { loadAtt(); throw err; }
  const rows = (await api('/payroll?month=' + month)).filter(r => r.inMonth);
  if (month !== $('#attMonth').value) return;
  payRows = rows;
  const r = payRows.find(x => x.id === id);
  if (r && tr.isConnected) tr.querySelector('td.net').textContent = money(r.net);
  const foot = $('#sheetView tfoot'); if (foot) foot.innerHTML = xlFoot(visRows());
  toast('পরিবর্তন সংরক্ষণ করা হয়েছে');
});
// প্রিন্টের জন্য আলাদা পরিষ্কার পাতা (A4 আড়াআড়ি)
function printSheet() {
  const vis = visRows();
  if (!vis.length) return toast('প্রিন্ট করার মতো বেতনের তথ্য নেই');
  const w = window.open('', '_blank');
  if (!w) return toast('প্রিন্ট করতে পপ-আপ চালু করুন');
  const month = monthName($('#attMonth').value), S = f => vis.reduce((t, [r]) => t + (+f(r) || 0), 0), K = k => S(r => r[k]);
  const z = v => v ? money(v) : '–';
  const head = ['ক্রমিক', 'নাম', 'পদবী', 'সেকশন / বিভাগ', 'দৈনিক বেতন', 'মোট উপস্থিতি', 'মোট ছুটি', 'বেতনের দিন', 'বেতন', 'মোট বেতন', 'ভাতা', 'লোন কর্তন', 'অগ্রিম প্রদান', 'প্রদেয় বেতন', 'স্বাক্ষর'];
  const body = vis.map(([r], k) => {
    const d = attDays(r);
    return `<tr><td class="c">${bnNum(k + 1)}</td><td class="nm">${esc(r.name)}</td><td>${esc(rLabel(r.role))}</td><td>${esc(sectionText(r.section))}</td><td class="n">${bnNum(r.daily, { maximumFractionDigits: 2 })}</td><td class="c">${bnNum(d.present)}</td><td class="c">${z(r.used)}</td><td class="c">${bnNum(d.paid)}</td><td class="n">${money(r.salary)}</td><td class="n">${money(r.base)}</td><td class="n">${z(r.bonus)}</td><td class="n">${z(r.loan)}</td><td class="n">${z(r.advance)}</td><td class="n net">${money(r.net)}</td><td class="sg"></td></tr>`;
  }).join('');
  const sum = (l, v) => `<tr><td>${l}</td><td class="n">${v}</td></tr>`;
  w.document.write(`<!doctype html><html lang="bn"><head><meta charset="utf-8"><title>বেতন শিট - ${month}</title>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@400;600;700&display=swap" rel="stylesheet">
<style>
  @page{size:A4 landscape;margin:9mm 8mm 11mm}
  *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  body{margin:0;color:#000;font:11.5px/1.4 'Noto Sans Bengali','Nirmala UI',sans-serif}
  header{text-align:center;margin-bottom:8px}
  h1{margin:0;font-size:22px;line-height:1.3}
  header p{margin:0;font-size:11px}
  h2{display:inline-block;margin:5px 0 0;padding:2px 14px;border:1px solid #000;border-radius:4px;font-size:12.5px}
  table{border-collapse:collapse}
  .main{width:calc(100% - 2px);margin:0 1px}
  .main th,.main td{border:1px solid #444;padding:3px 4px;vertical-align:middle}
  .main th{background:#e8eee9;font-size:11px;line-height:1.3}
  .main td{height:26px}
  .main tbody tr:nth-child(even){background:#f6f7f6}
  tr{break-inside:avoid}
  tfoot{display:table-row-group}
  tfoot td{background:#e8eee9;font-weight:700}
  .c{text-align:center}
  .n{text-align:right;white-space:nowrap}
  .nm{font-weight:600}
  .net{font-weight:700;font-size:12px}
  .sg{width:25mm}
  .end{break-inside:avoid}
  .sum{margin-top:10px;width:80mm;font-size:11px}
  .sum td{border:1px solid #444;padding:3px 8px}
  .sum tr:last-child{font-weight:700;background:#e8eee9}
  .signs{display:flex;justify-content:space-between;gap:12mm;margin-top:18mm}
  .signs span{flex:1;border-top:1px solid #000;padding-top:3px;text-align:center;font-weight:600}
</style></head><body>
<header><h1>ফুড প্লেস</h1><p>প্রধান সড়ক, কোনাপাড়া, পাড়াডগাইর, ডেমরা, ঢাকা-১৩৬২</p><h2>কর্মকর্তা ও কর্মচারিদের ${month} মাসের বেতন শিট${catSel === 'all' ? '' : ' — ' + esc(catSel)}</h2></header>
<table class="main"><thead><tr>${head.map(t => `<th>${t}</th>`).join('')}</tr></thead><tbody>${body}</tbody>
<tfoot><tr><td colspan="4">সর্বমোট (${bnNum(vis.length)} জন)</td><td class="n">${bnNum(S(r => r.daily), { maximumFractionDigits: 2 })}</td><td colspan="3"></td><td class="n">${money(K('salary'))}</td><td class="n">${money(K('base'))}</td><td class="n">${money(K('bonus'))}</td><td class="n">${money(K('loan'))}</td><td class="n">${money(K('advance'))}</td><td class="n net">${money(K('net'))}</td><td></td></tr></tfoot></table>
<div class="end"><table class="sum">${sum('মোট কর্মী', bnNum(vis.length) + ' জন')}${sum('মোট বেতন', money(K('base')))}${sum('ভাতা (+)', money(K('bonus')))}${sum('লোন কর্তন (−)', money(K('loan')))}${sum('অগ্রিম প্রদান (−)', money(K('advance')))}${sum('প্রদেয় বেতন', '৳ ' + money(K('net')))}</table>
<div class="signs">${['চেয়ারম্যান', 'ব্যবস্থাপনা পরিচালক', 'জে.ম্যানেজার', 'ডি.ম্যানেজার', 'হিসাব বিভাগ'].map(t => `<span>${t}</span>`).join('')}</div></div>
<script>onload = () => document.fonts.ready.then(() => print())<\/script>
</body></html>`);
  w.document.close();
}
$('#printBtn').onclick = printSheet;
window.slip = i => {
  const r = payRows[i], m = $('#attMonth').value, w = window.open('', '_blank');
  if (!w) return toast('বেতনপত্র খুলতে পপ-আপ চালু করুন');
  const line = (k, v, c = '') => `<tr><td>${k}</td><td style="text-align:right" class="${c}">${v}</td></tr>`;
  w.document.write(`<!doctype html><html lang="bn"><head><meta charset="utf-8">
<title>বেতনপত্র - ${esc(r.name)}</title>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
  body{font:16px 'Noto Sans Bengali', 'Nirmala UI', sans-serif;max-width:520px;margin:2rem auto;padding:0 1rem;color:#111827;}
  h1{margin:0 0 1rem 0;font-size:1.5rem;}
  table{width:100%;border-collapse:collapse;margin-top:1rem}
  td{padding:.6rem 0;border-bottom:1px solid #e5e7eb}
  .t td{font-weight:700;font-size:1.1rem;border-top:2px solid #111827;border-bottom:0;padding-top:1rem;}
</style></head><body>
<h1>বেতনপত্র</h1>
<p><b>${esc(r.name)}</b> &middot; ${esc(rLabel(r.role))}<br>মাস: ${monthName(m)} (${bnNum(r.days)} দিন)</p>
<table>
${line('মাসিক বেতন', money(r.salary))}
${line('দৈনিক বেতন (বেতন ÷ ৩০)', bnNum(r.daily, { minimumFractionDigits: 2, maximumFractionDigits: 2 }))}
${line('মোট উপস্থিতি', bnNum(attDays(r).present) + ' দিন')}
${line('মোট ছুটি', bnNum(r.used) + ' দিন')}
${line('বিনা বেতনের দিন', bnNum(r.unpaid) + ' দিন')}
${line('বেতনের দিন', bnNum(attDays(r).paid) + ' দিন')}
${line('মোট বেতন (দৈনিক × বেতনের দিন)', money(r.base))}
${line('ভাতা', '+' + money(r.bonus))}
${line('লোন কর্তন', '-' + money(r.loan))}
${line('অগ্রিম', '-' + money(r.advance))}
</table>
<table class="t">${line('প্রদেয় বেতন', '৳ ' + money(r.net))}</table>
<p style="margin-top:2rem;font-size:0.9rem;color:#6b7280">পরের মাসে জমা থাকবে: ${bnNum(r.carry)} দিন ছুটি</p>
<script>onload = () => document.fonts.ready.then(() => print())<\/script>
</body></html>`);
  w.document.close();
};

// Expose functions for inline onclick
window.$ = $;
window.loadDash = loadDash;
window.logout = logout;

// ---- start app ----
localStorage.token ? boot() : ($('#login').hidden = false);