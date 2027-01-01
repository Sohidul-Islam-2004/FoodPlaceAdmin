// বিল খোঁজার index। আগে backup নিন।
//   node scripts/create-indexes.js         (শুধু দেখায়)
//   node scripts/create-indexes.js --yes   (বানায়; কোনো ডকুমেন্ট বদলায় না)
require('dotenv').config();
const mongoose = require('mongoose');

const INDEXES = [
  [{ status: 1 }, { name: 'open_bills', partialFilterExpression: { status: 'open' } }], // কিচেন টিকেট: প্রতি ২০ সেকেন্ডে
  [{ held: 1, createdAt: -1 }, { name: 'held_bills', partialFilterExpression: { held: true } }], // "সরানো" তালিকা
  [{ section: 1, createdAt: -1 }, { name: 'section_date' }], // এক বিভাগের তারিখ অনুযায়ী বিল
  [{ day: 1, no: 1 }, { name: 'bill_day_no_unique', unique: true, partialFilterExpression: { day: { $type: 'string' } } }] // বিল নম্বর প্রতিদিন ১ থেকে
];

// "সব বিক্রি" পাতার অন্য দুই তালিকা
const OTHER_INDEXES = {
  removeditems: [[{ voidedAt: 1, createdAt: -1 }, { name: 'removed_recent' }]],
  deletelogs: [[{ at: -1 }, { name: 'delete_log_recent' }]]
};

async function createIndexes(conn, apply) {
  const db = conn.useDb(process.env.MENU_DB_NAME || 'FoodPlace').db;
  const bills = db.collection('bills');
  const dup = await bills.aggregate([{ $match: { day: { $type: 'string' } } }, { $group: { _id: { day: '$day', no: '$no' }, n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }, { $limit: 20 }]).toArray();
  const done = [];
  if (apply) await bills.dropIndex('bill_no_unique').catch(() => {}); // পুরনো index থাকলে প্রতিদিনের #১ আটকাত
  for (const [key, options] of INDEXES) {
    if (options.unique && dup.length) { console.warn('একই বিল নম্বর একাধিকবার আছে, unique index বাদ:', dup.map(d => d._id.day + ' #' + d._id.no).join(', ')); continue; }
    if (apply) await bills.createIndex(key, options);
    done.push(options.name);
  }
  for (const [collection, indexes] of Object.entries(OTHER_INDEXES)) {
    for (const [key, options] of indexes) {
      if (apply) await db.collection(collection).createIndex(key, options);
      done.push(options.name);
    }
  }
  return done;
}

module.exports = { createIndexes };
if (require.main === module) {
  (async () => {
    const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
    if (!uri) throw new Error('MONGO_URI দিন');
    const conn = await mongoose.createConnection(uri).asPromise();
    const apply = process.argv.includes('--yes');
    try { console.log(apply ? 'বানানো হলো:' : 'বানানো হবে (--yes দিলে):', await createIndexes(conn, apply)); } finally { await conn.close(); }
  })().catch(e => { console.error(e.message); process.exitCode = 1; });
}
