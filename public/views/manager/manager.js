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
  if (!r.ok) throw Object.assign(new Error(d.error || 'অনুরোধটি সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।'), { code: d.code });
  return d;
}
const safe = f => async (...a) => { try { await f(...a); } catch (e) { toast(e.message); } };

// ---- কর্মীর ছবি ----
// ছবি থাকলে ছবি; না থাকলে পদ অনুযায়ী আইকন, রং বিভাগ অনুযায়ী (বাংলা সবুজ, চাইনিজ লাল, বাকি সোনালি)
const AV_ICONS = {
  office: '<rect x="3" y="7.5" width="18" height="12.5" rx="2"/><path d="M9 7.5V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2.5M3 13h18"/>',
  cashier: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8.5 7h7M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01"/>',
  waiter: '<path d="M3 18h18M5 18a7 7 0 0 1 14 0M12 11V8.5M10 8.5h4"/>',
  tea: '<path d="M5 10h11v4a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 11h1.5a2.5 2.5 0 0 1 0 5H15.5M8.5 7V4.5M12.5 7V4.5"/>',
  cook: '<path d="M7 14a4 4 0 0 1-.5-8A5.5 5.5 0 0 1 17.5 6a4 4 0 0 1-.5 8v6H7zM7 17h10"/>',
  fire: '<path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2.5 1.5-4 2.5-5 .2 1.8 1 2.6 2 3C10 9 10.5 6 12 3z"/>',
  parcel: '<path d="M6 8h12l1 12H5zM9 10V7a3 3 0 0 1 6 0v3"/>',
  person: '<circle cx="12" cy="8" r="3.8"/><path d="M5 20c0-3.9 3.1-6.3 7-6.3s7 2.4 7 6.3"/>'
};
const avSvg = key => `<svg viewBox="0 0 24 24">${AV_ICONS[key]}</svg>`;
const avKind = role => {
  const k = String(role || '').normalize('NFC').replace(/[\u200c\u200d\s._()\-]/g, '').toLowerCase();
  const has = (...w) => w.some(x => k.includes(x.normalize('NFC')));
  if (!k) return 'person';
  if (roleRank(role) < 3 || has('ম্যানেজ', 'ব্যবস্থাপক', 'manager')) return 'office';
  if (has('ক্যাশ', 'cashier')) return 'cashier';
  if (has('ওয়েটার', 'পরিবেশন', 'waiter', 'ক্যাপ্টেন', 'captain')) return 'waiter';
  if (has('চাস্ট', 'চাস্টান', 'চায়ের')) return 'tea';
  if (has('পার্সেল', 'পার্সল', 'parcel')) return 'parcel';
  if (has('গ্রিল', 'গ্রীল', 'grill', 'কাবাব', 'রুটি', 'পরটা', 'পরোটা')) return 'fire';
  if (has('বাবুর্চি', 'রাঁধুনি', 'রাধুনি', 'cook', 'chef', 'কিচেন')) return 'cook';
  return 'person';
};
const avHtml = (src, person, cls = '') => {
  if (src) return `<div class="av ${cls}" aria-hidden="true"><img src="${src}" alt="" decoding="async"></div>`;
  const sections = sectionList(person?.section), tone = sections.length !== 1 ? '' : sections[0] === CATS[0] ? 'av-bn' : 'av-cn';
  return `<div class="av av-none ${tone} ${cls}" aria-hidden="true">${avSvg(avKind(person?.role))}</div>`;
};
const av = (id, person, cls) => avHtml(photos[id], person, cls);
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
async function shrinkPhoto(file) { // পুরো ছবির full এবং মাঝখান থেকে কাটা thumb JPEG বানায়
  if (!String(file.type).startsWith('image/')) throw new Error('শুধু ছবি বাছুন');
  let img;
  try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { img = await new Promise((ok, no) => { const i = new Image(), u = URL.createObjectURL(file); i.onload = () => { URL.revokeObjectURL(u); ok(i); }; i.onerror = () => no(new Error('ছবিটি পড়া যায়নি')); i.src = u; }); }
  const w = img.width, h = img.height, side = Math.min(w, h), sx = (w - side) / 2, sy = (h - side) / 2;
  const make = async (size, q, max, crop) => {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.fillStyle = '#fff'; x.fillRect(0, 0, size, size);
    if (crop) x.drawImage(img, sx, sy, side, side, 0, 0, size, size);
    else {
      const scale = Math.min(size / w, size / h), dw = w * scale, dh = h * scale;
      x.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh);
    }
    let blob = null;
    for (; q > 0.35; q -= 0.1) { blob = await new Promise(r => c.toBlob(r, 'image/jpeg', q)); if (blob && blob.size <= max) break; }
    if (!blob || blob.size > max) throw new Error('ছবি প্রসেস করা যায়নি, অন্য ছবি দিন');
    return blobB64(blob);
  };
  const out = { full: await make(400, 0.8, 140 * 1024, false), thumb: await make(96, 0.75, 18 * 1024, true) };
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
async function boot() {
  $('#portal').hidden = true;
  $('#login').hidden = true;
  $('#app').hidden = true;
  $('#auth-check').hidden = false;
  try {
    const { name, perm, photo, dailyOn } = await api('/auth/me');
    $('#cashierEditPinBtn').hidden = !!perm && perm.logins !== 'edit';
    if (perm || dailyOn === false) limitNav(perm, dailyOn); else show('staff');
    const displayName = String(name || '').trim() || 'Admin';
    $('#meName').textContent = displayName;
    $('#meAv').innerHTML = photo ? `<img src="${photo}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%">` : avSvg('person');
    $('#auth-check').hidden = true;
    $('#app').hidden = false;
  } catch (error) {
    $('#auth-check').hidden = true;
    $('#app').hidden = true;
    $('#login').hidden = false;
    authTab('admin');
    $('#loginErr').textContent = error.message;
  }
}
// অনুমতি নেই এমন মেনু লুকানো (আসল যাচাই সার্ভারে)
function limitNav(perm, dailyOn) {
  const EXTRA = { 'ইনভেন্টরি': 'inventory', 'মূল ভাণ্ডার': 'mainstock' };
  const keyOf = b => b.dataset.tab ? (b.dataset.view === 'sheet' ? 'pay' : b.dataset.tab === 'bsheet' ? 'balance' : b.dataset.tab)
    : EXTRA[Object.keys(EXTRA).find(t => b.textContent.includes(t))];
  const allowed = k => !(k === 'acct' && dailyOn === false) && (!perm || perm[k] === 'view' || perm[k] === 'edit');
  const nav = $('#app aside nav');
  const apply = () => nav.querySelectorAll('button').forEach(b => { const k = keyOf(b); if (k) b.style.display = allowed(k) ? '' : 'none'; });
  apply();
  new MutationObserver(apply).observe(nav, { childList: true });
  const first = [...nav.querySelectorAll('button')].find(b => allowed(keyOf(b)));
  if (first) first.click(); else toast('কোনো অনুমতি দেওয়া নেই');
}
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
  $('#pageToolbar').hidden = tab === 'acct' || tab === 'menu'; // দৈনিক হিসাব ও মেনুর নিজস্ব উপরের বার আছে
  $('#pageToolbar').classList.add('sheet-layout');
  $('#app main').classList.toggle('sheet-active', tab === 'att' && attView === 'sheet');
  $('#app main').classList.toggle('acct-fit', tab === 'acct');
  $$('aside nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab && (!b.dataset.view || b.dataset.view === attView)));
  ['staff', 'att', 'logins', 'acct', 'menu'].forEach(id => $('#' + id).hidden = id !== tab);
  const skel = { staff: '#staffGrid', logins: '#plList' }[tab], skelBox = skel && $(skel);
  if (skelBox && !skelBox.children.length && window.FPSmooth) skelBox.innerHTML = FPSmooth.skeleton('rows');
  window.scrollTo(0, 0);
  ({ staff: loadStaff, att: loadAtt, logins: loadLogins, acct: loadAcct, menu: loadMenu })[tab]();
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
const loadStaff = safe(async () => { if (staff.length) renderStaff();[staff] = await Promise.all([api('/staff?status=active'), loadPhotos()]); fillRoles(staff); renderStaff(); });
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
    <header>${av(s._id, s)}<div class="nm"><h3>${esc(s.name)}</h3><span class="st-role">${esc(role)}</span>${bySec ? '' : `<span class="st-dept">${esc(department)}</span>`}</div></header>
    <div class="st-salary"><span class="st-id">${shortId(s)}</span><span class="st-pay"><small>মাসিক বেতন</small><b>${salary}</b></span></div></article>`;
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
  $('#viewBody').innerHTML = `<div class="pf-head"><button type="button" class="x abs" data-vclose aria-label="বন্ধ করুন">${ICON_X}</button><div class="pf-photo">${av(s._id, s, 'xl')}<div class="pf-photo-acts"><button type="button" class="small" data-photo="${s._id}">${photos[s._id] ? 'ছবি বদলান' : 'ছবি দিন'}</button>${photos[s._id] ? `<button type="button" class="small del" data-photo-rm="${s._id}">ছবি সরান</button>` : ''}</div></div><h3>${showValue(s.name)}</h3><div class="pf-tags"><span class="tag">${showValue(s.role, rLabel)}</span><span class="tag soft">${showValue(sections.length ? sectionText(sections) : '')}</span>${s.age ? `<span class="tag soft">${bnNum(s.age)} বছর</span>` : ''}</div></div>
  <div class="pf-body">
    <div class="pf-pay"><span>মাসিক বেতন</span><b>${showValue(s.salary, value => `৳ ${money(value)}`)}</b></div>
    <div class="pf-two"><div class="pf-box"><span>যোগদান</span><b>${showValue(fmtD(s.joinDate))}</b></div><div class="pf-box"><span>দৈনিক কাজ</span><b>${showValue(s.dutyHour, value => `${bnNum(value)} ঘণ্টা`)}</b></div></div>
    <section><h4>যোগাযোগ</h4>${call('নিজের ফোন', s.phonePersonal)}${call('পরিবারের ফোন', s.phoneFamily)}<div class="pf-row"><div class="t"><span>রক্তের গ্রুপ</span><b>${showValue(s.bloodGroup)}</b></div></div></section>
    <section><h4>ঠিকানা</h4><div class="addr"><span>বর্তমান</span><p>${showValue(s.presentAddress)}</p></div><div class="addr"><span>স্থায়ী</span><p>${showValue(s.permanentAddress)}</p></div></section>
  </div>
  <div class="pf-foot"><button type="button" class="btn ghost danger" data-rm="${s._id}">কর্মী সরান</button><button type="button" class="btn ghost" data-idcard="${s._id}">আইডি কার্ড</button><button type="button" class="btn" data-edit="${s._id}">তথ্য বদলান</button></div>`;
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
  const ic = t.closest('[data-idcard]'); if (ic) window.printIdCard(ic.dataset.idcard);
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
    else if (el.id !== 'customRole' && el.name) el.value = el.name === 'joinDate' ? String(s.joinDate || today).slice(0, 10) : el.name === 'staffId' ? (s.staffId ? String(idNo(s)) : '') : (s[el.name] ?? '');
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
const bnDigit = v => String(v ?? '').replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
function xlRow(r, i, n) {
  const d = attDays(r);
  const inp = (k, l) => `<input class="n" data-k="${k}" type="text" inputmode="decimal" data-calc autocomplete="off" value="${bnDigit(r[k])}" placeholder="০" aria-label="${esc(r.name)} — ${l}">`;
  const sections = sectionList(r.section), shortSection = sections.length === 0 ? HEAD_OFFICE : sections.length > 1 ? ALL_DEPARTMENTS : sections[0].replace(' রেস্টুরেন্ট', '');
  return `<tr data-i="${i}"><td class="c seq">${bnNum(n)}</td><td class="nm">${esc(r.name)}</td><td class="role">${esc(rLabel(r.role))}</td><td class="secn"><span class="sec-tag" title="${esc(sectionText(sections))}">${esc(shortSection)}</span></td>
  <td class="num salary-c gs" data-l="মাসিক বেতন">${money(r.salary)}</td><td class="num daily" data-l="দৈনিক বেতন">${bnNum(r.daily, { maximumFractionDigits: 2 })}</td><td class="c att present gs" data-l="মোট উপস্থিতি">${bnNum(d.present)}</td><td class="c att off${r.used ? ' has' : ''}" data-l="মোট ছুটি">${bnNum(r.used)}</td><td class="c att paid" data-l="বেতনের দিন">${bnNum(d.paid)}</td><td class="num cut-c gs${r.leaveCut ? '' : ' zero'}" data-l="ছুটি কর্তন">${r.leaveCut ? '− ' + money(r.leaveCut) : '–'}</td>
  <td class="adj gs" data-l="ভাতা">${inp('bonus', 'ভাতা')}</td><td class="adj" data-l="লোন কর্তন">${inp('loan', 'লোন কর্তন')}</td><td class="adj" data-l="অগ্রিম">${inp('advance', 'অগ্রিম প্রদান')}</td>
  <td class="num net" data-l="প্রদেয় বেতন">${money(r.net)}</td><td class="sign print-only"></td></tr>`;
}
const visRows = () => payRows.map((r, i) => [r, i]).filter(([r]) => roleOk(r)).sort((x, y) => sheetRank(x[0]) - sheetRank(y[0]) || idNo(x[0]) - idNo(y[0]));
function xlFoot(vis) {
  const S = f => vis.reduce((a, [r]) => a + (+f(r) || 0), 0), K = k => money(S(r => r[k]));
  const cell = (c, l, v) => `<td class="${c}" data-l="${l}">${v}</td>`;
  return `<tr><td colspan="4" class="ttl">সর্বমোট (${bnNum(vis.length)} জন)</td>${cell('num salary-c gs', 'মাসিক বেতন', K('salary'))}${cell('num daily', 'দৈনিক বেতন', bnNum(S(r => r.daily), { maximumFractionDigits: 2 }))}${cell('c days-tot gs', 'মোট উপস্থিতি', '')}${cell('c days-tot', 'মোট ছুটি', '')}${cell('c days-tot', 'বেতনের দিন', '')}${cell('num cut-c gs', 'ছুটি কর্তন', K('leaveCut'))}${cell('num bonus-c gs', 'ভাতা', K('bonus'))}${cell('num loan-c', 'লোন কর্তন', K('loan'))}${cell('num adv-c', 'অগ্রিম', K('advance'))}${cell('num net', 'প্রদেয় বেতন', K('net'))}<td class="sign print-only"></td></tr>`;
}
function xlTable() {
  const vis = visRows();
  if (!vis.length) return '<div class="panel empty" style="padding:2rem">এই মাসে কোনো কর্মীর হিসাব নেই।</div>';
  const rs = 'rowspan="2"', th = (t, c = '', extra = '') => `<th class="${c}" ${extra}>${t}</th>`;
  return `<div class="xl-book"><div class="xl-title"><h3>কর্মকর্তা ও কর্মচারিদের ${monthName($('#attMonth').value)} মাসের বেতন কাঠামোর বিস্তারিত বিবরণ</h3></div>
  <div class="xl-scroll"><table class="xl"><thead><tr>${th('কর্মীর তথ্য', 'grp', 'colspan="4"')}${th('বেতন কাঠামো', 'grp g-pay', 'colspan="2"')}${th('হাজিরা (দিন)', 'grp g-att', 'colspan="3"')}${th('ছুটি কর্তন (৳)', 'g-cut', rs)}${th('সমন্বয় (৳)', 'grp g-add', 'colspan="3"')}${th('প্রদেয় বেতন', 'g-net', rs)}${th('স্বাক্ষর', 'g-misc print-only', rs)}</tr>
  <tr>${['ক্রমিক', 'নাম', 'পদবী', 'বিভাগ'].map(h => th(h)).join('')}${th('মাসিক বেতন', 'g-pay')}${th('দৈনিক বেতন', 'g-pay')}${['উপস্থিত', 'ছুটি', 'বেতনের দিন'].map(h => th(h, 'g-att')).join('')}${th('ভাতা (+)', 'g-add')}${th('লোন কর্তন (−)', 'g-cut')}${th('অগ্রিম (−)', 'g-cut')}</tr></thead><tbody>${vis.map(([r, i], k) => xlRow(r, i, k + 1)).join('')}</tbody>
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
    const [rows, recs] = await Promise.all([
      api('/payroll?month=' + m),
      attView === 'sheet' ? Promise.resolve([]) : api('/attendance?month=' + m)
    ]);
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
// লেখার সাথে সাথেই সংখ্যা বাংলা হয়
$('#sheetView').addEventListener('input', e => {
  const el = e.target;
  if (!el.matches('input.n')) return;
  const at = el.selectionStart;
  el.value = bnDigit(el.value);
  el.setSelectionRange(at, at);
});
// ঘরে ঢুকলেই পুরনো সংখ্যা সিলেক্ট হয়
$('#sheetView').addEventListener('focusin', e => { if (e.target.matches('input.n')) setTimeout(() => e.target.select()); });
$('#sheetView').onchange = safe(async e => {
  if (!e.target.matches('input.n')) return;
  const tr = e.target.closest('tr');
  // ঘরে বাংলা সংখ্যা থাকে, সার্ভারে যায় সাধারণ সংখ্যা
  const v = k => {
    const el = tr.querySelector(`[data-k="${k}"]`), n = FPCalc.value(el.value, true);
    if (!Number.isFinite(n)) { loadAtt(); throw new Error('সংখ্যাটি ঠিক নেই'); }
    el.value = bnDigit(n);
    return String(n);
  };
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
  // কলামের চওড়া (মোট ১০০%): পাতায় ঠিক ধরে, তাই ব্রাউজার ছোট করে না
  const cols = [3.8, 13.5, 11, 6.8, 6.6, 6.6, 4, 3.6, 4.4, 4.4, 5.8, 4.2, 4.8, 6.2, 7.6, 6.7];
  const head = ['ক্রমিক', 'নাম', 'পদবী', 'বিভাগ', 'মাসিক বেতন', 'দৈনিক বেতন', 'উপস্থিত', 'ছুটি', 'কর্তনের দিন', 'বেতনের দিন', 'ভাতা (+)', 'লোন কর্তন (−)', 'অগ্রিম (−)'];
  const headHtml = `<tr><th colspan="4">কর্মীর তথ্য</th><th colspan="2" class="group-start">বেতন কাঠামো</th><th colspan="4" class="group-start">হাজিরা (দিন)</th><th rowspan="2" class="group-start">ছুটি কর্তন (৳)</th><th colspan="3" class="group-start">সমন্বয় (৳)</th><th rowspan="2" class="group-start">প্রদেয় বেতন</th><th rowspan="2">স্বাক্ষর</th></tr><tr>${head.map(t => `<th>${t}</th>`).join('')}</tr>`;
  const hd = `<div class="top"><div class="org">${ORG}</div><div class="addr">${ADDR}</div><h1>${title}</h1></div>`;
  const pageSize = 15, pages = [];
  for (let start = 0; start < vis.length; start += pageSize) {
    const pageRows = vis.slice(start, start + pageSize);
    const body = pageRows.map(([r], i) => {
      const d = attDays(r);
      return `<tr><td class="c">${bnNum(start + i + 1)}</td><td class="nm">${esc(r.name)}</td><td>${esc(rLabel(r.role))}</td><td class="c">${esc(shortSec(r))}</td><td class="n salary-c group-start">${money(r.salary)}</td><td class="n">${bnNum(r.daily, { maximumFractionDigits: 2 })}</td><td class="c att group-start">${bnNum(d.present)}</td><td class="c att">${z(r.used)}</td><td class="c att">${z(r.unpaid)}</td><td class="c att">${bnNum(d.paid)}</td><td class="n adj group-start">${z(r.leaveCut)}</td><td class="n adj group-start">${z(r.bonus)}</td><td class="n adj">${z(r.loan)}</td><td class="n adj">${z(r.advance)}</td><td class="n net group-start">${money(r.net)}</td><td class="sg"></td></tr>`;
    }).join('');
    const isLastPage = start + pageRows.length === vis.length;
    const footer = isLastPage ? `<tfoot><tr><td colspan="4" class="ttl">সর্বমোট (${bnNum(vis.length)} জন)</td><td class="n salary-c group-start">${money(K('salary'))}</td><td class="n">${bnNum(S(r => r.daily), { maximumFractionDigits: 2 })}</td><td class="c att group-start"></td><td class="c att"></td><td class="c att"></td><td class="c att"></td><td class="n adj group-start">${money(K('leaveCut'))}</td><td class="n adj group-start">${money(K('bonus'))}</td><td class="n adj">${money(K('loan'))}</td><td class="n adj">${money(K('advance'))}</td><td class="n net group-start">${money(K('net'))}</td><td></td></tr></tfoot>` : '';
    pages.push(`<section class="sheet${start ? ' page-break' : ''}">${hd}<table class="main"><colgroup>${cols.map(p => `<col style="width:${p}%">`).join('')}</colgroup><thead>${headHtml}</thead><tbody>${body}</tbody>${footer}</table><div class="pg">পাতা ${bnNum(start / pageSize + 1)} / ${bnNum(Math.ceil(vis.length / pageSize) + 1)}</div></section>`);
  }
  // শেষ পাতা: কাগজের ফর্মের মতো মোট হিসাব
  const row = (l, v, u, cls = '') => `<tr class="${cls}"><td class="lb">${l}</td><td class="am">${v}</td><td class="un">${u}</td></tr>`;
  const sum = row('মোট জনসংখ্যা', bnNum(vis.length), 'জন') + row('মোট বেতন', money(K('base')), 'টাকা') + row('ভাতা', money(K('bonus')), 'টাকা')
    + row('মোট বেতন ও ভাতা', money(K('base') + K('bonus')), 'টাকা', 'sub') + row('লোন বাবদ কর্তন', money(K('loan')), 'টাকা') + row('মোট অগ্রীম', money(K('advance')), 'টাকা') + row('প্রদেয় বেতন', money(K('net')), 'টাকা', 'last');
  w.document.write(`<!doctype html><html lang="bn"><head><meta charset="utf-8"><title>বেতন শিট - ${mName} ${yBn}</title>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@400;600;700&display=swap" rel="stylesheet">
<style>
  @page{size:A4 landscape;margin:6mm}
  /* সাদা-কালো প্রিন্টের জন্য: রঙ নেই, স্পষ্ট কালো দাগ, হালকা ধূসর শুধু শিরোনামে */
  *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  html,body{margin:0}
  body{color:#000;background:#fff;font:12.5px/1.35 'Noto Sans Bengali','Nirmala UI',sans-serif}
  .top{text-align:center;margin:0 0 6px}
  .org{font-size:21px;font-weight:700;line-height:1.3}
  .addr{font-size:13px}
  h1{display:inline-block;margin:3px 0 0;padding:0 8px 1px;font-size:15px;font-weight:700;line-height:1.4;border-bottom:1.5px solid #000}
  table.main{width:100%;border-collapse:collapse;table-layout:fixed;border:2px solid #000}
  .main th,.main td{border:1px solid #000;padding:1px 4px;vertical-align:middle;overflow-wrap:anywhere}
  .main th{background:#e4e4e4;font-size:12px;line-height:1.2;padding:3px 2px;height:6.5mm}
  .main tbody td{height:10.1mm;font-size:13px}
  .main .group-start{border-left:2px solid #000}
  .main thead tr:last-child th{border-bottom:2px solid #000}
  .main tfoot td{border-top:3px double #000;background:#e4e4e4;font-weight:700;font-size:12px;height:8mm;padding:1px 2px;white-space:nowrap}
  .pg{margin-top:1mm;text-align:right;font-size:10.5px;line-height:1.2}
  thead{display:table-header-group}tfoot{display:table-row-group}tr{break-inside:avoid}
  .c{text-align:center}.n{text-align:right}.nm{font-weight:600}
  .net{font-weight:700;font-size:14px}
  .page-break{break-before:page;page-break-before:always;padding-top:1.5mm}
  .end{break-before:page;page-break-before:always;break-inside:avoid;padding-top:4mm}
  .sum{width:68%;margin:9mm auto 0;border:2px solid #000;border-collapse:collapse;font-size:17px}
  .sum td{border:1px solid #000;padding:4.5mm 4mm}
  .sum .lb{width:50%;text-align:left;font-weight:500}.sum .am{width:32%;text-align:right;font-weight:700;white-space:nowrap}.sum .un{width:18%;text-align:center}
  .sum .sub td{font-weight:700;background:#e4e4e4;border-top:2px solid #000}
  .sum .last td{font-weight:700;font-size:21px;border-top:3px double #000;border-bottom:3px solid #000}
  .signs{display:flex;justify-content:space-between;gap:12mm;margin-top:26mm}
  .signs span{flex:1;border-top:1px solid #000;padding-top:3px;text-align:center;font-weight:600;font-size:13px}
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
$('#cashierEditPinBtn').onclick = safe(async () => {
  const { configured } = await api('/cashier-edit-pin');
  $('#cashierEditPinStatus').textContent = configured
    ? 'PIN সেট করা আছে। নতুন PIN দিলে আগের PIN বাতিল হবে।'
    : 'এখনো PIN সেট করা হয়নি। এই PIN শুধু ম্যানেজার জানবেন; ক্যাশিয়ার সেভ হওয়া বিল এডিট করার সময় PIN দেবেন।';
  $('#cashierEditPinError').textContent = '';
  $('#cashierEditPinForm').reset();
  $('#cashierEditPinDlg').showModal();
});
$('#cashierEditPinForm').onsubmit = async event => {
  event.preventDefault();
  const pin = $('#cashierEditPin').value, confirmation = $('#cashierEditPinConfirm').value;
  const error = $('#cashierEditPinError');
  error.textContent = '';
  if (pin !== confirmation) { error.textContent = 'দুটি PIN মেলেনি।'; return; }
  try {
    await api('/cashier-edit-pin', 'PUT', { pin });
    $('#cashierEditPinDlg').close();
    event.target.reset();
    toast('বিল এডিট PIN সংরক্ষণ হয়েছে');
  } catch (requestError) {
    error.textContent = requestError.message;
  }
};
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
  if (!r.ok) throw new Error(d.error || 'অনুরোধটি সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।');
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
    <div class="po-hero-top">${avHtml(poPhotoUrl, p, 'xl')}<div><h2>${val(p.name)}</h2><p>${val(p.role && String(p.role).trim() ? rLabel(p.role) : '')} · ${val(sections.length ? sectionText(sections) : '')}</p><div class="po-badges"><span>আইডি ${shortId(p)}</span>${p.age ? `<span>বয়স ${bnNum(p.age)} বছর</span>` : ''}</div></div></div>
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
$('#poInfo').onclick = e => {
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

// ---------- ম্যানেজার: দৈনিক হিসাব শিট (সামনের পাতা, পেছনের পাতা, মাসের তালিকা) ----------
const AC_KEYS = ['breakfast', 'lunch', 'dinner', 'chinese', 'other', 'foundation', 'running', 'party', 'purchase', 'staffCost', 'due', 'dueCollect', 'less', 'stock'];
const AC_AUTO_KEYS = new Set(['breakfast', 'lunch', 'dinner', 'chinese']);
const AC_CHINESE_SLOTS = [
  'সকাল ৬টা – দুপুর ১২টা', 'দুপুর ১২টা – বিকাল ৫টা', 'বিকাল ৫টা – সন্ধ্যা ৬টা', 'সন্ধ্যা ৬টা – রাত ৮টা',
  'রাত ৮টা – রাত ১০টা', 'রাত ১০টা – রাত ১১টা', 'রাত ১১টা – রাত ১২টা', 'ক্লোজিং সেল'
];
const emptyAcCashier = () => ({ slots: { breakfast: {}, lunch: {}, dinner: {}, chinese: {} }, totals: { bangla: 0, chinese: 0, total: 0 }, counts: { bangla: 0, chinese: 0, total: 0 } });
// হিসাবের দিন রাত ৩টায় বদলায়
const acToday = new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
const ac = { date: acToday, view: 'income', data: {}, cashier: emptyAcCashier(), loadedDate: null, saved: false, dirty: false, timer: null, month: acToday.slice(0, 7), monthRows: [] };
let acSaving = null, acLoadId = 0;
const acNum = v => window.FPCalc ? FPCalc.value(v) : Number(String(v ?? '').replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d)).replace(/[,\s৳]/g, '') || 0); // 1400-400 লিখলে ১০০০ (ইনলাইন হিসাব)
const acSum = rows => (rows || []).reduce((a, r) => a + (+r.amount || 0), 0);
// 'স্টাফ বেতন' সারির আসল (base) টাকা সেভ থাকে, পরের দিনও সেটাই আসে; কিন্তু সেদিনের স্টাফ খরচ + বেতন + অগ্রিম থাকলে সারিতে তা বাদ দিয়ে দেখানো হয় (২৭,৫০০ − ৫০০ = ২৭,০০০)
const acIsSalary = (k, r) => k === 'foundation' && !!r && isStaffSalaryRow(r);
const acShownAmt = (k, r) => acIsSalary(k, r) ? Math.max(Math.round(((+r.amount || 0) - acSum(ac.data.staffCost)) * 100) / 100, 0) : (+r.amount || 0);
const acBaseFrom = (k, r, shown) => acIsSalary(k, r) ? Math.round((shown + acSum(ac.data.staffCost)) * 100) / 100 : shown; // ব্যবহারকারীর লেখা (দেখানো) টাকা থেকে আসল টাকা
const acNorm = s => String(s || '').trim().replace(/\s*[-–—]\s*/g, '–').replace(/\s+/g, ' ');
const isChineseSellRow = r => String((r && r.label) || '').trim() === 'চাইনিজ সেল';

function acCashierHit(k, label) {
  if (!AC_AUTO_KEYS.has(k)) return null;
  const map = (ac.cashier && ac.cashier.slots && ac.cashier.slots[k]) || {};
  const nk = acNorm(label);
  for (const [slotLabel, info] of Object.entries(map)) {
    if (acNorm(slotLabel) === nk) return info;
  }
  return null;
}

function acSyncChinese() {
  const chineseRows = ac.data.chinese || [];
  if (!chineseRows.length) return; // পুরনো শিটে চাইনিজ আয় না থাকলে আগের মান অক্ষুণ্ণ থাকবে
  const total = Math.round(acSum(chineseRows) * 100) / 100;
  const other = ac.data.other || (ac.data.other = []);
  let row = other.find(isChineseSellRow);
  if (!row) {
    row = { label: 'চাইনিজ সেল', amount: total, source: '' };
    other.splice(Math.min(1, other.length), 0, row);
  } else {
    row.amount = total;
  }
  const inp = $(`#acBody input[data-k="other"][data-i="${other.indexOf(row)}"][data-f="amount"]`);
  if (inp) { inp.value = total ? acFmt(total) : ''; inp.readOnly = true; }
}

const isStaffSalaryRow = r => {
  const s = String((r && r.label) || '').trim().normalize('NFC');
  return s === 'স্টাফ বেতন'.normalize('NFC') || s === 'Staff Salary';
};
const AC_SHOP_LABELS = ['দৈনিক দোকান ভাড়া', 'মহিলা দৈনিক বেতন - ২ জন', 'Daily Shop Rent', 'Mohila Daily Salary - 2 Person'].map(s => s.normalize('NFC'));
function acClosing(d, t) { // Excel শিটের ডান পাশের সমাপনী হিসাব
  const r2 = n => Math.round(n * 100) / 100;
  const shopRent = r2(acSum((d.foundation || []).filter(r => AC_SHOP_LABELS.includes(String(r.label || '').trim().normalize('NFC')))));
  const management = r2(t.foundation - shopRent), gross = r2(t.totalSell - t.running - t.partyCost);
  const due = r2(acSum(d.due)), dueCollect = r2(acSum(d.dueCollect)), less = r2(acSum(d.less));
  const todayDeposit = r2(management + t.balance), bankDeposit = r2(todayDeposit - due + dueCollect), partyDeposit = r2(t.partyCost + bankDeposit);
  const pct = n => t.totalSell ? r2(n / t.totalSell * 100) : 0;
  return { shopRent, management, gross, totalBuy: r2(t.running + t.partyCost), foundationNoShop: r2(t.foundationRaw - shopRent), due, dueCollect, less, stock: r2(acSum(d.stock)), todayDeposit, bankDeposit, partyDeposit, remain: r2(partyDeposit - less), grossPct: pct(gross), netPct: pct(t.balance) };
}
function acTotals(d) { // সার্ভারের হিসাবের সঙ্গে হুবহু এক
  const breakfast = acSum(d.breakfast), lunch = acSum(d.lunch), dinner = acSum(d.dinner);
  const chineseRows = d.chinese || [], otherRows = d.other || [];
  const chinese = chineseRows.length ? acSum(chineseRows) : acSum(otherRows.filter(isChineseSellRow));
  const other = acSum(otherRows.filter(r => !isChineseSellRow(r))) + chinese;
  const foundationRaw = acSum(d.foundation), running = acSum(d.running), partyCost = acSum(d.party), purchase = acSum(d.purchase), staffCost = acSum(d.staffCost);
  // ফাউন্ডেশনের 'স্টাফ বেতন' থেকে স্টাফ খরচ + বেতন + অগ্রিমের যোগফল বাদ (সার্ভারেও একই নিয়ম)
  const salaryRow = (d.foundation || []).find(isStaffSalaryRow);
  const staffDeduct = salaryRow ? Math.round(Math.min(staffCost, Math.max(+salaryRow.amount || 0, 0)) * 100) / 100 : 0;
  const foundation = Math.round((foundationRaw - staffDeduct) * 100) / 100;
  const otherOnly = acSum(otherRows.filter(r => !isChineseSellRow(r))); // চাইনিজ সেল ওপরে চাইনিজ আয়ে গোনা, তাই এখানে আলাদা
  const bangla = breakfast + lunch + dinner, totalSell = bangla + other, backCost = partyCost + purchase + staffCost, totalCost = backCost + foundation + running;
  const totals = { breakfast, lunch, dinner, bangla, chinese, other, otherOnly, totalSell, foundation, foundationRaw, staffDeduct, running, fr: foundation + running, partyCost, purchase, staffCost, purchaseStaff: purchase + staffCost, frBuy: foundation + running + purchase + staffCost, backCost, totalCost, balance: totalSell - totalCost };
  return { ...totals, ...acClosing(d, totals) };
}

const acDayName = date => new Date(date + 'T00:00').toLocaleDateString('bn-BD', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const acShift = (date, n) => { const d = new Date(date + 'T00:00'); d.setDate(d.getDate() + n); return localDate(d); };
const acStatus = state => {
  const el = $('#acStatus');
  el.className = 'ac-status ' + (state || '');
  const hasCashier = (ac.cashier && ac.cashier.totals && ac.cashier.totals.total > 0);
  el.textContent = {
    saving: 'সংরক্ষণ হচ্ছে…',
    saved: 'সংরক্ষিত ✓',
    draft: hasCashier ? 'ক্যাশিয়ারের বিক্রি অটো বসেছে — পরিবর্তন নিজে সংরক্ষণ হবে' : 'নতুন শিট — কিছু লিখলে নিজে সংরক্ষণ হবে',
    error: 'সংরক্ষণ হয়নি — সংযোগ ফিরলে নিজে আবার চেষ্টা হবে'
  }[state] || '';
};
async function flushAc() { // বদলানো তথ্য সার্ভারে পাঠায়; চলার সময় আবার বদলালে শেষে আবার পাঠায়
  clearTimeout(ac.timer); ac.timer = null;
  if (acSaving) await acSaving.catch(() => { });
  if (!ac.dirty || ac.loadedDate !== ac.date) return;
  const date = ac.date, snap = JSON.stringify(ac.data);
  ac.dirty = false; acStatus('saving');
  acSaving = api('/daily/day/' + date, 'PUT', { ...JSON.parse(snap), rev: ac.rev });
  try {
    const result = await acSaving; ac.rev = result.rev; ac.saved = true; acStatus(ac.dirty ? 'saving' : 'saved');
  }
  catch (e) {
    if (e.code === 'STALE') { ac.dirty = false; setTimeout(loadAcct); throw e; } // অন্যের বদল মুছে না দিয়ে নতুন করে আনা
    ac.dirty = true; acStatus('error'); throw e;
  }
  finally { acSaving = null; }
  if (ac.dirty) return flushAc();
}
const acQueue = () => { ac.dirty = true; acStatus('saving'); clearTimeout(ac.timer); ac.timer = setTimeout(() => flushAc().catch(e => toast(e.message)), 700); };
window.addEventListener('online', () => {
  if (!ac.dirty || ac.loadedDate !== ac.date) return;
  clearTimeout(ac.timer);
  ac.timer = setTimeout(() => flushAc().catch(e => toast(e.message)), 0);
});

// ----- কাগজের ছকের হুবহু শিট -----
const AC_SLOT_EN = {
  breakfast: ['From 06am To 07am', 'From 07am To 08am', 'From 08am To 09am', 'From 09am To 10am', 'From 10am To 11am', 'From 11am To 12pm'],
  lunch: ['From 12pm To 01pm', 'From 01pm To 02pm', 'From 02pm To 03pm', 'From 03pm To 04pm', 'From 04pm To 05pm'],
  dinner: ['From 05pm To 06pm', 'From 06pm To 07pm', 'From 07pm To 08pm', 'From 08pm To 09pm', 'From 09pm To 10pm', 'From 10pm To 11pm', 'From 11pm To 12am', 'Closing Sell'],
  chinese: ['12pm to 1pm', '1pm to 2pm', '2pm to 3pm', '3pm to 4pm', '4pm to 5pm', '5pm to 6pm', '6pm to 7pm', '7pm to 8pm', '8pm to 9pm', '9pm to 10pm', '10pm to 11pm', '11pm to 12am', 'Closing Sell']
};
const AC_SLOT_BN = {
  breakfast: ['সকাল ৬টা – ৭টা', 'সকাল ৭টা – ৮টা', 'সকাল ৮টা – ৯টা', 'সকাল ৯টা – ১০টা', 'সকাল ১০টা – ১১টা', 'সকাল ১১টা – ১২টা'],
  lunch: ['দুপুর ১২টা – ১টা', 'দুপুর ১টা – ২টা', 'দুপুর ২টা – ৩টা', 'বিকাল ৩টা – ৪টা', 'বিকাল ৪টা – ৫টা'],
  dinner: ['সন্ধ্যা ৫টা – ৬টা', 'সন্ধ্যা ৬টা – ৭টা', 'সন্ধ্যা ৭টা – ৮টা', 'রাত ৮টা – ৯টা', 'রাত ৯টা – ১০টা', 'রাত ১০টা – ১১টা', 'রাত ১১টা – ১২টা', 'ক্লোজিং সেল'],
  chinese: AC_CHINESE_SLOTS
};
// সংরক্ষিত বাংলা সারি-নাম শিটে কাগজের ইংরেজি নামে দেখায় (ডাটাবেসের নাম বদলায় না)
const AC_EN = new Map(Object.entries({
  'পার্টি সেল': 'Party Sell', 'চাইনিজ সেল': 'Chinese Sell', 'হল ভাড়া প্রাপ্ত': 'Hall Rent Received', 'অর্ডারি সেল': 'Ordery Sell',
  'স্টাফ বেতন': 'Staff Salary', 'বিদ্যুৎ বিল': 'Electricity Bill', 'ওয়াসা বিল': 'Wasa Bill', 'ভ্যাট বিল': 'Vat Bill', 'স্টাফ হাউজ ভাড়া': 'Staff House Rent', 'ময়লার বিল': 'Garbage Bill', 'ফিল্টার পানির বিল': 'Filter Water Bill', 'হল ভাড়া': 'Hall Rent', 'জেনারেটর রুম বিল': 'Generator Room Bill', 'দৈনিক দোকান ভাড়া': 'Daily Shop Rent', 'মহিলা দৈনিক বেতন - ২ জন': 'Mohila Daily Salary - 2 Person',
  'পলিথিন, ঠোঙ্গা, টিস্যু': 'Polythene, Thongga, Tissue', 'কক ও মোজক (২৫০ মি.)': 'Cock & Mojok (250m)', 'চাইনিজ বাজার': 'Chinese Bazar', 'কাঁচা বাজার': 'Kacha Bazar', 'রিটেইল বাজার': 'Retail Bazar', 'ফলের বাজার': 'Fruits Bazar', 'মিডিয়াম চিংড়ি (৬৫০×২ কেজি)': 'Medium Chingri (650*2 kg)', 'মাছ বাজার': 'Fish Bazar', 'স্টাফ মাছ বাজার': 'Staff Fish Bazar', 'রুটি স্ট্যান্ড চেরি ফ্রুট': 'Ruti Stand Cherry Fruit', 'মার্কিন কাপড় ও ঝাড়ু': 'Markin Cloth & Broom', 'রুটি স্ট্যান্ড বিস্কুট ক্রাম': 'Ruti Stand Biscuit Crum', 'ফটোকপি': 'Photocopy', 'খান ডেকোরেটর': 'Khan Decorator', 'অফিস স্টেশনারি': 'Office Stationery',
  'ডিম (আসাদুল)': 'Egg (Asadul)', 'মুরগি (সালাম)': 'Chicken (Salam)', 'খাসি (লতিফ)': 'Mutton (Lotif)', 'গরু (হারুন মোল্লা)': 'Beef (Harun Mollha)', 'নেহারি (সিদ্দিক)': 'Nehari (Shiddik)', 'পার্সেল বক্স - এস.আর. প্রিন্টিং': 'Parcel Box - S.R. Printing', 'দই (নান্নু)': 'Doi / Yogurt (Nannu)', 'সিলিন্ডার গ্যাস': 'Cylinder Gas', 'কয়লা ১ বস্তা': 'Charcoal / Koyla 1 Sack', 'মিনারেল ওয়াটার': 'Mineral Water', 'বেকিং ও কাস্টার্ড পাউডার': 'Baking & Custard Powder', 'পেপসি ও ডিউ (কেএস)': 'Pepsi & Dew (ks)', 'কাবাব মসলা': 'Kabab Masala', 'ময়দা বস্তা': 'Moyda Sack', 'পাম্প তেল': 'Pump Oil', 'মুদি মাল / গ্রোসারি': 'Modi Mal / Grocery Item'
}).map(([k, v]) => [k.normalize('NFC'), v]));
const acShow = label => AC_EN.get(String(label || '').normalize('NFC')) || label || '';
const AC_BN = new Map([...AC_EN].map(([bn, en]) => [en, bn])); // ইংরেজি নামে সেভ হয়ে থাকলেও বাংলায় দেখায়
const acBn = label => AC_BN.get(String(label || '').trim()) || label || '';
const acFmt = n => Number(n || 0).toLocaleString('bn-BD', { maximumFractionDigits: 2 });
const acBlank = () => ({ label: '', amount: 0, source: '' });
// সময়ের সারিগুলো সবসময় কাগজের ক্রমে থাকে; বাড়তি সারি থাকলে নিচে
function acEnsureSlots(k) {
  const rows = [...(ac.data[k] || [])];
  const fixed = AC_SLOT_BN[k].map(label => {
    const i = rows.findIndex(r => acNorm(r.label) === acNorm(label));
    return i >= 0 ? rows.splice(i, 1)[0] : { label, amount: 0, source: '' };
  });
  ac.data[k] = [...fixed, ...rows];
}

function acCellState(k, r) {
  if (!AC_AUTO_KEYS.has(k) || !r) return { cls: '', title: '' };
  const hit = acCashierHit(k, r.label), cash = hit ? +hit.amount || 0 : 0;
  if (r.source === 'cashier' && r.amount > 0) return { cls: 'auto', title: `ক্যাশিয়ার থেকে অটো · ${hit ? hit.count : 0} বিল` };
  if (r.source === 'manual' && cash > 0 && Math.abs(r.amount - cash) >= 0.01) return { cls: 'diff', title: `ক্যাশিয়ারে বিক্রি ${acFmt(cash)} — ডাবল-ক্লিক করলে বসবে` };
  return { cls: '', title: '' };
}

// একটি অংশের i-তম সারির নাম ও টাকার ঘর (print হলে শুধু লেখা)
function acCells(k, i, print, { fixed = null, bn = false, del = false } = {}) {
  const r = (ac.data[k] || [])[i];
  const chineseAuto = k === 'other' && r && isChineseSellRow(r);
  const label = fixed ?? (bn ? acBn(r && r.label) : acShow(r && r.label));
  const shownAmt = r ? acShownAmt(k, r) : 0, amount = shownAmt ? acFmt(shownAmt) : '';
  const advance = !!r && r.source === 'advance'; // বেতন শিট থেকে আসা অগ্রিম: এখানে বদলানো যায় না
  const readAmt = advance || (chineseAuto && (ac.data.chinese || []).length > 0);
  const state = acCellState(k, r);
  if (print) return `<td class="l">${esc(label)}</td><td class="a">${amount}</td>`;
  const lab = fixed != null || chineseAuto || advance
    ? `<td class="l">${esc(label)}</td>`
    : `<td class="l"><input data-k="${k}" data-i="${i}" data-f="label" value="${esc(label)}" maxlength="120" aria-label="বিবরণ">${del ? `<button type="button" class="ac-del" data-del="${k}" data-i="${i}" aria-label="সারিটি মুছুন" title="সারিটি মুছুন">×</button>` : ''}</td>`;
  return `${lab}<td class="a ${state.cls}" title="${esc(state.title)}"><input data-k="${k}" data-i="${i}" data-f="amount" data-calc value="${amount}" inputmode="decimal" autocomplete="off" aria-label="${esc(label || 'টাকা')}"${readAmt ? ` readonly tabindex="-1" title="${advance ? 'বেতন শিটের অগ্রিম' : 'চাইনিজ শিট থেকে অটো'}"` : ''}></td>`;
}

const AC_EMPTY3 = '<td class="none"></td><td class="none"></td><td class="none"></td>';
const acHead = title => `<th colspan="3" class="band">${title}</th>`;
const acColHead = (a, b, c) => `<th class="sl">${a}</th><th>${b}</th><th class="a">${c}</th>`;
const acTotal = (label, key, cls = '') => `<td class="sl ${cls}"></td><td class="tl ${cls}">${label}</td><td class="a tv ${cls}" data-t="${key}"></td>`;
const acLine = (sl, k, i, print, opt) => `<td class="sl">${sl}</td>${acCells(k, i, print, opt)}`;
const acStar = (label, key) => `<td class="sl">*</td><td class="l">${label}</td><td class="a tv" data-t="${key}"></td>`;
const acZip = (left, right) => Array.from({ length: Math.max(left.length, right.length) }, (_, i) => `<tr>${left[i] || AC_EMPTY3}${right[i] || AC_EMPTY3}</tr>`).join('');
const acTable = (rows, cols) => `<table class="hs-table"><colgroup>${cols.map(w => `<col style="width:${w}%">`).join('')}</colgroup><tbody>${rows}</tbody></table>`;
const acDateText = () => ac.date.split('-').reverse().join('/');
const acWeekday = () => new Date(ac.date + 'T00:00').toLocaleDateString('en-US', { weekday: 'long' });
const acTitle = sub => `<header class="hs-title"><b>Food Place Restora Chinese &amp; Party Center</b><span>Konapara (Pradan Sarak), Demra, Dhaka-1362</span>${sub ? `<strong>${sub}</strong>` : ''}</header>
  <div class="hs-meta"><span>Day : ${acWeekday()}</span><span>Date : ${acDateText()}</span></div>`;

function acFrontSheet(print) {
  const len = k => (ac.data[k] || []).length;
  const left = [acHead('Bangla Income'), acColHead('S/L', 'Income Time', 'Amount')];
  let sl = 0;
  const slots = k => (ac.data[k] || []).forEach((r, i) => {
    const en = AC_SLOT_EN[k][i];
    left.push(acLine(en === 'Closing Sell' ? '' : ++sl, k, i, print, { fixed: en ?? null }));
  });
  slots('breakfast'); left.push(acTotal('Total Breakfast Sell', 'breakfast', 'shade'));
  slots('lunch'); left.push(acTotal('Total Lunch Sell', 'lunch', 'shade'));
  slots('dinner'); left.push(acTotal('Total Dinner Sell', 'dinner', 'shade'), acTotal('Total Sell', 'bangla', 'shade'));
  for (let i = 0; i < len('other') + 1; i++) left.push(acLine(i < len('other') ? '*' : '', 'other', i, print));
  left.push(acTotal('Grand Total Sell', 'totalSell', 'shade grand'), AC_EMPTY3, acHead('Final Statement'),
    acStar('Party Cost / Bill', 'partyCost'), acStar('New Purchase', 'purchase'), acStar('Running + Foundation', 'fr'),
    acStar('Staff Cost + Salary + Advance', 'staffCost'), acStar('Total Sell', 'totalSell'), acStar('Total Cost', 'totalCost'),
    acTotal('Remaining Balance', 'balance', 'shade grand'));

  const right = [acHead('Daily Foundation')];
  const found = Math.max(len('foundation') + 1, 12);
  for (let i = 0; i < found; i++) right.push(acLine(i + 1, 'foundation', i, print));
  right.push(acTotal('Total Amount =', 'foundation', 'shade'), acHead('Running Cost'));
  const run = Math.max(len('running') + 1, left.length - right.length - 2);
  for (let i = 0; i < run; i++) right.push(acLine(i + 1, 'running', i, print));
  right.push(acTotal('Total Amount =', 'running', 'shade'), acTotal('Running + Foundation', 'fr', 'shade grand'));

  return acTitle('') + acTable(acZip(left, right), [5, 28, 15, 5, 33, 14]);
}

function acBackSheet(print) {
  const len = k => (ac.data[k] || []).length;
  const left = [acHead('New Purchase'), acColHead('S/L', 'Description', 'Amount')];
  const buy = Math.max(len('purchase') + 1, 14);
  for (let i = 0; i < buy; i++) left.push(acLine(i + 1, 'purchase', i, print));
  left.push(acTotal('Total Amount', 'purchase', 'shade grand'));

  const right = [acHead('Party Cost / Bill')];
  const party = Math.max(len('party') + 1, 17);
  for (let i = 0; i < party; i++) right.push(acLine(i + 1, 'party', i, print));
  right.push(acTotal('Total Party Cost =', 'partyCost', 'shade grand'), acHead('Staff Name &amp; Designation'), acColHead('S/L', 'Cost + Salary + Advance', 'Taka'));
  const staff = Math.max(len('staffCost') + 1, 12);
  for (let i = 0; i < staff; i++) right.push(acLine(i + 1, 'staffCost', i, print));
  right.push(acTotal('Total Taka', 'staffCost', 'shade grand'));

  return acTitle('') + acTable(acZip(left, right), [5, 28, 15, 5, 33, 14]);
}

// ----- আলাদা আলাদা অংশ: বেতন শিটের মতো ডিজাইন -----
const AC_SEGMENTS = {
  income: {
    title: 'সব বিক্রি — বাংলা + চাইনিজ + অন্যান্য', grid: 4, cards: [
      { k: 'breakfast', name: 'সকালের নাস্তা', slots: AC_SLOT_BN.breakfast },
      { k: 'lunch', name: 'দুপুরের লাঞ্চ', slots: AC_SLOT_BN.lunch },
      { k: 'dinner', name: 'সন্ধ্যা ও রাত', slots: AC_SLOT_BN.dinner },
      { k: 'chinese', name: 'চাইনিজ আয়', slots: AC_SLOT_BN.chinese, lw: 62 },
      { k: 'other', name: 'অন্যান্য বিক্রি', split: 2 }
    ], foot: [['সর্বমোট বিক্রি', 'totalSell']]
  },
  fr: {
    title: 'সব খরচ — ফাউন্ডেশন · রানিং · পার্টি · ক্রয় · স্টাফ', grid: 5, cards: [
      { k: 'foundation', name: 'দৈনিক ফাউন্ডেশন' },
      { k: 'running', name: 'রানিং কস্ট' },
      { k: 'party', name: 'পার্টি খরচ / বিল' },
      { k: 'purchase', name: 'নতুন ক্রয়' },
      { k: 'staffCost', name: 'স্টাফ খরচ + বেতন + অগ্রিম' }
    ], foot: [['সর্বমোট খরচ', 'totalCost']]
  },
  purchase: {
    title: 'নতুন ক্রয় ও স্টাফ খরচ', grid: 2, cards: [
      { k: 'purchase', name: 'নতুন ক্রয়' },
      { k: 'staffCost', name: 'স্টাফ খরচ + বেতন + অগ্রিম' }
    ], foot: [['নতুন ক্রয় + স্টাফ খরচ', 'purchaseStaff']]
  },
  staffCost: { title: 'স্টাফ খরচ + বেতন + অগ্রিম', col: 'কর্মীর নাম ও পদবী / বিবরণ', groups: [['staffCost']], foot: [['মোট টাকা', 'staffCost']] },
  final: { title: 'ফাইনাল হিসাব', col: 'বিবরণ', stat: [['পার্টি খরচ / বিল', 'partyCost'], ['নতুন ক্রয়', 'purchase'], ['রানিং + ফাউন্ডেশন', 'fr'], ['স্টাফ খরচ + বেতন + অগ্রিম', 'staffCost'], ['মোট বিক্রি', 'totalSell'], ['মোট খরচ', 'totalCost']], foot: [['অবশিষ্ট ব্যালেন্স', 'balance']] }
};
// একটি কার্ড = একটি অংশ (সময়ের সারি বা নিজে লেখা সারি) + নিজের মোট
function acCard({ k, name, slots, split, lw }, print) {
  const rows = ac.data[k] || [];
  // 'অন্যান্য বিক্রি'-তে চাইনিজ সেল সারি দেখানো হয় না — চাইনিজ আয় ওপরে আলাদা গোনা হচ্ছে (মোটে ঠিকই ধরা থাকে)
  const order = slots ? Array.from({ length: Math.max(rows.length, slots.length) }, (_, i) => i) // নিজে লেখা অংশে আগে থেকে ফাঁকা সারি নেই; "+ সারি যোগ" দিয়ে বাড়ে
    : rows.map((_, i) => i).filter(i => !(k === 'other' && isChineseSellRow(rows[i])));
  const count = order.length;
  const tr = j => { const i = order[j]; return `<tr>${acCells(k, i, print, { fixed: slots ? slots[i] ?? null : null, bn: true, del: !slots && !print })}</tr>`; };
  const lp = lw || (slots ? 55 : 60), cols = `<col style="width:${lp}%"><col style="width:${100 - lp}%">`;
  const table = (from, to) => `<table><colgroup>${cols}</colgroup><tbody>${Array.from({ length: to - from }, (_, j) => tr(from + j)).join('')}</tbody></table>`;
  let body;
  if (split && count >= 6) { // সারি কম থাকলে এক কলামেই; বেশি হলে দুই ভাগে
    const per = Math.ceil(count / split), parts = [];
    for (let from = 0; from < count; from += per) parts.push(table(from, Math.min(count, from + per)));
    body = `<div class="seg-halves" style="--p:${parts.length}">${parts.join('')}</div>`;
  } else body = table(0, count);
  const empty = !slots && !count && !print ? '<div class="seg-empty">এখনো কোনো সারি নেই — নিচের বোতামে চাপ দিন</div>' : '';
  const addBar = !slots && !print ? `<div class="ac-addbar"><button type="button" class="ac-add" data-add="${k}">+ সারি যোগ</button></div>` : '';
  // ফাউন্ডেশনে: স্টাফ খরচ + বেতন + অগ্রিমের যোগফল 'স্টাফ বেতন' থেকে কাটা যায়
  const ded = k === 'foundation' ? '<div class="seg-ded" style="display:none;align-items:center;justify-content:space-between;gap:.5rem;padding:.6rem 1rem;border-top:1px dashed var(--hk-out-line);background:#fff;color:var(--hk-out-ink);font-size:.88rem;font-weight:600"><span>− স্টাফ খরচ + বেতন + অগ্রিম (স্টাফ বেতন থেকে বাদ)</span><b data-t="staffDeduct"></b></div>' : '';
  return `<div class="seg-col${split ? ' wide' : ''}"><div class="seg-band">${name}</div>${body}${empty}${addBar}${ded}<div class="seg-sub"><span>মোট ${name}</span><b data-t="${k === 'other' ? 'otherOnly' : acTotalKey(k)}"></b></div></div>`;
}
// ----- দৈনিক হিসাব: বিক্রি − খরচ = অবশিষ্ট (সব স্ক্রিন সাইজে) -----
const acTotalKey = k => ({ party: 'partyCost', other: 'otherOnly' })[k] || k;
const acMoney = key => `<b>৳ <i data-t="${key}"></i></b>`;
function acBoardCard({ k, name, slots }, min = 0) {
  const rows = ac.data[k] || [];
  const order = Array.from({ length: Math.max(rows.length, slots ? slots.length : 0, min) }, (_, i) => i)
    .filter(i => !(k === 'other' && isChineseSellRow(rows[i]))); // চাইনিজ সেল আলাদা কার্ডে গোনা হয়
  const body = order.map(i => `<tr>${acCells(k, i, false, { fixed: slots ? slots[i] ?? null : null, bn: true, del: !slots && !!rows[i] }).replace(' data-calc ', rows[i] || slots ? ' data-calc placeholder="০" ' : ' data-calc ')}</tr>`).join('');
  return `<section class="cb-card" data-card="${k}">
    <header><h4>${name}${rows.length ? ` <small>${order.filter(i => rows[i]).length.toLocaleString('bn-BD')}</small>` : ''}</h4>${acMoney(acTotalKey(k))}</header>
    ${order.length ? `<div class="cb-scroll"><table><tbody>${body}</tbody></table></div>` : '<p class="cb-empty">এখনো কিছু লেখা হয়নি</p>'}
    ${slots ? '' : `<button type="button" class="ac-add cb-add" data-add="${k}">+ নতুন সারি</button>`}
  </section>`;
}
// বিক্রি: বাংলা (সকাল-দুপুর, রাত) আর চাইনিজ-অন্যান্য আলাদা ভাগে। খরচ: তিন কলাম, ছোট অংশগুলো একসাথে
// খরচের বোর্ডে কিছু খালি ঘর থাকে, যেখানে সরাসরি লেখা যায়; তিন কলামের নিচ প্রায় সমান থাকে
function acCostMins() {
  const n = k => (ac.data[k] || []).length;
  const total = Math.max(n('running'), n('party')) + 2;
  const purchase = Math.max(n('purchase') + 1, 2), staffCost = Math.max(n('staffCost') + 1, 2);
  // বাম কলামে বাড়তি দুটি শিরোনাম আছে, তাই সেখানে দুই সারি কম
  return { running: total, party: total, purchase, staffCost, foundation: total - 2 - purchase - staffCost };
}

function acBoard() {
  const sell = ac.view === 'income', cards = AC_SEGMENTS[ac.view].cards;
  const mins = ac.view === 'fr' ? acCostMins() : {};
  const col = (...keys) => `<div class="cb-col">${keys.map(k => acBoardCard(cards.find(c => c.k === k), mins[k])).join('')}</div>`;
  const group = (cls, title, key, cols) => `<section class="cb-group ${cls}"><div class="cb-head"><h3>${title}</h3>${acMoney(key)}</div><div class="cb-cols">${cols}</div></section>`;
  return sell
    ? `<div class="cb cb-sell"><div class="cb-split">${group('g-bangla', 'বাংলা রেস্টুরেন্ট', 'bangla', col('breakfast', 'lunch') + col('dinner'))}${group('g-rest', 'চাইনিজ ও অন্যান্য', 'other', col('chinese', 'other'))}</div></div>`
    : `<div class="cb cb-cost"><div class="cb-cols cb-three">${col('foundation', 'purchase', 'staffCost')}${col('running')}${col('party')}</div></div>`;
}
function acSegment(print) {
  const cfg = AC_SEGMENTS[ac.view];
  if (!print && ['income', 'fr', 'final'].includes(ac.view)) return acBoard();
  if (cfg.cards) { // একাধিক অংশ এক পাতায়, পাশাপাশি
    const grand = cfg.foot.map(([label, key]) => `<span>${label}</span><b data-t="${key}"></b>`).join('');
    return `<div class="ac-seg"><div class="seg-title"><h3>${cfg.title}</h3><span>${acDayName(ac.date)}</span></div>
      <div class="seg-scroll"><div class="seg-cols" style="--n:${cfg.grid}">${cfg.cards.map(c => acCard(c, print)).join('')}</div></div><div class="seg-grand">${grand}</div></div>`;
  }
  let sl = 0, body = '';
  if (cfg.stat) body = cfg.stat.map(([label, key], i) => `<tr><td class="sl">${bnNum(i + 1)}</td><td class="l">${label}</td><td class="a" data-t="${key}"></td></tr>`).join('');
  for (const [k, subtotal] of cfg.groups || []) {
    const rows = ac.data[k] || [], slots = AC_SLOT_BN[k];
    // সময়ের অংশে নির্দিষ্ট সারি; খরচের অংশে শুধু লেখা সারি, নতুনের জন্য "+ সারি যোগ"
    const count = slots ? Math.max(rows.length, slots.length) : rows.length;
    for (let i = 0; i < count; i++) body += `<tr><td class="sl">${bnNum(++sl)}</td>${acCells(k, i, print, { fixed: slots ? slots[i] ?? null : null, bn: true, del: !slots && !print })}</tr>`;
    if (!slots && !print) body += `<tr class="ac-addrow"><td class="ac-addcell"><button type="button" class="ac-add" data-add="${k}">+ সারি যোগ</button></td></tr>`;
    if (subtotal) body += `<tr class="sub"><td></td><td>${subtotal}</td><td class="a" data-t="${k}"></td></tr>`;
  }
  const foot = cfg.foot.map(([label, key]) => `<tr><td colspan="2">${label}</td><td class="a" data-t="${key}"></td></tr>`).join('');
  return `<div class="ac-seg"><div class="seg-title"><h3>${cfg.title}</h3><span>${acDayName(ac.date)}</span></div>
    <div class="seg-scroll"><table><colgroup><col style="width:14%"><col style="width:56%"><col style="width:30%"></colgroup>
    <thead><tr><th>নং</th><th>${cfg.col}</th><th class="g-pay">টাকা</th></tr></thead><tbody>${body}</tbody><tfoot>${foot}</tfoot></table></div></div>`;
}

const acSheetHtml = print => ac.view === 'final' && !print ? window.acBossSection() : AC_SEGMENTS[ac.view] ? acSegment(print)
  : `<div class="hs-sheet">${(ac.view === 'back' ? acBackSheet : acFrontSheet)(print)}</div>`;

function acTotalsInto(root) {
  const t = acTotals(ac.data);
  root.querySelectorAll('[data-t]').forEach(el => {
    el.textContent = acFmt(t[el.dataset.t]);
    if (el.dataset.t !== 'balance') return;
    el.classList.toggle('neg', t.balance < 0);
    const card = el.closest('.f-net');
    if (!card) return;
    card.classList.toggle('loss', t.balance < 0);
    card.querySelector('span').textContent = t.balance < 0 ? 'লোকসান' : 'লাভ';
  });
  root.querySelectorAll('.seg-ded').forEach(el => { el.style.display = 'none'; }); // সারিতেই কমানো টাকা দেখায়, আলাদা বাদের লাইন লাগে না
}
function acSyncSalary() { // স্টাফ খরচ/অগ্রিম বদলালে স্টাফ বেতন সারি সঙ্গে সঙ্গে নতুন টাকা দেখায়
  (ac.data.foundation || []).forEach((r, i) => {
    if (!acIsSalary('foundation', r)) return;
    const inp = $(`#acBody input[data-k="foundation"][data-i="${i}"][data-f="amount"]`);
    if (inp && document.activeElement !== inp) { const v = acShownAmt('foundation', r); inp.value = v ? acFmt(v) : ''; }
  });
}
function acUpdate() {
  acSyncChinese(); acTotalsInto($('#acBody')); acTotalsInto($('#acFlow')); acSyncSalary(); window.acBossRefresh?.();
  $('#acBalLabel').textContent = acTotals(ac.data).balance < 0 ? 'লোকসান' : 'লাভ';
}

// পুরো পাতা যেন একবারে দেখা যায়, তাই স্ক্রিন অনুযায়ী ছোট-বড় হয়
function acFit() {
  // বড় স্ক্রিনে বিক্রি/খরচের বোর্ড নিচ পর্যন্ত ভরে থাকে; সারি বেশি হলে স্বাভাবিকভাবে স্ক্রল হয়
  const board = $('#acBody .cb-split, #acBody .cb-three');
  if (board && board.offsetParent) {
    board.style.minHeight = '';
    if (window.innerWidth > 1150) {
      const foot = $('#acBody .ac-foot-bar')?.offsetHeight || 0;
      const top = board.getBoundingClientRect().top + window.scrollY + $('#acBody').scrollTop;
      board.style.minHeight = Math.max(0, window.innerHeight - top - foot - 40) + 'px';
    }
  }
  const el = $('#acBody .hs-sheet'); // শুধু কাগজের পাতা ছোট-বড় হয়; আলাদা অংশগুলো স্ক্রল করে
  if (!el || !el.offsetParent) return;
  el.style.zoom = 1;
  const box = $('#acBody'), top = box.getBoundingClientRect().top + window.scrollY;
  const byWidth = box.clientWidth / el.offsetWidth;
  const byHeight = $('#app main').classList.contains('acct-fit') && box.clientHeight
    ? box.clientHeight / el.offsetHeight
    : (window.innerHeight - Math.min(top, 140) - 8) / el.offsetHeight;
  el.style.zoom = window.innerWidth < 720 ? byWidth : Math.min(byWidth, 1.25, Math.max(byHeight, .74));
}
window.addEventListener('resize', acFit);

// খালি পড়ে থাকা সারি (নাম ও টাকা কিছুই নেই) দেখানো হয় না; এইমাত্র যোগ করা অংশটি বাদে
const AC_FREE_KEYS = ['other', 'foundation', 'running', 'party', 'purchase', 'staffCost', 'due', 'dueCollect', 'less', 'stock'];
function acPrune(keep) {
  AC_FREE_KEYS.forEach(k => {
    if (k === keep || !Array.isArray(ac.data[k])) return;
    ac.data[k] = ac.data[k].filter(r => String(r.label || '').trim() || +r.amount > 0 || r.source);
  });
}
function acRender(keep) {
  acPrune(typeof keep === 'string' ? keep : '');
  acSyncChinese();
  $('#acBody').innerHTML = acSheetHtml(false)
    + (ac.saved ? '<div class="ac-foot-bar"><button type="button" class="ac-reset" data-reset>এই দিনের শিট মুছে ফেলুন</button></div>' : '');
  acUpdate();
  acFit();
  document.fonts.ready.then(acFit);
}

function acSyncBar() {
  const day = ac.view !== 'month';
  $('#acDate').value = ac.date; $('#acDate').max = today; $('#acNext').disabled = ac.date >= today;
  $('#acView').value = ac.view;
  $('#acFlow').hidden = !day;
  $('#acMonthBtn').textContent = day ? 'মাসের তালিকা' : '← দিনের হিসাব';
  $('#acFlow').querySelectorAll('[data-go]').forEach(b => b.setAttribute('aria-pressed', b.dataset.go === ac.view));
  ['#acDateBox', '#acStatus', '#acAddBox', '#acPrintAll', '#acBoss'].forEach(s => { $(s).hidden = !day; });
}
function acPrintWindow(title, body) {
  const w = window.open('', '_blank');
  if (!w) return toast('প্রিন্ট করতে পপ-আপ চালু করুন');
  w.document.write(`<!doctype html><html lang="bn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>
<style>
@page{size:A4 portrait;margin:12mm}
*{box-sizing:border-box}
body{margin:0;color:#1d1b1b;font:12px/1.55 'Noto Sans Bengali','Nirmala UI',sans-serif}
.report{max-width:190mm;margin:auto}
.brand{padding-bottom:12px;border-bottom:3px solid #176b52;text-align:center}
.brand small{color:#607166;font-size:10px;font-weight:700;letter-spacing:.08em}
h1{margin:3px 0 0;color:#153f35;font-size:23px}
.subtitle{margin:2px 0 0;color:#607166;font-size:12px}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:14px 0}
.stat{padding:9px 11px;border:1px solid #dce7e1;border-radius:8px;background:#f7faf8}
.stat span{display:block;color:#607166;font-size:10px}
.stat b{font-size:15px}
.stat.sell b{color:#14734d}.stat.cost b{color:#b43e3e}
.stat.balance{border-color:#b9daca;background:#eff8f2}.stat.balance b{color:#176b52}
.stat.balance.neg{border-color:#edc6c6;background:#fff5f5}.stat.balance.neg b{color:#b43e3e}
h2{margin:14px 0 6px;padding:5px 8px;border-left:3px solid #176b52;background:#f2f7f4;color:#244b3e;font-size:14px}
table{width:100%;border-collapse:collapse}
th,td{padding:5px 7px;border:1px solid #dce3df;text-align:left;vertical-align:top}
th{background:#f4f7f5;font-size:10px}
td.amount,th.amount{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.monthly-table{font-size:9px}
.monthly-table th,.monthly-table td{padding:4px 3px}
tr.group td{padding-top:7px;padding-bottom:4px;background:#f7faf8;color:#244b3e;font-weight:700}
tr.total td{background:#f4f7f5;font-weight:700}
.empty{padding:9px;border:1px dashed #cbd6d0;border-radius:6px;color:#68756d;text-align:center}
.signatures{display:grid;grid-template-columns:repeat(3,1fr);gap:24px;margin-top:30px}
.signatures span{padding-top:6px;border-top:1px solid #78847e;text-align:center;font-size:10px}
.foot{margin-top:12px;color:#77827c;text-align:center;font-size:9px}
tr{break-inside:avoid}
@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head><body>${body}<script>onload = () => document.fonts.ready.then(() => print())<\/script></body></html>`);
  w.document.close();
}
const acPrintAmount = amount => '৳ ' + bnNum(amount, { maximumFractionDigits: 2 });
// ---------- প্রিন্ট: প্রতিটি পাতা আলাদা সুন্দর A4 ছকে; "সব প্রিন্ট" = সব কিছু ২ পাতায় ----------
const PR_TITLE = { income: 'সব বিক্রি', fr: 'সব খরচ', purchase: 'নতুন ক্রয় ও স্টাফ খরচ', final: 'ফাইনাল হিসাব' };
const PR_CSS = `
@page{size:A4 portrait;margin:0}
*{box-sizing:border-box}
html,body{margin:0;background:#fff}
body{color:#000;font:500 12.5px/1.45 'Noto Sans Bengali','Nirmala UI',sans-serif;font-variant-numeric:tabular-nums;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{width:210mm;height:297mm;margin:0 auto;padding:9mm 10mm;overflow:hidden;break-after:page;page-break-after:always}
.page:last-child{break-after:auto;page-break-after:auto}
@media screen{body{background:#d4d4d4;padding:12px}.page{background:#fff;margin:0 auto 14px;box-shadow:0 4px 18px rgba(0,0,0,.25)}}
.hd{padding-bottom:6px;border-bottom:4px double #000;text-align:center}
.hd b{display:block;font-size:22px;font-weight:800;letter-spacing:.2px}
.hd small{display:block;font-size:12px;font-weight:600}
.ttl{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:8px 0 10px;padding:5px 12px;border:1.6px solid #000;background:#e4e4e4}
.ttl h2{margin:0;font-size:16px;font-weight:800}
.ttl span{font-size:12px;font-weight:700}
.g2,.g3{display:grid;gap:9px;margin-bottom:9px}
.g2{grid-template-columns:1fr 1fr}
.g3{grid-template-columns:1fr 1fr 1fr;gap:8px}
.g2.st{align-items:start}
.blk{display:flex;flex-direction:column;overflow:hidden;border:1.3px solid #000;break-inside:avoid}
.blk h3{margin:0;padding:5px 10px;border-bottom:1.3px solid #000;background:#e4e4e4;font-size:12.5px;font-weight:800;text-align:center}
table{width:100%;border-collapse:collapse}
td{padding:3.2px 8px;border-bottom:1px solid #8a8a8a;font-size:11.5px;vertical-align:middle}
tr:last-child td{border-bottom:0}
td.n{width:26px;padding:3.2px 2px;border-right:1px solid #8a8a8a;font-size:10px;font-weight:600;text-align:center}
td.a{text-align:right;font-weight:800;white-space:nowrap;border-left:1px solid #8a8a8a}
td.a.z{color:#555;font-weight:400}
td.none{padding:10px;color:#444;text-align:center}
.two{display:grid;grid-template-columns:1fr 1fr}
.two table+table{border-left:1.3px solid #000}
.tot{display:flex;justify-content:space-between;gap:6px;margin-top:auto;padding:5px 10px;border-top:1.6px solid #000;background:#d2d2d2;font-size:12.5px;font-weight:800}
.ded{display:flex;justify-content:space-between;gap:6px;padding:4px 10px;border-top:1.3px dashed #000;font-size:11px;font-weight:700}
.sum{display:grid;grid-template-columns:repeat(var(--cols,4),1fr);gap:8px;margin:2px 0 9px}
.sum div{padding:6px 10px;border:1.3px solid #000;text-align:center}
.sum span{display:block;font-size:11px;font-weight:600}
.sum b{font-size:15px;font-weight:800}
.sum .grand{border:3px double #000;background:#e4e4e4}
.ovh{margin:10px 0 5px;padding-bottom:2px;border-bottom:1.3px solid #000;font-size:13px;font-weight:800}
.stm{margin-top:2px}
.stm tr.em td{background:#eee;font-weight:800}
.bal{display:flex;align-items:center;justify-content:space-between;margin-top:2px;padding:10px 16px;border:3px double #000;background:#e4e4e4;font-size:17px;font-weight:800}
.sign{display:grid;grid-template-columns:repeat(3,1fr);gap:34px;margin-top:30px}
.sign span{padding-top:4px;border-top:1.3px solid #000;text-align:center;font-size:11px;font-weight:700}
.pf{display:flex;justify-content:space-between;margin-top:8px;padding-top:3px;border-top:1px solid #000;font-size:10px;font-weight:600}
/* ---- v2: সাদা-কালো (কালি-সাশ্রয়ী) ২ পাতার ছক; সারি বাড়লে-কমলে নিজে মাপ ঠিক করে ---- */
.v2{display:flex;flex-direction:column;padding:9mm 10mm 7mm}
.v2body{flex:0 0 auto}
.v2 .pf{margin-top:auto}
.v2hd{text-align:center;padding:1mm 0 2.5mm}
.v2hd b{display:block;font-size:25px;font-weight:800;line-height:1.3}
.v2hd small{display:block;font-size:12px;font-weight:500;margin-top:1px}
.v2dl{border-top:1.1pt solid #000;border-bottom:1.1pt solid #000;height:1.6mm}
.v2trow{display:flex;justify-content:space-between;align-items:baseline;padding:2mm 1mm 3mm;font-weight:800}
.v2trow h2{margin:0;font-size:15px;font-weight:800}
.v2trow span{font-size:14px;font-weight:800}
.v2trow.t2{border-bottom:1.1pt solid #000;margin-bottom:4mm;padding:1mm 1mm 2mm}
.v2strip{display:grid;grid-template-columns:1fr auto 1fr auto 1fr;align-items:center;gap:2.5mm;margin-bottom:4mm}
.v2card{border:1pt solid #2b2b2b;border-radius:2.2mm;padding:2.6mm 4.5mm}
.v2card small{display:block;font-size:11px;color:#555;font-weight:600}
.v2card b{font-size:22px;font-weight:800}
.v2card.def{border:2.2pt double #000}
.v2op{font-size:26px;font-weight:700;width:7mm;text-align:center;line-height:1}
.v2sec{border:1pt solid #2b2b2b;border-radius:2mm;overflow:hidden;break-inside:avoid}
.v2sh{font-weight:800;font-size:12.5px;background:#ececec;padding:1.2mm 3mm;border-bottom:1pt solid #2b2b2b}
.v2 table{width:100%;border-collapse:collapse}
.v2 td{padding:0 2.3mm;border-bottom:.5pt solid #8a8a8a;height:var(--rh,6mm);line-height:1.2;font-size:11.5px;vertical-align:middle}
.v2 tr:last-child td{border-bottom:0}
.v2 td.n{width:7mm;padding:0;text-align:center;color:#555;font-size:10px;font-weight:600}
.v2 td.a{text-align:right;font-weight:800;white-space:nowrap;width:30mm;border-left:.5pt solid #8a8a8a}
.v2 td.a.z{color:#666;font-weight:400}
.v2 tr.tt td{background:#f4f4f4;font-weight:800;border-top:1pt solid #000;border-bottom:0;height:auto;padding-top:1.4mm;padding-bottom:1.4mm}
.v2 .nn{padding:2mm 3mm;color:#555;font-size:11px;font-style:italic}
.v2 .ded{display:flex;justify-content:space-between;gap:6px;padding:4px 10px;border-top:1.3px dashed #000;font-size:11px;font-weight:700}
.v2tri{table-layout:fixed}
.v2tri th{background:#f4f4f4;font-weight:800;font-size:12px;text-align:left;padding:1mm 2.5mm;height:6.5mm;border-bottom:.8pt solid #2b2b2b}
.v2tri td.a{width:auto}
.v2tri td{padding:0 1.8mm}
.v2tri td.n{padding:0}
.v2tri .gs{border-left:1.2pt solid #000}
.v2tri td.void{background:repeating-linear-gradient(135deg,#fff,#fff 1.3mm,#d6d6d6 1.3mm,#d6d6d6 1.5mm)}
.v2tri tr.tt td{height:auto}
.v2cols{display:grid;grid-template-columns:1fr 1fr;gap:5mm;margin-bottom:4mm}
.v2cols>div{display:flex;flex-direction:column;gap:4mm;min-width:0}
.v2bar{display:flex;justify-content:space-between;align-items:center;border:1.8pt solid #000;border-radius:2.5mm;padding:2.6mm 6mm;font-weight:800;font-size:15px}
.v2bar small{font-weight:500;font-size:10.5px;color:#444;margin-left:2mm}
.v2bar b{font-size:21px;font-weight:800}
`;
const prTk = n => '৳ ' + acFmt(n);
const PR_ORG = 'ফুড প্লেস রেস্তোঁরা চাইনিজ ও পার্টি সেন্টার', PR_ADDR = 'প্রধান সড়ক, কোনাপাড়া, পাড়াডগাইর, ডেমরা, ঢাকা-১৩৬২';
const prHead = (title, day) => `<header class="hd"><b>${PR_ORG}</b><small>${PR_ADDR}</small></header><div class="ttl"><h2>${title}</h2><span>${esc(day)}</span></div>`;

// প্রিন্টে যে সারিগুলো যাবে: সময়ের সারি সবসময়; নিজে লেখা সারি শুধু নাম/টাকা থাকলে; চাইনিজ সেল সারি বাদ (চাইনিজ আয়ে আলাদা গোনা হয়)
function prRows(k) {
  const rows = ac.data[k] || [], slots = AC_SLOT_BN[k];
  if (slots) return rows.map((r, i) => ({ l: i < slots.length ? slots[i] : (acBn(r.label) || '—'), a: +r.amount || 0 })).filter((r, i) => i < slots.length || r.a > 0);
  return rows.map(r => ({ r, a: acShownAmt(k, r) })).filter(({ r, a }) => (String(r.label || '').trim() || a > 0) && !(k === 'other' && isChineseSellRow(r)))
    .map(({ r, a }) => ({ l: acBn(r.label) || '—', a }));
}
const prTable = (list, from = 0) => `<table><tbody>${list.map((r, i) => `<tr><td class="n">${bnNum(from + i + 1)}</td><td class="l">${esc(r.l)}</td><td class="a${r.a ? '' : ' z'}">${r.a ? acFmt(r.a) : '–'}</td></tr>`).join('')}</tbody></table>`;
function prBlock(title, k, totalLabel, total, { tone = 'in', split = false, extra = '' } = {}) {
  const rows = prRows(k);
  let body;
  if (!rows.length) body = '<table><tbody><tr><td class="none">কোনো এন্ট্রি নেই</td></tr></tbody></table>';
  else if (split && rows.length > 8) {
    const half = Math.ceil(rows.length / 2);
    body = `<div class="two">${prTable(rows.slice(0, half))}${prTable(rows.slice(half), half)}</div>`;
  } else body = prTable(rows);
  return `<section class="blk ${tone}"><h3>${title}</h3>${body}${extra}<div class="tot"><span>${totalLabel}</span><b>${prTk(total)}</b></div></section>`;
}
const prSum = items => `<div class="sum" style="--cols:${items.length}">${items.map(([l, v, cls]) => `<div class="${cls || ''}"><span>${l}</span><b>${prTk(v)}</b></div>`).join('')}</div>`;
const prDeduct = t => false ? `<div class="ded"><span>− স্টাফ খরচ + বেতন + অগ্রিম থেকে বাদ</span><b>${prTk(t.staffDeduct)}</b></div>` : '';
function prStatement(t) { // পাতা ১-এর ফাইনাল হিসাব (হাতে লেখা Final Statement-এর মতো)
  const rows = [['পার্টি খরচ / বিল', t.partyCost], ['নতুন ক্রয়', t.purchase], ['রানিং + ফাউন্ডেশন', t.fr], ['স্টাফ খরচ + বেতন + অগ্রিম', t.staffCost], ['মোট বিক্রি', t.totalSell, 1], ['মোট খরচ', t.totalCost, 1]];
  const body = rows.map(([l, a, b]) => `<tr${b ? ' class="em"' : ''}><td class="l">${l}</td><td class="a${a ? '' : ' z'}">${a ? acFmt(a) : '–'}</td></tr>`).join('');
  const note = '';
  return `<section class="blk out stm"><h3>ফাইনাল হিসাব</h3><table><tbody>${body}</tbody></table>${note}<div class="tot"><span>${t.balance < 0 ? 'ঘাটতি' : 'অবশিষ্ট ব্যালেন্স'}</span><b>${prTk(t.balance)}</b></div></section>`;
}
function prFinal(t) {
  const tbl = rows => `<table><tbody>${rows.map(([l, a], i) => `<tr><td class="n">${bnNum(i + 1)}</td><td class="l">${l}</td><td class="a${a ? '' : ' z'}">${a ? acFmt(a) : '–'}</td></tr>`).join('')}</tbody></table>`;
  const cost = [['পার্টি খরচ / বিল', t.partyCost], ['নতুন ক্রয়', t.purchase], ['রানিং + ফাউন্ডেশন', t.fr], ['স্টাফ খরচ + বেতন + অগ্রিম', t.staffCost]];
  const sell = [['বাংলা বিক্রি', t.bangla], ['চাইনিজ বিক্রি', t.chinese], ['অন্যান্য বিক্রি', t.otherOnly]];
  const note = '';
  return `<div class="g2"><section class="blk out"><h3>খরচের হিসাব</h3>${tbl(cost)}${note}<div class="tot"><span>মোট খরচ</span><b>${prTk(t.totalCost)}</b></div></section>`
    + `<section class="blk in"><h3>বিক্রির হিসাব</h3>${tbl(sell)}<div class="tot"><span>মোট বিক্রি</span><b>${prTk(t.totalSell)}</b></div></section></div>`
    + `<div class="bal${t.balance < 0 ? ' neg' : ''}"><span>${t.balance < 0 ? 'ঘাটতি' : 'অবশিষ্ট ব্যালেন্স'}</span><b>${prTk(t.balance)}</b></div>`;
}
const prFr = t => `<div class="g2">${prBlock('দৈনিক ফাউন্ডেশন', 'foundation', 'মোট ফাউন্ডেশন', t.foundation, { tone: 'out', extra: prDeduct(t) })}${prBlock('রানিং কস্ট', 'running', 'মোট রানিং', t.running, { tone: 'out' })}</div>`;
const prPurchase = t => `<div class="g2">${prBlock('নতুন ক্রয়', 'purchase', 'মোট নতুন ক্রয়', t.purchase, { tone: 'out' })}${prBlock('স্টাফ খরচ + বেতন + অগ্রিম', 'staffCost', 'মোট স্টাফ খরচ', t.staffCost, { tone: 'out' })}</div>`;
const PR_BODY = {
  income: t => `<div class="g3">${prBlock('সকালের নাস্তা', 'breakfast', 'মোট সকাল', t.breakfast)}${prBlock('দুপুরের লাঞ্চ', 'lunch', 'মোট দুপুর', t.lunch)}${prBlock('সন্ধ্যা ও রাত', 'dinner', 'মোট সন্ধ্যা-রাত', t.dinner)}</div>`
    + `<div class="g2">${prBlock('চাইনিজ আয়', 'chinese', 'মোট চাইনিজ', t.chinese)}${prBlock('অন্যান্য বিক্রি', 'other', 'মোট অন্যান্য', t.otherOnly)}</div>`
    + prSum([['বাংলা বিক্রি', t.bangla], ['চাইনিজ বিক্রি', t.chinese], ['অন্যান্য বিক্রি', t.otherOnly], ['সর্বমোট বিক্রি', t.totalSell, 'grand']]),
  fr: t => prFr(t) + prPurchase(t) + prSum([['ফাউন্ডেশন', t.foundation], ['রানিং কস্ট', t.running], ['নতুন ক্রয়', t.purchase], ['স্টাফ খরচ + বেতন + অগ্রিম', t.staffCost], ['মোট খরচ', t.frBuy, 'grand']]),
  party: t => `<div class="g2" style="grid-template-columns:1fr">${prBlock('পার্টি খরচ / বিল', 'party', 'মোট পার্টি খরচ', t.partyCost, { tone: 'out', split: true })}</div>`,
  purchase: t => prPurchase(t) + prSum([['নতুন ক্রয়', t.purchase], ['স্টাফ খরচ + বেতন + অগ্রিম', t.staffCost], ['মোট', t.purchase + t.staffCost, 'grand']]),
  final: t => prFinal(t),
  // "সব প্রিন্ট"-এর ২য় পাতা: সব খরচ + ফাইনাল হিসাব
  expense: t => prFr(t).replace('class="g2"', 'class="g2 st"')
    + `<div class="g2" style="grid-template-columns:1fr">${prBlock('পার্টি খরচ / বিল', 'party', 'মোট পার্টি খরচ', t.partyCost, { tone: 'out', split: true })}</div>`
    + `<div class="g2 st">${prBlock('নতুন ক্রয়', 'purchase', 'মোট নতুন ক্রয়', t.purchase, { tone: 'out' })}${prBlock('স্টাফ খরচ + বেতন + অগ্রিম', 'staffCost', 'মোট স্টাফ খরচ', t.staffCost, { tone: 'out' })}</div>`
    + prSum([['সর্বমোট খরচ (ফাউন্ডেশন + রানিং + পার্টি + ক্রয় + স্টাফ)', t.totalCost, 'grand']])
};
// ---------- v2 প্রিন্ট ছক: বাংলা বিক্রি এক সারিতে ৩ ভাগ, ২ পাতা, সারি বাড়লে নিজে মাপ ঠিক করে ----------
const v2Amt = r => `<td class="a${r.a ? '' : ' z'}">${r.a ? acFmt(r.a) : '–'}</td>`;
function v2Block(title, k, totalLabel, total, extra = '') {
  const rows = prRows(k);
  const body = rows.length
    ? `<table><tbody>${rows.map((r, i) => `<tr><td class="n">${bnNum(i + 1)}</td><td class="l">${esc(r.l)}</td>${v2Amt(r)}</tr>`).join('')}</tbody></table>`
    : '<div class="nn">কোনো এন্ট্রি নেই</div>';
  return `<section class="v2sec"><div class="v2sh">${title}</div>${body}${extra}<table><tbody><tr class="tt"><td>${totalLabel}</td><td class="a">${prTk(total)}</td></tr></tbody></table></section>`;
}
function v2Tri(t) { // সকাল | দুপুর | সন্ধ্যা-রাত — এক ব্লকে পাশাপাশি, মাঝে ফাঁক নেই
  const G = [['সকাল', 'breakfast', 'মোট সকাল', t.breakfast], ['দুপুর', 'lunch', 'মোট দুপুর', t.lunch], ['সন্ধ্যা ও রাত', 'dinner', 'মোট সন্ধ্যা-রাত', t.dinner]]
    .map(([name, k, tl, tot]) => ({ name, tl, tot, rows: prRows(k) }));
  const n = Math.max(1, ...G.map(g => g.rows.length)), gs = k => k ? ' gs' : '';
  let body = '';
  for (let i = 0; i < n; i++) {
    body += '<tr>' + G.map((g, k) => {
      const r = g.rows[i];
      return r ? `<td class="n${gs(k)}">${bnNum(i + 1)}</td><td class="l">${esc(r.l)}</td>${v2Amt(r)}`
        : `<td class="void${gs(k)}"></td><td class="void"></td><td class="void"></td>`;
    }).join('') + '</tr>';
  }
  const cg = '<colgroup>' + '<col style="width:3.2%"><col style="width:19%"><col style="width:11.13%">'.repeat(3) + '</colgroup>';
  const head = '<tr>' + G.map((g, k) => `<th colspan="3" class="${k ? 'gs' : ''}">${g.name}</th>`).join('') + '</tr>';
  const foot = '<tr class="tt">' + G.map((g, k) => `<td colspan="2" class="${k ? 'gs' : ''}">${g.tl}</td><td class="a">${prTk(g.tot)}</td>`).join('') + '</tr>';
  return `<section class="v2sec" style="margin-bottom:4mm"><div class="v2sh">বাংলা বিক্রি</div><table class="v2tri">${cg}<thead>${head}</thead><tbody>${body}${foot}</tbody></table></section>`;
}
const v2Bar = (label, note, v) => `<div class="v2bar"><span>${label}<small>${note}</small></span><b>${prTk(v)}</b></div>`;
function v2Income(t) {
  const res = t.balance < 0 ? 'ঘাটতি' : 'অবশিষ্ট ব্যালেন্স';
  return `<div class="v2strip"><div class="v2card"><small>সর্বমোট বিক্রি</small><b>${prTk(t.totalSell)}</b></div><div class="v2op">−</div>`
    + `<div class="v2card"><small>মোট খরচ</small><b>${prTk(t.totalCost)}</b></div><div class="v2op">=</div>`
    + `<div class="v2card def"><small>${res}</small><b>${prTk(t.balance)}</b></div></div>`
    + v2Tri(t)
    + `<div class="v2cols"><div>${v2Block('চাইনিজ আয়', 'chinese', 'মোট চাইনিজ', t.chinese)}</div><div>${v2Block('অন্যান্য বিক্রি', 'other', 'মোট অন্যান্য', t.otherOnly)}</div></div>`
    + v2Bar('সর্বমোট বিক্রি', '(বাংলা + চাইনিজ + অন্যান্য)', t.totalSell);
}
function v2Expense(t) { // সারির সংখ্যা দেখে দুই কলাম প্রায় সমান ভাগ করে
  const items = [['foundation', v2Block('দৈনিক ফাউন্ডেশন', 'foundation', 'মোট ফাউন্ডেশন', t.foundation, prDeduct(t).replace('class="ded"', 'class="ded"'))],
  ['running', v2Block('রানিং কস্ট', 'running', 'মোট রানিং', t.running)],
  ['party', v2Block('পার্টি খরচ / বিল', 'party', 'মোট পার্টি খরচ', t.partyCost)],
  ['purchase', v2Block('নতুন ক্রয়', 'purchase', 'মোট নতুন ক্রয়', t.purchase)],
  ['staffCost', v2Block('স্টাফ খরচ + বেতন + অগ্রিম', 'staffCost', 'মোট স্টাফ খরচ', t.staffCost)]];
  const w = items.map(([k]) => prRows(k).length + 3);
  let cut = 1, best = Infinity;
  for (let s = 1; s < items.length; s++) {
    const a = w.slice(0, s).reduce((x, y) => x + y, 0), b = w.slice(s).reduce((x, y) => x + y, 0);
    if (Math.abs(a - b) < best) { best = Math.abs(a - b); cut = s; }
  }
  const col = list => `<div>${list.map(i => i[1]).join('')}</div>`;
  return `<div class="v2cols">${col(items.slice(0, cut))}${col(items.slice(cut))}</div>`
    + v2Bar('সর্বমোট খরচ', '(ফাউন্ডেশন + রানিং + পার্টি + ক্রয় + স্টাফ)', t.totalCost);
}
const v2Head = day => `<header class="v2hd"><b>${PR_ORG}</b><small>${PR_ADDR}</small></header><div class="v2dl"></div><div class="v2trow"><h2>আয় ও ফাইনাল হিসাব</h2><span>${esc(day)}</span></div>`;
const v2Head2 = day => `<div class="v2trow t2"><h2>খরচের তালিকা</h2><span>${esc(day)}</span></div>`;

// প্রিন্ট উইন্ডোর ভেতরে চলে: সারির উচ্চতা মেপে পাতা ভরে; সারি বেশি হলে নিজে ছোট হয়; দুই কলাম সমান করে
function prFitPages() {
  const mm = v => v * 96 / 25.4;
  const equalize = body => body.querySelectorAll('.v2cols').forEach(c => {
    const cols = [...c.children], H = cols.map(x => { const k = [...x.children]; return k.length ? k[k.length - 1].getBoundingClientRect().bottom - k[0].getBoundingClientRect().top : 0; });
    const a = H[0] >= H[1] ? 1 : 0, diff = Math.abs(H[0] - H[1]);
    if (diff < 1) return;
    const nn = [...cols[a].querySelectorAll('.nn')];
    if (nn.length) { const hs = nn.map(e => e.getBoundingClientRect().height); nn.forEach((e, i) => { e.style.height = (hs[i] + diff / nn.length) + 'px'; e.style.display = 'flex'; e.style.alignItems = 'center'; }); return; }
    let best = null, bn = 0;
    [...cols[a].children].forEach(s => { const n = s.querySelectorAll('tr:not(.tt)').length; if (n > bn) { bn = n; best = s; } });
    if (!best) return;
    const trs = [...best.querySelectorAll('tr:not(.tt)')];
    trs.forEach(tr => { const cur = tr.getBoundingClientRect().height; tr.querySelectorAll('td').forEach(t => { t.style.height = (cur + diff / trs.length) + 'px'; }); });
  });
  document.querySelectorAll('.page').forEach(p => {
    const body = p.querySelector('.v2body');
    if (!body) { // আগের ধরনের পাতা: ধাপে ধাপে ছোট করে ফিট করে
      const el = p.firstElementChild, cs = getComputedStyle(p);
      const room = p.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - 2;
      let z = 1.25; el.style.zoom = z;
      while (z > 0.5 && el.getBoundingClientRect().height > room) { z = Math.round((z - 0.02) * 100) / 100; el.style.zoom = z; }
      return;
    }
    const cs = getComputedStyle(p), pf = p.querySelector('.pf');
    const avail = p.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - pf.offsetHeight - 8;
    const setRh = v => p.style.setProperty('--rh', v + 'px');
    const h = () => body.getBoundingClientRect().height;
    let lo = mm(3.2), hi = mm(16);
    setRh(lo);
    if (h() > avail) { // সারি এত বেশি যে সবচেয়ে ছোট উচ্চতায়ও ধরে না → পুরো লেখা-সহ ছোট করে
      let z = 1; while (z > 0.45 && h() > avail) { z = Math.round((z - 0.02) * 100) / 100; body.style.zoom = z; }
    } else {
      for (let i = 0; i < 16; i++) { const mid = (lo + hi) / 2; setRh(mid); if (h() > avail) hi = mid; else lo = mid; }
      setRh(lo); equalize(body);
    }
  });
}
function printAccounts(mode) {
  const all = mode === 'all';
  if (!all && !PR_BODY[ac.view]) return toast('এই পাতা প্রিন্ট করা যায় না');
  acSyncChinese();
  const t = acTotals(ac.data), day = acDayName(ac.date);
  const foot = (i, n) => `<div class="pf"><span>ফুড প্লেস · দৈনিক হিসাব</span><span>পাতা ${bnNum(i + 1)} / ${bnNum(n)}</span></div>`;
  const v2Page = (head, body, i, n) => `<div class="page v2"><div class="v2body">${head}${body}</div>${foot(i, n)}</div>`;
  let pages;
  if (all) pages = v2Page(v2Head(day), v2Income(t), 0, 2) + v2Page(v2Head2(day), v2Expense(t), 1, 2);
  else if (ac.view === 'income') pages = v2Page(v2Head(day), v2Income(t), 0, 1);
  else if (ac.view === 'fr') pages = v2Page(`<header class="v2hd"><b>${PR_ORG}</b><small>${PR_ADDR}</small></header><div class="v2dl"></div>${v2Head2(day)}`, v2Expense(t), 0, 1); // সব খরচ এক পাতায়
  else {
    const sign = '<div class="sign"><span>প্রস্তুতকারক</span><span>ম্যানেজার</span><span>মালিক</span></div>';
    pages = `<div class="page"><div class="pin">${prHead(PR_TITLE[ac.view], day)}${PR_BODY[ac.view](t)}${sign}<div class="pf"><span>ফুড প্লেস · দৈনিক হিসাব</span><span>পাতা ${bnNum(1)} / ${bnNum(1)}</span></div></div></div>`;
  }
  const w = window.open('', '_blank');
  if (!w) return toast('প্রিন্ট করতে পপ-আপ চালু করুন');
  w.document.write(`<!doctype html><html lang="bn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Daily Sheet ${acDateText()}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>${PR_CSS}</style></head><body>${pages}<script>
onload = () => document.fonts.ready.then(() => { (${prFitPages.toString()})(); setTimeout(() => print(), 200); });<\/script></body></html>`);
  w.document.close();
}
const printDailyAccounts = () => printAccounts('view');

function printMonthlyAccounts() {
  const rows = ac.monthRows;
  if (!rows.length) return toast('প্রিন্ট করার মতো হিসাব নেই');
  const sum = key => rows.reduce((total, row) => total + (+row[key] || 0), 0);
  const balance = sum('balance'), balanceClass = balance < 0 ? ' neg' : '';
  const title = `মাসিক হিসাব — ${monthName(ac.month)}`;
  const body = `<main class="report">
    <header class="brand"><small>ফুড প্লেস</small><h1>মাসিক হিসাব</h1><p class="subtitle">${esc(monthName(ac.month))}</p></header>
    <section class="stats">
      <div class="stat sell"><span>মোট বিক্রি</span><b>${acPrintAmount(sum('totalSell'))}</b></div>
      <div class="stat cost"><span>মোট খরচ</span><b>${acPrintAmount(sum('totalCost'))}</b></div>
      <div class="stat balance${balanceClass}"><span>${balance < 0 ? 'মাসে মোট ঘাটতি' : 'মাসে মোট অবশিষ্ট'}</span><b>${acPrintAmount(balance)}</b></div>
    </section>
    <table class="monthly-table"><thead><tr><th>তারিখ</th><th class="amount">বাংলা</th><th class="amount">চাইনিজ</th><th class="amount">মোট বিক্রি</th><th class="amount">মোট খরচ</th><th class="amount">অবশিষ্ট</th></tr></thead>
      <tbody>${rows.map(row => `<tr><td>${esc(new Date(row.date + 'T00:00').toLocaleDateString('bn-BD', { day: 'numeric', month: 'short', weekday: 'short' }))}${row.saved === false ? ' · ক্যাশিয়ার' : ''}</td><td class="amount">${acPrintAmount(row.bangla)}</td><td class="amount">${acPrintAmount(row.chinese)}</td><td class="amount"><b>${acPrintAmount(row.totalSell)}</b></td><td class="amount">${acPrintAmount(row.totalCost)}</td><td class="amount"><b>${acPrintAmount(row.balance)}</b></td></tr>`).join('')}</tbody>
      <tfoot><tr class="total"><td>মোট (${bnNum(rows.length)} দিন)</td><td class="amount">${acPrintAmount(sum('bangla'))}</td><td class="amount">${acPrintAmount(sum('chinese'))}</td><td class="amount">${acPrintAmount(sum('totalSell'))}</td><td class="amount">${acPrintAmount(sum('totalCost'))}</td><td class="amount">${acPrintAmount(sum('balance'))}</td></tr></tfoot>
    </table>
    <div class="signatures"><span>প্রস্তুতকারক</span><span>যাচাইকারী</span><span>অনুমোদনকারী</span></div>
    <p class="foot">ফুড প্লেস · মাসিক হিসাব প্রতিবেদন</p>
  </main>`;
  acPrintWindow(title, body);
}
async function acMonthView(id) {
  if (id === acLoadId) ac.monthRows = [];
  const rows = await api('/daily/month?month=' + ac.month);
  if (id !== acLoadId) return;
  ac.monthRows = rows;
  const sum = k => rows.reduce((a, r) => a + (+r[k] || 0), 0), cls = v => v < 0 ? 'neg' : 'pos';
  $('#acBody').innerHTML = `<div class="ac-mbar"><button type="button" class="mn" data-mm="-1" aria-label="আগের মাস">‹</button><input type="month" id="acMonth" value="${ac.month}" max="${today.slice(0, 7)}" aria-label="মাস বাছুন"><button type="button" class="mn" data-mm="1" aria-label="পরের মাস" ${ac.month >= today.slice(0, 7) ? 'disabled' : ''}>›</button><b>${monthName(ac.month)}</b></div>`
    + (rows.length ? `<div class="ac-tablewrap"><table class="ac-table"><thead><tr><th>তারিখ</th><th>বাংলা</th><th>চাইনিজ</th><th>মোট বিক্রি</th><th>মোট খরচ</th><th>অবশিষ্ট</th></tr></thead><tbody>${rows.map(r => `<tr data-open="${r.date}"><td>${new Date(r.date + 'T00:00').toLocaleDateString('bn-BD', { day: 'numeric', month: 'short', weekday: 'short' })}${r.saved === false ? ' <span class="ac-draft-tag">ক্যাশিয়ার</span>' : ''}</td><td>৳ ${money(r.bangla || 0)}</td><td>৳ ${money(r.chinese || 0)}</td><td><b>৳ ${money(r.totalSell)}</b></td><td>৳ ${money(r.totalCost)}</td><td class="${cls(r.balance)}"><b>৳ ${money(r.balance)}</b></td></tr>`).join('')}</tbody><tfoot><tr><th>মোট (${bnNum(rows.length)} দিন)</th><th>৳ ${money(sum('bangla'))}</th><th>৳ ${money(sum('chinese'))}</th><th>৳ ${money(sum('totalSell'))}</th><th>৳ ${money(sum('totalCost'))}</th><th class="${cls(sum('balance'))}">৳ ${money(sum('balance'))}</th></tr></tfoot></table></div><p class="ac-hint">কোনো দিনে চাপ দিলে সেই দিনের শিট খুলবে।</p>`
      : '<div class="panel empty" style="padding:2rem">এই মাসে কোনো শিট সংরক্ষিত নেই।</div>');
}
// স্টাফ পোর্টালের সঙ্গে সংযোগ: নতুন ক্রয় / পার্টি খরচ / রানিং কস্ট — স্টাফ বদলালে এখানে নিজে থেকে আসে (ঘর ছেড়ে না গিয়েই)
const loadAcct = safe(async () => {
  const id = ++acLoadId;
  await flushAc(); // আগের বদল সংরক্ষণ না হওয়া পর্যন্ত নতুন করে আনা হয় না
  acSyncBar();
  if (ac.view === 'month') return acMonthView(id);
  const r = await api('/daily/day/' + ac.date);
  if (id !== acLoadId) return;
  ac.data = Object.fromEntries(AC_KEYS.map(k => [k, ((r.sheet || {})[k] || []).map(x => ({ label: x.label || '', amount: +x.amount || 0, source: x.source || '' }))]));
  ac.cashier = r.cashier || emptyAcCashier();
  ac.staffPresent = r.staffPresent || 0;
  ['breakfast', 'lunch', 'dinner'].forEach(acEnsureSlots);
  if (ac.data.chinese.length) {
    acEnsureSlots('chinese');
    // আগের ঘণ্টাভিত্তিক সারি (টাকা ছাড়া) আর দেখানো হবে না; টাকা থাকলে থেকে যাবে
    ac.data.chinese = ac.data.chinese.filter((r, i) => i < AC_CHINESE_SLOTS.length || r.amount > 0);
  }
  ac.loadedDate = ac.date; ac.saved = !!r.saved; ac.dirty = false; ac.rev = r.rev || 0;
  acStatus(ac.saved ? 'saved' : 'draft');
  acRender();
});
const acGoDate = safe(async d => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) return acSyncBar();
  if (d > today) d = today;
  try { await flushAc(); } catch (e) { acSyncBar(); throw e; } // আগের দিনের শিট সংরক্ষণ না হলে তারিখ বদলায় না
  ac.date = d; await loadAcct();
});
const acGoView = v => {
  if (v === 'purchase') v = 'fr'; // নতুন ক্রয় এখন ফাউন্ডেশন পাতায়
  ac.view = v; acSyncBar();
  if (v !== 'month' && v !== 'final' && ac.loadedDate === ac.date) { acRender(); acStatus(ac.dirty ? 'saving' : ac.saved ? 'saved' : 'draft'); } else loadAcct();
};
$('#acPrev').onclick = () => acGoDate(acShift(ac.date, -1));
$('#acNext').onclick = () => acGoDate(acShift(ac.date, 1));
$('#acDate').onchange = () => acGoDate($('#acDate').value);
$('#acPrint').onclick = () => ac.view === 'month' ? printMonthlyAccounts() : ac.view === 'final' ? window.acBossPrint() : printAccounts('view');
$('#acPrintAll').onclick = () => printAccounts('all');
$('#acView').onchange = () => acGoView($('#acView').value);
// টিক দিলে তবেই "+ নতুন সারি" বোতাম আসে; বাকি সময় সেই জায়গা সারিগুলো পায়
$('#acAddOn').onchange = e => {
  $('#acct').classList.toggle('adding', e.target.checked);
  window.dispatchEvent(new Event('resize')); // সারির উচ্চতা নতুন করে হিসাব
};
$('#acFlow').onclick = e => { const b = e.target.closest('[data-go]'); if (b) acGoView(b.dataset.go); };
$('#acMonthBtn').onclick = () => acGoView(ac.view === 'month' ? 'income' : 'month');
$('#acBody').addEventListener('input', e => {
  const inp = e.target.closest('input[data-k]'); if (!inp) return;
  const k = inp.dataset.k, i = +inp.dataset.i;
  if (k === 'chinese' && !(ac.data.chinese || []).length) {
    ac.data.chinese = AC_CHINESE_SLOTS.map(label => ({ label, amount: 0, source: '' }));
  }
  const list = ac.data[k] || (ac.data[k] = []);
  while (list.length <= i) list.push(acBlank());
  const r = list[i];
  if (inp.dataset.f === 'label') r.label = inp.value;
  else {
    if (window.FPCalc && FPCalc.pending(inp.value)) { inp.classList.remove('bad'); return; } // "1400-" লেখা চলছে, শেষ হলে হিসাব হবে
    const n = acNum(inp.value), ok = Number.isFinite(n) && n >= 0;
    inp.classList.toggle('bad', !ok);
    r.amount = ok ? acBaseFrom(k, r, n) : 0;
    if (AC_AUTO_KEYS.has(k)) {
      const hit = acCashierHit(k, r.label), cash = hit ? +hit.amount || 0 : 0;
      r.source = cash > 0 && Math.abs(r.amount - cash) < 0.01 ? 'cashier' : 'manual';
      const state = acCellState(k, r), td = inp.parentElement;
      td.className = 'a ' + state.cls; td.title = state.title;
    }
  }
  acUpdate(); acQueue();
});
$('#acBody').addEventListener('click', safe(async e => { // সারি যোগ / মুছুন
  const add = e.target.closest('[data-add]');
  if (add) {
    const k = add.dataset.add;
    if (ac.loadedDate !== ac.date || !AC_FREE_KEYS.includes(k)) return;
    const list = ac.data[k] || (ac.data[k] = []);
    list.push(acBlank());
    acRender(k);
    const box = $(`#acBody input[data-k="${k}"][data-i="${list.length - 1}"][data-f="label"]`);
    if (box) { box.focus({ preventScroll: true }); box.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    return;
  }
  const del = e.target.closest('[data-del]');
  if (!del) return;
  const k = del.dataset.del, i = +del.dataset.i, r = (ac.data[k] || [])[i];
  if (!r) return;
  if ((+r.amount > 0 || String(r.label || '').trim()) && !await askConfirm('সারিটি মুছবেন?', `${acBn(r.label) || 'নামহীন সারি'}${r.amount ? ' — ৳ ' + acFmt(r.amount) : ''} মুছে যাবে।`, 'মুছে ফেলুন')) return;
  ac.data[k].splice(i, 1);
  acRender(k); acQueue();
}));
$('#acBody').addEventListener('focusout', e => { // ঘর ছাড়লে কাগজের মতো কমা বসে
  const inp = e.target.closest('input[data-f="amount"]');
  if (!inp || inp.classList.contains('bad')) return;
  let n = acNum(inp.value);
  if (!Number.isFinite(n) && window.FPCalc) { n = FPCalc.value(inp.value, true); if (Number.isFinite(n)) { const r = (ac.data[inp.dataset.k] || [])[+inp.dataset.i]; if (r) { r.amount = acBaseFrom(inp.dataset.k, r, n); acUpdate(); acQueue(); } } } // শেষে চিহ্ন রেখে ছাড়লে বাদ দিয়ে হিসাব
  inp.value = n ? (inp.closest('.boss-sheet') ? n.toLocaleString('en-US') : acFmt(n)) : '';
  inp.classList.remove('bad');
});
$('#acBody').addEventListener('dblclick', e => { // হাতে বদলানো ঘরে ডাবল-ক্লিক করলে ক্যাশিয়ারের টাকা ফিরে আসে
  const inp = e.target.closest('td.diff input'); if (!inp) return;
  const k = inp.dataset.k, r = ac.data[k][+inp.dataset.i], hit = acCashierHit(k, r.label);
  if (!hit) return;
  inp.value = acFmt(hit.amount);
  inp.dispatchEvent(new Event('input', { bubbles: true }));
});
$('#acBody').addEventListener('keydown', e => { // Enter চাপলে একই কলামের পরের ঘরে যায়
  const inp = e.target.closest('input[data-k]');
  if (e.key !== 'Enter' || !inp) return;
  e.preventDefault();
  const side = inp.parentElement.cellIndex;
  const all = $$('#acBody input[data-k]:not([readonly])').filter(el => el.parentElement.cellIndex === side);
  const next = all[all.indexOf(inp) + 1];
  next ? next.focus() : inp.blur();
});
$('#acBody').addEventListener('change', e => {
  if (e.target.id !== 'acMonth' || !/^\d{4}-\d{2}$/.test(e.target.value)) return;
  ac.month = e.target.value > today.slice(0, 7) ? today.slice(0, 7) : e.target.value; loadAcct();
});
$('#acBody').onclick = safe(async e => {
  if (e.target.closest('[data-reset]')) {
    if (!await askConfirm('এই দিনের শিট মুছবেন?', `${acDayName(ac.date)}-এর সব লেখা মুছে যাবে।`, 'মুছে ফেলুন')) return;
    clearTimeout(ac.timer); ac.dirty = false;
    await api('/daily/day/' + ac.date, 'DELETE'); toast('শিট মুছে ফেলা হয়েছে'); return loadAcct();
  }
  const mm = e.target.closest('[data-mm]');
  if (mm) { const next = shiftYm(ac.month, +mm.dataset.mm); if (next <= today.slice(0, 7)) { ac.month = next; loadAcct(); } return; }
  const open = e.target.closest('[data-open]');
  if (open) { ac.date = open.dataset.open; ac.view = 'income'; await loadAcct(); }
});
window.addEventListener('beforeunload', e => { if (ac.dirty || acSaving) { e.preventDefault(); e.returnValue = ''; } });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && ac.dirty) flushAc().catch(() => { });
});

// ---------- ম্যানেজার: রেস্টুরেন্ট মেনু ও ক্যাটাগরি (সব ক্যাশিয়ারে কমন) ----------
const MN_SECS = { bangla: 'বাংলা খাবার', chinese: 'চাইনিজ' };
const mn = { items: [], cats: [], catSec: {}, sec: '', cat: null, editId: null, delCat: null, saving: false };

const mnCodeKey = c => {
  const m = /^([A-Za-z]*)(\d+)$/.exec(String(c || '').trim());
  return m ? [m[1].toUpperCase(), +m[2]] : null;
};
const mnByCode = (a, b) => {
  const x = mnCodeKey(a.code), y = mnCodeKey(b.code);
  if (x && y) return x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1];
  return x ? -1 : y ? 1 : 0;
};
const mnNoPrice = m => !Array.isArray(m.variants) || !m.variants.length || m.variants.some(v => !(v.price > 0));
const mnCatCount = c => mn.items.filter(m => m.category === c).length;

function mnNextCode(cat) {
  const section = mn.catSec[cat] || 'bangla';
  if (section === 'bangla') {
    const next = FPBanglaMenuCodes.nextCode(cat, mn.items);
    if (next) return next;
  }
  const keys = mn.items.filter(m => m.category === cat).map(m => mnCodeKey(m.code)).filter(Boolean);
  let prefix = null;
  if (keys.length) {
    const cnt = {};
    keys.forEach(k => { cnt[k[0]] = (cnt[k[0]] || 0) + 1; });
    prefix = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
  } else if ((mn.catSec[cat] || 'bangla') === 'chinese') {
    prefix = '';
  }
  if (prefix === null) return '';
  const nums = mn.items.filter(m => (mn.catSec[m.category] || 'bangla') === section)
    .map(m => mnCodeKey(m.code)).filter(k => k && k[0] === prefix).map(k => k[1]);
  return prefix + ((nums.length ? Math.max(...nums) : 0) + 1);
}

const loadMenu = safe(async () => {
  const [items, cats] = await Promise.all([api('/menu/items'), api('/menu/categories')]);
  cats.sort((a, b) => Object.keys(MN_SECS).indexOf(a.section) - Object.keys(MN_SECS).indexOf(b.section));
  mn.items = items;
  mn.cats = cats.map(c => c.name);
  mn.catSec = Object.fromEntries(cats.map(c => [c.name, c.section || 'bangla']));
  mnRender();
});

// ক্যাশিয়ার ও সার্ভার যে নিয়মে দাম ধরে (FPCalc.unitPrice), তালিকাতেও ঠিক সেটাই দেখায়।
// চাইনিজ বিভাগের আইটেম বাংলায় বিক্রি হয় না, তাই তার বাংলা ঘর ফাঁকা।
function mnPriceTable(m) {
  const vars = m.variants || [];
  if (!vars.length) return '';
  const sec = mn.catSec[m.category] || m.section || 'bangla', many = vars.length > 1;
  const cell = v => v > 0 ? '৳ ' + money(v) : '<em>দাম নেই</em>';
  if (sec === 'chinese') return `<table class="mn-pt one"><tbody>${vars.map(v =>
    `<tr><th scope="row">${many ? esc(v.label) : ''}</th><td>${cell(v.price)}</td></tr>`).join('')}</tbody></table>`;
  return `<table class="mn-pt"><thead><tr><th></th><th>বাংলা</th><th>চাইনিজ</th></tr></thead><tbody>${vars.map(v =>
    `<tr><th scope="row">${many ? esc(v.label) : ''}</th><td>${cell(v.price)}</td><td>${cell(FPCalc.unitPrice(v, 'chinese', sec))}</td></tr>`).join('')}</tbody></table>`;
}

function mnRender() {
  if (mn.cat !== null && !mn.cats.includes(mn.cat)) mn.cat = null;
  const q = ($('#mnQ').value || '').trim().toLowerCase();
  const inSec = c => !mn.sec || (mn.catSec[c] || 'bangla') === mn.sec;

  const missing = mn.items.filter(mnNoPrice);
  $('#mnMissing').hidden = !missing.length;
  $('#mnMissing').innerHTML = missing.length
    ? `<b>${bnNum(missing.length)}টি আইটেমের দাম দেওয়া নেই:</b><div class="mn-miss-list">${missing.map(m => `<button type="button" data-mn-edit="${m._id}">${esc(m.name)} <span>দাম দিন</span></button>`).join('')}</div>`
    : '';

  $('#mnCats').innerHTML = `<button type="button" class="${mn.cat === null ? 'on' : ''}" data-mn-cat=""><span>সব আইটেম</span><small>${bnNum(mn.items.filter(m => inSec(m.category)).length)}</small></button>` +
    Object.keys(MN_SECS).filter(k => !mn.sec || k === mn.sec).map(k =>
      `<div class="mn-sec-hd">${MN_SECS[k]}</div>` +
      mn.cats.filter(c => (mn.catSec[c] || 'bangla') === k)
        .map(c => `<button type="button" class="${mn.cat === c ? 'on' : ''}" data-mn-cat="${esc(c)}"><span>${esc(c)}</span><small>${bnNum(mnCatCount(c))}</small></button>`).join('')
    ).join('');

  $('#mnTitle').textContent = q ? 'খোঁজার ফলাফল' : mn.cat === null ? (mn.sec ? MN_SECS[mn.sec] : 'সব আইটেম') : mn.cat;
  $('#mnCatDelBtn').hidden = mn.cat === null || !!q;

  const shown = mn.items.filter(m => q
    ? ((m.code || '') + ' ' + m.name + ' ' + (m.nameEn || '') + ' ' + m.category).toLowerCase().includes(q)
    : inSec(m.category) && (mn.cat === null || m.category === mn.cat)
  );
  $('#mnCount').textContent = `${bnNum(shown.length)}টি আইটেম`;

  const visibleCats = mn.cats.filter(c => shown.some(m => m.category === c) || (!q && inSec(c) && (mn.cat === c || mn.cat === null)));
  $('#mnItems').innerHTML = visibleCats.map(c => {
    const list = shown.filter(m => m.category === c).sort(mnByCode);
    return `<div class="mn-group">
      <div class="mn-group-hd"><h4>${esc(c)} <span class="mn-pill">${bnNum(list.length)}</span></h4><span>${MN_SECS[mn.catSec[c] || 'bangla']}</span></div>
      ${list.length ? `<div class="mn-cards">${list.map(m => `<article class="mn-card">
        <div class="mn-card-top">
          <span class="mn-code">${m.code ? esc(m.code) : '–'}</span>
          <div class="mn-card-name">
            <b>${esc(m.name)}</b>
            ${m.nameEn && m.nameEn.toLowerCase() !== m.name.toLowerCase() ? `<small>${esc(m.nameEn)}</small>` : ''}
            ${m.note ? `<small class="mn-note">${esc(m.note)}</small>` : ''}
          </div>
          <button type="button" class="mn-star${FPCalc.stars(m.special) ? ' on' : ''}" title="চাপলে স্টার বাড়বে (৪-এর পর বন্ধ)" aria-label="${bnNum(FPCalc.stars(m.special))}টি স্টার" data-mn-star="${m._id}">${'★'.repeat(FPCalc.stars(m.special)) || '☆'}</button>
        </div>
        <div class="mn-prices">${mnPriceTable(m)}</div>
        <div class="mn-card-acts">
          <button type="button" class="btn ghost sm" data-mn-edit="${m._id}">এডিট</button>
          <button type="button" class="btn ghost sm mn-danger" data-mn-del="${m._id}">মুছুন</button>
        </div>
      </article>`).join('')}</div>` : '<div class="mn-empty">এই ক্যাটাগরিতে এখনো কোনো আইটেম নেই</div>'}
    </div>`;
  }).join('') || '<div class="panel empty" style="padding:2rem">কোনো আইটেম পাওয়া যায়নি।</div>';
}

function mnAddVarRow(label = '', price = '', chinesePrice = '') {
  $('#mnVars').insertAdjacentHTML('beforeend', `<div class="mn-vrow"><input class="mn-vl" placeholder="সাইজ (যেমন হাফ/ফুল)" value="${esc(label)}"><input class="mn-vp" type="text" data-calc="num" autocomplete="off" inputmode="decimal" placeholder="দাম (৳)" value="${esc(price)}"><input class="mn-vc" type="text" data-calc="num" autocomplete="off" inputmode="decimal" placeholder="ঐচ্ছিক" title="চাইনিজ সেকশনে অর্ডার হলে এই দাম বসবে; খালি রাখলে সাধারণ দাম" value="${esc(chinesePrice)}"><button type="button" class="mn-vx" aria-label="সাইজ সরান">×</button></div>`);
}

function mnOpenForm(id = null) {
  if (!mn.cats.length) return toast('আগে একটি ক্যাটাগরি যোগ করুন');
  const m = id ? mn.items.find(x => x._id === id) : null;
  mn.editId = m ? m._id : null;
  $('#mnCatPick').innerHTML = Object.keys(MN_SECS).map(k =>
    `<optgroup label="${MN_SECS[k]}">` +
    mn.cats.filter(c => (mn.catSec[c] || 'bangla') === k).map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('') +
    '</optgroup>'
  ).join('');
  $('#mnCatPick').value = m ? m.category : (mn.cat !== null ? mn.cat : mn.cats[0]);
  $('#mnCode').value = m ? (m.code || '') : mnNextCode($('#mnCatPick').value);
  $('#mnName').value = m ? m.name : '';
  $('#mnNameEn').value = m && m.nameEn ? m.nameEn : '';
  $('#mnNote').value = m && m.note ? m.note : '';
  $(`input[name=mnStars][value="${FPCalc.stars(m && m.special)}"]`).checked = true;
  $('#mnVars').innerHTML = '';
  if (m && m.variants && m.variants.length) {
    m.variants.forEach(v => mnAddVarRow(m.variants.length > 1 ? v.label : (v.label === 'Full' ? '' : v.label), v.price || '', v.chinese_price || ''));
  } else {
    mnAddVarRow();
  }
  $('#mnDlgTitle').textContent = m ? 'আইটেম পরিবর্তন করুন' : 'নতুন আইটেম যোগ করুন';
  $('#mnSaveBtn').textContent = m ? 'পরিবর্তন সংরক্ষণ' : 'আইটেম যোগ করুন';
  mnPriceFields();
  $('#mnItemDlg').showModal();
  $('#mnName').focus();
}

$('#mnSec').onclick = e => {
  const b = e.target.closest('[data-ms]');
  if (!b) return;
  mn.sec = b.dataset.ms;
  mn.cat = null;
  if (mn.sec) $('#mnCatSec').value = mn.sec;
  $$('#mnSec button').forEach(x => x.classList.toggle('on', x.dataset.ms === mn.sec));
  mnRender();
};
$('#mnQ').oninput = () => mnRender();
$('#mnAddBtn').onclick = () => mnOpenForm();
$('#mnAddVarBtn').onclick = () => mnAddVarRow();
$('#mnVars').onclick = e => {
  const btn = e.target.closest('.mn-vx');
  if (!btn) return;
  btn.closest('.mn-vrow').remove();
  if (!$('#mnVars').children.length) mnAddVarRow();
};
// চাইনিজ ক্যাটাগরিতে দাম একটাই, তাই দ্বিতীয় ঘর থাকে না
function mnPriceFields() {
  $('#mnItemDlg').classList.toggle('one-price', (mn.catSec[$('#mnCatPick').value] || 'bangla') === 'chinese');
}

$('#mnCatPick').onchange = () => {
  mnPriceFields();
  if (!mn.editId) $('#mnCode').value = mnNextCode($('#mnCatPick').value);
};

$('#mnItemForm').onsubmit = safe(async e => {
  e.preventDefault();
  if (mn.saving) return;
  const code = $('#mnCode').value.trim();
  const name = $('#mnName').value.trim();
  const category = $('#mnCatPick').value;
  const rows = [...$$('#mnVars .mn-vrow')]
    .map(r => ({ label: r.querySelector('.mn-vl').value.trim(), price: r.querySelector('.mn-vp').value, cprice: r.querySelector('.mn-vc').value.trim() }))
    .filter(v => v.label || v.price !== '' || v.cprice !== '');
  if (!name) throw new Error('আইটেমের নাম দিন');
  if (!rows.length || rows.some(v => !(+v.price > 0))) throw new Error('প্রতিটি সাইজের সঠিক দাম দিন');
  if (rows.some(v => v.cprice !== '' && !(+v.cprice > 0))) throw new Error('চাইনিজ দাম সঠিক নয় (খালি রাখলে সাধারণ দাম চলবে)');
  const body = {
    code,
    name,
    nameEn: $('#mnNameEn').value.trim(),
    note: $('#mnNote').value.trim(),
    category,
    special: +$('input[name=mnStars]:checked').value,
    variants: rows.map(v => ({ label: v.label || 'Full', price: +v.price, chinese_price: v.cprice === '' ? null : +v.cprice }))
  };
  const editing = mn.editId;
  mn.saving = true;
  try {
    await api(editing ? '/menu/items/' + editing : '/menu/items', editing ? 'PUT' : 'POST', body);
  } finally {
    mn.saving = false;
  }
  $('#mnItemDlg').close();
  mn.cat = category;
  $('#mnQ').value = '';
  await loadMenu();
  toast(editing ? 'আইটেম আপডেট হয়েছে' : `${name} মেনুতে যোগ হয়েছে`);
});

const mnAddCategory = safe(async () => {
  const name = $('#mnCatName').value.trim();
  if (!name) throw new Error('ক্যাটাগরির নাম দিন');
  await api('/menu/categories', 'POST', { name, section: $('#mnCatSec').value });
  $('#mnCatName').value = '';
  mn.cat = name;
  $('#mnQ').value = '';
  await loadMenu();
  toast('ক্যাটাগরি যোগ হয়েছে');
});
$('#mnCatAddBtn').onclick = mnAddCategory;
$('#mnCatName').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); mnAddCategory(); } };

$('#mnCatDelBtn').onclick = safe(async () => {
  if (!mn.cat) return;
  mn.delCat = mn.cat;
  const n = mnCatCount(mn.delCat);
  if (!n) {
    if (!await askConfirm('ক্যাটাগরি মুছবেন?', `«${mn.delCat}» ক্যাটাগরিটি মুছে ফেলা হবে।`, 'মুছে ফেলুন')) return;
    await api('/menu/categories?' + new URLSearchParams({ name: mn.delCat }), 'DELETE');
    mn.cat = null;
    await loadMenu();
    return toast('ক্যাটাগরি মোছা হয়েছে');
  }
  const others = mn.cats.filter(c => c !== mn.delCat);
  $('#mnCatDlgTitle').textContent = `«${mn.delCat}» মুছবেন?`;
  $('#mnCatDlgMsg').textContent = `এই ক্যাটাগরিতে ${bnNum(n)}টি আইটেম আছে।`;
  $('#mnCatMove').innerHTML = others.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  $('#mnCatMoveWrap').hidden = !others.length;
  $('#mnCatMoveBtn').hidden = !others.length;
  $('#mnCatDlg').showModal();
});

$('#mnCatMoveBtn').onclick = safe(async () => {
  const moveTo = $('#mnCatMove').value;
  if (!mn.delCat || !moveTo) return;
  await api('/menu/categories?' + new URLSearchParams({ name: mn.delCat, moveTo }), 'DELETE');
  $('#mnCatDlg').close();
  mn.cat = null;
  await loadMenu();
  toast('আইটেম সরিয়ে ক্যাটাগরি মোছা হয়েছে');
});

$('#mnCatWipeBtn').onclick = safe(async () => {
  if (!mn.delCat) return;
  const n = mnCatCount(mn.delCat);
  $('#mnCatDlg').close();
  if (!await askConfirm('আইটেমসহ মুছবেন?', `«${mn.delCat}» ও এর ${bnNum(n)}টি আইটেম স্থায়ীভাবে মুছে যাবে।`, 'সব মুছে ফেলুন')) return;
  await api('/menu/categories?' + new URLSearchParams({ name: mn.delCat, withItems: '1' }), 'DELETE');
  mn.cat = null;
  await loadMenu();
  toast('ক্যাটাগরি ও আইটেম মোছা হয়েছে');
});

$('#menu').onclick = safe(async e => {
  const catBtn = e.target.closest('[data-mn-cat]');
  if (catBtn) {
    mn.cat = catBtn.dataset.mnCat || null;
    if (mn.cat) $('#mnCatSec').value = mn.catSec[mn.cat] || 'bangla';
    $('#mnQ').value = '';
    mnRender();
    return;
  }
  const editBtn = e.target.closest('[data-mn-edit]');
  if (editBtn) return mnOpenForm(editBtn.dataset.mnEdit);

  const starBtn = e.target.closest('[data-mn-star]');
  if (starBtn) {
    const m = mn.items.find(x => x._id === starBtn.dataset.mnStar);
    if (!m) return;
    const n = (FPCalc.stars(m.special) + 1) % 5;
    starBtn.disabled = true; // সেভ শেষ হওয়ার আগে আবার চাপ নয়
    try {
      await api('/menu/items/special', 'PUT', { name: m.name, special: n });
    } finally { starBtn.disabled = false; }
    mn.items.forEach(x => { if (x.name === m.name) x.special = n; });
    mnRender();
    toast(n ? `${'★'.repeat(n)} ${m.name}: প্রতি পিসে ৳${bnNum(n * 5)} বোনাস` : `${m.name} সাধারণ আইটেম করা হয়েছে`);
    return;
  }

  const delBtn = e.target.closest('[data-mn-del]');
  if (delBtn) {
    const m = mn.items.find(x => x._id === delBtn.dataset.mnDel);
    if (!m) return;
    if (!await askConfirm('আইটেম মুছবেন?', `«${m.name}» মেনু থেকে স্থায়ীভাবে মুছে যাবে।`, 'মুছে ফেলুন')) return;
    await api('/menu/items/' + m._id, 'DELETE');
    await loadMenu();
    toast('আইটেম মোছা হয়েছে');
  }
});

// ম্যানেজারের বের হওয়ার বোতাম: ভুলে চাপ পড়লে যেন বের না হয়ে যায়
$$('[data-logout]').forEach(b => b.onclick = async () => {
  if (await askConfirm('বের হবেন?', 'আবার ঢুকতে ব্যবহারকারীর নাম ও পাসওয়ার্ড লাগবে।', 'বের হন')) { await flushAc().catch(() => { }); logout(); }
});

// Expose functions for inline onclick
window.$ = $;
window.logout = logout;

// ---- start app ----
if (location.pathname.startsWith('/staff')) {
  if (localStorage.ptoken) openPortal().catch(() => { localStorage.removeItem('ptoken'); location.replace('/?role=staff'); });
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
  const isMob = window.innerWidth < 860;
  if ($('#poInfo')) $('#poInfo').hidden = isMob && tab !== 'profile';
  if ($('#poAttCard')) $('#poAttCard').hidden = isMob && tab !== 'att';
  if ($('#poPayCard')) $('#poPayCard').hidden = isMob && tab !== 'pay';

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
    <button type="button" data-potab="att" class="on">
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
  $('#portal').appendChild(nav);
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

  const fields = [p.hasPhoto, p.phonePersonal, p.phoneFamily, p.presentAddress, p.permanentAddress];
  const filled = fields.filter(Boolean).length;
  const pct = Math.round((filled / fields.length) * 100);

  $('#poInfo').innerHTML = `<div class="po-hero modern-id v2">
    <div class="po-cover">
      <span class="po-id-pill">আইডি ${shortId(p)}</span>
      ${p.age ? `<span class="po-age-pill">${bnNum(p.age)} বছর</span>` : ''}
    </div>
    <div class="po-hero-top">
      <button type="button" class="po-av-wrap" data-po-photo aria-label="ছবি পরিবর্তন করুন">
        ${avHtml(poPhotoUrl, p, 'xxl')}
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
    </div>
  </div>
  
  <div class="po-card po-info-card">
    <div class="po-info-head">
      <h3>আমার তথ্য</h3>
      <span class="po-pct-badge ${pct === 100 ? 'done' : ''}">${bnNum(pct)}% পূর্ণ</span>
    </div>
    <div class="po-info-grid" data-po-edit>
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
// ----- দৈনিক হিসাব: পাতা স্ক্রিনের সমান, সারি বেশি হলে শুধু সেই কার্ডের ভেতরে স্ক্রল -----
(() => {
  const body = $('#acBody'), spots = new Map();
  let frame = 0;
  function fit() {
    const board = body.querySelector('.cb-sell, .cb-cost');
    if (!board || !board.offsetParent) return;
    board.classList.add('fit');
    const top = board.getBoundingClientRect().top + body.scrollTop + scrollY;
    const head = board.querySelector('.cb-head');
    board.style.setProperty('--avail', Math.max(360, Math.floor(innerHeight - top - 40 - (head ? head.offsetHeight : 0))) + 'px');
    fitRows(board);
  }
  // সব সারি যেন স্ক্রল ছাড়াই ধরে: ধরা পর্যন্ত সারির উচ্চতা (ও লেখা) একটু করে ছোট হয়
  function fitRows(board) {
    const boxes = board.querySelectorAll('.cb-col, .cb-scroll');
    for (let rh = 44; rh >= 24; rh--) {
      board.style.setProperty('--rh', rh + 'px');
      if (innerWidth <= 1150 || [...boxes].every(el => el.scrollHeight <= el.clientHeight + 1)) break;
    }
  }
  const plan = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(fit); };
  const keyOf = el => el.closest('.cb-card').dataset.card;
  body.addEventListener('scroll', e => { if (e.target.classList?.contains('cb-scroll')) spots.set(keyOf(e.target), e.target.scrollTop); }, true);
  new MutationObserver(records => {
    // নতুন করে আঁকা হলে আগের স্ক্রল-জায়গা ফেরত (যে কার্ডে লেখা হচ্ছে সেটি বাদে)
    if (records.some(r => r.target === body)) {
      fit();
      body.querySelectorAll('.cb-scroll').forEach(el => { if (!el.contains(document.activeElement)) el.scrollTop = spots.get(keyOf(el)) || 0; });
    }
    plan();
  }).observe(body, { childList: true, subtree: true });
  new ResizeObserver(plan).observe(body);
  addEventListener('resize', plan);
})();
