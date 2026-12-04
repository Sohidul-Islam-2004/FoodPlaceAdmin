const api = (u, m = 'GET', b) => {
  const headers = { 'Content-Type': 'application/json' };
  const token = localStorage.getItem('ptoken');
  if (token) headers.Authorization = 'Bearer ' + token;
  return fetch('/cashier/api' + u, { method: m, headers, body: b ? JSON.stringify(b) : undefined }).then(async r => {
    const d = await r.json();
    if (!r.ok) {
      if (r.status === 401 || r.status === 403) showLogin('আপনার সেশন শেষ হয়েছে। আবার প্রবেশ করুন।');
      throw new Error(d.error || 'সমস্যা হয়েছে');
    }
    return d;
  });
};
const $ = id => document.getElementById(id);
const e = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const T = n => '৳' + (Math.round(n * 100) / 100).toLocaleString('en-US'), dt = d => new Date(d).toLocaleString('en-GB');
let MC = null, ED = null, DC = null;
let M = [], W = [], CATS = [], CSEC = {}, CL = [], SEC = 'bangla', sel = new Set(), cart = [], bill = null, dirty = true, Q = '', H = [], WD = [], tm;
let CURRENT_USER = null, clockTimer = null;
// running bills: one per waiter (or parcel). cart, sel, bill, dirty always mirror the one on screen.
let DR = [], CUR = 0, PQ = 0, printing = false, FIX = false; // FIX: next choice renames this bill instead of switching
let MSEC = '', WF = 'all', HR = 'today', BR = 'today';
let CAT = ''; // billing menu: selected category ('' = all categories)
try { const sv = localStorage.getItem('fpSec'); if (sv === 'bangla' || sv === 'chinese') SEC = sv; } catch (_) { /* ignore */ }
try { localStorage.removeItem('fpUse'); } catch (_) { /* ignore */ } // old best-sellers counter, no longer used
const SECN = { bangla: 'বাংলা খাবার', chinese: 'চাইনিজ' };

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
  setTimeout(() => {
    if (!isInstalled() && !dialog.open) dialog.showModal();
  }, 700);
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
  if (dialog) {
    if (dialog.open) dialog.close();
    dialog.hidden = true;
  }
  $('install-action').hidden = true;
  document.querySelectorAll('[id$="InstallBtn"], #install-app').forEach(element => element.remove());
});

$('install-action').addEventListener('click', async () => {
  if (isIos() || !installPrompt) {
    $('install-help').close();
    return;
  }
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
  await Promise.all(registrations.filter(registration => registration.scope !== rootScope).map(registration => registration.unregister()));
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
  window.addEventListener('load', () => registerPwaServiceWorker().catch(error => {
    console.error('Cashier service worker registration failed:', error);
  }));
}

function toast(m, bad) { const t = $('toast'); t.textContent = m; t.className = 'on' + (bad ? ' bad' : ''); clearTimeout(tm); tm = setTimeout(() => t.className = '', 2600); }
const G = f => async (...a) => { try { await f(...a); } catch (x) { toast(/E11000/.test(x.message) ? 'এই নামে আগেই আছে' : x.message, 1); } };

const load = G(async () => {
  [M, W, CL] = await Promise.all([api('/menu'), api('/waiters'), api('/categories')]);
  CL.sort((a, b) => Object.keys(SECN).indexOf(a.section) - Object.keys(SECN).indexOf(b.section)); // বাংলা আগে, তারপর চাইনিজ (ভেতরের ক্রম ঠিক থাকে)
  CATS = CL.map(c => c.name); CSEC = Object.fromEntries(CL.map(c => [c.name, c.section]));
  rm(); rw(); mp(); ri(dirty);
});

function init() {
  setRange('h', 'today'); setRange('b', 'today');
  clockTimer = setInterval(() => { const c = $('clock'); if (c) c.textContent = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }); }, 1000);
  show(curDraft());
}

function showLogin(message = '') {
  location.replace('/');
}

async function enterApp(user) {
  CURRENT_USER = user;
  $('login-screen').hidden = true;
  $('app-header').hidden = false;
  $('app-main').hidden = false;
  $('who').textContent = user.staffId ? `${user.name} · আইডি ${user.staffId}` : user.name + ' · ক্যাশিয়ার';
  $('who').title = [user.staffRole, ...(Array.isArray(user.section) ? user.section : [])].filter(Boolean).join(' · ');
  $('who-avatar').textContent = user.name.trim().charAt(0) || '•';
  restoreDrafts();
  init();
  await load();
  go('bill', false);
  showInstallPrompt();
}

function togglePw(show = $('login-pin').type === 'password') {
  $('login-pin').type = show ? 'text' : 'password';
  $('pw-toggle').textContent = show ? 'লুকান' : 'দেখান';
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
  showLogin('আপনি নিরাপদে লগআউট করেছেন।');
}

async function boot() {
  try {
    const result = await api('/auth/session');
    if (result.user) await enterApp(result.user);
    else showLogin();
  } catch (x) {
    showLogin(x.message);
  }
}

const PG = ['bill', 'hist', 'wtr', 'bonus', 'menu'];
function go(p, refresh = true) {
  PG.forEach(x => { $('pg-' + x).hidden = x !== p; $('n-' + x).classList.toggle('on', x === p); });
  $('bbar').hidden = p !== 'bill';
  // Update bottom nav
  document.querySelectorAll('.bn-item').forEach(el => el.classList.toggle('on', el.dataset.page === p));
  if (p === 'bill' && refresh) load();
  if (p === 'hist') hl();
  if (p === 'wtr') wp();
  if (p === 'bonus') bp();
  fclose();
  if (p === 'menu') mp();
  window.scrollTo(0, 0);
  return false;
}

/* ---------- billing: menu ---------- */
const secOf = m => CSEC[m.category] || m.section || 'bangla';
// code like "52", "B1", "L20" -> ['', 52] / ['B', 1] / ['L', 20]
function codeKey(c) { const m = /^([A-Za-z]*)(\d+)$/.exec(String(c || '').trim()); return m ? [m[1].toUpperCase(), +m[2]] : null; }
function byCode([a], [b]) {
  const x = codeKey(a.code), y = codeKey(b.code);
  if (x && y) return x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1];
  return x ? -1 : y ? 1 : 0;
}
// empty -> null. A code typed exactly -> only that product (exact:true). Otherwise code-prefix + name matches across both sections.
function findMenu(raw) {
  const q = String(raw || '').trim().toLowerCase();
  if (!q) return null;
  const all = M.map((m, i) => [m, i]);
  const ex = all.filter(([m]) => (m.code || '').toLowerCase() === q);
  if (ex.length) return { exact: true, list: ex };
  return {
    exact: false,
    list: all.filter(([m]) => { const c = (m.code || '').toLowerCase(); return (c && c.startsWith(q)) || m.name.toLowerCase().includes(q) || (m.nameEn || '').toLowerCase().includes(q); })
  };
}
const isExact = q => { const r = findMenu(q); return !!(r && r.exact); };

function itemRow(m, i, fn, big) {
  const en = m.nameEn && m.nameEn.toLowerCase() !== m.name.toLowerCase() ? `<small class="en">${e(m.nameEn)}</small>` : '';
  const note = m.note ? `<small class="nt">${e(m.note)}</small>` : '';
  const btns = m.variants.map((v, j) => `<button onclick="${fn}(${i},${j})">${m.variants.length > 1 ? '<small>' + e(v.label) + '</small>' : ''}${v.price || '?'}</button>`).join('');
  return `<div class="ir${big ? ' big' : ''}"><span class="nm"><span class="icode">${m.code ? e(m.code) : '–'}</span><span class="nx">${m.special ? '<em>★</em> ' : ''}${e(m.name)}${en}${note}</span></span><span class="pv">${btns}</span></div>`;
}

// cashier menu: search + section buttons + category dropdown + item list
function rm() {
  const all = M.map((m, i) => [m, i]), res = findMenu(Q);
  const pool = res ? res.list : all.filter(([m]) => secOf(m) === SEC);
  const inCat = c => pool.filter(([m]) => m.category === c).sort(byCode);
  const cats = CATS.filter(c => inCat(c).length);
  if (CAT && !cats.includes(CAT)) CAT = '';
  const secCount = k => (res ? pool : all).filter(([m]) => secOf(m) === k).length;

  $('secs').innerHTML = Object.keys(SECN).map(k => `<button type="button" class="${!res && SEC === k ? 'on' : ''}" onclick="setSec('${k}')">${SECN[k]}<small>${secCount(k)}</small></button>`).join('');
  $('catpick').innerHTML = `<option value="">সব ক্যাটাগরি (${pool.length})</option>` +
    cats.map(c => `<option value="${e(c)}"${c === CAT ? ' selected' : ''}>${e(c)} (${inCat(c).length})</option>`).join('');
  $('catpick').disabled = !cats.length;

  $('grid').innerHTML = (CAT ? [CAT] : cats).map(c => {
    const l = inCat(c), codes = l.map(([m]) => m.code).filter(Boolean);
    const range = codes.length > 1 ? `${e(codes[0])}–${e(codes[codes.length - 1])}` : codes.length ? e(codes[0]) : '';
    const lab = l.reduce((a, [m]) => m.variants.length > a.length ? m.variants.map(v => v.label) : a, []);
    const where = res ? ` · ${SECN[CSEC[c] || 'bangla']}` : '';
    return `<section class="cat"><h2>${e(c)}${range ? `<small>${range}</small>` : ''}<small class="lab">${lab.length > 1 ? e(lab.join(' / ')) : ''}${where}</small></h2><div class="ix">` +
      l.map(([m, i]) => itemRow(m, i, 'add', res && res.exact)).join('') + '</div></section>';
  }).join('') || '<p class="mu pad">কোনো আইটেম পাওয়া যায়নি</p>';
  markQty();
}
function setCat(c) { CAT = c; rm(); }
function setSec(k) {
  SEC = k; CAT = ''; try { localStorage.setItem('fpSec', k); } catch (_) { /* ignore */ }
  Q = ''; $('q').value = '';
  rm();
}

// quantity badge on every item button that is already in the current bill
function markQty() {
  const grid = $('grid'); if (!grid) return;
  grid.querySelectorAll('button[onclick^="add("]').forEach(b => {
    const mm = /\((\d+),(\d+)/.exec(b.getAttribute('onclick')), m = M[+mm[1]]; if (!m) return;
    const v = m.variants[+mm[2]], n = m.name + (m.variants.length > 1 ? ' (' + v.label + ')' : '');
    b.dataset.q = cart.filter(x => x.n === n && x.p === v.price).reduce((s, x) => s + x.q, 0) || '';
  });
  grid.querySelectorAll('.ir').forEach(it => it.classList.toggle('sel', !!it.querySelector('button[data-q]:not([data-q=""])')));
}

// Enter: single-size product -> added at once; several sizes -> cashier picks the size by tap
function enterAdd(raw, fn, clear) {
  const r = findMenu(raw);
  if (!r || !r.list.length) return;
  const [m, i] = r.list[0];
  if (m.variants.length === 1) { fn(i, 0); clear(); }
  else toast((m.code ? m.code + ' · ' : '') + m.name + ' — সাইজ বাছুন: ' + m.variants.map(v => v.label).join(' / '));
}
function qin(v) {
  const m = /^(.+?)\s*\*\s*(\d{1,3})$/.exec(v);
  Q = m ? m[1] : v.replace(/\s*\*\s*$/, ''); PQ = m ? +m[2] : 0;
  rm();
}
function clearQ() { $('q').value = Q = ''; PQ = 0; rm(); $('q').focus(); }
function qkey(ev) { if (ev.key === 'Enter') enterAdd(Q, add, clearQ); if (ev.key === 'Escape') clearQ(); }

/* ---------- running bills (many orders at once) ---------- */
const newDraft = (ws = [], extra = {}) => ({ k: Date.now() + Math.random(), ws, cart: [], bill: null, dirty: true, parcel: false, ...extra });
const curDraft = () => DR.find(d => d.k === CUR);
const saved = d => !!d.bill && !d.dirty;
const activeW = () => W.filter(w => w.active !== false);
const sum = list => list.reduce((s, x) => s + x.p * x.q, 0);
function storeDrafts() { try { localStorage.setItem('fpDrafts', JSON.stringify({ DR, CUR })); } catch (_) { toast('চলমান বিল এই কম্পিউটারে রাখা যাচ্ছে না', 1); } }
function restoreDrafts() {
  try { const v = JSON.parse(localStorage.getItem('fpDrafts') || 'null'); DR = v && Array.isArray(v.DR) ? v.DR : []; CUR = v ? v.CUR : 0; } catch (_) { DR = []; }
  if (!DR.length) DR = [newDraft()];
  if (!curDraft()) CUR = DR[0].k;
}
function show(d) {
  FIX = false; CUR = d.k; cart = d.cart; sel = new Set(d.ws); bill = d.bill; dirty = d.dirty;
  rw(); rc(dirty);
}
// switch bills; finished (saved) and untouched ones are dropped on the way
function openDraft(d) {
  if (!DR.includes(d)) DR.push(d);
  DR = DR.filter(x => x === d || (!saved(x) && (x.cart.length || x.bill)));
  $('q').value = Q = ''; PQ = 0; rm();
  show(d);
  if (matchMedia('(pointer: fine)').matches) $('q').focus({ preventScroll: true });
}
function pickDraft(k) { if (!printing) openDraft(DR.find(d => d.k === k)); }
function pickWaiter(i) {
  const w = activeW()[i]; if (w) chooseWaiter(w.name);
}
function chooseWaiter(name) {
  if (printing) return;
  const now = curDraft();
  // a bill that has no owner yet goes to the waiter who is chosen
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
  if (cart.length && dirty && !confirm(bill ? 'এই বিলের পরিবর্তন বাদ দেবেন?' : 'এই চলমান বিলটি বাতিল করবেন?')) return;
  dropDraft(CUR);
}
const draftName = d => d.ws.join(', ') || (d.parcel ? 'পার্সেল' : 'ওয়েটার বাছুন');
// waiter box + running bills, both inside the bill slip
function renderDesk() {
  const now = curDraft(); if (!now) return;
  const running = DR.filter(d => d.cart.length && !saved(d));
  const names = activeW().map(w => w.name), mine = now.ws.join(', ');
  const value = mine || (now.parcel ? '#parcel' : '');
  const extra = mine && !names.includes(mine) ? [mine] : [];
  const option = (v, label) => `<option value="${e(v)}" ${v === value ? 'selected' : ''}>${e(label)}</option>`;
  const amount = n => { const own = running.filter(d => d.ws.includes(n)); return own.length ? ' — চলছে ' + T(own.reduce((s, d) => s + sum(d.cart), 0)) : ''; };
  const canFix = !now.bill && (mine || now.parcel);
  const box = `<div class="wpick"><select aria-label="ওয়েটার" onchange="onPick(this.value)">${option('', '— ওয়েটার বাছুন —')}${[...extra, ...names].map(n => option(n, n + amount(n))).join('')}${option('#parcel', 'পার্সেল (কাউন্টার)')}</select>${canFix ? `<button type="button" class="sm ${FIX ? 'pri' : ''}" onclick="FIX=!FIX;renderDesk()">${FIX ? 'সঠিক নাম বাছুন' : 'নাম ভুল?'}</button>` : ''}</div>`;
  const chips = DR.filter(d => d.cart.length || d.k === CUR).map(d => `<button type="button" class="rb ${d.k === CUR ? 'on' : ''}" onclick="pickDraft(${d.k})"><b>${e(draftName(d))}</b>${d.bill ? `<small>#${d.bill.no}${saved(d) ? ' ✓' : ''}</small>` : ''}<small>${T(sum(d.cart))}</small></button>`).join('');
  const list = `<span class="mu">চলমান বিল ${running.length}</span>${chips}<button type="button" class="rb add" onclick="nb()">+ নতুন বিল</button>`;
  ['', '-m'].forEach(x => { $('wl' + x).innerHTML = box; $('runs' + x).innerHTML = list; });
  $('bwho').textContent = mine || (now.parcel ? 'পার্সেল' : 'অর্ডার');
}
function onPick(v) {
  if (printing) return;
  const now = curDraft(), name = v === '#parcel' ? '' : v;
  // an opened old bill, or "wrong name?": change the owner of this bill
  if (now.bill || FIX) {
    if (name.includes(', ') && sel.size > 1) return;
    FIX = false; sel = new Set(name ? [name] : []); now.parcel = v === '#parcel';
    if (now.parcel) cart.forEach(x => x.pr = true);
    return rc();
  }
  if (v === '#parcel') pickParcel(); else if (v) chooseWaiter(v); else nb();
}

document.addEventListener('keydown', ev => {
  if (!ev.altKey || ev.ctrlKey || !CURRENT_USER || $('pg-bill').hidden) return;
  const n = /^(?:Digit|Numpad)(\d)$/.exec(ev.code);
  if (n) { ev.preventDefault(); +n[1] ? pickWaiter(n[1] - 1) : pickParcel(); }
  else if (ev.code === 'KeyN') { ev.preventDefault(); nb(); }
});

/* ---------- billing: waiter of this bill (one per bill) ---------- */
function rw() { renderDesk(); }

/* ---------- billing: cart ---------- */
function add(i, j) {
  if (printing) return;
  const qty = PQ || 1, isParcel = !!curDraft().parcel;
  const m = M[i], v = m.variants[j], n = m.name + (m.variants.length > 1 ? ' (' + v.label + ')' : '');
  const f = cart.find(x => x.n === n && x.p === v.price && !!x.pr === isParcel);
  f ? f.q += qty : cart.push({ n, b: m.name, p: v.price, q: qty, sp: m.special, pr: isParcel });
  rc();
  if (PQ || isExact(Q)) clearQ(); // code diye add korle box khali hoye jay, porer code sathe sathe likha jay
}
function ac(x = '') {
  const n = $('cn' + x).value.trim(), p = Number($('cp' + x).value);
  if (!n) return toast('কাস্টম আইটেমের নাম লিখুন', 1);
  if (!Number.isFinite(p) || p <= 0) return toast('সঠিক দাম লিখুন', 1);
  const known = M.find(m => m.name === n);
  cart.push({ n, b: n, p, q: 1, sp: known ? known.special : false, pr: !!curDraft().parcel });
  $('cn' + x).value = $('cp' + x).value = ''; rc();
}
function qy(i, d) { cart[i].q += d; if (cart[i].q < 1) cart.splice(i, 1); rc(); }
function togParcel(i) { cart[i].pr = !cart[i].pr; rc(); }
function allParcel(on) { if (!cart.length) return; cart.forEach(x => x.pr = on); rc(); }

function rc(changed = true) {
  $('cb').innerHTML = cart.map((x, i) => `<div class="ln">
    <div class="lt">
      <span><button class="stb ${x.sp ? 'on' : ''}" title="★ স্পেশাল (পার্সেল না হলে ৫ টাকা বোনাস)" onclick="sp(${i},${!x.sp})">★</button>${e(x.n)}</span>
      <span style="display:flex;align-items:center;gap:4px">
        <button class="pb ${x.pr ? 'on' : ''}" onclick="togParcel(${i})">${x.pr ? '✓ পার্সেল' : 'পার্সেল'}</button>
        <button class="x" onclick="cart.splice(${i},1);rc()" aria-label="সরান">×</button>
      </span>
    </div>
    <div class="lm"><span class="stp"><button onclick="qy(${i},-1)">−</button><b>${x.q}</b><button onclick="qy(${i},1)">+</button></span>×<input type="number" min="0" value="${x.p}" onchange="cart[${i}].p=+this.value;rc()"><b class="t">${T(x.p * x.q)}</b></div>
  </div>`).join('') || '<div class="emp">মেনু থেকে দামে ট্যাপ করে আইটেম যোগ করুন</div>';
  ri(changed);
  markQty();
}

async function sp(i, on) {
  const b = cart[i].b;
  cart.forEach(x => { if (x.b === b) x.sp = on; }); M.forEach(m => { if (m.name === b) m.special = on; });
  rc(); rm(); try { await api('/items/special', 'PUT', { name: b, special: on }); } catch (x) { toast(x.message, 1); }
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

function ri(d = true) {
  dirty = d;
  const k = calc(), ws = [...sel], n = cart.reduce((s, x) => s + x.q, 0);
  const onoText = bill && bill.no ? '#' + bill.no : '(নতুন)';
  $('ono').textContent = onoText;
  $('ono-m').textContent = onoText;
  $('tt').textContent = T(k.t);
  $('tt-m').textContent = T(k.t);
  $('mt').textContent = T(k.t); $('mn').textContent = n + ' আইটেম · বিল দেখুন';
  const ptxt = k.prc > 0 ? ` · পার্সেল ${T(k.prc)} (বোনাস বাদে)` : '';
  $('bn').textContent = `ওয়েটার বোনাস ${T(k.b)}` + (ws.length ? ` · জনপ্রতি ${T(k.b / ws.length)} (${ws.length} জন)` : ' · ওয়েটার বাছুন') + ptxt;
  $('bn-m').textContent = $('bn').textContent;

  // Update trigger button
  $('slip-trigger-text').textContent = n ? n + ' আইটেম · বিল দেখুন' : 'বিল দেখুন';
  $('slip-trigger-total').textContent = T(k.t);

  const when = new Date(bill ? bill.createdAt : Date.now());
  const rows = cart.map(x => `<div class="li"><div>${e(x.n)}${x.pr ? ' [পার্সেল]' : ''}</div><div class="rw"><span>${x.q} × ${x.p}</span><span>${x.p * x.q}</span></div></div>`).join('');
  const invHtml = `<div class="hd"><div class="n1">FOOD PLACE - RESTAURANT & PARTY CENTER</div><div class="ad">প্রধান সড়ক, কোনাপাড়া পাড়াডগাইর, ডেমরা, ঢাকা<br>01931-905088, 01991-660265</div></div>
<div class="meta"><div class="rw"><b>বিল #${bill && bill.no ? bill.no : '—'}</b><span>${when.toLocaleDateString('en-GB')} ${when.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</span></div><div>ওয়েটার: ${e(ws.join(', ') || '-')}</div></div>
<div class="rw th"><span>আইটেম (পিস × দাম)</span><span>টাকা</span></div>${rows}
<div class="rw"><span>মোট পিস</span><span>${n}</span></div>
<div class="rw tot"><span>সর্বমোট</span><span>${T(k.t)}</span></div>
<div class="ft">ধন্যবাদ, আবার আসবেন!</div>`;
  $('inv').innerHTML = invHtml;

  // Update mobile slip sheet cart
  $('cb-m').innerHTML = cart.map((x, i) => `<div class="ln">
    <div class="lt">
      <span><button class="stb ${x.sp ? 'on' : ''}" title="★ স্পেশাল (পার্সেল না হলে ৫ টাকা বোনাস)" onclick="sp(${i},${!x.sp})">★</button>${e(x.n)}</span>
      <span style="display:flex;align-items:center;gap:4px">
        <button class="pb ${x.pr ? 'on' : ''}" onclick="togParcel(${i})">${x.pr ? '✓ পার্সেল' : 'পার্সেল'}</button>
        <button class="x" onclick="cart.splice(${i},1);rc()" aria-label="সরান">×</button>
      </span>
    </div>
    <div class="lm"><span class="stp"><button onclick="qy(${i},-1)">−</button><b>${x.q}</b><button onclick="qy(${i},1)">+</button></span>×<input type="number" min="0" value="${x.p}" onchange="cart[${i}].p=+this.value;rc()"><b class="t">${T(x.p * x.q)}</b></div>
  </div>`).join('') || '<div class="emp">মেনু থেকে দামে ট্যাপ করে আইটেম যোগ করুন</div>';

  const draft = curDraft();
  if (draft) { Object.assign(draft, { ws, cart, bill, dirty }); storeDrafts(); renderDesk(); }
}

function openSlipSheet() {
  $('slip-sheet').hidden = false;
  requestAnimationFrame(() => $('slip-sheet').classList.add('open'));
}

function closeSlipSheet() {
  $('slip-sheet').classList.remove('open');
  setTimeout(() => $('slip-sheet').hidden = true, 300);
}

function toggleSlipSheet() {
  if ($('slip-sheet').classList.contains('open')) closeSlipSheet();
  else openSlipSheet();
}


async function pr() {
  if (printing) return;
  printing = true;
  try {
    if (!cart.length) return toast('আগে আইটেম যোগ করুন', 1);
    const free = cart.filter(x => !(x.p > 0));
    if (free.length && !confirm('দাম ছাড়া আইটেম আছে: ' + free.map(x => x.n).join(', ') + '। তবুও সেভ করবেন?')) return;
    const allAreParcel = cart.every(x => x.pr);
    if (!sel.size && !allAreParcel && !confirm('কোনো ওয়েটার বাছা হয়নি। তবুও সেভ করবেন?')) return;
    if (dirty || !bill) {
      const body = {
        status: 'paid',
        rev: bill ? bill.rev || 0 : undefined,
        waiters: [...sel],
        lines: cart.map(x => ({ name: x.n, price: x.p, qty: x.q, special: x.sp, parcel: !!x.pr }))
      };
      bill = await api(bill ? '/bills/' + bill._id : '/bills', bill ? 'PUT' : 'POST', body);
      toast('বিল #' + bill.no + ' সেভ হয়েছে');
    }
    ri(false); window.print();
  } catch (x) {
    toast(x.message, 1);
  } finally { printing = false; }
}

/* ---------- date ranges (sales + bonus) ---------- */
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
function markRange(x) { const r = x === 'h' ? HR : BR; document.querySelectorAll('#' + x + 'range button').forEach(b => b.classList.toggle('on', b.dataset.r === r)); }
const rangeQuery = x => $(x + 'f').value && $(x + 't').value ? new URLSearchParams({ from: startISO($(x + 'f').value), to: endISO($(x + 't').value) }).toString() : '';
const stat = (label, value) => `<div class="st"><small>${label}</small><b>${value}</b></div>`;
const avatar = name => `<span class="av">${e(name.trim().charAt(0) || '•')}</span>`;
const clockTime = d => new Date(d).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

/* ---------- all sales ---------- */
function hrange(r) { setRange('h', r); hl(); }
function hcustom() { HR = ''; markRange('h'); hl(); }
const hl = G(async () => {
  const q = rangeQuery('h'); if (!q) return;
  H = await api('/bills?' + q);
  rh();
});
function rh() {
  const q = $('hq').value.trim().toLowerCase().replace(/^#/, '');
  const list = H.map((x, i) => [x, i]).filter(([x]) => !q || String(x.no) === q || x.waiters.join(' ').toLowerCase().includes(q));
  const total = list.reduce((s, [x]) => s + x.total, 0);
  $('hs').innerHTML = stat('মোট বিক্রি', T(total)) + stat('বিল সংখ্যা', list.length) + stat('গড় বিল', T(list.length ? total / list.length : 0));
  const days = new Map();
  list.forEach(row => { const k = new Date(row[0].createdAt).toLocaleDateString('bn-BD', { day: 'numeric', month: 'long', year: 'numeric' }); days.has(k) ? days.get(k).push(row) : days.set(k, [row]); });
  $('hb').innerHTML = [...days].map(([k, rows]) => `<div class="dayhead"><h3>${k}<span class="pill">${rows.length}</span></h3><b>${T(rows.reduce((s, [x]) => s + x.total, 0))}</b></div>
    <div class="cards wide">` + rows.map(([x, i]) => `<article class="bc">
      <div class="bc-top"><span class="bno">#${x.no}</span><span class="mu">${clockTime(x.createdAt)}</span><b class="amt">${T(x.total)}</b></div>
      <div class="bc-who">${e(x.waiters.join(', ') || 'ওয়েটার নেই')}</div>
      <div class="bc-items">${x.lines.map(l => `${e(l.name)} × ${l.qty}${l.parcel ? ' (পার্সেল)' : ''}`).join(', ')}</div>
      <div class="bc-acts"><button class="sm" onclick="hp(${i})">প্রিন্ট</button><button class="sm" onclick="he(${i})">এডিট</button><button class="del" onclick="hd(${i})">মুছুন</button></div>
    </article>`).join('') + '</div>').join('') || '<div class="blank">এই সময়ে কোনো বিল নেই</div>';
}
function ld(b) {
  openDraft(DR.find(d => d.bill && d.bill._id === b._id) || newDraft([...b.waiters], {
    cart: b.lines.map(l => ({ n: l.name, b: l.name.replace(/ \([^)]*\)$/, ''), p: l.price, q: l.qty, sp: l.special, pr: !!l.parcel })),
    bill: b, dirty: false
  }));
}
function hp(i) { ld(H[i]); go('bill'); setTimeout(() => window.print(), 150); }
function he(i) { ld(H[i]); go('bill'); }

const hd = G(async i => {
  const x = H[i];
  if (!confirm(`বিল #${x.no} (${T(x.total)}) মুছবেন? এটা আর ফেরত আনা যাবে না।`)) return;
  await api('/bills/' + x._id, 'DELETE');
  DR.filter(d => d.bill && d.bill._id === x._id).forEach(d => dropDraft(d.k));
  await hl(); toast('বিল #' + x.no + ' মোছা হয়েছে');
});

/* ---------- waiters ---------- */
function wfilter(f) { WF = f; document.querySelectorAll('#wfilter button').forEach(b => b.classList.toggle('on', b.dataset.f === f)); rwp(); }
const wp = G(async () => {
  const today = day(new Date());
  const r = await api('/reports/waiters?' + new URLSearchParams({ from: startISO(today), to: endISO(today) }));
  const by = Object.fromEntries(r.waiters.map(w => [w.name, w]));
  WD = W.map(w => ({ bonus: 0, sales: 0, bills: [], ...(by[w.name] || {}), name: w.name, id: w._id, active: w.active !== false }));
  rwp();
});
function rwp() {
  const q = $('wsearch').value.trim().toLowerCase();
  const list = WD.filter(w => (WF === 'all' || w.active === (WF === 'on')) && w.name.toLowerCase().includes(q));
  $('wt').innerHTML = list.map(w => `<article class="pc ${w.active ? '' : 'off'}">
    <div class="pc-top">${avatar(w.name)}<span class="pc-name"><b>${e(w.name)}</b><span class="order-state ${w.active ? 'paid' : ''}">${w.active ? 'চালু' : 'বন্ধ'}</span></span></div>
    <div class="pc-row"><span>আজকের বিল</span><b>${w.bills.length}টি · ${T(w.sales)}</b></div>
    <div class="pc-acts"><button class="sm" onclick="wsetactive('${w.id}',${!w.active})">${w.active ? 'বন্ধ করুন' : 'চালু করুন'}</button><button class="del" onclick="wdel('${w.id}')">মুছুন</button></div>
  </article>`).join('') || `<div class="blank">${WD.length ? 'কোনো ওয়েটার পাওয়া যায়নি' : 'ওপরে নাম লিখে ওয়েটার যোগ করুন'}</div>`;
}

/* ---------- bonus ---------- */
let BD = [];
function brange(r) { setRange('b', r); bp(); }
function bcustom() { BR = ''; markRange('b'); bp(); }
const bp = G(async () => {
  const q = rangeQuery('b'); if (!q) return;
  const r = await api('/reports/waiters?' + q);
  BD = r.waiters.sort((a, b) => b.bonus - a.bonus);
  $('ws').innerHTML = stat('মোট ওয়েটার বোনাস', T(BD.reduce((s, w) => s + w.bonus, 0))) + stat('মোট বিক্রি', T(r.totalSales)) + stat('বিল সংখ্যা', r.bills);
  $('bl').innerHTML = BD.map((w, i) => `<button type="button" class="pc" onclick="wd(${i})">
    <span class="pc-top">${avatar(w.name)}<span class="pc-name"><b>${e(w.name)}</b><span class="mu">${w.bills.length}টি বিল · ${T(w.sales)}</span></span></span>
    <span class="pc-row"><span>বোনাস</span><b>${T(w.bonus)}</b></span>
  </button>`).join('') || '<div class="blank">এই সময়ে কোনো ওয়েটারের বিক্রি নেই</div>';
  $('wdet').innerHTML = '';
});
function wd(i) {
  const w = BD[i];
  $('wdet').innerHTML = `<div class="dayhead"><h3>${e(w.name)}<span class="pill">${w.bills.length}</span></h3><b>${T(w.bonus)}</b></div><div class="table-wrap card" style="padding:0"><table><thead><tr><th>বিল</th><th>সময়</th><th class="r">বিল মোট</th><th class="r">বোনাস</th></tr></thead><tbody>` +
    w.bills.map(b => `<tr><td>#${b.no}</td><td>${dt(b.at)}</td><td class="r">${T(b.total)}</td><td class="r"><b>${T(b.share)}</b>${b.with > 1 ? ` (${b.with} জনে ভাগ)` : ''}</td></tr>`).join('') + '</tbody></table></div>';
  $('wdet').scrollIntoView({ behavior: 'smooth' });
}
const wadd = G(async () => {
  const n = $('wn').value.trim();
  if (!n) throw new Error('ওয়েটারের নাম দিন');
  await api('/waiters', 'POST', { name: n });
  $('wn').value = '';
  await load(); await wp(); toast('ওয়েটার যোগ হয়েছে');
});
const wsetactive = G(async (id, active) => {
  const waiter = W.find(x => x._id === id);
  if (!confirm(waiter.name + (active ? '–কে চালু করবেন?' : '–কে বন্ধ করবেন?'))) return;
  await api('/waiters/' + id + '/status', 'PUT', { active });
  await load(); await wp();
  toast(active ? 'ওয়েটার চালু হয়েছে' : 'ওয়েটার বন্ধ হয়েছে');
});
const wdel = G(async id => {
  const w = WD.find(x => x.id === id); if (!confirm(w.name + ' কে তালিকা থেকে মুছবেন? (আগের বিল ঠিক থাকবে)')) return;
  await api('/waiters/' + id, 'DELETE'); await load(); await wp();
});

/* ---------- menu management ---------- */
const noPrice = m => !m.variants.length || m.variants.some(v => !(v.price > 0));
const count = c => M.filter(m => m.category === c).length;

function msec(k) {
  MSEC = k; MC = null; if (k) $('cn2s').value = k;
  document.querySelectorAll('#msec button').forEach(b => b.classList.toggle('on', b.dataset.s === k));
  mp();
}
function mp() {
  if (MC !== null && !CATS.includes(MC)) MC = null;
  const q = $('mq').value.trim().toLowerCase(), missing = M.filter(noPrice);
  const inSec = c => !MSEC || (CSEC[c] || 'bangla') === MSEC;
  $('npbox').hidden = !missing.length;
  $('npbox').innerHTML = `<b>${missing.length}টি আইটেমের দাম নেই</b><div>${missing.map(m => `<button onclick="iform('${m._id}')">${e(m.name)}<span>দাম দিন</span></button>`).join('')}</div>`;
  $('cs').innerHTML = `<button class="${MC === null ? 'on' : ''}" onclick="pick(-1)"><span>সব আইটেম</span><small>${M.filter(m => inSec(m.category)).length}</small></button>` +
    Object.keys(SECN).filter(k => !MSEC || k === MSEC).map(k => `<div class="sechead">${SECN[k]}</div>` + CATS.map((c, i) => [c, i]).filter(([c]) => (CSEC[c] || 'bangla') === k)
      .map(([c, i]) => `<button class="${MC === c ? 'on' : ''}" onclick="pick(${i})"><span>${e(c)}</span><small>${count(c)}</small></button>`).join('')).join('');
  $('mtitle').textContent = q ? 'খোঁজার ফলাফল' : MC === null ? (MSEC ? SECN[MSEC] : 'সব আইটেম') : MC;
  $('cdel').hidden = MC === null || !!q;
  const show = M.filter(m => q ? ((m.code || '') + ' ' + m.name + ' ' + (m.nameEn || '') + ' ' + m.category).toLowerCase().includes(q) : inSec(m.category) && (MC === null || m.category === MC));
  $('mcount').textContent = show.length;
  const cs = CATS.filter(c => show.some(m => m.category === c) || (!q && inSec(c) && (MC === c || MC === null)));
  $('pt').innerHTML = cs.map(c => {
    const l = show.filter(m => m.category === c).map(m => [m]).sort(byCode).map(([m]) => m);
    return `<div class="dayhead"><h3>${e(c)}<span class="pill">${l.length}</span></h3><span class="mu">${SECN[CSEC[c] || 'bangla']}</span></div>` + (l.length ? '<div class="cards">' + l.map(m => `<article class="pc">
      <div class="pc-top"><span class="av code">${m.code ? e(m.code) : '–'}</span><span class="pc-name"><b>${e(m.name)}</b>${m.nameEn && m.nameEn.toLowerCase() !== m.name.toLowerCase() ? `<span class="mu">${e(m.nameEn)}</span>` : ''}</span><button class="stb ${m.special ? 'on' : ''}" title="স্পেশাল" aria-pressed="${!!m.special}" onclick="spm('${m._id}')">★</button></div>
      ${m.variants.map(v => `<div class="pc-row ${v.price > 0 ? '' : 'np'}"><span>${m.variants.length > 1 ? e(v.label) : 'দাম'}</span><b>${v.price > 0 ? T(v.price) : 'দাম নেই'}</b></div>`).join('')}
      <div class="pc-acts"><button class="sm" onclick="iform('${m._id}')">এডিট</button><button class="del" onclick="idel('${m._id}')">মুছুন</button></div>
    </article>`).join('') + '</div>' : '<div class="blank">এই ক্যাটাগরিতে এখনো আইটেম নেই</div>');
  }).join('') || '<div class="blank">কোনো আইটেম পাওয়া যায়নি</div>';
}
function pick(i) { MC = i < 0 ? null : CATS[i]; if (MC !== null) $('cn2s').value = CSEC[MC] || 'bangla'; $('mq').value = ''; fclose(); mp(); window.scrollTo({ top: 0, behavior: 'smooth' }); }

function vr(label = '', price = '') {
  $('vrows').insertAdjacentHTML('beforeend', `<div class="vrw"><input class="vl" placeholder="সাইজ (যেমন হাফ/ফুল)" value="${e(label)}"><input class="vp" type="number" min="0" placeholder="দাম" value="${price}"><button class="del" onclick="vdel(this)">×</button></div>`);
  const r = $('vrows').lastElementChild; r.querySelector('.vl').value = label; r.querySelector('.vp').value = price;
}
function vdel(b) { b.parentElement.remove(); if (!$('vrows').children.length) vr(); }

function iform(id) {
  if (!CATS.length) return toast('আগে একটি ক্যাটাগরি যোগ করুন', 1);
  const m = M.find(x => x._id === id); ED = m ? m._id : null;
  $('pc').innerHTML = Object.keys(SECN).map(k => `<optgroup label="${SECN[k]}">` + CATS.filter(c => (CSEC[c] || 'bangla') === k).map(c => `<option>${e(c)}</option>`).join('') + '</optgroup>').join('');
  $('pc').value = m ? m.category : MC !== null ? MC : CATS[0];
  $('pcode').value = m ? (m.code || '') : nextCode($('pc').value);
  $('pen').value = m && m.nameEn ? m.nameEn : ''; $('pnote').value = m && m.note ? m.note : '';
  $('pn').value = m ? m.name : ''; $('ps').checked = !!(m && m.special); $('vrows').innerHTML = '';
  m && m.variants.length ? m.variants.forEach(v => vr(m.variants.length > 1 ? v.label : v.label === 'Full' ? '' : v.label, v.price || '')) : vr();
  $('ft').textContent = m ? 'আইটেম পরিবর্তন' : 'নতুন আইটেম'; $('fs').textContent = m ? 'পরিবর্তন সেভ করুন' : 'আইটেম যোগ করুন';
  $('fm').hidden = false; $('pn').focus({ preventScroll: true });
}
// next free code for a category: keeps the category's letter prefix (B, L, D, J, P... or plain number) and continues the highest number used anywhere with that prefix
function nextCode(cat) {
  const keys = M.filter(m => m.category === cat).map(m => codeKey(m.code)).filter(Boolean);
  let prefix = null;
  if (keys.length) { const cnt = {}; keys.forEach(k => cnt[k[0]] = (cnt[k[0]] || 0) + 1); prefix = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0]; }
  else if ((CSEC[cat] || 'bangla') === 'chinese') prefix = '';
  if (prefix === null) return '';
  const nums = M.map(m => codeKey(m.code)).filter(k => k && k[0] === prefix).map(k => k[1]);
  return prefix + ((nums.length ? Math.max(...nums) : 0) + 1);
}
function fclose() { $('fm').hidden = true; ED = null; }

let saving = false;
const padd = G(async () => {
  if (saving) return;
  const code = $('pcode').value.trim();
  const name = $('pn').value.trim(), category = $('pc').value;
  const rows = [...document.querySelectorAll('.vrw')].map(r => ({ label: r.querySelector('.vl').value.trim(), price: r.querySelector('.vp').value })).filter(v => v.label || v.price !== '');
  if (!name) throw new Error('আইটেমের নাম দিন');
  if (!rows.length || rows.some(v => !(+v.price > 0))) throw new Error('প্রতিটি সাইজের সঠিক দাম দিন');
  const body = { code, name, nameEn: $('pen').value.trim(), note: $('pnote').value.trim(), category, special: $('ps').checked, variants: rows.map(v => ({ label: v.label || 'Full', price: +v.price })) };
  const editing = ED;
  saving = true;
  try { await api(editing ? '/items/' + editing : '/items', editing ? 'PUT' : 'POST', body); } finally { saving = false; }
  MC = category; $('mq').value = ''; await load();
  if (editing) fclose(); else { $('pcode').value = nextCode(category); $('pn').value = ''; $('pen').value = ''; $('pnote').value = ''; $('ps').checked = false; $('vrows').innerHTML = ''; vr(); $('pc').value = category; $('pn').focus(); }
  toast(editing ? 'আইটেম আপডেট হয়েছে' : name + ' যোগ হয়েছে');
});

const spm = G(async id => {
  const m = M.find(x => x._id === id), on = !m.special;
  await api('/items/special', 'PUT', { name: m.name, special: on });
  M.forEach(x => { if (x.name === m.name) x.special = on; }); rm(); mp();
});

const idel = G(async id => {
  const m = M.find(x => x._id === id); if (!confirm(m.name + ' মেনু থেকে মুছবেন?')) return;
  await api('/items/' + id, 'DELETE'); if (ED === id) fclose(); await load(); toast('আইটেম মোছা হয়েছে');
});

/* categories */
const cadd = G(async () => {
  const name = $('cn2').value.trim(); if (!name) throw new Error('ক্যাটাগরির নাম দিন');
  await api('/categories', 'POST', { name, section: $('cn2s').value }); $('cn2').value = ''; MC = name; $('mq').value = ''; fclose(); await load(); toast('ক্যাটাগরি যোগ হয়েছে');
});

async function cremove(query) {
  await api('/categories?' + new URLSearchParams({ name: DC, ...query }), 'DELETE');
  $('dlg').close(); MC = null; fclose(); await load(); toast('ক্যাটাগরি মোছা হয়েছে');
}

const cdl = G(async () => {
  DC = MC; const n = count(DC);
  if (!n) { if (confirm(DC + ' ক্যাটাগরি মুছবেন?')) await cremove({}); return; }
  const others = CATS.filter(c => c !== DC);
  $('dt').textContent = DC + ' মুছবেন?'; $('dm').textContent = `এই ক্যাটাগরিতে ${n}টি আইটেম আছে।`;
  $('dmv').innerHTML = others.map(c => `<option>${e(c)}</option>`).join('');
  $('dmv').closest('.f').hidden = !others.length; $('dlg').showModal();
});

const cdgo = G(async withItems => {
  if (withItems && !confirm(`${DC} ও এর ${count(DC)}টি আইটেম স্থায়ীভাবে মুছবেন?`)) return;
  await cremove(withItems ? { withItems: 1 } : { moveTo: $('dmv').value });
});

boot();