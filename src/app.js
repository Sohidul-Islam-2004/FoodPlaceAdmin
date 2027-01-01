const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const path = require('path');
const mongoose = require('mongoose');

const managerRoutes = require('./modules/manager/manager.routes');
const superAdminRoutes = require('./modules/super-admin/super-admin.routes');
const cashierRoutes = require('./modules/cashier/cashier.routes');
const staffRoutes = require('./modules/staff/staff.routes');
const verifyRoutes = require('./modules/verify/verify.routes');

const app = express();
const publicDirectory = path.join(__dirname, '..', 'public');

app.set('trust proxy', 1);
app.use(compression()); // ফাইল ও API উত্তর ছোট করে পাঠায়
app.use(helmet({ contentSecurityPolicy: false }));
// inline script/onclick চালু রেখেই যেটুকু নিরাপদে বন্ধ করা যায়
app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy', "object-src 'none'; base-uri 'self'; frame-ancestors 'self'");
  next();
});
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use((req, res, next) => {
  if (req.path === '/manifest.json' || req.path === '/sw.js') {
    res.setHeader('Cache-Control', 'no-cache');
  }
  next();
});
app.use(express.static(publicDirectory));

// /health ও /health/live: প্রসেস চালু আছে কি না (Cron ও Render এটিই ডাকে; ডাটাবেসে যায় না)
app.get(['/health', '/health/live'], (req, res) => {
  res.set('Cache-Control', 'no-store').status(200).json({ status: 'ok' });
});
// /health/ready: ডাটাবেস সংযোগ আছে কি না (সংযোগের অবস্থা দেখে, কোনো query চালায় না)
app.get('/health/ready', (req, res) => {
  const ready = !app.locals.closing && mongoose.connection.readyState === 1;
  res.set('Cache-Control', 'no-store').status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'not-ready' });
});

// ডাটাবেস না থাকলে সেভ অনুরোধ ঝুলিয়ে না রেখে সঙ্গে সঙ্গে স্পষ্ট ব্যর্থতা
app.use(['/cashier/api', '/manager/api'], (req, res, next) => (mongoose.connection.readyState === 1 ? next()
  : res.status(503).json({ error: 'ডাটাবেসের সঙ্গে সংযোগ নেই — কিছু সেভ হয়নি। কিছুক্ষণ পর আবার চেষ্টা করুন।' })));

app.use(require('./modules/activity/activity').track);
app.use('/manager', managerRoutes);
app.use('/super-admin', superAdminRoutes);
app.use('/staff', staffRoutes);
app.use('/cashier', cashierRoutes);
app.use('/v', verifyRoutes); // আইডি কার্ডের QR যাচাই (পাবলিক)

// অপ্রত্যাশিত ত্রুটি (ভাঙা JSON ইত্যাদি): stack trace বাইরে যায় না
app.use((error, req, res, next) => {
  const status = error.status || error.statusCode || 500;
  if (status >= 500) console.error(error);
  if (res.headersSent) return next(error);
  res.status(status).json({ error: status < 500 ? 'অনুরোধটি সঠিক নয়।' : 'সার্ভার সমস্যা।' });
});

module.exports = app;
