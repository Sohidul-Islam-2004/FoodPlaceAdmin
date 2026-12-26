// ইনভেন্টরির সব স্টক হিসাব মোছে (সব স্ট্যান্ড + মূল ভাণ্ডার)। আগে backup ফাইল বানায়।
// আইটেমের নাম, একক, ভাগ আর ক্রম থাকে। ব্যালেন্স শিট, দৈনিক হিসাব, স্টাফ, ক্যাশিয়ার ছোঁয়া হয় না।
// দেখতে:            node scripts/clear-inventory.js
// মুছতে:            node scripts/clear-inventory.js --yes
// দর রেখে মুছতে:    node scripts/clear-inventory.js --yes --keep-rate
require('dotenv').config();
require('./lib/use-public-dns');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

(async () => {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!uri) throw new Error('.env-এ MONGO_URI নেই');
  await mongoose.connect(uri);
  const db = mongoose.connection.db, names = ['categorystocks', 'mainentries', 'sectionlogs'], backup = {};
  for (const n of names) backup[n] = await db.collection(n).find().toArray();
  console.log('ডাটাবেস:', db.databaseName);
  for (const n of names) console.log(`${n}: ${backup[n].length}টি`);
  if (!process.argv.includes('--yes')) return console.log('কিছু মোছা হয়নি। মুছতে --yes দিন।');
  const backupDirectory = 'backups';
  fs.mkdirSync(backupDirectory, { recursive: true });
  const file = path.join(backupDirectory, `inventory-backup-${Date.now()}.json`);
  fs.writeFileSync(file, mongoose.mongo.BSON.EJSON.stringify(backup, null, 2, { relaxed: false }), { flag: 'wx' });
  console.log('backup:', file);
  // প্রতিটি স্ট্যান্ডের প্রতিটি আইটেমের সবশেষ দর
  const rates = new Map();
  if (process.argv.includes('--keep-rate'))
    for (const r of [...backup.categorystocks].sort((a, b) => a.date.localeCompare(b.date)))
      if (r.rate != null) rates.set(`${r.section}|${r.item}`, { section: r.section, item: r.item, date: r.date, rate: r.rate });
  for (const n of names) await db.collection(n).deleteMany({ _id: { $in: backup[n].map(d => d._id) } });
  if (rates.size) await db.collection('categorystocks').insertMany([...rates.values()]);
  console.log(`মোছা শেষ।${rates.size ? ` ${rates.size}টি দর রাখা হয়েছে।` : ''}`);
})().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
