require('dotenv').config();

const express = require('express');
const path = require('path');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');

const { Admin, SiteTheme, DeptSetting, posSwitches } = require('../../config/schema');

const router = express.Router();
const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const rootAccount = () => {
  const username = String(process.env.ADMIN_USER || '').trim();
  const password = String(process.env.ADMIN_PASS || '');
  return username && password ? { username, password } : null;
};
const rootVersion = root => crypto.createHmac('sha256', SECRET)
  .update(root.username + '\0' + root.password)
  .digest('hex');
const safeEqualText = (a, b) => {
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
};
const fail = (res, status, message) => res.status(status).json({ error: message });
const wrap = f => (req, res) => f(req, res).catch(error => {
  if (error.code === 11000) return fail(res, 409, 'এই ইউজারনেমটি আগে থেকেই আছে');
  return fail(res, 400, error.message || 'অনুরোধটি সম্পন্ন করা যায়নি');
});

router.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
router.use('/api/login', rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 8,
  message: { error: 'অনেকবার চেষ্টা করা হয়েছে। ১৫ মিনিট পর আবার চেষ্টা করুন।' }
}));

router.post('/api/login', wrap(async (req, res) => {
  const root = rootAccount();
  if (!root) return fail(res, 503, 'সার্ভারে Super Admin-এর ADMIN_USER ও ADMIN_PASS সেট করা নেই');
  const username = String(req.body && req.body.username || '').trim();
  const password = String(req.body && req.body.password || '');
  if (!safeEqualText(username, root.username) || !safeEqualText(password, root.password))
    return fail(res, 401, 'ইউজারনেম অথবা পাসওয়ার্ড ভুল');

  const token = jwt.sign({ id: 'super-admin', su: true, sv: rootVersion(root) }, SECRET, { expiresIn: '12h' });
  return res.json({ token });
}));

const superAdminAuth = (req, res, next) => {
  let claims;
  try {
    claims = jwt.verify(String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''), SECRET);
  } catch {
    return fail(res, 401, 'Super Admin হিসেবে আবার প্রবেশ করুন');
  }
  const root = rootAccount();
  if (!root || claims.su !== true || claims.id !== 'super-admin' || claims.sv !== rootVersion(root))
    return fail(res, 401, 'Super Admin হিসেবে আবার প্রবেশ করুন');
  req.superAdmin = claims;
  next();
};

router.get('/api/session', superAdminAuth, (req, res) => res.json({ authenticated: true }));

router.get('/api/activity', superAdminAuth, require('../activity/activity').report);

router.get('/api/storage', superAdminAuth, wrap(async (req, res) => {
  if (mongoose.connection.readyState !== 1) return fail(res, 503, 'ডাটাবেসের সঙ্গে সংযোগ হয়নি।');
  res.json(await require('../../utils/storage').storageReport());
}));

// ---- টেস্টিং-এর বিল মোছা (শুধু Super Admin, আবার পাসওয়ার্ড দিয়ে) ----
// মোছার আগে সব রেকর্ড deleted_bills / deleted_removeditems-এ কপি থাকে
const { dayStart } = require('../../utils/bizDay');
const SALES = ['bills', 'removeditems'];
const salesDb = () => {
  if (mongoose.connection.readyState !== 1) throw new Error('ডাটাবেসের সঙ্গে সংযোগ হয়নি।');
  return mongoose.connection.useDb(process.env.MENU_DB_NAME || 'FoodPlace', { useCache: true }).db;
};
const salesFilter = date => { // খালি = সব; নইলে ওই দিন (বাংলাদেশ সময় রাত ৩টা থেকে পরের রাত ৩টা)
  if (!date) return {};
  const from = dayStart(date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date)) || Number.isNaN(+from)) throw new Error('তারিখ সঠিক নয়');
  return { createdAt: { $gte: from, $lt: new Date(+from + 864e5) } };
};

router.get('/api/sales', superAdminAuth, wrap(async (req, res) => {
  const db = salesDb(), filter = salesFilter(req.query.date);
  const [bills, removed] = await Promise.all(SALES.map(n => db.collection(n).countDocuments(filter)));
  res.json({ bills, removed });
}));

const clearLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 8, message: { error: 'অনেকবার চেষ্টা করা হয়েছে। ১৫ মিনিট পর আবার চেষ্টা করুন।' } });
router.post('/api/sales/clear', clearLimit, superAdminAuth, wrap(async (req, res) => {
  const { date = '', all = false, password = '' } = req.body || {};
  // তারিখ খালি থাকলে সব মোছা হবে, তাই আলাদা করে all চাওয়া হয়
  if (!date && all !== true) throw new Error('তারিখ বাছুন, অথবা “সব দিনের” বাছুন');
  if (!safeEqualText(String(password), rootAccount().password)) throw new Error('পাসওয়ার্ড ভুল');
  const db = salesDb(), filter = salesFilter(date), deleted = {};
  for (const name of SALES) {
    const docs = await db.collection(name).find(filter).toArray();
    if (docs.length) {
      await db.collection('deleted_' + name).bulkWrite(docs.map(d => ({ replaceOne: { filter: { _id: d._id }, replacement: d, upsert: true } })));
      await db.collection(name).deleteMany({ _id: { $in: docs.map(d => d._id) } });
    }
    deleted[name] = docs.length;
  }
  // কোনো বিল না থাকলে বিল নম্বর আবার ১ থেকে
  if (!await db.collection('bills').countDocuments()) await db.collection('counters').deleteMany({ _id: /^bill(:|$)/ });
  res.json({ bills: deleted.bills, removed: deleted.removeditems });
}));

// ---- বাংলা বিভাগ চালু/বন্ধ ----
router.get('/api/departments', superAdminAuth, wrap(async (req, res) => {
  salesDb(); // সংযোগ না থাকলে এখানেই থামে
  res.json(await posSwitches());
}));

// যে সুইচটি পাঠানো হয় শুধু সেটিই বদলায়
router.put('/api/departments', superAdminAuth, wrap(async (req, res) => {
  const db = salesDb(), set = {};
  for (const key of ['banglaOn', 'kotOn', 'printOn', 'dailyOn']) if (typeof req.body?.[key] === 'boolean') set[key] = req.body[key];
  if (!Object.keys(set).length) return fail(res, 400, 'কোন সুইচ বদলাবেন তা পাওয়া যায়নি');
  if (set.banglaOn === false) {
    // চলমান বাংলা বিল থাকলে বন্ধ করলে সেগুলো পর্দা থেকে হারিয়ে যেত
    const open = await db.collection('bills').countDocuments({ status: 'open', voidedAt: null, section: { $ne: 'chinese' } });
    if (open) return fail(res, 409, `বাংলায় ${open.toLocaleString('bn-BD')}টি চলমান বিল আছে। ক্যাশিয়ার আগে সেগুলো সেভ করুন, তারপর বন্ধ করুন।`);
  }
  await DeptSetting.updateOne({ _id: 'global' }, { $set: set }, { upsert: true });
  res.json(await posSwitches());
}));

router.use('/api/admins', superAdminAuth, (req, res, next) => {
  if (mongoose.connection.readyState !== 1)
    return fail(res, 503, 'ডাটাবেসের সঙ্গে সংযোগ হয়নি। কিছুক্ষণ পর আবার চেষ্টা করুন।');
  next();
});

const photoUrl = b => b ? 'data:image/jpeg;base64,' + Buffer.from(b.buffer || b).toString('base64') : '';
const cleanPhoto = v => {
  const b = Buffer.from(String(v || ''), 'base64');
  if (b[0] !== 0xFF || b[1] !== 0xD8 || b[2] !== 0xFF) throw new Error('ছবিটি সঠিক নয়');
  if (b.length > 100 * 1024) throw new Error('ছবি অনেক বড়, ছোট ছবি দিন');
  return b;
};
const adminView = admin => ({
  photo: photoUrl(admin.photo) || undefined,
  perm: admin.perm || null,
  id: admin._id,
  name: admin.name || admin.username,
  username: admin.username,
  active: admin.active === true,
  createdAt: admin.createdAt
});
const cleanName = value => {
  const name = String(value || '').trim();
  if (name.length < 2 || name.length > 60) throw new Error('নাম ২ থেকে ৬০ অক্ষরের মধ্যে লিখুন');
  return name;
};
const cleanUsername = value => {
  const username = String(value || '').trim();
  if (username.length < 3 || username.length > 40) throw new Error('ইউজারনেম ৩ থেকে ৪০ অক্ষরের মধ্যে লিখুন');
  return username;
};
const cleanPassword = value => {
  const password = String(value || '');
  if (password.length < 12) throw new Error('পাসওয়ার্ড কমপক্ষে ১২ অক্ষরের হতে হবে');
  if (Buffer.byteLength(password, 'utf8') > 72) throw new Error('পাসওয়ার্ড ৭২ বাইটের বেশি হতে পারবে না');
  return password;
};
const adminId = req => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new Error('অ্যাডমিন অ্যাকাউন্ট পাওয়া যায়নি');
  return req.params.id;
};
const MANAGER_MODULES = ['staff', 'att', 'pay', 'logins', 'acct', 'menu', 'inventory', 'mainstock'];
const defaultManagerPermissions = () => ({
  on: true,
  ...Object.fromEntries(MANAGER_MODULES.map(module => [module, 'edit']))
});
const DEFAULT_THEME = {
  name: 'Food Place',
  accent: '#a26f21',
  canvas: '#fbf8f3',
  surface: '#ffffff',
  text: '#1f1c1d',
  sidebar: '#242122',
  radius: 16
};
const themeView = theme => Object.fromEntries(Object.keys(DEFAULT_THEME).map(key => [
  key,
  theme && theme[key] !== undefined ? theme[key] : DEFAULT_THEME[key]
]));
const relativeLuminance = color => {
  const rgb = color.slice(1).match(/.{2}/g).map(part => parseInt(part, 16) / 255)
    .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
  return .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
};
const contrastRatio = (a, b) => {
  const [light, dark] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (light + .05) / (dark + .05);
};
const cleanTheme = body => {
  const theme = {};
  const name = String(body.name || '').trim();
  if (!name || name.length > 40) throw new Error('থিমের নাম ১ থেকে ৪০ অক্ষরের মধ্যে লিখুন');
  theme.name = name;
  for (const key of ['accent', 'canvas', 'surface', 'text', 'sidebar']) {
    const color = String(body[key] || '').trim();
    if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error('থিমের রঙ সঠিক নয়');
    theme[key] = color.toLowerCase();
  }
  const radius = Number(body.radius);
  if (!Number.isInteger(radius) || radius < 10 || radius > 24)
    throw new Error('কোণের গোলাকার মাপ ১০ থেকে ২৪-এর মধ্যে দিন');
  theme.radius = radius;
  if (contrastRatio(theme.text, theme.surface) < 4.5 || contrastRatio(theme.text, theme.canvas) < 4.5)
    throw new Error('লেখার রঙটি ব্যাকগ্রাউন্ডের তুলনায় আরও গাঢ় বা উজ্জ্বল করুন');
  if (contrastRatio(theme.accent, theme.surface) < 3)
    throw new Error('প্রধান রঙটি সাদা প্যানেলে স্পষ্ট দেখা যায় এমন রঙ বাছুন');
  return theme;
};

router.get('/api/theme', wrap(async (req, res) => {
  if (mongoose.connection.readyState !== 1)
    return fail(res, 503, 'ডাটাবেসের সঙ্গে সংযোগ হয়নি। কিছুক্ষণ পর আবার চেষ্টা করুন।');
  const theme = await SiteTheme.findById('global-theme').lean();
  res.json({ theme: themeView(theme) });
}));

router.put('/api/theme', superAdminAuth, wrap(async (req, res) => {
  if (mongoose.connection.readyState !== 1)
    return fail(res, 503, 'ডাটাবেসের সঙ্গে সংযোগ হয়নি। কিছুক্ষণ পর আবার চেষ্টা করুন।');
  const theme = cleanTheme(req.body || {});
  const saved = await SiteTheme.findOneAndUpdate(
    { _id: 'global-theme' },
    { $set: theme },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  ).lean();
  res.json({ theme: themeView(saved) });
}));

router.get('/api/admins', wrap(async (req, res) => {
  const admins = await Admin.find({}, '+photo').sort({ createdAt: 1 }).lean();
  res.json(admins.map(adminView));
}));

router.post('/api/admins', wrap(async (req, res) => {
  const body = req.body || {};
  const name = cleanName(body.name);
  const username = cleanUsername(body.username);
  const password = cleanPassword(body.password);
  const photo = body.photo ? cleanPhoto(body.photo) : undefined;
  const admin = await Admin.create({
    photo,
    perm: { manager: defaultManagerPermissions() },
    name,
    username,
    password: await bcrypt.hash(password, 10),
    active: body.active !== false
  });
  res.status(201).json(adminView(admin));
}));

router.put('/api/admins/:id', wrap(async (req, res) => {
  const body = req.body || {};
  const set = {}, inc = {};
  if (body.name !== undefined) set.name = cleanName(body.name);
  if (body.username !== undefined) {
    set.username = cleanUsername(body.username);
    inc.ver = 1;
  }
  if (body.photo !== undefined) set.photo = body.photo ? cleanPhoto(body.photo) : null; // খালি = ছবি মুছুন
  if (body.active !== undefined) set.active = body.active === true;
  if (body.password !== undefined) {
    set.password = await bcrypt.hash(cleanPassword(body.password), 10);
    inc.ver = 1;
  }
  if (!Object.keys(set).length) throw new Error('বদলানোর তথ্য দিন');

  const admin = await Admin.findByIdAndUpdate(
    adminId(req),
    { $set: set, ...(Object.keys(inc).length ? { $inc: inc } : {}) },
    { new: true, runValidators: true, projection: '+photo' }
  );
  if (!admin) throw new Error('অ্যাডমিন অ্যাকাউন্ট পাওয়া যায়নি');
  res.json(adminView(admin));
}));

router.put('/api/admins/:id/perm', wrap(async (req, res) => {
  const { manager: m = {} } = req.body || {};
  const manager = { on: m.on === true };
  MANAGER_MODULES.forEach(k => { manager[k] = ['view', 'edit'].includes(m[k]) ? m[k] : 'none'; });
  const admin = await Admin.findByIdAndUpdate(adminId(req), { $set: { 'perm.manager': manager } }, { new: true, projection: '+photo' });
  if (!admin) throw new Error('অ্যাডমিন অ্যাকাউন্ট পাওয়া যায়নি');
  res.json(adminView(admin));
}));

router.delete('/api/admins/:id', wrap(async (req, res) => {
  const admin = await Admin.findByIdAndDelete(adminId(req));
  if (!admin) throw new Error('অ্যাডমিন অ্যাকাউন্ট পাওয়া যায়নি');
  res.json({ ok: true });
}));

router.use(express.static(path.join(__dirname, '../../../public/views/super-admin')));

module.exports = router;
