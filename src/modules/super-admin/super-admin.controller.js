require('dotenv').config();

const express = require('express');
const path = require('path');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');

const { Admin, Staff, StaffLogin } = require('../../config/schema');
const { openPin, setPin } = require('../../utils/pin');
const { canBill } = require('../../utils/roles');
const inventory = require('../inventory/inventory');
const { AREAS, LEVELS, permsOf, staffPerms } = require('../../utils/perms');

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

router.use('/api/admins', superAdminAuth, (req, res, next) => {
  if (mongoose.connection.readyState !== 1)
    return fail(res, 503, 'ডাটাবেসের সঙ্গে সংযোগ হয়নি। কিছুক্ষণ পর আবার চেষ্টা করুন।');
  next();
});

const adminView = admin => ({
  id: admin._id,
  name: admin.name || admin.username,
  username: admin.username,
  active: admin.active === true,
  perms: permsOf(admin),
  areas: AREAS.map(({ key, label }) => ({ key, label })),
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

router.get('/api/admins', wrap(async (req, res) => {
  const admins = await Admin.find({}).sort({ createdAt: 1 }).lean();
  res.json(admins.map(adminView));
}));

router.post('/api/admins', wrap(async (req, res) => {
  const body = req.body || {};
  const name = cleanName(body.name);
  const username = cleanUsername(body.username);
  const password = cleanPassword(body.password);
  const admin = await Admin.create({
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
  if (body.active !== undefined) set.active = body.active === true;
  if (body.perm !== undefined) { // একটি বিভাগের অনুমতি
    const { area, level } = body.perm || {};
    if (!AREAS.some(a => a.key === area) || !LEVELS.includes(level)) throw new Error('অনুমতি সঠিক নয়');
    const current = await Admin.findById(adminId(req)).lean();
    if (!current) throw new Error('অ্যাডমিন অ্যাকাউন্ট পাওয়া যায়নি');
    set.perms = { ...permsOf(current), [area]: level };
  }
  if (body.password !== undefined) {
    set.password = await bcrypt.hash(cleanPassword(body.password), 10);
    inc.ver = 1;
  }
  if (!Object.keys(set).length) throw new Error('বদলানোর তথ্য দিন');

  const admin = await Admin.findByIdAndUpdate(
    adminId(req),
    { $set: set, ...(Object.keys(inc).length ? { $inc: inc } : {}) },
    { new: true, runValidators: true }
  );
  if (!admin) throw new Error('অ্যাডমিন অ্যাকাউন্ট পাওয়া যায়নি');
  res.json(adminView(admin));
}));

router.delete('/api/admins/:id', wrap(async (req, res) => {
  const admin = await Admin.findByIdAndDelete(adminId(req));
  if (!admin) throw new Error('অ্যাডমিন অ্যাকাউন্ট পাওয়া যায়নি');
  res.json({ ok: true });
}));

// ---------- স্টাফ অ্যাক্সেস (লগইন, PIN, ক্যাশিয়ার, ওয়েটার, ইনভেন্টরি, ভাণ্ডার, দোকান) ----------
router.use('/api/staff-access', superAdminAuth, (req, res, next) => {
  if (mongoose.connection.readyState !== 1)
    return fail(res, 503, 'ডাটাবেসের সঙ্গে সংযোগ হয়নি। কিছুক্ষণ পর আবার চেষ্টা করুন।');
  next();
});

router.get('/api/staff-access', wrap(async (req, res) => {
  const [staff, logins] = await Promise.all([
    Staff.find({ status: 'active' }).collation({ locale: 'en', numericOrdering: true }).sort('staffId').lean(),
    StaffLogin.find({}).lean()
  ]);
  const map = new Map(logins.map(l => [String(l.staff), l]));
  res.json({
    sections: inventory.sectionList(inventory.KEYS),
    areas: AREAS.map(({ key, label }) => ({ key, label })),
    staff: staff.map(st => {
      const l = map.get(String(st._id));
      return {
        id: st._id, staffId: st.staffId, name: st.name, role: st.role || '',
        pin: l ? openPin(l.pin) : null, enabled: !!(l && l.enabled),
        cashier: canBill(st), waiter: !!st.show_in_pos,
        perms: staffPerms(st), invAccess: st.invAccess || [], portalAccess: st.portalAccess || []
      };
    })
  });
}));

router.put('/api/staff-access/:id', wrap(async (req, res) => {
  const id = req.params.id, body = req.body || {};
  if (!mongoose.isValidObjectId(id) || !(await Staff.exists({ _id: id }))) throw new Error('কর্মী পাওয়া যায়নি');
  const set = {};
  if (typeof body.cashier === 'boolean') set.cashierAccess = body.cashier;
  if (typeof body.waiter === 'boolean') set.show_in_pos = body.waiter;
  if (Array.isArray(body.invAccess)) set.invAccess = inventory.allowed(body.invAccess);
  if (Array.isArray(body.portalAccess)) set.portalAccess = ['mainstock', 'shop'].filter(k => body.portalAccess.includes(k));
  if (body.perm !== undefined) {
    const { area, level } = body.perm || {};
    if (!AREAS.some(a => a.key === area) || !LEVELS.includes(level)) throw new Error('অনুমতি সঠিক নয়');
    set.adminPerms = { ...staffPerms(await Staff.findById(id).lean()), [area]: level };
  }
  if (Object.keys(set).length) await Staff.updateOne({ _id: id }, { $set: set });
  if (body.regenerate === true) await setPin(id); // PIN সবসময় নিজে থেকে তৈরি হয়
  else if (typeof body.enabled === 'boolean')
    await StaffLogin.updateOne({ staff: id }, { $set: { enabled: body.enabled, fails: 0, lockUntil: null }, $inc: { ver: 1 } });
  res.json({ ok: true });
}));

router.use(express.static(path.join(__dirname, '../../../public/views/super-admin')));

module.exports = router;
