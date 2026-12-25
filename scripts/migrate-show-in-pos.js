// দেখতে (কিছু বদলায় না):  node scripts/migrate-show-in-pos.js
// বদলাতে:                 node scripts/migrate-show-in-pos.js --apply   (আগে backup নিন)
require('dotenv').config();
require('./lib/use-public-dns');
const mongoose = require('mongoose');
const { Staff } = require('../src/config/schema');
const { planShowInPos, applyShowInPos } = require('../src/config/show-in-pos');

(async () => {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!uri) throw new Error('.env-এ MONGO_URI নেই');
  await mongoose.connect(uri, { autoIndex: false, autoCreate: false });
  console.log('ডাটাবেস:', mongoose.connection.name);
  const plan = await planShowInPos(Staff);
  console.table(plan.map(({ _id, ...row }) => row));
  console.log(`show_in_pos ঘর নেই: ${plan.length} জন`);
  if (!process.argv.includes('--apply')) return console.log('Dry run: কিছু বদলানো হয়নি।');
  console.log(`বদলানো হয়েছে: ${await applyShowInPos(Staff, plan)} জন`);
})().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
