const api = (u, m = 'GET', b) => {
  const headers = { 'Content-Type': 'application/json' };
  const token = localStorage.getItem('ptoken');
  if (token) headers.Authorization = 'Bearer ' + token;
  return fetch('/cashier/api' + u, { method: m, headers, body: b ? JSON.stringify(b) : undefined }).then(async r => {
    const d = await r.json();
    if (!r.ok) {
      if (r.status === 401 || (r.status === 403 && u === '/auth/session')) {
        showLogin('আপনার সেশন শেষ হয়েছে। আবার প্রবেশ করুন।');
      }
      throw new Error(d.error || 'সমস্যা হয়েছে');
    }
    return d;
  });
};

const $ = id => document.getElementById(id);
const e = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const T = n => '৳' + (Math.round(n * 100) / 100).toLocaleString('en-US');
const dt = d => new Date(d).toLocaleString('en-GB');

let M = [], W = [], CATS = [], CSEC = {}, CL = [], SEC = 'bangla';
let sel = new Set(), cart = [], bill = null, dirty = true, Q = '', H = [], WD = [], tm;
let CURRENT_USER = null, clockTimer = null;
let DR = [], CUR = 0, PQ = 0, printing = false, FIX = false;
let HR = 'today', BR = 'today', CAT = '', activeBonusIdx = -1;

try { const sv = localStorage.getItem('fpSec'); if (sv === 'bangla' || sv === 'chinese') SEC = sv; } catch (_) { }
try { localStorage.removeItem('fpUse'); } catch (_) { }
const SECN = { bangla: 'বাংলা খাবার', chinese: 'চাইনিজ' };

/* ---------- PWA Install & Update ---------- */
let installPrompt = null;
const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches
  || window.navigator.standalone === true
  || localStorage.getItem('pwa_installed') === '1';
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

function updateInstallHelp() {
  const action = $('install-action');
  if (!action) return;
  $('install-help-text').textContent = isIos()
    ? 'Safari-তে শেয়ার বোতাম (↑) চাপুন, তারপর “Add to Home Screen” নির্বাচন করুন।'
    : installPrompt
      ? 'হোম স্ক্রিনে ফুড প্লেস যোগ করতে নিচের বোতামটি চাপুন।'
      : 'ব্রাউজারের মেনু (⋮) খুলে “Install app” অথবা “Add to Home Screen” নির্বাচন করুন।';
  action.textContent = isIos() || !installPrompt ? 'বুঝেছি' : 'অ্যাপ ডাউনলোড করুন';
}

function showInstallPrompt() {
  if (isInstalled() || sessionStorage.getItem('pwa_prompt_shown')) return;
  const dialog = $('install-help');
  if (!dialog || dialog.open) return;
  sessionStorage.setItem('pwa_prompt_shown', '1');
  updateInstallHelp();
  setTimeout(() => { if (!isInstalled() && !dialog.open) dialog.showModal(); }, 700);
}

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
  updateInstallHelp();
});

window.addEventListener('appinstalled', () => {
  localStorage.setItem('pwa_installed', '1');
  installPrompt = null;
  const dialog = $('install-help');
  if (dialog) { if (dialog.open) dialog.close(); dialog.hidden = true; }
  $('install-action').hidden = true;
});

$('install-action').addEventListener('click', async () => {
  if (isIos() || !installPrompt) { $('install-help').close(); return; }
  const prompt = installPrompt;
  installPrompt = null;
  try {
    await prompt.prompt();
    const choice = await prompt.userChoice;
    if (choice.outcome === 'accepted') $('install-help').close();
    else updateInstallHelp();
  } catch (error) {
    console.error('Cashier app installation prompt failed:', error);
    $('install-help-text').textContent = 'ইনস্টল প্রম্পট চালু করা যায়নি। ব্রাউজারের মেনু থেকে “Install app” বাছুন।';
  }
});

function showUpdateBanner(registration) {
  if (!registration.waiting || !navigator.serviceWorker.controller || $('updateBanner')) return;
  const banner = document.createElement('div');
  banner.id = 'updateBanner';
  banner.className = 'update-banner';
  banner.innerHTML = '<span>✨ অ্যাপের নতুন আপডেট এসেছে!</span><button type="button" id="doAppUpdate">আপডেট করুন</button>';
  document.body.appendChild(banner);
  $('doAppUpdate').addEventListener('click', event => {
    const worker = registration.waiting;
    if (!worker || !navigator.serviceWorker.controller) return;
    event.currentTarget.disabled = true;
    event.currentTarget.textContent = 'আপডেট হচ্ছে…';
    navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true });
    worker.postMessage({ type: 'SKIP_WAITING' });
  });
}

async function registerPwaServiceWorker() {
  const rootScope = new URL('/', location.origin).href;
  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(registrations.filter(r => r.scope !== rootScope).map(r => r.unregister()));
  const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  const checkForUpdate = () => showUpdateBanner(registration);
  if (registration.waiting && navigator.serviceWorker.controller) checkForUpdate();
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    if (!worker) return;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && registration.waiting && navigator.serviceWorker.controller) checkForUpdate();
    });
  });
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => registerPwaServiceWorker().catch(err => {
    console.error('Cashier service worker registration failed:', err);
  }));
}

/* ---------- Helpers ---------- */
function toast(m, bad) {
  const t = $('toast');
  t.textContent = m;
  t.className = 'on' + (bad ? ' bad' : '');
  clearTimeout(tm);
  tm = setTimeout(() => t.className = '', 2600);
}
const G = f => async (...a) => {
  try { await f(...a); }
  catch (x) { toast(/E11000/.test(x.message) ? 'এই নামে আগেই আছে' : x.message, 1); }
};

const load = G(async () => {
  [M, W, CL] = await Promise.all([api('/menu'), api('/waiters'), api('/categories')]);
  CL.sort((a, b) => Object.keys(SECN).indexOf(a.section) - Object.keys(SECN).indexOf(b.section));
  CATS = CL.map(c => c.name);
  CSEC = Object.fromEntries(CL.map(c => [c.name, c.section]));
  rm(); rw(); ri(dirty);
});

function updateClock() {
  const c = $('clock');
  if (c) c.textContent = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}

function init() {
  setRange('h', 'today');
  setRange('b', 'today');
  updateClock();
  clearInterval(clockTimer);
  clockTimer = setInterval(updateClock, 1000);
  show(curDraft());
}

function showLogin() { location.replace('/'); }

async function enterApp(user) {
  CURRENT_USER = user;
  const uSecs = Array.isArray(user && user.section) ? user.section : [];
  if (uSecs.length === 1) {
    if (uSecs[0] === 'বাংলা রেস্টুরেন্ট') SEC = 'bangla';
    else if (uSecs[0] === 'চাইনিজ রেস্টুরেন্ট') SEC = 'chinese';
    try { localStorage.setItem('fpSec', SEC); } catch (_) { }
  }
  const secLabel = uSecs.length === 1 ? uSecs[0] : 'সব বিভাগ';
  if ($('wsec-badge')) $('wsec-badge').textContent = secLabel;
  if ($('wsec-info')) $('wsec-info').textContent = 'বিভাগ: ' + secLabel;
  if ($('who-sec')) $('who-sec').textContent = secLabel;

  $('login-screen').hidden = true;
  $('app-header').hidden = false;
  $('app-main').hidden = false;
  $('who').textContent = user.staffId ? `${user.name} · #${user.staffId}` : user.name;
  $('who').title = [user.staffRole, ...uSecs].filter(Boolean).join(' · ');
  $('who-avatar').textContent = user.name.trim().charAt(0) || '•';
  restoreDrafts();
  init();
  await load();
  go('bill', false);
  showInstallPrompt();
}

function togglePw(showPw = $('login-pin').type === 'password') {
  $('login-pin').type = showPw ? 'text' : 'password';
  $('pw-toggle').textContent = showPw ? 'লুকান' : 'দেখান';
}

async function login(ev) {
  ev.preventDefault();
  const button = $('login-submit');
  $('login-error').textContent = '';
  button.disabled = true;
  try {
    const staffId = $('login-id').value.trim();
    const response = await fetch('/manager/api/portal/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ staffId, pin: $('login-pin').value })
    });
    const auth = await response.json();
    if (!response.ok) throw new Error(auth.error || 'প্রবেশ করা যায়নি।');
    const identityResponse = await fetch('/cashier/api/auth/session', {
      headers: { Authorization: 'Bearer ' + auth.token }
    });
    const identity = await identityResponse.json();
    if (!identityResponse.ok) throw new Error(identity.error || 'এই কর্মী ক্যাশিয়ার হিসেবে প্রবেশ করতে পারবেন না।');
    if (!identity.user) throw new Error('ক্যাশিয়ারের পরিচয় যাচাই করা যায়নি।');
    localStorage.setItem('ptoken', auth.token);
    localStorage.setItem('sid', staffId);
    $('login-pin').value = '';
    await enterApp(identity.user);
  } catch (x) {
    $('login-error').textContent = x.message;
  } finally { button.disabled = false; }
  return false;
}

async function logout() {
  try { await api('/auth/logout', 'POST', {}); }
  catch (x) { toast(x.message, 1); }
  localStorage.removeItem('ptoken');
  localStorage.removeItem('sid');
  showLogin();
}

async function boot() {
  try {
    const result = await api('/auth/session');
    if (result.user) await enterApp(result.user);
    else showLogin();
  } catch (_) {
    showLogin();
  }
}

const PG = ['bill', 'hist', 'wtr', 'bonus'];
function go(p, refresh = true) {
  if (!PG.includes(p)) p = 'bill';
  PG.forEach(x => {
    $('pg-' + x).hidden = x !== p;
    $('n-' + x).classList.toggle('on', x === p);
  });
  document.querySelectorAll('.bn-item').forEach(el => el.classList.toggle('on', el.dataset.page === p));
  if (p !== 'bill') closeSlipSheet();
  if (p === 'bill' && refresh) load();
  if (p === 'hist') hl();
  if (p === 'wtr') wp();
  if (p === 'bonus') bp();
  window.scrollTo(0, 0);
  return false;
}

/* ---------- Billing: Menu ---------- */
const secOf = m => CSEC[m.category] || m.section || 'bangla';
function codeKey(c) {
  const m = /^([A-Za-z]*)(\d+)$/.exec(String(c || '').trim());
  return m ? [m[1].toUpperCase(), +m[2]] : null;
}
function byCode([a], [b]) {
  const x = codeKey(a.code), y = codeKey(b.code);
  if (x && y) return x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1];
  return x ? -1 : y ? 1 : 0;
}
function findMenu(raw) {
  const q = String(raw || '').trim().toLowerCase();
  if (!q) return null;
  const all = M.map((m, i) => [m, i]);
  const ex = all.filter(([m]) => (m.code || '').toLowerCase() === q);
  if (ex.length) return { exact: true, list: ex };
  return {
    exact: false,
    list: all.filter(([m]) => {
      const c = (m.code || '').toLowerCase();
      return (c && c.startsWith(q)) || m.name.toLowerCase().includes(q) || (m.nameEn || '').toLowerCase().includes(q);
    })
  };
}
const isExact = q => { const r = findMenu(q); return !!(r && r.exact); };

function itemRow(m, i, fn, big) {
  const en = m.nameEn && m.nameEn.toLowerCase() !== m.name.toLowerCase() ? `<small class="en">${e(m.nameEn)}</small>` : '';
  const note = m.note ? `<small class="nt">${e(m.note)}</small>` : '';
  const sp = m.special ? '<span class="sp-badge" title="স্পেশাল আইটেম (+৳৫ বোনাস)">★ স্পেশাল</span>' : '';
  const btns = m.variants.map((v, j) =>
    `<button type="button" onclick="${fn}(${i},${j})">${m.variants.length > 1 ? '<small>' + e(v.label) + '</small>' : ''}৳${v.price || '?'}</button>`
  ).join('');
  return `<div class="ir${big ? ' big' : ''}">
    <span class="nm">
      <span class="icode">${m.code ? e(m.code) : '–'}</span>
      <span class="nx"><span class="nx-top">${e(m.name)}${sp}</span>${en}${note}</span>
    </span>
    <span class="pv">${btns}</span>
  </div>`;
}

function rm() {
  const all = M.map((m, i) => [m, i]), res = findMenu(Q);
  const pool = res ? res.list : all.filter(([m]) => secOf(m) === SEC);
  const inCat = c => pool.filter(([m]) => m.category === c).sort(byCode);
  const cats = CATS.filter(c => inCat(c).length);
  if (CAT && !cats.includes(CAT)) CAT = '';
  const secCount = k => (res ? pool : all).filter(([m]) => secOf(m) === k).length;

  $('secs').innerHTML = Object.keys(SECN).map(k =>
    `<button type="button" class="${!res && SEC === k ? 'on' : ''}" onclick="setSec('${k}')">${SECN[k]}<small>${secCount(k)}</small></button>`
  ).join('');

  $('catpick').innerHTML = `<option value="">সব ক্যাটাগরি (${pool.length})</option>` +
    cats.map(c => `<option value="${e(c)}"${c === CAT ? ' selected' : ''}>${e(c)} (${inCat(c).length})</option>`).join('');
  $('catpick').disabled = !cats.length;

  const pills = $('cat-pills');
  if (pills) {
    pills.hidden = cats.length <= 1;
    pills.innerHTML = `<button type="button" class="cat-pill ${CAT === '' ? 'on' : ''}" onclick="setCat('')">সব (${pool.length})</button>` +
      cats.map(c => `<button type="button" class="cat-pill ${c === CAT ? 'on' : ''}" onclick="setCat('${e(c).replace(/'/g, "\\'")}')">${e(c)}</button>`).join('');
  }

  $('grid').innerHTML = (CAT ? [CAT] : cats).map(c => {
    const l = inCat(c), codes = l.map(([m]) => m.code).filter(Boolean);
    const range = codes.length > 1 ? `${e(codes[0])}–${e(codes[codes.length - 1])}` : codes.length ? e(codes[0]) : '';
    const lab = l.reduce((a, [m]) => m.variants.length > a.length ? m.variants.map(v => v.label) : a, []);
    const where = res ? ` · ${SECN[CSEC[c] || 'bangla']}` : '';
    return `<section class="cat">
      <h2>${e(c)}${range ? `<span class="cat-range">${range}</span>` : ''}<small class="lab">${lab.length > 1 ? e(lab.join(' / ')) : ''}${where}</small></h2>
      <div class="ix">${l.map(([m, i]) => itemRow(m, i, 'add', res && res.exact)).join('')}</div>
    </section>`;
  }).join('') || '<p class="mu pad">কোনো আইটেম পাওয়া যায়নি</p>';
  markQty();
}

function setCat(c) { CAT = c; rm(); }
function setSec(k) {
  SEC = k; CAT = '';
  try { localStorage.setItem('fpSec', k); } catch (_) { }
  Q = ''; PQ = 0; $('q').value = '';
  syncSearchUi();
  rm();
}

function markQty() {
  const grid = $('grid'); if (!grid) return;
  grid.querySelectorAll('button[onclick^="add("]').forEach(b => {
    const mm = /\((\d+),(\d+)/.exec(b.getAttribute('onclick')), m = M[+mm[1]];
    if (!m) return;
    const v = m.variants[+mm[2]], n = m.name + (m.variants.length > 1 ? ' (' + v.label + ')' : '');
    b.dataset.q = cart.filter(x => x.n === n && x.p === v.price).reduce((s, x) => s + x.q, 0) || '';
  });
  grid.querySelectorAll('.ir').forEach(it => it.classList.toggle('sel', !!it.querySelector('button[data-q]:not([data-q=""])')));
}

function syncSearchUi() {
  const hasVal = !!$('q').value.trim();
  if ($('q-clear')) $('q-clear').hidden = !hasVal;
  if ($('q-qty')) {
    $('q-qty').hidden = !PQ;
    if (PQ) $('q-qty').textContent = '×' + PQ;
  }
}

function enterAdd(raw, fn, clear) {
  const r = findMenu(raw);
  if (!r || !r.list.length) return;
  const [m, i] = r.list[0];
  if (m.variants.length === 1) { fn(i, 0); clear(); }
  else toast((m.code ? m.code + ' · ' : '') + m.name + ' — সাইজ বাছুন: ' + m.variants.map(v => v.label).join(' / '));
}
function qin(v) {
  const m = /^(.+?)\s*\*\s*(\d{1,3})$/.exec(v);
  Q = m ? m[1] : v.replace(/\s*\*\s*$/, '');
  PQ = m ? +m[2] : 0;
  syncSearchUi();
  rm();
}
function clearQ() {
  $('q').value = Q = '';
  PQ = 0;
  syncSearchUi();
  rm();
  $('q').focus();
}
function qkey(ev) {
  if (ev.key === 'Enter') enterAdd(Q, add, clearQ);
  if (ev.key === 'Escape') clearQ();
}

/* ---------- Running Bills ---------- */
const newDraft = (ws = [], extra = {}) => ({ k: Date.now() + Math.random(), ws, cart: [], bill: null, dirty: true, parcel: false, ...extra });
const curDraft = () => DR.find(d => d.k === CUR);
const saved = d => !!d.bill && !d.dirty;
const activeW = () => W.filter(w => w.active !== false);
const sum = list => list.reduce((s, x) => s + x.p * x.q, 0);

function storeDrafts() {
  try { localStorage.setItem('fpDrafts', JSON.stringify({ DR, CUR })); }
  catch (_) { toast('চলমান বিল এই কম্পিউটারে রাখা যাচ্ছে না', 1); }
}
function restoreDrafts() {
  try {
    const v = JSON.parse(localStorage.getItem('fpDrafts') || 'null');
    DR = v && Array.isArray(v.DR) ? v.DR.filter(d => !d.bill || d.bill.status === 'open') : [];
    CUR = v ? v.CUR : 0;
  } catch (_) { DR = []; }
  if (!DR.length) DR = [newDraft()];
  if (!curDraft()) CUR = DR[0].k;
}
function show(d) {
  FIX = false; CUR = d.k; cart = d.cart; sel = new Set(d.ws); bill = d.bill; dirty = d.dirty;
  rw(); rc(dirty);
}
function openDraft(d) {
  if (!DR.includes(d)) DR.push(d);
  DR = DR.filter(x => x === d || (!saved(x) && (x.cart.length || x.bill)));
  $('q').value = Q = ''; PQ = 0; syncSearchUi(); rm();
  show(d);
  if (matchMedia('(pointer: fine)').matches) $('q').focus({ preventScroll: true });
}
function pickDraft(k) { if (!printing) openDraft(DR.find(d => d.k === k)); }
function pickWaiter(i) { const w = activeW()[i]; if (w) chooseWaiter(w.name); }
function chooseWaiter(name) {
  if (printing) return;
  const now = curDraft();
  if (!now.ws.length && !now.parcel && !now.bill) { now.ws = [name]; return openDraft(now); }
  const own = DR.filter(d => !d.bill && d.ws.length === 1 && d.ws[0] === name);
  openDraft(own.includes(now) ? now : own[own.length - 1] || newDraft([name]));
}
function pickParcel() { if (!printing) openDraft(DR.find(d => d.parcel && !d.bill) || newDraft([], { parcel: true })); }
function nb() { if (!printing) openDraft(newDraft()); }
function dropDraft(k) {
  DR = DR.filter(d => d.k !== k);
  if (!DR.length) DR = [newDraft()];
  if (k === CUR) show(DR[DR.length - 1]); else { storeDrafts(); renderDesk(); }
}
function cancelBill() {
  if (printing) return;
  if (cart.length && dirty && !confirm('এই চলমান বিলটি বাতিল করবেন?')) return;
  dropDraft(CUR);
}
const draftName = d => d.ws.join(', ') || (d.parcel ? 'পার্সেল' : 'নতুন বিল');

function renderDesk() {
  const now = curDraft(); if (!now) return;
  const running = DR.filter(d => d.cart.length && !saved(d));
  const names = activeW().map(w => w.name), mine = now.ws.join(', ');
  const value = mine || (now.parcel ? '#parcel' : '');
  const extra = mine && !names.includes(mine) ? [mine] : [];
  const option = (v, label) => `<option value="${e(v)}" ${v === value ? 'selected' : ''}>${e(label)}</option>`;
  const amount = n => {
    const own = running.filter(d => d.ws.includes(n));
    return own.length ? ' — চলছে ' + T(own.reduce((s, d) => s + sum(d.cart), 0)) : '';
  };
  const canFix = !now.bill && (mine || now.parcel);
  const box = `<div class="wpick">
    <select aria-label="ওয়েটার" onchange="onPick(this.value)">
      ${option('', '— ওয়েটার বাছুন —')}
      ${[...extra, ...names].map(n => option(n, n + amount(n))).join('')}
      ${option('#parcel', 'পার্সেল (কাউন্টার)')}
    </select>
    ${canFix ? `<button type="button" class="${FIX ? 'pri' : ''}" onclick="FIX=!FIX;renderDesk()">${FIX ? 'সঠিক নাম বাছুন' : 'বদলান'}</button>` : ''}
  </div>`;
  const chips = DR.filter(d => d.cart.length || d.k === CUR).map(d =>
    `<button type="button" class="rb ${d.k === CUR ? 'on' : ''}" onclick="pickDraft(${d.k})">
      <b>${e(draftName(d))}</b>
      ${d.bill ? `<small>#${d.bill.no}${saved(d) ? ' ✓' : ''}</small>` : ''}
      <small>${T(sum(d.cart))}</small>
    </button>`
  ).join('');
  const list = `<span class="runs-lbl">চলমান (${running.length})</span>${chips}<button type="button" class="rb add" onclick="nb()">+ নতুন</button>`;
  ['', '-m'].forEach(x => {
    $('wl' + x).innerHTML = box;
    $('runs' + x).innerHTML = list;
    $('bwho' + x).textContent = mine || (now.parcel ? 'পার্সেল' : 'অর্ডার');
  });
}

function onPick(v) {
  if (printing) return;
  const now = curDraft(), name = v === '#parcel' ? '' : v;
  if (now.bill || FIX) {
    if (name.includes(', ') && sel.size > 1) return;
    FIX = false; sel = new Set(name ? [name] : []); now.parcel = v === '#parcel';
    if (now.parcel) cart.forEach(x => x.pr = true);
    return rc();
  }
  if (v === '#parcel') pickParcel(); else if (v) chooseWaiter(v); else nb();
}

document.addEventListener('keydown', ev => {
  if (!CURRENT_USER || $('pg-bill').hidden) return;
  if (ev.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
    ev.preventDefault();
    $('q').focus();
    return;
  }
  if (!ev.altKey || ev.ctrlKey) return;
  const n = /^(?:Digit|Numpad)(\d)$/.exec(ev.code);
  if (n) { ev.preventDefault(); +n[1] ? pickWaiter(n[1] - 1) : pickParcel(); }
  else if (ev.code === 'KeyN') { ev.preventDefault(); nb(); }
});

function rw() { renderDesk(); }

/* ---------- Cart & Custom Items ---------- */
function toggleCustom(x = '') {
  const box = $('addc-box' + x);
  const btn = $('addc-toggle' + x);
  const open = box.hidden;
  box.hidden = !open;
  btn.textContent = open ? '− কাস্টম আইটেম বন্ধ করুন' : '+ কাস্টম আইটেম যোগ করুন';
  if (open) $('cn' + x).focus();
}

function add(i, j) {
  if (printing) return;
  const qty = PQ || 1, isParcel = !!curDraft().parcel;
  const m = M[i], v = m.variants[j], n = m.name + (m.variants.length > 1 ? ' (' + v.label + ')' : '');
  const f = cart.find(x => x.n === n && x.p === v.price && !!x.pr === isParcel);
  f ? f.q += qty : cart.push({ n, b: m.name, p: v.price, q: qty, sp: m.special, pr: isParcel });
  rc();
  if (PQ || isExact(Q)) clearQ();
}

function ac(x = '') {
  const n = $('cn' + x).value.trim(), p = Number($('cp' + x).value);
  if (!n) return toast('কাস্টম আইটেমের নাম লিখুন', 1);
  if (!Number.isFinite(p) || p <= 0) return toast('সঠিক দাম লিখুন', 1);
  const known = M.find(m => m.name === n);
  cart.push({ n, b: n, p, q: 1, sp: known ? known.special : false, pr: !!curDraft().parcel });
  $('cn' + x).value = $('cp' + x).value = '';
  rc();
}

function qy(i, d) { cart[i].q += d; if (cart[i].q < 1) cart.splice(i, 1); rc(); }
function togParcel(i) { cart[i].pr = !cart[i].pr; rc(); }
function allParcel(on) { if (!cart.length) return; cart.forEach(x => x.pr = on); rc(); }
function toggleAllParcel() {
  if (!cart.length) return;
  const allOn = cart.every(x => x.pr);
  allParcel(!allOn);
}

const emptyCartHtml = `<div class="emp">
  <svg class="emp-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h14v18l-3-2-4 2-4-2-3 2V3Z"></path><path d="M9 9h6M9 13h4"></path></svg>
  <span>বাম পাশের মেনু থেকে দামে ট্যাপ করে আইটেম যোগ করুন</span>
</div>`;

function cartLineHtml(x, i) {
  return `<div class="ln">
    <div class="lt">
      <span class="lt-name">${x.sp ? '<span class="stb ro" title="স্পেশাল আইটেম (+৳৫ বোনাস)">★</span>' : ''}<span>${e(x.n)}</span></span>
      <span class="lt-acts">
        <button type="button" class="pb ${x.pr ? 'on' : ''}" onclick="togParcel(${i})">${x.pr ? '✓ পার্সেল' : 'পার্সেল'}</button>
        <button type="button" class="x" onclick="cart.splice(${i},1);rc()" aria-label="সরান">×</button>
      </span>
    </div>
    <div class="lm">
      <span class="stp">
        <button type="button" onclick="qy(${i},-1)" aria-label="কমান">−</button>
        <b>${x.q}</b>
        <button type="button" onclick="qy(${i},1)" aria-label="বাড়ান">+</button>
      </span>
      <span class="unit-p">× ${T(x.p)}</span>
      <b class="t">${T(x.p * x.q)}</b>
    </div>
  </div>`;
}

function rc(changed = true) {
  const html = cart.map(cartLineHtml).join('') || emptyCartHtml;
  $('cb').innerHTML = html;
  $('cb-m').innerHTML = html;
  ri(changed);
  markQty();
}

function calc() {
  const t = cart.reduce((s, x) => s + x.p * x.q, 0);
  const prc = cart.reduce((s, x) => s + (x.pr ? x.p * x.q : 0), 0);
  const sq = cart.reduce((s, x) => s + (!x.pr && x.sp ? x.q : 0), 0);
  const ot = cart.reduce((s, x) => s + (!x.pr && !x.sp ? x.p * x.q : 0), 0);
  const bl = Math.floor(ot / 500);
  const b = sel.size ? (sq * 5 + bl * 5) : 0;
  return { t, prc, sq, ot, bl, b };
}

function buildInvoiceHtml({ no, createdAt, waiters, lines, total, duplicate = false }) {
  const when = new Date(createdAt || Date.now());
  const n = lines.reduce((s, l) => s + l.qty, 0);
  const rows = lines.map(l => `<div class="li"><div>${e(l.name)}${l.parcel ? ' [পার্সেল]' : ''}</div><div class="rw"><span>${l.qty} × ${l.price}</span><span>${l.price * l.qty}</span></div></div>`).join('');
  return `<div class="hd"><div class="n1">FOOD PLACE - RESTAURANT & PARTY CENTER</div><div class="ad">প্রধান সড়ক, কোনাপাড়া পাড়াডগাইর, ডেমরা, ঢাকা<br>01931-905088, 01991-660265</div></div>
<div class="meta"><div class="rw"><b>বিল #${no || '—'}${duplicate ? ' [ডুপ্লিকেট]' : ''}</b><span>${when.toLocaleDateString('en-GB')} ${when.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</span></div><div>ওয়েটার: ${e((waiters || []).join(', ') || '-')}</div></div>
<div class="rw th"><span>আইটেম (পিস × দাম)</span><span>টাকা</span></div>${rows}
<div class="rw"><span>মোট পিস</span><span>${n}</span></div>
<div class="rw tot"><span>সর্বমোট</span><span>${T(total)}</span></div>
<div class="ft">ধন্যবাদ, আবার আসবেন!</div>`;
}

function ri(d = true) {
  dirty = d;
  const k = calc(), ws = [...sel], n = cart.reduce((s, x) => s + x.q, 0);
  const onoText = bill && bill.no ? '#' + bill.no : '(নতুন)';
  const allAreParcel = cart.length > 0 && cart.every(x => x.pr);
  const ptxt = k.prc > 0 ? ` · পার্সেল ${T(k.prc)} (বোনাস বাদে)` : '';
  const bonusText = `ওয়েটার বোনাস ${T(k.b)}` + (ws.length ? ` · জনপ্রতি ${T(k.b / ws.length)} (${ws.length} জন)` : ' · ওয়েটার বাছুন') + ptxt;

  ['', '-m'].forEach(x => {
    $('ono' + x).textContent = onoText;
    $('item-cnt' + x).textContent = n + ' আইটেম';
    $('tt' + x).textContent = T(k.t);
    $('bn' + x).textContent = bonusText;
    const pb = $('all-parcel-btn' + x);
    if (pb) {
      pb.textContent = allAreParcel ? 'সব ডাইন-ইন' : 'সব পার্সেল';
      pb.classList.toggle('on', allAreParcel);
      pb.disabled = !cart.length;
    }
  });

  $('slip-trigger-cnt').textContent = n;
  $('slip-trigger-text').textContent = n ? 'অর্ডার স্লিপ দেখুন' : 'বিল দেখুন';
  $('slip-trigger-total').textContent = T(k.t);

  $('inv').innerHTML = buildInvoiceHtml({
    no: bill && bill.no,
    createdAt: bill ? bill.createdAt : Date.now(),
    waiters: ws,
    lines: cart.map(x => ({ name: x.n, price: x.p, qty: x.q, parcel: !!x.pr })),
    total: k.t,
    duplicate: false
  });

  const draft = curDraft();
  if (draft) { Object.assign(draft, { ws, cart, bill, dirty }); storeDrafts(); renderDesk(); }
}

function openSlipSheet() {
  $('slip-backdrop').hidden = false;
  $('slip-sheet').hidden = false;
  requestAnimationFrame(() => {
    $('slip-backdrop').classList.add('open');
    $('slip-sheet').classList.add('open');
  });
}

function closeSlipSheet() {
  $('slip-backdrop').classList.remove('open');
  $('slip-sheet').classList.remove('open');
  setTimeout(() => {
    $('slip-backdrop').hidden = true;
    $('slip-sheet').hidden = true;
  }, 260);
}

function setPrintBusy(busy) {
  ['print-btn', 'print-btn-m'].forEach(id => {
    const btn = $(id);
    if (!btn) return;
    btn.disabled = busy;
    const span = btn.querySelector('span');
    if (span) span.textContent = busy ? 'সেভ হচ্ছে…' : 'সেভ ও প্রিন্ট';
  });
}

async function pr() {
  if (printing) return;
  if (!cart.length) return toast('আগে আইটেম যোগ করুন', 1);
  const free = cart.filter(x => !(x.p > 0));
  if (free.length && !confirm('দাম ছাড়া আইটেম আছে: ' + free.map(x => x.n).join(', ') + '। তবুও সেভ করবেন?')) return;
  const allAreParcel = cart.every(x => x.pr);
  if (!sel.size && !allAreParcel && !confirm('কোনো ওয়েটার বাছা হয়নি। তবুও সেভ করবেন?')) return;

  printing = true;
  setPrintBusy(true);
  try {
    const body = {
      status: 'paid',
      section: bill && bill.section ? bill.section : SEC,
      rev: bill ? bill.rev || 0 : undefined,
      waiters: [...sel],
      lines: cart.map(x => ({ name: x.n, price: x.p, qty: x.q, special: x.sp, parcel: !!x.pr }))
    };
    const savedBill = await api(bill ? '/bills/' + bill._id : '/bills', bill ? 'PUT' : 'POST', body);
    bill = savedBill;
    toast('বিল #' + savedBill.no + ' সেভ হয়েছে');
    $('inv').innerHTML = buildInvoiceHtml({
      no: savedBill.no,
      createdAt: savedBill.createdAt,
      waiters: savedBill.waiters,
      lines: savedBill.lines,
      total: savedBill.total,
      duplicate: false
    });
    window.print();
    dropDraft(CUR);
    closeSlipSheet();
  } catch (x) {
    toast(x.message, 1);
  } finally {
    printing = false;
    setPrintBusy(false);
  }
}

/* ---------- Date Ranges ---------- */
const day = d => d.toLocaleDateString('en-CA');
const startISO = v => new Date(v + 'T00:00:00').toISOString();
const endISO = v => new Date(v + 'T23:59:59.999').toISOString();
function setRange(x, r) {
  const from = new Date(), to = new Date();
  if (r === 'yesterday') { from.setDate(from.getDate() - 1); to.setDate(to.getDate() - 1); }
  if (r === 'week') from.setDate(from.getDate() - 6);
  if (r === 'month') from.setDate(1);
  $(x + 'f').value = day(from); $(x + 't').value = day(to);
  x === 'h' ? HR = r : BR = r;
  markRange(x);
}
function markRange(x) {
  const r = x === 'h' ? HR : BR;
  document.querySelectorAll('#' + x + 'range button').forEach(b => b.classList.toggle('on', b.dataset.r === r));
}
const rangeQuery = x => $(x + 'f').value && $(x + 't').value
  ? new URLSearchParams({ from: startISO($(x + 'f').value), to: endISO($(x + 't').value) }).toString()
  : '';
const stat = (label, value) => `<div class="st"><small>${label}</small><b>${value}</b></div>`;
const avatar = name => `<span class="av">${e(name.trim().charAt(0) || '•')}</span>`;
const clockTime = d => new Date(d).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

/* ---------- All Sales (Hard-locked: View & Duplicate Reprint) ---------- */
function hrange(r) { setRange('h', r); hl(); }
function hcustom() { HR = ''; markRange('h'); hl(); }
const hl = G(async () => {
  const q = rangeQuery('h'); if (!q) return;
  H = await api('/bills?' + q);
  rh();
});
function rh() {
  const q = $('hq').value.trim().toLowerCase().replace(/^#/, '');
  const list = H.map((x, i) => [x, i]).filter(([x]) => !q || String(x.no) === q || (x.waiters || []).join(' ').toLowerCase().includes(q));
  const total = list.reduce((s, [x]) => s + x.total, 0);
  $('hs').innerHTML = stat('মোট বিক্রি', T(total)) + stat('বিল সংখ্যা', list.length) + stat('গড় বিল', T(list.length ? total / list.length : 0));
  const days = new Map();
  list.forEach(row => {
    const k = new Date(row[0].createdAt).toLocaleDateString('bn-BD', { day: 'numeric', month: 'long', year: 'numeric' });
    days.has(k) ? days.get(k).push(row) : days.set(k, [row]);
  });
  $('hb').innerHTML = [...days].map(([k, rows]) =>
    `<div class="dayhead"><h3>${k}<span class="pill">${rows.length}</span></h3><b>${T(rows.reduce((s, [x]) => s + x.total, 0))}</b></div>
    <div class="cards wide">` + rows.map(([x, i]) => `<article class="bc">
      <div class="bc-top">
        <span class="bno">#${x.no}</span>
        <span class="mu">${clockTime(x.createdAt)}</span>
        <b class="amt">${T(x.total)}</b>
      </div>
      <div class="bc-who">${e((x.waiters || []).join(', ') || 'কাউন্টার / পার্সেল')}</div>
      <div class="bc-items">${x.lines.map(l => `<span class="bc-chip">${e(l.name)} × ${l.qty}${l.parcel ? ' · পার্সেল' : ''}</span>`).join('')}</div>
      <div class="bc-acts">
        <span class="lock-note">স্থায়ী রেকর্ড</span>
        <button type="button" class="btn btn-sm" onclick="reprintBill(${i})">পুনরায় প্রিন্ট</button>
      </div>
    </article>`).join('') + '</div>'
  ).join('') || '<div class="blank">এই সময়ে কোনো বিল পাওয়া যায়নি</div>';
}

function reprintBill(i) {
  const b = H[i];
  if (!b) return;
  $('inv').innerHTML = buildInvoiceHtml({
    no: b.no,
    createdAt: b.createdAt,
    waiters: b.waiters,
    lines: b.lines,
    total: b.total,
    duplicate: true
  });
  window.print();
}

/* ---------- Waiters (Auto-loaded, Read-only) ---------- */
const wp = G(async () => {
  const today = day(new Date());
  const [waiterList, r] = await Promise.all([
    api('/waiters'),
    api('/reports/waiters?' + new URLSearchParams({ from: startISO(today), to: endISO(today) }))
  ]);
  W = waiterList;
  const by = Object.fromEntries(r.waiters.map(w => [w.name, w]));
  WD = W.map(w => ({
    bonus: 0, sales: 0, bills: [],
    ...(by[w.name] || {}),
    name: w.name,
    staffId: w.staffId || '',
    section: Array.isArray(w.section) ? w.section : [],
    id: w._id,
    active: true
  }));
  rwp();
});

function rwp() {
  const q = $('wsearch').value.trim().toLowerCase();
  const list = WD.filter(w => w.name.toLowerCase().includes(q) || (w.staffId || '').toLowerCase().includes(q));
  $('wt').innerHTML = list.map(w => `<article class="pc">
    <div class="pc-top">
      ${avatar(w.name)}
      <span class="pc-name">
        <b>${e(w.name)}</b>
        <span class="mu">${e([w.staffId, ...w.section].filter(Boolean).join(' · ') || 'ওয়েটার')}</span>
      </span>
      <span class="order-state paid">চালু</span>
    </div>
    <div class="pc-row"><span>আজকের বিল</span><b>${w.bills.length}টি · ${T(w.sales)}</b></div>
    <div class="pc-row"><span>আজকের বোনাস</span><b>${T(w.bonus)}</b></div>
  </article>`).join('') || `<div class="blank">${WD.length ? 'কোনো ওয়েটার পাওয়া যায়নি' : 'আপনার বিভাগে কোনো সক্রিয় ওয়েটার যুক্ত নেই। ম্যানেজার পোর্টাল থেকে ওয়েটার যোগ করুন।'}</div>`;
}

/* ---------- Bonus Report ---------- */
let BD = [];
function brange(r) { setRange('b', r); bp(); }
function bcustom() { BR = ''; markRange('b'); bp(); }
const bp = G(async () => {
  const q = rangeQuery('b'); if (!q) return;
  const r = await api('/reports/waiters?' + q);
  BD = r.waiters.sort((a, b) => b.bonus - a.bonus);
  activeBonusIdx = -1;
  $('ws').innerHTML = stat('মোট ওয়েটার বোনাস', T(BD.reduce((s, w) => s + w.bonus, 0))) + stat('মোট বিক্রি', T(r.totalSales)) + stat('বিল সংখ্যা', r.bills);
  $('bl').innerHTML = BD.map((w, i) => `<button type="button" class="pc" data-bi="${i}" onclick="wd(${i})">
    <span class="pc-top">
      ${avatar(w.name)}
      <span class="pc-name"><b>${e(w.name)}</b><span class="mu">${w.bills.length}টি বিল · ${T(w.sales)}</span></span>
      ${i < 3 && w.bonus > 0 ? `<span class="rank-badge">#${i + 1}</span>` : ''}
    </span>
    <span class="pc-row"><span>বোনাস</span><b>${T(w.bonus)}</b></span>
  </button>`).join('') || '<div class="blank">এই সময়ে কোনো ওয়েটারের বিক্রি নেই</div>';
  $('wdet').innerHTML = '';
});

function wd(i) {
  const w = BD[i];
  if (!w) return;
  activeBonusIdx = i;
  document.querySelectorAll('#bl .pc').forEach(el => el.classList.toggle('active', Number(el.dataset.bi) === i));
  $('wdet').innerHTML = `<div class="dayhead"><h3>${e(w.name)}<span class="pill">${w.bills.length}</span></h3><b>${T(w.bonus)}</b></div>
    <div class="table-wrap"><table>
      <thead><tr><th>বিল</th><th>সময়</th><th class="r">বিল মোট</th><th class="r">বোনাস</th></tr></thead>
      <tbody>${w.bills.map(b => `<tr><td>#${b.no}</td><td>${dt(b.at)}</td><td class="r">${T(b.total)}</td><td class="r"><b>${T(b.share)}</b>${b.with > 1 ? ` <span class="mu">(${b.with} জনে ভাগ)</span>` : ''}</td></tr>`).join('')}</tbody>
    </table></div>`;
  $('wdet').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

boot();