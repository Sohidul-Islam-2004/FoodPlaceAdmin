const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const bnNum = (n, options = {}) => Number(n || 0).toLocaleString('bn-BD', options);
const money = n => bnNum(n, { maximumFractionDigits: 0 });
const pad = n => String(n).padStart(2, '0');
const localDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = localDate(new Date());
let staff = [], editId = null, payRows = [], plRows = [], plOpen = new Set(), poProfile = {};
let photos = {}, poPhotoUrl = null, photoTarget = null, viewId = null, fullUrl = null; // photos: কর্মীর আইডি → ছোট ছবির data URL

// ---- role categories (shared by Staff + Attendance) ----
let roleSel = 'all';
const CATS = ['বাংলা রেস্টুরেন্ট', 'চাইনিজ রেস্টুরেন্ট']; // দুটি বিভাগ
const HEAD_OFFICE = 'হেড অফিস', ALL_DEPARTMENTS = 'সব বিভাগ';
let catSel = CATS.includes(localStorage.cat) ? localStorage.cat : 'all', curTab = 'staff';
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
// পদের ক্রম: জিএম > ডেপুটি ম্যানেজার > অ্যাকাউন্ট > বাকি সবাই (সব তালিকায় সবসময় আগে)
const roleRank = role => {
  const k = String(role || '').normalize('NFC').replace(/[\u200c\u200d\s._()\-]/g, '').toLowerCase();
  if (!k) return 3;
  if (k.includes('deputy') || k.includes('ডেপুটি') || k.includes('উপব্যবস্থাপক') || ['dm', 'dgm', 'ডিএম', 'ডিম্যানেজার'].includes(k)) return 1;
  if (['gm', 'জিএম', 'জেম্যানেজার'].includes(k) || k.includes('generalmanager') || k.includes('জেনারেলম্যানেজার') || k.includes('মহাব্যবস্থাপক')) return 0;
  if (k.includes('account') || k.includes('কাউন্ট') || k.includes('হিসাব')) return 2;
  return 3;
};
const isOfficeWideRole = role => roleRank(role) < 3 || ['ব্যবস্থাপক', 'ম্যানেজার', 'manager'].includes(rKey(role));
const byRank = (x, y) => roleRank(x.role) - roleRank(y.role);
// বেতন শিট ও প্রিন্টের ক্রম: জিএম > ডেপুটি > অ্যাকাউন্ট > ম্যানেজার > বাংলা ক্যাশিয়ার > চাইনিজ ক্যাশিয়ার > বাংলা ওয়েটার > চা-স্টান > পার্সেল বয়
//   > বাংলা বাবুর্চি > গ্রিল > রুটি/পরটা > চাইনিজ বাবুর্চি > চাইনিজ ওয়েটার > বাকি সবাই। একই ধাপে কর্মী নম্বর (Excel-এর ক্রম) অনুযায়ী।
const sheetRank = r => {
  const base = roleRank(r.role); if (base < 3) return base;
  const k = String(r.role || '').normalize('NFC').replace(/[\u200c\u200d\s._()\-]/g, '').toLowerCase();
  const sec = sectionList(r.section), cn = (sec.includes('চাইনিজ রেস্টুরেন্ট') && !sec.includes('বাংলা রেস্টুরেন্ট')) || k.includes('চাইনিজ') || k.includes('chinese');
  const has = (...w) => w.some(x => k.includes(x));
  if (has('ম্যানেজ', 'ব্যবস্থাপক', 'manager')) return 3;
  if (has('ক্যাশ', 'cashier')) return cn ? 5 : 4;
  if (has('ওয়েটার', 'waiter')) return cn ? 13 : 6;
  if (has('চাস্ট', 'চায়ের')) return 7;
  if (has('পার্সেল', 'পার্সল', 'parcel')) return 8;
  if (has('বাবুর্চি', 'রাঁধুনি', 'রাধুনি', 'cook', 'chef')) return cn ? 12 : 9;
  if (has('গ্রিল', 'গ্রীল', 'grill', 'কাবাব')) return 10;
  if (has('রুটি', 'পরটা', 'পরোটা', 'roti', 'porota', 'paratha')) return 11;
  return 14;
};
// নির্দিষ্ট এক বিভাগে আটকানো কর্মী ছাড়া সবাই (জিএম/ডেপুটি/অ্যাকাউন্ট, হেড অফিস, দুই বিভাগের কর্মী) সব তালিকায় দেখা যাবে
const catOk = r => {
  const sections = sectionList(r.section);
  return catSel === 'all' || isOfficeWideRole(r.role) || sections.length !== 1 || sections[0] === catSel;
};
const roleOk = r => catOk(r) && (roleSel === 'all' || rKey(r.role) === roleSel);
const PRESET = ['জেনারেল ম্যানেজার', 'ডেপুটি ম্যানেজার', 'অ্যাকাউন্ট', 'রাঁধুনি', 'পরিচ্ছন্নতাকর্মী', 'পরিবেশনকর্মী', 'ক্যাশিয়ার', 'ব্যবস্থাপক', 'সহকারী', 'বাসন পরিষ্কারক'];
const roleChoice = $('#roleChoice'), customRole = $('#customRole'), customRoleWrap = $('#customRoleWrap');
const CHEV_SVG = '<svg class="cselect-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
const closeAllSelects = except => {
  $$('.cselect.open').forEach(w => {
    if (w === except) return;
    w.classList.remove('open');
    w.querySelector('.cselect-btn').setAttribute('aria-expanded', 'false');
    w.querySelector('.cselect-menu').hidden = true;
  });
};
document.addEventListener('click', e => { if (!e.target.closest('.cselect')) closeAllSelects(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('.cselect.open')) { e.preventDefault(); e.stopPropagation(); closeAllSelects(); }
}, true);
function syncCustomSelect(sel) {
  const wrap = sel && sel._cselect;
  if (!wrap) return;
  const opts = [...sel.options], cur = sel.options[sel.selectedIndex] || opts[0];
  const btn = wrap.querySelector('.cselect-btn'), menu = wrap.querySelector('.cselect-menu');
  btn.querySelector('span').textContent = cur ? cur.textContent : '';
  btn.classList.toggle('placeholder', !sel.value);
  btn.classList.toggle('active', !!sel.value && sel.value !== 'all');
  menu.innerHTML = opts.map(o => `<button type="button" class="cselect-opt${o.value === sel.value ? ' on' : ''}" role="option" aria-selected="${o.value === sel.value}" data-val="${esc(o.value)}">${esc(o.textContent)}</button>`).join('');
}
function setupCustomSelect(sel) {
  if (!sel) return;
  if (sel._cselect) {
    sel.classList.add('cselect-native');
    sel.tabIndex = -1;
    sel.setAttribute('aria-hidden', 'true');
    return syncCustomSelect(sel);
  }
  sel.classList.add('cselect-native');
  sel.tabIndex = -1;
  sel.setAttribute('aria-hidden', 'true');
  const wrap = document.createElement('div');
  wrap.className = 'cselect';
  wrap.innerHTML = `<button type="button" class="cselect-btn" aria-haspopup="listbox" aria-expanded="false"><span></span>${CHEV_SVG}</button><div class="cselect-menu" role="listbox" hidden></div>`;
  sel.after(wrap);
  sel._cselect = wrap;
  const btn = wrap.querySelector('.cselect-btn'), menu = wrap.querySelector('.cselect-menu');
  btn.onclick = e => {
    e.stopPropagation();
    const opening = !wrap.classList.contains('open');
    closeAllSelects(wrap);
    if (!opening) return closeAllSelects();
    wrap.classList.add('open');
    btn.setAttribute('aria-expanded', 'true');
    menu.classList.remove('up');
    menu.hidden = false;
    const rect = btn.getBoundingClientRect(), wrapRect = wrap.getBoundingClientRect();
    const bound = (wrap.closest('.dlg-body, dialog') || document.documentElement).getBoundingClientRect();
    const spaceBelow = Math.min(window.innerHeight, bound.bottom) - rect.bottom - 12;
    const spaceAbove = rect.top - Math.max(0, bound.top) - 12;
    const goUp = spaceBelow < 180 && spaceAbove > spaceBelow;
    menu.classList.toggle('up', goUp);
    const menuWidth = Math.min(Math.max(rect.width, 240), window.innerWidth - 24);
    const menuLeft = Math.max(12, Math.min(rect.left, window.innerWidth - menuWidth - 12));
    menu.style.width = menuWidth + 'px';
    menu.style.left = (menuLeft - wrapRect.left) + 'px';
    menu.style.right = 'auto';
    menu.style.maxHeight = Math.max(140, Math.min(270, goUp ? spaceAbove : spaceBelow)) + 'px';
    const active = menu.querySelector('.cselect-opt.on');
    if (active) active.scrollIntoView({ block: 'nearest' });
  };
  menu.onclick = e => {
    const opt = e.target.closest('.cselect-opt');
    if (!opt) return;
    sel.value = opt.dataset.val;
    syncCustomSelect(sel);
    closeAllSelects();
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  };
  syncCustomSelect(sel);
}
setupCustomSelect(roleChoice);
const syncCustomRole = () => {
  const custom = roleChoice.value === '__custom__';
  customRoleWrap.hidden = !custom; customRole.disabled = !custom; customRole.required = custom;
};
roleChoice.onchange = () => {
  if (roleChoice.value !== '__custom__') customRole.value = '';
  syncCustomRole();
  syncCustomSelect(roleChoice);
};
const fillRoles = items => {
  const roles = new Map(PRESET.map(role => [rKey(role), role]));
  items.forEach(item => {
    const role = String(item.role || '').trim();
    if (role && !roles.has(rKey(role))) roles.set(rKey(role), role);
  });
  roleChoice.innerHTML = `<option value="">পদ বাছুন</option>${[...roles.values()].map(role => `<option value="${esc(role)}">${esc(rLabel(role))}</option>`).join('')}<option value="__custom__">অন্যান্য পদ লিখুন</option>`;
  syncCustomSelect(roleChoice);
};
function chipsHTML(items) { // পদ বাছাইয়ের ড্রপডাউন
  items = items.filter(catOk);
  const m = new Map(); items.forEach(x => { const k = rKey(x.role), e = m.get(k) || { label: rLabel(x.role), role: x.role, n: 0 }; e.n++; m.set(k, e); });
  if (roleSel !== 'all' && !m.has(roleSel)) roleSel = 'all';
  if (m.size < 2) return '';
  const o = (k, l, n) => `<option value="${esc(k)}" ${roleSel === k ? 'selected' : ''}>${esc(l)} (${bnNum(n)})</option>`;
  return `<select aria-label="পদ বাছুন">${o('all', 'সব পদ', items.length)}${[...m].sort((a, b) => roleRank(a[1].role) - roleRank(b[1].role) || a[1].label.localeCompare(b[1].label, 'bn')).map(([k, e]) => o(k, e.label, e.n)).join('')}</select>`;
}

const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2400); };
async function api(url, method = 'GET', body) {
  const r = await fetch('/manager/api' + url, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (localStorage.token || '') }, body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && !url.startsWith('/auth/login')) { logout(); throw new Error('আপনার সেশনের মেয়াদ শেষ হয়েছে। আবার প্রবেশ করুন।'); }
  if (!r.ok) throw new Error(d.error || 'অনুরোধটি সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।');
  return d;
}
const safe = f => async (...a) => { try { await f(...a); } catch (e) { toast(e.message); } };

// ---- কর্মীর ছবি ----
// ছবি না থাকলে নামের প্রথম অক্ষরের গোল; থাকলে ছবি
const avHtml = (src, name, cls = '') => `<div class="av ${cls}" aria-hidden="true">${src ? `<img src="${src}" alt="" decoding="async">` : esc([...String(name || '').trim()][0] || '?')}</div>`;
const av = (id, name, cls) => avHtml(photos[id], name, cls);
async function loadPhotos() { // সবার ছোট ছবি এক অনুরোধে; ব্যর্থ হলে শুধু নামের অক্ষর দেখাবে
  try { const m = await api('/photos/thumbs'); photos = Object.fromEntries(Object.entries(m).map(([id, x]) => [id, 'data:image/jpeg;base64,' + x.d])); } catch { }
}
async function fetchBlob(path, tokenKey) { // <img src> টোকেন পাঠাতে পারে না, তাই fetch করে blob URL বানানো হয়
  const r = await fetch(path, { cache: 'no-cache', headers: { Authorization: 'Bearer ' + (localStorage[tokenKey] || '') } });
  if (!r.ok) throw new Error('ছবি আনা যায়নি');
  return URL.createObjectURL(await r.blob());
}
const revokeFull = () => { if (fullUrl) { URL.revokeObjectURL(fullUrl); fullUrl = null; } };
$('#viewDlg').addEventListener('close', () => { viewId = null; revokeFull(); });
const blobB64 = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => no(new Error('ছবিটি পড়া যায়নি')); r.readAsDataURL(b); });
async function shrinkPhoto(file) { // মাঝখান থেকে বর্গ কেটে ৪০০×৪০০ ও ৯৬×৯৬ JPEG বানায়
  if (!String(file.type).startsWith('image/')) throw new Error('শুধু ছবি বাছুন');
  let img;
  try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { img = await new Promise((ok, no) => { const i = new Image(), u = URL.createObjectURL(file); i.onload = () => { URL.revokeObjectURL(u); ok(i); }; i.onerror = () => no(new Error('ছবিটি পড়া যায়নি')); i.src = u; }); }
  const w = img.width, h = img.height, side = Math.min(w, h), sx = (w - side) / 2, sy = (h - side) / 2;
  const make = async (size, q, max) => {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.fillStyle = '#fff'; x.fillRect(0, 0, size, size);
    x.drawImage(img, sx, sy, side, side, 0, 0, size, size);
    let blob = null;
    for (; q > 0.35; q -= 0.1) { blob = await new Promise(r => c.toBlob(r, 'image/jpeg', q)); if (blob && blob.size <= max) break; }
    if (!blob || blob.size > max) throw new Error('ছবি প্রসেস করা যায়নি, অন্য ছবি দিন');
    return blobB64(blob);
  };
  const out = { full: await make(400, 0.8, 140 * 1024), thumb: await make(96, 0.75, 18 * 1024) };
  if (img.close) img.close();
  return out;
}
function pickPhoto(target) { photoTarget = target; $('#photoIn').click(); }
async function loadPoPhoto() {
  if (poPhotoUrl) { URL.revokeObjectURL(poPhotoUrl); poPhotoUrl = null; }
  if (!poProfile.hasPhoto) return;
  try { poPhotoUrl = await fetchBlob('/manager/api/portal/photo', 'ptoken'); } catch { }
}
const afterPhotoChange = async id => {
  await loadPhotos();
  if ($('#viewDlg').open) openView(id);
  if (curTab === 'staff') renderStaff(); else if (curTab === 'att') renderAtt();
};
$('#photoIn').onchange = safe(async e => {
  const f = e.target.files[0], t = photoTarget; e.target.value = '';
  if (!f || !t) return;
  toast('ছবি তৈরি হচ্ছে…');
  const body = await shrinkPhoto(f);
  if (t.portal) { await portalApi('/photo', 'PUT', body); poProfile.hasPhoto = true; await loadPoPhoto(); renderPoHero(); }
  else { await api(`/staff/${t.id}/photo`, 'PUT', body); await afterPhotoChange(t.id); }
  toast('ছবি সংরক্ষণ হয়েছে');
});
const removePhoto = safe(async id => {
  const s = staff.find(x => x._id === id);
  if (!await askConfirm('ছবি সরাবেন?', `${s ? s.name : 'কর্মী'}-এর ছবি মুছে যাবে।`, 'ছবি সরান')) return;
  await api(`/staff/${id}/photo`, 'DELETE'); await afterPhotoChange(id); toast('ছবি সরানো হয়েছে');
});

// ---- auth ----
function logout() { localStorage.removeItem('token'); location.replace('/?choose'); }
function boot() { $('#portal').hidden = true; $('#login').hidden = true; $('#app').hidden = false; show('staff'); }
$('#loginForm').onsubmit = async e => {
  e.preventDefault();
  const btn = e.target.querySelector('.login-btn');
  btn.disabled = true; btn.textContent = 'অপেক্ষা করুন…'; $('#loginErr').textContent = '';
  try { localStorage.token = (await api('/auth/login', 'POST', { username: $('#user').value, password: $('#pass').value })).token; $('#pass').value = ''; boot(); }
  catch (err) { $('#loginErr').textContent = err.message; }
  finally { btn.disabled = false; btn.textContent = 'প্রবেশ করুন'; }
};
$('#pwToggle').onclick = () => { const p = $('#pass'), show = p.type === 'password'; p.type = show ? 'text' : 'password'; $('#pwToggle').textContent = show ? 'লুকান' : 'দেখান'; };
$$('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());

// ---- tabs ----
function show(tab) {
  curTab = tab; renderCats();
  ['staff', 'att', 'logins'].forEach(t => $('#' + t + 'Toolbar').hidden = t !== tab); // সব পাতায় একই রকম উপরের বার
  $('#pageToolbar').classList.add('sheet-layout');
  $('#app main').classList.toggle('sheet-active', tab === 'att' && attView === 'sheet');
  $$('aside nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab && (!b.dataset.view || b.dataset.view === attView)));
  ['staff', 'att', 'logins'].forEach(id => $('#' + id).hidden = id !== tab);
  ({ staff: loadStaff, att: loadAtt, logins: loadLogins })[tab]();
}
$$('aside nav button').forEach(b => b.onclick = () => {
  if (b.dataset.view) {
    attView = b.dataset.view;
    if (attView === 'day') $('#attMonth').value = today.slice(0, 7);
  }
  show(b.dataset.tab);
});

// ---- বিভাগ (বাংলা / চাইনিজ রেস্টুরেন্ট) ----
function renderCats() { $('#catBar').innerHTML = ['all', ...CATS].map(c => `<button type="button" class="${catSel === c ? 'on' : ''}" data-cat="${c}">${c === 'all' ? 'সব বিভাগ' : c.replace(' রেস্টুরেন্ট', '')}</button>`).join(''); }
function setCat(c) { catSel = c; c === 'all' ? localStorage.removeItem('cat') : localStorage.cat = c; roleSel = 'all'; show(curTab); }
$('#catBar').onclick = e => { const b = e.target.closest('[data-cat]'); if (b) setCat(b.dataset.cat); };

// ---- মাস বাছাই (সব পেজে একই রকম) ----
const shiftYm = (m, n) => { const [Y, M] = m.split('-').map(Number), d = new Date(Y, M - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const monthName = m => new Date(m + '-01T00:00').toLocaleDateString('bn-BD', { month: 'long', year: 'numeric' });
const monthOptions = (sel, min) => { // নতুন মাস আগে; min না দিলে গত ৩ বছর
  let from = min || shiftYm(today.slice(0, 7), -35); if (sel < from) from = sel;
  let html = '';
  for (let m = today.slice(0, 7); m >= from; m = shiftYm(m, -1)) html += `<option value="${m}" ${m === sel ? 'selected' : ''}>${monthName(m)}</option>`;
  return html;
};

// ---- staff ----
const loadStaff = safe(async () => { [staff] = await Promise.all([api('/staff?status=active'), loadPhotos()]); fillRoles(staff); renderStaff(); });
const fmtD = d => {
  if (d == null || !String(d).trim()) return '';
  const date = new Date(d);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('bn-BD', { day: 'numeric', month: 'short', year: 'numeric' });
};
function renderStaff() {
  $('#roleChipsStaff').innerHTML = chipsHTML(staff);
  setupCustomSelect($('#roleChipsStaff select'));
  $('#staffCount').textContent = bnNum(staff.filter(catOk).length);
  const q = $('#q').value.toLowerCase(), list = staff.filter(s => roleOk(s) && `${s.name} ${rLabel(s.role)}`.toLowerCase().includes(q)).sort((x, y) => byRank(x, y) || idNo(x) - idNo(y));
  const stCard = s => {
    const salary = s.salary == null || String(s.salary).trim() === '' ? '-' : `৳ ${money(s.salary)}`;
    const role = s.role && String(s.role).trim() ? rLabel(s.role) : '-';
    const sections = sectionList(s.section), department = sections.length ? sectionText(sections) : '-';
    return `<article class="st-card" data-id="${s._id}" tabindex="0" role="button" aria-label="বিস্তারিত দেখুন: ${esc(s.name)}">
    <header>${av(s._id, s.name)}<div class="nm"><h3>${esc(s.name)}</h3><span class="st-role">${esc(role)}</span><span class="st-dept">${esc(department)}</span></div><span class="chev">›</span></header>
    <div class="st-salary"><span>মাসিক বেতন</span><b>${salary}</b></div></article>`;
  };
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
    const k = bySec ? (roleRank(s.role) < 3 || sections.length > 1 ? ALL_DEPARTMENTS : sections.length === 0 ? HEAD_OFFICE : sections[0]) : rKey(s.role);
    if (!g.has(k)) g.set(k, { label: bySec ? k : rLabel(s.role), items: [] });
    g.get(k).items.push(s);
  });
  if (bySec && g.has(ALL_DEPARTMENTS)) g.get(ALL_DEPARTMENTS).items.sort((a, b) => roleOrder(a.role) - roleOrder(b.role) || idNo(a) - idNo(b));
  $('#staffGrid').innerHTML = !list.length ? `<div class="panel empty" style="padding:2rem;text-align:center">${staff.length ? 'কোনো কর্মী মেলেনি।' : 'এখনো কোনো কর্মী যোগ করা হয়নি। প্রথম কর্মী যোগ করুন।'}</div>`
    : g.size > 1 && (bySec || roleSel === 'all') ? [...g.values()].sort((a, b) => bySec ? ord(a.label) - ord(b.label) : roleRank(a.items[0].role) - roleRank(b.items[0].role) || a.label.localeCompare(b.label, 'bn')).map(x => `<section class="grp"><h4 class="grp-h">${esc(x.label)}<span>${bnNum(x.items.length)}</span></h4><div class="staff-cards">${x.items.map(stCard).join('')}</div></section>`).join('')
      : `<div class="staff-cards">${list.map(stCard).join('')}</div>`;
}
const ICON_X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const ICON_TEL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg>';
const openView = id => {
  const s = staff.find(x => x._id === id); if (!s) return;
  const showValue = (v, format = value => value) => v == null || String(v).trim() === '' ? '<span class="pf-empty">-</span>' : esc(format(v));
  const call = (l, p) => {
    const phone = p == null ? '' : String(p).trim();
    return `<div class="pf-row"><div class="t"><span>${l}</span><b>${showValue(phone)}</b></div>${phone ? `<a class="callbtn2" href="tel:${esc(phone)}" aria-label="কল করুন">${ICON_TEL}</a>` : ''}</div>`;
  };
  const sections = sectionList(s.section);
  $('#viewBody').innerHTML = `<div class="pf-head"><button type="button" class="x abs" data-vclose aria-label="বন্ধ করুন">${ICON_X}</button><div class="pf-photo">${av(s._id, s.name, 'xl')}<div class="pf-photo-acts"><button type="button" class="small" data-photo="${s._id}">${photos[s._id] ? 'ছবি বদলান' : 'ছবি দিন'}</button>${photos[s._id] ? `<button type="button" class="small del" data-photo-rm="${s._id}">ছবি সরান</button>` : ''}</div></div><h3>${showValue(s.name)}</h3><div class="pf-tags"><span class="tag">${showValue(s.role, rLabel)}</span><span class="tag soft">${showValue(sections.length ? sectionText(sections) : '')}</span>${s.age ? `<span class="tag soft">${bnNum(s.age)} বছর</span>` : ''}</div></div>
  <div class="pf-body">
    <div class="pf-pay"><span>মাসিক বেতন</span><b>${showValue(s.salary, value => `৳ ${money(value)}`)}</b></div>
    <div class="pf-two"><div class="pf-box"><span>যোগদান</span><b>${showValue(fmtD(s.joinDate))}</b></div><div class="pf-box"><span>দৈনিক কাজ</span><b>${showValue(s.dutyHour, value => `${bnNum(value)} ঘণ্টা`)}</b></div></div>
    <section><h4>যোগাযোগ</h4>${call('নিজের ফোন', s.phonePersonal)}${call('পরিবারের ফোন', s.phoneFamily)}</section>
    <section><h4>ঠিকানা</h4><div class="addr"><span>বর্তমান</span><p>${showValue(s.presentAddress)}</p></div><div class="addr"><span>স্থায়ী</span><p>${showValue(s.permanentAddress)}</p></div></section>
  </div>
  <div class="pf-foot"><button type="button" class="btn ghost danger" data-rm="${s._id}">কর্মী সরান</button><button type="button" class="btn" data-edit="${s._id}">তথ্য বদলান</button></div>`;
  if (!$('#viewDlg').open) $('#viewDlg').showModal();
  viewId = id;
  if (photos[id]) fetchBlob(`/manager/api/staff/${id}/photo`, 'token').then(u => { // প্রোফাইলে বড় ছবি
    const im = viewId === id && $('#viewBody .av.xl img');
    if (!im) return URL.revokeObjectURL(u);
    revokeFull(); fullUrl = u; im.src = u;
  }).catch(() => { });
};
$('#staffGrid').onclick = e => { const c = e.target.closest('.st-card'); if (c) openView(c.dataset.id); };
$('#staffGrid').onkeydown = e => { if (e.key === 'Enter' && e.target.matches('.st-card')) openView(e.target.dataset.id); };
$('#viewDlg').onclick = e => {
  const t = e.target, d = $('#viewDlg');
  if (t === d || t.closest('[data-vclose]')) return d.close();
  const ph = t.closest('[data-photo]'), pr = t.closest('[data-photo-rm]');
  if (ph) return pickPhoto({ id: ph.dataset.photo });
  if (pr) return removePhoto(pr.dataset.photoRm);
  const ed = t.closest('[data-edit]'), rm = t.closest('[data-rm]');
  if (ed) { d.close(); window.openForm(ed.dataset.edit); }
  if (rm) { d.close(); window.setStatus(rm.dataset.rm, 'archived'); }
};
$('#roleChipsStaff').onchange = e => { roleSel = e.target.value; renderStaff(); };
$('#roleChipsAtt').onchange = e => { roleSel = e.target.value; renderAtt(); };
$('#q').oninput = renderStaff; $('#addBtn').onclick = () => openForm();
window.openForm = id => {
  editId = id || null; const f = $('#form'); f.reset();
  setupCustomSelect(roleChoice);
  $('#dlgTitle').textContent = id ? 'কর্মীর তথ্য বদলান' : 'কর্মী যোগ করুন';
  const s = staff.find(x => x._id === id) || {};
  [...f.elements].forEach(el => {
    if (el.name === 'section' && el.type === 'checkbox') el.checked = sectionList(s.section).includes(el.value);
    else if (el.name === 'storeAccess') el.checked = !!((s.invAccess || []).length || (s.portalAccess || []).includes('mainstock'));
    else if (el.id !== 'customRole' && el.name) el.value = el.name === 'joinDate' ? String(s.joinDate || today).slice(0, 10) : (s[el.name] ?? '');
  });
  const knownRole = [...roleChoice.options].some(option => option.value === s.role);
  roleChoice.value = s.role ? knownRole ? s.role : '__custom__' : '';
  if (!knownRole && s.role) customRole.value = s.role;
  syncCustomRole();
  syncCustomSelect(roleChoice);
  closeAllSelects();
  if (!id) {
    f.elements.trackFrom.value = today.slice(0, 7);
    if (catSel !== 'all') [...f.querySelectorAll('input[name="section"]')].forEach(el => { el.checked = el.value === catSel; });
  } else if (!s.trackFrom) f.elements.trackFrom.value = String(s.joinDate).slice(0, 7);
  $('#dlg').showModal();
};
$('#form').onsubmit = safe(async e => {
  e.preventDefault(); const formData = new FormData(e.target), d = Object.fromEntries(formData);
  d.section = formData.getAll('section');
  d.storeAccess = formData.has('storeAccess');
  d.role = roleChoice.value === '__custom__' ? customRole.value.trim() : roleChoice.value;
  if (!d.role) { toast('পদ বাছুন'); return; }
  ['age', 'dutyHour'].forEach(k => d[k] = d[k] === '' ? null : +d[k]);
  d.salary = d.salary === '' ? 0 : +d.salary; d.openLeave = d.openLeave === '' ? 0 : +d.openLeave; if (!d.trackFrom) delete d.trackFrom;
  await api(editId ? '/staff/' + editId : '/staff', editId ? 'PUT' : 'POST', d); $('#dlg').close(); toast('কর্মীর তথ্য সংরক্ষণ করা হয়েছে'); loadStaff();
});
window.setStatus = safe(async (id, status) => {
  const s = staff.find(x => x._id === id);
  if (status === 'archived' && !confirm(`সক্রিয় কর্মী তালিকা থেকে ${s.name}-কে সরাবেন? পরে আবার ফিরিয়ে আনতে পারবেন।`)) return;
  await api('/staff/' + id, 'PUT', { status }); toast(status === 'active' ? 'কর্মীকে আবার তালিকায় ফিরিয়ে আনা হয়েছে' : 'কর্মীকে সক্রিয় তালিকা থেকে সরানো হয়েছে'); loadStaff();
});

// ---- সরানো কর্মী ফিরিয়ে আনা ----
$('#oldBtn').onclick = safe(async () => {
  const list = await api('/staff?status=archived');
  $('#viewBody').innerHTML = `<div style="padding:18px;min-width:min(420px,80vw)"><h3 style="margin:0 0 12px">সরানো কর্মী (${bnNum(list.length)} জন)</h3><div style="max-height:55vh;overflow-y:scroll;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#888 #eee;padding-right:12px">${list.map(s => `<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;padding:8px 0;border-bottom:1px solid #ddd"><div><b>${esc(s.name)}</b><div>${esc(s.staffId)} · ${esc(rLabel(s.role))}${s.leftDate ? ' · সরানো: ' + esc(s.leftDate) : ''}</div></div><button type="button" class="btn" data-back="${esc(s._id)}">ফিরিয়ে আনুন</button></div>`).join('') || '<p>কোনো সরানো কর্মী নেই</p>'}</div><div style="text-align:right;margin-top:14px"><button type="button" class="btn ghost" data-shut>বন্ধ করুন</button></div></div>`;
  $('#viewBody').querySelectorAll('[data-back]').forEach(b => b.onclick = async () => { b.disabled = true; await window.setStatus(b.dataset.back, 'active'); b.disabled = false; $('#viewDlg').close(); });
  $('#viewBody').querySelector('[data-shut]').onclick = () => $('#viewDlg').close();
  if (!$('#viewDlg').open) $('#viewDlg').showModal();
});

// ---- attendance, leave and salary sheet ----
$('#attMonth').innerHTML = monthOptions(today.slice(0, 7)); $('#attMonth').onchange = () => loadAtt();
const shiftMonth = n => { const [Y, M] = $('#attMonth').value.split('-').map(Number), d = new Date(Y, M - 1 + n, 1), next = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; if (![...$('#attMonth').options].some(o => o.value === next)) return; $('#attMonth').value = next; loadAtt(); };
$('#mPrev').onclick = () => shiftMonth(-1); $('#mNext').onclick = () => shiftMonth(1);
const W = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];
let offSet = new Set(), presentSet = new Set();
const secOf = r => ' · ' + esc(sectionText(r.section));
// ক্যালেন্ডার: শুধু হাজিরা ও ছুটি (কোনো বেতন নেই)
function calCard(r, i) {
  const m = $('#attMonth').value, [Y, M] = m.split('-').map(Number), first = new Date(Y, M - 1, 1).getDay(), join = String(r.joinDate || '').slice(0, 10), left = r.carry;
  let paidOffLeft = Math.max(0, r.used - r.unpaid);
  const days = Array.from({ length: r.days }, (_, k) => {
    const date = `${m}-${pad(k + 1)}`, o = offSet.has(r.id + date), p = presentSet.has(r.id + date);
    const paidOff = o && paidOffLeft > 0;
    if (paidOff) paidOffLeft--;
    const st = date < join ? 'pre' : r.lastDay && date > r.lastDay ? 'fut' : date > today ? 'fut' : o ? (paidOff ? 'paid-off' : 'off') : p ? 'ok' : 'none', lock = st === 'pre' || st === 'fut';
    const tip = { pre: 'যোগদানের আগে', fut: 'সামনের দিন', 'paid-off': 'ছুটি — বেতন কাটা হবে না', off: 'অনুপস্থিত — বেতন কাটা হবে', ok: 'উপস্থিত', none: 'নির্বাচন করা হয়নি' }[st];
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
  const upto = m > cur ? 0 : r.upto;
  return { present: Math.max(0, upto - r.pre - r.used), paid: r.paid != null ? r.paid : Math.max(0, r.days - r.pre - r.unpaid) };
}
function xlRow(r, i, n) {
  const d = attDays(r);
  const inp = (k, l) => `<input class="n" data-k="${k}" type="text" inputmode="decimal" data-calc="num" autocomplete="off" value="${r[k]}" aria-label="${esc(r.name)} — ${l}">`;
  const sections = sectionList(r.section), shortSection = sections.length === 0 ? HEAD_OFFICE : sections.length > 1 ? ALL_DEPARTMENTS : sections[0].replace(' রেস্টুরেন্ট', '');
  return `<tr data-i="${i}"><td class="c seq">${bnNum(n)}</td><td class="nm">${esc(r.name)}</td><td class="role">${esc(rLabel(r.role))}</td><td class="secn"><span class="sec-tag" title="${esc(sectionText(sections))}">${esc(shortSection)}</span></td>
  <td class="num salary-c gs" data-l="মাসিক বেতন">${money(r.salary)}</td><td class="num daily" data-l="দৈনিক বেতন">${bnNum(r.daily, { maximumFractionDigits: 2 })}</td><td class="c att present gs" data-l="মোট উপস্থিতি">${bnNum(d.present)}</td><td class="c att off${r.used ? ' has' : ''}" data-l="মোট ছুটি">${bnNum(r.used)}</td><td class="c cutd-c${r.unpaid ? '' : ' zero'}" data-l="কর্তনের দিন">${r.unpaid ? bnNum(r.unpaid) : '–'}</td><td class="c att paid" data-l="বেতনের দিন">${bnNum(d.paid)}</td><td class="num cut-c gs${r.leaveCut ? '' : ' zero'}" data-l="ছুটি কর্তন">${r.leaveCut ? '− ' + money(r.leaveCut) : '–'}</td>
  <td class="adj gs" data-l="ভাতা">${inp('bonus', 'ভাতা')}</td><td class="adj" data-l="লোন কর্তন">${inp('loan', 'লোন কর্তন')}</td><td class="adj" data-l="অগ্রিম">${inp('advance', 'অগ্রিম প্রদান')}</td>
  <td class="num net" data-l="প্রদেয় বেতন">${money(r.net)}</td><td class="sign print-only"></td>
  <td class="act noprint"><button class="small" onclick="window.slip(${i})"><svg class="receipt-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h12v17l-2.5-1.6-3.5 1.6-3.5-1.6L6 20.5v-17z"></path><path d="M9 8h6M9 12h6M9 16h3"></path></svg><span>বেতনপত্র</span></button></td></tr>`;
}
const visRows = () => payRows.map((r, i) => [r, i]).filter(([r]) => roleOk(r)).sort((x, y) => sheetRank(x[0]) - sheetRank(y[0]) || idNo(x[0]) - idNo(y[0]));
function xlFoot(vis) {
  const S = f => vis.reduce((a, [r]) => a + (+f(r) || 0), 0), K = k => money(S(r => r[k]));
  const cell = (c, l, v) => `<td class="${c}" data-l="${l}">${v}</td>`;
  return `<tr><td colspan="4" class="ttl">সর্বমোট (${bnNum(vis.length)} জন)</td>${cell('num salary-c gs', 'মাসিক বেতন', K('salary'))}${cell('num daily', 'দৈনিক বেতন', bnNum(S(r => r.daily), { maximumFractionDigits: 2 }))}${cell('c days-tot gs', 'মোট উপস্থিতি', '')}${cell('c days-tot', 'মোট ছুটি', '')}${cell('c days-tot', 'কর্তনের দিন', '')}${cell('c days-tot', 'বেতনের দিন', '')}${cell('num cut-c gs', 'ছুটি কর্তন', K('leaveCut'))}${cell('num bonus-c gs', 'ভাতা', K('bonus'))}${cell('num loan-c', 'লোন কর্তন', K('loan'))}${cell('num adv-c', 'অগ্রিম', K('advance'))}${cell('num net', 'প্রদেয় বেতন', K('net'))}<td class="sign print-only"></td><td class="noprint act"></td></tr>`;
}
function xlTable() {
  const vis = visRows();
  if (!vis.length) return '<div class="panel empty" style="padding:2rem">এই মাসে কোনো কর্মীর হিসাব নেই।</div>';
  const rs = 'rowspan="2"', th = (t, c = '', extra = '') => `<th class="${c}" ${extra}>${t}</th>`;
  return `<div class="xl-book"><div class="xl-title"><h3>কর্মকর্তা ও কর্মচারিদের ${monthName($('#attMonth').value)} মাসের বেতন কাঠামোর বিস্তারিত বিবরণ</h3></div>
  <div class="xl-scroll"><table class="xl"><thead><tr>${th('কর্মীর তথ্য', 'grp', 'colspan="4"')}${th('বেতন কাঠামো', 'grp g-pay', 'colspan="2"')}${th('হাজিরা (দিন)', 'grp g-att', 'colspan="4"')}${th('ছুটি কর্তন (৳)', 'g-cut', rs)}${th('সমন্বয় (৳)', 'grp g-add', 'colspan="3"')}${th('প্রদেয় বেতন', 'g-net', rs)}${th('স্বাক্ষর', 'g-misc print-only', rs)}${th('বেতনপত্র', 'g-misc noprint', rs)}</tr>
  <tr>${['ক্রমিক', 'নাম', 'পদবী', 'বিভাগ'].map(h => th(h)).join('')}${th('মাসিক বেতন', 'g-pay')}${th('দৈনিক বেতন', 'g-pay')}${['উপস্থিত', 'ছুটি', 'কর্তনের দিন', 'বেতনের দিন'].map(h => th(h, 'g-att')).join('')}${th('ভাতা (+)', 'g-add')}${th('লোন কর্তন (−)', 'g-cut')}${th('অগ্রিম (−)', 'g-cut')}</tr></thead><tbody>${vis.map(([r, i], k) => xlRow(r, i, k + 1)).join('')}</tbody>
  <tfoot>${xlFoot(vis)}</tfoot></table></div>
  </div>`;
}
const EMPTY = '<div class="panel empty" style="padding:2rem">এই মাসে কোনো কর্মীর হিসাব নেই।</div>';
const calList = () => visRows().map(([r, i]) => calCard(r, i)).join('') || EMPTY;
// তারিখ অনুযায়ী মোট উপস্থিত ও অনুপস্থিত (ক্যালেন্ডার ভিউ; ক্যাটাগরি/পদের ফিল্টার মেনে চলে)
let calSumDate = '';
function calSumHTML() {
  const m = $('#attMonth').value, [Y, M] = m.split('-').map(Number), n = new Date(Y, M, 0).getDate(), first = new Date(Y, M - 1, 1).getDay();
  const list = visRows().map(([r]) => r);
  if (!list.length) return '';
  if (!calSumDate.startsWith(m)) calSumDate = today.startsWith(m) ? today : '';
  const stat = date => {
    let p = 0, a = 0, u = 0; const names = [];
    list.forEach(r => {
      if (date < String(r.joinDate || '').slice(0, 10)) return;
      const k = r.id + date;
      if (offSet.has(k)) { a++; names.push(r.name); } else if (presentSet.has(k)) p++; else u++;
    });
    return { p, a, u, names };
  };
  const cells = Array.from({ length: n }, (_, k) => {
    const date = `${m}-${pad(k + 1)}`, fut = date > today, s = fut ? null : stat(date);
    const marked = s && s.p + s.a > 0;
    const body = fut ? '' : marked
      ? `<span class="p">${bnNum(s.p)}</span><span class="a">${bnNum(s.a)}</span>`
      : '<span class="nil">হাজিরা হয়নি</span>';
    return `<button type="button" class="sd ${fut ? 'fut' : ''} ${(first + k) % 7 === 5 ? 'fri' : ''} ${date === today ? 'today' : ''} ${date === calSumDate ? 'sel' : ''}" data-d="${date}" ${fut ? 'disabled' : ''} aria-label="${date}${s ? `, উপস্থিত ${s.p}, অনুপস্থিত ${s.a}` : ''}"><b>${bnNum(k + 1)}</b>${body}</button>`;
  }).join('');
  let detail = '';
  if (calSumDate) {
    const s = stat(calSumDate), title = new Date(calSumDate + 'T00:00').toLocaleDateString('bn-BD', { weekday: 'long', day: 'numeric', month: 'long' });
    detail = `<div class="sd-detail"><h4>${title}</h4><div class="sd-counts"><span class="count ok">উপস্থিত ${bnNum(s.p)}</span><span class="count off">অনুপস্থিত ${bnNum(s.a)}</span>${s.u ? `<span class="count none">চিহ্নহীন ${bnNum(s.u)}</span>` : ''}</div>${s.names.length ? `<p class="sd-names"><b>অনুপস্থিত:</b> ${s.names.map(esc).join(', ')}</p>` : `<p class="sd-names">${s.p ? 'এই দিনে কেউ অনুপস্থিত নেই।' : 'এই দিনের হাজিরা এখনো দেওয়া হয়নি।'}</p>`}</div>`;
  }
  return `<div class="panel"><div class="sd-head"><h3>তারিখ অনুযায়ী মোট হাজিরা</h3><small><i class="p">●</i> উপস্থিত &nbsp;<i class="a">●</i> অনুপস্থিত</small></div><div class="cal">${W.map((w, k) => `<i class="dow ${k === 5 ? 'wk' : ''}">${w}</i>`).join('')}${'<span></span>'.repeat(first)}${cells}</div>${detail}</div>`;
}
const renderCalSum = () => { $('#calSum').innerHTML = calSumHTML(); };
$('#calSum').onclick = e => {
  const b = e.target.closest('.sd'); if (!b || b.disabled) return;
  calSumDate = calSumDate === b.dataset.d ? '' : b.dataset.d; renderCalSum();
};
const idNo = r => parseInt(String(r.staffId).slice(4)) || 0; // EMP-০০১ ক্রমে = Excel-এর সারির ক্রম
let attLoadId = 0, attLoadedMonth = '';
function attViewTarget() {
  return attView === 'day' ? $('#dayView') : attView === 'cal' ? $('#attGrid') : $('#sheetView');
}
function renderAttLoading() {
  attViewTarget().innerHTML = '<div class="panel empty att-loading" role="status">হাজিরার তথ্য লোড হচ্ছে…</div>';
  applyView();
}
function renderAttError(error) {
  attViewTarget().innerHTML = `<div class="panel empty" role="alert">হাজিরার তথ্য লোড করা যায়নি। ${esc(error.message)}</div>`;
  applyView();
}
const loadAtt = safe(async () => {
  const m = $('#attMonth').value; if (!m) return;
  const requestId = ++attLoadId;
  $('#mNext').disabled = m >= today.slice(0, 7); $('#mPrev').disabled = $('#attMonth').selectedIndex === $('#attMonth').options.length - 1;
  if (attLoadedMonth === m) renderAtt();
  else renderAttLoading();
  const photosTask = attView === 'cal' ? loadPhotos() : null;
  try {
    const [rows, recs] = await Promise.all([api('/payroll?month=' + m), api('/attendance?month=' + m)]);
    if (requestId !== attLoadId || m !== $('#attMonth').value || curTab !== 'att') return;
    payRows = rows.filter(r => r.inMonth);
    offSet = new Set(recs.filter(r => r.status !== 'present').map(r => r.staff + r.date));
    presentSet = new Set(recs.filter(r => r.status === 'present').map(r => r.staff + r.date));
    attLoadedMonth = m;
    fillRoles(payRows); renderAtt();
    if (photosTask) photosTask.then(() => {
      if (requestId === attLoadId && curTab === 'att' && attView === 'cal' && m === $('#attMonth').value) renderAtt();
    });
  } catch (error) {
    if (requestId !== attLoadId || m !== $('#attMonth').value || curTab !== 'att') return;
    if (attLoadedMonth !== m) renderAttError(error);
    throw error;
  }
});
const renderAtt = () => {
  $('#roleChipsAtt').innerHTML = chipsHTML(payRows);
  setupCustomSelect($('#roleChipsAtt select'));
  if (attView === 'cal') { $('#attGrid').innerHTML = calList(); renderCalSum(); }
  if (attView === 'sheet') $('#sheetView').innerHTML = xlTable();
  applyView();
  fitSheet();
  if (isDayView()) renderDay();
};
// বেতনের টেবিল পড়ার উপযোগী রাখে; দরকার হলে ছোট ফন্টের বদলে আড়াআড়ি স্ক্রল দেখায়
let fitW = 0;
function fitSheet() {
  const book = $('#sheetView .xl-book'); if (!book || $('#sheetView').hidden) return;
  const sc = book.querySelector('.xl-scroll'), main = $('#app main'), desk = matchMedia('(min-width: 801px)').matches;
  main.classList.toggle('sheet-fit', desk); // ডেস্কটপে শিট পর্দার উচ্চতায় আঁটে, ভেতরে স্ক্রল
  if (!desk) {
    for (const l of ['', 'xl-t1', 'xl-t1 xl-t2', 'xl-cards']) {
      book.className = 'xl-book ' + l;
      if (l === 'xl-cards' || sc.scrollWidth <= sc.clientWidth + 1) break;
    }
    return;
  }
  book.className = 'xl-book';
  if (sc.scrollWidth > sc.clientWidth + 1) book.classList.add('xl-t1');
}
new ResizeObserver(() => { const w = $('#sheetView').clientWidth; if (w && w !== fitW) { fitW = w; fitSheet(); } }).observe($('#sheetView'));
if (document.fonts) document.fonts.ready.then(fitSheet);
const refreshCard = async el => {
  const i = +el.dataset.i;
  payRows = (await api('/payroll?month=' + $('#attMonth').value)).filter(r => r.inMonth);
  el.outerHTML = calCard(payRows[i], i);
  renderCalSum();
  if (attView === 'sheet') { $('#sheetView').innerHTML = xlTable(); fitSheet(); }
};
// ---- daily attendance: one line per staff, one tap ----
let attView = 'day', saving = false;
const isDayView = () => attView === 'day';
function renderDay() {
  const date = today;
  const list = visRows().map(([r]) => r);
  let present = 0, absent = 0;
  const rows = list.map(r => {
    const pre = date < String(r.joinDate || '').slice(0, 10), off = offSet.has(r.id + date), presentNow = presentSet.has(r.id + date);
    if (!pre) off ? absent++ : presentNow ? present++ : null;
    const btn = (status, label) => {
      const selected = status === 'off' ? off : presentNow;
      return `<button type="button" class="${selected ? (status === 'off' ? 'on off' : 'on ok') : ''}" data-s="${r.id}" data-status="${status}" aria-pressed="${selected}" aria-label="${esc(r.name)} — ${label}${selected ? ', আবার চাপলে চিহ্ন মুছবে' : ''}" title="${selected ? 'আবার চাপলে চিহ্ন মুছে যাবে' : ''}">${label}</button>`;
    };
    return `<li class="roll"><div class="roll-who"><div class="roll-nm"><b>${esc(r.name)}</b><span class="sub">${esc(rLabel(r.role))}${secOf(r)}</span></div></div>${pre ? '<span class="sub">যোগদানের আগে</span>' : `<div class="att-seg">${btn('present', 'উপস্থিত')}${btn('off', 'অনুপস্থিত')}</div>`}</li>`;
  }).join('');
  const title = new Date(date + 'T00:00').toLocaleDateString('bn-BD', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  $('#dayView').innerHTML = !list.length ? '<div class="panel empty" style="padding:2rem">এই মাসে কোনো কর্মীর হিসাব নেই।</div>'
    : `<div class="panel day-panel"><div class="day-head"><div class="day-title"><h3>${title}</h3></div><div class="day-counts"><span class="count ok">উপস্থিত ${bnNum(present)}</span><span class="count off">অনুপস্থিত ${bnNum(absent)}</span></div></div><ul class="rolls">${rows}</ul></div>`;
}
const TITLES = { day: 'দিনের হাজিরা', cal: 'মাসের ক্যালেন্ডার', sheet: 'বেতন শিট' };
function applyView() {
  const V = attView;
  $$('aside nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === 'att' && b.dataset.view === V));
  $('#attTitle').textContent = TITLES[V];
  $('#attTitle').hidden = true; // পাতার শিরোনাম লাগে না
  $('#pageToolbar').classList.add('sheet-layout');
  $('#app main').classList.toggle('sheet-active', curTab === 'att' && V === 'sheet');
  $('#dayView').hidden = V !== 'day'; $('#attGrid').hidden = V !== 'cal'; $('#calSum').hidden = V !== 'cal'; $('#sheetView').hidden = V !== 'sheet';
  $('#attToolbar .monthnav').hidden = V === 'day'; $('#att .legend').hidden = V !== 'cal';
  // print button: desktop-এ শুধু sheet view-এ, mobile-এ সবসময় sheet-এ দেখাবে (CSS override আছে)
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
  const { s, status } = b.dataset; if (!s || !status || saving) return;
  const d = today, k = s + d;
  const wasPresent = presentSet.has(k), wasOff = offSet.has(k);
  const nextStatus = status === 'off' ? (wasOff ? null : 'off') : (wasPresent ? null : 'present');
  if (!nextStatus && !wasPresent && !wasOff) return;
  presentSet.delete(k); offSet.delete(k);
  if (nextStatus) (nextStatus === 'off' ? offSet : presentSet).add(k);
  renderDay();
  saving = true; // দুইবার চাপ পড়লে হাজিরা যেন উল্টে না যায়
  try {
    await api('/attendance', 'PUT', { staff: s, date: d, status: nextStatus });
    attLoadedMonth = '';
    if (curTab === 'att' && !isDayView()) loadAtt();
  } catch (error) {
    presentSet.delete(k); offSet.delete(k);
    if (wasPresent) presentSet.add(k);
    if (wasOff) offSet.add(k);
    if (curTab === 'att' && isDayView()) renderDay();
    else if (curTab === 'att') loadAtt();
    throw error;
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
  const k = s + d, status = c.classList.contains('off') || c.classList.contains('ok') ? (c.classList.contains('off') ? 'present' : 'off') : 'present';
  if (!await confirmPast(r, d, status === 'off')) return;
  await api('/attendance', 'PUT', { staff: s, date: d, status });
  presentSet.delete(k); offSet.delete(k);
  (status === 'off' ? offSet : presentSet).add(k);
  await refreshCard(el);
});
$('#attGrid').onclick = gridClick;
// শুধু বদলানো সারি ও সর্বমোট হালনাগাদ হয়, যাতে স্ক্রল ও কার্সর জায়গায় থাকে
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
  // প্রতিষ্ঠানের নাম ও ঠিকানা (প্রয়োজনে এখানে বদলান)
  const ORG = 'ফুড প্লেস রেস্তোঁরা চাইনিজ ও পার্টি সেন্টার', ADDR = 'প্রধান সড়ক, কোনাপাড়া, পাড়াডগাইর, ডেমরা, ঢাকা-১৩৬২';
  const [Y, M] = $('#attMonth').value.split('-').map(Number), mName = new Date(Y, M - 1, 1).toLocaleDateString('bn-BD', { month: 'long' }), yBn = String(Y).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
  const title = `কর্মকর্তা ও কর্মচারিদের ${mName} মাসের (${yBn}ইং) বেতন কাঠামোর বিস্তারিত বিবরণ${catSel === 'all' ? '' : ' — ' + esc(catSel)}`;
  const S = f => vis.reduce((t, [r]) => t + (+f(r) || 0), 0), K = k => S(r => r[k]);
  const z = v => v ? money(v) : '–';
  const shortSec = r => { const s = sectionList(r.section); return s.length === 0 ? HEAD_OFFICE : s.length > 1 ? ALL_DEPARTMENTS : s[0].replace(' রেস্টুরেন্ট', ''); };
  // কলামের চওড়া মিলিমিটারে (মোট ২৮১ = A4 আড়াআড়ি, দুই পাশে ৮ মিমি বাদ)
  const cols = [10, 40, 35, 16, 17, 19, 12, 9, 12, 12, 14, 10, 15, 18, 21, 21];
  const head = ['ক্রমিক', 'নাম', 'পদবী', 'বিভাগ', 'মাসিক বেতন', 'দৈনিক বেতন', 'উপস্থিত', 'ছুটি', 'কর্তনের দিন', 'বেতনের দিন', 'ভাতা (+)', 'লোন কর্তন (−)', 'অগ্রিম (−)'];
  const headHtml = `<tr><th colspan="4">কর্মীর তথ্য</th><th colspan="2" class="group-start">বেতন কাঠামো</th><th colspan="4" class="group-start">হাজিরা (দিন)</th><th rowspan="2" class="group-start">ছুটি কর্তন (৳)</th><th colspan="3" class="group-start">সমন্বয় (৳)</th><th rowspan="2" class="group-start">প্রদেয় বেতন</th><th rowspan="2">স্বাক্ষর</th></tr><tr>${head.map(t => `<th>${t}</th>`).join('')}</tr>`;
  const hd = `<div class="top"><div class="org">${ORG}</div><div class="addr">${ADDR}</div><h1>${title}</h1></div>`;
  // প্রথম পাতায় শিরোনাম থাকে বলে ১৩ সারি, পরের পাতায় ১৫; শেষ টেবিল পাতায় "সর্বমোট" সারির জায়গা রাখতে পুরো ভরা হলে এক সারি পরের পাতায় যায়
  const chunks = [], pages = [];
  for (let start = 0; start < vis.length;) {
    const max = start ? 15 : 13, left = vis.length - start, n = left === max ? max - 1 : Math.min(left, max);
    chunks.push([start, n]); start += n;
  }
  for (const [start, n] of chunks) {
    const pageRows = vis.slice(start, start + n);
    const body = pageRows.map(([r], i) => {
      const d = attDays(r);
      return `<tr><td class="c">${bnNum(start + i + 1)}</td><td class="nm">${esc(r.name)}</td><td>${esc(rLabel(r.role))}</td><td class="c">${esc(shortSec(r))}</td><td class="n salary-c group-start">${money(r.salary)}</td><td class="n">${bnNum(r.daily, { maximumFractionDigits: 2 })}</td><td class="c att group-start">${bnNum(d.present)}</td><td class="c att">${z(r.used)}</td><td class="c att">${z(r.unpaid)}</td><td class="c att">${bnNum(d.paid)}</td><td class="n adj group-start">${z(r.leaveCut)}</td><td class="n adj group-start">${z(r.bonus)}</td><td class="n adj">${z(r.loan)}</td><td class="n adj">${z(r.advance)}</td><td class="n net group-start">${money(r.net)}</td><td class="sg"></td></tr>`;
    }).join('');
    const isLastPage = start + pageRows.length === vis.length;
    const footer = isLastPage ? `<tfoot><tr><td colspan="4" class="ttl">সর্বমোট (${bnNum(vis.length)} জন)</td><td class="n salary-c group-start">${money(K('salary'))}</td><td class="n">${bnNum(S(r => r.daily), { maximumFractionDigits: 2 })}</td><td class="c att group-start"></td><td class="c att"></td><td class="c att"></td><td class="c att"></td><td class="n adj group-start">${money(K('leaveCut'))}</td><td class="n adj group-start">${money(K('bonus'))}</td><td class="n adj">${money(K('loan'))}</td><td class="n adj">${money(K('advance'))}</td><td class="n net group-start">${money(K('net'))}</td><td></td></tr></tfoot>` : '';
    pages.push(`<section class="sheet${start ? ' page-break' : ''}">${start ? '' : hd}<table class="main"><colgroup>${cols.map(w => `<col style="width:${w}mm">`).join('')}</colgroup><thead>${headHtml}</thead><tbody>${body}</tbody>${footer}</table></section>`);
  }
  // শেষ পাতা: কাগজের ফর্মের মতো মোট হিসাব
  const row = (l, v, u, cls = '') => `<tr class="${cls}"><td class="lb">${l}</td><td class="am">${v}</td><td class="un">${u}</td></tr>`;
  const sum = row('মোট জনসংখ্যা', bnNum(vis.length), 'জন') + row('মোট বেতন', money(K('base')), 'টাকা') + row('ভাতা', money(K('bonus')), 'টাকা')
    + row('মোট বেতন ও ভাতা', money(K('base') + K('bonus')), 'টাকা', 'sub') + row('লোন বাবদ কর্তন', money(K('loan')), 'টাকা') + row('মোট অগ্রীম', money(K('advance')), 'টাকা') + row('প্রদেয় বেতন', money(K('net')), 'টাকা', 'last');
  w.document.write(`<!doctype html><html lang="bn"><head><meta charset="utf-8"><title>বেতন শিট - ${mName} ${yBn}</title>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@400;600;700&display=swap" rel="stylesheet">
<style>
  /* পাতা নম্বর কাগজের নিচের ডান কোণে */
  @page{size:A4 landscape;margin:7mm 8mm;@bottom-right{content:"পাতা " counter(page,bengali) " / " counter(pages,bengali);font:11px 'Noto Sans Bengali','Nirmala UI',sans-serif;color:#000;vertical-align:top}}
  /* সাদা-কালো প্রিন্ট: রঙ নেই, হালকা ধূসর শুধু শিরোনাম, সর্বমোট ও প্রদেয় বেতনে */
  *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  html,body{margin:0}
  body{width:281mm;color:#000;background:#fff;font:13.33px/1.35 'Noto Sans Bengali','Nirmala UI',sans-serif}
  .top{text-align:center;margin:0 0 6mm;padding-top:.2mm}
  .org{font-size:25.33px;font-weight:700;line-height:1.3}
  .addr{font-size:13.33px;line-height:1.35}
  h1{display:inline-block;margin:0;padding:0 3mm;font-size:16px;font-weight:700;line-height:1.4;border-bottom:1.5px solid #000}
  table.main{width:280.6mm;border-collapse:collapse;table-layout:fixed}
  .main th,.main td{border:1px solid #222;padding:0 1mm;vertical-align:middle;overflow-wrap:anywhere}
  .main th{background:#e6e8ec;font-size:12px;line-height:1.2;padding:0 1px;height:9.5mm}
  .main tbody td{height:11.2mm;line-height:1.25}
  .main tfoot td{background:#e6e8ec;font-weight:700;font-size:12px;height:11.2mm;padding:0 1mm;white-space:nowrap}
  thead{display:table-header-group}tfoot{display:table-row-group}tr{break-inside:avoid}
  .c{text-align:center}.n{text-align:right}.nm{font-weight:600}
  .main tbody td.net{background:#f3f4f6;font-weight:700;font-size:14.67px}
  .page-break{break-before:page;page-break-before:always}
  .end{break-before:page;page-break-before:always;break-inside:avoid;padding-top:1mm}
  .sum{width:200mm;margin:0 auto;border-collapse:collapse;table-layout:fixed;font-size:17.33px}
  .sum td{border:1px solid #222;height:13.5mm;padding:0 5mm}
  .sum .lb{width:110mm;text-align:left}.sum .am{width:58mm;text-align:right;font-weight:700;white-space:nowrap}.sum .un{width:32mm;text-align:center}
  .sum .sub td{font-weight:700;background:#e6e8ec}
  .sum .last td{font-weight:700;background:#e6e8ec;font-size:21.33px;height:16mm}
  .signs{display:flex;justify-content:space-between;gap:13mm;margin-top:53mm;padding:0 2mm}
  .signs span{flex:1;border-top:1px solid #000;padding-top:3px;text-align:center;font-weight:600;font-size:13.33px}
</style></head><body>
${pages.join('')}
<section class="end">${hd}<table class="sum">${sum}</table>
<div class="signs">${['চেয়ারম্যান', 'ব্যবস্থাপনা পরিচালক', 'জে.ম্যানেজার', 'ডি.ম্যানেজার', 'হিসাব বিভাগ'].map(t => `<span>${t}</span>`).join('')}</div></section>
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
  body{font:16px 'Noto Sans Bengali', 'Nirmala UI', sans-serif;max-width:520px;margin:2rem auto;padding:0 1rem;color:#161414;}
  h1{margin:0 0 1rem 0;font-size:1.5rem;}
  table{width:100%;border-collapse:collapse;margin-top:1rem}
  td{padding:.6rem 0;border-bottom:1px solid #ebe9e5}
  .t td{font-weight:700;font-size:1.1rem;border-top:2px solid #161414;border-bottom:0;padding-top:1rem;}
</style></head><body>
<h1>বেতনপত্র</h1>
<p><b>${esc(r.name)}</b> &middot; ${esc(rLabel(r.role))}<br>মাস: ${monthName(m)} (${bnNum(r.days)} দিন)</p>
<table>
${line('মাসিক বেতন', money(r.salary))}
${line('দৈনিক বেতন (বেতন ÷ ৩০)', bnNum(r.daily, { minimumFractionDigits: 2, maximumFractionDigits: 2 }))}
${line('মোট উপস্থিতি', bnNum(attDays(r).present) + ' দিন')}
${line('মোট ছুটি', bnNum(r.used) + ' দিন')}
${line('বিনা বেতনের দিন', bnNum(r.unpaid) + ' দিন')}
${line('ছুটি কর্তন', '-' + money(r.leaveCut))}
${line('বেতনের দিন', bnNum(attDays(r).paid) + ' দিন')}
${line('মোট বেতন (দৈনিক × বেতনের দিন)', money(r.base))}
${line('ভাতা', '+' + money(r.bonus))}
${line('লোন কর্তন', '-' + money(r.loan))}
${line('অগ্রিম', '-' + money(r.advance))}
</table>
<table class="t">${line('প্রদেয় বেতন', '৳ ' + money(r.net))}</table>
<p style="margin-top:2rem;font-size:0.9rem;color:#80766b">পরের মাসে জমা থাকবে: ${bnNum(r.carry)} দিন ছুটি</p>
<script>onload = () => document.fonts.ready.then(() => print())<\/script>
</body></html>`);
  w.document.close();
};

// ---------- ম্যানেজার: কর্মীদের আইডি ও PIN ----------
const shortId = r => String(idNo(r)).padStart(3, '0'); // EMP-008 → 008
const loadLogins = safe(async () => { plRows = await api('/logins'); renderLogins(); });
const plList = () => {
  const q = $('#plQ').value.trim().toLowerCase();
  return plRows.filter(r => catOk(r) && `${r.name} ${shortId(r)} ${rLabel(r.role)}`.toLowerCase().includes(q)).sort((x, y) => byRank(x, y) || idNo(x) - idNo(y));
};
function renderLogins() {
  const list = plList(), missing = plRows.filter(r => !r.pin).length;
  $('#plGen').hidden = !missing; $('#plGen').textContent = missing === plRows.length ? 'সবার লগইন তৈরি করুন' : `বাকি ${bnNum(missing)} জনের লগইন তৈরি করুন`;
  $('#plList').innerHTML = list.map(r => `<article class="pl-row${r.pin && !r.enabled ? ' off' : ''}" data-id="${r.id}">
    <div class="pl-who"><b>${esc(r.name)}</b><span>${esc(rLabel(r.role))} · ${esc(sectionText(r.section))}</span></div>
    <div class="pl-code"><span>আইডি</span><b>${shortId(r)}</b></div>
    <div class="pl-code"><span>PIN</span>${r.pin ? `<button type="button" class="pl-pin" aria-label="PIN দেখান বা লুকান">${plOpen.has(String(r.id)) ? r.pin : '••••••'}</button>` : '<b>—</b>'}</div>
    <div class="pl-state">${!r.pin ? '<i>তৈরি হয়নি</i>' : !r.enabled ? '<i class="no">বন্ধ</i>' : r.locked ? '<i class="wait">সাময়িক আটকানো</i>' : '<i class="yes">চালু</i>'}</div>
    <div class="pl-acts">${r.pin ? `<button type="button" class="small" data-act="new">নতুন PIN</button><button type="button" class="small${r.enabled ? ' del' : ''}" data-act="toggle">${r.enabled ? 'বন্ধ করুন' : 'চালু করুন'}</button>` : '<button type="button" class="small" data-act="new">PIN তৈরি করুন</button>'}</div></article>`).join('')
    || '<div class="panel empty" style="padding:2rem">কোনো কর্মী পাওয়া যায়নি।</div>';
}
const savePin = async (id, body, message) => { await api('/logins/' + id, 'PUT', body); toast(message); await loadLogins(); };
$('#plList').onclick = safe(async e => {
  const pin = e.target.closest('.pl-pin');
  if (pin) { // ডট-এ ক্লিক করলে শুধু ওই কর্মীর PIN দেখা/লুকানো
    const id = pin.closest('.pl-row').dataset.id, row = plRows.find(x => String(x.id) === id);
    if (!row) return;
    if (!plOpen.delete(id)) plOpen.add(id);
    pin.textContent = plOpen.has(id) ? row.pin : '••••••';
    return;
  }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const r = plRows.find(x => x.id === b.closest('.pl-row').dataset.id); if (!r) return;
  if (b.dataset.act === 'toggle') return savePin(r.id, { enabled: !r.enabled }, r.enabled ? 'লগইন বন্ধ করা হয়েছে' : 'লগইন চালু করা হয়েছে');
  if (r.pin && !await askConfirm('নতুন PIN বানাবেন?', `${r.name}-এর আগের PIN আর কাজ করবে না।`, 'নতুন PIN বানান')) return;
  await savePin(r.id, { regenerate: true }, 'নতুন PIN তৈরি হয়েছে');
});
$('#plQ').oninput = renderLogins;
$('#plGen').onclick = safe(async () => { const r = await api('/logins/generate', 'POST'); toast(`${bnNum(r.count)} জনের লগইন তৈরি হয়েছে`); await loadLogins(); });
function printLogins(slips) {
  const list = plList().filter(r => r.pin && r.enabled);
  if (!list.length) return toast('প্রিন্ট করার মতো লগইন নেই');
  const w = window.open('', '_blank'); if (!w) return toast('প্রিন্ট করতে পপ-আপ চালু করুন');
  const url = esc(location.origin);
  const body = slips
    ? `<div class="grid">${list.map(r => `<div class="slip"><small>ফুড প্লেস · হাজিরা দেখার লগইন</small><b>${esc(r.name)}</b><p>আইডি: <strong>${shortId(r)}</strong></p><p>PIN: <strong>${r.pin}</strong></p><small>${url}<br>PIN কাউকে বলবেন না</small></div>`).join('')}</div>`
    : `<h1>ফুড প্লেস — কর্মী লগইন (গোপনীয়)</h1><table><thead><tr><th>আইডি</th><th>নাম</th><th>পদবী</th><th>PIN</th></tr></thead><tbody>${list.map(r => `<tr><td>${shortId(r)}</td><td>${esc(r.name)}</td><td>${esc(rLabel(r.role))}</td><td><strong>${r.pin}</strong></td></tr>`).join('')}</tbody></table>`;
  w.document.write(`<!doctype html><html lang="bn"><head><meta charset="utf-8"><title>কর্মী লগইন</title>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@400;600;700&display=swap" rel="stylesheet">
<style>@page{size:A4;margin:10mm}body{margin:0;font:13px/1.45 'Noto Sans Bengali','Nirmala UI',sans-serif;color:#000}
.grid{display:grid;grid-template-columns:repeat(3,1fr)}.slip{border:1px dashed #555;padding:4mm;break-inside:avoid}.slip b{display:block;font-size:15px}.slip p{margin:1px 0}.slip strong{font:700 17px monospace}.slip small{font-size:10px;color:#333}
h1{font-size:18px;text-align:center}table{width:100%;border-collapse:collapse}th,td{border:1px solid #444;padding:4px 8px;text-align:left}tr{break-inside:avoid}td strong{font:700 15px monospace}</style></head>
<body>${body}<script>onload = () => document.fonts.ready.then(() => print())<\/script></body></html>`);
  w.document.close();
}
$('#plSlips').onclick = () => printLogins(true);

// ---------- লগইন পাতা: কর্মী / ম্যানেজার ----------
function authTab(who) {
  $$('.auth-tabs button').forEach(b => b.classList.toggle('on', b.dataset.who === who));
  $('#staffForm').hidden = who !== 'staff'; $('#loginForm').hidden = who !== 'admin';
  localStorage.who = who;
  if (who === 'staff' && localStorage.sid) { $('#sid').value = localStorage.sid; $('#spin').focus(); }
}
$$('.auth-tabs button').forEach(b => b.onclick = () => authTab(b.dataset.who));
$('#spinToggle').onclick = () => { const p = $('#spin'), on = p.type === 'password'; p.type = on ? 'text' : 'password'; $('#spinToggle').textContent = on ? 'লুকান' : 'দেখান'; };
$('#staffForm').onsubmit = async e => {
  e.preventDefault();
  const btn = e.target.querySelector('.login-btn');
  btn.disabled = true; btn.textContent = 'অপেক্ষা করুন…'; $('#staffErr').textContent = '';
  try {
    localStorage.ptoken = (await portalApi('/login', 'POST', { staffId: $('#sid').value, pin: $('#spin').value })).token;
    localStorage.sid = $('#sid').value; $('#spin').value = ''; await openPortal();
  } catch (err) { $('#staffErr').textContent = err.message; }
  finally { btn.disabled = false; btn.textContent = 'প্রবেশ করুন'; }
};

// ---------- কর্মীর পোর্টাল ----------
async function portalApi(url, method = 'GET', body) {
  const r = await fetch('/manager/api/portal' + url, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (localStorage.ptoken || '') }, body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && url !== '/login') { portalOut(); $('#staffErr').textContent = 'আবার প্রবেশ করুন'; }
  if (!r.ok) throw Object.assign(new Error(d.error || 'অনুরোধটি সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।'), { status: r.status, data: d });
  return d;
}
function portalOut() {
  localStorage.removeItem('ptoken'); $('#poInfo').innerHTML = $('#poAtt').innerHTML = ''; $('#poForm').reset(); $('#poDlg').close(); poProfile = {}; if (poPhotoUrl) { URL.revokeObjectURL(poPhotoUrl); poPhotoUrl = null; }
  location.replace('/?choose');
}
$('#poOut').onclick = portalOut;
function renderPoHero() {
  const p = poProfile;
  const val = v => v == null || String(v).trim() === '' ? '<span class="po-empty">-</span>' : esc(v);
  const sections = sectionList(p.section);
  $('#poInfo').innerHTML = `<div class="po-hero">
    <div class="po-hero-top">${avHtml(poPhotoUrl, p.name, 'xl')}<div><h2>${val(p.name)}</h2><p>${val(p.role && String(p.role).trim() ? rLabel(p.role) : '')} · ${val(sections.length ? sectionText(sections) : '')}</p><div class="po-badges"><span>আইডি ${shortId(p)}</span>${p.age ? `<span>বয়স ${bnNum(p.age)} বছর</span>` : ''}</div></div></div>
    <div class="po-hero-acts"><button type="button" class="alt" data-po-photo>${poPhotoUrl ? 'ছবি বদলান' : 'ছবি দিন'}</button><button type="button" data-po-edit>তথ্য বদলান</button></div>
  </div>
  <div class="po-card po-info-card">
    <div class="po-info-head"><h3>আমার তথ্য</h3><button type="button" class="small" data-po-edit>বদলান</button></div>
    <dl class="po-info-list">
      <div><dt>নিজের ফোন</dt><dd>${val(p.phonePersonal)}</dd></div>
      <div><dt>পরিবারের ফোন</dt><dd>${val(p.phoneFamily)}</dd></div>
      <div><dt>বর্তমান ঠিকানা</dt><dd>${val(p.presentAddress)}</dd></div>
      <div><dt>স্থায়ী ঠিকানা</dt><dd>${val(p.permanentAddress)}</dd></div>
    </dl>
  </div>`;
}
async function openPortal() {
  const d = await portalApi('/me'), p = d.profile;
  $('#login').hidden = true; $('#app').hidden = true; $('#portal').hidden = false;
  poProfile = p;
  renderPoHero();
  renderPortalMonth(d);
  loadPoPhoto().then(renderPoHero);
}
function renderPortalMonth(d) {
  const [Y, M] = d.month.split('-').map(Number), first = new Date(Y, M - 1, 1).getDay(), cur = d.today.slice(0, 7);
  const offs = new Map(d.offs.map(o => [o.date, o]));
  const days = Array.from({ length: d.days }, (_, k) => {
    const date = `${d.month}-${pad(k + 1)}`, o = offs.get(date);
    const st = date < d.profile.joinDate ? 'pre' : date > d.today ? 'fut' : o ? 'off' : 'ok';
    const tip = { pre: 'যোগদানের আগে', fut: 'সামনের দিন', off: 'ছুটি / অনুপস্থিত', ok: 'উপস্থিত' }[st];
    return `<span class="day ${st}${date === d.today ? ' today' : ''}" aria-label="${bnNum(k + 1)} তারিখ, ${tip}">${bnNum(k + 1)}</span>`;
  }).join('');
  const stat = (label, value, cls) => `<div class="${cls}"><span>${label}</span><b>${bnNum(value)}<small> দিন</small></b></div>`;
  // বেতনের হিসাব
  const y = d.pay, tk = v => '৳ ' + money(v), row = (l, v, c = '') => `<div class="${c}"><dt>${l}</dt><dd>${v}</dd></div>`;
  const payHtml = !y ? '' : `<div class="po-card po-pay">
    <h3>আমার বেতন — ${monthName(d.month)}</h3>
    <p class="po-cut ${d.unpaid ? 'has' : ''}">${d.unpaid ? `অতিরিক্ত ছুটি <b>${bnNum(d.unpaid)} দিন</b> — বেতন থেকে কাটা যাবে <b>${tk(y.leaveCut)}</b>` : 'অতিরিক্ত ছুটি নেই, ছুটির জন্য কোনো বেতন কাটা যাবে না।'}</p>
    <dl>
      ${row('মাসিক বেতন', tk(y.salary))}
      ${row('দৈনিক বেতন', '৳ ' + bnNum(y.daily, { maximumFractionDigits: 2 }))}
      ${y.adjust ? row(y.upto < d.days ? 'মাসের বাকি দিনের বেতন বাদ (আজ পর্যন্ত হিসাব)' : y.pre ? 'কাজের দিন অনুযায়ী সমন্বয়' : `${bnNum(d.days)} দিনের মাসের সমন্বয়`, (y.adjust > 0 ? '+ ' : '− ') + tk(Math.abs(y.adjust)), y.adjust > 0 ? 'plus' : 'minus') : ''}
      ${row(`অতিরিক্ত ছুটির কর্তন (${bnNum(d.unpaid)} দিন)`, '− ' + tk(y.leaveCut), y.leaveCut ? 'minus' : '')}
      ${row('ভাতা', '+ ' + tk(y.bonus), y.bonus ? 'plus' : '')}
      ${row('লোন কর্তন', '− ' + tk(y.loan), y.loan ? 'minus' : '')}
      ${row('অগ্রিম', '− ' + tk(y.advance), y.advance ? 'minus' : '')}
    </dl>
    <div class="po-net"><span>হাতে পাবেন</span><b>${y.net < 0 ? '− ' : ''}${tk(Math.abs(y.net))}</b></div>
    ${d.month === cur ? '<p class="po-note">মাস এখনো শেষ হয়নি, তাই হিসাব বদলাতে পারে।</p>' : ''}
  </div>`;
  $('#poAtt').innerHTML = `<div class="po-card">
    <div class="mpick po-month"><button type="button" class="mn" data-m="${shiftYm(d.month, -1)}" ${d.month <= d.start ? 'disabled' : ''} aria-label="আগের মাস">‹</button><select aria-label="মাস বাছুন">${monthOptions(d.month, d.start < cur ? d.start : cur)}</select><button type="button" class="mn" data-m="${shiftYm(d.month, 1)}" ${d.month >= cur ? 'disabled' : ''} aria-label="পরের মাস">›</button></div>
    ${d.inMonth ? `<div class="po-stats">${stat('এ মাসে ছুটি', d.used, d.used ? 'bad' : '')}${stat('জমা ছুটি', d.carry, 'good')}${stat('অতিরিক্ত ছুটি', d.unpaid, d.unpaid ? 'warn' : '')}</div>
    <div class="cal">${W.map((w, k) => `<i class="dow ${k === 5 ? 'wk' : ''}">${w}</i>`).join('')}${'<span></span>'.repeat(first)}${days}</div>
    <div class="legend"><span><i class="legend-dot present"></i>উপস্থিত</span><span><i class="legend-dot off"></i>ছুটি</span>${d.profile.joinDate > `${d.month}-01` ? '<span><i class="legend-dot pre"></i>যোগদানের আগে</span>' : ''}<span><i class="legend-dot fut"></i>সামনের দিন</span></div>
    ${d.offs.some(o => o.approx) ? '<p class="po-note">পুরনো হিসাব থেকে তোলা কিছু ছুটির তারিখ আনুমানিক। দিনের সংখ্যা মিলিয়ে দেখুন।</p>' : ''}
    <p class="po-note">মাসে ২ দিন ছুটি বেতনসহ।</p>` : '<p class="po-note">এই মাসের হিসাব এখনো শুরু হয়নি।</p>'}
  </div>${payHtml}`;
}
$('#poAtt').onchange = safe(async e => { if (e.target.matches('.po-month select')) renderPortalMonth(await portalApi('/me?month=' + e.target.value)); });
$('#poAtt').onclick = safe(async e => { const b = e.target.closest('[data-m]'); if (b && !b.disabled) renderPortalMonth(await portalApi('/me?month=' + b.dataset.m)); });
async function downloadMyIdCard(btn) { // কর্মী নিজের আইডি কার্ড (সামনে + পেছনে) PDF হিসেবে নামায়
  const label = btn.querySelector('span'), old = label.textContent;
  btn.disabled = true; label.textContent = 'কার্ড তৈরি হচ্ছে…';
  try {
    if (!window.printMyIdCard) throw new Error('পেজটি রিফ্রেশ করে আবার চেষ্টা করুন');
    const link = location.origin + (await portalApi('/idcard-link')).path;
    await window.printMyIdCard(poProfile, poPhotoUrl, link);
  } catch (err) { toast(err.message || 'আইডি কার্ড তৈরি করা যায়নি'); }
  finally { btn.disabled = false; label.textContent = old; }
}
$('#poInfo').onclick = e => {
  const idc = e.target.closest('[data-po-idcard]'); if (idc) return downloadMyIdCard(idc);
  if (e.target.closest('[data-po-photo]')) return pickPhoto({ portal: true });
  if (!e.target.closest('[data-po-edit]')) return;
  [...$('#poForm').elements].forEach(el => { if (el.name) el.value = poProfile[el.name] || ''; });
  { const jd = $('#poForm').elements.joinDate; if (jd) jd.max = new Date(Date.now() + 6 * 36e5).toISOString().slice(0, 10); }
  $('#poDlg').showModal();
};
$('#poCancel').onclick = () => $('#poDlg').close();
$('#poForm').onsubmit = safe(async e => {
  e.preventDefault(); const data = Object.fromEntries(new FormData(e.target));
  await portalApi('/profile', 'PUT', data); Object.assign(poProfile, data, { age: Number(data.age.replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d))) || '' }); renderPoHero(); $('#poDlg').close(); toast('আপনার তথ্য সংরক্ষণ হয়েছে');
  try { const d = await portalApi('/me'); poProfile = d.profile; renderPoHero(); renderPortalMonth(d); } catch { } // যোগদানের তারিখ বদলালে বেতন/ক্যালেন্ডার নতুন করে আসে
});

// ম্যানেজারের বের হওয়ার বোতাম: ভুলে চাপ পড়লে যেন বের না হয়ে যায়
$$('[data-logout]').forEach(b => b.onclick = async () => {
  if (await askConfirm('বের হবেন?', 'আবার ঢুকতে ব্যবহারকারীর নাম ও পাসওয়ার্ড লাগবে।', 'বের হন')) logout();
});

// Expose functions for inline onclick
window.$ = $;
window.logout = logout;

// নেট বা সার্ভারের সমস্যায় লগইন মুছবে না; শুধু সার্ভার 401 দিলে portalApi নিজেই বের করে দেয়
async function startPortal() {
  try { await openPortal(); }
  catch (err) {
    if (err.status === 401 || !localStorage.ptoken) return;
    $('#login').hidden = true; $('#portal').hidden = false;
    $('#poAtt').innerHTML = '<div class="po-card"><p class="po-note">সার্ভারের সঙ্গে সংযোগ হচ্ছে না। আপনার লগইন সংরক্ষিত আছে।</p><button type="button" class="btn" onclick="location.reload()">আবার চেষ্টা করুন</button></div>';
  }
}

// ---- start app ----
if (location.pathname.startsWith('/staff')) {
  if (localStorage.ptoken) setTimeout(startPortal, 0); // অফলাইন সাপোর্ট তৈরি হওয়ার পর চালু হবে
  else location.replace('/?role=staff');
} else {
  if (localStorage.token) boot();
  else location.replace('/?role=manager');
}

// ============================================================
// কর্মী পোর্টাল মোবাইল আপগ্রেড v3 (গ্রিটিংস ব্যানার ও নো-স্ক্রল ফিট)
// ============================================================
let poTab = 'att';

window.setPoTab = function (tab) {
  poTab = tab;
  if ($('#poInfo')) $('#poInfo').hidden = tab !== 'profile';
  if ($('#poAttCard')) $('#poAttCard').hidden = tab !== 'att';
  if ($('#poPayCard')) $('#poPayCard').hidden = tab !== 'pay';

  $$('.po-nav button').forEach(b => b.classList.toggle('on', b.dataset.potab === tab));
};

window.addEventListener('resize', () => {
  if ($('#portal') && !$('#portal').hidden) setPoTab(poTab);
});

function ensurePoNav() {
  if ($('.po-nav')) return;
  const nav = document.createElement('nav');
  nav.className = 'po-nav';
  nav.innerHTML = `
    <button type="button" data-potab="home" class="on">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>
      <span>আমার তথ্য</span>
    </button>
    <button type="button" data-potab="att">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M9 16l2 2 4-4"/></svg>
      <span>হাজিরা</span>
    </button>
    <button type="button" data-potab="pay">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M16 15h2"/></svg>
      <span>আমার বেতন</span>
    </button>
    <button type="button" data-potab="profile">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20v-1a7 7 0 0 1 14 0v1"/></svg>
      <span>প্রোফাইল</span>
    </button>`;
  nav.onclick = e => { const b = e.target.closest('button'); if (b) setPoTab(b.dataset.potab); };
  $('#portal').insertBefore(nav, $('.po-main'));
}

const origPortalOut = portalOut;
portalOut = function () {
  const nav = $('.po-nav'); if (nav) nav.remove();
  origPortalOut();
};

// প্রোফাইল কার্ড: বড় ছবি ও কমপ্যাক্ট তথ্য
// প্রোফাইল কার্ড: প্রিমিয়াম ডিজাইন ও ফ্লোটিং ক্যামেরা ব্যাজ
renderPoHero = function () {
  const p = poProfile;
  const val = (v, ph = 'যুক্ত করা হয়নি') => v == null || String(v).trim() === '' ? `<span class="po-empty">${ph}</span>` : esc(v);
  const sections = sectionList(p.section);

  const fields = [p.hasPhoto, p.bloodGroup, p.phonePersonal, p.phoneFamily, p.presentAddress, p.permanentAddress];
  const filled = fields.filter(Boolean).length;
  const pct = Math.round((filled / fields.length) * 100);

  $('#poInfo').innerHTML = `<div class="po-hero modern-id v2">
    <div class="po-cover">
      <span class="po-id-pill">আইডি ${shortId(p)}</span>
      ${p.age ? `<span class="po-age-pill">${bnNum(p.age)} বছর</span>` : ''}
    </div>
    <div class="po-hero-top">
      <button type="button" class="po-av-wrap" data-po-photo aria-label="ছবি পরিবর্তন করুন">
        ${avHtml(poPhotoUrl, p.name, 'xxl')}
        <span class="po-cam-badge">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
        </span>
      </button>
      <div class="po-hero-meta">
        <h2>${esc(p.name || '-')}</h2>
        <p class="po-role-line">${esc(p.role && String(p.role).trim() ? rLabel(p.role) : '-')} · ${esc(sections.length ? sectionText(sections) : '-')}</p>
      </div>
    </div>
    <div class="po-hero-acts single">
      <button type="button" class="po-edit-main" data-po-edit>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
        <span>ব্যক্তিগত তথ্য বদলান</span>
      </button>
      <button type="button" class="po-edit-main" data-po-idcard>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></svg>
        <span>আইডি কার্ড ডাউনলোড</span>
      </button>
    </div>
  </div>
  
  <div class="po-card po-info-card">
    <div class="po-info-head">
      <h3>আমার তথ্য</h3>
      <span class="po-pct-badge ${pct === 100 ? 'done' : ''}">${bnNum(pct)}% পূর্ণ</span>
    </div>
    <div class="po-info-grid" data-po-edit>
      <div class="po-info-item po-bg-item">
        <i class="po-ic">🩸</i>
        <div><span>রক্তের গ্রুপ</span><b>${val(p.bloodGroup)}</b></div>
      </div>
      <div class="po-info-item">
        <i class="po-ic">🕒</i>
        <div><span>দৈনিক কাজের সময়</span><b>${val(p.dutyHour ? bnNum(p.dutyHour) + ' ঘণ্টা' : '')}</b></div>
      </div>
      <div class="po-info-item">
        <i class="po-ic">📅</i>
        <div><span>যোগদানের তারিখ</span><b>${val(p.joinDate ? fmtD(p.joinDate) : '')}</b></div>
      </div>
      <div class="po-info-item">
        <i class="po-ic">📱</i>
        <div><span>নিজের ফোন</span><b>${val(p.phonePersonal)}</b></div>
      </div>
      <div class="po-info-item">
        <i class="po-ic">☎️</i>
        <div><span>পরিবারের ফোন</span><b>${val(p.phoneFamily)}</b></div>
      </div>
      <div class="po-info-item">
        <i class="po-ic">📍</i>
        <div><span>বর্তমান ঠিকানা</span><b>${val(p.presentAddress)}</b></div>
      </div>
      <div class="po-info-item">
        <i class="po-ic">🏠</i>
        <div><span>স্থায়ী ঠিকানা</span><b>${val(p.permanentAddress)}</b></div>
      </div>
    </div>
  </div>`;
};


const origOpenPortal = openPortal;
openPortal = async function () {
  await origOpenPortal();
  ensurePoNav();
  setPoTab('att');
};

// গ্রিটিংস ব্যানার ডাটা
function getGreetingBanner(name, used, unpaid, isCurMonth) {
  const shortName = String(name || '').replace(/^(মোঃ|মো:|মোহাম্মদ|শ্রী)\s*/i, '').split(' ')[0] || 'বন্ধু';
  const hr = new Date().getHours();
  const timeGreet = hr < 12 ? 'শুভ সকাল' : hr < 17 ? 'শুভ বিকেল' : 'শুভ সন্ধ্যা';

  if (!isCurMonth) {
    return {
      cls: 'theme-indigo',
      title: `${timeGreet}, ${esc(shortName)}!`,
      msg: used === 0 ? 'দারুণ! এই মাসে আপনি কোনো ছুটি নেননি।' : 'এই মাসের হাজিরার বিস্তারিত নিচে দেওয়া হলো।'
    };
  }
  if (unpaid > 0) {
    return {
      cls: 'theme-rose',
      title: `হ্যালো ${esc(shortName)}! ⚠️`,
      msg: `অতিরিক্ত ${bnNum(unpaid)} দিন ছুটি হয়ে গেছে—আর মিস দিয়েন না যেন!`
    };
  }
  if (used === 0) {
    return {
      cls: 'theme-emerald',
      title: `🌟 ${timeGreet}, ${esc(shortName)}!`,
      msg: 'এই মাসে এখনো কোনো ছুটি নেননি, দারুণ চলছে!'
    };
  }
  if (used === 1) {
    return {
      cls: 'theme-teal',
      title: `😊 হ্যালো ${esc(shortName)}!`,
      msg: '১ দিন ছুটি নিয়েছেন, আর ১টি ফ্রি ছুটি বাকি আছে।'
    };
  }
  return {
    cls: 'theme-amber',
    title: `😉 হ্যালো ${esc(shortName)}!`,
    msg: 'এই মাসের ২টি ফ্রি ছুটি শেষ—আর মিস দিয়েন না যেন!'
  };
}

renderPortalMonth = function (d) {
  const [Y, M] = d.month.split('-').map(Number), first = new Date(Y, M - 1, 1).getDay(), cur = d.today.slice(0, 7);
  const offs = new Map(d.offs.map(o => [o.date, o]));
  let paidOffLeft = Math.max(0, d.used - d.unpaid);
  const presents = new Set(d.presents || []); // ম্যানেজার পোর্টালের মতো: হাজিরা দিলে তবেই উপস্থিত
  const days = Array.from({ length: d.days }, (_, k) => {
    const date = `${d.month}-${pad(k + 1)}`, o = offs.get(date);
    const paidOff = o && paidOffLeft > 0;
    if (paidOff) paidOffLeft--;
    const st = date < d.profile.joinDate ? 'pre' : date > d.today ? 'fut' : o ? (paidOff ? 'paid-off' : 'off') : presents.has(date) ? 'ok' : 'none';
    const tip = { pre: 'যোগদানের আগে', fut: 'সামনের দিন', 'paid-off': 'ছুটি — বেতন কাটা হবে না', off: 'অনুপস্থিত — বেতন কাটা হবে', ok: 'উপস্থিত', none: 'হাজিরা নেওয়া হয়নি' }[st];
    return `<span class="day ${st}${date === d.today ? ' today' : ''}" aria-label="${bnNum(k + 1)} তারিখ, ${tip}">${bnNum(k + 1)}</span>`;
  }).join('');

  const stat = (label, value, cls) => `<div class="${cls}"><span>${label}</span><b>${bnNum(value)}<small> দিন</small></b></div>`;
  const y = d.pay, tk = v => '৳ ' + money(v), row = (l, v, c = '') => `<div class="${c}"><dt>${l}</dt><dd>${v}</dd></div>`;
  const isCur = d.month === cur;
  const gb = d.inMonth ? getGreetingBanner(d.profile.name, d.used, d.unpaid, isCur) : null;

  // প্রদেয় বেতন সরিয়ে রঙিন গ্রিটিংস ব্যানার
  const greetBannerHtml = !gb ? '' : `<div class="po-greet-banner ${gb.cls}">
    <b>${gb.title}</b>
    <span>${gb.msg}</span>
  </div>`;

  const payHtml = !y ? '<div id="poPayCard" class="po-card po-full-card"><p class="po-note">এই মাসের বেতনের হিসাব এখনো তৈরি হয়নি।</p></div>' : `<div id="poPayCard" class="po-card po-pay po-full-card">
    <h3>আমার বেতন — ${monthName(d.month)}</h3>
    <p class="po-cut ${d.unpaid ? 'has' : ''}">${d.unpaid ? `অতিরিক্ত ছুটি <b>${bnNum(d.unpaid)} দিন</b> — বেতন থেকে কাটা যাবে <b>${tk(y.leaveCut)}</b>` : 'অতিরিক্ত ছুটি নেই, ছুটির জন্য কোনো বেতন কাটা যাবে না।'}</p>
    <dl class="po-pay-dl">
      ${row('মাসিক বেতন', tk(y.salary))}
      ${row('দৈনিক বেতন', '৳ ' + bnNum(y.daily, { maximumFractionDigits: 2 }))}
      ${y.adjust ? row(y.upto < d.days ? 'মাসের বাকি দিনের বেতন বাদ (আজ পর্যন্ত হিসাব)' : y.pre ? 'কাজের দিন অনুযায়ী সমন্বয়' : `${bnNum(d.days)} দিনের মাসের সমন্বয়`, (y.adjust > 0 ? '+ ' : '− ') + tk(Math.abs(y.adjust)), y.adjust > 0 ? 'plus' : 'minus') : ''}
      ${row(`অতিরিক্ত ছুটির কর্তন (${bnNum(d.unpaid)} দিন)`, '− ' + tk(y.leaveCut), y.leaveCut ? 'minus' : '')}
      ${row('ভাতা', '+ ' + tk(y.bonus), y.bonus ? 'plus' : '')}
      ${row('লোন কর্তন', '− ' + tk(y.loan), y.loan ? 'minus' : '')}
      ${row('অগ্রিম', '− ' + tk(y.advance), y.advance ? 'minus' : '')}
    </dl>
    <div class="po-pay-bottom">
      <div class="po-net"><span>হাতে পাবেন</span><b>${y.net < 0 ? '− ' : ''}${tk(Math.abs(y.net))}</b></div>
      ${isCur ? '<p class="po-note">মাস এখনো শেষ হয়নি, তাই হিসাব বদলাতে পারে।</p>' : ''}
    </div>
  </div>`;

  $('#poAtt').innerHTML = `<div id="poAttCard" class="po-stack">
    ${greetBannerHtml}
    <div class="po-card po-cal-card">
      <div class="mpick po-month"><button type="button" class="mn" data-m="${shiftYm(d.month, -1)}" ${d.month <= d.start ? 'disabled' : ''} aria-label="আগের মাস">‹</button><select aria-label="মাস বাছুন">${monthOptions(d.month, d.start < cur ? d.start : cur)}</select><button type="button" class="mn" data-m="${shiftYm(d.month, 1)}" ${d.month >= cur ? 'disabled' : ''} aria-label="পরের মাস">›</button></div>
      ${d.inMonth ? `<div class="po-stats">${stat('এ মাসে ছুটি', d.used, d.used ? 'bad' : '')}${stat('জমা ছুটি', d.carry, 'good')}${stat('অতিরিক্ত ছুটি', d.unpaid, d.unpaid ? 'warn' : '')}</div>
      <div class="cal">${W.map((w, k) => `<i class="dow ${k === 5 ? 'wk' : ''}">${w}</i>`).join('')}${'<span></span>'.repeat(first)}${days}</div>
      <div class="legend"><span><i class="legend-dot present"></i>উপস্থিত</span><span><i class="legend-dot none"></i>হাজিরা নেওয়া হয়নি</span><span><i class="legend-dot paid-off"></i>ছুটি (বেতন কাটবে না)</span><span><i class="legend-dot off"></i>ছুটি (বেতন কাটবে)</span>${d.profile.joinDate > `${d.month}-01` ? '<span><i class="legend-dot pre"></i>যোগদানের আগে</span>' : ''}<span><i class="legend-dot fut"></i>সামনের দিন</span></div>
      <p class="po-note">মাসে ২ দিন ছুটি বেতনসহ।</p>` : '<p class="po-note">এই মাসের হিসাব এখনো শুরু হয়নি।</p>'}
    </div>
  </div>${payHtml}`;

  setPoTab(poTab);
};

new MutationObserver(() => {
  if ($('#portal') && !$('#portal').hidden) ensurePoNav();
}).observe($('#portal'), { attributes: true, attributeFilter: ['hidden'] });

if (localStorage.ptoken) {
  setTimeout(() => { if (!$('#portal').hidden) { ensurePoNav(); setPoTab('att'); } }, 600);
}

// ============================================================
// অফলাইন মোড ও অটো-সিঙ্ক (Offline Cache + Attendance Queue)
// ============================================================
const OFFLINE_CACHE_KEY = 'kh_offline_cache_v1';
const OFFLINE_QUEUE_KEY = 'kh_offline_queue_v1';

const getOfflineStore = () => {
  try { return JSON.parse(localStorage.getItem(OFFLINE_CACHE_KEY) || '{}'); } catch { return {}; }
};
const setOfflineData = (key, data) => {
  try {
    const store = getOfflineStore();
    store[key] = data;
    localStorage.setItem(OFFLINE_CACHE_KEY, JSON.stringify(store));
  } catch { }
};
const getOfflineData = key => getOfflineStore()[key];

// অফলাইন ব্যানার তৈরি ও নিয়ন্ত্রণ
function updateOnlineBanner() {
  let bar = $('#offlineBar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'offlineBar';
    bar.className = 'offline-bar';
    document.body.prepend(bar);
  }
  const qLen = getQueue().length;
  if (!navigator.onLine) {
    bar.textContent = `📡 ইন্টারনেট নেই — সংরক্ষিত তথ্য দেখাচ্ছে${qLen ? ` (${bnNum(qLen)}টি হাজিরা অপেক্ষমাণ)` : ''}`;
    bar.hidden = false;
  } else if (qLen > 0) {
    bar.textContent = `🔄 ইন্টারনেট ফিরে এসেছে — ${bnNum(qLen)}টি হাজিরা সার্ভারে পাঠানো হচ্ছে...`;
    bar.hidden = false;
  } else {
    bar.hidden = true;
  }
}

// অফলাইন হাজিরা কিউ (Queue)
const getQueue = () => {
  try { return JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || '[]'); } catch { return []; }
};
const saveQueue = q => {
  localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(q));
  updateOnlineBanner();
};

// ম্যানেজার API অফলাইন সাপোর্ট
const origApi = api;
api = async function (url, method = 'GET', body) {
  const cacheKey = 'admin:' + url;
  if (method === 'GET') {
    try {
      const data = await origApi(url, method, body);
      setOfflineData(cacheKey, data);
      return data;
    } catch (err) {
      if (!navigator.onLine || /Failed to fetch|NetworkError/i.test(err.message)) {
        const cached = getOfflineData(cacheKey);
        if (cached !== undefined) return cached;
      }
      throw err;
    }
  }
  // অফলাইনে দিনের হাজিরা সেভ করার সুবিধা
  if (url === '/attendance' && method === 'PUT' && !navigator.onLine) {
    const q = getQueue().filter(x => !(x.staff === body.staff && x.date === body.date));
    q.push(body);
    saveQueue(q);
    toast('অফলাইনে সংরক্ষিত হয়েছে — নেট এলে আপডেট হবে');
    return { off: body.status === 'off', status: body.status };
  }
  if (!navigator.onLine) {
    throw new Error('ইন্টারনেট সংযোগ নেই। এই কাজটি করতে নেট চালু করুন।');
  }
  return origApi(url, method, body);
};

// কর্মী পোর্টাল API অফলাইন সাপোর্ট
const origPortalApi = portalApi;
portalApi = async function (url, method = 'GET', body) {
  const cacheKey = 'portal:' + (localStorage.sid || 'me') + ':' + url;
  if (method === 'GET') {
    try {
      const data = await origPortalApi(url, method, body);
      setOfflineData(cacheKey, data);
      return data;
    } catch (err) {
      if (!navigator.onLine || /Failed to fetch|NetworkError/i.test(err.message)) {
        const cached = getOfflineData(cacheKey);
        if (cached !== undefined) return cached;
      }
      throw err;
    }
  }
  if (!navigator.onLine) {
    throw new Error('ইন্টারনেট সংযোগ নেই। তথ্য পরিবর্তন করতে নেট চালু করুন।');
  }
  return origPortalApi(url, method, body);
};

// নেট ফিরে এলে জমে থাকা হাজিরা অটোমেটিক সার্ভারে পাঠানো
async function syncOfflineQueue() {
  if (!navigator.onLine) return;
  const q = getQueue();
  if (!q.length) return updateOnlineBanner();
  updateOnlineBanner();
  const remaining = [];
  for (const item of q) {
    try {
      await origApi('/attendance', 'PUT', item);
    } catch {
      remaining.push(item);
    }
  }
  saveQueue(remaining);
  if (remaining.length === 0) {
    toast('অফলাইনের সব হাজিরা সার্ভারে সিঙ্ক হয়েছে ✅');
    if (curTab === 'att') loadAtt();
  }
}

window.addEventListener('online', () => { updateOnlineBanner(); syncOfflineQueue(); });
window.addEventListener('offline', updateOnlineBanner);
updateOnlineBanner();
if (navigator.onLine) setTimeout(syncOfflineQueue, 1500);

// ---- PWA install prompt and updates ----
let installEvent = null;
let installedThisSession = false;
const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches
  || window.navigator.standalone === true
  || installedThisSession;

function installDialog() {
  let dialog = $('#installDlg');
  if (dialog) return dialog;
  dialog = document.createElement('dialog');
  dialog.id = 'installDlg';
  dialog.className = 'install-modal';
  dialog.innerHTML = `
    <div class="im-body">
      <button type="button" class="x abs" id="imClose" aria-label="বন্ধ করুন">✕</button>
      <div class="im-badge">ফুড প্লেস অ্যাপ</div>
      <img src="/shared/images/logo.jpg" alt="ফুড প্লেস" class="im-logo">
      <h3>অ্যাপ ডাউনলোড করুন</h3>
      <p>হোম স্ক্রিন থেকে দ্রুত ফুড প্লেস ব্যবহার করুন।</p>
      <div class="im-ios-steps" id="imInstructions" hidden></div>
      <button type="button" class="btn im-main-btn" id="imInstallNow">অ্যাপ ডাউনলোড করুন</button>
      <button type="button" class="im-later" id="imLater">বন্ধ করুন</button>
    </div>
  `;
  document.body.appendChild(dialog);
  const close = () => {
    dialog.close();
  };
  $('#imClose').onclick = close;
  $('#imLater').onclick = close;
  $('#imInstallNow').onclick = async () => {
    if (!installEvent) {
      close();
      return;
    }
    const prompt = installEvent;
    installEvent = null;
    try {
      await prompt.prompt();
      const result = await prompt.userChoice;
      if (result.outcome === 'accepted') dialog.close();
      else $('#imInstallNow').textContent = 'আবার চেষ্টা করুন';
    } catch (error) {
      console.error('App installation prompt failed:', error);
      $('#imInstructions').hidden = false;
      $('#imInstructions').textContent = 'ইনস্টল প্রম্পট চালু করা যায়নি। ব্রাউজারের মেনু থেকে “Install app” বাছুন।';
    }
  };
  return dialog;
}

function syncInstallDialog() {
  const instructions = $('#imInstructions'), button = $('#imInstallNow');
  if (!instructions || !button) return;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  instructions.hidden = !!installEvent;
  if (!installEvent) {
    instructions.innerHTML = ios
      ? '<b>iPhone-এ ইনস্টল:</b><span>Safari-র Share (↑) বোতামে চাপুন, তারপর “Add to Home Screen” বাছুন।</span>'
      : '<b>ইনস্টল করার নিয়ম:</b><span>ব্রাউজারের মেনু (⋮) খুলে “Install app” বা “Add to Home screen” বাছুন।</span>';
  }
  button.textContent = installEvent ? 'অ্যাপ ডাউনলোড করুন' : 'বুঝেছি';
}

function syncAppInstallButtons() {
  document.querySelectorAll('.app-install-btn').forEach(button => { button.hidden = isInstalled(); });
}

function openInstallDialog() {
  if (isInstalled()) return syncAppInstallButtons();
  const dialog = installDialog();
  syncInstallDialog();
  if (!dialog.open) dialog.showModal();
}

document.querySelectorAll('.app-install-btn').forEach(button => { button.onclick = openInstallDialog; });
syncAppInstallButtons();

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installEvent = event;
  syncInstallDialog();
});

window.addEventListener('appinstalled', () => {
  installedThisSession = true;
  installEvent = null;
  syncAppInstallButtons();
  const dialog = $('#installDlg');
  if (dialog) {
    if (dialog.open) dialog.close();
    dialog.remove();
  }
});

async function registerPwaServiceWorker() {
  const rootScope = new URL('/', location.origin).href;
  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(registrations.filter(registration => registration.scope !== rootScope).map(registration => registration.unregister()));
  const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  const activateWaiting = () => { if (registration.waiting) registration.waiting.postMessage({ type: 'SKIP_WAITING' }); };
  activateWaiting();
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    if (!worker) return;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed') activateWaiting();
    });
  });
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => registerPwaServiceWorker().catch(error => {
    console.error('Service worker registration failed:', error);
  }));
}

// ============================================================
// ফোনে কর্মী পোর্টাল v4: স্লাইড, সোয়াইপ, দিনে ট্যাপ, ফিরে এলে নতুন তথ্য
// ============================================================
(function () {
  const portal = $('#portal');
  if (!portal) return;
  const ORDER = ['att', 'pay', 'profile'];
  const isPhone = () => window.innerWidth < 860;
  const paneOf = tab => ({ att: '#poAttCard', pay: '#poPayCard', profile: '#poInfo' })[tab];

  // ১) ট্যাব বদলের সময় যেদিকে যাচ্ছে সেদিক থেকে স্লাইড
  const baseSetPoTab = window.setPoTab;
  window.setPoTab = function (tab) {
    const prev = poTab;
    baseSetPoTab(tab);
    if (prev === tab || !isPhone()) return;
    const pane = $(paneOf(tab));
    if (!pane) return;
    const cls = ORDER.indexOf(tab) > ORDER.indexOf(prev) ? 'po-in-r' : 'po-in-l';
    pane.classList.remove('po-in-r', 'po-in-l');
    void pane.offsetWidth;
    pane.classList.add(cls);
    const main = $('.po-main');
    if (main) main.scrollTop = 0;
  };

  // ২) বাঁ/ডান সোয়াইপে পরের/আগের ট্যাব
  let sx = 0, sy = 0, st = 0, tracking = false;
  const main = $('.po-main');
  if (main) {
    main.addEventListener('touchstart', e => {
      tracking = e.touches.length === 1 && !e.target.closest('select, input, textarea, dialog');
      if (!tracking) return;
      sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now();
    }, { passive: true });
    main.addEventListener('touchend', e => {
      if (!tracking || !isPhone() || $('dialog[open]')) return;
      tracking = false;
      const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      if (Date.now() - st > 600 || Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.8) return;
      const next = ORDER[ORDER.indexOf(poTab) + (dx < 0 ? 1 : -1)];
      if (next) { setPoTab(next); if (navigator.vibrate) navigator.vibrate(6); }
    }, { passive: true });
  }

  // ৩) নিচের বারে চাপলে হালকা কম্পন (যে ফোনে সাপোর্ট করে)
  document.addEventListener('click', e => {
    if (e.target.closest('.po-nav button') && navigator.vibrate) navigator.vibrate(6);
  });

  // ৪) ক্যালেন্ডারের দিনে ট্যাপ করলে ওই দিনের অবস্থা লেখা আসবে
  $('#poAtt').addEventListener('click', e => {
    const day = e.target.closest('.cal .day');
    if (day && day.getAttribute('aria-label')) toast(day.getAttribute('aria-label'));
  });

  // ৫) অ্যাপ আবার খুললে (১ মিনিটের বেশি পরে) নতুন তথ্য নিয়ে আসা
  let shownMonth = null, loadedAt = Date.now();
  const baseRender = renderPortalMonth;
  renderPortalMonth = function (d) { shownMonth = d.month; loadedAt = Date.now(); return baseRender(d); };
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || portal.hidden || !localStorage.ptoken) return;
    if (!navigator.onLine || Date.now() - loadedAt < 60000 || $('dialog[open]')) return;
    try {
      const d = await portalApi('/me' + (shownMonth ? '?month=' + shownMonth : ''));
      poProfile = d.profile; renderPoHero(); renderPortalMonth(d);
    } catch (_) { /* নেট না থাকলে আগের তথ্যই থাকবে */ }
  });
})();

// ============================================================
// কম্পিউটারে হাজিরা · বেতন · প্রোফাইল এক স্ক্রিনে (৩ কলাম); ফোনে আগের মতো ৩টি ট্যাব
// ============================================================
(function () {
  const wide = () => window.innerWidth >= 860;
  const base = window.setPoTab;
  window.setPoTab = function (tab) {
    if (tab === 'home' && !wide()) tab = 'att';
    else if (wide() && (tab === 'att' || tab === 'pay' || tab === 'profile')) tab = 'home';
    base(tab);
    const main = $('.po-main');
    if (main) main.classList.toggle('po-home', tab === 'home');
    if (tab === 'home') ['poInfo', 'poAtt', 'poAttCard', 'poPayCard'].forEach(id => { const el = document.getElementById(id); if (el) el.hidden = false; });
  };
})();
