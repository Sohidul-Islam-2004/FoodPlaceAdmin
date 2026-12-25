// পুরো ডাটাবেসের এনক্রিপ্টেড ব্যাকআপ (শুধু পড়ে, কিছু বদলায় না)।
//   BACKUP_PASSPHRASE=... node scripts/backup.js [ফোল্ডার]
// উৎস: BACKUP_MONGO_URI, না থাকলে MONGO_URI
require('dotenv').config();
require('./lib/use-public-dns');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const format = require('./lib/backup-format');
const { EJSON } = mongoose.mongo.BSON;

async function backup(uri, dir = 'backups') {
  const conn = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 15000 }).asPromise();
  try {
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `foodplace-${new Date().toISOString().replace(/[:.]/g, '-')}.fpbk`);
    const names = [...new Set([conn.name, process.env.MENU_DB_NAME || 'FoodPlace'])];
    const counts = {};
    async function* lines() {
      for (const dbName of names) {
        const db = conn.useDb(dbName).db;
        const collections = (await db.listCollections({}, { nameOnly: false }).toArray())
          .filter(c => c.type === 'collection' && !c.name.startsWith('system.'));
        for (const { name } of collections) {
          const indexes = await db.collection(name).indexes();
          yield EJSON.stringify({ t: 'col', db: dbName, name, indexes }, { relaxed: false }) + '\n';
          let n = 0;
          for await (const d of db.collection(name).find({}, { promoteValues: false })) {
            n++;
            yield EJSON.stringify({ t: 'doc', d }, { relaxed: false }) + '\n';
          }
          counts[`${dbName}.${name}`] = n;
        }
      }
      yield JSON.stringify({ t: 'end', counts }) + '\n';
    }
    await format.write(file, lines());
    if (!Object.values(counts).some(Boolean)) throw new Error('কোনো ডেটা পাওয়া যায়নি — URI ঠিক আছে কি না দেখুন');
    return { file, counts };
  } finally {
    await conn.close();
  }
}

module.exports = { backup };
if (require.main === module) {
  const uri = process.env.BACKUP_MONGO_URI || process.env.MONGO_URI || process.env.MONGODB_URI;
  (uri ? backup(uri, process.argv[2]) : Promise.reject(new Error('BACKUP_MONGO_URI বা MONGO_URI দিন')))
    .then(r => { console.log('ব্যাকআপ:', r.file); console.table(r.counts); })
    .catch(e => { console.error('ব্যাকআপ ব্যর্থ:', e.message); process.exitCode = 1; });
}
