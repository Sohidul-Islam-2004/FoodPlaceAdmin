const dns = require('dns');
const mongoose = require('mongoose');
const { Staff } = require('./schema');
const { countPending } = require('./show-in-pos');

const SYSTEM_DNS = dns.getServers();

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
      // ছোট pool: Free cluster-এর জন্য যথেষ্ট। সাড়া না পেলে অনুরোধ অনন্তকাল ঝুলে থাকে না
      await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000, maxPoolSize: 10, socketTimeoutMS: 45000, waitQueueTimeoutMS: 10000 });
      console.log('MongoDB connected');
      // শুধু পড়ে সতর্ক করে; ডেটা বদলায় না
      await countPending(Staff)
        .then(count => count && console.warn(`${count} জন কর্মীর show_in_pos ঘর নেই। দেখুন: node scripts/migrate-show-in-pos.js`))
        .catch(error => console.warn('show_in_pos যাচাই করা যায়নি:', error.message));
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



