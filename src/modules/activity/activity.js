// পুরো সিস্টেমের কার্যকলাপ: কে, কখন, কী বদলাল; কে এখন সক্রিয়। পাসওয়ার্ড/PIN/অনুরোধের ডেটা রাখা হয় না।
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { Schema } = mongoose;

const Log = mongoose.model('ActivityLog', new Schema({
  at: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 90 }, // ৯০ দিন পর নিজে থেকে মুছে যায়
  portal: String, who: String, kind: String, what: String, ok: Boolean
}));
const Seen = mongoose.model('ActivitySeen', new Schema({
  _id: String, day: String, who: String, portal: String,
  lastAt: { type: Date, expires: 60 * 60 * 24 * 7 }
}));

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
const AREAS = [[/edit-authorize/, 'বিল এডিট অনুমতি'], [/bills/, 'বিল'], [/categor/, 'ক্যাটাগরি'], [/items|menu/, 'মেনু'],
  [/admins.*perm/, 'অ্যাডমিন অনুমতি'], [/admins/, 'অ্যাডমিন অ্যাকাউন্ট'], [/theme/, 'থিম'], [/logins|pin/, 'কর্মী লগইন/PIN'],
  [/att/, 'হাজিরা'], [/pay|salar/, 'বেতন'], [/staff/, 'কর্মী'], [/stock|inventory/, 'ইনভেন্টরি'], [/shop/, 'দোকান'], [/hisab|acct/, 'হিসাব']];
const VERBS = { POST: 'যোগ/সেভ', PUT: 'পরিবর্তন', PATCH: 'পরিবর্তন', DELETE: 'মুছে ফেলা' };

async function whoIs(req) {
  if (req.superAdmin) return 'Super Admin';
  const user = req.admin || req.user;
  if (user && user.name) return user.name;
  if (!req.originalUrl.startsWith('/manager/api/portal/')) return '';
  const claims = jwt.decode(String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''));
  const staff = claims && claims.sid && mongoose.models.Staff && await mongoose.models.Staff.findById(claims.sid).select('name').lean();
  return staff ? staff.name : '';
}

// "এখন সক্রিয়" তালিকা প্রতি অনুরোধে না লিখে মিনিটে একবার (Free cluster: সেকেন্ডে ১০০ অপারেশন)
const seenAt = new Map();

async function record(req, status, result) {
  if (mongoose.connection.readyState !== 1) return;
  const path = req.originalUrl.split('?')[0];
  if (!/^\/(manager|cashier|staff|super-admin)\/api\//.test(path)) return;
  const portal = path.startsWith('/manager/api/portal') ? 'staff' : path.split('/')[1];
  const ok = status < 400;
  const login = req.method === 'POST' && /login$/.test(path);
  const who = login
    ? String((req.body && (req.body.username || req.body.staffId)) || '').slice(0, 60)
    : await whoIs(req);
  const key = `${today()}|${portal}|${who}`;
  if (!login && ok && who && !(Date.now() - seenAt.get(key) < 60 * 1000)) {
    seenAt.set(key, Date.now());
    if (seenAt.size > 500) seenAt.clear();
    const day = today();
    await Seen.updateOne({ _id: `${day}|${portal}|${who}` }, { day, who, portal, lastAt: new Date() }, { upsert: true });
  }
  if (!VERBS[req.method] || /logout$/.test(path)) return;
  if (!login && (!ok || !who)) return;
  const area = (AREAS.find(([re]) => re.test(path)) || [null, path.split('/api/')[1]])[1];
  const info = result && !Array.isArray(result)
    ? [result.no && `#${result.no}`, result.name, result.total != null && `৳${result.total}`].filter(Boolean).join(' · ') : '';
  await Log.create({
    portal, who: who || 'অজানা', ok, kind: login ? 'login' : 'change',
    what: login ? (ok ? 'লগইন করেছে' : 'লগইন ব্যর্থ') : `${area}: ${VERBS[req.method]}${info ? ` (${info})` : ''}`
  });
}

function track(req, res, next) {
  const json = res.json.bind(res);
  let result;
  res.json = body => { result = body && typeof body.toObject === 'function' ? body.toObject() : body; return json(body); };
  res.on('finish', () => record(req, res.statusCode, result).catch(e => console.error('activity log:', e.message)));
  next();
}

async function report(req, res) {
  try {
    const day = today(), since = new Date(day + 'T00:00:00+06:00');
    const filter = ['manager', 'cashier', 'staff', 'super-admin'].includes(req.query.portal) ? { portal: req.query.portal } : {};
    const [seen, logins, failed, changes, logs] = await Promise.all([
      Seen.find({ day }).sort({ lastAt: -1 }).lean(),
      Log.countDocuments({ kind: 'login', ok: true, at: { $gte: since } }),
      Log.countDocuments({ kind: 'login', ok: false, at: { $gte: since } }),
      Log.countDocuments({ kind: 'change', at: { $gte: since } }),
      Log.find(filter).sort({ at: -1 }).limit(200).lean()
    ]);
    const online = seen.filter(s => Date.now() - new Date(s.lastAt) < 5 * 60 * 1000);
    res.json({ online, visitors: seen.length, logins, failed, changes, logs });
  } catch (e) {
    res.status(500).json({ error: 'কার্যকলাপ আনা যায়নি।' });
  }
}

module.exports = { track, report };
