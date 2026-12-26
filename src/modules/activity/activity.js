// পুরো সিস্টেমের কার্যকলাপ: কে, কখন, কী বদলাল; কে এখন সক্রিয়। পাসওয়ার্ড/PIN/অনুরোধের ডেটা রাখা হয় না।
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { Schema } = mongoose;

const Log = mongoose.model('ActivityLog', new Schema({
  at: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 90 }, // ৯০ দিন পর নিজে থেকে মুছে যায়
  portal: String, who: String, device: String, kind: String, what: String, ok: Boolean
}));
const Seen = mongoose.model('ActivitySeen', new Schema({
  _id: String, day: String, who: String, portal: String, firstAt: Date,
  lastAt: { type: Date, expires: 60 * 60 * 24 * 7 }
}));

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
const AREAS = [[/edit-authorize/, 'বিল এডিট অনুমতি'], [/bills/, 'বিল'], [/categor/, 'ক্যাটাগরি'], [/items|menu/, 'মেনু'],
  [/admins.*perm/, 'অ্যাডমিন অনুমতি'], [/admins.*photo/, 'অ্যাডমিন ছবি'], [/admins/, 'অ্যাডমিন অ্যাকাউন্ট'], [/theme/, 'থিম'], [/logins|pin/, 'কর্মী লগইন/PIN'],
  [/att/, 'হাজিরা'], [/pay|salar/, 'বেতন'], [/staff/, 'কর্মী'], [/stock|inventory/, 'ইনভেন্টরি'], [/shop/, 'দোকান'], [/daily|hisab|acct/, 'দৈনিক হিসাব']];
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

// লগইনে টাইপ করা username/ID-র বদলে আসল নাম, যাতে একই মানুষ এক নামে দেখায়
async function loginName(portal, body, result) {
  if (portal === 'super-admin') return 'Super Admin';
  const found = result && (result.name || (result.user && result.user.name));
  if (found) return found;
  const { Admin, Staff } = mongoose.models;
  const { username, staffId } = body || {};
  const person = (username && Admin && await Admin.findOne({ username: String(username).trim() }).select('name').lean())
    || ((staffId || username) && Staff && await Staff.findOne({ staffId: String(staffId || username).trim() }).select('name').lean());
  return (person && person.name) || String(username || staffId || '');
}
const deviceOf = ua => `${/Mobi|Android|iPhone/i.test(ua) ? 'মোবাইল' : 'কম্পিউটার'} · ${(/(Edg|OPR|SamsungBrowser|Firefox|Chrome|Safari)/.exec(ua) || ['অন্য'])[0].replace('Edg', 'Edge').replace('OPR', 'Opera')}`;

// "এখন সক্রিয়" তালিকা প্রতি অনুরোধে না লিখে মিনিটে একবার (Free cluster: সেকেন্ডে ১০০ অপারেশন)
const seenAt = new Map();

async function record(req, status, result) {
  if (mongoose.connection.readyState !== 1) return;
  const path = req.originalUrl.split('?')[0];
  if (!/^\/(manager|cashier|staff|super-admin)\/api\//.test(path)) return;
  const portal = path.startsWith('/manager/api/portal') ? 'staff' : path.split('/')[1];
  const ok = status < 400;
  const login = req.method === 'POST' && /login$/.test(path);
  const who = String(login ? await loginName(portal, req.body, ok ? result : null) : await whoIs(req)).slice(0, 60);
  const key = `${today()}|${portal}|${who}`;
  if (ok && who && !(Date.now() - seenAt.get(key) < 60 * 1000)) {
    seenAt.set(key, Date.now());
    if (seenAt.size > 500) seenAt.clear();
    const day = today();
    await Seen.updateOne({ _id: `${day}|${portal}|${who}` }, { $set: { day, who, portal, lastAt: new Date() }, $setOnInsert: { firstAt: new Date() } }, { upsert: true });
  }
  if (!VERBS[req.method] || /logout$/.test(path)) return;
  if (!login && (!ok || !who)) return;
  const area = (AREAS.find(([re]) => re.test(path)) || [null, path.split('/api/')[1]])[1];
  const info = result && !Array.isArray(result)
    ? [result.no && `#${result.no}`, result.name, result.total != null && `৳${result.total}`].filter(Boolean).join(' · ') : '';
  await Log.create({
    portal, who: who || 'অজানা', ok, device: deviceOf(String((req.headers || {})['user-agent'] || '')), kind: login ? 'login' : 'change',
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

// পুরোনো রেকর্ডে থাকা username/আইডি ও কোড-পথ পড়ার মতো করে দেখানো (ডাটাবেস বদলায় না)
async function readable(rows) {
  const { Admin, Staff } = mongoose.models;
  const names = new Map();
  try {
    const ids = [...new Set(rows.map(r => r.who))];
    const [admins, staff] = await Promise.all([
      Admin ? Admin.find({}, 'name username').lean() : [],
      Staff ? Staff.find({}, 'name staffId').lean() : []
    ]);
    for (const s of staff) {
      for (const id of ids) {
        if (s.staffId && (id === s.staffId || (/^\d+$/.test(id) && s.staffId === `EMP-${id}`))) names.set(id, s.name);
      }
    }
    for (const a of admins) if (a.name) names.set(a.username, a.name);
  } catch (e) { console.error('activity names:', e.message); }
  for (const r of rows) {
    r.who = r.portal === 'super-admin' ? 'Super Admin' : names.get(r.who) || r.who;
    if (r.what) r.what = r.what.replace(/^([a-z][\w\-\/]*):/i, (m, path) => {
      const area = AREAS.find(([re]) => re.test(path));
      return area ? `${area[1]}:` : m;
    });
  }
}

async function report(req, res) {
  try {
    const q = req.query.date;
    const day = /^\d{4}-\d{2}-\d{2}$/.test(q) && !Number.isNaN(Date.parse(q)) ? q : today();
    const since = new Date(day + 'T00:00:00+06:00'), until = new Date(+since + 864e5);
    const [seen, all] = await Promise.all([
      Seen.find({ day }).lean(),
      Log.find({ at: { $gte: since, $lt: until } }).sort({ at: -1 }).limit(5000).lean()
    ]);
    // ভুল পাসওয়ার্ডের চেষ্টায় যা টাইপ করা হয়েছিল তা-ই থাকে
    await readable([...all.filter(l => l.ok), ...seen]);
    // প্রতিজনের দিনের সারাংশ: প্রথম ও শেষ কাজ, লগইন, পরিবর্তন, এখন সক্রিয় কি না
    const map = new Map();
    const person = (who, portal) => {
      const key = `${portal}|${who}`;
      if (!map.has(key)) map.set(key, { who, portal, first: null, last: null, logins: 0, changes: 0, online: false });
      return map.get(key);
    };
    const touch = (p, at) => {
      if (!at) return;
      if (!p.first || at < p.first) p.first = at;
      if (!p.last || at > p.last) p.last = at;
    };
    for (const l of all) {
      if (!l.ok) continue;
      const p = person(l.who, l.portal);
      touch(p, l.at);
      p[l.kind === 'login' ? 'logins' : 'changes']++;
    }
    for (const s of seen) {
      const p = person(s.who, s.portal);
      touch(p, s.firstAt); touch(p, s.lastAt);
      p.online = Date.now() - new Date(s.lastAt) < 5 * 60 * 1000;
    }
    const people = [...map.values()].sort((a, b) => b.online - a.online || b.last - a.last);
    const count = f => all.filter(f).length;
    res.json({
      day, people,
      logins: count(l => l.kind === 'login' && l.ok), failed: count(l => l.kind === 'login' && !l.ok), changes: count(l => l.kind === 'change'),
      logs: all.filter(l => !req.query.portal || l.portal === req.query.portal)
    });
  } catch (e) {
    res.status(500).json({ error: 'কার্যকলাপ আনা যায়নি।' });
  }
}

module.exports = { track, report };
