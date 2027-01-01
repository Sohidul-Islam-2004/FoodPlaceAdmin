const dns = require('dns');
const { stars } = require('../../../public/shared/js/calc');
dns.setServers(['8.8.8.8', '1.1.1.1']);

require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const path = require('path');

const { Admin, Staff, Attendance, Adjust, StaffLogin, CashierEditPin, StaffPhoto, DailySheet, SHEET_KEYS, BLOOD_GROUPS, BalanceSheet, SheetHistory, posSwitches } = require('../../config/schema');
const { BANGLA_BREAKFAST_SLOTS, BANGLA_LUNCH_SLOTS, BANGLA_DINNER_SLOTS, CHINESE_SLOTS, isChineseSellRow, applyAdvanceDelta, withAdvances, emptyCashierDay, getCashierDaySales, getCashierMonthSales, mergeCashierIntoSheet, sheetTotals } = require('./dailyHisab.service');
const { withLock } = require('../../utils/tx');
const { createManagerAuth } = require('../../middlewares/auth.middleware');
const { isWaiterRole, isTruthyFlag } = require('../../utils/roles');
const { cardPath } = require('../../utils/cardKey');
const { STAFF_SECRET, sealStaffPin, openStaffPin: openPin, enDigits, normStaffId, authenticateStaffPin } = require('../staff/staff-pin-auth');

const app = express();
app.set('trust proxy', 1); // Render proxy-এর আসল ক্লায়েন্ট IP চেনার জন্য
const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const DUMMY_HASH = bcrypt.hashSync('timing-pad', 10); // অজানা ইউজারনেমেও bcrypt চলে, যাতে সময় দেখে ইউজারনেম চেনা না যায়

// Middleware
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, '../../../public/views/manager')));

// ডাটাবেস সংযুক্ত না থাকলে ১০ সেকেন্ড ঝুলে না থেকে সঙ্গে সঙ্গে পরিষ্কার বার্তা দেওয়া হয়
app.use('/api', (q, s, n) => mongoose.connection.readyState === 1 ? n()
  : s.status(503).json({ error: 'ডাটাবেসের সঙ্গে সংযোগ হয়নি। কিছুক্ষণ পর আবার চেষ্টা করুন (সংযোগ নিজে থেকে আবার চেষ্টা চলছে)।' }));


app.use('/api/auth/login', rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।' }
}));

// Error wrapper
const wrap = f => (q, s) => f(q, s).catch(e => s.status(400).json({ error: e.code === 11000 ? 'এটি আগে থেকেই আছে' : e.message }));

// ---------- PAYROLL LOGIC ----------
const FREE_OFF = 2; // প্রতি মাসে ২টি ফ্রি ছুটি
const SECTIONS = ['বাংলা রেস্টুরেন্ট', 'চাইনিজ রেস্টুরেন্ট']; // দুটি বিভাগ
const sectionValues = value => Array.isArray(value) ? value : value ? [value] : [];
const validSections = value => sectionValues(value).every(section => SECTIONS.includes(section));
const normalizeSections = value => [...new Set(sectionValues(value))];
const hasSingleSection = (value, sec) => {
  const sections = sectionValues(value);
  return sections.length === 1 && sections[0] === sec;
};
const roleKey = role => String(role || '').normalize('NFC').replace(/[\u200c\u200d\s._()\-]/g, '').toLowerCase();
const roleRank = role => { // জিএম > ডেপুটি ম্যানেজার > অ্যাকাউন্ট > বাকি সবাই
  const k = roleKey(role);
  if (!k) return 3;
  if (k.includes('deputy') || k.includes('ডেপুটি') || k.includes('উপব্যবস্থাপক') || ['dm', 'dgm', 'ডিএম', 'ডিম্যানেজার'].includes(k)) return 1;
  if (['gm', 'জিএম', 'জেম্যানেজার'].includes(k) || k.includes('generalmanager') || k.includes('জেনারেলম্যানেজার') || k.includes('মহাব্যবস্থাপক')) return 0;
  if (k.includes('account') || k.includes('কাউন্ট') || k.includes('হিসাব')) return 2;
  return 3;
};
const isOfficeWideRole = role => roleRank(role) < 3 || ['ব্যবস্থাপক', 'ম্যানেজার', 'manager'].includes(roleKey(role));
const hasSection = (staff, sec) => { // নির্দিষ্ট এক বিভাগে আটকানো কর্মী ছাড়া সবাই সব তালিকায় থাকবে
  const sections = sectionValues(staff.section);
  return isOfficeWideRole(staff.role) || sections.length !== 1 || sections[0] === sec;
};
// সরানো কর্মীর শেষ কাজের দিন = সরানোর আগের দিন। পুরনো রেকর্ডে leftDate নেই, তাই শেষ বদলের তারিখ ধরা হয়।
const lastWorkDay = s => {
  if (s.status !== 'archived') return null;
  const removed = s.leftDate || (s.updatedAt ? new Date(s.updatedAt.getTime() + 6 * 3600e3).toISOString().slice(0, 10) : '');
  return removed ? new Date(Date.parse(removed) - 86400e3).toISOString().slice(0, 10) : '';
};
async function calculatePayroll(ym) {
  const [Y, M] = ym.split('-').map(Number), days = new Date(Y, M, 0).getDate();
  const todayBd = bdNow().toISOString().slice(0, 10), nowYm = todayBd.slice(0, 7), nowDay = +todayBd.slice(8); // বাংলাদেশের আজকের তারিখ
  const staff = (await idOrder(Staff.find({}))).filter(s => { // সরানো কর্মী যে মাসে কাজ করেছেন সেই মাসে থাকবেন
    const last = lastWorkDay(s);
    return last === null || last >= ym + '-01';
  });
  const offs = await Attendance.find({ date: { $lte: ym + '-31' }, status: { $ne: 'present' } });
  const adj = await Adjust.find({ month: ym });
  const adjByStaff = new Map(adj.map(item => [String(item.staff), item]));
  const count = {};
  offs.forEach(o => { const c = count[o.staff] ||= {}, k = o.date.slice(0, 7); c[k] = (c[k] || 0) + 1; });

  return staff.map(s => {
    const j = new Date(s.joinDate), mine = count[s._id] || {};
    const jm = j.getUTCFullYear() + '-' + String(j.getUTCMonth() + 1).padStart(2, '0');
    const [sy, sm] = (s.trackFrom && s.trackFrom > jm ? s.trackFrom : jm).split('-').map(Number); // হিসাব শুরুর মাস
    let y = sy, m = sm, carry = s.openLeave || 0, r = null; // আগে থেকে জমা ছুটি দিয়ে শুরু
    while (y < Y || (y === Y && m <= M)) {
      const avail = carry + FREE_OFF, used = mine[`${y}-${String(m).padStart(2, '0')}`] || 0;
      r = { avail, used, unpaid: Math.max(0, used - avail), carry: Math.max(0, avail - used) };
      carry = r.carry; if (++m > 12) { m = 1; y++; }
    }
    const a = adjByStaff.get(String(s._id)) || {}, daily = s.salary / 30; // দৈনিক বেতন সবসময় মাসিক বেতন ÷ ৩০
    const last = lastWorkDay(s);
    const end = last && last.slice(0, 7) === ym ? +last.slice(8) : days; // এই মাসে চাকরি ছাড়লে শেষ কাজের দিন পর্যন্ত
    const joined = new Date(s.joinDate).toISOString().slice(0, 10);
    const inMonth = r !== null && (!last || last >= joined); // এই মাসে স্টাফ কাজে ছিল কি না
    r = r || { avail: 0, used: 0, unpaid: 0, carry: 0 };
    const pre = (j.getUTCFullYear() === Y && j.getUTCMonth() + 1 === M) ? j.getUTCDate() - 1 : 0; // যোগদানের আগের দিন
    const upto = Math.min(end, ym === nowYm ? nowDay : days); // চলতি মাসে শুধু আজ পর্যন্ত দিনের বেতন, আগের মাসে পুরো মাস
    const paid = r.avail ? Math.max(0, upto - pre - r.unpaid) : 0; // বেতনের দিন = আজ পর্যন্ত দিন − যোগদানের আগের দিন − বিনা বেতনের ছুটি
    const leaveCut = r.avail ? Math.round(daily * r.unpaid) : 0; // ছুটির জন্য কর্তন
    const base = Math.round(daily * paid), fullBase = r.avail ? Math.round(daily * Math.max(0, end - pre - r.unpaid)) : 0;
    return {
      id: s._id, staffId: s.staffId, name: s.name, role: s.role, section: sectionValues(s.section), salary: s.salary, joinDate: s.joinDate, lastDay: last, inMonth, pre, days, daily, ...r, upto, paid, leaveCut, fullBase,
      deduction: leaveCut, base, bonus: a.bonus || 0, loan: a.loan || 0, advance: a.advance || 0,
      net: base + (a.bonus || 0) - (a.loan || 0) - (a.advance || 0)
    };
  });
}

// ---------- ROUTES ----------
app.post('/api/auth/login', wrap(async (q, s) => {
  const username = String(q.body.username || '').trim();
  const password = String(q.body.password || '');
  const wrong = () => s.status(401).json({ error: 'ব্যবহারকারীর নাম অথবা পাসওয়ার্ড ভুল' });
  // শুধু Super Admin portal-এ .env credentials গ্রহণ করা হয়।
  const admin = username ? await Admin.findOne({ username }) : null;
  const ok = await bcrypt.compare(password, admin && admin.password ? admin.password : DUMMY_HASH);
  if (!admin || !ok) return wrong();
  if (admin.active !== true) return s.status(403).json({ error: 'এই অ্যাকাউন্টের ম্যানেজার পোর্টাল অ্যাক্সেস বন্ধ আছে' });
  if (admin.perm && admin.perm.manager && !admin.perm.manager.on) return s.status(403).json({ error: 'এই অ্যাকাউন্টের ব্যবস্থাপক পোর্টালে অনুমতি নেই।' });
  return s.json({ token: jwt.sign({ id: String(admin._id), v: admin.ver || 0 }, SECRET, { expiresIn: '30d' }), username: admin.username, super: false });
}));

// ---------- কর্মী পোর্টাল (আইডি + PIN) ----------
const newPin = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');
const setPin = (staff, pin = newPin()) => StaffLogin.findOneAndUpdate({ staff },
  { $set: { pin: sealStaffPin(pin), fails: 0, lockUntil: null }, $inc: { ver: 1 } }, { upsert: true, new: true, setDefaultsOnInsert: true });
const dupIdMsg = id => `আইডি ${id} অন্য কর্মীর আছে, অন্য নম্বর দিন`;
const idOrder = q => q.collation({ locale: 'en', numericOrdering: true }).sort('staffId'); // EMP-2 < EMP-10: সংখ্যার ক্রমে

app.post('/api/portal/login', rateLimit({
  windowMs: 15 * 60 * 1000, max: 50, skipSuccessfulRequests: true,
  message: { error: 'অনেকবার ভুল চেষ্টা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।' }
}), wrap(async (q, s) => {
  const result = await authenticateStaffPin(q.body.staffId, q.body.pin);
  if (result.locked) return s.status(429).json({ error: 'কয়েকবার ভুল PIN দেওয়া হয়েছে। ১৫ মিনিট পর চেষ্টা করুন অথবা ম্যানেজারকে বলুন।' });
  if (!result.staff) return s.status(401).json({ error: 'আইডি অথবা PIN ভুল' });
  s.json({ token: jwt.sign({ sid: String(result.staff._id), v: result.login.ver }, STAFF_SECRET, { expiresIn: '30d' }) });
}));

// কর্মীর পরিচয় শুধু টোকেন থেকে নেওয়া হয়; ক্লায়েন্টের পাঠানো কোনো আইডি ব্যবহার হয় না
const staffOnly = f => wrap(async (q, s) => {
  let t;
  try { t = jwt.verify((q.headers.authorization || '').replace('Bearer ', ''), STAFF_SECRET); } catch { }
  const rec = t && await StaffLogin.findOne({ staff: t.sid }), st = rec && await Staff.findById(t.sid);
  if (!st || st.status !== 'active' || !rec.enabled || rec.ver !== t.v) return s.status(401).json({ error: 'আবার প্রবেশ করুন' });
  return f(q, s, st);
});
app.get('/api/portal/session', staffOnly((q, s) => s.json({ authenticated: true })));
app.get('/api/portal/idcard-link', staffOnly((q, s, st) => s.json({ path: cardPath(st.staffId) }))); // কর্মী শুধু নিজের কার্ডের QR লিংক পায়; আইডি টোকেন থেকে
const SELF_FIELDS = ['phonePersonal', 'phoneFamily', 'presentAddress', 'permanentAddress', 'bloodGroup'];

// ---------- কর্মীর ছবি ----------
// ব্রাউজার ছবি ছোট করে JPEG বানিয়ে পাঠায় (full ৪০০×৪০০ + thumb ৯৬×৯৬); সার্ভার শুধু যাচাই করে সংরক্ষণ করে
const MAX_FULL = 150 * 1024, MAX_THUMB = 20 * 1024;
const isJpeg = b => b.length > 3 && b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF;
const photoLimit = rateLimit({ windowMs: 60 * 60 * 1000, max: 30, message: { error: 'অনেকবার ছবি পাঠানো হয়েছে। কিছুক্ষণ পর চেষ্টা করুন।' } });
async function savePhoto(staffId, body) {
  const dec = v => typeof v === 'string' ? Buffer.from(v, 'base64') : Buffer.alloc(0);
  const full = dec(body.full), thumb = dec(body.thumb);
  if (!isJpeg(full) || !isJpeg(thumb)) throw new Error('ছবিটি সঠিক নয়');
  if (full.length > MAX_FULL || thumb.length > MAX_THUMB) throw new Error('ছবি অনেক বড়, ছোট ছবি দিন');
  const p = await StaffPhoto.findOneAndUpdate({ staff: staffId }, { $set: { full, thumb }, $inc: { ver: 1 } }, { upsert: true, new: true, setDefaultsOnInsert: true });
  await Staff.findByIdAndUpdate(staffId, { hasPhoto: true });
  return p.ver;
}
const sendJpeg = (s, buf) => { s.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-cache' }); s.send(buf); }; // ETag দিয়ে বদলায়নি হলে ৩০৪

// কর্মী: শুধু নিজের ছবি দেখা ও বদলানো (মোছা নয়); পরিচয় টোকেন থেকে, ক্লায়েন্টের আইডি থেকে নয়
app.get('/api/portal/photo', staffOnly(async (q, s, st) => {
  const p = await StaffPhoto.findOne({ staff: st._id }).select(q.query.size === 'thumb' ? 'thumb' : 'full');
  if (!p) return s.status(404).json({ error: 'ছবি নেই' });
  sendJpeg(s, q.query.size === 'thumb' ? p.thumb : p.full);
}));
app.put('/api/portal/photo', photoLimit, staffOnly(async (q, s, st) => s.json({ ok: true, ver: await savePhoto(st._id, q.body) })));

app.get('/api/portal/me', staffOnly(async (q, s, st) => {
  const today = bdNow().toISOString().slice(0, 10), cur = today.slice(0, 7);
  const join = new Date(st.joinDate).toISOString().slice(0, 10);
  const start = st.trackFrom && st.trackFrom > join.slice(0, 7) ? st.trackFrom : join.slice(0, 7);
  let month = validYm(q.query.month) && q.query.month < cur ? q.query.month : cur;
  if (month < start && start <= cur) month = start;
  const row = (await calculatePayroll(month)).find(r => String(r.id) === String(st._id));
  const recs = await Attendance.find({ staff: st._id, date: new RegExp('^' + month) });
  // বেতনের হিসাব বেতন শিটের হিসাব থেকেই আসে; শুধু এই কর্মীর নিজেরটা পাঠানো হয়
  const leaveCut = row.leaveCut;
  const pay = row.inMonth ? { salary: row.salary, daily: row.daily, leaveCut, adjust: row.base - row.salary + leaveCut, pre: row.pre, upto: row.upto, base: row.base, bonus: row.bonus, loan: row.loan, advance: row.advance, net: row.net } : null;
  s.json({
    pay,
    profile: { name: st.name, hasPhoto: !!st.hasPhoto, staffId: st.staffId, role: st.role || '', section: sectionValues(st.section), joinDate: join, age: st.age || '', dutyHour: st.dutyHour || '', ...Object.fromEntries(SELF_FIELDS.map(k => [k, st[k] || ''])) },
    today, month, start, days: row.days, inMonth: row.inMonth, used: row.used, carry: row.carry, unpaid: row.unpaid,
    offs: recs.filter(r => r.status !== 'present').map(r => ({ date: r.date, approx: r.note === 'excel' })),
    presents: recs.filter(r => r.status === 'present').map(r => r.date)
  });
}));

app.put('/api/portal/profile', staffOnly(async (q, s, st) => {
  const set = {};
  for (const k of SELF_FIELDS) {
    if (typeof q.body[k] !== 'string') continue;
    const v = q.body[k].trim(), phone = k.startsWith('phone');
    if (k === 'bloodGroup' && !BLOOD_GROUPS.includes(v)) throw new Error('রক্তের গ্রুপ সঠিক নয়');
    if (phone && !/^[0-9০-৯+\-\s]{0,20}$/.test(v)) throw new Error('ফোন নম্বর সঠিক নয়');
    if (v.length > 300) throw new Error('ঠিকানা অনেক বড় হয়ে গেছে');
    set[k] = v;
  }
  if (q.body.age !== undefined) {
    const v = enDigits(q.body.age), age = v === '' ? null : Number(v);
    if (age !== null && !(Number.isInteger(age) && age >= 14 && age <= 90)) throw new Error('বয়স ১৪ থেকে ৯০ এর মধ্যে লিখুন');
    set.age = age;
  }
  if (q.body.dutyHour !== undefined) { // দৈনিক কাজের সময় (ঘণ্টা)
    const v = enDigits(String(q.body.dutyHour)).trim(), h = v === '' ? null : Number(v);
    if (h !== null && !(Number.isInteger(h) && h >= 1 && h <= 24)) throw new Error('কাজের সময় ১ থেকে ২৪ ঘণ্টার মধ্যে লিখুন');
    set.dutyHour = h;
  }
  // যোগদানের তারিখ পোর্টাল থেকে বদলানো যায় না; শুধু ম্যানেজার স্টাফ ফর্ম থেকে বদলাবেন
  await Staff.findByIdAndUpdate(st._id, { $set: set });
  s.json({ ok: true });
}));
const inventory = require('../inventory/inventory');
const invStaff = f => staffOnly(async (q, s, st) => {
  const keys = inventory.allowed(st.invAccess);
  if (!keys.length) return s.status(403).json({ error: 'ইনভেন্টরির অনুমতি নেই' });
  s.set('Cache-Control', 'no-store');
  return f(q, s, keys);
});
const invSection = (keys, k) => { if (!keys.includes(k)) throw new Error('এই সেকশনের অনুমতি নেই'); return k; };
const invToday = () => require("../inventory/mainstock").today(); // রাত ৩টা পর্যন্ত আগের দিন
// স্টাফও অ্যাডমিনের মতো যেকোনো তারিখ (আজ পর্যন্ত) দেখতে ও আপডেট করতে পারবে; অনুমতি থাকা সেকশনে আইটেম যোগ/নাম বদল/মুছাও পারবে
const invPortalDate = d => {
  if (d === undefined || d === null || d === '') return invToday();
  if (!validDate(d)) throw new Error('তারিখ সঠিক নয়');
  if (d > invToday()) throw new Error('আজকের পরের তারিখে ইনভেন্টরি দেওয়া যাবে না');
  return d;
};
const mainstockPortalDate = d => {
  if (d === undefined || d === null || d === '') return invToday();
  if (!validDate(d)) throw new Error('তারিখ সঠিক নয়');
  return d;
};
app.get('/api/portal/inventory/sections', invStaff(async (q, s, keys) => s.json({ sections: inventory.sectionList(keys) })));
app.get('/api/portal/inventory', invStaff(async (q, s, keys) => s.json(await inventory.read(invPortalDate(q.query.date), invSection(keys, q.query.section)))));
app.put('/api/portal/inventory', invStaff(async (q, s, keys) => {
  invSection(keys, q.body.section);
  await inventory.save(invPortalDate(q.body.date), q.body);
  s.json({ ok: true });
}));
app.put('/api/portal/inventory/item', invStaff(async (q, s, keys) => {
  invSection(keys, q.body.section);
  await inventory.saveItem(q.body);
  s.json({ ok: true });
}));
app.put('/api/portal/inventory/order', invStaff(async (q, s, keys) => {
  invSection(keys, q.body.section);
  await inventory.reorderItems(q.body);
  s.json({ ok: true });
}));
app.delete('/api/portal/inventory/item', invStaff(async (q, s, keys) => {
  invSection(keys, q.query.section);
  const id = q.query.id === undefined || q.query.id === '' ? NaN : Number(q.query.id);
  await inventory.deleteItem({ section: q.query.section, id });
  s.json({ ok: true });
}));

// ---------- স্টাফ পোর্টাল: মূল ভাণ্ডার ও দোকান (ম্যানেজার যাকে অনুমতি দিয়েছেন শুধু সে) ----------
// অনুমতি থাকলে স্টাফ ম্যানেজারের মতোই দেখতে ও বদলাতে পারে (আইটেম/ক্রয়/দোকানের খাতা)
const PORTAL_KEYS = ['mainstock']; // দোকানের অনুমতি আপাতত বন্ধ
const portalKeys = v => PORTAL_KEYS.filter(k => [].concat(v || []).includes(k));
const portalNeed = (key, msg) => f => staffOnly(async (q, s, st) => {
  if (!portalKeys(st.portalAccess).includes(key)) return s.status(403).json({ error: msg });
  s.set('Cache-Control', 'no-store');
  return f(q, s, st);
});
// ফর্মের একটাই "স্টোর অ্যাক্সেস": দিলে ইনভেন্টরির সব সেকশন ও মূল ভাণ্ডার, না দিলে কোনোটাই না
const applyStoreAccess = b => {
  if (b.storeAccess === undefined) return;
  const on = isTruthyFlag(b.storeAccess);
  b.invAccess = on ? inventory.KEYS : [];
  b.portalAccess = on ? ['mainstock'] : [];
  delete b.storeAccess;
};
// পোর্টাল কোন কোন ট্যাব দেখাবে
app.get('/api/portal/access', staffOnly((q, s, st) => s.json({
  inventory: inventory.allowed(st.invAccess).length > 0,
  mainstock: portalKeys(st.portalAccess).includes('mainstock'),
  shop: portalKeys(st.portalAccess).includes('shop')
})));
const mainstockP = require('../inventory/mainstock');
const msStaff = portalNeed('mainstock', 'মূল ভাণ্ডারের অনুমতি নেই');
const msPid = v => v === undefined || v === '' ? NaN : Number(v);
app.get('/api/portal/mainstock', msStaff(async (q, s) => s.json(await inventory.summary(mainstockPortalDate(q.query.date)))));
app.put('/api/portal/mainstock/item', msStaff(async (q, s) => { await mainstockP.saveItem(q.body); s.json({ ok: true }); }));
app.put('/api/portal/mainstock/order', msStaff(async (q, s) => { await mainstockP.reorderItems(q.body.ids); s.json({ ok: true }); }));
app.delete('/api/portal/mainstock/item', msStaff(async (q, s) => { await mainstockP.deleteItem(msPid(q.query.id)); s.json({ ok: true }); }));
app.put('/api/portal/mainstock/purchase', msStaff(async (q, s) => { await mainstockP.setPurchase(mainstockPortalDate(q.body.date), q.body); s.json({ ok: true }); }));
const shopsP = require('../shop/shop');
const shopStaff = portalNeed('shop', 'দোকানের অনুমতি নেই');
app.get('/api/portal/shops', shopStaff(async (q, s) => s.json(await shopsP.list())));
app.get('/api/portal/shops/detail', shopStaff(async (q, s) => s.json(await shopsP.detail(q.query.id))));
app.put('/api/portal/shops', shopStaff(async (q, s) => s.json({ ok: true, id: await shopsP.saveShop(q.body) })));
app.delete('/api/portal/shops', shopStaff(async (q, s) => { await shopsP.deleteShop(q.query.id); s.json({ ok: true }); }));
app.post('/api/portal/shops/items', shopStaff(async (q, s) => { await shopsP.addItem(q.body); s.json({ ok: true }); }));
app.put('/api/portal/shops/items', shopStaff(async (q, s) => { await shopsP.saveItem(q.body); s.json({ ok: true }); }));
app.delete('/api/portal/shops/items', shopStaff(async (q, s) => { await shopsP.deleteItem(q.query.id); s.json({ ok: true }); }));

app.use('/api/portal', (q, s) => s.status(404).json({ error: 'পাওয়া যায়নি' }));

// Auth Middleware for all routes below
app.use('/api', createManagerAuth(SECRET, {
  loadAdmin: id => mongoose.isValidObjectId(id) ? Admin.findById(id).select('name username active ver perm').lean() : null
}));
// Super Admin দৈনিক হিসাব বন্ধ রাখলে কোনো ব্যবস্থাপকই শিট পড়তে বা বদলাতে পারবেন না
app.use('/api/daily', (q, s, next) => posSwitches().then(({ dailyOn }) => dailyOn
  ? next()
  : s.status(403).json({ error: 'দৈনিক হিসাব এখন বন্ধ আছে।' }), next));
// সুপার অ্যাডমিনের দেওয়া অনুমতি প্রতিটি অনুরোধে সার্ভারে যাচাই হয়
const API_MODULE = { staff: 'staff', 'idcard-links': 'staff', attendance: 'att', payroll: 'pay', adjust: 'pay', logins: 'logins', 'cashier-edit-pin': 'logins', daily: 'acct', menu: 'menu', inventory: 'inventory', mainstock: 'mainstock', shops: 'shop', 'balance-sheet': 'balance' };
app.use('/api', (q, s, next) => {
  const [first] = q.path.toLowerCase().split('/').filter(Boolean);
  const module = API_MODULE[first];
  if (module === 'shop' || module === 'balance')
    return s.status(403).json({ error: 'এই বিভাগটি আর ব্যবহার করা হয় না।' });

  const perm = q.admin.perm && q.admin.perm.manager;
  if (!perm) return next(); // পুরোনো অ্যাকাউন্ট: সব আগের মতো
  if (!perm.on) return s.status(403).json({ error: 'এই কাজের অনুমতি আপনার নেই।' });
  const hasModulePermissions = Object.values(API_MODULE).some(module =>
    Object.prototype.hasOwnProperty.call(perm, module)
  );
  if (!hasModulePermissions) return next(); // পুরোনো আংশিক সেটিং: তৈরি হওয়ার সময় সব মডিউল খোলা ছিল
  const [, second] = q.path.toLowerCase().split('/').filter(Boolean);
  const read = q.method === 'GET' || q.method === 'HEAD';
  const level = perm[module];
  let ok = level === 'edit' || (level === 'view' && read) || (first === 'auth' && second === 'me');
  // কর্মী তালিকা ও ছবি হাজিরা/বেতন পাতাতেও লাগে
  if (!ok && read && (first === 'staff' || first === 'photos')) ok = ['staff', 'att', 'pay'].some(k => perm[k] === 'view' || perm[k] === 'edit');
  if (!ok) return s.status(403).json({ error: 'এই কাজের অনুমতি আপনার নেই।' });
  next();
});
app.get('/api/auth/me', wrap(async (q, s) => {
  const found = mongoose.isValidObjectId(q.admin.id) ? await Admin.findById(q.admin.id).select('+photo').lean() : null;
  const b = found && found.photo;
  const photo = b ? 'data:image/jpeg;base64,' + Buffer.from(b.buffer || b).toString('base64') : undefined;
  s.json({ name: q.admin.name, photo, perm: (q.admin.perm && q.admin.perm.manager) || null, dailyOn: (await posSwitches()).dailyOn });
}));
app.get('/api/cashier-edit-pin', wrap(async (q, s) => {
  const pin = await CashierEditPin.findById('cashier-edit').select('_id').lean();
  s.json({ configured: !!pin });
}));
app.put('/api/cashier-edit-pin', wrap(async (q, s) => {
  const pin = String(q.body && q.body.pin || '').replace(/[০-৯]/g, digit => '০১২৩৪৫৬৭৮৯'.indexOf(digit));
  if (!/^\d{6}$/.test(pin)) throw new Error('বিল এডিট PIN ৬ অঙ্কের হতে হবে');
  await CashierEditPin.findOneAndUpdate(
    { _id: 'cashier-edit' },
    { $set: { hash: await bcrypt.hash(pin, 10) } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  s.json({ configured: true });
}));
const invDate = d => { if (!validDate(d)) throw new Error('তারিখ সঠিক নয়'); return d; };
const mainstockDate = d => { if (!validDate(d)) throw new Error('তারিখ সঠিক নয়'); return d; };
app.get('/api/inventory/sections', wrap(async (q, s) => s.json({ sections: inventory.sectionList(inventory.KEYS) })));
app.get('/api/inventory', wrap(async (q, s) => {
  if (!inventory.KEYS.includes(q.query.section)) throw new Error('সেকশন সঠিক নয়');
  s.json(await inventory.read(invDate(q.query.date), q.query.section));
}));
app.put('/api/inventory/item', wrap(async (q, s) => { await inventory.saveItem(q.body); s.json({ ok: true }); }));
app.put('/api/inventory/order', wrap(async (q, s) => { await inventory.reorderItems(q.body); s.json({ ok: true }); }));
app.delete('/api/inventory/item', wrap(async (q, s) => {
  const id = q.query.id === undefined || q.query.id === '' ? NaN : Number(q.query.id);
  await inventory.deleteItem({ section: q.query.section, id });
  s.json({ ok: true });
}));
app.put('/api/inventory', wrap(async (q, s) => { await inventory.save(invDate(q.body.date), q.body); s.json({ ok: true }); }));

// মূল ভাণ্ডার (শুধু ম্যানেজার): আইটেম, ক্রয়, আর ক্যাটাগরি থেকে আসা দেওয়া/ফেরতের হিসাব
const mainstock = require('../inventory/mainstock');
const msId = v => v === undefined || v === '' ? NaN : Number(v);
app.get('/api/mainstock', wrap(async (q, s) => { s.set('Cache-Control', 'no-store'); s.json(await inventory.summary(mainstockDate(q.query.date))); }));
app.put('/api/mainstock/item', wrap(async (q, s) => { await mainstock.saveItem(q.body); s.json({ ok: true }); }));
app.put('/api/mainstock/order', wrap(async (q, s) => { await mainstock.reorderItems(q.body.ids); s.json({ ok: true }); }));
app.delete('/api/mainstock/item', wrap(async (q, s) => { await mainstock.deleteItem(msId(q.query.id)); s.json({ ok: true }); }));
app.put('/api/mainstock/purchase', wrap(async (q, s) => { await mainstock.setPurchase(mainstockDate(q.body.date), q.body); s.json({ ok: true }); }));
app.post('/api/mainstock/entry', wrap(async (q, s) => { await mainstock.addEntry(mainstockDate(q.body.date), q.body); s.json({ ok: true }); }));
app.delete('/api/mainstock/entry', wrap(async (q, s) => { await mainstock.deleteEntry(q.query.id); s.json({ ok: true }); }));

// দোকান (শুধু ম্যানেজার): দোকানের নামে খাতা, প্রতিটির নিচে কেনা আইটেম
const shops = require('../shop/shop');
app.get('/api/shops', wrap(async (q, s) => { s.set('Cache-Control', 'no-store'); s.json(await shops.list()); }));
app.get('/api/shops/detail', wrap(async (q, s) => { s.set('Cache-Control', 'no-store'); s.json(await shops.detail(q.query.id)); }));
app.put('/api/shops', wrap(async (q, s) => s.json({ ok: true, id: await shops.saveShop(q.body) })));
app.delete('/api/shops', wrap(async (q, s) => { await shops.deleteShop(q.query.id); s.json({ ok: true }); }));
app.post('/api/shops/items', wrap(async (q, s) => { await shops.addItem(q.body); s.json({ ok: true }); }));
app.put('/api/shops/items', wrap(async (q, s) => { await shops.saveItem(q.body); s.json({ ok: true }); }));
app.delete('/api/shops/items', wrap(async (q, s) => { await shops.deleteItem(q.query.id); s.json({ ok: true }); }));


app.get('/api/staff', wrap(async (q, s) => s.json(await idOrder(Staff.find(q.query.status ? { status: q.query.status } : {})))));

app.post('/api/staff', wrap(async (q, s) => {
  const wantId = String(q.body.staffId ?? '').trim(); // ফাঁকা থাকলে নিজে থেকে পরের নম্বর
  delete q.body.staffId; delete q.body.status; delete q.body.hasPhoto; delete q.body.leftDate;
  if (wantId) {
    const id = normStaffId(wantId);
    if (!id) throw new Error('আইডি শুধু সংখ্যা হতে হবে (যেমন: 15)');
    if (await Staff.exists({ staffId: id })) throw new Error(dupIdMsg(id));
    q.body.staffId = id;
  }
  if (!q.body.joinDate) q.body.joinDate = bdNow().toISOString().slice(0, 10); // বাংলাদেশ সময়ে আজকের তারিখ
  if (!validSections(q.body.section)) throw new Error('বিভাগ সঠিক নয়');
  q.body.section = normalizeSections(q.body.section);
  if (!String(q.body.role || '').trim()) throw new Error('পদবী লিখুন'); // নাম, পদবী ও বেতন বাধ্যতামূলক, বাকি সব ঐচ্ছিক
  q.body.show_in_pos = isWaiterRole(q.body.role) && isTruthyFlag(q.body.show_in_pos); // ওয়েটার না হলে সবসময় false
  applyStoreAccess(q.body);
  q.body.invAccess = inventory.allowed([].concat(q.body.invAccess || []));
  q.body.portalAccess = portalKeys(q.body.portalAccess);
  if (!q.body.trackFrom) { // আগে যোগ দেওয়া কর্মীর হিসাব চলতি মাস থেকে শুরু
    const jm = new Date(q.body.joinDate || Date.now()).toISOString().slice(0, 7), cm = bdNow().toISOString().slice(0, 7);
    q.body.trackFrom = jm > cm ? jm : cm;
  }
  for (let i = 0; i < 5; i++) {
    try {
      const created = await Staff.create(q.body);
      await setPin(created._id).catch(e => console.error('PIN তৈরি হয়নি:', e.message)); // নতুন কর্মীর PIN নিজে থেকে তৈরি
      return s.json(created);
    }
    catch (e) {
      if (e.code === 11000 && /staffId/.test(e.message)) { if (wantId) throw new Error(dupIdMsg(q.body.staffId)); delete q.body.staffId; continue; }
      throw e;
    }
  }
  throw new Error('কর্মী নম্বর তৈরি করা যায়নি');
}));

app.put('/api/staff/:id', wrap(async (q, s) => {
  for (const key of Object.keys(q.body)) if (key.startsWith('$') || key.includes('.')) delete q.body[key];
  applyStoreAccess(q.body);
  const wantId = String(q.body.staffId ?? '').trim();
  delete q.body.staffId; delete q.body.hasPhoto; delete q.body.leftDate;
  if (q.body.status === 'archived') q.body.leftDate = bdNow().toISOString().slice(0, 10);
  if (q.body.status === 'active') q.body.leftDate = '';
  let oldId = null;
  if (wantId) { // আইডি বদলানো: সংখ্যা দিলেই EMP-০১৫ ধরনের রূপ হবে
    const id = normStaffId(wantId);
    if (!id) throw new Error('আইডি শুধু সংখ্যা হতে হবে (যেমন: 15)');
    const cur = await Staff.findById(q.params.id).select('staffId');
    if (!cur) throw new Error('কর্মী পাওয়া যায়নি');
    if (cur.staffId !== id) {
      if (await Staff.exists({ staffId: id, _id: { $ne: cur._id } })) throw new Error(dupIdMsg(id));
      q.body.staffId = id; oldId = cur.staffId;
    }
  }
  if (q.body.role !== undefined && !String(q.body.role).trim()) throw new Error('পদবী লিখুন');
  if (q.body.section !== undefined) {
    if (!validSections(q.body.section)) throw new Error('বিভাগ সঠিক নয়');
    q.body.section = normalizeSections(q.body.section);
  }
  if (q.body.invAccess !== undefined) q.body.invAccess = inventory.allowed([].concat(q.body.invAccess));
  if (q.body.portalAccess !== undefined) q.body.portalAccess = portalKeys(q.body.portalAccess);
  if (q.body.role !== undefined || q.body.show_in_pos !== undefined) {
    const current = await Staff.findById(q.params.id).select('role show_in_pos');
    if (!current) throw new Error('কর্মী পাওয়া যায়নি');
    const role = q.body.role !== undefined ? q.body.role : current.role;
    const wanted = q.body.show_in_pos !== undefined ? isTruthyFlag(q.body.show_in_pos) : !!current.show_in_pos;
    q.body.show_in_pos = isWaiterRole(role) && wanted; // পদ ওয়েটার থেকে বদলে গেলে আপনাআপনি false হয়ে যায়
  }
  const updated = await Staff.findByIdAndUpdate(q.params.id, q.body, { new: true, runValidators: true });
  if (!updated) throw new Error('কর্মী পাওয়া যায়নি');
  if (oldId && mongoose.models.Bill) await mongoose.models.Bill.updateMany({ cashierId: oldId }, { cashierId: updated.staffId }).catch(e => console.error('বিলের আইডি হালনাগাদ হয়নি:', e.message));
  s.json(updated);
}));

app.delete('/api/staff/:id', wrap(async (q, s) => {
  if (q.query.hard) {
    // হাজিরা বা বেতনের হিসাব আছে এমন কর্মী স্থায়ীভাবে মোছা যায় না (আর্কাইভ করুন)
    if (await Attendance.exists({ staff: q.params.id }) || await Adjust.exists({ staff: q.params.id }))
      throw new Error('এই কর্মীর হাজিরা/বেতনের হিসাব আছে, তাই স্থায়ীভাবে মোছা যাবে না');
    await Staff.findByIdAndDelete(q.params.id);
    await Attendance.deleteMany({ staff: q.params.id });
    await Adjust.deleteMany({ staff: q.params.id });
    await StaffLogin.deleteMany({ staff: q.params.id });
    await StaffPhoto.deleteMany({ staff: q.params.id });
  } else {
    await Staff.findByIdAndUpdate(q.params.id, { status: 'archived', leftDate: bdNow().toISOString().slice(0, 10) });
  }
  s.json({ ok: true });
}));

// আইডি কার্ডের QR-এর লিংক (প্রতি কর্মীর গোপন চাবিসহ)
app.get('/api/idcard-links', wrap(async (q, s) => {
  const ids = String(q.query.ids || '').split(',').filter(id => mongoose.isValidObjectId(id)).slice(0, 200);
  const rows = await Staff.find({ _id: { $in: ids } }).select('staffId');
  s.json(Object.fromEntries(rows.map(r => [String(r._id), cardPath(r.staffId)])));
}));

// ---------- কর্মীর ছবি (ম্যানেজার: যে কারও ছবি দিতে, বদলাতে ও সরাতে পারবেন) ----------
app.get('/api/photos/thumbs', wrap(async (q, s) => { // সবার ছোট ছবি এক অনুরোধে; ETag থাকায় বদলায়নি হলে ডেটা আবার যায় না
  const rows = await StaffPhoto.find({}).select('staff thumb ver');
  s.set('Cache-Control', 'private, no-cache');
  s.json(Object.fromEntries(rows.map(p => [String(p.staff), { v: p.ver, d: p.thumb.toString('base64') }])));
}));
app.get('/api/staff/:id/photo', wrap(async (q, s) => {
  const p = await StaffPhoto.findOne({ staff: q.params.id }).select('full');
  if (!p) return s.status(404).json({ error: 'ছবি নেই' });
  sendJpeg(s, p.full);
}));
app.put('/api/staff/:id/photo', photoLimit, wrap(async (q, s) => {
  if (!await Staff.exists({ _id: q.params.id })) throw new Error('কর্মী পাওয়া যায়নি');
  s.json({ ok: true, ver: await savePhoto(q.params.id, q.body) });
}));
app.delete('/api/staff/:id/photo', wrap(async (q, s) => {
  await StaffPhoto.deleteOne({ staff: q.params.id });
  await Staff.findByIdAndUpdate(q.params.id, { hasPhoto: false });
  s.json({ ok: true });
}));

// ---------- কর্মীদের লগইন (শুধু ম্যানেজার) ----------
app.get('/api/logins', wrap(async (q, s) => {
  const [staff, logins] = await Promise.all([idOrder(Staff.find({ status: 'active' })), StaffLogin.find({})]);
  const map = new Map(logins.map(l => [String(l.staff), l]));
  s.set('Cache-Control', 'no-store');
  s.json(staff.map(st => {
    const l = map.get(String(st._id));
    return { id: st._id, staffId: st.staffId, name: st.name, role: st.role, section: sectionValues(st.section), pin: l ? openPin(l.pin) : null, enabled: l ? l.enabled : false, locked: !!(l && l.lockUntil && l.lockUntil > Date.now()) };
  }));
}));
app.post('/api/logins/generate', wrap(async (q, s) => { // যাদের PIN নেই শুধু তাদের তৈরি হয়; আগের PIN বদলায় না
  const [staff, logins] = await Promise.all([Staff.find({ status: 'active' }), StaffLogin.find({})]);
  const have = new Set(logins.filter(l => openPin(l.pin)).map(l => String(l.staff)));
  const missing = staff.filter(st => !have.has(String(st._id)));
  for (const st of missing) await setPin(st._id);
  s.json({ count: missing.length });
}));
app.put('/api/logins/:id', wrap(async (q, s) => {
  const st = await Staff.findById(q.params.id);
  if (!st) throw new Error('কর্মী পাওয়া যায়নি');
  const { regenerate, enabled } = q.body; // PIN সবসময় নিজে থেকে তৈরি হয়, হাতে বসানো যায় না
  if (regenerate) await setPin(st._id);
  else if (typeof enabled === 'boolean') await StaffLogin.findOneAndUpdate({ staff: st._id }, { $set: { enabled, fails: 0, lockUntil: null }, $inc: { ver: 1 } });
  s.json({ ok: true });
}));

app.get('/api/attendance', wrap(async (q, s) => {
  const m = (q.query.month || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); // Regex escape
  s.json(await Attendance.find({ date: new RegExp('^' + m) }));
}));

app.put('/api/attendance', wrap((q, s) => withLock(`att:${q.body.staff}:${q.body.date}`, async () => {
  const { staff, date, status } = q.body, st = await Staff.findById(staff);
  if (!st) throw new Error('কর্মী পাওয়া যায়নি');
  const todayStr = new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10); // Bangladesh time (UTC+6)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('তারিখ সঠিক নয়');
  if (date > todayStr) throw new Error('ভবিষ্যতের তারিখে ছুটি দেওয়া যাবে না');
  if (date < st.joinDate.toISOString().slice(0, 10)) throw new Error('যোগদানের আগের তারিখে ছুটি দেওয়া যাবে না');
  if (status !== undefined && status !== null && !['present', 'off'].includes(status)) throw new Error('হাজিরার অবস্থা সঠিক নয়');
  const ex = await Attendance.findOneAndDelete({ staff, date });
  if (status) await Attendance.create({ staff, date, status });
  else if (status === null) {
    s.json({ off: false, status: null });
    return;
  }
  else if (!ex) await Attendance.create({ staff, date, status: 'off' });
  s.json({ off: status ? status === 'off' : !ex, status: status || (ex ? 'off' : 'off') });
})));

const bdNow = () => new Date(Date.now() + 6 * 3600e3); // Bangladesh time (UTC+6)
const validYm = m => /^\d{4}-\d{2}$/.test(m || '');
app.get('/api/payroll', wrap(async (q, s) => {
  if (!validYm(q.query.month)) throw new Error('মাস সঠিক নয়');
  s.json(await calculatePayroll(q.query.month));
}));

app.put('/api/adjust', wrap(async (q, s) => {
  const { staff, month, bonus, loan, advance } = q.body;
  if (!validYm(month)) throw new Error('মাস সঠিক নয়');
  if ([bonus, loan, advance].some(v => +v < 0)) throw new Error('টাকার পরিমাণ ঋণাত্মক হতে পারবে না');
  const set = Object.fromEntries(Object.entries({ bonus, loan, advance }).filter(([, v]) => v !== undefined).map(([k, v]) => [k, +v || 0]));
  await withLock(`adjust:${staff}:${month}`, async () => {
    if (advance !== undefined) {
      const current = await Adjust.findOne({ staff, month }).lean();
      const today = bdNow().toISOString().slice(0, 10);
      let delta = set.advance - (current?.advance || 0);
      if (delta > 0 && month < today.slice(0, 7)) delta = 0; // পুরনো মাস সংশোধন করলে আজকের খরচে যোগ হয় না
      if (delta) set.advanceLog = applyAdvanceDelta(current?.advanceLog, delta, today);
    }
    s.json(await Adjust.findOneAndUpdate({ staff, month }, set, { upsert: true, new: true }));
  });
}));

app.post('/api/adjust/copy', wrap(async (q, s) => {   // আগের মাসের ভাতা ও লোন কর্তন নতুন মাসে আনে (অগ্রিম প্রতি মাসে নতুন, তাই আনা হয় না)
  const { from, to } = q.body; if (!validYm(from) || !validYm(to)) throw new Error('মাস সঠিক নয়');
  let n = 0;
  for (const a of await Adjust.find({ month: from, $or: [{ bonus: { $gt: 0 } }, { loan: { $gt: 0 } }] })) {
    const ex = await Adjust.findOne({ staff: a.staff, month: to });
    if (ex && (ex.bonus || ex.loan)) continue;
    await Adjust.findOneAndUpdate({ staff: a.staff, month: to }, { bonus: a.bonus, loan: a.loan }, { upsert: true }); n++;
  }
  s.json({ count: n });
}));

// ---------- দৈনিক হিসাব শিট (শুধু ম্যানেজার) ----------
const validDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !isNaN(new Date(d + 'T00:00:00Z'));
const row = (label, amount = 0, source = '') => ({ label, amount, source });
const DEFAULT_SHEET = () => ({
  breakfast: BANGLA_BREAKFAST_SLOTS.map(l => row(l)),
  lunch: BANGLA_LUNCH_SLOTS.map(l => row(l)),
  dinner: BANGLA_DINNER_SLOTS.map(l => row(l)),
  chinese: CHINESE_SLOTS.map(l => row(l)),
  other: ['পার্টি সেল', 'চাইনিজ সেল', 'হল ভাড়া প্রাপ্ত', 'অর্ডারি সেল'].map(l => row(l)),
  foundation: ['স্টাফ বেতন', 'বিদ্যুৎ বিল', 'ওয়াসা বিল', 'ভ্যাট বিল', 'স্টাফ হাউজ ভাড়া', 'ময়লার বিল', 'ফিল্টার পানির বিল', 'হল ভাড়া', 'জেনারেটর রুম বিল', 'দৈনিক দোকান ভাড়া', 'মহিলা দৈনিক বেতন - ২ জন'].map(l => row(l)),
  running: ['পলিথিন, ঠোঙ্গা, টিস্যু', 'কক ও মোজক (২৫০ মি.)', 'চাইনিজ বাজার', 'কাঁচা বাজার', 'রিটেইল বাজার', 'ফলের বাজার', 'মিডিয়াম চিংড়ি (৬৫০×২ কেজি)', 'মাছ বাজার', 'স্টাফ মাছ বাজার', 'রুটি স্ট্যান্ড চেরি ফ্রুট', 'মার্কিন কাপড় ও ঝাড়ু', 'রুটি স্ট্যান্ড বিস্কুট ক্রাম', 'ফটোকপি', 'খান ডেকোরেটর', 'অফিস স্টেশনারি', 'মোবাইল রিচার্জ (নাসের স্টোর)'].map(l => row(l)),
  party: ['ডিম (আসাদুল)', 'মুরগি (সালাম)', 'খাসি (লতিফ)', 'গরু (হারুন মোল্লা)', 'নেহারি (সিদ্দিক)', 'পার্সেল বক্স - এস.আর. প্রিন্টিং', 'দই (নান্নু)', 'সিলিন্ডার গ্যাস', 'কয়লা ১ বস্তা', 'মিনারেল ওয়াটার', 'বেকিং ও কাস্টার্ড পাউডার', 'পেপসি ও ডিউ (কেএস)', 'কাবাব মসলা', 'ময়দা বস্তা', 'পাম্প তেল', 'মুদি মাল / গ্রোসারি'].map(l => row(l)),
  purchase: [row(''), row('')],
  staffCost: [row(''), row('')],
  due: ['চেয়ারম্যান স্যার', 'কামরুল স্যার', 'সঞ্জিদা ম্যাম'].map(l => row(l)),
  dueCollect: [row('বাকি আদায়')],
  less: [row('')],
  stock: [row('স্টক')]
});
const CLOSING_KEYS = ['due', 'dueCollect', 'less', 'stock'];
// পুরনো সেভ করা শিটে সমাপনী অংশ না থাকলে ডিফল্ট সারি দেখায়
const withClosingRows = sheet => {
  const base = DEFAULT_SHEET();
  for (const k of CLOSING_KEYS) if (!sheet[k].length) sheet[k] = base[k];
  return sheet;
};
// অ্যাটেনডেন্স থেকে ওই দিনের উপস্থিত স্টাফ
async function staffPresentOn(date) {
  const ids = await Staff.find({ status: 'active', joinDate: { $lte: new Date(date + 'T23:59:59+06:00') } }).distinct('_id');
  const off = await Attendance.countDocuments({ date, status: { $ne: 'present' }, staff: { $in: ids } });
  return Math.max(ids.length - off, 0);
}
const ADVANCE_ROLES = { chef: 'রাঁধুনি', cook: 'রাঁধুনি', cleaner: 'পরিচ্ছন্নতাকর্মী', waiter: 'পরিবেশনকর্মী', cashier: 'ক্যাশিয়ার', manager: 'ব্যবস্থাপক', helper: 'সহকারী', dishwasher: 'বাসন পরিষ্কারক' };
// বেতন শিটে যেসব দিনে অগ্রিম দেওয়া হয়েছে: তারিখ → [{ label: 'নাম (পদবী)', amount }]
async function advancesByDate(match) {
  const docs = await Adjust.find({ 'advanceLog.date': match }).lean();
  const staff = docs.length ? await Staff.find({ _id: { $in: docs.map(d => d.staff) } }, 'name role').lean() : [];
  const byId = new Map(staff.map(x => [String(x._id), x]));
  const out = new Map();
  for (const d of docs) {
    const who = byId.get(String(d.staff));
    const role = String(who?.role || '').trim();
    const label = who ? who.name + (role ? ` (${ADVANCE_ROLES[role.toLowerCase()] || role})` : '') : 'মুছে ফেলা কর্মী';
    for (const e of d.advanceLog) {
      if (!(typeof match === 'string' ? e.date === match : match.test(e.date))) continue;
      if (!out.has(e.date)) out.set(e.date, []);
      out.get(e.date).push({ label, amount: e.amount });
    }
  }
  return out;
}
const plainRows = rows => (rows || []).map(r => ({
  label: r.label || '',
  amount: r.amount || 0,
  source: ['cashier', 'manual', 'advance'].includes(r.source) ? r.source : ''
}));
// নতুন তারিখে আগের শিটের সারি-নাম আসে (ম্যানেজারের যোগ করা সারিসহ); দৈনিক ফাউন্ডেশনের টাকাও আসে, বাকি টাকা ফাঁকা
const draftFor = prev => {
  const base = DEFAULT_SHEET();
  if (!prev) return base;
  const out = {};
  for (const k of SHEET_KEYS) {
    if (k === 'purchase' || k === 'staffCost') { out[k] = base[k]; continue; }
    const rows = plainRows(prev[k]);
    out[k] = rows.length ? rows.map(r => ({ label: r.label, amount: k === 'foundation' ? r.amount : 0, source: '' })) : base[k];
  }
  return out;
};
const cleanSheet = body => {
  const out = {};
  for (const k of SHEET_KEYS) {
    const rows = (k === 'chinese' || CLOSING_KEYS.includes(k)) && body[k] === undefined ? [] : body[k];
    if (!Array.isArray(rows)) throw new Error('শিটের তথ্য সঠিক নয়');
    if (rows.length > 200) throw new Error('একটি তালিকায় অনেক বেশি সারি');
    out[k] = rows.map(r => {
      const label = String((r && r.label) ?? '').trim().slice(0, 120), n = r && r.amount !== '' && r.amount != null ? Number(r.amount) : 0;
      if (!Number.isFinite(n) || n < 0 || n > 1e9) throw new Error('টাকার পরিমাণ সঠিক নয়');
      const rawSource = r && typeof r.source === 'string' ? r.source : '';
      const source = ['cashier', 'manual', 'advance'].includes(rawSource) ? rawSource : '';
      return { label, amount: Math.round(n * 100) / 100, source };
    }).filter(r => r.label || r.amount); // নাম ও টাকা দুটোই ফাঁকা সারি বাদ
  }
  // চাইনিজ আয়ের সারি থাকলে তার মোট স্বয়ংক্রিয়ভাবে 'চাইনিজ সেল' সারিতে বসানো হবে
  if (out.chinese.length > 0) {
    const chineseTotal = Math.round(out.chinese.reduce((s, r) => s + r.amount, 0) * 100) / 100;
    const idx = out.other.findIndex(isChineseSellRow);
    if (idx >= 0) out.other[idx].amount = chineseTotal;
    else out.other.splice(Math.min(1, out.other.length), 0, { label: 'চাইনিজ সেল', amount: chineseTotal, source: '' });
  }
  return out;
};

// আগের কপি রাখা ব্যর্থ হলে সেভ/মোছাও হয় না। একই মানুষের একটানা অটো-সেভে প্রতি ১০ মিনিটে একটি কপি।
async function keepSheet(kind, doc, action, by) {
  if (!doc) return;
  const before = doc.toObject ? doc.toObject() : doc;
  if (action === 'update' && await SheetHistory.exists({ kind, date: before.date, by, action, at: { $gt: new Date(Date.now() - 10 * 60e3) } })) return;
  await SheetHistory.create({ kind, date: before.date, action, by, before });
}

// ক্যাশিয়ারের "সব বিক্রি" থেকে পার্টি সেল, অর্ডারি সেল ও হল ভাড়া সরাসরি দৈনিক হিসাব শিটে বসে।
// শিট না থাকলে ম্যানেজার যে খসড়া দেখতেন সেটাই তৈরি হয়; rev বাড়ে, তাই ম্যানেজারের পুরনো পাতা এটি মুছতে পারে না।
const EXTRA_LABELS = { party: 'পার্টি সেল', ordery: 'অর্ডারি সেল', hall: 'হল ভাড়া প্রাপ্ত' };
async function saveDayExtras(date, values, by) {
  await withLock('daily:' + date, async () => {
    const current = await DailySheet.findOne({ date });
    const prev = current ? null : await DailySheet.findOne({ date: { $lt: date } }).sort('-date');
    const sheet = current ? null : draftFor(prev);
    const other = plainRows(current ? current.other : sheet.other);
    const same = (a, b) => String(a).trim().normalize('NFC') === b.normalize('NFC');
    for (const [key, label] of Object.entries(EXTRA_LABELS)) {
      const hits = other.filter(r => same(r.label, label));
      if (Math.abs(hits.reduce((s, r) => s + r.amount, 0) - values[key]) < 0.001) continue; // বদলায়নি
      if (!hits.length) other.push(row(label, values[key], 'manual'));
      else hits.forEach((r, i) => { r.amount = i ? 0 : values[key]; r.source = 'manual'; });
    }
    await keepSheet('daily', current, 'update', by);
    await DailySheet.findOneAndUpdate({ date }, { $set: current ? { other } : { ...sheet, other }, $inc: { rev: 1 } }, { upsert: true, runValidators: true });
  });
}

// ---------- ব্যালেন্স শিট ----------
const bsDate = d => { if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error('তারিখ সঠিক নয়'); return d; };
app.get('/api/balance-sheet/:date', wrap(async (q, s) => s.json((await BalanceSheet.findOne({ date: bsDate(q.params.date) }).lean()) || {})));
app.put('/api/balance-sheet/:date', wrap(async (q, s) => {
  const groups = {};
  for (const k of ['sales', 'raw', 'variable', 'salary', 'fixed', 'due'])
    groups[k] = (Array.isArray(q.body.groups?.[k]) ? q.body.groups[k] : []).slice(0, 100)
      .map(r => ({ label: String(r?.label || '').slice(0, 80), amount: Number(r?.amount) || 0 }));
  await keepSheet('balance', await BalanceSheet.findOne({ date: bsDate(q.params.date) }).lean(), 'update', q.admin.name);
  await BalanceSheet.updateOne({ date: bsDate(q.params.date) }, { $set: { groups, balanceFood: Number(q.body.balanceFood) || 0 } }, { upsert: true });
  s.json({ ok: true });
}));

app.get('/api/daily/month', wrap(async (q, s) => {
  if (!validYm(q.query.month)) throw new Error('মাস সঠিক নয়');
  const m = q.query.month.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const [docs, cashierByDate, beforeMonth, advances] = await Promise.all([
    DailySheet.find({ date: new RegExp('^' + m + '-') }).sort('date'),
    getCashierMonthSales(q.query.month),
    DailySheet.findOne({ date: { $lt: q.query.month + '-01' } }).sort('-date'), // আগের মাসের শেষ সেভ করা শিট
    advancesByDate(new RegExp('^' + m + '-'))
  ]);
  // সেভ না হওয়া দিনের জন্য ঠিক সেই দিনের আগের সেভ করা শিট (ফাউন্ডেশন সারি ও টাকা সহ)
  const chain = [...(beforeMonth ? [beforeMonth] : []), ...docs];
  const prevSaved = date => { let p = null; for (const d of chain) { if (d.date < date) p = d; else break; } return p; };
  const byDate = new Map();
  for (const d of docs) {
    const plain = Object.fromEntries(SHEET_KEYS.map(k => [k, plainRows(d[k])]));
    const cashier = cashierByDate.get(d.date) || emptyCashierDay();
    const merged = withAdvances(mergeCashierIntoSheet(plain, cashier, { saved: true }), advances.get(d.date));
    byDate.set(d.date, { date: d.date, saved: true, ...sheetTotals(merged), waiterBonus: cashier.bonus.total });
  }
  // যেদিন শিট এখনো সেভ হয়নি কিন্তু ক্যাশিয়ারে বিক্রি আছে, সেগুলোও তালিকায় দেখাবে
  for (const date of new Set([...cashierByDate.keys(), ...advances.keys()])) {
    const cashier = cashierByDate.get(date) || emptyCashierDay();
    if (byDate.has(date) || !(cashier.totals.total > 0 || advances.has(date))) continue;
    const merged = withAdvances(mergeCashierIntoSheet(draftFor(prevSaved(date)), cashier, { saved: false }), advances.get(date));
    byDate.set(date, { date, saved: false, ...sheetTotals(merged), waiterBonus: cashier.bonus.total });
  }
  s.json([...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)));
}));

app.get('/api/daily/day/:date', wrap(async (q, s) => {
  if (!validDate(q.params.date)) throw new Error('তারিখ সঠিক নয়');
  const [doc, cashier, staffPresent, advances] = await Promise.all([
    DailySheet.findOne({ date: q.params.date }),
    getCashierDaySales(q.params.date),
    staffPresentOn(q.params.date),
    advancesByDate(q.params.date)
  ]);
  const force = q.query.force === '1';
  if (doc) {
    const plain = Object.fromEntries(SHEET_KEYS.map(k => [k, plainRows(doc[k])]));
    const sheet = withAdvances(withClosingRows(mergeCashierIntoSheet(plain, cashier, { saved: true, force })), advances.get(q.params.date));
    return s.json({ saved: true, rev: doc.rev || 0, sheet, cashier, staffPresent });
  }
  const prev = await DailySheet.findOne({ date: { $lt: q.params.date } }).sort('-date');
  const sheet = withAdvances(mergeCashierIntoSheet(draftFor(prev), cashier, { saved: false, force }), advances.get(q.params.date));
  s.json({ saved: false, rev: 0, sheet, cashier, staffPresent });
}));

app.put('/api/daily/day/:date', wrap(async (q, s) => {
  const date = q.params.date;
  if (!validDate(date)) throw new Error('তারিখ সঠিক নয়');
  const data = cleanSheet(q.body || {});
  for (const k of CLOSING_KEYS) if (q.body?.[k] === undefined) delete data[k]; // পুরনো অ্যাপ থেকে সেভ হলে সমাপনী অংশ মুছবে না
  const stale = () => s.status(409).json({ code: 'STALE', error: 'অন্য কেউ এই দিনের শিট বদলেছেন। নতুন তথ্য আনা হলো; আপনার শেষ বদলটি আবার লিখুন।' });
  const base = Number.isInteger(q.body.rev) ? q.body.rev : null; // পুরনো অ্যাপ rev পাঠায় না
  await withLock('daily:' + date, async () => {
    const current = await DailySheet.findOne({ date });
    if (base !== null && base !== (current ? current.rev || 0 : 0)) return stale();
    await keepSheet('daily', current, 'update', q.admin.name);
    const doc = await DailySheet.findOneAndUpdate({ date }, { $set: data, $inc: { rev: 1 } }, { upsert: true, new: true, runValidators: true });
    s.json({ ok: true, rev: doc.rev, totals: sheetTotals(doc) });
  });
}));

app.delete('/api/daily/day/:date', wrap(async (q, s) => {
  const date = q.params.date;
  if (!validDate(date)) throw new Error('তারিখ সঠিক নয়');
  await withLock('daily:' + date, async () => {
    await keepSheet('daily', await DailySheet.findOne({ date }), 'delete', q.admin.name);
    await DailySheet.deleteOne({ date });
  });
  s.json({ ok: true });
}));

// ---------- রেস্টুরেন্ট মেনু ও ক্যাটাগরি (শুধু ম্যানেজার — সব ক্যাশিয়ারের জন্য কমন) ----------
const MENU_SECTIONS = ['bangla', 'chinese'];
const menuDb = mongoose.connection.useDb(process.env.MENU_DB_NAME || 'FoodPlace', { useCache: true });
const menuModel = (name, schema) => menuDb.models[name] || menuDb.model(name, schema);

const MenuItem = menuModel('Item', new mongoose.Schema({
  code: String,
  name: String,
  nameEn: { type: String, default: '' },
  note: { type: String, default: '' },
  category: String,
  section: { type: String, enum: MENU_SECTIONS, default: 'bangla' },
  special: { type: Number, default: 0 }, // স্টার সংখ্যা ০–৪
  variants: [{ label: String, price: Number, chinese_price: Number, _id: false }] // chinese_price: চাইনিজ বিভাগে অর্ডার হলে ঐচ্ছিক বিকল্প দাম
}));
const MenuCategory = menuModel('Category', new mongoose.Schema({
  name: { type: String, unique: true },
  section: { type: String, enum: MENU_SECTIONS, default: 'bangla' }
}));

const sameMenuText = s => new RegExp('^' + String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');
async function menuSectionOf(name) {
  const c = await MenuCategory.findOne({ name }).lean();
  if (c && c.section) return c.section;
  const it = await MenuItem.findOne({ category: name }).lean();
  return (it && it.section) || 'bangla';
}
const keepMenuCategory = async name =>
  MenuCategory.updateOne({ name }, { $setOnInsert: { section: await menuSectionOf(name) } }, { upsert: true });

function cleanMenuItem(b) {
  const code = String(b.code || '').trim();
  const name = String(b.name || '').trim();
  const category = String(b.category || '').trim();
  const variants = (Array.isArray(b.variants) ? b.variants : []).map(v => {
    const blank = v.chinese_price === undefined || v.chinese_price === null || String(v.chinese_price).trim() === '';
    const cp = blank ? 0 : +v.chinese_price;
    if (!Number.isFinite(cp) || cp < 0) throw new Error('চাইনিজ দাম সঠিক নয়');
    const out = { label: String(v.label || '').trim() || 'Full', price: +v.price };
    if (cp > 0) out.chinese_price = cp; // খালি/০ মানে কোনো আলাদা চাইনিজ দাম নেই
    return out;
  });
  if (!name) throw new Error('আইটেমের নাম দিন');
  if (!category) throw new Error('ক্যাটাগরি বাছুন');
  if (!variants.length || variants.some(v => !(v.price > 0))) throw new Error('প্রতিটি সাইজের সঠিক দাম দিন');
  if (new Set(variants.map(v => v.label.toLowerCase())).size !== variants.length) throw new Error('একই সাইজ দুইবার দেওয়া হয়েছে');
  return {
    code,
    name,
    nameEn: String(b.nameEn || '').trim(),
    note: String(b.note || '').trim(),
    category,
    special: stars(b.special),
    variants
  };
}

async function saveMenuItem(req, res, id) {
  const data = cleanMenuItem(req.body || {});
  data.section = await menuSectionOf(data.category);
  const dup = await MenuItem.findOne({ name: sameMenuText(data.name), category: data.category });
  if (dup && String(dup._id) !== id) throw new Error('এই ক্যাটাগরিতে এই নামের আইটেম আগেই আছে');
  if (data.code) {
    const cd = await MenuItem.findOne({ code: sameMenuText(data.code), section: data.section });
    if (cd && String(cd._id) !== id) throw new Error(`কোড ${data.code} আগেই "${cd.name}" আইটেমে ব্যবহার হচ্ছে`);
  }
  if (!id) return res.json(await MenuItem.create(data));
  const old = await MenuItem.findById(id);
  if (!old) return res.status(404).json({ error: 'আইটেমটি পাওয়া যায়নি' });
  await keepMenuCategory(old.category);
  res.json(await MenuItem.findByIdAndUpdate(id, data, { new: true }));
}

app.get('/api/menu/items', wrap(async (q, s) => s.json(await MenuItem.find().sort('_id'))));
app.post('/api/menu/items', wrap((q, s) => saveMenuItem(q, s)));
app.put('/api/menu/items/special', wrap(async (q, s) => {
  await MenuItem.updateMany({ name: q.body.name }, { special: stars(q.body.special) });
  s.json({ ok: true });
}));
app.put('/api/menu/items/:id', wrap((q, s) => saveMenuItem(q, s, q.params.id)));
app.delete('/api/menu/items/:id', wrap(async (q, s) => {
  const it = await MenuItem.findByIdAndDelete(q.params.id);
  if (it) await keepMenuCategory(it.category);
  s.json({ ok: true });
}));

app.get('/api/menu/categories', wrap(async (q, s) => {
  const [items, docs] = await Promise.all([
    MenuItem.find().sort('_id').select('category section').lean(),
    MenuCategory.find().sort('_id').lean()
  ]);
  const docSec = Object.fromEntries(docs.map(c => [c.name, c.section]));
  const out = [], seen = new Set();
  items.forEach(i => {
    if (seen.has(i.category)) return;
    seen.add(i.category);
    out.push({ name: i.category, section: docSec[i.category] || i.section || 'bangla' });
  });
  docs.forEach(c => { if (!seen.has(c.name)) { seen.add(c.name); out.push({ name: c.name, section: c.section || 'bangla' }); } });
  s.json(out);
}));

app.post('/api/menu/categories', wrap(async (q, s) => {
  const name = String(q.body.name || '').trim();
  if (!name) throw new Error('ক্যাটাগরির নাম দিন');
  if (await MenuCategory.findOne({ name: sameMenuText(name) }) || await MenuItem.findOne({ category: sameMenuText(name) }))
    throw new Error('এই নামে ক্যাটাগরি আগেই আছে');
  const section = MENU_SECTIONS.includes(q.body.section) ? q.body.section : 'bangla';
  s.json(await MenuCategory.create({ name, section }));
}));

app.delete('/api/menu/categories', wrap(async (q, s) => {
  const name = String(q.query.name || ''), moveTo = String(q.query.moveTo || '');
  if (!name) throw new Error('ক্যাটাগরির নাম দিন');
  if (await MenuItem.countDocuments({ category: name })) {
    if (moveTo && moveTo !== name) {
      await keepMenuCategory(moveTo);
      await MenuItem.updateMany({ category: name }, { category: moveTo, section: await menuSectionOf(moveTo) });
    } else if (q.query.withItems === '1') {
      await MenuItem.deleteMany({ category: name });
    } else {
      throw new Error('এই ক্যাটাগরিতে আইটেম আছে');
    }
  }
  await MenuCategory.deleteMany({ name });
  s.json({ ok: true });
}));

app.saveDayExtras = saveDayExtras;
module.exports = app;