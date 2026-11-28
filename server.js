const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);

require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');

const { Admin, Staff, Attendance, Adjust } = require('./schema');

const app = express();
const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';

// Middleware
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '2mb' }));
app.use(express.static('public'));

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
const pickSec = v => SECTIONS.includes(v) ? v : null;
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
const bySec = (rows, sec) => sec ? rows.filter(r => hasSection(r, sec)) : rows;
async function calculatePayroll(ym) {
  const [Y, M] = ym.split('-').map(Number), days = new Date(Y, M, 0).getDate();
  const staff = await Staff.find({ status: 'active' }).sort('staffId');
  const offs = await Attendance.find({ date: { $lte: ym + '-31' } });
  const adj = await Adjust.find({ month: ym });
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
    const a = adj.find(x => String(x.staff) === String(s._id)) || {}, daily = s.salary / 30; // দৈনিক বেতন সবসময় মাসিক বেতন ÷ ৩০
    const inMonth = r !== null; // এই মাসে স্টাফ যোগ দিয়েছিল কি না
    r = r || { avail: 0, used: 0, unpaid: 0, carry: 0 };
    const pre = (j.getUTCFullYear() === Y && j.getUTCMonth() + 1 === M) ? j.getUTCDate() - 1 : 0; // যোগদানের আগের দিন
    const base = r.avail ? Math.round(daily * Math.max(0, days - pre - r.unpaid)) : 0;
    return {
      id: s._id, staffId: s.staffId, name: s.name, role: s.role, section: sectionValues(s.section), salary: s.salary, joinDate: s.joinDate, inMonth, pre, days, daily, ...r,
      deduction: r.avail ? Math.round(daily * days) - base : 0, base, bonus: a.bonus || 0, loan: a.loan || 0, advance: a.advance || 0,
      net: base + (a.bonus || 0) - (a.loan || 0) - (a.advance || 0)
    };
  });
}

// ---------- ROUTES ----------
app.post('/api/auth/login', wrap(async (q, s) => {
  const a = await Admin.findOne({ username: q.body.username });
  if (!a || !await bcrypt.compare(q.body.password || '', a.password)) return s.status(401).json({ error: 'ব্যবহারকারীর নাম অথবা পাসওয়ার্ড ভুল' });
  s.json({ token: jwt.sign({ id: a._id }, SECRET, { expiresIn: '12h' }), username: a.username });
}));

// Auth Middleware for all routes below
app.use('/api', (q, s, n) => {
  try { q.admin = jwt.verify((q.headers.authorization || '').replace('Bearer ', ''), SECRET); n(); }
  catch { s.status(401).json({ error: 'আবার প্রবেশ করুন' }); }
});

app.post('/api/auth/password', wrap(async (q, s) => {
  const a = await Admin.findById(q.admin.id), { current, next } = q.body;
  if (!await bcrypt.compare(current || '', a.password)) return s.status(400).json({ error: 'বর্তমান পাসওয়ার্ড ভুল' });
  if (!next || next.length < 6) return s.status(400).json({ error: 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে' });
  a.password = await bcrypt.hash(next, 10); await a.save(); s.json({ ok: true });
}));

app.get('/api/staff', wrap(async (q, s) => s.json(await Staff.find(q.query.status ? { status: q.query.status } : {}).sort('name'))));

app.post('/api/staff', wrap(async (q, s) => {
  delete q.body.staffId; delete q.body.status; // ক্লায়েন্ট থেকে কর্মী নম্বর/অবস্থা বসানো যাবে না
  if (!q.body.joinDate) q.body.joinDate = bdNow().toISOString().slice(0, 10); // বাংলাদেশ সময়ে আজকের তারিখ
  if (!validSections(q.body.section)) throw new Error('বিভাগ সঠিক নয়');
  q.body.section = normalizeSections(q.body.section);
  if (!String(q.body.role || '').trim()) throw new Error('পদবী লিখুন'); // নাম, পদবী ও বেতন বাধ্যতামূলক, বাকি সব ঐচ্ছিক
  if (!q.body.trackFrom) { // আগে যোগ দেওয়া কর্মীর হিসাব চলতি মাস থেকে শুরু
    const jm = new Date(q.body.joinDate || Date.now()).toISOString().slice(0, 7), cm = bdNow().toISOString().slice(0, 7);
    q.body.trackFrom = jm > cm ? jm : cm;
  }
  for (let i = 0; i < 5; i++) {
    try { return s.json(await Staff.create(q.body)); }
    catch (e) {
      if (e.code === 11000 && /staffId/.test(e.message)) { delete q.body.staffId; continue; }
      throw e;
    }
  }
  throw new Error('কর্মী নম্বর তৈরি করা যায়নি');
}));

app.put('/api/staff/:id', wrap(async (q, s) => {
  delete q.body.staffId;
  if (q.body.role !== undefined && !String(q.body.role).trim()) throw new Error('পদবী লিখুন');
  if (q.body.section !== undefined) {
    if (!validSections(q.body.section)) throw new Error('বিভাগ সঠিক নয়');
    q.body.section = normalizeSections(q.body.section);
  }
  const updated = await Staff.findByIdAndUpdate(q.params.id, q.body, { new: true, runValidators: true });
  if (!updated) throw new Error('কর্মী পাওয়া যায়নি');
  s.json(updated);
}));

app.delete('/api/staff/:id', wrap(async (q, s) => {
  if (q.query.hard) {
    await Staff.findByIdAndDelete(q.params.id);
    await Attendance.deleteMany({ staff: q.params.id });
    await Adjust.deleteMany({ staff: q.params.id });
  } else {
    await Staff.findByIdAndUpdate(q.params.id, { status: 'archived' });
  }
  s.json({ ok: true });
}));

app.get('/api/attendance', wrap(async (q, s) => {
  const m = (q.query.month || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); // Regex escape
  s.json(await Attendance.find({ date: new RegExp('^' + m) }));
}));

app.put('/api/attendance', wrap(async (q, s) => {
  const { staff, date } = q.body, st = await Staff.findById(staff);
  if (!st) throw new Error('কর্মী পাওয়া যায়নি');
  const todayStr = new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10); // Bangladesh time (UTC+6)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('তারিখ সঠিক নয়');
  if (date > todayStr) throw new Error('ভবিষ্যতের তারিখে ছুটি দেওয়া যাবে না');
  if (date < st.joinDate.toISOString().slice(0, 10)) throw new Error('যোগদানের আগের তারিখে ছুটি দেওয়া যাবে না');
  const ex = await Attendance.findOneAndDelete({ staff, date });
  if (!ex) await Attendance.create({ staff, date });
  s.json({ off: !ex });
}));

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
  s.json(await Adjust.findOneAndUpdate({ staff, month }, Object.fromEntries(Object.entries({ bonus, loan, advance }).filter(([, v]) => v !== undefined).map(([k, v]) => [k, +v || 0])), { upsert: true, new: true }));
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

const sumPay = (rows, month) => {
  const r = rows.filter(x => x.inMonth), s = k => r.reduce((a, x) => a + (+x[k] || 0), 0);
  return {
    month, count: r.length, gross: s('base') + s('deduction'), base: s('base'), deduction: s('deduction'), bonus: s('bonus'), loan: s('loan'), advance: s('advance'), net: s('net')
  };
};
app.get('/api/dashboard', wrap(async (q, s) => {
  const now = bdNow(), today = now.toISOString().slice(0, 10), ym = today.slice(0, 7), Y = now.getUTCFullYear(), M = now.getUTCMonth();
  const ymOf = (y, m) => new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
  const prev = ymOf(Y, M - 1);
  const sec = pickSec(q.query.section);
  const staff = (await Staff.find({ status: 'active' })).filter(x => !sec || hasSection(x, sec));
  const offToday = await Attendance.find({ date: today }).populate('staff', 'name role status section');
  const [prevRows, curRows] = await Promise.all([calculatePayroll(prev), calculatePayroll(ym)]);
  s.json({
    total: staff.length,
    off: offToday.filter(o => o.staff?.status === 'active' && (!sec || hasSection(o.staff, sec))).map(o => o.staff),
    // আগের মাস ও চলতি মাসের বেতনের সারসংক্ষেপ
    pay: { prev: sumPay(bySec(prevRows, sec), prev), cur: sumPay(bySec(curRows, sec), ym) }
  });
}));

app.get('/api/summary', wrap(async (q, s) => { // যেকোনো মাসের বেতনের সারসংক্ষেপ
  const m = q.query.month; if (!validYm(m)) throw new Error('মাস সঠিক নয়');
  s.json(sumPay(bySec(await calculatePayroll(m), pickSec(q.query.section)), m));
}));

// ---------- DB CONNECTION & START ----------
mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/staffpro')
  .then(async () => {
    if (!await Admin.countDocuments()) {
      await Admin.create({
        username: process.env.ADMIN_USER || 'admin',
        password: await bcrypt.hash(process.env.ADMIN_PASS || 'admin123', 10)
      });
    }
    const port = process.env.PORT || 3000;
    app.listen(port, () => console.log(`Server : ${port}`));
  })
  .catch(e => {
    console.error('MongoDB কানেকশন সমস্যা:', e.message);
    process.exit(1);
  });