require('dotenv').config();
require('dns').setServers(['8.8.8.8', '1.1.1.1']);

const express = require('express'),
  rateLimit = require('express-rate-limit'),
  mongoose = require('mongoose'),
  path = require('path'),
  crypto = require('crypto'),
  jwt = require('jsonwebtoken');
const { Staff, StaffLogin, StaffPhoto } = require('../../config/schema');
const { bonus: calcBonus, discount: calcDiscount } = require('../../../public/shared/js/calc'); // ব্রাউজারের সাথে একই বোনাস নিয়ম
const { Schema } = mongoose;
const menuDb = mongoose.connection.useDb(process.env.MENU_DB_NAME || 'FoodPlace', { useCache: true });
const model = (name, schema) => menuDb.models[name] || menuDb.model(name, schema);

const SECTIONS = ['bangla', 'chinese']; // মেনুর দুটি সেকশন: বাংলা খাবার ও চাইনিজ
const Item = model('Item', new Schema({
  code: String, // কোড লিখলেই আইটেম আসে (যেমন 52, B1, L20)
  name: String,
  nameEn: { type: String, default: '' },
  note: { type: String, default: '' }, // সেট/কম্বোর ভেতরে কী কী আছে
  category: String,
  section: { type: String, enum: SECTIONS, default: 'bangla' },
  special: { type: Boolean, default: false },
  variants: [{ label: String, price: Number, chinese_price: Number, _id: false }] // chinese_price: চাইনিজ বিভাগে অর্ডার হলে ঐচ্ছিক বিকল্প দাম
}));
const Category = model('Category', new Schema({ name: { type: String, unique: true }, section: { type: String, enum: SECTIONS, default: 'bangla' } }));
const Counter = model('Counter', new Schema({ _id: String, n: Number }));
const billSchema = new Schema({
  no: Number,
  tableNo: { type: String, default: '' },
  status: { type: String, default: 'paid' }, // 'open' = running table, 'paid' = completed bill
  rev: { type: Number, default: 0 }, // goes up every time a waiter adds to an open table
  waiters: [String],
  lines: [{ name: String, price: Number, qty: Number, special: Boolean, parcel: { type: Boolean, default: false }, _id: false }],
  subtotal: Number, // ডিসকাউন্টের আগের মোট
  discount: { type: { type: String, default: 'tk' }, value: { type: Number, default: 0 }, amount: { type: Number, default: 0 } },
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
    oldDiscount: Number,
    oldLines: [{ name: String, price: Number, qty: Number, special: Boolean, parcel: Boolean, _id: false }],
    _id: false
  }],
  claimBy: String, // cashier who opened this running table (soft lock)
  claimAt: Date,
  createdAt: { type: Date, default: Date.now }
});
billSchema.index({ createdAt: -1 });
const Bill = model('Bill', billSchema);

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

function clean(b, section) {
  const lines = (b.lines || []).map(l => ({
    name: String(l.name),
    price: Math.max(0, +l.price || 0),
    qty: Math.max(1, +l.qty || 1),
    special: !!l.special,
    parcel: !!l.parcel
  }));
  const waiters = [...new Set((b.waiters || []).map(String).filter(Boolean))];
  const tableNo = String(b.tableNo || '').trim();
  const status = b.status === 'open' ? 'open' : 'paid';
  return { waiters, lines, tableNo, status, ...calc(lines, waiters, section, b.discount) };
}

const app = express();
app.use(express.json());
const cashierAdminUsername = process.env.CASHIER_USERNAME || '';
const cashierAdminPassword = process.env.CASHIER_PASSWORD || '';
const cashierAdminSecret = crypto.createHmac('sha256', process.env.JWT_SECRET || process.env.SESSION_SECRET || 'dev-secret-change-me')
  .update(`cashier-admin:${cashierAdminUsername}:${cashierAdminPassword}`).digest('hex');
const safeEqualText = (leftValue, rightValue) => {
  const left = Buffer.from(String(leftValue));
  const right = Buffer.from(String(rightValue));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
};

function readCashierAdminSession(req) {
  const bearer = String(req.headers.authorization || '').match(/^Bearer\s+(.+)$/i);
  const cookie = String(req.headers.cookie || '').split(';').map(value => value.trim()).find(value => value.startsWith('cashier_admin='));
  const cookieToken = cookie ? cookie.slice('cashier_admin='.length) : '';
  for (const token of [bearer && bearer[1], cookieToken].filter(Boolean)) {
    try {
      const session = jwt.verify(token, cashierAdminSecret);
      if (session.role === 'cashier-admin' && cashierAdminUsername && session.sub === cashierAdminUsername) return session;
    } catch (_) {
      // Try the other credential source, if present.
    }
  }
  return null;
}

app.use((req, res, next) => {
  if (req.path === '/api' || req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
  next();
});
app.use(express.static(path.join(__dirname, '../../../public/views/cashier')));
const ah = fn => (req, res) => fn(req, res).catch(e => res.status(500).json({ error: e.message }));

const STAFF_SECRET = crypto.createHmac('sha256', process.env.JWT_SECRET || 'dev-secret-change-me')
  .update('staff-portal').digest('hex');

const { normalizeRoleKey, isWaiterRole } = require('../../utils/roles');

const isCashierRole = role => {
  const key = normalizeRoleKey(role);
  return key.includes('cashier') || key.includes('ক্যাশ');
};

async function readStaffSession(req) {
  const authorization = String(req.headers.authorization || '');
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) return { user: null };

  let token;
  try { token = jwt.verify(match[1], STAFF_SECRET); } catch (_) { return { user: null }; }
  if (!token.sid) return { user: null };

  const [staff, login] = await Promise.all([
    Staff.findOne({ _id: token.sid, status: 'active' }).select('staffId name role section cashierPerm'),
    StaffLogin.findOne({ staff: token.sid }).select('ver enabled')
  ]);
  if (!staff || !login || !login.enabled || login.ver !== token.v) return { user: null };
  const perm = staff.cashierPerm || {};
  const allowed = perm.access === 'on' || (perm.access !== 'off' && isCashierRole(staff.role));
  if (!allowed) return { user: null, forbidden: true };

  return {
    user: {
      id: String(staff._id),
      name: staff.name,
      role: 'cashier',
      staffId: staff.staffId,
      staffRole: staff.role,
      section: Array.isArray(staff.section) ? staff.section : [],
      perm: { bill: perm.bill !== false, edit: perm.edit !== false, report: perm.report !== false }
    }
  };
}

function authMiddleware(req, res, next) {
  if (req.path === '/auth/logout') return next();

  const adminSession = readCashierAdminSession(req);
  if (adminSession) {
    req.user = {
      name: adminSession.sub,
      role: 'cashier',
      staffRole: 'Administrator',
      section: [],
      isAdmin: true
    };
    return next();
  }

  if (!req.headers.authorization) {
    req.user = null;
    if (req.path === '/auth/session') return next();
    return res.status(401).json({ error: 'সেশন শেষ হয়েছে। আবার প্রবেশ করুন।' });
  }

  readStaffSession(req).then(result => {
    if (result.forbidden) return res.status(403).json({ error: 'আপনার ক্যাশিয়ার প্যানেলে প্রবেশের অনুমতি নেই।' });
    if (!result.user) return res.status(401).json({ error: 'সেশন শেষ হয়েছে। আবার প্রবেশ করুন।' });
    req.user = result.user;
    next();
  }).catch(error => {
    console.error('ক্যাশিয়ার পরিচয় যাচাই করা যায়নি:', error);
    res.status(500).json({ error: 'ক্যাশিয়ারের পরিচয় যাচাই করা যায়নি।' });
  });
}

app.post('/api/auth/admin-login', rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।' }
}), (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  const usernameMatches = cashierAdminUsername && safeEqualText(username, cashierAdminUsername);
  const passwordMatches = cashierAdminPassword && safeEqualText(password, cashierAdminPassword);
  if (!usernameMatches || !passwordMatches) return res.status(401).json({ error: 'ইউজারনেম বা পাসওয়ার্ড সঠিক নয়।' });

  const token = jwt.sign({ sub: cashierAdminUsername, role: 'cashier-admin' }, cashierAdminSecret, { expiresIn: '30d' });
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.append('Set-Cookie', `cashier_admin=${token}; HttpOnly; SameSite=Strict; Path=/cashier; Max-Age=2592000${secure}`);
  res.json({ token });
});

app.use('/api', authMiddleware);

// কর্মী ক্যাশিয়ারের অনুমতি সার্ভারেই যাচাই হয় (অ্যাডমিন লগইনে perm থাকে না, তাই সব পারে)
const need = key => (req, res, next) => req.user && req.user.perm && !req.user.perm[key]
  ? res.status(403).json({ error: 'এই কাজের অনুমতি আপনার নেই।' })
  : next();
app.post('/api/bills', need('bill'));
app.put('/api/bills/:id', (req, res, next) => {
  Bill.findById(req.params.id).select('status')
    .then(b => need(b && b.status !== 'open' ? 'edit' : 'bill')(req, res, next))
    .catch(next);
});
app.use('/api/reports', need('report'));

app.get('/api/auth/session', (req, res) => {
  res.json({
    user: req.user ? {
      name: req.user.name,
      role: req.user.role,
      staffId: req.user.staffId,
      staffRole: req.user.staffRole,
      section: req.user.section,
      isAdmin: !!req.user.isAdmin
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
function singleCashierSection(user) {
  const secs = user && Array.isArray(user.section) ? user.section : [];
  const hasBangla = secs.includes('বাংলা রেস্টুরেন্ট');
  const hasChinese = secs.includes('চাইনিজ রেস্টুরেন্ট');
  if (hasBangla && !hasChinese) return 'bangla';
  if (hasChinese && !hasBangla) return 'chinese';
  return null;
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
  const items = await Item.find().sort('_id').select('category section').lean();
  const docs = await Category.find().sort('_id').lean();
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
app.get('/api/waiters', ah(async (req, res) => {
  const userSecs = Array.isArray(req.user && req.user.section) ? req.user.section : [];
  // শুধু সক্রিয় কর্মী, যার পদ ওয়েটার এবং ম্যানেজার "বিলিং/ক্যাশিয়ার পোর্টালে যুক্ত করবেন?" চালু করেছেন
  const filter = { status: 'active', show_in_pos: true };
  if (userSecs.length > 0) filter.section = { $in: userSecs };

  const staffList = await Staff.find(filter).collation({ locale: 'en', numericOrdering: true }).sort('staffId').select('staffId name role section').lean();
  const waiters = staffList
    .filter(s => isWaiterRole(s.role))
    .map(s => ({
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

// Bills (Cashier Finalize / Save / Print — Print & Save হলে স্থায়ীভাবে লক, এডিট বা ডিলিট বন্ধ)
app.post('/api/bills', ah(async (req, res) => {
  const section = resolveBillSection(req.user, req.body.section);
  const d = clean({ ...req.body, status: 'paid' }, section);
  if (!d.lines.length) return res.status(400).json({ error: 'বিলে কোনো আইটেম নেই' });
  const c = await Counter.findOneAndUpdate({ _id: 'bill' }, { $inc: { n: 1 } }, { upsert: true, new: true });
  res.json(await Bill.create({
    ...d,
    no: c.n,
    status: 'paid',
    section,
    cashierId: (req.user && req.user.staffId) || '',
    cashierName: (req.user && req.user.name) || ''
  }));
}));

// সেভ হওয়া বিলের ভুল শুধু অ্যাডমিন সংশোধন করতে পারবেন; প্রতিটি সংশোধন (কে, কত টাকা) বিলের ভেতরেই লেখা থাকে
const lineKey = l => [String(l.name), +l.price || 0, +l.qty || 0, !!l.special, !!l.parcel].join('|');
const linesKey = lines => (lines || []).map(lineKey).sort().join('\n');

async function editPaidBill(req, res, existing) {
  if (!req.user || !req.user.isAdmin) {
    return res.status(403).json({ error: 'সেভ ও প্রিন্ট হওয়া বিল শুধু অ্যাডমিন সংশোধন করতে পারবেন।' });
  }
  const d = clean({ ...req.body, status: 'paid' }, existing.section); // সেকশন বিলের আগের সেকশনই থাকে
  if (!d.lines.length) return res.status(400).json({ error: 'বিলে কোনো আইটেম নেই' });

  const old = existing.toObject();
  const sameLines = linesKey(old.lines) === linesKey(d.lines);
  const sameWaiters = [...(old.waiters || [])].sort().join('|') === [...d.waiters].sort().join('|');
  const sameDiscount = (old.discount?.amount || 0) === d.discount.amount && old.total === d.total;
  if (sameLines && sameWaiters && sameDiscount && old.actualSell != null) return res.status(400).json({ error: 'কোনো পরিবর্তন করা হয়নি।' });

  const rev = old.rev || 0;
  const stale = { error: 'বিলটি এর মধ্যে বদলে গেছে। "সব বিক্রি" পাতা নতুন করে খুলে আবার চেষ্টা করুন।' };
  if (req.body.rev !== undefined && +req.body.rev !== rev) return res.status(409).json(stale);

  const entry = {
    at: new Date(),
    by: (req.user && req.user.name) || 'Admin',
    oldTotal: old.total,
    newTotal: d.total,
    diff: Math.round((d.total - old.total) * 100) / 100,
    oldWaiters: old.waiters || [],
    oldDiscount: old.discount?.amount || 0,
    oldLines: (old.lines || []).map(l => ({ name: l.name, price: l.price, qty: l.qty, special: !!l.special, parcel: !!l.parcel }))
  };
  const saved = await Bill.findOneAndUpdate(
    { _id: req.params.id, status: { $ne: 'open' }, rev: rev || { $in: [0, null] } },
    { $set: { lines: d.lines, waiters: d.waiters, subtotal: d.subtotal, discount: d.discount, total: d.total, actualSell: d.actualSell, totalBonus: d.totalBonus, bonus: d.bonus, rev: rev + 1 }, $push: { edits: entry } },
    { new: true }
  );
  saved ? res.json(saved) : res.status(409).json(stale);
}

app.put('/api/bills/:id', ah(async (req, res) => {
  const existing = await Bill.findById(req.params.id);
  if (!existing) return res.status(404).json({ error: 'বিল পাওয়া যায়নি' });
  if (existing.status !== 'open') return editPaidBill(req, res, existing);
  const section = resolveBillSection(req.user, req.body.section, existing.section);
  const d = clean({ ...req.body, status: req.body.status || 'paid' }, section);
  const rev = existing.rev || 0;
  const stale = {
    error: 'এই টেবিলে ওয়েটার নতুন আইটেম পাঠিয়েছে। ওপরের টেবিল বাটনে চাপ দিয়ে আবার লোড করুন।'
  };
  if (req.body.rev !== undefined && +req.body.rev !== rev) return res.status(409).json(stale);
  let no = existing.no;
  if (d.status === 'paid' && !no) {
    const c = await Counter.findOneAndUpdate({ _id: 'bill' }, { $inc: { n: 1 } }, { upsert: true, new: true });
    no = c.n;
  }
  const update = { ...d, no, rev: rev + 1, section };
  if (!existing.cashierName && req.user && req.user.name) {
    update.cashierId = req.user.staffId || '';
    update.cashierName = req.user.name;
  }
  if (existing.status === 'open' && d.status === 'paid') update.createdAt = new Date();
  const saved = await Bill.findOneAndUpdate({ _id: req.params.id, rev: rev || { $in: [0, null] } }, update, { new: true });
  saved ? res.json(saved) : res.status(409).json(stale);
}));

app.delete('/api/bills/:id', (req, res) => {
  res.status(403).json({ error: 'সেভ ও প্রিন্ট হওয়া কোনো সেলস হিস্ট্রি ডিলিট করা যাবে না।' });
});

app.get('/api/bills', ah(async (req, res) => {
  const filter = { status: { $ne: 'open' }, ...sectionBillFilter(req.user) };
  const from = new Date(req.query.from || ''), to = new Date(req.query.to || '');
  const ranged = !Number.isNaN(from.getTime()) && !Number.isNaN(to.getTime());
  if (ranged) filter.createdAt = { $gte: from, $lte: to };
  res.json(await Bill.find(filter).sort('-createdAt').limit(ranged ? 3000 : 100));
}));
app.get('/api/bills/:id', ah(async (req, res) => res.json(await Bill.findById(req.params.id))));

// Reports (Only count 'paid' bills)
app.get('/api/reports/bonus', ah(async (req, res) => {
  const from = req.query.from ? new Date(req.query.from) : new Date(new Date().setHours(0, 0, 0, 0));
  const to = req.query.to ? new Date(req.query.to) : new Date();
  const bills = await Bill.find({ status: { $ne: 'open' }, ...sectionBillFilter(req.user), createdAt: { $gte: from, $lte: to } });
  const out = {};
  bills.forEach(b => b.waiters.forEach(w => { out[w] = (out[w] || 0) + b.bonus.each; }));
  res.json({ from, to, bills: bills.length, sales: bills.reduce((s, b) => s + b.total, 0), actualSell: bills.reduce((s, b) => s + (b.actualSell ?? b.total), 0), totalBonus: bills.reduce((s, b) => s + (b.totalBonus || 0), 0), waiters: out });
}));

app.get('/api/reports/waiters', ah(async (req, res) => {
  const from = req.query.from ? new Date(req.query.from) : new Date(new Date().setHours(0, 0, 0, 0));
  const to = req.query.to ? new Date(req.query.to) : new Date();
  const bills = await Bill.find({ status: { $ne: 'open' }, ...sectionBillFilter(req.user), createdAt: { $gte: from, $lte: to } }).sort('-createdAt');
  const out = {};
  bills.forEach(b => b.waiters.forEach(w => {
    const o = out[w] || (out[w] = { name: w, bonus: 0, sales: 0, bills: [] });
    o.bonus += b.bonus.each;
    o.sales += b.total;
    o.bills.push({ no: b.no, at: b.createdAt, total: b.total, share: b.bonus.each, with: b.waiters.length, lines: b.lines });
  }));
  res.json({ from, to, bills: bills.length, totalSales: bills.reduce((x, b) => x + b.total, 0), waiters: Object.values(out) });
}));

module.exports = app;


