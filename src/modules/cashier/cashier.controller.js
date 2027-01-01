require('dotenv').config();
require('dns').setServers(['8.8.8.8', '1.1.1.1']);

const express = require('express'),
  rateLimit = require('express-rate-limit'),
  mongoose = require('mongoose'),
  path = require('path'),
  jwt = require('jsonwebtoken'),
  bcrypt = require('bcryptjs'),
  crypto = require('crypto');
const { checkShape, authoritativeLines } = require('./pricing');
const { Staff, StaffLogin, StaffPhoto, CashierEditPin, banglaEnabled, posSwitches, DailySheet } = require('../../config/schema');
const { bonus: calcBonus, discount: calcDiscount, stars: calcStars } = require('../../../public/shared/js/calc'); // ব্রাউজারের সাথে একই বোনাস নিয়ম
const { Schema } = mongoose;
const menuDb = mongoose.connection.useDb(process.env.MENU_DB_NAME || 'FoodPlace', { useCache: true });
const model = (name, schema) => menuDb.models[name] || menuDb.model(name, schema);

const SECTIONS = ['bangla', 'chinese']; // মেনুর দুটি সেকশন: বাংলা খাবার ও চাইনিজ
const { newTickets, removedSent, trimTickets } = require('./kot');
const { analyse, totals, topByMenu } = require('./analysis');
const { bizDay, dayStart, dayEnd } = require('../../utils/bizDay');
const Item = model('Item', new Schema({
  code: String, // কোড লিখলেই আইটেম আসে (যেমন 52, B1, L20)
  name: String,
  nameEn: { type: String, default: '' },
  note: { type: String, default: '' }, // সেট/কম্বোর ভেতরে কী কী আছে
  category: String,
  section: { type: String, enum: SECTIONS, default: 'bangla' },
  special: { type: Number, default: 0 }, // স্টার সংখ্যা ০–৪
  variants: [{ label: String, price: Number, chinese_price: Number, _id: false }] // chinese_price: চাইনিজ বিভাগে অর্ডার হলে ঐচ্ছিক বিকল্প দাম
}));
const Category = model('Category', new Schema({ name: { type: String, unique: true }, section: { type: String, enum: SECTIONS, default: 'bangla' } }));
const Counter = model('Counter', new Schema({ _id: String, n: Number }));
const billSchema = new Schema({
  no: Number,
  day: String, // কোন দিনের বিল নম্বর (রাত ৩টায় বদলায়)
  tableNo: { type: String, default: '' },
  status: { type: String, default: 'paid' }, // 'open' = running table, 'paid' = completed bill
  rev: { type: Number, default: 0 }, // goes up every time a waiter adds to an open table
  waiters: [String],
  lines: [{ name: String, price: Number, qty: Number, special: Number, parcel: { type: Boolean, default: false }, custom: Boolean, _id: false }], // custom: মেনুতে নেই, হাতে লেখা দাম
  requestHash: String, // একই সেভ অনুরোধ আবার এলে চেনার জন্য
  saveRequestId: String, // খোলা বিল paid করার অনুরোধ
  subtotal: Number, // ডিসকাউন্টের আগের মোট
  discount: { type: { type: String, default: 'tk' }, value: { type: Number, default: 0 }, amount: { type: Number, default: 0 } },
  printed: [{ name: String, qty: Number, parcel: Boolean, _id: false }], // কাস্টমার বিলে ছাপা হওয়া আইটেম: লক
  kots: [{ id: String, requestId: String, kitchen: String, sentAt: Date, doneAt: Date, items: [{ name: String, qty: Number, parcel: Boolean, _id: false }], _id: false }], // কিচেনে পাঠানো টিকেট
  paid: { type: Number, default: 0 }, // কাস্টমার যত টাকা দিয়েছে (রসিদের জন্য); ০ = লেখা হয়নি
  total: Number, // grandTotal - ডিসকাউন্ট: গ্রাহকের রসিদের মোট (বোনাস বাদ যায় না)
  actualSell: Number, // রেস্টুরেন্টের আসল নিট বিক্রি = total - totalBonus (ডিসকাউন্ট বাদে) (হিসাব/রিপোর্টের আয়)
  totalBonus: { type: Number, default: 0 }, // ওয়েটার বোনাস (সব ওয়েটারের মোট)
  bonus: { specialQty: Number, otherSales: Number, parcelSales: Number, blocks: Number, amount: Number, each: Number, starTotal: Number, starBonus: Number, eligibleAmount: Number, slabBonus: Number },
  section: { type: String, enum: SECTIONS, default: 'bangla' }, // বাংলা নাকি চাইনিজ রেস্টুরেন্টের বিক্রি
  cashierId: { type: String, default: '' },
  cashierName: { type: String, default: '' },
  // অ্যাডমিনের করা সংশোধনের তালিকা: কে, কখন, আগের/পরের মোট ও কত টাকা বদলেছে
  edits: [{
    at: { type: Date, default: Date.now },
    by: String,
    oldTotal: Number,
    newTotal: Number,
    diff: Number,
    oldWaiters: [String],
    oldTableNo: String,
    newTableNo: String,
    oldDiscount: Number,
    oldPaid: Number,
    oldLines: [{ name: String, price: Number, qty: Number, special: Number, parcel: Boolean, _id: false }],
    _id: false
  }],
  held: { type: Boolean, default: false }, // ভুল আছে, পরে সংশোধনের জন্য সাইডে রাখা
  heldAt: Date,
  heldBy: String,
  heldReason: String, // কেন ভুল হলো — ম্যানেজার দেখে ডিলিট করেন
  voidedAt: { type: Date, default: null }, // ম্যানেজার PIN দিয়ে ডিলিট করা: হিসাবে ধরা হয় না, রেকর্ড থাকে
  voidedBy: String,
  claimBy: String, // cashier who opened this running table (soft lock)
  claimAt: Date,
  createdAt: { type: Date, default: Date.now }
});
billSchema.index({ createdAt: -1 });
const Bill = model('Bill', billSchema);
// অর্ডার নেওয়ার সময় স্লিপ থেকে সরানো আইটেম (প্রতিবার সরানো একটি রেকর্ড; _id ব্রাউজার দেয়, তাই আবার পাঠালে দুবার হয় না)
const RemovedItem = model('RemovedItem', new Schema({
  _id: String,
  draft: String, // কোন অর্ডার ট্যাব
  name: String, price: Number, qty: Number, parcel: Boolean,
  waiter: String, tableNo: String,
  section: { type: String, enum: SECTIONS, default: 'bangla' },
  cashierId: String, cashierName: String,
  reason: { type: String, default: '' },
  voidedAt: { type: Date, default: null },
  voidedBy: String,
  createdAt: { type: Date, default: Date.now }
}));

// ওয়েটার বোনাসের নিয়ম public/shared/js/calc.js-এ (ক্যাশিয়ার স্ক্রিনও একই ফাংশন ব্যবহার করে)।
// স্টার পণ্য: প্রতি পিসে ৫ টাকা। বাকি নন-স্টার টাকায় প্রতি ৫০০-তে ৫ টাকা
// (চাইনিজ: ডাইন-ইন + পার্সেল; বাংলা: শুধু ডাইন-ইন)। সার্ভার ক্লায়েন্টের পাঠানো কোনো মোট/বোনাস বিশ্বাস করে না — নিজেই হিসাব করে।
function calc(lines, waiters, section, discountInput) {
  const r = calcBonus(lines, section, waiters.length);
  const discount = calcDiscount(discountInput, r.grandTotal);
  const money = n => Math.round(n * 100) / 100;
  const total = money(r.grandTotal - discount.amount);
  return {
    subtotal: r.grandTotal,
    discount,
    total,
    totalBonus: r.totalBonus,
    actualSell: money(Math.max(0, total - r.totalBonus)),
    bonus: {
      specialQty: r.starQty, otherSales: r.eligibleAmount, parcelSales: r.parcelTotal, blocks: r.slabBlocks,
      amount: r.totalBonus, each: r.each,
      starTotal: r.starTotal, starBonus: r.starBonus, eligibleAmount: r.eligibleAmount, slabBonus: r.slabBonus
    }
  };
}

// শুধু রসিদে দেখানোর টাকা: বিক্রির মোট, বোনাস বা রিপোর্টে ধরা হয় না
const cleanPaid = v => { const n = Math.round(Number(v) * 100) / 100; return n > 0 && n <= 1e8 ? n : 0; };

function clean(b, section) {
  const lines = (Array.isArray(b.lines) ? b.lines : []).filter(Boolean).map(l => ({
    name: String(l.name),
    price: Math.max(0, +l.price || 0),
    qty: Math.max(1, +l.qty || 1),
    special: calcStars(l.special),
    parcel: !!l.parcel
  }));
  const waiters = [...new Set((b.waiters || []).map(String).filter(Boolean))];
  const tableNo = String(b.tableNo || '').trim();
  const status = b.status === 'open' ? 'open' : 'paid';
  return { waiters, lines, tableNo, status, paid: cleanPaid(b.paid), ...calc(lines, waiters, section, b.discount) };
}
// মেনুর দাম মিলিয়ে তৈরি বিল; ব্রাউজারের special/মোট ব্যবহার হয় না
async function buildOrder(body, section, stored) {
  checkShape(body.lines);
  const d = clean(body, section);
  const trusted = stored ? [...(stored.lines || [])] : [];
  d.lines = authoritativeLines(d.lines, d.lines.length ? await Item.find().select('name section special variants').lean() : [], PARCEL_TABLES.includes(d.tableNo) ? 'bangla' : section, trusted); // পার্সেল টেবিল: বাংলা দাম
  return { ...d, ...calc(d.lines, d.waiters, section, body.discount) };
}

// একই ক্যাশিয়ারের একই requestId সবসময় একই _id দেয়; _id-র unique index-ই দ্বিতীয় বিল আটকায়
const cleanRequestId = v => (typeof v === 'string' && /^[\w.-]{8,80}$/.test(v) ? v : '');
const billIdFor = (user, requestId) => crypto.createHash('sha256').update(user.accountId + ':' + requestId).digest('hex').slice(0, 24);
const orderHash = d => crypto.createHash('sha256').update(JSON.stringify([
  d.lines.map(l => [l.name, l.price, l.qty, l.parcel]), d.waiters, d.tableNo, d.discount.type, d.discount.value,
  ...(d.paid ? [d.paid] : [])])).digest('hex'); // paid না থাকলে আগের বিলের hash-এর সাথে মেলে
const alreadySaved = (res, bill) => res.status(409).json({
  code: 'ALREADY_SAVED',
  error: `এই অর্ডার আগেই বিল #${bill.no} হিসেবে সেভ হয়েছে (মোট ৳${bill.total})। “সব বিক্রি” দেখুন; নতুন আইটেম থাকলে নতুন ট্যাবে বিল করুন।`
});
// বিল নম্বর প্রতিদিন ১ থেকে। আগের "শুধু no unique" index থাকলে নতুন দিনের #১ আটকাবে, তাই একবার সরানো হয়
let oldIndexGone;
function dropOldNoIndex() {
  if (!Bill.db.db) return; // সত্যিকার সংযোগ না থাকলে (টেস্ট) কিছু করার নেই
  oldIndexGone = oldIndexGone || Bill.db.db.collection(Bill.collection.name).dropIndex('bill_no_unique').catch(error => {
    if (error.code === 27 || error.code === 26) return; // index বা collection নেই
    oldIndexGone = undefined;
    throw error;
  });
  return oldIndexGone;
}
// আপডেটের দিনে আগের নিয়মের বিল (day নেই) থাকলে তার শেষ নম্বরের পর থেকে চলে; পরের দিনগুলোতে কিছু পায় না, তাই ১ থেকেই
let seededDay;
async function continueOldNumbers(day) {
  if (seededDay === day || !Bill.db.db) return;
  const [last] = await Bill.db.db.collection(Bill.collection.name)
    .find({ day: { $exists: false }, no: { $type: 'number' }, createdAt: { $gte: dayStart(day), $lte: dayEnd(day) } })
    .sort({ no: -1 }).limit(1).toArray();
  if (last) await Counter.updateOne({ _id: 'bill:' + day }, { $max: { n: last.no } }, { upsert: true });
  seededDay = day;
}
async function nextBillNo() {
  await dropOldNoIndex();
  const day = bizDay();
  await continueOldNumbers(day);
  const c = await Counter.findOneAndUpdate({ _id: 'bill:' + day }, { $inc: { n: 1 } }, { upsert: true, new: true });
  return { no: c.n, day };
}
// কাস্টমার বিল সেভ হয় না, তবু তাতে বিল নম্বর লাগে: নম্বরটি অর্ডারের জন্য ধরে রাখা হয়, সেভের সময় সেটাই বসে
const BillNo = model('BillNo', new Schema({ _id: String, no: Number, day: String }));
async function heldNumber(_id) {
  const held = _id ? await BillNo.findById(_id).lean() : null;
  return held && held.day === bizDay() ? { no: held.no, day: held.day } : null;
}
const PARCEL_TABLES = ['24', '25', '26', '27', '28']; // ক্যাশিয়ার স্ক্রিনের PARCEL_NOS-এর মতোই
const validTableNo = value => value === '' || /^(?:[1-9]|[12]\d|30)$/.test(value);
function validateTableNo(res, value) {
  if (validTableNo(value)) return true;
  res.status(400).json({ error: 'টেবিল নম্বর ১ থেকে ৩০-এর মধ্যে বাছুন।' });
  return false;
}

const app = express();
app.use(express.json());
function readCashierStaffSession(req) {
  const bearer = String(req.headers.authorization || '').match(/^Bearer\s+(.+)$/i);
  if (!bearer) return null;
  try {
    const session = jwt.verify(bearer[1], STAFF_SECRET);
    return session.sid ? session : null;
  } catch {
    return null;
  }
}

app.use((req, res, next) => {
  if (req.path === '/api' || req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
  next();
});
app.use(express.static(path.join(__dirname, '../../../public/views/cashier')));
// ভেতরের ত্রুটির বিবরণ ক্লায়েন্টে যায় না; সার্ভারের লগে থাকে
const ah = fn => (req, res) => fn(req, res).catch(e => {
  if (e.status) return res.status(e.status).json({ error: e.message, code: e.code });
  if (e.name === 'CastError') return res.status(400).json({ error: 'অনুরোধের তথ্য সঠিক নয়।' });
  console.error(`ক্যাশিয়ার ${req.method} ${req.path}:`, e);
  res.status(500).json({ error: 'সার্ভার সমস্যা। সেভ হয়েছে কিনা “সব বিক্রি” দেখে আবার চেষ্টা করুন।' });
});

const { normalizeRoleKey, isWaiterRole } = require('../../utils/roles');
const { STAFF_SECRET, authenticateStaffPin } = require('../staff/staff-pin-auth');
// অ্যাডমিন কন্ট্রোল: ম্যানেজার একবার PIN দিলে বের না হওয়া পর্যন্ত আর PIN লাগে না
const ADMIN_MODE_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const adminToken = req => String(req.headers['x-admin-token'] || '');
function isAdminMode(req) {
  try {
    const t = jwt.verify(adminToken(req), ADMIN_MODE_SECRET);
    return t.purpose === 'cashier-admin-mode' && t.accountId === req.user.accountId;
  } catch {
    return false;
  }
}
const billEditRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true, // শুধু ভুল চেষ্টা গোনা হয়
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'অনেকবার PIN দেওয়ার চেষ্টা হয়েছে। ১৫ মিনিট পর আবার চেষ্টা করুন।' }
});

const isCashierRole = role => {
  const key = normalizeRoleKey(role);
  return ['cashier', 'ক্যাশিয়ার', 'ক্যাশিয়ার'].includes(key);
};

async function authMiddleware(req, res, next) {
  if (req.path === '/auth/logout') return next();
  const expired = () => res.status(401).json({ error: 'সেশন শেষ হয়েছে। আবার প্রবেশ করুন।' });
  try {
    const staffSession = readCashierStaffSession(req);
    let user = null;
    if (staffSession) {
      const [staff, login] = await Promise.all([
        Staff.findById(staffSession.sid).select('staffId name role section status').lean(),
        StaffLogin.findOne({ staff: staffSession.sid }).select('ver enabled').lean()
      ]);
      if (staff && staff.status === 'active' && isCashierRole(staff.role)
        && login && login.enabled && (login.ver || 0) === staffSession.v) {
        user = {
          name: staff.name,
          role: 'cashier',
          staffId: staff.staffId,
          accountId: String(staff._id),
          staffRole: staff.role,
          section: Array.isArray(staff.section) ? staff.section : [],
          isAdmin: false,
          canEditBills: true
        };
      }
    }
    req.user = user;
    if (user || req.path === '/auth/session') return next();
    return expired();
  } catch (error) {
    console.error('ক্যাশিয়ার পরিচয় যাচাই করা যায়নি:', error);
    res.status(500).json({ error: 'ক্যাশিয়ারের পরিচয় যাচাই করা যায়নি।' });
  }
}

const cashierStaffLoginLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 50,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'অনেকবার ভুল চেষ্টা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।' }
});

async function cashierLogin(req, res) {
  try {
    const staffId = req.body.staffId === undefined ? req.body.username : req.body.staffId;
    const pin = req.body.pin === undefined ? req.body.password : req.body.pin;
    const result = await authenticateStaffPin(staffId, pin);
    if (result.locked) return res.status(429).json({ error: 'কয়েকবার ভুল PIN দেওয়া হয়েছে। ১৫ মিনিট পর চেষ্টা করুন অথবা ম্যানেজারকে বলুন।' });
    if (!result.staff) return res.status(401).json({ error: 'আইডি অথবা PIN সঠিক নয়।' });
    if (!isCashierRole(result.staff.role)) return res.status(403).json({ error: 'এই কর্মীর ক্যাশিয়ার পোর্টালে প্রবেশের অনুমতি নেই।' });
    const token = jwt.sign({ sid: String(result.staff._id), v: result.login.ver }, STAFF_SECRET, { expiresIn: '30d' });
    return res.json({ token });
  } catch (error) {
    console.error('ক্যাশিয়ার PIN যাচাই করা যায়নি:', error);
    return res.status(503).json({ error: 'যাচাই করা যায়নি। আবার চেষ্টা করুন।' });
  }
}
app.post('/api/auth/login', cashierStaffLoginLimit, cashierLogin);
app.post('/api/auth/admin-login', cashierStaffLoginLimit, cashierLogin);

app.use('/api', authMiddleware);

app.post('/api/admin-mode', (req, res, next) => billEditRateLimit(req, res, next), ah(async (req, res) => {
  if (!req.body.managerPin) return res.status(400).json({ error: 'PIN দিন।' });
  if (!await checkManagerPin({ body: req.body, headers: {} }, res)) return;
  res.json({ token: jwt.sign({ purpose: 'cashier-admin-mode', accountId: req.user.accountId }, ADMIN_MODE_SECRET, { expiresIn: '12h' }) });
}));

const banglaOff = async section => section === 'bangla' && !await banglaEnabled();
const banglaClosed = res => res.status(403).json({ error: 'বাংলা বিভাগ এখন বন্ধ আছে। পাতাটি রিফ্রেশ করুন।' });

app.get('/api/departments', ah(async (req, res) => res.json(await posSwitches())));

app.get('/api/auth/session', (req, res) => {
  res.json({
    user: req.user ? {
      name: req.user.name,
      role: req.user.role,
      staffId: req.user.staffId,
      staffRole: req.user.staffRole,
      section: req.user.section,
      isAdmin: !!req.user.isAdmin,
      canEditBills: !!req.user.canEditBills
    } : null
  });
});

app.post('/api/auth/logout', (req, res) => {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.append('Set-Cookie', `cashier_admin=; HttpOnly; SameSite=Strict; Path=/cashier; Max-Age=0${secure}`);
  res.append('Set-Cookie', `foodplace_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}`);
  res.json({ ok: true });
});

// ক্যাশিয়ারের নিজস্ব বিভাগ নির্ধারিত থাকলে সেটিই ধরবে; উভয় বিভাগ/অ্যাডমিন হলে নির্বাচিত সেকশন ধরবে
function singleCashierSection() {
  return null; // সব ক্যাশিয়ার বাংলা ও চাইনিজ দুটোতেই বিল করতে ও দেখতে পারেন
}

function resolveBillSection(user, requested, fallback) {
  const locked = singleCashierSection(user);
  if (locked) return locked;
  if (SECTIONS.includes(requested)) return requested;
  if (SECTIONS.includes(fallback)) return fallback;
  return 'bangla';
}

function sectionBillFilter(user) {
  const locked = singleCashierSection(user);
  if (locked === 'chinese') return { section: 'chinese' };
  if (locked === 'bangla') return { section: { $ne: 'chinese' } };
  return {};
}

// Menu — বাংলা ও চাইনিজ দুটি মেনুই সব ক্যাশিয়ারের জন্য লোড হবে (শুধু দেখার ও বিল করার জন্য)
app.get('/api/menu', ah(async (req, res) => res.json(await Item.find().sort('_id'))));

const managerOnlyMenuError = (req, res) =>
  res.status(403).json({ error: 'শুধু ম্যানেজার মেনু ও ক্যাটাগরি পরিবর্তন করতে পারবেন।' });

app.post('/api/items', managerOnlyMenuError);
app.put('/api/items/special', managerOnlyMenuError);
app.put('/api/items/:id', managerOnlyMenuError);
app.delete('/api/items/:id', managerOnlyMenuError);

// Categories — দুটি বিভাগের সব ক্যাটাগরি লোড হবে, কিন্তু পরিবর্তন শুধু ম্যানেজারের জন্য
app.get('/api/categories', ah(async (req, res) => {
  const [items, docs] = await Promise.all([
    Item.find().sort('_id').select('category section').lean(),
    Category.find().sort('_id').lean()
  ]);
  const docSec = Object.fromEntries(docs.map(c => [c.name, c.section]));
  const out = [], seen = new Set();
  items.forEach(i => {
    if (seen.has(i.category)) return;
    seen.add(i.category);
    out.push({ name: i.category, section: docSec[i.category] || i.section || 'bangla' });
  });
  docs.forEach(c => { if (!seen.has(c.name)) { seen.add(c.name); out.push({ name: c.name, section: c.section || 'bangla' }); } });
  res.json(out);
}));
app.post('/api/categories', managerOnlyMenuError);
app.delete('/api/categories', managerOnlyMenuError);

// Waiters — ম্যানেজারের কর্মী তালিকা (Staff) থেকে লগইন করা ক্যাশিয়ারের সেকশন অনুযায়ী অটো লোড
// section দিলে শুধু সেই ফ্লোরের ওয়েটার
const DEPT = { bangla: 'বাংলা রেস্টুরেন্ট', chinese: 'চাইনিজ রেস্টুরেন্ট' };
async function getVisibleWaiters(user, section) {
  const filter = { status: 'active', show_in_pos: true, ...(section && { section: DEPT[section] }) };
  const staffList = await Staff.find(filter).collation({ locale: 'en', numericOrdering: true }).sort('staffId').select('staffId name role section').lean();
  return staffList.filter(s => isWaiterRole(s.role));
}

async function validateBillWaiters(req, res, waiters, section) {
  if (!waiters.length) {
    res.status(400).json({ error: 'বিল সেভ করতে একজন সক্রিয় ওয়েটার বাছুন।' });
    return false;
  }
  const visibleNames = new Set((await getVisibleWaiters(req.user, section)).map(s => s.name));
  if (waiters.some(name => !visibleNames.has(name))) {
    res.status(400).json({ error: 'এই বিভাগের সক্রিয় ওয়েটার বাছুন।' });
    return false;
  }
  return true;
}

app.get('/api/waiters', ah(async (req, res) => {
  const waiters = (await getVisibleWaiters(req.user)).map(s => ({
      _id: String(s._id),
      staffId: s.staffId || '',
      name: s.name,
      role: s.role || '',
      section: Array.isArray(s.section) ? s.section : [],
      active: true
    }));
  res.json(waiters);
}));

// ক্যাশিয়ার ও ওয়েটারদের ছোট ছবি (পুরোনো বিলের জন্য নিষ্ক্রিয় কর্মীও থাকে)
app.get('/api/photos', ah(async (req, res) => {
  const staff = await Staff.find({ hasPhoto: true }).select('staffId name role').lean();
  const wanted = staff.filter(s => isWaiterRole(s.role) || isCashierRole(s.role) || s.staffId === req.user.staffId);
  const photos = await StaffPhoto.find({ staff: { $in: wanted.map(s => s._id) } }).select('staff thumb');
  const byStaff = new Map(photos.map(p => [String(p.staff), p.thumb]));
  res.json(wanted.filter(s => byStaff.has(String(s._id))).map(s => ({
    staffId: s.staffId || '', name: s.name, photo: byStaff.get(String(s._id)).toString('base64')
  })));
}));

const managerOnlyWaiterError = (req, res) =>
  res.status(403).json({ error: 'ওয়েটার তালিকা শুধু ম্যানেজার পোর্টাল থেকে পরিচালনা করা যাবে।' });

app.post('/api/waiters', managerOnlyWaiterError);
app.put('/api/waiters/:id/status', managerOnlyWaiterError);
app.delete('/api/waiters/:id', managerOnlyWaiterError);

app.post('/api/bill-no', ah(async (req, res) => {
  const requestId = cleanRequestId(req.body.requestId);
  if (!requestId) return res.status(400).json({ error: 'বিল নম্বর তৈরি করা যায়নি। আবার চেষ্টা করুন।' });
  const _id = billIdFor(req.user, requestId);
  const bill = await Bill.findById(_id);
  if (bill) return res.json({ no: bill.no });
  let number = await heldNumber(_id);
  if (!number) {
    number = await nextBillNo();
    await BillNo.updateOne({ _id }, { $set: number }, { upsert: true });
  }
  res.json({ no: number.no });
}));

// Bills (Cashier Finalize / Save / Print — Print & Save হলে স্থায়ীভাবে লক, এডিট বা ডিলিট বন্ধ)
app.post('/api/bills', ah(async (req, res) => {
  const section = resolveBillSection(req.user, req.body.section);
  const requestId = cleanRequestId(req.body.requestId);
  const _id = requestId ? billIdFor(req.user, requestId) : undefined;
  let prior = _id ? await Bill.findById(_id) : null;
  if (prior && prior.status === 'open') return finishOpenBill(req, res, prior); // কিচেন অর্ডারের উত্তর হারিয়েছিল
  const d = await buildOrder({ ...req.body, status: 'paid' }, section, prior);
  if (!validateTableNo(res, d.tableNo)) return;
  if (!d.lines.length) return res.status(400).json({ error: 'বিলে কোনো আইটেম নেই' });
  const requestHash = orderHash(d);
  const replay = bill => (bill.requestHash === requestHash && !bill.voidedAt ? res.json(bill) : alreadySaved(res, bill));
  if (prior) return replay(prior);
  if (await banglaOff(section)) return banglaClosed(res);
  if (!await validateBillWaiters(req, res, d.waiters, section)) return;
  const number = await heldNumber(_id) || await nextBillNo();
  try {
    res.json(await Bill.create({
      ...d,
      ...(_id && { _id, requestHash }),
      ...number,
      status: 'paid',
      section,
      cashierId: (req.user && req.user.staffId) || '',
      cashierName: (req.user && req.user.name) || ''
    }));
  } catch (error) {
    // একই অনুরোধ একসাথে দুবার এলে একটিই টেকে
    if (error.code !== 11000 || !_id || !(prior = await Bill.findById(_id))) throw error;
    replay(prior);
  }
}));

// কিচেনে অর্ডার: প্রথমবার বিল নম্বরসহ 'open' বিল তৈরি হয় (বিক্রির হিসাবে ধরা হয় না), সেভ করলে সেটাই 'paid' হয়
// কাস্টমার বিল প্রিন্ট: ছাপা আইটেম সার্ভারে লক হয় (KOT লাগে না)
const PRINT_LOCKED = 'কাস্টমার বিলে ছাপা হওয়া আইটেম সরানো যাবে না।';
const cutPrinted = (lines, bill) => removedSent(lines, [{ items: bill.printed || [] }]);
app.post('/api/prebill', ah(async (req, res) => {
  const requestId = cleanRequestId(req.body.requestId);
  const newId = requestId && !req.body.billId ? billIdFor(req.user, requestId) : undefined;
  if (!req.body.billId && !newId) return res.status(400).json({ error: 'বিল তৈরি করা যায়নি। আবার চেষ্টা করুন।' });
  const existing = await Bill.findById(req.body.billId || newId);
  if (req.body.billId && !existing) return res.status(404).json({ error: 'বিল পাওয়া যায়নি' });
  if (existing && (existing.status !== 'open' || existing.voidedAt)) return res.status(409).json({ error: 'এই বিল আর চলমান নেই।' });
  const section = resolveBillSection(req.user, req.body.section, existing && existing.section);
  if (!existing && await banglaOff(section)) return banglaClosed(res);
  const d = await buildOrder({ ...req.body, status: 'open' }, section, existing);
  if (!validateTableNo(res, d.tableNo)) return;
  if (!d.lines.length) return res.status(400).json({ error: 'বিলে কোনো আইটেম নেই' });
  if (!await validateBillWaiters(req, res, d.waiters, section)) return;
  if (existing && cutPrinted(d.lines, existing)) return res.status(409).json({ error: PRINT_LOCKED });
  const printed = d.lines.map(l => ({ name: l.name, qty: l.qty, parcel: !!l.parcel }));
  if (!existing) {
    const number = await heldNumber(newId) || await nextBillNo();
    return res.json(await Bill.create({ ...d, _id: newId, ...number, section, printed, cashierId: req.user.staffId || '', cashierName: req.user.name || '' }));
  }
  const rev = existing.rev || 0;
  const saved = await Bill.findOneAndUpdate({ _id: existing._id, status: 'open', voidedAt: null, rev: rev || { $in: [0, null] } }, { $set: { ...d, section, printed, rev: rev + 1 } }, { new: true });
  saved ? res.json(saved) : res.status(409).json({ error: 'বিলটি এর মধ্যে বদলে গেছে। আবার চেষ্টা করুন।' });
}));

app.post('/api/kot', ah(async (req, res) => {
  const requestId = cleanRequestId(req.body.requestId);
  const newId = requestId && !req.body.billId ? billIdFor(req.user, requestId) : undefined;
  const existing = req.body.billId ? await Bill.findById(req.body.billId) : newId ? await Bill.findById(newId) : null;
  // একই অনুরোধ আবার এলে আগের টিকেটই ফেরত (কিচেনে দ্বিতীয়বার যায় না, প্রিন্টও হারায় না)
  if (existing && existing.status === 'open' && !existing.voidedAt) {
    const sent = (existing.kots || []).filter(t => requestId && t.requestId === requestId);
    if (sent.length) return res.json({ bill: existing, tickets: sent });
  }
  if (req.body.billId && (!existing || existing.voidedAt || existing.status !== 'open')) return res.status(409).json({ error: 'এই বিলে আর কিচেন অর্ডার পাঠানো যাবে না।' });
  const section = resolveBillSection(req.user, req.body.section, existing && existing.section);
  if (existing && existing.status !== 'open') return alreadySaved(res, existing);
  if (!existing && await banglaOff(section)) return banglaClosed(res);
  const d = await buildOrder({ ...req.body, status: 'open' }, section, existing);
  if (!validateTableNo(res, d.tableNo)) return;
  if (!await validateBillWaiters(req, res, d.waiters, section)) return;
  if (existing && cutPrinted(req.body.lines, existing)) return res.status(409).json({ error: PRINT_LOCKED });
  const tickets = newTickets(req.body.lines, existing && existing.kots).map(t => (requestId ? { ...t, requestId } : t));
  if (!tickets.length) return res.status(400).json({ error: 'কিচেনে পাঠানোর মতো নতুন আইটেম নেই।' });
  const who = { cashierId: (req.user && req.user.staffId) || '', cashierName: (req.user && req.user.name) || '' };
  if (!existing) {
    const number = await heldNumber(newId) || await nextBillNo();
    try {
      return res.json({ bill: await Bill.create({ ...d, ...who, ...(newId && { _id: newId }), ...number, section, kots: tickets }), tickets });
    } catch (error) {
      const twin = error.code === 11000 && newId && await Bill.findById(newId);
      if (!twin) throw error;
      return res.json({ bill: twin, tickets: (twin.kots || []).filter(t => t.requestId === requestId) });
    }
  }
  const rev = existing.rev || 0;
  // rev ও requestId দুটোই একই atomic update-এ যাচাই হয়, তাই একই অনুরোধের টিকেট দুবার ঢোকে না
  const bill = await Bill.findOneAndUpdate({ _id: existing._id, status: 'open', voidedAt: null, rev: rev || { $in: [0, null] }, ...(requestId && { 'kots.requestId': { $ne: requestId } }) },
    { $set: { ...d, section, rev: rev + 1 }, $push: { kots: { $each: tickets } } }, { new: true });
  if (bill) return res.json({ bill, tickets });
  // একই অনুরোধ একসাথে এসে অন্যটি আগে সেভ হয়ে গেলে সেই টিকেটই ফেরত
  const winner = requestId && await Bill.findOne({ _id: existing._id, status: 'open', voidedAt: null, 'kots.requestId': requestId });
  if (winner) return res.json({ bill: winner, tickets: winner.kots.filter(t => t.requestId === requestId) });
  res.status(409).json({ error: 'বিলটি এর মধ্যে বদলে গেছে। আবার চেষ্টা করুন।' });
}));

// শুধু খোলা (চলমান) বিলের কিচেন টিকেট (সেভ/পেইড হওয়া বিলের KOT আর দেখাবে না)
app.get('/api/kot', ah(async (req, res) => {
  const since = new Date(Date.now() - 12 * 60 * 60 * 1000);
  const bills = await Bill.find({ status: 'open', voidedAt: null, 'kots.sentAt': { $gte: since }, ...sectionBillFilter(req.user) }).select('no tableNo waiters kots');
  res.set('Cache-Control', 'no-store');
  res.json({
    now: new Date(),
    ...await posSwitches(),
    tickets: bills.flatMap(b => b.kots.filter(t => t.items.length).map(t => ({ billId: String(b._id), no: b.no, tableNo: b.tableNo, waiters: b.waiters, id: t.id, kitchen: t.kitchen, sentAt: t.sentAt, doneAt: t.doneAt, items: t.items })))
  });
}));

// চলমান (সেভ না হওয়া) বিল: সব কম্পিউটারে একই তালিকা
const Draft = mongoose.models.Draft || mongoose.model('Draft', new mongoose.Schema({
  _id: String, section: String, data: Object, rev: Number,
  deletedAt: { type: Date, expires: 2 * 24 * 60 * 60 } // বন্ধ হওয়া বিল দুই দিন পরে মুছে যায়
}, { minimize: false }));
const draftOut = d => ({ id: d._id, rev: d.rev, data: d.data, deleted: !!d.deletedAt });

app.get('/api/drafts', ah(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ drafts: (await Draft.find(sectionBillFilter(req.user)).lean()).map(draftOut) });
}));

app.put('/api/drafts/:id', ah(async (req, res) => {
  const { data, rev } = req.body;
  if (!data || !Array.isArray(data.cart) || data.cart.length > 300) return res.status(400).json({ error: 'বিলের তথ্য ঠিক নয়।' });
  const id = String(req.params.id), section = resolveBillSection(req.user, req.body.section);
  if (!rev) {
    try { return res.json({ rev: (await Draft.create({ _id: id, section, data, rev: 1 })).rev }); }
    catch (error) { if (error.code !== 11000) throw error; }
  } else {
    // rev মিললে তবেই লেখা হয়, তাই একজনের বদল আরেকজন চাপা দেয় না
    const saved = await Draft.findOneAndUpdate({ _id: id, rev, deletedAt: null, ...sectionBillFilter(req.user) }, { $set: { data }, $inc: { rev: 1 } }, { new: true });
    if (saved) return res.json({ rev: saved.rev });
  }
  const now = await Draft.findOne({ _id: id, ...sectionBillFilter(req.user) }).lean();
  if (!now) return res.status(409).json({ error: 'বিলটি পাওয়া যায়নি।' });
  res.json({ conflict: true, draft: draftOut(now) });
}));

app.delete('/api/drafts/:id', ah(async (req, res) => {
  await Draft.updateOne({ _id: req.params.id, ...sectionBillFilter(req.user) }, { $set: { deletedAt: new Date() }, $inc: { rev: 1 } });
  res.json({ ok: true });
}));

// খাবার পৌঁছে গেলে টাইমার বন্ধ
app.put('/api/kot/:billId/:ticket/done', ah(async (req, res) => {
  await Bill.updateOne({ _id: req.params.billId, kots: { $elemMatch: { id: req.params.ticket, doneAt: null } } }, { $set: { 'kots.$.doneAt': new Date() } });
  res.json({ ok: true });
}));

// সেভ হওয়া বিলের ভুল শুধু অ্যাডমিন সংশোধন করতে পারবেন; প্রতিটি সংশোধন (কে, কত টাকা) বিলের ভেতরেই লেখা থাকে
const lineKey = l => [String(l.name), +l.price || 0, +l.qty || 0, calcStars(l.special), !!l.parcel].join('|');
const linesKey = lines => (lines || []).map(lineKey).sort().join('\n');

// সংশোধনে আগের প্রতিটি আইটেমের পিস ও টাকা অন্তত আগের সমান থাকতে হবে
function removedSaved(oldLines, newLines) {
  const sum = lines => (lines || []).reduce((m, l) => {
    const k = l.name + '|' + !!l.parcel, t = m.get(k) || { qty: 0, tk: 0 };
    return m.set(k, { qty: t.qty + l.qty, tk: t.tk + l.qty * (+l.price || 0) });
  }, new Map());
  const now = sum(newLines);
  return [...sum(oldLines)].some(([k, o]) => !now.has(k) || now.get(k).qty < o.qty || now.get(k).tk < o.tk - 0.001);
}

async function editPaidBill(req, res, existing) {
  const admin = isAdminMode(req);
  if (adminToken(req) && !admin) return res.status(403).json({ error: 'অ্যাডমিন কন্ট্রোলের সময় শেষ। আবার PIN দিন।', code: 'ADMIN_EXPIRED' });
  const d = await buildOrder({ ...req.body, status: 'paid' }, existing.section, existing); // সেকশন বিলের আগের সেকশনই থাকে
  if (!validateTableNo(res, d.tableNo)) return;
  if (!d.lines.length) return res.status(400).json({ error: 'বিলে কোনো আইটেম নেই' });

  const old = existing.toObject();
  if (!admin && removedSaved(old.lines, d.lines)) return res.status(409).json({ error: 'সেভ হওয়া আইটেম কমানো বা সরানো যাবে না, শুধু নতুন আইটেম যোগ করা যাবে।' });
  const sameLines = linesKey(old.lines) === linesKey(d.lines);
  const sameWaiters = [...(old.waiters || [])].sort().join('|') === [...d.waiters].sort().join('|');
  const sameTable = String(old.tableNo || '') === d.tableNo;
  const sameDiscount = (old.discount?.type || 'tk') === d.discount.type && (old.discount?.value || 0) === d.discount.value;
  // PIN ছাড়া সংশোধন মানে শুধু নতুন আইটেম: ডিসকাউন্ট ও ওয়েটার আগেরটাই থাকবে
  if (!admin && !sameDiscount) return res.status(403).json({ error: 'সেভ হওয়া বিলের ডিসকাউন্ট বদলানো যাবে না।' });
  if (!admin && !sameWaiters) return res.status(403).json({ error: 'সেভ হওয়া বিলের ওয়েটার বদলানো যাবে না।' });
  if (!sameWaiters && !await validateBillWaiters(req, res, d.waiters, existing.section || 'bangla')) return;
  const samePaid = (old.paid || 0) === d.paid;
  if (sameLines && sameWaiters && sameTable && sameDiscount && samePaid && old.actualSell != null) return res.status(400).json({ error: 'কোনো পরিবর্তন করা হয়নি।' });

  const rev = old.rev || 0;
  const stale = { error: 'বিলটি এর মধ্যে বদলে গেছে। "সব বিক্রি" পাতা নতুন করে খুলে আবার চেষ্টা করুন।' };
  if (req.body.rev === undefined || +req.body.rev !== rev) return res.status(409).json(stale);

  const entry = {
    at: new Date(),
    by: ((req.user && req.user.name) || 'Admin') + (admin ? ' (অ্যাডমিন কন্ট্রোল)' : ''),
    oldTotal: old.total,
    newTotal: d.total,
    diff: Math.round((d.total - old.total) * 100) / 100,
    oldWaiters: old.waiters || [],
    oldTableNo: old.tableNo || '',
    newTableNo: d.tableNo,
    oldDiscount: old.discount?.amount || 0,
    oldPaid: old.paid || 0,
    oldLines: (old.lines || []).map(l => ({ name: l.name, price: l.price, qty: l.qty, special: calcStars(l.special), parcel: !!l.parcel }))
  };
  const saved = await Bill.findOneAndUpdate(
    { _id: req.params.id, status: { $ne: 'open' }, rev: rev || { $in: [0, null] } },
    { $set: { lines: d.lines, waiters: d.waiters, tableNo: d.tableNo, subtotal: d.subtotal, discount: d.discount, paid: d.paid, total: d.total, actualSell: d.actualSell, totalBonus: d.totalBonus, bonus: d.bonus, rev: rev + 1, held: false }, $push: { edits: entry } },
    { new: true }
  );
  const cut = saved ? cutItems(old.lines, d.lines) : [];
  if (cut.length) await logDelete(req, 'সেভ হওয়া বিল থেকে আইটেম বাদ', { ...billInfo(old), total: cut.reduce((t, l) => t + l.price * l.qty, 0), items: cut });
  saved ? res.json(saved) : res.status(409).json(stale);
}

// খোলা বিল আপডেট বা সেভ
async function finishOpenBill(req, res, existing) {
  if (cutPrinted(req.body.lines, existing)) return res.status(409).json({ error: PRINT_LOCKED });
  const section = resolveBillSection(req.user, req.body.section, existing.section);
  const d = await buildOrder({ ...req.body, status: req.body.status || 'paid' }, section, existing);
  if (!validateTableNo(res, d.tableNo)) return;
  if (d.status === 'paid' && !d.lines.length) return res.status(400).json({ error: 'বিলে কোনো আইটেম নেই' });
  if (!await validateBillWaiters(req, res, d.waiters, section)) return;
  const rev = existing.rev || 0;
  const stale = {
    error: 'এই টেবিলে ওয়েটার নতুন আইটেম পাঠিয়েছে। ওপরের টেবিল বাটনে চাপ দিয়ে আবার লোড করুন।'
  };
  if (req.body.rev !== undefined && +req.body.rev !== rev) return res.status(409).json(stale);
  // রাত ৩টার আগে খোলা টেবিলের বিল ৩টার পরে সেভ হলে নতুন দিনের নম্বর পায়
  const renumber = d.status === 'paid' && (!existing.no || (existing.day && existing.day !== bizDay()));
  const number = renumber ? await nextBillNo() : { no: existing.no };
  const update = { ...d, ...number, rev: rev + 1, section };
  const requestId = cleanRequestId(req.body.requestId);
  if (requestId && d.status === 'paid') Object.assign(update, { saveRequestId: requestId, requestHash: orderHash(d) });
  if (!existing.cashierName && req.user && req.user.name) {
    update.cashierId = req.user.staffId || '';
    update.cashierName = req.user.name;
  }
  if (existing.status === 'open' && d.status === 'paid') update.createdAt = new Date();
  const saved = await Bill.findOneAndUpdate({ _id: existing._id, status: 'open', voidedAt: null, rev: rev || { $in: [0, null] } }, update, { new: true });
  saved ? res.json(saved) : res.status(409).json(stale);
}

app.put('/api/bills/:id', ah(async (req, res) => {
  const existing = await Bill.findById(req.params.id);
  if (!existing || existing.voidedAt) return res.status(404).json({ error: 'বিল পাওয়া যায়নি' });
  if (existing.status === 'open') return finishOpenBill(req, res, existing);
  // সেভ সফল হলেও উত্তর হারালে একই অনুরোধ আবার আসে: আগের ফলই ফেরত
  const requestId = cleanRequestId(req.body.requestId);
  if (requestId && existing.saveRequestId === requestId) {
    const d = await buildOrder({ ...req.body, status: 'paid' }, existing.section, existing);
    return orderHash(d) === existing.requestHash ? res.json(existing) : alreadySaved(res, existing);
  }
  return editPaidBill(req, res, existing);
}));

// ভুল বিল ও স্লিপ থেকে সরানো আইটেম "সরানো" তালিকায় থাকে; ক্যাশিয়ার ফেরত আনতে পারেন না,
// ম্যানেজার কারণ দেখে PIN দিয়ে ডিলিট করেন (হিসাব থেকে বাদ যায়, রেকর্ড থাকে)
const cleanReason = v => String(v || '').trim().slice(0, 200);
async function checkManagerPin(req, res) {
  if (isAdminMode(req)) return true;
  if (adminToken(req) && !req.body.managerPin) {
    res.status(403).json({ error: 'অ্যাডমিন কন্ট্রোলের সময় শেষ। আবার PIN দিন।', code: 'ADMIN_EXPIRED' });
    return false;
  }
  const pin = String(req.body.managerPin || '').replace(/[০-৯]/g, digit => '০১২৩৪৫৬৭৮৯'.indexOf(digit));
  const configured = await CashierEditPin.findById('cashier-edit').select('hash').lean();
  if (!configured) { res.status(403).json({ error: 'ম্যানেজার এখনো বিল এডিট PIN সেট করেননি।' }); return false; }
  if (!/^\d{6}$/.test(pin) || !(await bcrypt.compare(pin, configured.hash))) {
    res.status(403).json({ error: 'ম্যানেজার বিল এডিট PIN সঠিক নয়।' });
    return false;
  }
  return true;
}
const savedBillFilter = req => ({ _id: req.params.id, status: { $ne: 'open' }, voidedAt: null, ...sectionBillFilter(req.user) });

app.put('/api/bills/:id/hold', ah(async (req, res) => {
  const reason = cleanReason(req.body.reason);
  const bill = await Bill.findOneAndUpdate({ ...savedBillFilter(req), held: { $ne: true } },
    { $set: { held: true, heldAt: new Date(), heldBy: req.user.name || '', heldReason: reason } }, { new: true });
  bill ? res.json(bill) : res.status(404).json({ error: 'সেভ হওয়া বিল পাওয়া যায়নি।' });
}));

app.post('/api/bills/:id/void', billEditRateLimit, ah(async (req, res) => {
  if (!await checkManagerPin(req, res)) return;
  const admin = isAdminMode(req);
  const bill = await Bill.findOneAndDelete({ ...savedBillFilter(req), ...(!admin && { held: true }) });
  if (bill) await logDelete(req, 'পুরো বিল ডিলিট', { ...billInfo(bill), total: bill.total, items: bill.lines.map(l => ({ name: l.name, qty: l.qty, price: l.price, parcel: !!l.parcel })) });
  bill ? res.json(bill) : res.status(404).json({ error: 'সরানো তালিকায় বিলটি পাওয়া যায়নি।' });
}));

// ডিলিট history: শুধু যোগ হয়, মোছার কোনো রাস্তা অ্যাপে নেই
const DeleteLog = model('DeleteLog', new Schema({
  at: { type: Date, default: Date.now }, by: String, type: String, section: String,
  no: Number, tableNo: String, waiter: String, cashier: String, total: Number,
  items: [{ _id: false, name: String, qty: Number, price: Number, parcel: Boolean }]
}));
async function logDelete(req, type, info) {
  try {
    const by = ((req.user && req.user.name) || '') + (isAdminMode(req) ? ' (অ্যাডমিন কন্ট্রোল)' : ' (ম্যানেজার PIN)');
    await DeleteLog.create({ ...info, type, by });
  } catch (error) { console.error('delete log:', error.message); }
}
const billInfo = b => ({ section: b.section || 'bangla', no: b.no, tableNo: b.tableNo || '', waiter: (b.waiters || []).join(', '), cashier: b.cashierName || '' });
// পুরোনো তালিকা থেকে নতুন তালিকায় যা কমেছে
function cutItems(before, after) {
  const key = l => JSON.stringify([l.name, l.price, !!l.parcel]), left = new Map();
  for (const l of after) left.set(key(l), (left.get(key(l)) || 0) + l.qty);
  const cut = new Map();
  for (const l of before) {
    const k = key(l), keep = Math.min(l.qty, left.get(k) || 0);
    left.set(k, (left.get(k) || 0) - keep);
    if (l.qty > keep) cut.set(k, { name: l.name, price: l.price, parcel: !!l.parcel, qty: (cut.get(k)?.qty || 0) + l.qty - keep });
  }
  return [...cut.values()];
}

const removedIds = v => (Array.isArray(v) ? v : []).map(String).slice(0, 500);

app.post('/api/removed', ah(async (req, res) => {
  const b = req.body, id = String(b.id || ''), name = String(b.name || '').trim();
  if (!/^[\w-]{8,60}$/.test(id) || !name) return res.status(400).json({ error: 'সরানো আইটেমের তথ্য ঠিক নয়।' });
  await RemovedItem.updateOne({ _id: id }, { $setOnInsert: {
    draft: String(b.draft || ''), name, price: Math.max(0, +b.price || 0), qty: Math.max(1, +b.qty || 1), parcel: !!b.parcel,
    waiter: String(b.waiter || ''), tableNo: String(b.tableNo || ''), section: resolveBillSection(req.user, b.section),
    cashierId: req.user.staffId || '', cashierName: req.user.name || '', reason: '', voidedAt: null, createdAt: new Date()
  } }, { upsert: true });
  res.json({ ok: true });
}));

// কিচেনে পাঠানো আইটেম চলমান বিল থেকে সরানো (কাস্টমার খাবে না / খাবার নষ্ট): ম্যানেজার PIN ও কারণ লাগে।
// বিল ও কিচেন টিকেট থেকে কমে। অ্যাডমিন নিজে করছেন, তাই "সরানো"-তে কিছু জমা থাকে না।
app.post('/api/bills/:id/remove-line', billEditRateLimit, ah(async (req, res) => {
  const b = req.body, rid = String(b.rid || ''), name = String(b.name || ''), price = +b.price, qty = +b.qty;
  const parcel = !!b.parcel;
  if (!/^[\w-]{8,60}$/.test(rid) || !name || !Number.isInteger(qty) || qty < 1) return res.status(400).json({ error: 'সরানো আইটেমের তথ্য ঠিক নয়।' });
  if (!await checkManagerPin(req, res)) return;

  const existing = await Bill.findOne({ _id: req.params.id, ...sectionBillFilter(req.user) });
  if (!existing) return res.status(404).json({ error: 'বিল পাওয়া যায়নি' });
  // একই অনুরোধ আবার এলে rev মেলে না, তাই দ্বিতীয়বার কমে না
  if (existing.status !== 'open' || existing.voidedAt) return res.status(409).json({ error: 'শুধু চলমান বিল থেকে আইটেম সরানো যায়।' });
  const stale = { error: 'বিলটি এর মধ্যে বদলে গেছে। টেবিলটি আবার লোড করুন।' };
  const rev = existing.rev || 0;
  if (+b.rev !== rev) return res.status(409).json(stale);

  const old = existing.toObject();
  const lines = old.lines.map(l => ({ ...l }));
  let left = qty;
  for (let i = lines.length - 1; i >= 0 && left; i--) {
    const l = lines[i];
    if (l.name !== name || l.price !== price || !!l.parcel !== parcel) continue;
    const cut = Math.min(l.qty, left);
    l.qty -= cut; left -= cut;
  }
  if (left) return res.status(409).json(stale);
  const rest = lines.filter(l => l.qty > 0);

  let update;
  if (rest.length) {
    const kots = trimTickets(rest, (old.kots || []).map(t => ({ ...t, items: t.items.map(x => ({ ...x })) })), name, parcel);
    const [{ items: printed }] = trimTickets(rest, [{ items: (old.printed || []).map(x => ({ ...x })) }], name, parcel);
    update = { lines: rest, kots, printed, rev: rev + 1, ...calc(rest, old.waiters || [], existing.section, old.discount) };
  } else {
    update = { rev: rev + 1, voidedAt: new Date(), voidedBy: req.user.name || '' }; // সব আইটেম সরলে টেবিল খালি হয়
  }
  const saved = await Bill.findOneAndUpdate({ _id: existing._id, status: 'open', voidedAt: null, rev: rev || { $in: [0, null] } }, { $set: update }, { new: true });
  if (!saved) return res.status(409).json(stale);
  if (saved.voidedAt) await Bill.deleteOne({ _id: saved._id }); // সব আইটেম সরলে খালি বিলটি থাকে না
  await logDelete(req, 'কিচেনে যাওয়া আইটেম বাদ', { ...billInfo(existing), total: price * qty, items: [{ name, qty, price, parcel }] });
  res.json(saved);
}));

app.get('/api/delete-log', ah(async (req, res) =>
  res.json(await DeleteLog.find(sectionBillFilter(req.user)).sort('-at').limit(500).lean())));

app.get('/api/removed', ah(async (req, res) =>
  res.json(await RemovedItem.find({ voidedAt: null, ...sectionBillFilter(req.user) }).sort('-createdAt').limit(1000).lean())));

app.put('/api/removed/reason', ah(async (req, res) => {
  const reason = cleanReason(req.body.reason);
  if (!reason) return res.status(400).json({ error: 'কারণ লিখুন।' });
  await RemovedItem.updateMany({ _id: { $in: removedIds(req.body.ids) }, voidedAt: null, reason: '', ...sectionBillFilter(req.user) }, { $set: { reason } });
  res.json({ ok: true });
}));

app.post('/api/removed/void', billEditRateLimit, ah(async (req, res) => {
  if (!await checkManagerPin(req, res)) return;
  const filter = { _id: { $in: removedIds(req.body.ids) }, ...sectionBillFilter(req.user) };
  const rows = await RemovedItem.find(filter).lean();
  await RemovedItem.deleteMany(filter);
  for (const r of rows) await logDelete(req, 'সরানো আইটেম ডিলিট', { section: r.section || 'bangla', tableNo: r.tableNo, waiter: r.waiter, cashier: r.cashierName, total: r.price * r.qty, items: [r] });
  res.json({ ok: true });
}));

app.delete('/api/bills/:id', (req, res) => {
  res.status(403).json({ error: 'সেভ ও প্রিন্ট হওয়া কোনো সেলস হিস্ট্রি ডিলিট করা যাবে না।' });
});

// তালিকায় কিচেন টিকেট ও ভেতরের অনুরোধ-তথ্য লাগে না
const LIST_FIELDS = '-kots -requestHash -saveRequestId';
app.get('/api/bills', ah(async (req, res) => {
  const filter = { status: { $ne: 'open' }, ...sectionBillFilter(req.user) };
  if (req.query.held === '1') return res.json(await Bill.find({ ...filter, held: true, voidedAt: null }).select(LIST_FIELDS).sort('-createdAt').lean());
  filter.voidedAt = null;
  const from = new Date(req.query.from || ''), to = new Date(req.query.to || '');
  const ranged = !Number.isNaN(from.getTime()) && !Number.isNaN(to.getTime());
  if (ranged) filter.createdAt = { $gte: from, $lte: to };
  res.json(await Bill.find(filter).select(LIST_FIELDS).sort('-createdAt').limit(ranged ? 3000 : 100).lean());
}));
app.get('/api/bills/:id', ah(async (req, res) => res.json(await Bill.findById(req.params.id))));

// ক্যাশ শিটের পার্টি সেল, অর্ডারি সেল ও হল ভাড়া: ম্যানেজারের দৈনিক হিসাব শিটে যা লেখা (শুধু পড়া যায়)
app.get('/api/reports/day-extras', ah(async (req, res) => {
  const date = String(req.query.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'তারিখ ঠিক নেই।' });
  const sheet = await DailySheet.findOne({ date }).select('other').lean();
  const amount = label => ((sheet && sheet.other) || []).filter(r => String(r.label).trim() === label).reduce((s, r) => s + (+r.amount || 0), 0);
  res.json({ party: amount('পার্টি সেল'), ordery: amount('অর্ডারি সেল'), hall: amount('হল ভাড়া প্রাপ্ত') });
}));

// ক্যাশিয়ার আজকের ও গতকালের অঙ্ক লিখতে পারেন; আরও পুরনো তারিখে অ্যাডমিন কন্ট্রোল লাগে
app.put('/api/reports/day-extras', ah(async (req, res) => {
  const date = String(req.body.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > bizDay()) return res.status(400).json({ error: 'তারিখ ঠিক নেই।' });
  const sections = [].concat(req.user.section || []);
  if (sections.length && !sections.includes('chinese')) return res.status(403).json({ error: 'এই হিসাব লেখার অনুমতি নেই।' });
  if (date < bizDay(Date.now() - 864e5) && !isAdminMode(req)) return res.status(403).json({ error: 'পুরনো তারিখের হিসাব বদলাতে অ্যাডমিন কন্ট্রোল লাগবে।' });
  const values = {};
  for (const key of ['party', 'ordery', 'hall']) {
    const n = Number(req.body[key]);
    if (!Number.isFinite(n) || n < 0 || n > 1e9) return res.status(400).json({ error: 'টাকার পরিমাণ সঠিক নয়।' });
    values[key] = Math.round(n * 100) / 100;
  }
  await require('../manager/manager.controller').saveDayExtras(date, values, req.user.name || 'Cashier');
  res.json(values);
}));

// Reports (Only count 'paid' bills)
app.get('/api/reports/bonus', ah(async (req, res) => {
  const from = req.query.from ? new Date(req.query.from) : new Date(new Date().setHours(0, 0, 0, 0));
  const to = req.query.to ? new Date(req.query.to) : new Date();
  const bills = await Bill.find({ status: { $ne: 'open' }, voidedAt: null, held: { $ne: true }, ...sectionBillFilter(req.user), createdAt: { $gte: from, $lte: to } }).select('waiters bonus total actualSell totalBonus').lean();
  const out = {};
  bills.forEach(b => (b.waiters || []).forEach(w => { out[w] = (out[w] || 0) + (b.bonus?.each || 0); }));
  res.json({ from, to, bills: bills.length, sales: bills.reduce((s, b) => s + b.total, 0), actualSell: bills.reduce((s, b) => s + (b.actualSell ?? b.total), 0), totalBonus: bills.reduce((s, b) => s + (b.totalBonus || 0), 0), waiters: out });
}));

app.get('/api/reports/waiters', ah(async (req, res) => {
  const from = req.query.from ? new Date(req.query.from) : new Date(new Date().setHours(0, 0, 0, 0));
  const to = req.query.to ? new Date(req.query.to) : new Date();
  const bills = await Bill.find({ status: { $ne: 'open' }, voidedAt: null, held: { $ne: true }, ...sectionBillFilter(req.user), ...(SECTIONS.includes(req.query.section) && { section: req.query.section === 'chinese' ? 'chinese' : { $ne: 'chinese' } }), createdAt: { $gte: from, $lte: to } }).select('no createdAt waiters bonus total lines').sort('-createdAt').lean();
  const out = {};
  bills.forEach(b => (b.waiters || []).forEach(w => {
    const o = out[w] || (out[w] = { name: w, bonus: 0, sales: 0, bills: [] });
    o.bonus += b.bonus?.each || 0;
    o.sales += b.total;
    o.bills.push({ no: b.no, at: b.createdAt, total: b.total, share: b.bonus?.each || 0, with: b.waiters.length, lines: b.lines });
  }));
  res.json({ from, to, bills: bills.length, totalSales: bills.reduce((x, b) => x + b.total, 0), waiters: Object.values(out) });
}));

// বিক্রি বিশ্লেষণ: from/to ব্যবসার দিন (YYYY-MM-DD); আগের সমান সময়ের সাথে তুলনা
app.get('/api/reports/analysis', ah(async (req, res) => {
  const { from, to } = req.query, section = req.query.section === 'chinese' ? 'chinese' : 'bangla';
  const valid = v => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(dayStart(v).getTime());
  if (!valid(from) || !valid(to) || from > to) return res.status(400).json({ error: 'তারিখ ঠিক নেই।' });
  const count = Math.round((dayStart(to) - dayStart(from)) / 864e5) + 1;
  if (count > 93) return res.status(400).json({ error: 'একবারে সর্বোচ্চ ৯৩ দিনের বিশ্লেষণ দেখা যায়।' });
  const dates = Array.from({ length: count }, (_, i) => bizDay(dayStart(from).getTime() + i * 864e5));
  const start = dayStart(from), end = dayEnd(to), shift = count * 864e5;
  const find = (a, b) => Bill.find({ status: { $ne: 'open' }, voidedAt: null, held: { $ne: true }, ...sectionBillFilter(req.user), createdAt: { $gte: a, $lte: b } })
    .select('section createdAt total actualSell totalBonus discount waiters lines').lean();
  // চলমান দিনের তুলনা আগের সময়ের একই ঘণ্টা পর্যন্ত, নইলে অর্ধেক দিন পুরো দিনের সাথে মিলত
  const prevEnd = new Date(Math.min(end.getTime(), Date.now()) - shift);
  const [bills, before, menu, categories] = await Promise.all([
    find(start, end), find(new Date(start.getTime() - shift), prevEnd),
    Item.find().select('name category section variants').lean(), Category.find().select('name section').lean()
  ]);
  // হিসাব ও গ্রাফ বাছা বিভাগের বিলের; সেরা খাবারের তালিকা দুই মেনুর আলাদা আলাদা
  const of = (rows, k) => rows.filter(b => (b.section === 'chinese' ? 'chinese' : 'bangla') === k);
  res.json({ ...analyse(of(bills, section), dates), top: topByMenu(bills, menu, categories), previous: totals(of(before, section)) });
}));

module.exports = app;


