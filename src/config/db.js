const dns = require('dns');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { Admin, Staff } = require('./schema');
const { isWaiterRole } = require('../utils/roles');

const SYSTEM_DNS = dns.getServers();

async function seedAdmin() {
  if (await Admin.countDocuments()) return;

  await Admin.create({
    username: process.env.ADMIN_USER || 'admin',
    password: await bcrypt.hash(process.env.ADMIN_PASS || 'admin123', 10)
  });
}

// একবারের মাইগ্রেশন: নতুন show_in_pos ঘর নেই এমন পুরনো কর্মীদের জন্য। আগে থেকে থাকা ওয়েটাররা true (যাতে ক্যাশিয়ারের তালিকা হঠাৎ ফাঁকা না হয়),
// বাকিরা false। এরপর ম্যানেজার যাদের বিলিংয়ে চান না (হেল্পার, গ্লাস বয়) তাদের ফর্ম থেকে বন্ধ করতে পারবেন।
async function migrateShowInPos() {
  const rows = await Staff.find({ show_in_pos: { $exists: false } }).select('role').lean();
  if (!rows.length) return;
  const waiterIds = rows.filter(row => isWaiterRole(row.role)).map(row => row._id);
  const otherIds = rows.filter(row => !isWaiterRole(row.role)).map(row => row._id);
  if (waiterIds.length) await Staff.updateMany({ _id: { $in: waiterIds } }, { $set: { show_in_pos: true } }, { timestamps: false });
  if (otherIds.length) await Staff.updateMany({ _id: { $in: otherIds } }, { $set: { show_in_pos: false } }, { timestamps: false });
  console.log(`show_in_pos মাইগ্রেশন: ${waiterIds.length} জন ওয়েটার true, ${otherIds.length} জন false`);
}

async function connectDb() {
  const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!mongoUri) {
    console.log('No MONGO_URI found in .env — starting server without DB connection');
    return;
  }

  const googleDns = ['8.8.8.8', '1.1.1.1'];
  for (let attempt = 1; ; attempt++) {
    try {
      if (SYSTEM_DNS.length) dns.setServers(attempt % 2 ? googleDns : SYSTEM_DNS);
      await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
      console.log('MongoDB connected');
      await seedAdmin();
      await migrateShowInPos().catch(error => console.error('show_in_pos মাইগ্রেশন হয়নি:', error.message));
      return;
    } catch (error) {
      const wait = Math.min(30000, attempt * 3000);
      console.warn(`MongoDB unavailable (${error.message}); retrying in ${wait / 1000}s (attempt #${attempt})`);
      await mongoose.disconnect().catch(() => {});
      await new Promise(resolve => setTimeout(resolve, wait));
    }
  }
}

module.exports = { connectDb };



