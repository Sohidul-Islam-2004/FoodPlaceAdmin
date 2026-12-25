// Atlas Free-র সীমা: সব database মিলিয়ে ডেটা (uncompressed) + index = 512 MB
const mongoose = require('mongoose');

const LIMIT = 512 * 1024 * 1024;
const levelFor = percent => (percent >= 90 ? 'critical' : percent >= 80 ? 'high' : percent >= 70 ? 'warning' : 'ok');

async function storageReport() {
  const menuName = process.env.MENU_DB_NAME || 'FoodPlace';
  const dbs = [...new Set([mongoose.connection.name, menuName])];
  const databases = [];
  for (const name of dbs) {
    const s = await mongoose.connection.useDb(name, { useCache: true }).db.stats();
    databases.push({ name, documents: s.objects, dataBytes: s.dataSize, indexBytes: s.indexSize });
  }
  const usedBytes = databases.reduce((a, d) => a + d.dataBytes + d.indexBytes, 0);
  const percent = Math.round((usedBytes / LIMIT) * 1000) / 10;
  return { databases, usedBytes, limitBytes: LIMIT, percent, level: levelFor(percent) };
}

async function logStorage() {
  if (mongoose.connection.readyState !== 1) return;
  const r = await storageReport();
  if (r.level !== 'ok') console.warn(`MongoDB storage সতর্কতা (${r.level}): ${r.percent}% ব্যবহৃত`);
}

module.exports = { storageReport, logStorage, levelFor, LIMIT };
