// ব্যাকআপ যাচাই ও ফেরত আনা।
//   node scripts/restore.js <ফাইল> --verify            (শুধু ফাইল যাচাই)
//   RESTORE_MONGO_URI=... node scripts/restore.js <ফাইল> [--suffix=_test]
// কখনো কিছু মোছে বা ওভাররাইট করে না: গন্তব্যের collection ফাঁকা না হলে থেমে যায়।
require('dotenv').config();
require('./lib/use-public-dns');
const mongoose = require('mongoose');
const format = require('./lib/backup-format');
const { EJSON } = mongoose.mongo.BSON;

async function verify(file) {
  const counts = {}, targets = [];
  let current, end;
  await format.read(file, line => {
    if (line.startsWith('{"t":"doc"')) return void counts[current]++;
    const row = JSON.parse(line);
    if (row.t === 'col') { current = `${row.db}.${row.name}`; counts[current] = 0; targets.push([row.db, row.name]); }
    if (row.t === 'end') end = row.counts;
  });
  if (!end) throw new Error('ব্যাকআপ ফাইলের শেষ অংশ নেই');
  for (const [key, n] of Object.entries(end)) if (counts[key] !== n) throw new Error(`${key}: ${n}টি থাকার কথা, আছে ${counts[key]}টি`);
  return { counts, targets };
}

async function restore(file, uri, suffix = '') {
  const { counts, targets } = await verify(file); // লেখার আগে পুরো ফাইল যাচাই
  const conn = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 15000 }).asPromise();
  try {
    const target = (db, name) => conn.useDb(db + suffix, { useCache: true }).db.collection(name);
    for (const [db, name] of targets)
      if (await target(db, name).estimatedDocumentCount()) throw new Error(`${db + suffix}.${name} ফাঁকা নয় — কিছু লেখা হয়নি`);
    let col, batch = [];
    const flush = async () => { if (batch.length) await col.insertMany(batch); batch = []; };
    await format.read(file, async line => {
      const row = EJSON.parse(line, { relaxed: false });
      if (row.t === 'doc') { batch.push(row.d); if (batch.length >= 500) await flush(); return; }
      await flush();
      if (row.t !== 'col') return;
      col = target(row.db, row.name);
      await col.db.createCollection(row.name).catch(e => { if (e.code !== 48) throw e; });
      for (const { v, ns, key, ...options } of EJSON.parse(EJSON.stringify(row.indexes)))
        if (options.name !== '_id_') await col.createIndex(key, options);
    });
    await flush();
    for (const [db, name] of targets) {
      const n = await target(db, name).countDocuments();
      if (n !== counts[`${db}.${name}`]) throw new Error(`${db}.${name}: ফেরত এসেছে ${n}, থাকার কথা ${counts[`${db}.${name}`]}`);
    }
    return counts;
  } finally {
    await conn.close();
  }
}

module.exports = { verify, restore };
if (require.main === module) {
  const [file, ...flags] = process.argv.slice(2);
  const suffix = (flags.find(f => f.startsWith('--suffix=')) || '').slice(9);
  const uri = process.env.RESTORE_MONGO_URI;
  (async () => {
    if (!file) throw new Error('ব্যাকআপ ফাইল দিন');
    if (flags.includes('--verify')) return console.table((await verify(file)).counts);
    if (!uri) throw new Error('RESTORE_MONGO_URI দিন (আলাদা test database)');
    if (!suffix && uri === (process.env.MONGO_URI || process.env.MONGODB_URI)) throw new Error('আসল ডাটাবেসে restore করা যাবে না');
    console.table(await restore(file, uri, suffix));
    console.log('restore সফল, সব collection-এর সংখ্যা মিলেছে।');
  })().catch(e => { console.error('ব্যর্থ:', e.message); process.exitCode = 1; });
}
