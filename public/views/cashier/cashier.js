const api = (u, m = 'GET', b, cancel) => {
  const headers = { 'Content-Type': 'application/json' };
  const token = localStorage.getItem('ctoken');
  if (token) headers.Authorization = 'Bearer ' + token;
  if (window.adminToken) headers['X-Admin-Token'] = window.adminToken;
  let signal = AbortSignal.timeout ? AbortSignal.timeout(30000) : undefined; // উত্তর না এলে অনন্তকাল অপেক্ষা নয়
  if (cancel) { // অন্য তারিখ বাছলে আগের অনুরোধ বাতিল
    const both = new AbortController();
    const stop = () => both.abort();
    cancel.addEventListener('abort', stop);
    signal?.addEventListener('abort', stop);
    if (cancel.aborted) stop();
    signal = both.signal;
  }
  // চলমান বিলের সিঙ্ক ছাড়া যেকোনো সেভে জমানো তথ্য বাতিল
  const writes = m !== 'GET' && !u.startsWith('/drafts');
  if (writes) FPCache.clear();
  return fetch('/cashier/api' + u, { method: m, headers, signal, body: b ? JSON.stringify(b) : undefined }).catch(error => {
    if (cancel?.aborted) throw error;
    throw new Error('ইন্টারনেট বা সার্ভার সংযোগ নেই। সেভ হয়েছে কিনা “সব বিক্রি” দেখে আবার চেষ্টা করুন।');
  }).then(async r => {
    const d = await r.json().catch(() => ({ error: `সার্ভার সমস্যা (${r.status})। আবার চেষ্টা করুন।` }));
    if (r.ok && d.error) throw new Error(d.error);
    if (!r.ok) {
      if (r.status === 401 || (r.status === 403 && u === '/auth/session')) {
        showLogin();
      }
      if (d.code === 'ADMIN_EXPIRED') window.exitAdmin?.();
      if (d.code === 'PRICE_CHANGED') load(); // মেনুর দাম বদলেছে: নতুন দাম আনা
      throw Object.assign(new Error(d.error || 'সমস্যা হয়েছে'), { code: d.code });
    }
    return d;
  }).finally(() => { if (writes) FPCache.clear(); });
};

const cachedGet = (url, ttl, signal) => FPCache.get(url, ttl, s => api(url, 'GET', undefined, s), signal);
// তথ্য আসার আগে পুরোনো তারিখের হিসাব ঝাপসা থাকে, তাতে ক্লিক বা প্রিন্ট করা যায় না
const setBusy = (ids, on) => ids.forEach(id => {
  const el = typeof id === 'string' ? document.querySelector(id) : id;
  if (!el) return;
  el.style.opacity = on ? '.45' : '';
  el.style.pointerEvents = on ? 'none' : '';
  el.setAttribute('aria-busy', on);
});

const $ = id => document.getElementById(id);
const e = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const T = n => '৳' + (Math.round(n * 100) / 100).toLocaleString('en-US');

let M = [], W = [], CATS = [], CSEC = {}, CL = [], SEC = 'bangla';
let gone = [], sel = new Set(), cart = [], bill = null, dirty = true, Q = '', H = [], WD = [], tm;
let CURRENT_USER = null, clockTimer = null;
let DR = [], CUR = 0, PQ = 0, printing = false;
let slipResizerInitialized = false;
const SLIP_WIDTH_KEY = 'fpCashierSlipWidth';
let cashGiven = '';
let tableNo = '';
// ২৪–২৮ নম্বর আসলে পার্সেল ১–৫ (সার্ভার ১–৩০ পর্যন্ত টেবিল নম্বর নেয়)
const PARCEL_NOS = ['24', '25', '26', '27', '28'];
const PARCEL_DESKS = PARCEL_NOS.slice(0, 3); // কিচেনের P1–P3; ২৭, ২৮ শুধু পুরনো বিলের নামের জন্য
const isParcelNo = n => PARCEL_NOS.includes(String(n));
const bnNo = n => String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
const tableName = n => !n ? 'পার্সেল' : isParcelNo(n) ? 'পার্সেল ' + bnNo(PARCEL_NOS.indexOf(String(n)) + 1) : 'টেবিল ' + n;
const tableShort = n => isParcelNo(n) ? 'P' + (PARCEL_NOS.indexOf(String(n)) + 1) : n;
// KOT ও সেভের সাথে অটো প্রিন্ট Super Admin থেকে চালু/বন্ধ হয়; সার্ভার থেকে না জানা পর্যন্ত বন্ধ
let KOT_ON = false, PRINT_ON = false;
document.body.classList.add('no-kot');
function applyPrinter(s) {
  if (typeof s.kotOn !== 'boolean') return;
  KOT_ON = s.kotOn;
  PRINT_ON = s.printOn === true;
  document.body.classList.toggle('no-kot', !KOT_ON);
  if (!printing) ['print-btn', 'print-btn-m'].forEach(id => {
    const span = $(id) && $(id).querySelector('span');
    if (span) span.textContent = printLabel();
  });
}
// রসিদের সেটিং। আসল ৮০মিমি রোলে পরীক্ষা করে এখানে বদলান
const MIN_RECEIPT_HEIGHT_MM = 110;
const RECEIPT_CREDIT = 'Powered by Sohidul Islam Soikot'; // খালি '' রাখলে ছাপা হবে না
let disc = { type: 'tk', value: '' };
const noDisc = () => ({ type: 'tk', value: '' });
let CAT = '';
const DAY = { h: '', w: '' }; // '' = আজ (রাত ১২টার পর নিজে থেকেই নতুন তারিখ)
let PH = { id: {}, name: {} }; // কর্মীদের ছবি

try { const sv = localStorage.getItem('fpSec'); if (sv === 'bangla' || sv === 'chinese') SEC = sv; } catch (_) { }
let PREF = SEC; // ক্যাশিয়ারের বাছা বিভাগ
try { localStorage.removeItem('fpUse'); } catch (_) { }
const SECN = { bangla: 'বাংলা', chinese: 'চাইনিজ' };

function initSlipResizer() {
  if (slipResizerInitialized) return;
  const pos = document.querySelector('#pg-bill .pos');
  const slip = $('slip'), handle = $('slip-resizer');
  if (!pos || !slip || !handle) return;
  slipResizerInitialized = true;

  const limits = () => ({
    min: 360,
    max: Math.max(360, Math.min(680, pos.clientWidth - 320))
  });
  const setWidth = (value, save) => {
    const { min, max } = limits();
    const width = Math.round(Math.max(min, Math.min(max, value)));
    pos.style.setProperty('--cashier-slip-width', width + 'px');
    handle.setAttribute('aria-valuemin', String(min));
    handle.setAttribute('aria-valuemax', String(max));
    handle.setAttribute('aria-valuenow', String(width));
    if (save) {
      try { localStorage.setItem(SLIP_WIDTH_KEY, String(width)); } catch (_) { }
    }
    return width;
  };
  const restoreWidth = () => {
    if (window.innerWidth <= 1024) return;
    let stored = 0;
    try { stored = Number(localStorage.getItem(SLIP_WIDTH_KEY)); } catch (_) { }
    if (Number.isFinite(stored) && stored > 0) setWidth(stored, false);
    else {
      const { min, max } = limits();
      handle.setAttribute('aria-valuemin', String(min));
      handle.setAttribute('aria-valuemax', String(max));
      handle.setAttribute('aria-valuenow', String(Math.round(slip.getBoundingClientRect().width)));
    }
  };
  restoreWidth();

  let drag = null;
  handle.addEventListener('pointerdown', event => {
    if (window.innerWidth <= 1024 || event.button !== 0) return;
    event.preventDefault();
    drag = { x: event.clientX, width: slip.getBoundingClientRect().width };
    document.body.classList.add('pos-resizing');
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener('pointermove', event => {
    if (!drag) return;
    setWidth(drag.width - (event.clientX - drag.x), false);
  });
  const finishResize = () => {
    if (!drag) return;
    setWidth(slip.getBoundingClientRect().width, true);
    drag = null;
    document.body.classList.remove('pos-resizing');
  };
  handle.addEventListener('pointerup', finishResize);
  handle.addEventListener('pointercancel', finishResize);
  handle.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const current = slip.getBoundingClientRect().width;
    const { min, max } = limits();
    const width = event.key === 'Home' ? min
      : event.key === 'End' ? max
        : current + (event.key === 'ArrowLeft' ? 24 : -24);
    setWidth(width, true);
  });
  window.addEventListener('resize', restoreWidth);
}

/* ---------- PWA Install & Update ---------- */
let installPrompt = null;
let installedThisSession = false;
const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches
  || window.navigator.standalone === true
  || installedThisSession;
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

function syncAppInstallButton() {
  document.querySelectorAll('.app-install-btn').forEach(button => { button.hidden = isInstalled(); });
}

document.querySelectorAll('.app-install-btn').forEach(button => button.addEventListener('click', () => {
  if (isInstalled()) return syncAppInstallButton();
  updateInstallHelp();
  $('install-help').showModal();
}));
syncAppInstallButton();

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
  updateInstallHelp();
});

window.addEventListener('appinstalled', () => {
  installedThisSession = true;
  installPrompt = null;
  const dialog = $('install-help');
  if (dialog) { if (dialog.open) dialog.close(); dialog.hidden = true; }
  syncAppInstallButton();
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

async function registerPwaServiceWorker() {
  const rootScope = new URL('/', location.origin).href;
  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(registrations.filter(r => r.scope !== rootScope).map(r => r.unregister()));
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

let loadedAt = 0, photosAt = 0;
const load = G(async () => {
  [M, W, CL] = await Promise.all([api('/menu'), api('/waiters'), api('/categories')]);
  CL.sort((a, b) => Object.keys(SECN).indexOf(a.section) - Object.keys(SECN).indexOf(b.section));
  CATS = CL.map(c => c.name);
  CSEC = Object.fromEntries(CL.map(c => [c.name, c.section]));
  rm(); rw(); ri(dirty);
  loadedAt = Date.now();
});

// ম্যানেজার মেনু বা দাম বদলালে পাতা রিফ্রেশ ছাড়াই ক্যাশিয়ারে আসে: ৩০ সেকেন্ড পরপর ও পাতায় ফিরলে মিলিয়ে দেখা
let menuSig = null;
async function syncMenu() {
  if (document.hidden || $('pg-bill').hidden) return;
  try {
    const sig = JSON.stringify(await Promise.all([api('/menu'), api('/categories')]));
    const changed = menuSig !== null && sig !== menuSig;
    menuSig = sig;
    if (changed) await load();
  } catch (_) { } // নেট না থাকলে আগের মেনুই থাকবে, পরেরবার আবার চেষ্টা
}
setInterval(syncMenu, 30000);
document.addEventListener('visibilitychange', syncMenu);

function updateClock() {
  const c = $('clock');
  if (c) c.textContent = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}

function init() {
  setDay('h', '');
  setDay('w', '');
  updateClock();
  clearInterval(clockTimer);
  clockTimer = setInterval(updateClock, 1000);
  show(curDraft());
}

function showLogin() { location.replace('/?role=cashier'); }

async function enterApp(user) {
  CURRENT_USER = user;
  const uSecs = Array.isArray(user && user.section) ? user.section : [];

  $('login-screen').hidden = true;
  $('app-header').hidden = false;
  $('app-main').hidden = false;
  initSlipResizer();
  $('who').textContent = user.name;
  $('who').title = user.staffRole || '';
  paintMe();
  loadPhotos();
  restoreDrafts();
  init();
  await load();
  syncMenu();
  go('bill', false);
  const switches = await api('/departments').catch(() => ({}));
  if ('banglaOn' in switches) applyDept(switches.banglaOn); // নেট সমস্যায় আগের সুইচই থাকে
  applyPrinter(switches);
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
    const response = await fetch('/cashier/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ staffId: $('login-id').value.trim(), pin: $('login-pin').value })
    });
    const auth = await response.json();
    if (!response.ok) throw new Error(auth.error || 'প্রবেশ করা যায়নি।');
    const identityResponse = await fetch('/cashier/api/auth/session', {
      headers: { Authorization: 'Bearer ' + auth.token }
    });
    const identity = await identityResponse.json();
    if (!identityResponse.ok) throw new Error(identity.error || 'এই কর্মী ক্যাশিয়ার হিসেবে প্রবেশ করতে পারবেন না।');
    if (!identity.user) throw new Error('ক্যাশিয়ারের পরিচয় যাচাই করা যায়নি।');
    localStorage.setItem('ctoken', auth.token);
    localStorage.removeItem('csid');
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
  localStorage.removeItem('ctoken');
  localStorage.removeItem('csid');
  location.replace('/?choose');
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

const PG = ['bill', 'hist', 'wtr', 'anl'];
function go(p, refresh = true) {
  if (!PG.includes(p)) p = 'bill';
  PG.forEach(x => {
    $('pg-' + x).hidden = x !== p;
    $('n-' + x).classList.toggle('on', x === p);
  });
  document.querySelectorAll('.bn-item').forEach(el => el.classList.toggle('on', el.dataset.page === p));
  if (p !== 'bill') closeSlipSheet();
  // ৩০ সেকেন্ডের মধ্যে আনা মেনু আবার আনা হয় না
  if (p === 'bill' && refresh && Date.now() - loadedAt > 30000) load();
  // রাত ১২টার পরেও "আজ" যেন নতুন তারিখই দেখায়
  if (p === 'hist') { setDay('h', DAY.h); loadPhotos(); hl(); }
  if (p === 'wtr') { setDay('w', DAY.w); loadPhotos(); wp(); }
  if (p === 'anl') al();
  $('tabbar').hidden = p !== 'bill';
  document.body.classList.remove('has-tabs');
  if (p === 'bill') { renderDesk(); window.showFloor?.(); }
  window.scrollTo(0, 0);
  return false;
}

/* ---------- Billing: Menu ---------- */
const secOf = m => CSEC[m.category] || m.section || 'bangla';
const availableInSection = (m, section) => FPCalc.isMenuItemAvailableInSection(secOf(m), section);
/* ---------- Smart Fast Search (Code + Bangla + English + Banglish) ---------- */
const toEnDigits = s => String(s || '').replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d));
const normText = s => toEnDigits(s).normalize('NFC').replace(/[\u200c\u200d]/g, '').toLowerCase().trim();

// রেস্টুরেন্টের সাধারণ বাংলা / বাংলিশ / ইংরেজি সমার্থক শব্দ
const ALIAS_GROUPS = [
  ['chicken', 'murgi', 'morgi', 'মুরগি', 'মুরগী', 'চিকেন'],
  ['beef', 'goru', 'গরু', 'বিফ'],
  ['mutton', 'khasi', 'khashi', 'খাসি', 'খাসী', 'মাটন'],
  ['duck', 'hash', 'hans', 'হাঁস', 'হাস'],
  ['fish', 'mach', 'machh', 'মাছ'],
  ['ilish', 'hilsa', 'ইলিশ'],
  ['rui', 'rohu', 'রুই'],
  ['katla', 'catla', 'কাতলা'],
  ['chingri', 'prawn', 'shrimp', 'চিংড়ি', 'চিংড়ি'],
  ['egg', 'dim', 'ডিম'],
  ['rice', 'bhat', 'vat', 'ভাত', 'রাইস', 'চাল', 'চাউল'],
  ['biryani', 'biriyani', 'birani', 'বিরিয়ানি', 'বিরিয়ানি'],
  ['kacchi', 'kacci', 'kachi', 'কাচ্চি'],
  ['tehari', 'tehri', 'তেহারি'],
  ['polao', 'pulao', 'pulaw', 'পোলাও'],
  ['khichuri', 'kichuri', 'khichri', 'খিচুড়ি', 'খিচুড়ি'],
  ['fried', 'fry', 'ফ্রাই', 'ভাজা'],
  ['bhaji', 'vaji', 'ভাজি'],
  ['bhorta', 'borta', 'vorta', 'ভর্তা'],
  ['bhuna', 'vuna', 'ভুনা'],
  ['roast', 'rost', 'রোস্ট'],
  ['korma', 'kurma', 'কোর্মা', 'কোরমা'],
  ['rezala', 'রেজালা'],
  ['jhol', 'ঝোল'],
  ['curry', 'kari', 'কারি'],
  ['dal', 'daal', 'dahl', 'lentil', 'ডাল', 'ডাউল'],
  ['paratha', 'porota', 'parota', 'পরোটা'],
  ['ruti', 'roti', 'রুটি'],
  ['naan', 'nan', 'নান'],
  ['soup', 'sup', 'স্যুপ', 'সুপ'],
  ['noodles', 'nudel', 'chowmein', 'নুডুলস', 'চাউমিন'],
  ['pasta', 'পাস্তা'],
  ['burger', 'bargar', 'বার্গার'],
  ['pizza', 'pija', 'পিৎজা', 'পিজ্জা'],
  ['roll', 'রোল'],
  ['sandwich', 'স্যান্ডউইচ'],
  ['momo', 'মোমো'],
  ['kabab', 'kebab', 'কাবাব'],
  ['tikka', 'টিকা', 'টিক্কা'],
  ['grill', 'gril', 'গ্রিল'],
  ['tandoori', 'tanduri', 'তন্দুরি'],
  ['juice', 'jus', 'জুস'],
  ['shorbot', 'sorbot', 'শরবত'],
  ['lassi', 'lacchi', 'লাচ্ছি', 'লাস্যি'],
  ['borhani', 'বোরহানি'],
  ['tea', 'cha', 'চা'],
  ['coffee', 'kofi', 'কফি'],
  ['water', 'pani', 'পানি'],
  ['drinks', 'soda', 'cold', 'soft', 'কোল্ড', 'ড্রিংকস'],
  ['doi', 'curd', 'yogurt', 'দই'],
  ['firni', 'phirni', 'ফিরনি'],
  ['payesh', 'পায়েস', 'পায়েস'],
  ['salad', 'সালাদ'],
  ['set', 'combo', 'platter', 'সেট', 'কম্বো', 'প্ল্যাটার'],
  ['breakfast', 'nasta', 'sokal', 'নাস্তা', 'সকাল'],
  ['lunch', 'dupur', 'দুপুর'],
  ['dinner', 'rat', 'রাত'],
  ['vegetable', 'sobji', 'sabji', 'veg', 'সবজি'],
  ['potato', 'alu', 'আলু'],
  ['begun', 'brinjal', 'eggplant', 'বেগুন'],
  ['shutki', 'sutki', 'শুঁটকি', 'শুটকি'],
  ['kolija', 'liver', 'কলিজা'],
  ['paya', 'nihari', 'পায়া', 'নিহারি'],
  ['halim', 'haleem', 'হালিম'],
  ['sweet', 'mishti', 'misti', 'মিষ্টি'],
  ['milk', 'dudh', 'দুধ'],
  ['lemon', 'lebu', 'লেবু'],
  ['mango', 'am', 'aam', 'আম'],
  ['malai', 'মালাই'],
  ['thai', 'থাই'],
  ['corn', 'কর্ন'],
  ['wonton', 'onthon', 'ওন্থন']
];

const ALIAS_MAP = new Map();
ALIAS_GROUPS.forEach(group => {
  const norm = group.map(normText);
  norm.forEach(term => {
    const existing = ALIAS_MAP.get(term) || [];
    ALIAS_MAP.set(term, [...new Set([...existing, ...norm])]);
  });
});

const menuCode = m => m.code || '';
function codeKey(c) {
  const m = /^([A-Za-z]*)(\d+)$/.exec(String(c || '').trim());
  return m ? [m[1].toUpperCase(), +m[2]] : null;
}
function byCode([a], [b]) {
  const x = codeKey(a.code), y = codeKey(b.code);
  if (x && y) return x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1];
  return x ? -1 : y ? 1 : 0;
}

let SUG = [], SUG_IDX = 0;

// সার্চের নিয়ম /shared/js/menu-search.js-এ
function findMenu(raw) {
  const r = FPMenuSearch.search(M, raw, { aliases: ALIAS_MAP, inSection: m => availableInSection(m, SEC), compare: (a, b) => byCode([a], [b]) });
  // বাংলা বিভাগে চাইনিজ আইটেম আসে না
  if (r && r.list) r.list = r.list.filter(([m]) => availableInSection(m, curSection()));
  return r;
}
const isExact = q => { const r = findMenu(q); return !!(r && r.exact); };

function itemRow(m, i, fn, big) {
  const code = menuCode(m);
  const en = m.nameEn && m.nameEn.toLowerCase() !== m.name.toLowerCase() ? `<small class="en">${e(m.nameEn)}</small>` : '';
  const note = m.note ? `<small class="nt">${e(m.note)}</small>` : '';
  const sn = FPCalc.stars(m.special);
  const sp = sn ? `<span class="sp-badge" title="স্টার আইটেম (প্রতি পিসে +৳${sn * 5} বোনাস)">${'★'.repeat(sn)}</span>` : '';
  const btns = m.variants.map((v, j) =>
    `<button type="button" onclick="${fn}(${i},${j})">${m.variants.length > 1 ? '<small>' + e(v.label) + '</small>' : ''}৳${unitPrice(v, m) || '?'}</button>`
  ).join('');
  return `<div class="ir${big ? ' big' : ''}">
    <span class="nm">
      <span class="icode">${code ? e(code) : '–'}</span>
      <span class="nx"><span class="nx-top">${e(m.name)}${sp}</span>${en}${note}</span>
    </span>
    <span class="pv">${btns}</span>
  </div>`;
}

// ---- প্রিয় আইটেম (বেশি বিক্রি হয় এমন আইটেম নিজের মতো সাজানো; এই ডিভাইসের ব্রাউজারে সেভ থাকে) ----
let FAV = [];
try { FAV = JSON.parse(localStorage.getItem('fpFav') || '[]'); if (!Array.isArray(FAV)) FAV = []; } catch (_) { FAV = []; }
const favKey = m => String(m._id || m.name);
const saveFav = () => { try { localStorage.setItem('fpFav', JSON.stringify(FAV)); } catch (_) { } };
const favList = () => FAV.map(k => { const i = M.findIndex(m => favKey(m) === k); return i < 0 ? null : [M[i], i]; }).filter(Boolean);
function favBar() {
  const l = favList();
  const cards = l.map(([m, i]) => gridCard(m, i, 0, true)).join('');
  return `<div class="favbar${l.length ? '' : ' empty'}" id="favbar"><span class="favtag">⭐ প্রিয়</span>${cards || '<span class="favhint">বেশি বিক্রি হওয়া আইটেম এখানে টেনে এনে ছাড়ুন (অথবা কার্ডের কোণার ☆ চাপুন)</span>'}</div>`;
}

const starBtn = (m, fav) => fav
  ? `<span class="gfx" role="button" tabindex="-1" title="প্রিয় থেকে সরান">×</span>`
  : `<span class="gfstar${FAV.includes(favKey(m)) ? ' on' : ''}" role="button" tabindex="-1" title="প্রিয়তে যোগ/বাদ">${FAV.includes(favKey(m)) ? '★' : '☆'}</span>`;

function gridCard(m, i, ci, fav) {
  const itemCode = menuCode(m);
  const sn = FPCalc.stars(m.special);
  const sp = sn ? `<b class="gstar" title="প্রতি পিসে +৳${sn * 5} বোনাস">${'★'.repeat(sn)}</b>` : '';
  const code = itemCode ? `<i class="gcode">${e(itemCode)}</i>` : '';
  if (m.variants.length === 1) {
    const v = m.variants[0], tip = `${m.name} — ৳${unitPrice(v, m) || '?'}`;
    return `<button type="button" class="gc gb${fav ? ' gfav' : ''}" draggable="true" data-fk="${e(favKey(m))}" title="${e(tip)}" onclick="add(${i},0)">${code}<span class="gn">${e(m.name)}</span>${sp}${starBtn(m, fav)}</button>`;
  }
  const vb = m.variants.map((v, j) => `<button type="button" class="gb gv" title="${e(m.name + ' (' + v.label + ') — ৳' + (unitPrice(v, m) || '?'))}" onclick="add(${i},${j})">${e(v.label)}</button>`).join('');
  return `<div class="gc gmulti${fav ? ' gfav' : ''}" draggable="true" data-fk="${e(favKey(m))}">${code}<span class="gn">${e(m.name)}</span>${sp}${starBtn(m, fav)}<span class="gvs">${vb}</span></div>`;
}

function rm() {
  const all = M.map((m, i) => [m, i]), res = findMenu(Q);
  const pool = res ? res.list : all.filter(([m]) => availableInSection(m, SEC) && inMenuTab(m));
  const inCat = c => pool.filter(([m]) => m.category === c).sort(byCode);
  const cats = CATS.filter(c => inCat(c).length);
  if (CAT && !cats.includes(CAT)) CAT = '';

  $('secs').innerHTML = menuTabs();

  $('catpick').innerHTML = `<option value="">সব ক্যাটাগরি (${pool.length})</option>` +
    cats.map(c => `<option value="${e(c)}"${c === CAT ? ' selected' : ''}>${e(c)} (${inCat(c).length})</option>`).join('');
  $('catpick').disabled = !cats.length;

  const gridMode = !res && SEC === 'bangla';
  const shown = CAT ? [CAT] : cats;
  $('grid').innerHTML = (gridMode ? favBar() : '') + (gridMode ? (shown.length
    ? `<section class="cat cg"><div class="gx">${shown.map(c => inCat(c).map(([m, i]) => gridCard(m, i, cats.indexOf(c))).join('')).join('')}</div></section>`
    : '<p class="mu pad">কোনো আইটেম পাওয়া যায়নি</p>') : ((CAT ? [CAT] : cats).map(c => {
    const l = inCat(c), codes = l.map(([m]) => menuCode(m)).filter(Boolean);
    const range = codes.length > 1 ? `${e(codes[0])}–${e(codes[codes.length - 1])}` : codes.length ? e(codes[0]) : '';
    const lab = l.reduce((a, [m]) => m.variants.length > a.length ? m.variants.map(v => v.label) : a, []);
    const where = res ? ` · ${SECN[CSEC[c] || 'bangla']}` : '';
    return `<section class="cat${!res && SEC === 'bangla' ? ' cg' : ''}">
      <h2>${e(c)}${range ? `<span class="cat-range">${range}</span>` : ''}<small class="lab">${lab.length > 1 ? e(lab.join(' / ')) : ''}${where}</small></h2>
      ${!res && SEC === 'bangla' ? `<div class="gx">${l.map(([m, i]) => gridCard(m, i)).join('')}</div>` : `<div class="ix">${l.map(([m, i]) => itemRow(m, i, 'add', res && res.exact)).join('')}</div>`}
    </section>`;
  }).join('') || '<p class="mu pad">কোনো আইটেম পাওয়া যায়নি</p>'));
  markQty();
  fitGrid();
  renderSuggest(res);
  window.renderMenu?.();
}

// ফাস্ট POS সাজেশন লিস্ট: প্রথমটা নিজে থেকে সিলেক্টেড, ↑ ↓ দিয়ে ঘোরানো যায়, Enter চাপলে সাথে সাথে এন্ট্রি
// লেখা অংশটি নামের মধ্যে রঙ করে দেখায়
const markHit = text => FPMenuSearch.mark(Q, text, e, ALIAS_MAP);

function renderSuggest(res) {
  const box = $('suggest');
  if (!res) {
    SUG = [];
    SUG_IDX = 0;
    box.hidden = true;
    box.innerHTML = '';
    return;
  }
  SUG = [];
  for (const [m, i, only] of res.list) {
    const itemSec = secOf(m);
    const other = itemSec !== SEC;
    for (let j = 0; j < m.variants.length; j++) {
      if (SUG.length >= 30) break;
      if (only !== undefined && j !== only) continue; // সার্চে সাইজ লিখলে শুধু সেটি
      SUG.push({ i, j, m, v: m.variants[j], other, itemSec });
    }
    if (SUG.length >= 30) break;
  }
  SUG_IDX = 0;
  box.hidden = false;
  if (!SUG.length) {
    box.innerHTML = '<div class="sg-empty">কোনো আইটেম পাওয়া যায়নি — অন্য নাম, কোড বা বাংলিশে লিখুন</div>';
    return;
  }
  const rows = SUG.map((s, k) => {
    const code = menuCode(s.m);
    const varLbl = s.m.variants.length > 1 ? `<em class="sg-var">${e(s.v.label)}</em>` : '';
    const secBadge = s.other ? `<em class="sg-sec">${s.itemSec === 'chinese' ? 'চাইনিজ' : 'বাংলা'}</em>` : '';
    const qtyTag = PQ ? `<em class="sg-qty">×${PQ}</em>` : '';
    return `<div class="sg${k === SUG_IDX ? ' on' : ''}" role="option" aria-selected="${k === SUG_IDX}" data-sg="${k}" onmouseenter="setSugIdx(${k})" onmousedown="event.preventDefault()" onclick="pickSug(${k})">
      <i class="sg-code">${e(code || '–')}</i>
      <span class="sg-name"><b>${markHit(s.m.name)}</b>${varLbl}${secBadge}${qtyTag}</span>
      <span class="sg-price">${T(unitPrice(s.v, s.m))}</span>
    </div>`;
  }).join('');
  box.innerHTML = `<div class="sg-count">${SUG.length >= 30 ? 'প্রথম ৩০টি ফলাফল, আরও লিখলে কমবে' : bnNo(SUG.length) + 'টি ফলাফল'}</div><div class="sg-list" role="listbox">${rows}</div>`;
  const first = box.querySelector('.sg.on');
  if (first) first.scrollIntoView({ block: 'nearest' });
}

function setSugIdx(k) {
  if (!SUG.length) return;
  const next = ((k % SUG.length) + SUG.length) % SUG.length;
  if (next === SUG_IDX) return;
  const box = $('suggest');
  const prevEl = box.querySelector('.sg.on');
  if (prevEl) { prevEl.classList.remove('on'); prevEl.setAttribute('aria-selected', 'false'); }
  SUG_IDX = next;
  const nextEl = box.querySelector(`.sg[data-sg="${next}"]`);
  if (nextEl) {
    nextEl.classList.add('on');
    nextEl.setAttribute('aria-selected', 'true');
    nextEl.scrollIntoView({ block: 'nearest' });
  }
}

function pickSug(k = SUG_IDX) {
  const s = SUG[k];
  if (!s) return;
  add(s.i, s.j, true);
  clearQ();
}

document.addEventListener('click', ev => {
  if (ev.target instanceof Element && ev.target.closest('#bill-top')) return;
  const box = $('suggest');
  if (box) box.hidden = true;
});
document.addEventListener('focusin', ev => {
  if (ev.target === $('q') && Q.trim() && SUG.length) {
    const box = $('suggest');
    if (box) box.hidden = false;
  }
});

// বাংলা গ্রিড: স্ক্রিনের উচ্চতা অনুযায়ী কার্ডের উচ্চতা ঠিক করে, যেন সব আইটেম ঠিক এক স্ক্রিনে ভরে যায় (নিচে ফাঁকা/স্ক্রল নয়)
function fitGrid() {
  const g = $('grid'); if (!g) return;
  const reset = () => { g.style.removeProperty('--gh'); g.style.removeProperty('--gf'); };
  const boxes = [...g.querySelectorAll('.cat.cg .gx')];
  if (!boxes.length || innerWidth < 1025) return reset();
  g.style.setProperty('--gh', '40px'); g.style.removeProperty('--gf');
  const cols = Math.max(1, getComputedStyle(boxes[0]).gridTemplateColumns.split(' ').length);
  const gap = parseFloat(getComputedStyle(boxes[0]).rowGap) || 6;
  const rows = boxes.map(b => Math.ceil(b.children.length / cols));
  const R = rows.reduce((a, b) => a + b, 0);
  const overhead = g.scrollHeight - boxes.reduce((a, b) => a + b.offsetHeight, 0);
  const top = g.getBoundingClientRect().top + scrollY;
  const gaps = rows.reduce((a, r) => a + Math.max(0, r - 1) * gap, 0);
  const avail = innerHeight - top - overhead - gaps - 30;
  const gh = Math.max(38, Math.min(110, Math.floor(avail / R)));
  g.style.setProperty('--gh', gh + 'px');
  g.style.setProperty('--gf', gh >= 62 ? '1.04rem' : gh >= 52 ? '.96rem' : gh >= 44 ? '.9rem' : '.82rem');
}
addEventListener('resize', () => fitGrid());
setTimeout(fitGrid, 400);

function setCat(c) { CAT = c; rm(); }
// চাইনিজ ফ্লোরে দুই মেনু: '' = সব, 'bangla' বা 'chinese' = শুধু সেটি (ফ্লোর বদলায় না)
let MF = '';
const inMenuTab = m => SEC !== 'chinese' || !MF || secOf(m) === MF;
function setMenuTab(k) { MF = k; CAT = ''; rm(); }
function menuTabs() {
  if (SEC !== 'chinese') return '';
  const count = k => M.filter(m => !k || secOf(m) === k).length;
  return [['', 'সব'], ['bangla', 'বাংলা মেনু'], ['chinese', 'চাইনিজ মেনু']].map(([k, label]) =>
    `<button type="button" class="${MF === k ? 'on' : ''}" onclick="setMenuTab('${k}')">${label}<small>${count(k)}</small></button>`).join('');
}
// ফ্লোর বদল: চলমান বিল নিজের ফ্লোরেই থাকে, পর্দায় অন্য ফ্লোরের টেবিল, ওয়েটার, মেনু ও হিসাব আসে
function setSec(k) {
  if (printing || k === curSection() || (k === 'bangla' && !BANGLA_ON)) return;
  SEC = PREF = k; CAT = ''; MF = '';
  try { localStorage.setItem('fpSec', k); } catch (_) { }
  Q = ''; PQ = 0; $('q').value = '';
  syncSearchUi();
  let d = curDraft();
  const busy = !isBlank(d);
  if (busy) {
    d = DR.find(isBlank);
    if (!d) DR.push(d = newDraft());
  }
  Object.assign(d, { sec: k, ws: [], tableNo: '', dc: noDisc(), cashGiven: '', parcel: false });
  show(d);
  rm();
  window.clearKotMini?.();
  window.showFloor?.();
  if (!$('pg-hist').hidden) hl();
  if (!$('pg-wtr').hidden) wp();
  if (!$('pg-anl').hidden) al();
}

function markQty() {
  const grid = $('grid'); if (!grid) return;
  grid.querySelectorAll('button[onclick^="add("]').forEach(b => {
    const mm = /\((\d+),(\d+)/.exec(b.getAttribute('onclick')), m = M[+mm[1]];
    if (!m) return;
    const v = m.variants[+mm[2]], n = m.name + (m.variants.length > 1 ? ' (' + v.label + ')' : '');
    b.dataset.q = cart.filter(x => x.n === n && x.p === unitPrice(v, m)).reduce((s, x) => s + x.q, 0) || '';
  });
  grid.querySelectorAll('.ir').forEach(it => it.classList.toggle('sel', !!it.querySelector('button[data-q]:not([data-q=""])')));
  grid.querySelectorAll('.gmulti').forEach(it => it.classList.toggle('sel', !!it.querySelector('button[data-q]:not([data-q=""])')));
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
  else if (fn === add) $('suggest').querySelector('button')?.focus();
  else toast((menuCode(m) ? menuCode(m) + ' · ' : '') + m.name + ' — সাইজ বাছুন: ' + m.variants.map(v => v.label).join(' / '));
}
function qin(v) {
  const norm = toEnDigits(v);
  const m = /^(.+?)\s*\*\s*(\d{1,3})$/.exec(norm);
  Q = m ? m[1] : norm.replace(/\s*\*\s*$/, '');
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
  if (ev.key === 'ArrowDown' && SUG.length) {
    ev.preventDefault();
    const box = $('suggest');
    if (box && box.hidden) box.hidden = false;
    else setSugIdx(SUG_IDX + 1);
    return;
  }
  if (ev.key === 'ArrowUp' && SUG.length) {
    ev.preventDefault();
    const box = $('suggest');
    if (box && box.hidden) box.hidden = false;
    else setSugIdx(SUG_IDX - 1);
    return;
  }
  if (ev.key === 'Enter') {
    if (Q.trim() && SUG.length) {
      ev.preventDefault();
      pickSug(SUG_IDX);
    } else {
      enterAdd(Q, add, clearQ);
    }
    return;
  }
  if (ev.key === 'Escape' && $('q').value) {
    ev.preventDefault();
    clearQ();
  }
}

/* ---------- Running Bills ---------- */
// প্রতিটি অর্ডার ট্যাবের একটি স্থায়ী অনুরোধ-নম্বর: উত্তর হারিয়ে আবার সেভ চাপলেও দ্বিতীয় বিল হয় না
function requestIdOf(d) {
  if (!d.rid) { d.rid = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12); storeDrafts(); }
  return d.rid;
}
// বিলটি কোন ফ্লোরের
const floorOf = d => d.sec || (d.bill && d.bill.section) || 'bangla';
// Super Admin বাংলা বিভাগ বন্ধ রাখলে সুইচ লুকায় ও শুধু চাইনিজ চলে
let BANGLA_ON = true;
// গতবারের সুইচ আগেই বসানো হয়, তাই লোডের সময় বাংলা এক ঝলক দেখা দেয় না
try { BANGLA_ON = localStorage.getItem('fpBanglaOn') !== '0'; } catch (_) { }
if (!BANGLA_ON) { SEC = PREF = 'chinese'; document.body.classList.add('no-bangla'); }
function applyDept(on) {
  BANGLA_ON = on !== false;
  try { localStorage.setItem('fpBanglaOn', BANGLA_ON ? '1' : '0'); } catch (_) { }
  document.body.classList.toggle('no-bangla', !BANGLA_ON);
  if (!BANGLA_ON && curSection() === 'bangla') setSec('chinese');
}
const newDraft = (ws = [], extra = {}) => ({ k: Date.now() + Math.random(), sec: SEC, ws, cart: [], bill: null, dirty: true, parcel: false, tableNo: '', ...extra });
const curDraft = () => DR.find(d => d.k === CUR);
const saved = d => isEditBill(d.bill) && !d.dirty;
const DEPT = { bangla: 'বাংলা রেস্টুরেন্ট', chinese: 'চাইনিজ রেস্টুরেন্ট' };
// ওয়েটার তালিকা সুইচের বিভাগ অনুযায়ী (ক্যাশিয়ারের অ্যাকাউন্ট নয়); বিভাগ না দেওয়া ওয়েটার কোনো ফ্লোরে আসে না
const inDept = w => (w.section || []).includes(DEPT[curSection()]);
const activeW = () => W.filter(w => w.active !== false && inDept(w));
// ওয়েটারের আইডি নম্বর (EMP-064 → 064); ম্যানেজারের দেওয়া আইডি অনুযায়ী সাজানো হয়
const idNum = w => parseInt(String((w && w.staffId) || '').slice(4), 10) || 1e9;
const sum = list => list.reduce((s, x) => s + x.p * x.q, 0);
const netOf = d => sum(d.cart) - FPCalc.discount(d.dc, sum(d.cart)).amount;

// প্রতিটি ট্যাবের স্থায়ী নম্বর: অন্য ট্যাব বন্ধ হলেও নম্বর বদলায় না
function numberDrafts() {
  DR.forEach(d => {
    if (d.n) return;
    let n = 1;
    while (DR.some(x => x.n === n)) n++;
    d.n = n;
  });
}
function storeDrafts() {
  numberDrafts();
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
  CUR = d.k; gone = d.gone || []; cart = d.cart; sel = new Set(d.ws); bill = d.bill; dirty = d.dirty;
  disc = d.dc || noDisc();
  cashGiven = d.cashGiven || '';
  // চলতি বিল নিজের বিভাগেই খোলে, খালি টেবিল ক্যাশিয়ারের শেষ বাছাইয়ে
  SEC = (d.cart.length || d.bill) ? d.sec || (d.bill && d.bill.section) || PREF : PREF;
  tableNo = d.tableNo || (d.bill && d.bill.tableNo) || '';
  rw(); rc(dirty);
}
function openDraft(d) {
  if (printing) return; // সেভ চলাকালে ট্যাব বদলালে ভুল বিল মুছে যেত
  if (!DR.includes(d)) DR.push(d);
  DR = DR.filter(x => x === d || !saved(x));
  $('q').value = Q = ''; PQ = 0; syncSearchUi(); rm();
  show(d);
  window.showBilling?.();
  if (matchMedia('(pointer: fine)').matches) $('q').focus({ preventScroll: true });
}
function pickDraft(k) { if (!printing) openDraft(DR.find(d => d.k === k)); }
function pickWaiter(i) { const w = activeW()[i]; if (w) chooseWaiter(w.name); }
const isBlank = d => !d.cart.length && !(d.gone || []).length && !d.bill;
function chooseWaiter(name) {
  if (printing) return;
  const now = curDraft();
  const own = DR.filter(d => !d.bill && floorOf(d) === SEC && d.ws.length === 1 && d.ws[0] === name);
  if (own.includes(now)) return openDraft(now);
  // খালি ট্যাবে ওয়েটার বাছলে সেই ট্যাবই তার নামে হবে
  if (isBlank(now) && !own.length) {
    now.ws = [name]; now.parcel = false;
    return openDraft(now);
  }
  openDraft(own[own.length - 1] || newDraft([name]));
}
function nb() { if (!printing) window.showFloor(); }
function dropDraft(k, alsoBillId = null) {
  const at = DR.findIndex(d => d.k === k);
  DR = DR.filter(d => d.k !== k && !(alsoBillId && d.bill && d.bill._id === alsoBillId));
  if (!DR.length) DR = [newDraft()];
  // Chrome-এর মতো: চালু ট্যাব বন্ধ হলে পাশের ট্যাবটি খুলবে
  if (k === CUR || !DR.some(d => d.k === CUR)) {
    // পাশের বিলটি একই ফ্লোরের হতে হবে, নইলে সেভের পর ফ্লোর নিজে থেকে বদলে যেত
    const same = DR.filter(d => floorOf(d) === SEC || isBlank(d));
    if (!same.length) DR.push(same[0] = newDraft());
    const next = same[Math.min(Math.max(at, 0), same.length - 1)];
    show(next);
    if (!next.cart.length || !next.bill || next.bill.status !== 'open') window.clearKotMini?.();
    window.showFloor?.();
  } else {
    storeDrafts();
    renderDesk();
  }
}
function closeTab(k) {
  if (printing) return;
  const d = DR.find(x => x.k === k);
  if (!d) return;
  if (d.bill && !isEditBill(d.bill) && (d.bill.printed || []).length) return toast('কাস্টমার বিল ছাপা হয়েছে, এই বিল বাতিল করা যাবে না', 1);
  if (d.cart.length && !saved(d) && !confirm(`“${draftName(d)}” ট্যাবে ${T(netOf(d))} টাকার আইটেম আছে। বন্ধ করবেন?`)) return;
  dropDraft(k);
}
const isEditBill = b => !!b && b.status !== 'open';
const draftName = d => isEditBill(d.bill) ? `বিল #${d.bill.no} এডিট` : (d.ws.join(', ') || 'নতুন বিল');
const printLabel = () => isEditBill(bill) ? (PRINT_ON ? 'সেভ ও প্রিন্ট' : 'সেভ করুন') : 'Paid';

function renderDesk() {
  const now = curDraft(); if (!now) return;
  const names = activeW().map(w => w.name), mine = now.ws.join(', ');
  const value = names.includes(mine) ? mine : '';
  // ওয়েটার এক ক্লিকে বাছা যায় (Alt+১…৯ ও কাজ করে)
  const byName = new Map(activeW().map(w => [w.name, w]));
  const face = n => avatar(n, byName.get(n)?.staffId);
  const waiterBox = `<details class="wdd">
    <summary aria-label="ওয়েটার${value ? ': ' + e(value) : ''}">${value ? face(value) : '<span class="av">?</span>'}<b>${value ? e(value) : names.length ? 'ওয়েটার বাছুন' : 'কোনো ওয়েটার নেই'}</b></summary>
    <div class="wdd-menu">${names.map((n, i) =>
    `<button type="button" class="${n === value ? 'on' : ''}" aria-pressed="${n === value}" data-i="${i}" onclick="this.closest('details').open = false; onPick(activeW()[this.dataset.i].name); $('q').focus()">${face(n)}<b>${e(n)}</b></button>`).join('')}</div>
  </details>`;
  const tableOptions = [...Array.from({ length: 23 }, (_, i) => String(i + 1)), ...PARCEL_DESKS]
    .map(n => `<button type="button" class="${n === tableNo ? 'selected' : ''}" aria-label="${tableName(n)}" aria-pressed="${n === tableNo}" onclick="setTableNo('${n}')">${tableShort(n)}</button>`).join('');
  renderTabs();
  ['', '-m'].forEach(x => {
    $('wl' + x).innerHTML = `<details class="table-picker">
      <summary class="slip-no table-badge" title="টেবিল বাছুন" aria-label="${tableNo ? tableName(tableNo) : 'টেবিল বাছুন'}">${tableShort(tableNo) || '—'}</summary>
      <div class="table-menu" role="group" aria-label="টেবিল নম্বর">${tableOptions}</div>
    </details>${waiterBox}`;
  });
}

document.addEventListener('click', ev => {
  if (ev.target instanceof Element && ev.target.closest('.table-picker, .wdd') && ev.target.closest('.table-picker, .wdd').open) return;
  document.querySelectorAll('.table-picker[open], .wdd[open]').forEach(picker => { picker.open = false; });
});
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape') document.querySelectorAll('.table-picker[open], .wdd[open]').forEach(picker => { picker.open = false; });
});

function tabLabel(d) {
  const waiter = (d.ws || []).join(', ');
  return [tableShort(d.tableNo), waiter].filter(Boolean).join(' · ') || 'নতুন বিল';
}

function renderTabs() {
  numberDrafts();
  const box = $('tabs');
  box.innerHTML = DR.filter(d => d.k === CUR || floorOf(d) === SEC).map(d => {
    const on = d.k === CUR, name = tabLabel(d);
    return `<div class="tab${on ? ' on' : ''}">
      <button type="button" class="tab-main" onclick="pickDraft(${d.k})" aria-pressed="${on}" title="${e(name)}">
        <span class="tab-name">${e(name)}</span>
      </button>
      <button type="button" class="tab-x" onclick="closeTab(${d.k})" aria-label="${e(name)} ট্যাব বন্ধ করুন">×</button>
    </div>`;
  }).join('');
  const active = box.querySelector('.tab.on');
  if (active) active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function onPick(v) {
  if (printing) return;
  const name = activeW().find(w => w.name === v)?.name;
  if (!name) return;
  const now = curDraft();
  sel = new Set([name]);
  now.ws = [name];
  now.parcel = false;
  rc();
}
function setTableNo(value) {
  if (printing) return;
  tableNo = value;
  rm(); // পার্সেল টেবিল হলে মেনুর দাম বদলায়
  ri(dirty);
}

document.addEventListener('keydown', ev => {
  if (!CURRENT_USER) return;
  // Alt+N: যেকোনো পাতা থেকে নতুন অর্ডার
  if (ev.altKey && !ev.ctrlKey && ev.code === 'KeyN') {
    ev.preventDefault();
    if (ev.repeat || printing) return;
    if ($('pg-bill').hidden) go('bill', false);
    nb();
    return;
  }
  if ($('pg-bill').hidden || $('pg-bill').classList.contains('on-floor')) return;
  if (ev.key === 'F9') { ev.preventDefault(); if (!ev.repeat) pr(); return; }
  if (ev.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
    ev.preventDefault();
    $('q').focus();
    return;
  }
  if (!ev.altKey || ev.ctrlKey) return;
  const n = /^(?:Digit|Numpad)(\d)$/.exec(ev.code);
  if (n && +n[1]) { ev.preventDefault(); pickWaiter(n[1] - 1); }
});

function rw() { renderDesk(); }

/* ---------- Cart & Custom Items ---------- */
function toggleCustom(x = '') {
  const box = $('addc-box' + x);
  const btn = $('addc-toggle' + x);
  const open = box.hidden;
  box.hidden = !open;
  btn.textContent = open ? '− কাস্টম আইটেম বন্ধ করুন' : '+ কাস্টম আইটেম';
  if (open) $('cn' + x).focus();
}

function add(i, j, fromSuggest = false) {
  if (printing) return;
  const qty = PQ || 1, isParcel = !!curDraft().parcel || isParcelNo(tableNo);
  if (!availableInSection(M[i], curSection())) return toast('বাংলা বিভাগে চাইনিজ আইটেম বিক্রি হয় না', 1);
  const m = M[i], v = m.variants[j], n = m.name + (m.variants.length > 1 ? ' (' + v.label + ')' : '');
  const price = unitPrice(v, m);
  const f = cart.find(x => x.n === n && x.p === price && !!x.pr === isParcel);
  f ? f.q += qty : cart.push({ n, b: m.name, p: price, q: qty, sp: m.special, pr: isParcel, mid: m._id, vl: v.label });
  rc();
  if (!fromSuggest && (PQ || isExact(Q))) clearQ();
}

function ac(x = '') {
  const n = $('cn' + x).value.trim(), p = Number($('cp' + x).value);
  if (!n) return toast('কাস্টম আইটেমের নাম লিখুন', 1);
  if (!Number.isFinite(p) || p <= 0) return toast('সঠিক দাম লিখুন', 1);
  const known = M.find(m => m.name === n);
  cart.push({ n, b: n, p, q: 1, sp: known ? known.special : false, pr: !!curDraft().parcel || isParcelNo(tableNo) });
  rc();
  $('cn' + x).value = $('cp' + x).value = '';
}

/* ---------- সরানো আইটেম (শুধু নতুন অর্ডারে): বিলের মোটে ধরা হয় না, ফেরত আনা যায় না, সার্ভারে "সরানো" তালিকায় যায় ---------- */
const uid = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
const readQueue = () => { try { return JSON.parse(localStorage.getItem('fpRemovedQueue') || '[]'); } catch (_) { return []; } };
const writeQueue = q => { try { localStorage.setItem('fpRemovedQueue', JSON.stringify(q)); } catch (_) { } };
let sending = null;
// ইন্টারনেট না থাকলে কিউতে থাকে, পরে আবার পাঠানো হয়
function sendRemoved() {
  if (!sending) sending = (async () => {
    for (let item; (item = readQueue()[0]);) {
      try { await api('/removed', 'POST', item); } catch (_) { break; }
      writeQueue(readQueue().filter(x => x.id !== item.id));
    }
  })().finally(() => { sending = null; });
  return sending;
}
addEventListener('online', sendRemoved);
setInterval(() => { if (readQueue().length) sendRemoved(); }, 30000);
function toGone(x, q) {
  if (isEditBill(bill) || window.adminToken) return; // অ্যাডমিন সরালে "সরানো"-তে যায় না
  const g = gone.find(a => a.n === x.n && a.p === x.p && !!a.pr === !!x.pr);
  g ? g.q += q : gone.push({ n: x.n, p: x.p, pr: !!x.pr, q });
  writeQueue([...readQueue(), { id: uid(), draft: String(CUR), name: x.n, price: x.p, qty: q, parcel: !!x.pr, waiter: [...sel].join(', '), tableNo, section: curSection() }]);
  sendRemoved();
}
// কিচেনে যাওয়া পিস (খোলা বিল) আর সেভ হওয়া পিস (বিল সংশোধন) সরানো/কমানো যায় না, শুধু বাড়ানো যায়
function freeQty(x) {
  if (!bill) return Infinity;
  if (isEditBill(bill)) {
    if (window.adminToken) return Infinity; // অ্যাডমিন কন্ট্রোল: সেভ হওয়া আইটেমও কমানো যায়
    const key = (name, price, pr) => name === x.n && price === x.p && !!pr === !!x.pr;
    const old = bill.lines.reduce((s, l) => s + (key(l.name, l.price, l.parcel) ? l.qty : 0), 0);
    return Math.max(0, cart.reduce((s, c) => s + (key(c.n, c.p, c.pr) ? c.q : 0), 0) - old);
  }
  const same = (name, pr) => name === x.n && !!pr === !!x.pr;
  const sent = (bill.printed || []).reduce((s, k) => s + (same(k.name, k.parcel) ? k.qty : 0), 0); // শুধু কাস্টমার বিলে ছাপা পিস লক
  return Math.max(0, cart.reduce((s, c) => s + (same(c.n, c.pr) ? c.q : 0), 0) - sent);
}
// চলমান বিলে কিচেনে যাওয়া আইটেম অ্যাডমিন কন্ট্রোলে সরাসরি কমানো যায়
const canAdminReduce = () => !!window.adminToken && !!bill && !isEditBill(bill);
const lockedMsg = () => toast(isEditBill(bill) ? 'সেভ হওয়া আইটেম কমানো বা সরানো যাবে না, শুধু যোগ করা যাবে' : 'কাস্টমার বিলে ছাপা হওয়া আইটেম সরানো যাবে না', 1);
function removeLine(i) {
  if (printing) return;
  const x = cart[i], q = Math.min(x.q, freeQty(x));
  if (!q) return canAdminReduce() ? adminReduce(i, x.q) : lockedMsg();
  toGone(x, q);
  x.q -= q;
  if (x.q < 1) cart.splice(i, 1);
  rc();
}
// সার্ভার থেকে বিল মুছে গেলে এই কম্পিউটারে থাকা টেবিলটি আটকে থাকে, তাই খালি করার সুযোগ
function dropMissingBill() {
  if (confirm('এই টেবিলের বিলটি আর সার্ভারে নেই। টেবিল খালি করবেন?')) {
    window.clearKotMini?.();
    dropDraft(CUR);
  }
}
function qy(i, d) {
  if (printing) return;
  const x = cart[i];
  if (d < 0 && !freeQty(x)) return canAdminReduce() ? adminReduce(i, 1) : lockedMsg();
  if (d < 0) toGone(x, 1);
  x.q += d;
  if (x.q < 1) cart.splice(i, 1);
  rc();
}
// সংখ্যা সরাসরি লেখা (বাংলা/ইংরেজি); কমালে − বাটনের নিয়মই চলে (কিচেনে যাওয়া পিস কমে না)
function setQty(i, raw) {
  const x = cart[i];
  if (printing || !x) return;
  const text = toEnDigits(String(raw)).trim(), typed = /^\d+$/.test(text) ? +text : 0;
  if (!typed) { toast('সঠিক পরিমাণ লিখুন (কমপক্ষে ১)', 1); return rc(false); }
  let n = Math.min(typed, 10000);
  if (n === x.q) return rc(false);
  if (n < x.q) {
    if (canAdminReduce() && x.q - n > freeQty(x)) { adminReduce(i, x.q - n); return rc(false); }
    const cut = Math.min(x.q - n, freeQty(x));
    if (cut < x.q - n) lockedMsg();
    if (!cut) return rc(false);
    toGone(x, cut);
    n = x.q - cut;
  }
  x.q = n;
  rc();
}
// F8/F9 চাপার আগেই লেখা সংখ্যা বসে যায়; Esc আগের সংখ্যা ফেরায়
addEventListener('keydown', ev => {
  const box = ev.target;
  if (!(box instanceof HTMLInputElement) || !box.classList.contains('ln-qty')) return;
  if (ev.key === 'Escape') { box.value = box.defaultValue; ev.stopPropagation(); box.blur(); }
  else if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); box.blur(); }
  else if (/^F\d+$/.test(ev.key)) box.blur();
}, true);
function togParcel(i) {
  if (freeQty(cart[i]) < cart[i].q) return lockedMsg();
  cart[i].pr = !cart[i].pr; rc();
}
function allParcel(on) { if (!cart.length) return; cart.forEach(x => { if (freeQty(x) >= x.q) x.pr = on; }); rc(); }
function toggleAllParcel() {
  if (!cart.length) return;
  const allOn = cart.every(x => x.pr);
  allParcel(!allOn);
}

const emptyCartHtml = `<div class="emp">
  <svg class="emp-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h14v18l-3-2-4 2-4-2-3 2V3Z"></path><path d="M9 9h6M9 13h4"></path></svg>
  <span>উপরে কোড লিখে Enter চাপুন, অথবা “মেনু” খুলুন</span>
</div>`;

function cartLineHtml(x, i) {
  return `<div class="ln">
    <div class="ln-name">
      <span>${FPCalc.stars(x.sp) ? `<i class="ln-star" title="প্রতি পিসে +৳${FPCalc.stars(x.sp) * 5} বোনাস">${'★'.repeat(FPCalc.stars(x.sp))}</i> ` : ''}${e(x.n)}</span>
      <small>${T(x.p)}<button type="button" class="pb ${x.pr ? 'on' : ''}" onclick="togParcel(${i})" aria-pressed="${!!x.pr}">${x.pr ? '✓ পার্সেল' : 'পার্সেল'}</button></small>
    </div>
    <span class="stp">
      <button type="button" onclick="qy(${i},-1)"${freeQty(x) || canAdminReduce() ? '' : ' disabled style="opacity:.3"'} aria-label="কমান">−</button>
      <input class="ln-qty" type="text" inputmode="numeric" maxlength="5" autocomplete="off" aria-label="পরিমাণ" value="${x.q}" onfocus="this.select()" onchange="setQty(${i},this.value)">
      <button type="button" onclick="qy(${i},1)" aria-label="বাড়ান">+</button>
    </span>
    <b class="ln-amt">${T(x.p * x.q)}</b>
    ${freeQty(x) || canAdminReduce() ? `<button type="button" class="x${isEditBill(bill) ? '' : ' rm'}" onclick="removeLine(${i})" aria-label="সরান">${isEditBill(bill) ? '×' : 'সরান'}</button>` : isEditBill(bill) ? '<span class="ln-lock" role="img" aria-label="লক" title="সেভ হওয়া আইটেম, সরানো যাবে না">🔒</span>'
      : `<button type="button" class="ln-lock" onclick="openUnlock(${i})" aria-label="লক খুলুন" title="কাস্টমার বিলে ছাপা হয়েছে। সরাতে ম্যানেজার PIN লাগবে">🔒</button>`}
  </div>`;
}

function goneHtml() {
  if (!gone.length || isEditBill(bill)) return '';
  return `<div class="gone"><h4>সরানো (${gone.reduce((s, x) => s + x.q, 0)})</h4>${gone.map(x => `<div class="gone-ln">
    <span>${e(x.n)}${x.pr ? ' · পার্সেল' : ''}</span><b>${x.q} × ${T(x.p)}</b>
  </div>`).join('')}</div>`;
}

function rc(changed = true) {
  const html = cart.map(cartLineHtml).join('') || emptyCartHtml;
  $('cb').innerHTML = html;
  $('cb-m').innerHTML = html;
  ri(changed);
  markQty();
}

// বোনাসের নিয়ম /shared/js/calc.js-এ (সার্ভারও একই ফাংশন ব্যবহার করে)।
// t = grandTotal (গ্রাহকের রসিদে যা দেখায়); b = ওয়েটার বোনাস; actual = রেস্টুরেন্টের আসল নিট বিক্রি (শুধু পোর্টালে সেভ হয়)
// অর্ডারের বিভাগ: সংরক্ষিত বিলের নিজের সেকশন, নইলে এখন যে সেকশনে আছি (সেভের সময় এটাই বিলে যায়)
// শুধু এক বিভাগের ক্যাশিয়ার হলে অন্য বিভাগের মেনু দেখলেও বিল ও দাম তার নিজের বিভাগেরই থাকে (সার্ভারের নিয়মের মতো)
const curSection = () => isEditBill(bill) && bill.section ? bill.section : SEC;
// ডুয়াল প্রাইসিং: চাইনিজ বিভাগ + chinese_price > 0 হলে সেই দাম, নইলে সাধারণ দাম
// পার্সেল টেবিলের অর্ডার সব সময় বাংলা দামে (বিল কিন্তু নিজের বিভাগেরই থাকে)
const priceSection = () => (isParcelNo(tableNo) ? 'bangla' : curSection());
const unitPrice = (v, m) => FPCalc.unitPrice(v, priceSection(), m ? secOf(m) : 'bangla');
// মেনু থেকে যোড়া লাইনের (mid/vl আছে) দাম বর্তমান বিভাগ অনুযায়ী মিলিয়ে নেয়; কাস্টম ও সংরক্ষিত বিল থেকে আসা লাইন অপরিবর্তিত
function repriceCart() {
  let changed = false;
  cart.forEach(x => {
    if (!x.mid) return;
    const m = M.find(i => i._id === x.mid), v = m && (m.variants || []).find(t => t.label === x.vl);
    if (!v) return;
    const p = unitPrice(v, m);
    if (p > 0 && p !== x.p) { x.p = p; changed = true; }
  });
  if (!changed) return;
  for (let i = cart.length - 1; i > 0; i--) { // দাম একই হয়ে গেলে একই লাইন একত্র করা
    const j = cart.findIndex(y => y.n === cart[i].n && y.p === cart[i].p && !!y.pr === !!cart[i].pr);
    if (j >= 0 && j < i) { cart[j].q += cart[i].q; cart.splice(i, 1); }
  }
}

// "দিয়েছে" ঘরের টাকা; খালি বা ভুল হলে ০
const paidAmount = () => { const v = FPCalc.value(cashGiven, true); return v > 0 ? v : 0; };

function calc() {
  const section = curSection();
  const lines = cart.map(x => ({ price: x.p, qty: x.q, special: x.sp, parcel: !!x.pr }));
  const r = FPCalc.bonus(lines, section, sel.size);
  const d = FPCalc.discount(disc, r.grandTotal);
  return { t: r.grandTotal - d.amount, sub: r.grandTotal, dc: d, prc: r.parcelTotal, sq: r.starQty, ot: r.eligibleAmount, bl: r.slabBlocks, b: r.totalBonus, actual: r.actualSell, starBonus: r.starBonus, slabBonus: r.slabBonus };
}

function ri(d = true) {
  dirty = d;
  repriceCart();
  document.querySelectorAll('.dsw button').forEach(b => {
    b.classList.toggle('on', b.dataset.s === curSection());
    b.setAttribute('aria-pressed', b.dataset.s === curSection());
  });
  const k = calc(), ws = [...sel], n = cart.reduce((s, x) => s + x.q, 0);
  const allAreParcel = cart.length > 0 && cart.every(x => x.pr);
  const bonusText = ws.length && k.b > 0 ? `বোনাস ${T(k.b)}` : '';

  ['', '-m'].forEach(x => {
    const input = $('dc-val' + x);
    if (input !== document.activeElement) input.value = disc.value;
    const cashInput = $('cash-given' + x);
    if (cashInput !== document.activeElement) cashInput.value = cashGiven;
    document.querySelectorAll('#dc-type' + x + ' button').forEach(b => {
      b.classList.toggle('on', b.dataset.t === disc.type);
      b.setAttribute('aria-pressed', b.dataset.t === disc.type);
    });
    $('tt' + x).textContent = T(k.t);
    const change = $('cash-change' + x);
    const received = cashGiven.trim() ? FPCalc.value(cashGiven, true) : NaN;
    if (!Number.isFinite(received)) {
      change.textContent = cashGiven.trim() ? 'টাকার অঙ্কটি ঠিক নয়' : 'টাকা লিখলে ফেরত/বাকি দেখাবে';
      change.classList.toggle('due', !!cashGiven.trim());
    } else {
      const difference = Math.round((received - k.t) * 100) / 100;
      const due = difference < 0;
      change.classList.toggle('due', due);
      change.innerHTML = `<b>${due ? '− ' : ''}${T(Math.abs(difference))}</b>`;
      change.title = due ? 'আরও দিতে হবে' : 'ফেরত';
    }
    const off = k.dc.amount > 0;
    $('dcamt' + x).textContent = off ? `− ${T(k.dc.amount)}` : '';
    $('bn' + x).textContent = bonusText;
    const pb = $('all-parcel-btn' + x);
    if (pb) {
      pb.textContent = allAreParcel ? 'সব ডাইন-ইন' : 'সব পার্সেল';
      pb.classList.toggle('on', allAreParcel);
      pb.disabled = !cart.length;
    }
  });

  if (!printing) ['print-btn', 'print-btn-m'].forEach(id => {
    const span = $(id) && $(id).querySelector('span');
    if (span) span.textContent = printLabel();
  });

  $('slip-trigger-cnt').textContent = n;
  $('slip-trigger-text').textContent = n ? 'অর্ডার স্লিপ দেখুন' : 'বিল দেখুন';
  $('slip-trigger-total').textContent = T(k.t);

  $('inv').innerHTML = buildInvoiceHtml({
    no: bill && bill.no,
    createdAt: bill ? bill.createdAt : Date.now(),
    waiters: ws,
    tableNo,
    lines: cart.map(x => ({ name: x.n, price: x.p, qty: x.q, parcel: !!x.pr })),
    total: k.t,
    discount: k.dc,
    paid: paidAmount(),
    cashier: (bill && bill.cashierName) || (CURRENT_USER && CURRENT_USER.name),
    status: bill && bill.status,
    duplicate: false
  });

  const draft = curDraft();
  if (draft) { Object.assign(draft, { sec: SEC, ws, cart, gone, bill, dirty, dc: disc, cashGiven, tableNo }); storeDrafts(); renderDesk(); }
}

const discLocked = () => isEditBill(bill) && !window.adminToken && (toast('সেভ হওয়া বিলের ডিসকাউন্ট বদলানো যাবে না', 1), ri(dirty), true);
function setDiscValue(v) { if (printing || discLocked()) return; disc = { ...disc, value: v }; ri(true); }
function setDiscType(type) { if (printing || discLocked()) return; disc = { ...disc, type }; ri(true); }
function setCashGiven(value) { if (printing) return; cashGiven = value; ri(dirty); }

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
    if (span) span.textContent = busy ? 'সেভ হচ্ছে…' : printLabel();
  });
}

function addedLines() {
  const old = {};
  bill.lines.forEach(l => { const k = l.name + '|' + !!l.parcel; old[k] = (old[k] || 0) + l.qty; });
  return cart.map(x => {
    const k = x.n + '|' + !!x.pr, used = Math.min(old[k] || 0, x.q);
    old[k] = (old[k] || 0) - used;
    return { ...x, q: x.q - used };
  }).filter(x => x.q > 0);
}

async function pr() {
  if (printing) return;
  if (!cart.length) return toast('আগে আইটেম যোগ করুন', 1);
  if (!isEditBill(bill) && (sel.size !== 1 || !activeW().some(w => sel.has(w.name))))
    return toast('বিল সেভ করতে একজন সক্রিয় ওয়েটার বাছুন', 1);
  const free = cart.filter(x => !(x.p > 0));
  if (free.length && !confirm('দাম ছাড়া আইটেম আছে: ' + free.map(x => x.n).join(', ') + '। তবুও সেভ করবেন?')) return;

  if (cashGiven.trim() && Number.isNaN(FPCalc.value(cashGiven, true))) return toast('“দিয়েছে” ঘরের টাকার অঙ্কটি ঠিক নয়', 1);

  const editing = isEditBill(bill);
  if (editing) {
    const before = bill.total, after = calc().t;
    const { removed } = lineDiff(bill.lines, cart.map(x => ({ name: x.n, price: x.p, qty: x.q, parcel: !!x.pr })));
    // শুধু যোগ করলে কিছু জিজ্ঞেস করা হয় না
    if ((removed.length || after < before) && !confirm(`বিল #${bill.no} সংশোধন করবেন?\nআগের মোট ${T(before)} → নতুন মোট ${T(after)}\nসংশোধনকারী হিসেবে আপনার নাম বিলে লেখা থাকবে।`)) return;
  }

  // সংশোধনে নতুন যোগ হওয়া পিস: সেভের পর শুধু এগুলোর KOT ছাপা হয়
  const added = editing ? addedLines() : [];

  printing = true;
  setPrintBusy(true);
  try {
    const body = {
      status: 'paid',
      requestId: requestIdOf(curDraft()),
      section: curSection(),
      rev: bill ? bill.rev || 0 : undefined,
      waiters: [...sel],
      tableNo,
      discount: { type: disc.type, value: calc().dc.value },
      paid: paidAmount(),
      lines: cart.map(x => ({ name: x.n, price: x.p, qty: x.q, special: x.sp, parcel: !!x.pr }))
    };
    const savedBill = await api(bill ? '/bills/' + bill._id : '/bills', bill ? 'PUT' : 'POST', body);
    bill = savedBill;
    if (editing) {
      toast('বিল #' + savedBill.no + ' আপডেট হয়েছে');
      if (PRINT_ON) await printReceipt(buildInvoiceHtml({ ...savedBill, cashier: savedBill.cashierName, duplicate: false }));
      window.printAddedKot?.(added, savedBill);
      window.clearKotMini?.();
      dropDraft(CUR, savedBill._id);
      closeSlipSheet();
      go('hist', false);
      return;
    }
    toast('বিল #' + savedBill.no + ' সেভ হয়েছে');
    const receipt = buildInvoiceHtml({
      no: savedBill.no,
      createdAt: savedBill.createdAt,
      waiters: savedBill.waiters,
      tableNo: savedBill.tableNo,
      lines: savedBill.lines,
      total: savedBill.total,
      discount: savedBill.discount,
      paid: savedBill.paid,
      cashier: savedBill.cashierName,
      status: savedBill.status,
      duplicate: false
    });
    if (PRINT_ON) await printReceipt(receipt);
    else $('inv').innerHTML = receipt;
    window.clearKotMini?.();
    dropDraft(CUR, savedBill._id);
    window.refreshKot?.();
    closeSlipSheet();
  } catch (x) {
    if (x.message === 'বিল পাওয়া যায়নি' && bill && !isEditBill(bill)) { printing = false; dropMissingBill(); }
    else toast(x.message, 1);
  } finally {
    printing = false;
    setPrintBusy(false);
  }
}

/* ---------- Date Ranges ---------- */
const day = d => d.toLocaleDateString('en-CA');
// ব্যবসার দিন বাংলাদেশ সময় রাত ৩টায় বদলায়
const bizToday = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
const dayStartMs = v => Date.parse(v + 'T03:00:00+06:00');
const startISO = v => new Date(dayStartMs(v)).toISOString();
const endISO = v => new Date(dayStartMs(v) + 864e5 - 1).toISOString();
function setDay(x, v) {
  const today = bizToday();
  if (!v || v > today) v = today;
  DAY[x] = v === today ? '' : v;
  const input = $(x + 'date');
  input.value = v; input.max = today;
  $(x + 'next').disabled = v === today;
  $(x + 'label').textContent = new Date(v + 'T00:00:00').toLocaleDateString('bn-BD', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}
const reloadDay = x => x === 'h' ? hl() : wp();
function pickDay(x, v) { setDay(x, v); reloadDay(x); }
function stepDay(x, n) {
  const d = new Date($(x + 'date').value + 'T00:00:00');
  d.setDate(d.getDate() + n);
  pickDay(x, day(d));
}
function openCal(x) {
  const input = $(x + 'date');
  try { input.showPicker(); } catch (_) { input.focus(); input.click(); }
}
const rangeQuery = x => {
  const v = $(x + 'date').value;
  return v ? new URLSearchParams({ from: startISO(v), to: endISO(v) }).toString() : '';
};
const stat = (label, value) => `<div class="st"><small>${label}</small><b>${value}</b></div>`;
const photoOf = (name, id) => (id && PH.id[id]) || PH.name[name] || '';
const avatar = (name, id, cls = '') => {
  const src = photoOf(name, id);
  return `<span class="av ${cls}">${src ? `<img src="${src}" alt="">` : e(name.trim().charAt(0) || '•')}</span>`;
};
function paintMe() {
  const u = CURRENT_USER; if (!u) return;
  const src = photoOf(u.name, u.staffId);
  $('who-avatar').innerHTML = src ? `<img src="${src}" alt="">` : e(u.name.trim().charAt(0) || '•');
}
async function loadPhotos() {
  if (Date.now() - photosAt < 5 * 60000) return; // ছবি ভারী, বারবার নামানো হয় না
  try {
    const rows = await api('/photos');
    const next = { id: {}, name: {} };
    rows.forEach(r => {
      const src = 'data:image/jpeg;base64,' + r.photo;
      if (r.staffId) next.id[r.staffId] = src;
      next.name[r.name] = src;
    });
    PH = next;
    photosAt = Date.now();
    paintMe();
    renderDesk(); // ছবি আসার পর ওয়েটার তালিকায় বসানো
    if (!$('pg-hist').hidden) rh();
    if (!$('pg-wtr').hidden) rwp();
  } catch (_) { } // ছবি না এলে নামের অক্ষরই থাকবে
}
const clockTime = d => new Date(d).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

/* ---------- All Sales (Hard-locked: View & Duplicate Reprint) ---------- */
let DELLOG = [];
let HELD_VIEW = false, HELD = [], GONE = [], EXTRA = null;
const HIST_PARTS = ['#hb', '#h-slots', '#h-sum', '#h-print'];
let histCtl = null;
const hl = G(async () => {
  const q = rangeQuery('h'); if (!q) return;
  histCtl?.abort();
  const { signal } = histCtl = new AbortController();
  const date = $('hdate').value, ttl = date === bizToday() ? 10000 : 60000;
  setBusy(HIST_PARTS, true);
  let results;
  try {
    await sendRemoved();
    if (signal.aborted) return;
    results = await Promise.all([cachedGet('/delete-log', 30000, signal).catch(() => []), cachedGet('/bills?' + q, ttl, signal),
      cachedGet('/bills?held=1', 30000, signal), cachedGet('/removed', 30000, signal),
      cachedGet('/reports/day-extras?date=' + date, ttl, signal).catch(() => null)]);
  } catch (error) {
    if (signal.aborted) return;
    throw error;
  }
  if (signal.aborted) return; // এর মধ্যে অন্য তারিখ বাছা হয়েছে
  const [log, day, held, removed, extra] = results;
  DELLOG = log;
  EXTRA = extra;
  const here = x => (x.section || 'bangla') === SEC; // শুধু বাছা ফ্লোরের হিসাব
  HELD = held.filter(here);
  // একই অর্ডারের একই আইটেম এক সারিতে; ডিলিট করা ও বাকি আলাদা
  const groups = new Map();
  removed.filter(here).forEach(r => {
    const k = JSON.stringify([r.draft, r.name, r.price, r.parcel, r.waiter, r.cashierId, !!r.voidedAt, r.reason]);
    const g = groups.get(k);
    if (g) { g.qty += r.qty; g.ids.push(r._id); } else groups.set(k, { ...r, ids: [r._id] });
  });
  GONE = [...groups.values()];
  H = HELD_VIEW ? HELD : day.filter(here);
  rh();
  setBusy(HIST_PARTS, false);
});
function showHeld(on) { HELD_VIEW = on; hl(); }
// সরাতে কারণ বা নিশ্চিতকরণ লাগে না; সরানো বিল কোনো মোট হিসাবে ধরা হয় না
let holding = false; // দুবার ক্লিকে দুবার অনুরোধ নয়
const holdBill = G(async i => {
  if (holding) return;
  holding = true;
  try {
    const { _id, no } = H[i];
    await api(`/bills/${_id}/hold`, 'PUT', {});
    toast('বিল #' + no + ' সরানো তালিকায় গেল');
    await hl();
  } finally { holding = false; }
});
const voidBill = i => {
  const b = H[i];
  const run = async managerPin => {
    await api(`/bills/${b._id}/void`, 'POST', { managerPin });
    toast('বিল ডিলিট হলো, হিসাব থেকে বাদ');
    hl();
  };
  if (window.adminToken) {
    run().catch(x => toast(x.message, 1));
    return;
  }
  askPin({
    title: 'বিল ডিলিট', text: `বিল #${b.no} · ${T(b.total)}`, ok: 'ডিলিট করুন',
    run
  });
};
const voidRemoved = i => {
  const g = GONE[i];
  const run = async managerPin => {
    await api('/removed/void', 'POST', { ids: g.ids, managerPin });
    toast('ডিলিট হলো');
    hl();
  };
  if (window.adminToken) {
    run().catch(x => toast(x.message, 1));
    return;
  }
  askPin({
    title: 'সরানো আইটেম ডিলিট', text: `${g.name} × ${g.qty}`, ok: 'ডিলিট করুন',
    run
  });
};
function deleteLogHtml() {
  const rows = DELLOG.filter(r => (r.section || 'bangla') === SEC);
  if (!rows.length) return '';
  return `<details class="rmv-done" open><summary>ডিলিট history (${rows.length})</summary>${rows.map(r => `<div class="rmv"><div>
    <b>${e(r.type)}${r.no ? ' · বিল #' + r.no : ''}</b> <span>${T(r.total || 0)}</span>
    <small>${e((r.items || []).map(i => i.name + ' × ' + i.qty).join(', '))}</small>
    <small>${r.tableNo ? e(tableName(r.tableNo)) + ' · ' : ''}ওয়েটার: ${e(r.waiter || '-')} · ক্যাশিয়ার: ${e(r.cashier || '-')}</small>
    <small>ডিলিট: ${editTime(r.at)} · ${e(r.by || '-')}</small></div></div>`).join('')}</details>`;
}
// "সরানো" পাতার আইটেম ও ডিলিট করা রেকর্ড
function removedHtml(cashier) {
  const sum = list => list.reduce((s, [g]) => s + g.price * g.qty, 0);
  const mine = GONE.map((g, i) => [g, i]).filter(([g]) => !cashier || cashierMeta(g).key === cashier);
  // একই দিন, টেবিল, ওয়েটার ও ক্যাশিয়ারের সরানো আইটেম একটি কার্ডে
  const cards = list => {
    const groups = new Map();
    list.forEach(x => {
      const g = x[0], k = JSON.stringify([dayLabel(g.createdAt), g.tableNo, g.waiter, g.cashierId]);
      groups.has(k) ? groups.get(k).push(x) : groups.set(k, [x]);
    });
    return [...groups.values()].map(rows => {
      const f = rows[0][0];
      return `<article class="hx">
        <header class="hx-head">
          <span class="hx-tag">${f.tableNo ? e(tableName(f.tableNo)) : 'টেবিল ছাড়া'}</span>
          <div class="hx-who"><b>ওয়েটার: ${e(f.waiter || '-')}</b><small>${dayLabel(f.createdAt)} · ক্যাশিয়ার: ${e(f.cashierName || '-')}</small></div>
          <div class="hx-sum"><b>${T(sum(rows))}</b><small>${rows.length}টি আইটেম</small></div>
        </header>
        <ul class="hx-rows">${rows.map(([g, i]) => `<li>
          <time>${clockTime(g.createdAt)}</time>
          <div class="hx-name"><b>${e(g.name)}</b> × ${g.qty}${g.parcel ? ' · পার্সেল' : ''}</div>
          <b class="hx-tk">${T(g.price * g.qty)}</b>
          <span class="hx-acts"><button type="button" class="btn btn-sm hx-danger" onclick="voidRemoved(${i})">ডিলিট</button></span>
        </li>`).join('')}</ul>
      </article>`;
    }).join('');
  };
  return mine.length ? `<div class="dayhead"><h3>সরানো আইটেম<span class="pill">${mine.length}</span></h3><b>${T(sum(mine))}</b></div>${cards(mine)}` : '';
}
const itemChips = lines => lines.map(l =>
  `<span class="bc-chip${l.parcel ? ' prc' : ''}">${e(l.name)} <b>× ${l.qty}</b>${l.parcel ? ' · পার্সেল' : ''}</span>`
).join('');
const dayLabel = d => new Date(d).toLocaleDateString('bn-BD', { day: 'numeric', month: 'long', year: 'numeric' });
function byDay(rows, at) {
  const days = new Map();
  rows.forEach(row => {
    const k = dayLabel(at(row));
    days.has(k) ? days.get(k).push(row) : days.set(k, [row]);
  });
  return [...days];
}
const editLabel = n => (n > 0 ? '+' : n < 0 ? '−' : '') + T(Math.abs(n));
const editTime = d => new Date(d).toLocaleDateString('en-GB') + ' ' + clockTime(d);
function cashierMeta(x) {
  const id = String(x.cashierId || '').trim();
  const name = String(x.cashierName || '').trim();
  return {
    key: id ? 'id:' + id : name ? 'name:' + name : 'unknown',
    id,
    name: name || (id ? 'ক্যাশিয়ার' : 'পুরোনো বিল')
  };
}
// "সব বিক্রি"-তে শুধু কাস্টমারের বিল (total) দেখায়; ওয়েটার বোনাস আলাদা করে দেখায় ওয়েটার পেজে
const billSell = x => (x && +x.total) || 0;
// ডান পাশের হিসাব বক্স ও তার প্রিন্ট: ওয়েটার বোনাস বাদে আসল বিক্রি (ম্যানেজারের হিসাব শিটের মতো)
const netSell = x => x && x.actualSell != null ? +x.actualSell || 0 : billSell(x);
function cashierSummary(rows) {
  const grouped = new Map();
  rows.forEach(x => {
    const meta = cashierMeta(x);
    const g = grouped.get(meta.key) || { ...meta, bills: 0, sales: 0 };
    g.bills += 1;
    g.sales += billSell(x);
    grouped.set(meta.key, g);
  });
  return [...grouped.values()];
}
// দুই সংস্করণের আইটেম মিলিয়ে কী যোগ হলো আর কী বাদ গেল
function lineDiff(before, after) {
  const map = new Map();
  const put = (list, sign) => (list || []).forEach(l => {
    const k = JSON.stringify([l.name, l.price, !!l.parcel]);
    const row = map.get(k) || { name: l.name, price: l.price, parcel: !!l.parcel, qty: 0 };
    row.qty += sign * l.qty;
    map.set(k, row);
  });
  put(before, -1); put(after, 1);
  const rows = [...map.values()];
  return { added: rows.filter(r => r.qty > 0), removed: rows.filter(r => r.qty < 0).map(r => ({ ...r, qty: -r.qty })) };
}
// শুধু আইটেম যোগ করা সাধারণ ব্যাপার; কিছু বাদ গেলে বা মোট কমলে তবেই "সংশোধিত"
function editHistory(x) {
  const eds = Array.isArray(x.edits) ? x.edits : [];
  return eds.map((ed, i) => {
    const d = lineDiff(ed.oldLines, i + 1 < eds.length ? eds[i + 1].oldLines : x.lines);
    return { ...ed, ...d, fix: d.removed.length > 0 || +ed.diff < 0 };
  });
}
const isCorrected = x => editHistory(x).some(h => h.fix);
function editNote(x) {
  const line = (l, cls, sign) => `<li class="${cls}"><span>${sign} ${e(l.name)}${l.parcel ? ' · পার্সেল' : ''} × ${l.qty}</span><b>${sign} ${T(l.price * l.qty)}</b></li>`;
  return editHistory(x).map(h => h.fix
    ? `<section class="ed ed-fix">
        <header><strong>✎ সংশোধিত</strong><span class="ed-sum">${T(h.oldTotal)} → ${T(h.newTotal)}</span><b class="ed-diff">${editLabel(+h.diff || 0)}</b><small>${e(h.by || 'Admin')} · ${editTime(h.at)}</small></header>
        <ul>${h.removed.map(l => line(l, 'out', '−')).join('')}${h.added.map(l => line(l, 'in', '+')).join('')}</ul>
      </section>`
    : h.added.length ? `<p class="ed ed-add">পরে যোগ: ${h.added.map(l => `${e(l.name)} × ${l.qty}`).join(', ')} · ${clockTime(h.at)}</p>` : ''
  ).join('');
}

async function startEdit(i) {
  const b = H[i];
  if (!b || !(CURRENT_USER && CURRENT_USER.canEditBills)) return;
  let d = DR.find(x => x.bill && x.bill._id === b._id);
  if (d && saved(d)) { DR = DR.filter(x => x !== d); d = null; } // বদল ছাড়া পুরোনো কপি নয়, বিলটা নতুন করে খোলা
  if (!d) {
    d = newDraft((b.waiters || []).slice(), {
      bill: b,
      parcel: false,
      tableNo: b.tableNo || '',
      cashGiven: b.paid ? String(b.paid) : '',
      dc: b.discount && b.discount.amount ? { type: b.discount.type, value: String(b.discount.value) } : noDisc(),
      cart: b.lines.map(l => ({ n: l.name, b: l.name, p: l.price, q: l.qty, sp: FPCalc.stars(l.special), pr: !!l.parcel }))
    });
  }
  go('bill', false);
  openDraft(d);
}

// ক্যাশিয়ার বাছাই: ছবিসহ তালিকা (সাধারণ select-এ ছবি দেখানো যায় না)
let CASHIER_OPTS = [];
function paintCashierPick(groups, active) {
  CASHIER_OPTS = [{ key: '', name: 'সব ক্যাশিয়ার' }, ...groups.slice().sort((a, b) => a.name.localeCompare(b.name, 'bn'))];
  const face = g => g.key ? avatar(g.name, g.id) : '<span class="av">👥</span>';
  const now = CASHIER_OPTS.find(g => g.key === active) || CASHIER_OPTS[0];
  $('hcash').innerHTML = `<summary aria-label="ক্যাশিয়ার: ${e(now.name)}">${face(now)}<b>${e(now.name)}</b></summary>
    <div class="wdd-menu">${CASHIER_OPTS.map((g, i) =>
    `<button type="button" class="${g === now ? 'on' : ''}" aria-pressed="${g === now}" onclick="pickCashier(${i})">${face(g)}<b>${e(g.name)}</b></button>`).join('')}</div>`;
}
function pickCashier(i) {
  $('hcash').open = false;
  $('hcashier').value = CASHIER_OPTS[i].key;
  rh();
}

const HB_OPEN = new Set(); // কোন বিলের আইটেম খোলা আছে (তালিকা নতুন করে আঁকলেও থাকে)
function toggleBill(row, id) {
  const open = row.parentNode.classList.toggle('open');
  open ? HB_OPEN.add(id) : HB_OPEN.delete(id);
  row.querySelector('.hb-no').setAttribute('aria-expanded', open);
}

// সময়ভিত্তিক বিক্রির বোর্ড — লেবেল ও ঘণ্টা ম্যানেজারের হিসাব শিটের (dailyHisab.service.js) সাথে হুবহু এক রাখতে হবে
// প্রতি সারি: [লেবেল, শুরুর ঘণ্টা, শেষ ঘণ্টা]; কোনোটিতে না পড়লে ক্লোজিং সেল
const SLOT_BOARD = {
  chinese: { slots: [
    ['সকাল ৬টা – দুপুর ১২টা', 6, 12], ['দুপুর ১২টা – বিকাল ৫টা', 12, 17], ['বিকাল ৫টা – সন্ধ্যা ৬টা', 17, 18],
    ['সন্ধ্যা ৬টা – রাত ৮টা', 18, 20], ['রাত ৮টা – রাত ১০টা', 20, 22], ['রাত ১০টা – রাত ১১টা', 22, 23], ['রাত ১১টা – রাত ১২টা', 23, 24]] },
  bangla: { slots: [
    'সকাল ৬টা – ৭টা', 'সকাল ৭টা – ৮টা', 'সকাল ৮টা – ৯টা', 'সকাল ৯টা – ১০টা', 'সকাল ১০টা – ১১টা', 'সকাল ১১টা – ১২টা',
    'দুপুর ১২টা – ১টা', 'দুপুর ১টা – ২টা', 'দুপুর ২টা – ৩টা', 'বিকাল ৩টা – ৪টা', 'বিকাল ৪টা – ৫টা',
    'সন্ধ্যা ৫টা – ৬টা', 'সন্ধ্যা ৬টা – ৭টা', 'সন্ধ্যা ৭টা – ৮টা', 'রাত ৮টা – ৯টা', 'রাত ৯টা – ১০টা', 'রাত ১০টা – ১১টা', 'রাত ১১টা – ১২টা'
  ].map((label, i) => [label, i + 6, i + 7]) }
};
const bdHour = d => new Date(new Date(d).getTime() + 6 * 3600000).getUTCHours();
// ক্যাশ কালেকশনের ৩ ধাপ। ৮টার আগের বিল প্রথম ধাপে, রাত ১টার পরের বিল শেষ ধাপে, যাতে কোনো টাকা বাদ না পড়ে
const SHIFTS = ['সকাল ৮টা – দুপুর ১২টা', 'দুপুর ১২টা – বিকাল ৫টা', 'বিকাল ৫টা – রাত ১টা'];
const shiftOf = h => h >= 3 && h < 12 ? 0 : h >= 12 && h < 17 ? 1 : 2;
function paintSlotBoard(bills, extra) {
  const box = $('h-slots');
  box.hidden = HELD_VIEW;
  if (HELD_VIEW) return;
  const { slots } = SLOT_BOARD[SEC] || SLOT_BOARD.bangla;
  const sums = Array(slots.length + 1).fill(0); // শেষ ঘর = ক্লোজিং সেল
  bills.forEach(x => {
    const h = bdHour(x.createdAt), i = slots.findIndex(([, from, to]) => h >= from && h < to);
    sums[i < 0 ? slots.length : i] += netSell(x);
  });
  const bn = n => (Math.round(n * 100) / 100).toLocaleString('bn-BD');
  const now = new Date(), nowHour = bdHour(now);
  const bonusSum = bills.reduce((s, x) => s + (+x.totalBonus || 0), 0);
  const isToday = $('hdate').value === bizToday();
  // কোন ওয়েটার কত বোনাস পেল (বিলের প্রত্যেকের ভাগ bonus.each); নাম ছাড়া বাকি থাকলে আলাদা সারি
  const byWaiter = new Map();
  bills.forEach(x => (x.waiters || []).forEach(w => byWaiter.set(w, (byWaiter.get(w) || 0) + (+(x.bonus && x.bonus.each) || 0))));
  const people = [...byWaiter].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const unnamed = Math.round((bonusSum - people.reduce((a, [, v]) => a + v, 0)) * 100) / 100;
  if (unnamed >= 1) people.push(['নাম ছাড়া', unnamed]);
  const tr = (label, value, cls = '') => `<tr class="${cls}"><th scope="row">${label}</th><td>${bn(value)}</td></tr>`;
  const got = v => (v ? 'got' : '');
  const rows = [...slots, ['ক্লোজিং সেল']].map(([label, from, to], i) => {
    const closing = from == null;
    const live = isToday && (closing ? nowHour < 3 : nowHour >= from && nowHour < to);
    return tr(closing ? 'রাত ১২টা – রাত ৩টা' : label, sums[i], [got(sums[i]), live ? 'now' : ''].join(' '));
  }).join('');
  const sell = sums.reduce((a, b) => a + b, 0);
  const cash = SHIFTS.map(label => ({ label, amount: 0, count: 0 }));
  bills.forEach(x => { const c = cash[shiftOf(bdHour(x.createdAt))]; c.amount += netSell(x); c.count += 1; });
  const g = FPCalc.sellGroups(bills, M);
  const extras = extra ? [['পার্টি সেল', extra.party], ['অর্ডারি সেল', extra.ordery], ['হল ভাড়া', extra.hall]] : [];
  const grand = extras.reduce((s, [, v]) => s + v, sell);
  const inputRow = ([label, v], i) => `<tr><th scope="row">${label}</th><td><input id="ex-${['party', 'ordery', 'hall'][i]}" inputmode="decimal" autocomplete="off" aria-label="${label}" value="${v || ''}" data-was="${v || ''}" placeholder="০" oninput="exTyped()" onchange="flushExtras()" onkeydown="if(event.key==='Enter')this.blur()"></td></tr>`;
  const part = (title, body) => `<section><h4>${title}</h4><table><tbody>${body}</tbody></table></section>`;
  // প্রতিটি অঙ্ক একবারই: সময় অনুযায়ী → ধরন অনুযায়ী → (থাকলে) অন্যান্য আয়; ওয়েটার বোনাস গ্র্যান্ড টোটালের ঠিক নিচে
  const form = part('সময় অনুযায়ী বিক্রি', rows + tr('মোট সেল', sell, 'total'))
    + part('খাবার অনুযায়ী বিক্রি', [['চাইনিজ ফুড', g.chinese], ['বাংলা ফুড', g.bangla], ['কোল্ড ড্রিংকস', g.drinks], ['পানি', g.water]].map(([label, v]) => tr(label, v, got(v))).join(''))
    + (extra ? part('অন্যান্য আয়', extras.map(inputRow).join('')) : '');
  const bonusRow = part('ওয়েটার বোনাস', people.map(([name, v]) => tr(e(name), v)).join('') + tr('মোট বোনাস', bonusSum, 'bonus'));
  box.innerHTML = `<div class="sb-head"><div><span>${extra ? 'গ্র্যান্ড টোটাল' : 'মোট বিক্রি'}</span><small>${bills.length.toLocaleString('bn-BD')}টি বিল</small></div><b>৳ ${bn(grand)}</b></div>${bonusRow}${form}`;
  SHEET_PRINT = {
    count: bills.length, sell, grand, bonus: bonusSum, people, cash,
    discount: bills.reduce((s, x) => s + (+(x.discount && x.discount.amount) || 0), 0),
    time: [...slots.map(([label], i) => [label, sums[i]]), ['রাত ১২টা – রাত ৩টা', sums[slots.length]], ['মোট সেল', sell]],
    food: [['চাইনিজ ফুড', g.chinese], ['বাংলা ফুড', g.bangla], ['কোল্ড ড্রিংকস', g.drinks], ['পানি', g.water]],
    extras
  };
}

let SHEET_PRINT = null;
const exInputs = () => ['party', 'ordery', 'hall'].map(k => $('ex-' + k));
// লিখলেই নিজে সেভ হয়; পাতা নতুন করে আঁকা হয় না, তাই কার্সর ঘরেই থাকে
let exPending = null, exTimer = 0, exSaving = Promise.resolve();
function exTyped() {
  const body = { date: $('hdate').value };
  for (const input of exInputs()) {
    const n = input.value.trim() ? Number(FPCalc.value(input.value)) : 0;
    if (!Number.isFinite(n) || n < 0) { exPending = null; return clearTimeout(exTimer); } // লেখা শেষ হয়নি
    body[input.id.slice(3)] = n;
  }
  exPending = body;
  clearTimeout(exTimer);
  exTimer = setTimeout(flushExtras, 900);
}
function flushExtras() {
  clearTimeout(exTimer);
  const body = exPending;
  exPending = null;
  if (body) exSaving = exSaving.then(async () => {
    const saved = await api('/reports/day-extras', 'PUT', body);
    if (body.date !== $('hdate').value) return;
    EXTRA = saved;
    const extras = [['পার্টি সেল', saved.party], ['অর্ডারি সেল', saved.ordery], ['হল ভাড়া', saved.hall]];
    const grand = extras.reduce((sum, [, v]) => sum + v, SHEET_PRINT.sell);
    Object.assign(SHEET_PRINT, { extras, grand });
    document.querySelector('#h-slots .sb-head b').textContent = '৳ ' + (Math.round(grand * 100) / 100).toLocaleString('bn-BD');
  }).catch(error => toast(error.message, 1));
  return exSaving;
}

// "সব বিক্রি"-র হিসাব ৮০মিমি থার্মাল কাগজে
async function printSalesSheet() {
  const s = SHEET_PRINT;
  if (!s) return;
  if (s.extras.length) {
    await flushExtras();
    const typed = exInputs().map(x => (x.value.trim() ? Number(FPCalc.value(x.value)) : 0));
    if (s.extras.some(([, v], i) => Math.abs(v - typed[i]) > 0.001)) return toast('অন্যান্য আয় সেভ হয়নি, অঙ্ক ঠিক করে আবার চেষ্টা করুন', 1);
  }
  const bn = n => (Math.round(n * 100) / 100).toLocaleString('bn-BD');
  const rows = list => list.map(([label, v]) => rcRow(label, bn(v))).join('');
  const part = (title, body) => `<div class="r-part"><div class="r-part-h">${title}</div>${body}</div>`;
  const cashier = (CASHIER_OPTS.find(g => g.key === $('hcashier').value) || CASHIER_OPTS[0]).name;
  const sum = list => list.reduce((a, [, v]) => a + v, 0);
  const time = s.time.slice(0, -1); // শেষ সারি "মোট সেল" আলাদা করে দেখানো হয়
  // খাবারের দাম − ডিসকাউন্ট − বোনাস = মোট সেল; না মিললে (পুরোনো বিল) বিলের মোট থেকে শুরু
  const items = sum(s.food);
  const full = Math.abs(items - s.discount - s.bonus - s.sell) < 0.01;
  const minus = (label, v) => v ? rcRow(label, '− ' + bn(v)) : '';
  const calc = (full ? rcRow('খাবারের মোট দাম', bn(items)) + minus('ডিসকাউন্ট', s.discount) : rcRow('বিলের মোট', bn(s.sell + s.bonus)))
    + minus('ওয়েটার বোনাস', s.bonus)
    + rcRow('মোট সেল', bn(s.sell), 'r-subtotal')
    + s.extras.map(([label, v]) => rcRow(label, '+ ' + bn(v))).join('');
  await printReceipt(`<div class="rcpt r-sheet">
<header class="r-head"><img class="r-logo" src="${RECEIPT_LOGO}" alt=""><div class="r-name">FOOD PLACE - RESTAURANT &amp; PARTY CENTER</div><div>Demra, Dhaka</div></header>
<div class="r-title">বিক্রির হিসাব</div>
<div class="r-meta">${rcRow('তারিখ:', $('hlabel').textContent)}${rcRow('ক্যাশিয়ার:', e(cashier))}${rcRow('বিল:', bn(s.count) + 'টি')}</div>
${part('ক্যাশ কালেকশন', rows(s.cash.map(c => [c.label, c.amount])))}
${part('সময় অনুযায়ী বিক্রি', rows(time) + rcRow('মোট সেল', bn(s.sell), 'r-subtotal'))}
${part('খাবার অনুযায়ী বিক্রি', rows(s.food) + rcRow('খাবারের মোট দাম', bn(items), 'r-subtotal'))}
${s.people.length ? part('ওয়েটার বোনাস', rows(s.people.map(([name, v]) => [e(name), v])) + rcRow('মোট বোনাস', bn(s.bonus), 'r-subtotal')) : ''}
${part('চূড়ান্ত হিসাব', calc)}
<div class="r-grand"><span>${s.extras.length ? 'গ্র্যান্ড টোটাল' : 'মোট বিক্রি'}</span><b>৳ ${bn(s.grand)}</b></div>
<footer class="r-foot"><div>প্রিন্ট: ${new Date().toLocaleString('bn-BD')}</div></footer>
</div>`);
}

function rh() {
  const q = $('hq').value.trim().toLowerCase().replace(/^#/, '');
  const selectedCashier = $('hcashier').value;
  const groups = cashierSummary(HELD_VIEW ? H : H.filter(x => !x.held));
  const activeCashier = groups.some(g => g.key === selectedCashier) ? selectedCashier : '';
  $('hcashier').value = activeCashier;
  paintCashierPick(groups, activeCashier);
  // বিল নম্বর অনুযায়ী সাজানো: নতুন দিন আগে, একই দিনে বড় নম্বর আগে
  const dayKey = x => new Date(+new Date(x.createdAt) + 3 * 36e5).toISOString().slice(0, 10);
  const list = H.map((x, i) => [x, i]).filter(([x]) => {
    const cashier = cashierMeta(x);
    const search = [x.no, cashier.name, cashier.id, ...(x.waiters || [])].join(' ').toLowerCase();
    return (!q || search.includes(q)) && (!activeCashier || cashier.key === activeCashier);
  }).sort(([a], [b]) => (HELD_VIEW ? 0 : dayKey(b).localeCompare(dayKey(a)) || b.no - a.no));
  const canEditBills = !!(CURRENT_USER && CURRENT_USER.canEditBills);
  $('h-all').classList.toggle('on', !HELD_VIEW);
  $('h-held').classList.toggle('on', HELD_VIEW);
  $('h-held-count').textContent = HELD.length + GONE.filter(g => !g.voidedAt).length;
  document.querySelector('#pg-hist .datenav').hidden = HELD_VIEW;
  $('h-sum').hidden = HELD_VIEW;
  $('h-print').hidden = HELD_VIEW;
  const kept = list.filter(([x]) => !x.held), aside = list.filter(([x]) => x.held);
  const sumOf = rows => T(rows.reduce((s, [x]) => s + billSell(x), 0));
  // মোটে শুধু হাতে থাকা বিল; সরানোগুলোর অঙ্ক আলাদা লাল লেখায়
  $('h-sum').innerHTML = (aside.length ? `<button type="button" class="h-aside" onclick="showHeld(true)">সরানো ${sumOf(aside)}</button>` : '');
  // পার্টি/অর্ডারি/হল ভাড়া শুধু চাইনিজ শিটে ও সব ক্যাশিয়ারের হিসাবে (এগুলো কোনো একজনের বিল নয়)
  paintSlotBoard(kept.map(([x]) => x), SEC === 'chinese' && !activeCashier && !q ? EXTRA : null); // সরানো বিল বাদ; ক্যাশিয়ার বাছলে শুধু তার বিক্রি
  $('hb').innerHTML = byDay(list, row => row[0].createdAt).map(([k, rows]) =>
    // সব বিলে এক দিনই দেখায় — তারিখ ও মোট উপরেই আছে; সরানো তালিকায় দিনভাগ লাগে
    (HELD_VIEW ? `<div class="dayhead"><h3>${k}<span class="pill">${rows.length}</span></h3><b>${T(rows.reduce((s, [x]) => s + billSell(x), 0))}</b></div>` : '') +
    `<div class="bills">` +
    rows.filter(([x]) => HELD_VIEW || !x.held).map(([x, i]) => {
      const c = cashierMeta(x);
      const remove = HELD_VIEW || window.adminToken;
      const sub = x.subtotal ?? x.lines.reduce((s, l) => s + l.qty * l.price, 0);
      const less = (x.discount && x.discount.amount) || 0;
      const back = Math.round(((+x.paid || 0) - x.total) * 100) / 100;
      const pay = (label, value, cls = '') => `<div class="${cls}"><dt>${label}</dt><dd>${value}</dd></div>`;
      const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
      return `<article class="hx hb${HB_OPEN.has(x._id) ? ' open' : ''}">
        <div class="hb-row" onclick="if(!event.target.closest('.hx-acts')) toggleBill(this, '${x._id}')">
          <button type="button" class="hb-no" aria-expanded="${HB_OPEN.has(x._id)}"><span class="hx-tag">#${x.no}</span><small>${clockTime(x.createdAt)}</small></button>
          <div class="hb-who">${(x.waiters || []).length ? avatar(x.waiters[0]) : ''}<div class="hx-who"><b>${e((x.waiters || []).join(', ') || 'কাউন্টার / পার্সেল')}</b><small>${x.tableNo ? e(tableName(x.tableNo)) + ' · ' : ''}${e(c.name)}${isCorrected(x) ? ' <i class="hb-edited">✎ সংশোধিত</i>' : ''}</small></div></div>
          <div class="hx-sum"><b>${T(billSell(x))}</b></div>
          <span class="hx-acts">${canEditBills ? `<button type="button" class="btn btn-sm hx-ghost" onclick="startEdit(${i})">${icon('M4 20h4L19 9l-4-4L4 16zM13 7l4 4')}<span>এডিট</span></button>` : ''}<button type="button" class="btn btn-sm hx-danger" onclick="${remove ? 'voidBill' : 'holdBill'}(${i})">${icon('M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13')}<span>${remove ? 'ডিলিট' : 'সরান'}</span></button><button type="button" class="btn btn-sm hx-print" onclick="reprintBill(${i})">${icon('M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7z')}<span>প্রিন্ট</span></button></span>
          <span class="hb-toggle" aria-hidden="true">${icon('M6 9l6 6 6-6')}</span>
        </div>
        <div class="hb-more">
          <table><thead><tr><th>আইটেম</th><th>দর</th><th>পরিমাণ</th><th>টাকা</th></tr></thead>
          <tbody>${x.lines.map(l => `<tr><td>${e(l.name)}${l.parcel ? ' · পার্সেল' : ''}</td><td>${T(l.price)}</td><td>${l.qty}</td><td>${T(l.price * l.qty)}</td></tr>`).join('')}</tbody>
          </table>
          <dl class="hb-pay">
            ${pay('আইটেম মোট', T(sub))}
            ${pay('ডিসকাউন্ট' + (less && x.discount.type === 'pct' ? ` (${x.discount.value}%)` : ''), T(less), less ? 'less' : '')}
            ${pay('কাস্টমারের বিল', T(x.total), 'main')}
            ${pay('ক্যাশ দিয়েছে', x.paid ? T(x.paid) : '—')}
            ${x.paid && back < 0 ? pay('বাকি', T(-back), 'due') : pay('ফেরত', x.paid ? T(back) : '—', x.paid ? 'back' : '')}
            ${pay('ওয়েটার বোনাস', T(+x.totalBonus || 0), 'line bonus')}
          </dl>
          ${editNote(x)}
        </div>
      </article>`;
    }).join('') + '</div>'
  ).join('');
  if (HELD_VIEW) $('hb').innerHTML += removedHtml(activeCashier) + deleteLogHtml();
  if (!$('hb').textContent.trim()) $('hb').innerHTML = `<div class="blank">${HELD_VIEW ? 'সরানো কিছু নেই' : 'এই সময়ে কোনো বিল পাওয়া যায়নি'}</div>`;
}

async function reprintBill(i) {
  const b = H[i];
  if (!b) return;
  await printReceipt(buildInvoiceHtml({
    no: b.no,
    createdAt: b.createdAt,
    waiters: b.waiters,
    tableNo: b.tableNo,
    lines: b.lines,
    total: b.total,
    discount: b.discount,
    paid: b.paid,
    cashier: b.cashierName,
    status: b.status,
    duplicate: true
  }));
}

/* ---------- Waiters: অর্ডার, বিক্রি, বোনাস ও বিস্তারিত ---------- */
let waiterCtl = null;
const wp = G(async () => {
  const q = rangeQuery('w'); if (!q) return;
  waiterCtl?.abort();
  const { signal } = waiterCtl = new AbortController();
  const parts = ['#wt', '#ws', document.querySelector('#pg-wtr .top-print')];
  setBusy(parts, true);
  let results;
  try {
    results = await Promise.all([cachedGet('/waiters', 60000, signal),
      cachedGet('/reports/waiters?' + q + '&section=' + SEC, $('wdate').value === bizToday() ? 10000 : 60000, signal)]);
  } catch (error) {
    if (signal.aborted) return;
    throw error;
  }
  if (signal.aborted) return;
  const [waiterList, r] = results;
  W = waiterList;
  const floorW = W.filter(inDept);
  const by = new Map(r.waiters.map(w => [w.name, w]));
  const row = (name, info) => ({ name, bonus: 0, sales: 0, bills: [], staffId: '', section: [], ...by.get(name), ...info });
  const listed = new Set(floorW.map(w => w.name));
  WD = [
    ...floorW.map(w => row(w.name, { staffId: w.staffId || '', section: Array.isArray(w.section) ? w.section : [] })),
    // তালিকা থেকে বাদ পড়া ওয়েটারের বিক্রিও যেন হারিয়ে না যায়
    ...r.waiters.filter(w => !listed.has(w.name)).map(w => row(w.name))
  ].sort((a, b) => idNum(a) - idNum(b) || a.name.localeCompare(b.name, 'bn'));

  setBusy(parts, false);
  $('ws').innerHTML = `<span>মোট বোনাস</span><b>${T(WD.reduce((sum, w) => sum + w.bonus, 0))}</b>`;
  rwp();
});

// ক্যাশিয়ার এক বিভাগের হলে ওয়েটারও সেই বিভাগের, তাই নামের নিচে বিভাগ দেখানোর দরকার নেই
const oneSection = () => Array.isArray(CURRENT_USER && CURRENT_USER.section) && CURRENT_USER.section.length === 1;

const WT_OPEN = new Set(); // কোন ওয়েটারের বিল খোলা আছে (তালিকা নতুন করে আঁকলেও থাকে)
function toggleWaiter(row, i) {
  const open = row.parentNode.classList.toggle('open');
  open ? WT_OPEN.add(WD[i].name) : WT_OPEN.delete(WD[i].name);
  row.setAttribute('aria-expanded', open);
}

const WB_OPEN = new Set(); // কোন বিলের আইটেম খোলা আছে
function waiterBills(w) {
  if (!w.bills.length) return '<p class="w-none">এই দিনে কোনো বিক্রি নেই</p>';
  const pay = (label, value, cls = '') => `<div class="${cls}"><dt>${label}</dt><dd>${value}</dd></div>`;
  return w.bills.map(b => {
    const key = w.name + '|' + b.no + '|' + b.at;
    const lines = b.lines || [];
    const sub = lines.reduce((s, l) => s + l.qty * l.price, 0);
    const less = Math.round((sub - b.total) * 100) / 100;
    // একটাই বিল হলে খোলাই থাকে
    const open = WB_OPEN.has(key) || w.bills.length === 1;
    return `<details class="wb"${open ? ' open' : ''} data-k="${e(key)}" ontoggle="this.open ? WB_OPEN.add(this.dataset.k) : WB_OPEN.delete(this.dataset.k)">
      <summary>
        <span class="wb-no"><b>#${b.no}</b><small>${clockTime(b.at)}</small></span>
        <span class="wb-count">${lines.length.toLocaleString('bn-BD')}টি আইটেম</span>
        <b class="wb-total">${T(b.total)}</b>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
      </summary>
      <div class="wb-more">
        <table><thead><tr><th>আইটেম</th><th>দর</th><th>পরিমাণ</th><th>টাকা</th></tr></thead>
        <tbody>${lines.map(l => `<tr><td>${e(l.name)}${l.parcel ? ' · পার্সেল' : ''}</td><td>${T(l.price)}</td><td>${l.qty}</td><td>${T(l.price * l.qty)}</td></tr>`).join('')}</tbody>
        </table>
        <dl>
          ${less > 0 ? pay('আইটেম মোট', T(sub)) + pay('ডিসকাউন্ট', T(less), 'less') : ''}
          ${pay('কাস্টমারের বিল', T(b.total), 'main')}
          ${pay('ওয়েটার বোনাস' + (b.with > 1 ? ` (${b.with.toLocaleString('bn-BD')} জনে ভাগ)` : ''), T(b.share), 'got')}
        </dl>
      </div>
    </details>`;
  }).join('');
}

const slipNum = n => (Math.round(n * 100) / 100).toLocaleString('bn-BD');
const slipTk = n => '৳ ' + slipNum(n);
const slipHead = (title, date) => `<header class="r-head"><img class="r-logo" src="${RECEIPT_LOGO}" alt=""><div class="r-name">FOOD PLACE - RESTAURANT &amp; PARTY CENTER</div><div>Demra, Dhaka</div></header>
<div class="r-title">${title}</div><div class="r-date">${date}</div>`;
const slipFoot = () => `<footer class="r-foot"><div>প্রিন্ট: ${new Date().toLocaleString('bn-BD')}</div></footer>`;

// ওয়েটার কমিশন: উপরে সবার সারাংশ, নিচে প্রত্যেকের আলাদা হিসাব; সার্চে নাম লিখলে শুধু তারটা
async function printWaiterSheet() {
  const q = $('wsearch').value.trim().toLowerCase();
  const list = WD.filter(w => w.bills.length && w.name.toLowerCase().includes(q));
  if (!list.length) return toast('প্রিন্ট করার মতো কোনো বিক্রি নেই', 1);
  await printReceipt(`<div class="rcpt r-com">
${slipHead('ওয়েটার কমিশন', $('wlabel').textContent)}
${list.map(w => `<section class="r-slip">
<div class="r-slip-name">${e(w.name)}</div>
${rcRow('মোট বিল', slipNum(w.bills.length) + 'টি')}${rcRow('মোট বিক্রি', slipTk(w.sales))}
${rcRow('কমিশন', slipTk(w.bonus), 'r-total')}
</section>`).join('')}
${slipFoot()}
</div>`);
}

function rwp() {
  const q = $('wsearch').value.trim().toLowerCase();
  const list = WD.map((w, i) => [w, i]).filter(([w]) => w.name.toLowerCase().includes(q));
  $('wt').innerHTML = list.map(([w, i]) => `<article class="wr${WT_OPEN.has(w.name) ? ' open' : ''}" data-i="${i}">
    <button type="button" class="wr-row" aria-expanded="${WT_OPEN.has(w.name)}" onclick="toggleWaiter(this, ${i})">
      ${avatar(w.name, w.staffId)}
      <span class="wr-name"><b>${e(w.name)}</b>${oneSection() ? '' : `<small>${e(w.section.join(' · ') || 'ওয়েটার')}</small>`}</span>
      <span class="wr-count">${w.bills.length.toLocaleString('bn-BD')}টি বিল</span>
      <span class="wr-sales"><small>মোট বিক্রি</small><b>${T(w.sales)}</b></span>
      <span class="wr-bonus${w.bonus ? ' got' : ''}"><small>বোনাস</small><b>${T(w.bonus)}</b></span>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
    </button>
    <div class="wr-more">${waiterBills(w)}</div>
  </article>`).join('') || `<div class="blank">${WD.length ? 'কোনো ওয়েটার পাওয়া যায়নি' : 'আপনার বিভাগে কোনো সক্রিয় ওয়েটার যুক্ত নেই। ম্যানেজার পোর্টাল থেকে ওয়েটার যোগ করুন।'}</div>`;
}

// ফ্লোরের ওয়েটারে চাপ দিলে তার সারি খুলে সামনে আনে
function wd(i) {
  const w = WD[i];
  if (!w) return;
  $('wsearch').value = '';
  WT_OPEN.add(w.name);
  rwp();
  $('wt').querySelector(`[data-i="${i}"]`)?.scrollIntoView({ block: 'nearest' });
}

boot();

// ---- সাইডবার লুকানো/দেখানো (৩ দাগের বোতাম) ----
function toggleSide(force) {
  const off = typeof force === 'boolean' ? force : !document.body.classList.contains('side-off');
  (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches ? document.startViewTransition.bind(document) : function (f) { f(); })(() => { document.body.classList.toggle('side-off', off); });
  const button = $('side-toggle');
  const label = off ? 'সাইডবার খুলুন' : 'সাইডবার ছোট করুন';
  button.title = label;
  button.setAttribute('aria-label', label);
  button.setAttribute('aria-expanded', String(!off));
  setTimeout(fitGrid, 60); setTimeout(fitGrid, 300);
  try { localStorage.setItem('fpSideOff', off ? '1' : '0'); } catch (_) { }
}
try {
  const sideOff = localStorage.getItem('fpSideOff') === '1';
  document.body.classList.toggle('side-off', sideOff);
  $('side-toggle').setAttribute('aria-expanded', String(!sideOff));
  const label = sideOff ? 'সাইডবার খুলুন' : 'সাইডবার ছোট করুন';
  $('side-toggle').title = label;
  $('side-toggle').setAttribute('aria-label', label);
} catch (_) { }

// ---- প্রিয় বারে টেনে এনে ছাড়া, ক্রম বদল, সরানো ----
(function () {
  const g = $('grid'); if (!g) return;
  let drag = null;
  const clearMarks = () => { g.querySelectorAll('.dropbefore').forEach(x => x.classList.remove('dropbefore')); const b = $('favbar'); if (b) b.classList.remove('over'); };
  const toggleFav = k => { const at = FAV.indexOf(k); at < 0 ? FAV.push(k) : FAV.splice(at, 1); saveFav(); rm(); };
  // ☆ / × বোতাম (ক্যাপচারে ধরি, যাতে কার্ডের "যোগ" ক্লিক না চলে)
  g.addEventListener('click', ev => {
    const x = ev.target.closest('.gfx'), st = ev.target.closest('.gfstar');
    if (!x && !st) return;
    ev.preventDefault(); ev.stopPropagation();
    const k = (x || st).closest('[data-fk]').dataset.fk;
    if (x) { FAV = FAV.filter(v => v !== k); saveFav(); rm(); } else toggleFav(k);
  }, true);
  g.addEventListener('dragstart', ev => {
    const c = ev.target.closest && ev.target.closest('.gc[data-fk]'); if (!c) return;
    drag = { k: c.dataset.fk, fromFav: !!c.closest('#favbar') };
    ev.dataTransfer.effectAllowed = 'copyMove';
    try { ev.dataTransfer.setData('text/plain', drag.k); } catch (_) { }
    c.classList.add('dragging');
    const b = $('favbar'); if (b) b.classList.add('arm');
  });
  g.addEventListener('dragover', ev => {
    if (!drag) return;
    const bar = ev.target.closest('#favbar');
    clearMarks();
    if (bar) {
      ev.preventDefault(); ev.dataTransfer.dropEffect = drag.fromFav ? 'move' : 'copy';
      bar.classList.add('over');
      const over = ev.target.closest('.gc[data-fk]');
      if (over && over.dataset.fk !== drag.k) over.classList.add('dropbefore');
    } else if (drag.fromFav) { ev.preventDefault(); ev.dataTransfer.dropEffect = 'move'; } // বাইরে ফেললে প্রিয় থেকে বাদ
  });
  g.addEventListener('drop', ev => {
    if (!drag) return;
    ev.preventDefault();
    const bar = ev.target.closest('#favbar');
    if (bar) {
      const over = ev.target.closest('.gc[data-fk]');
      FAV = FAV.filter(v => v !== drag.k);
      const at = over && over.dataset.fk !== drag.k ? FAV.indexOf(over.dataset.fk) : -1;
      at >= 0 ? FAV.splice(at, 0, drag.k) : FAV.push(drag.k);
      saveFav();
    } else if (drag.fromFav) { FAV = FAV.filter(v => v !== drag.k); saveFav(); }
    drag = null; clearMarks(); rm();
  });
  g.addEventListener('dragend', () => { drag = null; clearMarks(); g.querySelectorAll('.dragging').forEach(x => x.classList.remove('dragging')); const b = $('favbar'); if (b) b.classList.remove('arm'); });
})();

// কীবোর্ডে "/" চাপলে সার্চ ঘরে যায়
document.addEventListener('keydown', ev => {
  if (ev.key !== '/' || $('pg-bill').hidden || ev.target.closest?.('input, textarea, select, dialog')) return;
  ev.preventDefault();
  $('q').focus();
});
