const dns = require('dns');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { Admin } = require('./schema');

const SYSTEM_DNS = dns.getServers();

async function seedAdmin() {
  if (await Admin.countDocuments()) return;

  await Admin.create({
    username: process.env.ADMIN_USER || 'admin',
    password: await bcrypt.hash(process.env.ADMIN_PASS || 'admin123', 10)
  });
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
