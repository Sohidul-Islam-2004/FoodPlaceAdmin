// মূল ভাণ্ডারের পুরনো ক্রয় ও দেওয়া/ফেরতের হিসাব মোছে। আগে backup ফাইল বানায়।
// দেখতে:  node scripts/flush-mainstock.js
// মুছতে:  node scripts/flush-mainstock.js --yes
// আইটেমের নাম (mainitems) মোছা হয় না: স্ট্যান্ডের কিছু পুরনো সারি সেখান থেকে নাম পায়।
require('dotenv').config();
require('./lib/use-public-dns');
const fs = require('fs');
const mongoose = require('mongoose');

(async () => {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!uri) throw new Error('.env-এ MONGO_URI নেই');
  await mongoose.connect(uri);
  const db = mongoose.connection.db, names = ['mainentries', 'sectionlogs'], backup = {};
  for (const n of names) backup[n] = await db.collection(n).find().toArray();
  console.log('ডাটাবেস:', db.databaseName);
  for (const n of names) console.log(`${n}: ${backup[n].length}টি`);
  if (!process.argv.includes('--yes')) return console.log('কিছু মোছা হয়নি। মুছতে --yes দিন।');
  const file = `mainstock-backup-${Date.now()}.json`;
  fs.writeFileSync(file, mongoose.mongo.BSON.EJSON.stringify(backup, null, 2, { relaxed: false }), { flag: 'wx' });
  console.log('backup:', file);
  for (const n of names) await db.collection(n).deleteMany({ _id: { $in: backup[n].map(d => d._id) } });
  console.log('মোছা শেষ।');
})().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
