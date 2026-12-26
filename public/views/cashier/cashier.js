const api = (u, m = 'GET', b) => {
  const headers = { 'Content-Type': 'application/json' };
  const token = localStorage.getItem('ctoken');
  if (token) headers.Authorization = 'Bearer ' + token;
  const signal = AbortSignal.timeout ? AbortSignal.timeout(30000) : undefined; // উত্তর না এলে অনন্তকাল অপেক্ষা নয়
  return fetch('/cashier/api' + u, { method: m, headers, signal, body: b ? JSON.stringify(b) : undefined }).catch(() => {
    throw new Error('ইন্টারনেট বা সার্ভার সংযোগ নেই। সেভ হয়েছে কিনা “সব বিক্রি” দেখে আবার চেষ্টা করুন।');
  }).then(async r => {
    const d = await r.json().catch(() => ({ error: `সার্ভার সমস্যা (${r.status})। আবার চেষ্টা করুন।` }));
    if (r.ok && d.error) throw new Error(d.error);
    if (!r.ok) {
      if (r.status === 401 || (r.status === 403 && u === '/auth/session')) {
        showLogin();
      }
      if (d.code === 'PRICE_CHANGED') load(); // মেনুর দাম বদলেছে: নতুন দাম আনা
      throw Object.assign(new Error(d.error || 'সমস্যা হয়েছে'), { code: d.code });
    }
    return d;
  });
};

const $ = id => document.getElementById(id);
const e = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const T = n => '৳' + (Math.round(n * 100) / 100).toLocaleString('en-US');

let M = [], W = [], CATS = [], CSEC = {}, CL = [], SEC = 'bangla';
let gone = [], sel = new Set(), cart = [], bill = null, dirty = true, Q = '', H = [], WD = [], tm;
let CURRENT_USER = null, clockTimer = null;
let DR = [], CUR = 0, PQ = 0, printing = false;
let editAuthorization = null, editAuthorizing = false;
let slipResizerInitialized = false;
const SLIP_WIDTH_KEY = 'fpCashierSlipWidth';
let cashGiven = '';
let tableNo = '';
// ২৪–২৮ নম্বর আসলে পার্সেল ১–৫ (সার্ভার ১–৩০ পর্যন্ত টেবিল নম্বর নেয়)
const PARCEL_NOS = ['24', '25', '26', '27', '28'];
const isParcelNo = n => PARCEL_NOS.includes(String(n));
const bnNo = n => String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
const tableName = n => !n ? 'পার্সেল' : isParcelNo(n) ? 'পার্সেল ' + bnNo(PARCEL_NOS.indexOf(String(n)) + 1) : 'টেবিল ' + n;
const tableShort = n => isParcelNo(n) ? 'P' + (PARCEL_NOS.indexOf(String(n)) + 1) : n;
// প্রিন্টার এলে এখানে true করলেই "সেভ ও প্রিন্ট" ফিরে আসবে
const AUTO_PRINT = true;
// রসিদের সেটিং। আসল ৮০মিমি রোলে পরীক্ষা করে এখানে বদলান
const MIN_RECEIPT_HEIGHT_MM = 110;
const RECEIPT_CREDIT = 'Powered by Sohidul Islam Soikot'; // খালি '' রাখলে ছাপা হবে না
let disc = { type: 'tk', value: '' };
const noDisc = () => ({ type: 'tk', value: '' });
let CAT = '';
const DAY = { h: '', w: '' }; // '' = আজ (রাত ১২টার পর নিজে থেকেই নতুন তারিখ)
let PH = { id: {}, name: {} }; // কর্মীদের ছবি

try { const sv = localStorage.getItem('fpSec'); if (sv === 'bangla' || sv === 'chinese') SEC = sv; } catch (_) { }
try { localStorage.removeItem('fpUse'); } catch (_) { }
const SECN = { bangla: 'বাংলা খাবার', chinese: 'চাইনিজ' };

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
  if (uSecs.length === 1) {
    if (uSecs[0] === 'বাংলা রেস্টুরেন্ট') SEC = 'bangla';
    else if (uSecs[0] === 'চাইনিজ রেস্টুরেন্ট') SEC = 'chinese';
    try { localStorage.setItem('fpSec', SEC); } catch (_) { }
  }
  const secLabel = uSecs.length === 1 ? uSecs[0] : 'সব বিভাগ';
  if ($('wsec-info')) $('wsec-info').textContent = 'বিভাগ: ' + secLabel;
  if ($('who-sec')) $('who-sec').textContent = secLabel;

  $('login-screen').hidden = true;
  $('app-header').hidden = false;
  $('app-main').hidden = false;
  initSlipResizer();
  $('who').textContent = user.name;
  $('who').title = [user.staffRole, ...uSecs].filter(Boolean).join(' · ');
  paintMe();
  loadPhotos();
  restoreDrafts();
  init();
  await load();
  go('bill', false);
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

const PG = ['bill', 'hist', 'wtr'];
function go(p, refresh = true) {
  if (!PG.includes(p)) p = 'bill';
  PG.forEach(x => {
    $('pg-' + x).hidden = x !== p;
    $('n-' + x).classList.toggle('on', x === p);
  });
  document.querySelectorAll('.bn-item').forEach(el => el.classList.toggle('on', el.dataset.page === p));
  if (p !== 'bill') closeSlipSheet();
  if (p === 'bill' && refresh) load();
  // রাত ১২টার পরেও "আজ" যেন নতুন তারিখই দেখায়
  if (p === 'hist') { setDay('h', DAY.h); loadPhotos(); hl(); }
  if (p === 'wtr') { setDay('w', DAY.w); loadPhotos(); wp(); }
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

// বাংলা অক্ষর → সহজ বাংলিশ ধ্বনি (সার্চ র‍্যাংকিং ও ফাজি ম্যাচের জন্য)
const BN_C = { ক: 'k', খ: 'kh', গ: 'g', ঘ: 'gh', ঙ: 'ng', চ: 'ch', ছ: 'ch', জ: 'j', ঝ: 'jh', ঞ: 'n', ট: 't', ঠ: 'th', ড: 'd', ঢ: 'dh', ণ: 'n', ত: 't', থ: 'th', দ: 'd', ধ: 'dh', ন: 'n', প: 'p', ফ: 'f', ব: 'b', ভ: 'bh', ম: 'm', য: 'j', র: 'r', ল: 'l', শ: 's', ষ: 's', স: 's', হ: 'h', ৎ: 't', 'ং': 'ng', 'ঁ': '', 'ঃ': '', '\u09bc': '' };
const BN_V = { অ: 'o', আ: 'a', ই: 'i', ঈ: 'i', উ: 'u', ঊ: 'u', ঋ: 'ri', এ: 'e', ঐ: 'oi', ও: 'o', ঔ: 'ou', 'া': 'a', 'ি': 'i', 'ী': 'i', 'ু': 'u', 'ূ': 'u', 'ৃ': 'ri', 'ে': 'e', 'ৈ': 'oi', 'ো': 'o', 'ৌ': 'ou', '্': '' };
const toPhonetic = s => {
  const rom = [...normText(s).replace(/য\u09bc/g, 'y').replace(/[ডঢ]\u09bc/g, 'r')].map(ch => BN_C[ch] ?? BN_V[ch] ?? ch).join('');
  return rom
    .replace(/ee|ea/g, 'i').replace(/oo|ou/g, 'u').replace(/y$/g, 'i')
    .replace(/chh|ch/g, 'c').replace(/sh/g, 's').replace(/ph/g, 'f')
    .replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k').replace(/q/g, 'k').replace(/z/g, 'j')
    .replace(/[vw](?=[aeiou])/g, 'b').replace(/([kgjtdbpr])h/g, '$1')
    .replace(/(.)\1+/g, '$1');
};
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

const searchMetaCache = new WeakMap();
function getSearchMeta(m) {
  const sig = `${m.code || ''}|${m.name || ''}|${m.nameEn || ''}|${m.category || ''}|${m.note || ''}`;
  let meta = searchMetaCache.get(m);
  if (meta && meta.sig === sig) return meta;
  const code = normText(menuCode(m));
  const full = [m.name, m.nameEn, m.category, m.note].filter(Boolean).map(normText).join(' ');
  const name = normText(m.name);
  const nameEn = normText(m.nameEn || '');
  const words = full.split(/[^a-z0-9\u0980-\u09ff]+/).filter(Boolean);
  const phoneWords = words.map(toPhonetic).filter(Boolean);
  meta = { sig, code, name, nameEn, full, words, phoneWords, phoneFull: phoneWords.join(' ') };
  searchMetaCache.set(m, meta);
  return meta;
}

function expandToken(tok) {
  const out = new Set([tok]);
  const direct = ALIAS_MAP.get(tok);
  if (direct) direct.forEach(a => out.add(a));
  if (tok.length >= 2) {
    ALIAS_MAP.forEach((group, key) => {
      if (key.startsWith(tok) || (tok.length >= 3 && toPhonetic(key) === toPhonetic(tok))) {
        group.forEach(a => out.add(a));
      }
    });
  }
  return [...out];
}

let SUG = [], SUG_IDX = 0;

function findMenu(raw) {
  const q = normText(raw);
  if (!q) return null;
  const tokens = q.split(/\s+/).filter(Boolean);
  const singleAlpha = /^[a-z]+$/.test(q) && q.length === 1;
  const singleCodeLike = /^[a-z]{1,2}\d*$/i.test(q);
  const qPhoneTokens = tokens.map(toPhonetic).filter(Boolean);
  const qAliases = tokens.map(expandToken);
  const bnHits = typeof window.bnSearch === 'function'
    ? window.bnSearch(q, M.map(m => [m.name, m.nameEn, m.category, m.note].filter(Boolean).join(' ')))
    : new Set();

  const codeMatches = [];
  const scored = [];

  for (let i = 0; i < M.length; i++) {
    const m = M[i];
    const meta = getSearchMeta(m);
    const sameSec = availableInSection(m, SEC);
    const secPenalty = sameSec ? 0 : 0.5;

    // ১) কোড হুবহু মিল
    if (meta.code && meta.code === q) {
      codeMatches.push([m, i, 0 + secPenalty]);
      scored.push({ m, i, score: 0 + secPenalty });
      continue;
    }
    // ২) কোড শুরু (যেমন: A লিখলে A1, A2, A3...)
    if (meta.code && meta.code.startsWith(q)) {
      codeMatches.push([m, i, 1 + secPenalty]);
      scored.push({ m, i, score: 1 + secPenalty });
      continue;
    }
    // একক অক্ষর (যেমন শুধু "A") হলে আগে কোড-ম্যাচগুলোই শুধু দেখাবো, যদি কোড ম্যাচ থাকে
    if (singleAlpha) {
      if (meta.words.some(w => w.startsWith(q))) scored.push({ m, i, score: 4 + secPenalty });
      continue;
    }

    // ৩) নাম / ইংরেজি নাম হুবহু বা শুরুতে মিল
    if (meta.name.startsWith(q) || meta.nameEn.startsWith(q)) {
      scored.push({ m, i, score: 2 + secPenalty });
      continue;
    }
    if (meta.name.includes(q) || meta.nameEn.includes(q) || meta.full.includes(q)) {
      scored.push({ m, i, score: 2.8 + secPenalty });
      continue;
    }

    // ৪) প্রতিটি শব্দ বাংলা / ইংরেজি / বাংলিশ / সমার্থক শব্দে মিলছে কি না
    let allOk = true, wordScoreSum = 0;
    for (let t = 0; t < tokens.length; t++) {
      const tok = tokens[t], pt = qPhoneTokens[t], aliases = qAliases[t];
      let best = Infinity;
      if (meta.code && meta.code.startsWith(tok)) best = 0;
      if (best > 0 && meta.words.some(w => w.startsWith(tok))) best = 0.5;
      if (best > 1 && aliases.some(a => meta.full.includes(a))) best = 1;
      if (best > 1 && pt && meta.phoneWords.some(pw => pw.startsWith(pt))) best = 1.2;
      if (best > 1.5 && pt && pt.length >= 2 && meta.phoneFull.includes(pt)) best = 1.8;
      if (best === Infinity) { allOk = false; break; }
      wordScoreSum += best;
    }
    if (allOk) {
      scored.push({ m, i, score: 3 + wordScoreSum / tokens.length + secPenalty });
      continue;
    }

    // ৫) ফাজি বাংলিশ (bnSearch — বানান একটু ভুল হলেও ধরবে)
    if (!singleCodeLike && bnHits.has(i)) {
      scored.push({ m, i, score: 5 + secPenalty });
    }
  }

  // শুধু একটা অক্ষর (যেমন "a") লিখলে যদি কোডে মিল পাওয়া যায়, অযথা নামের ভেতরের 'a' দেখাবো না
  let finalList = singleAlpha && codeMatches.length
    ? scored.filter(x => x.score < 2)
    : scored;

  finalList.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    return byCode([a.m], [b.m]);
  });

  const exact = codeMatches.some(x => x[2] < 1);
  return { exact, list: finalList.map(x => [x.m, x.i]) };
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
  const pool = res ? res.list : all.filter(([m]) => availableInSection(m, SEC));
  const inCat = c => pool.filter(([m]) => m.category === c).sort(byCode);
  const cats = CATS.filter(c => inCat(c).length);
  if (CAT && !cats.includes(CAT)) CAT = '';
  const secCount = k => (res ? pool : all).filter(([m]) => availableInSection(m, k)).length;

  $('secs').innerHTML = Object.keys(SECN).map(k =>
    `<button type="button" class="${!res && SEC === k ? 'on' : ''}" onclick="setSec('${k}')">${SECN[k]}<small>${secCount(k)}</small></button>`
  ).join('');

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
function markHit(name) {
  const q = Q.trim().toLowerCase(), at = q ? name.toLowerCase().indexOf(q) : -1;
  if (at < 0) return e(name);
  return e(name.slice(0, at)) + '<mark>' + e(name.slice(at, at + q.length)) + '</mark>' + e(name.slice(at + q.length));
}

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
  for (const [m, i] of res.list) {
    const itemSec = secOf(m);
    const other = itemSec !== SEC;
    for (let j = 0; j < m.variants.length; j++) {
      if (SUG.length >= 30) break;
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
    const subEn = s.m.nameEn && s.m.nameEn.toLowerCase() !== s.m.name.toLowerCase() ? `<small class="sg-en">${e(s.m.nameEn)}</small>` : '';
    const qtyTag = PQ ? `<em class="sg-qty">×${PQ}</em>` : '';
    return `<div class="sg${k === SUG_IDX ? ' on' : ''}" role="option" aria-selected="${k === SUG_IDX}" data-sg="${k}" onmouseenter="setSugIdx(${k})" onmousedown="event.preventDefault()" onclick="pickSug(${k})">
      <i class="sg-code">${e(code || '–')}</i>
      <span class="sg-name"><b>${markHit(s.m.name)}</b>${varLbl}${secBadge}${qtyTag}${subEn}</span>
      <span class="sg-price">${T(unitPrice(s.v, s.m))}</span>
    </div>`;
  }).join('');
  box.innerHTML = `<div class="sg-list" role="listbox">${rows}</div>
    <div class="sg-hint"><span><kbd>↑</kbd><kbd>↓</kbd> বাছুন</span><span><kbd>Enter</kbd> যোগ করুন</span><span><kbd>52*2</kbd> দিলে ২টা</span><span><kbd>Esc</kbd> মুছুন</span></div>`;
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
function setSec(k) {
  SEC = k; CAT = '';
  try { localStorage.setItem('fpSec', k); } catch (_) { }
  Q = ''; PQ = 0; $('q').value = '';
  syncSearchUi();
  rm();
  if (cart.length) rc(); // বিভাগ বদলালে কার্টের মেনু-আইটেমের দামও সেই বিভাগ অনুযায়ী বদলায়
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
const newDraft = (ws = [], extra = {}) => ({ k: Date.now() + Math.random(), ws, cart: [], bill: null, dirty: true, parcel: false, tableNo: '', ...extra });
const curDraft = () => DR.find(d => d.k === CUR);
const saved = d => isEditBill(d.bill) && !d.dirty;
const activeW = () => W.filter(w => w.active !== false);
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
  const own = DR.filter(d => !d.bill && d.ws.length === 1 && d.ws[0] === name);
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
    const next = DR[Math.min(Math.max(at, 0), DR.length - 1)];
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
  if (d.bill && !isEditBill(d.bill) && (d.bill.kots || []).length) return toast('কিচেনে অর্ডার গেছে, এই বিল বাতিল করা যাবে না', 1);
  if (d.cart.length && !saved(d) && !confirm(`“${draftName(d)}” ট্যাবে ${T(netOf(d))} টাকার আইটেম আছে। বন্ধ করবেন?`)) return;
  dropDraft(k);
}
const isEditBill = b => !!b && b.status !== 'open';
const draftName = d => isEditBill(d.bill) ? `বিল #${d.bill.no} সংশোধন` : (d.ws.join(', ') || 'নতুন বিল');
const printLabel = () => isEditBill(bill) ? (AUTO_PRINT ? 'সংশোধন সেভ ও প্রিন্ট' : 'সংশোধন সেভ করুন') : AUTO_PRINT ? 'সেভ ও প্রিন্ট' : 'সেভ';

function renderDesk() {
  const now = curDraft(); if (!now) return;
  const names = activeW().map(w => w.name), mine = now.ws.join(', ');
  const value = names.includes(mine) ? mine : '';
  // ওয়েটার এক ক্লিকে বাছা যায় (Alt+১…৯ ও কাজ করে)
  const waiterBox = `<select class="wsel" aria-label="ওয়েটার" onchange="onPick(this.value); $('q').focus()">
    <option value="" disabled${value ? '' : ' selected'}>${names.length ? 'ওয়েটার বাছুন' : 'কোনো ওয়েটার নেই'}</option>${names.map((n, i) =>
    `<option value="${e(n)}"${n === value ? ' selected' : ''}>${i + 1}. ${e(n)}</option>`).join('')}</select>`;
  const tableOptions = [...Array.from({ length: 23 }, (_, i) => String(i + 1)), ...PARCEL_NOS]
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
  if (ev.target instanceof Element && ev.target.closest('.table-picker')) return;
  document.querySelectorAll('.table-picker[open]').forEach(picker => { picker.open = false; });
});
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape') document.querySelectorAll('.table-picker[open]').forEach(picker => { picker.open = false; });
});

function tabLabel(d) {
  const waiter = (d.ws || []).join(', ');
  return [tableShort(d.tableNo), waiter].filter(Boolean).join(' · ') || 'নতুন বিল';
}

function renderTabs() {
  numberDrafts();
  const box = $('tabs');
  box.innerHTML = DR.map(d => {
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
  if (isEditBill(bill)) return;
  const g = gone.find(a => a.n === x.n && a.p === x.p && !!a.pr === !!x.pr);
  g ? g.q += q : gone.push({ n: x.n, p: x.p, pr: !!x.pr, q });
  writeQueue([...readQueue(), { id: uid(), draft: String(CUR), name: x.n, price: x.p, qty: q, parcel: !!x.pr, waiter: [...sel].join(', '), tableNo, section: curSection() }]);
  sendRemoved();
}
// কিচেনে যাওয়া পিস (খোলা বিল) আর সেভ হওয়া পিস (বিল সংশোধন) সরানো/কমানো যায় না, শুধু বাড়ানো যায়
function freeQty(x) {
  if (!bill) return Infinity;
  if (isEditBill(bill)) {
    const key = (name, price, pr) => name === x.n && price === x.p && !!pr === !!x.pr;
    const old = bill.lines.reduce((s, l) => s + (key(l.name, l.price, l.parcel) ? l.qty : 0), 0);
    return Math.max(0, cart.reduce((s, c) => s + (key(c.n, c.p, c.pr) ? c.q : 0), 0) - old);
  }
  const same = (name, pr) => name === x.n && !!pr === !!x.pr;
  const sent = (bill.kots || []).reduce((s, t) => s + t.items.reduce((a, k) => a + (same(k.name, k.parcel) ? k.qty : 0), 0), 0);
  return Math.max(0, cart.reduce((s, c) => s + (same(c.n, c.pr) ? c.q : 0), 0) - sent);
}
const lockedMsg = () => toast(isEditBill(bill) ? 'সেভ হওয়া আইটেম কমানো বা সরানো যাবে না, শুধু যোগ করা যাবে' : 'কিচেনে প্রিন্ট হওয়া আইটেম সরানো যাবে না', 1);
function removeLine(i) {
  if (printing) return;
  const x = cart[i], q = Math.min(x.q, freeQty(x));
  if (!q) return lockedMsg();
  toGone(x, q);
  x.q -= q;
  if (x.q < 1) cart.splice(i, 1);
  rc();
}
// কিচেনে যাওয়া আইটেম সরানো: সার্ভারে বিল ও টিকেট থেকে কমে, "সরানো" তালিকায় জমা হয়
let removingSent = false;
async function removeSentLine(i) {
  const x = cart[i], draft = curDraft();
  if (printing || removingSent || !x || !bill) return;
  if (!confirm(`${x.n} × ${x.q} কিচেনে গেছে। তবুও সরাবেন?`)) return;
  removingSent = true;
  printing = true; // শেষ না হওয়া পর্যন্ত সেভ বা ট্যাব বদল নয়
  try {
    const q = x.q;
    const saved = await api(`/bills/${bill._id}/remove-line`, 'POST', {
      rid: uid(), draft: String(CUR), name: x.n, price: x.p, parcel: !!x.pr, qty: q, rev: bill.rev || 0
    });
    cart.splice(cart.indexOf(x), 1);
    printing = false;
    if (saved.voidedAt) { // সার্ভারে আর কোনো আইটেম নেই
      bill = draft.bill = null; delete draft.rid; delete draft.kotRid;
      window.clearKotMini?.();
      if (!cart.length) dropDraft(draft.k); else rc();
    } else {
      bill = draft.bill = saved;
      rc();
    }
    toast(`${x.n} সরানো তালিকায় গেল`);
    window.refreshKot?.();
  } catch (err) {
    if (err.message === 'বিল পাওয়া যায়নি') { printing = false; dropMissingBill(); }
    else toast(err.message, 1);
  } finally {
    removingSent = false;
    printing = false;
  }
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
  if (d < 0 && !freeQty(x)) return lockedMsg();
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
      <button type="button" onclick="qy(${i},-1)"${freeQty(x) ? '' : ' disabled style="opacity:.3"'} aria-label="কমান">−</button>
      <input class="ln-qty" type="text" inputmode="numeric" maxlength="5" autocomplete="off" aria-label="পরিমাণ" value="${x.q}" onfocus="this.select()" onchange="setQty(${i},this.value)">
      <button type="button" onclick="qy(${i},1)" aria-label="বাড়ান">+</button>
    </span>
    <b class="ln-amt">${T(x.p * x.q)}</b>
    ${freeQty(x) ? `<button type="button" class="x${isEditBill(bill) ? '' : ' rm'}" onclick="removeLine(${i})" aria-label="সরান">${isEditBill(bill) ? '×' : 'সরান'}</button>` : `<span class="ln-lock" role="img" aria-label="লক" title="${isEditBill(bill) ? 'সেভ হওয়া আইটেম, সরানো যাবে না' : 'কিচেনে গেছে, সরানো যাবে না'}">🔒</span>`}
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
const lockedSection = () => {
  const s = (CURRENT_USER && CURRENT_USER.section) || [];
  const b = s.includes('বাংলা রেস্টুরেন্ট'), c = s.includes('চাইনিজ রেস্টুরেন্ট');
  return b === c ? null : b ? 'bangla' : 'chinese';
};
const curSection = () => isEditBill(bill) && bill.section ? bill.section : lockedSection() || SEC;
// ডুয়াল প্রাইসিং: চাইনিজ বিভাগ + chinese_price > 0 হলে সেই দাম, নইলে সাধারণ দাম
const unitPrice = (v, m) => FPCalc.unitPrice(v, curSection(), m ? secOf(m) : 'bangla');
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
    $('dc-info' + x).textContent = k.dc.amount ? `${T(k.sub)} − ${T(k.dc.amount)}` : '';
    $('item-cnt' + x).textContent = n + ' আইটেম';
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
      change.innerHTML = `${due ? 'আরও দিতে হবে' : 'ফেরত দিতে হবে'} <b>${T(Math.abs(difference))}</b>`;
    }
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
  if (draft) { Object.assign(draft, { ws, cart, gone, bill, dirty, dc: disc, cashGiven, tableNo }); storeDrafts(); renderDesk(); }
}

function setDiscValue(v) { if (printing) return; disc = { ...disc, value: v }; ri(true); }
function setDiscType(type) { if (printing) return; disc = { ...disc, type }; ri(true); }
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
  if (sel.size !== 1 || !activeW().some(w => sel.has(w.name)))
    return toast('বিল সেভ করতে একজন সক্রিয় ওয়েটার বাছুন', 1);
  const free = cart.filter(x => !(x.p > 0));
  if (free.length && !confirm('দাম ছাড়া আইটেম আছে: ' + free.map(x => x.n).join(', ') + '। তবুও সেভ করবেন?')) return;

  if (cashGiven.trim() && Number.isNaN(FPCalc.value(cashGiven, true))) return toast('“দিয়েছে” ঘরের টাকার অঙ্কটি ঠিক নয়', 1);

  const editing = isEditBill(bill);
  if (editing) {
    if (!editAuthorization || editAuthorization.billId !== bill._id) {
      return toast('এডিট অনুমতি নেই। বিক্রির তালিকা থেকে এডিট চাপুন।', 1);
    }
    const before = bill.total, after = calc().t;
    if (!confirm(`বিল #${bill.no} সংশোধন করবেন?\nআগের মোট ${T(before)} → নতুন মোট ${T(after)}\nসংশোধনকারী হিসেবে আপনার নাম বিলে লেখা থাকবে।`)) return;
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
      ...(editing ? { editToken: editAuthorization.token } : {}),
      waiters: [...sel],
      tableNo,
      discount: { type: disc.type, value: calc().dc.value },
      paid: paidAmount(),
      lines: cart.map(x => ({ name: x.n, price: x.p, qty: x.q, special: x.sp, parcel: !!x.pr }))
    };
    const savedBill = await api(bill ? '/bills/' + bill._id : '/bills', bill ? 'PUT' : 'POST', body);
    bill = savedBill;
    if (editing) {
      editAuthorization = null;
      toast('বিল #' + savedBill.no + ' সংশোধন হয়েছে');
      if (AUTO_PRINT) {
        await printReceipt(buildInvoiceHtml({ ...savedBill, cashier: savedBill.cashierName, duplicate: false }));
        window.printAddedKot?.(added, savedBill);
      }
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
    if (AUTO_PRINT) await printReceipt(receipt);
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
const startISO = v => new Date(v + 'T00:00:00').toISOString();
const endISO = v => new Date(v + 'T23:59:59.999').toISOString();
function setDay(x, v) {
  const today = day(new Date());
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
  try {
    const rows = await api('/photos');
    const next = { id: {}, name: {} };
    rows.forEach(r => {
      const src = 'data:image/jpeg;base64,' + r.photo;
      if (r.staffId) next.id[r.staffId] = src;
      next.name[r.name] = src;
    });
    PH = next;
    paintMe();
    if (!$('pg-hist').hidden) rh();
    if (!$('pg-wtr').hidden) rwp();
  } catch (_) { } // ছবি না এলে নামের অক্ষরই থাকবে
}
const clockTime = d => new Date(d).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

/* ---------- All Sales (Hard-locked: View & Duplicate Reprint) ---------- */
let HELD_VIEW = false, HELD = [], VOIDED = [], GONE = [];
const hl = G(async () => {
  const q = rangeQuery('h'); if (!q) return;
  await sendRemoved();
  const [day, held, removed] = await Promise.all([api('/bills?' + q), api('/bills?held=1'), api('/removed')]);
  HELD = held.filter(b => !b.voidedAt);
  VOIDED = held.filter(b => b.voidedAt);
  // একই অর্ডারের একই আইটেম এক সারিতে; ডিলিট করা ও বাকি আলাদা
  const groups = new Map();
  removed.forEach(r => {
    const k = JSON.stringify([r.draft, r.name, r.price, r.parcel, r.waiter, r.cashierId, !!r.voidedAt, r.reason]);
    const g = groups.get(k);
    if (g) { g.qty += r.qty; g.ids.push(r._id); } else groups.set(k, { ...r, ids: [r._id] });
  });
  GONE = [...groups.values()];
  H = HELD_VIEW ? HELD : day;
  rh();
});
function showHeld(on) { HELD_VIEW = on; hl(); }
const holdBill = G(async i => {
  const reason = (prompt('বিল #' + H[i].no + ' কেন সরাচ্ছেন? (ম্যানেজার দেখবেন)') || '').trim();
  if (!reason) return;
  await api(`/bills/${H[i]._id}/hold`, 'PUT', { reason });
  toast('বিল #' + H[i].no + ' সরানো তালিকায় গেল');
  await hl();
});
const voidBill = G(async i => {
  const managerPin = prompt('বিল #' + H[i].no + ' ডিলিট করতে ম্যানেজারের ৬ অঙ্কের PIN দিন।\nকারণ: ' + (H[i].heldReason || 'লেখা নেই'));
  if (managerPin === null) return;
  await api(`/bills/${H[i]._id}/void`, 'POST', { managerPin });
  toast('বিল ডিলিট হলো, হিসাব থেকে বাদ');
  await hl();
});
const reasonRemoved = G(async i => {
  const reason = (prompt('কেন সরানো হলো? (ম্যানেজার দেখবেন)') || '').trim();
  if (!reason) return;
  await api('/removed/reason', 'PUT', { ids: GONE[i].ids, reason });
  await hl();
});
const voidRemoved = G(async i => {
  const g = GONE[i];
  const managerPin = prompt(`${g.name} × ${g.qty} ডিলিট করতে ম্যানেজারের ৬ অঙ্কের PIN দিন।\nকারণ: ${g.reason || 'লেখা নেই'}`);
  if (managerPin === null) return;
  await api('/removed/void', 'POST', { ids: g.ids, managerPin });
  toast('ডিলিট হলো');
  await hl();
});
// "সরানো" পাতার আইটেম ও ডিলিট করা রেকর্ড
function removedHtml() {
  const when = d => new Date(d).toLocaleDateString('en-GB') + ' ' + clockTime(d);
  const row = (g, i) => `<div class="rmv">
    <div><b>${e(g.name)} × ${g.qty}</b>${g.parcel ? ' · পার্সেল' : ''} <span>${T(g.price * g.qty)}</span>
      <small>${when(g.createdAt)} · ওয়েটার: ${e(g.waiter || '-')}${g.tableNo ? ' · ' + e(tableName(g.tableNo)) : ''} · ক্যাশিয়ার: ${e(g.cashierName || '-')}</small>
      <small>কারণ: ${e(g.reason || 'লেখা হয়নি')}${g.voidedAt ? ` · ডিলিট: ${when(g.voidedAt)} (${e(g.voidedBy || '-')})` : ''}</small></div>
    ${g.voidedAt ? '' : `<span class="rmv-acts">${g.reason ? '' : `<button type="button" class="btn btn-sm" onclick="reasonRemoved(${i})">কারণ লিখুন</button>`}<button type="button" class="btn btn-sm" onclick="voidRemoved(${i})">ডিলিট</button></span>`}
  </div>`;
  const pick = done => GONE.map((g, i) => !!g.voidedAt === done ? row(g, i) : '').join('');
  const open = pick(false);
  const done = VOIDED.map(b => `<div class="rmv"><div><b>বিল #${b.no}</b> <span>${T(b.total)}</span>
      <small>কারণ: ${e(b.heldReason || 'লেখা নেই')} · ডিলিট: ${when(b.voidedAt)} (${e(b.voidedBy || '-')})</small></div></div>`).join('') + pick(true);
  return (open ? `<div class="dayhead"><h3>সরানো আইটেম</h3></div>${open}` : '')
    + (done ? `<details class="rmv-done"><summary>ডিলিট করা রেকর্ড</summary>${done}</details>` : '');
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
// পোর্টালে বিক্রি = actualSell (বোনাস বাদে)। actualSell নেই এমন পুরনো বিলে আগের মতো total
const netSell = x => x && x.actualSell != null ? (+x.actualSell || 0) : (+x.total || 0);
function cashierSummary(rows) {
  const grouped = new Map();
  rows.forEach(x => {
    const meta = cashierMeta(x);
    const g = grouped.get(meta.key) || { ...meta, bills: 0, sales: 0 };
    g.bills += 1;
    g.sales += netSell(x);
    grouped.set(meta.key, g);
  });
  return [...grouped.values()];
}
function editNote(x) {
  const eds = Array.isArray(x.edits) ? x.edits : [];
  if (!eds.length) return '';
  const last = eds[eds.length - 1];
  const net = eds.reduce((s, ed) => s + (+ed.diff || 0), 0);
  return `<details class="sr-edit"><summary>✎ সংশোধিত${eds.length > 1 ? ' (' + eds.length + ' বার)' : ''} · ${editLabel(net)} · ${e(last.by || 'Admin')}</summary>` +
    eds.map(ed => `<div class="sr-edit-row">
      <b>${T(ed.oldTotal)} → ${T(ed.newTotal)}</b> <span class="${ed.diff < 0 ? 'dn' : 'up'}">(${editLabel(ed.diff)})</span>
      <span class="mu">সংশোধন করেছেন <b>${e(ed.by || 'Admin')}</b> · ${editTime(ed.at)}</span>
      <div class="bc-items"><span class="mu">আগে:${ed.oldDiscount ? ` (ডিসকাউন্ট ${T(ed.oldDiscount)})` : ''}</span>${itemChips(ed.oldLines || [])}</div>
    </div>`).join('') + '</details>';
}

async function startEdit(i) {
  const b = H[i];
  if (!b || !(CURRENT_USER && CURRENT_USER.canEditBills) || editAuthorizing) return;
  const managerPin = prompt('বিল এডিট করতে ম্যানেজারের ৬ অঙ্কের PIN দিন।');
  if (managerPin === null) return;

  editAuthorizing = true;
  try {
    const { editToken } = await api(`/bills/${b._id}/edit-authorize`, 'POST', { managerPin });
    editAuthorization = { billId: b._id, token: editToken };
  } catch (error) {
    toast(error.message, 1);
    return;
  } finally {
    editAuthorizing = false;
  }

  let d = DR.find(x => x.bill && x.bill._id === b._id);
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

function rh() {
  const q = $('hq').value.trim().toLowerCase().replace(/^#/, '');
  const selectedCashier = $('hcashier').value;
  const groups = cashierSummary(H);
  $('hcashier').innerHTML = '<option value="">সব ক্যাশিয়ার</option>' +
    groups.slice().sort((a, b) => a.name.localeCompare(b.name, 'bn'))
      .map(g => `<option value="${e(g.key)}">${e(g.name)}</option>`).join('');
  if (groups.some(g => g.key === selectedCashier)) $('hcashier').value = selectedCashier;
  const activeCashier = $('hcashier').value;
  const list = H.map((x, i) => [x, i]).filter(([x]) => {
    const cashier = cashierMeta(x);
    const search = [x.no, cashier.name, cashier.id, ...(x.waiters || [])].join(' ').toLowerCase();
    return (!q || search.includes(q)) && (!activeCashier || cashier.key === activeCashier);
  });
  const canEditBills = !!(CURRENT_USER && CURRENT_USER.canEditBills);
  $('h-all').classList.toggle('on', !HELD_VIEW);
  $('h-held').classList.toggle('on', HELD_VIEW);
  $('h-held-count').textContent = HELD.length + GONE.filter(g => !g.voidedAt).length;
  document.querySelector('#pg-hist .datenav').hidden = HELD_VIEW;
  $('hb').innerHTML = byDay(list, row => row[0].createdAt).map(([k, rows]) =>
    `<div class="dayhead"><h3>${k}<span class="pill">${rows.length}</span></h3><b>${T(rows.reduce((s, [x]) => s + netSell(x), 0))}</b></div>
    <div class="bills">` +
    rows.filter(([x]) => HELD_VIEW || !x.held).map(([x, i]) => {
      const c = cashierMeta(x);
      const cut = x.actualSell != null && +x.totalBonus > 0;
      return `<div class="bl">
        <div class="bl-no"><span class="bno">#${x.no}</span><small>${clockTime(x.createdAt)}</small></div>
        <div class="bl-who">${(x.waiters || []).length
          ? x.waiters.map(n => `<span class="bl-person">${avatar(n)}<b>${e(n)}</b></span>`).join('')
          : '<b>কাউন্টার / পার্সেল</b>'}<span class="bl-cashier">ক্যাশিয়ার: ${e(c.name)}</span></div>
        <div class="bl-items"><span class="bc-items">${itemChips(x.lines)}</span>${editNote(x)}${HELD_VIEW ? `<small class="why">কারণ: ${e(x.heldReason || 'লেখা নেই')}${x.heldBy ? ' · ' + e(x.heldBy) : ''}</small>` : ''}</div>
        <div class="bl-amt"><b>${T(netSell(x))}</b>${x.discount && x.discount.amount ? `<small>ডিসকাউন্ট ${T(x.discount.amount)}</small>` : ''}${cut ? `<small>বিল ${T(x.total)} · বোনাস ${T(x.totalBonus)}</small>` : ''}</div>
        <div class="bl-acts">${canEditBills ? `<button type="button" class="btn btn-sm" onclick="startEdit(${i})">এডিট</button>` : ''}<button type="button" class="btn btn-sm" onclick="${HELD_VIEW ? 'voidBill' : 'holdBill'}(${i})">${HELD_VIEW ? 'ডিলিট' : 'সরান'}</button><button type="button" class="btn btn-sm" onclick="reprintBill(${i})">প্রিন্ট</button></div>
      </div>`;
    }).join('') + '</div>' + (!HELD_VIEW && rows.some(([x]) => x.held)
      ? `<p class="mu">${rows.filter(([x]) => x.held).length}টি বিল সরানো তালিকায় আছে (উপরের মোটে ধরা আছে)।</p>` : '')
  ).join('');
  if (HELD_VIEW) $('hb').innerHTML += removedHtml();
  if (!$('hb').innerHTML) $('hb').innerHTML = `<div class="blank">${HELD_VIEW ? 'সরানো কিছু নেই' : 'এই সময়ে কোনো বিল পাওয়া যায়নি'}</div>`;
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
const wp = G(async () => {
  const q = rangeQuery('w'); if (!q) return;
  const [waiterList, r] = await Promise.all([api('/waiters'), api('/reports/waiters?' + q)]);
  W = waiterList;
  const by = new Map(r.waiters.map(w => [w.name, w]));
  const row = (name, info) => ({ name, bonus: 0, sales: 0, bills: [], staffId: '', section: [], ...by.get(name), ...info });
  const listed = new Set(W.map(w => w.name));
  WD = [
    ...W.map(w => row(w.name, { staffId: w.staffId || '', section: Array.isArray(w.section) ? w.section : [] })),
    // তালিকা থেকে বাদ পড়া ওয়েটারের বিক্রিও যেন হারিয়ে না যায়
    ...r.waiters.filter(w => !listed.has(w.name)).map(w => row(w.name))
  ].sort((a, b) => idNum(a) - idNum(b) || a.name.localeCompare(b.name, 'bn'));

  $('ws').innerHTML = stat('মোট বোনাস', T(WD.reduce((sum, w) => sum + w.bonus, 0)));
  rwp();
});

// ক্যাশিয়ার এক বিভাগের হলে ওয়েটারও সেই বিভাগের, তাই নামের নিচে বিভাগ দেখানোর দরকার নেই
const oneSection = () => Array.isArray(CURRENT_USER && CURRENT_USER.section) && CURRENT_USER.section.length === 1;

function rwp() {
  const q = $('wsearch').value.trim().toLowerCase();
  const list = WD.map((w, i) => [w, i]).filter(([w]) => w.name.toLowerCase().includes(q));
  $('wt').innerHTML = list.map(([w, i]) => `<button type="button" class="pc wc${w.bills.length ? '' : ' idle'}" onclick="wd(${i})">
    <span class="pc-top">
      ${avatar(w.name, w.staffId)}
      <span class="pc-name">
        <b>${e(w.name)}</b>
        ${oneSection() ? '' : `<span class="mu">${e(w.section.join(' · ') || 'ওয়েটার')}</span>`}
      </span>
    </span>
    <span class="wc-nums one"><span class="bonus"><small>বোনাস</small><b>${T(w.bonus)}</b></span></span>
  </button>`).join('') || `<div class="blank">${WD.length ? 'কোনো ওয়েটার পাওয়া যায়নি' : 'আপনার বিভাগে কোনো সক্রিয় ওয়েটার যুক্ত নেই। ম্যানেজার পোর্টাল থেকে ওয়েটার যোগ করুন।'}</div>`;
}

function wd(i) {
  const w = WD[i];
  if (!w) return;
  $('wdlg-name').innerHTML = avatar(w.name, w.staffId) + e(w.name);
  $('wdlg-sub').textContent = oneSection() ? '' : w.section.join(' · ');
  $('wdlg-body').innerHTML = `<div class="wc-nums one"><span class="bonus"><small>মোট বোনাস</small><b>${T(w.bonus)}</b></span></div>` + (byDay(w.bills, b => b.at).map(([k, bills]) =>
    `<h4 class="wd-day">${k}</h4>` + bills.map(b => `<div class="wd-bill">
      <div class="wd-top"><b>${clockTime(b.at)}</b><span class="mu">বিল #${b.no}</span><b class="wd-amt">${T(b.total)}</b></div>
      <div class="bc-items">${itemChips(b.lines || [])}</div>
      <div class="wd-bonus">বোনাস ${T(b.share)}${b.with > 1 ? ` (${b.with} জনে ভাগ)` : ''}</div>
    </div>`).join('')
  ).join('') || '<p class="mu pad">এই সময়ে কোনো বিক্রি নেই</p>');
  $('wdlg').showModal();
  $('wdlg-body').scrollTop = 0;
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
