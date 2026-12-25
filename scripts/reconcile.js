// হিসাব মিলিয়ে দেখা (শুধু পড়ে, কিছু বদলায় না):  node scripts/reconcile.js
require('dotenv').config();
const mongoose = require('mongoose');

const r2 = n => Math.round((+n || 0) * 100) / 100;

async function reconcile(conn) {
  const db = conn.useDb(process.env.MENU_DB_NAME || 'FoodPlace').db;
  const issues = [], numbers = new Map(), recent = new Map();
  const totals = { bills: 0, voided: 0, open: 0, total: 0, actualSell: 0, bonus: 0, discount: 0 };
  const add = (kind, bill, detail) => issues.push({ kind, no: bill.no, id: String(bill._id), detail });
  for await (const b of db.collection('bills').find().sort({ createdAt: 1 })) {
    if (b.no != null) numbers.set(b.no, (numbers.get(b.no) || 0) + 1);
    if (b.status === 'open') { totals.open++; continue; }
    if (b.voidedAt) { totals.voided++; continue; }
    totals.bills++;
    totals.total = r2(totals.total + (b.total || 0));
    totals.actualSell = r2(totals.actualSell + (b.actualSell ?? b.total ?? 0));
    totals.bonus = r2(totals.bonus + (b.totalBonus || 0));
    totals.discount = r2(totals.discount + (b.discount?.amount || 0));
    const sum = r2((b.lines || []).reduce((a, l) => a + r2(l.price * l.qty), 0));
    const off = b.discount?.amount || 0;
    if (b.subtotal != null && Math.abs(sum - b.subtotal) > 0.009) add('SUBTOTAL', b, `লাইনের যোগ ${sum}, সেভ আছে ${b.subtotal}`);
    if (Math.abs(r2(sum - off) - (b.total || 0)) > 0.009) add('TOTAL', b, `হওয়ার কথা ${r2(sum - off)}, সেভ আছে ${b.total}`);
    if (b.actualSell != null && Math.abs(r2(Math.max(0, b.total - (b.totalBonus || 0))) - b.actualSell) > 0.009) add('ACTUAL_SELL', b, `total ${b.total} − bonus ${b.totalBonus} ≠ ${b.actualSell}`);
    // একই আইটেম, ওয়েটার, টেবিল ও মোট ২ মিনিটের মধ্যে: আগের নেটওয়ার্ক-retry থেকে দ্বিগুণ বিল হতে পারে (মানুষ দেখে ঠিক করবেন)
    const key = JSON.stringify([(b.lines || []).map(l => [l.name, l.price, l.qty, l.parcel]), b.waiters, b.tableNo, b.total, b.cashierId]);
    const prev = recent.get(key), at = new Date(b.createdAt).getTime();
    if (prev && at - prev.at < 2 * 60 * 1000) add('POSSIBLE_DUPLICATE', b, `বিল #${prev.no}-এর মতো, ${Math.round((at - prev.at) / 1000)} সেকেন্ড পরে`);
    recent.set(key, { at, no: b.no });
  }
  for (const [no, n] of numbers) if (n > 1) issues.push({ kind: 'DUPLICATE_NUMBER', no, detail: `${n}টি বিল` });
  const max = Math.max(0, ...numbers.keys());
  const missing = [];
  for (let i = 1; i <= max && missing.length < 100; i++) if (!numbers.has(i)) missing.push(i);
  const doubled = await conn.db.collection('mainentries').aggregate([
    { $group: { _id: { item: '$item', date: '$date' }, n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }]).toArray();
  for (const d of doubled) issues.push({ kind: 'MAINSTOCK_DOUBLE_PURCHASE', detail: `item ${d._id.item}, ${d._id.date}: ${d.n}টি` });
  return { totals, missingNumbers: missing, issues };
}

module.exports = { reconcile };
if (require.main === module) {
  (async () => {
    const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
    if (!uri) throw new Error('MONGO_URI দিন');
    const conn = await mongoose.createConnection(uri).asPromise();
    try { console.log(JSON.stringify(await reconcile(conn), null, 2)); } finally { await conn.close(); }
  })().catch(e => { console.error(e.message); process.exitCode = 1; });
}
