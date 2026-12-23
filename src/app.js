const express = require('express');
const helmet = require('helmet');
const path = require('path');

const managerRoutes = require('./modules/manager/manager.routes');
const superAdminRoutes = require('./modules/super-admin/super-admin.routes');
const cashierRoutes = require('./modules/cashier/cashier.routes');
const staffRoutes = require('./modules/staff/staff.routes');
const verifyRoutes = require('./modules/verify/verify.routes');

const app = express();
const publicDirectory = path.join(__dirname, '..', 'public');

app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use((req, res, next) => {
  if (req.path === '/manifest.json' || req.path === '/sw.js') {
    res.setHeader('Cache-Control', 'no-cache');
  }
  next();
});
app.use(express.static(publicDirectory));

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.use(require('./modules/activity/activity').track);
app.use('/manager', managerRoutes);
app.use('/super-admin', superAdminRoutes);
app.use('/staff', staffRoutes);
app.use('/cashier', cashierRoutes);
app.use('/v', verifyRoutes); // আইডি কার্ডের QR যাচাই (পাবলিক)

module.exports = app;
