const mongoose = require('mongoose');
const { KEYS, sectionList } = require('./sections');
const main = require('./mainstock');
const { withLock } = require('../../utils/tx');
const { GROUPS, guessGroup } = require('./groups');

// ইনভেন্টরি: ১০টি ক্যাটাগরি। প্রতিটিতে মূল ভাণ্ডারের আইটেম বেছে নেওয়া হয়,
// আর প্রতিদিনের জন্য শুধু দুটি সংখ্যা: কত দেওয়া হয়েছে, কত ফেরত আনা হয়েছে।
// দেওয়া → মূল ভাণ্ডারের খরচ বাড়ে; ফেরত → কমে (হিসাব mainstock.js-এ)।
const linkSchema = new mongoose.Schema({ section: String, item: Number, ord: Number, name: String, unit: String, group: String });
linkSchema.index({ section: 1, item: 1 }, { unique: true });
linkSchema.index({ section: 1, ord: 1, item: 1 });
const Link = mongoose.models.InventoryLink || mongoose.model('InventoryLink', linkSchema);
// ক্যাটাগরির নিজস্ব স্টক (মূল ভাণ্ডারের হিসাবের সাথে যুক্ত নয়)
const stockSchema = new mongoose.Schema({ section: String, item: Number, date: String, added: Number, left: Number, rate: Number });
stockSchema.index({ section: 1, item: 1, date: 1 }, { unique: true });
stockSchema.index({ section: 1, date: 1, item: 1 });
const Stock = mongoose.models.CategoryStock || mongoose.model('CategoryStock', stockSchema);
const round = n => Math.round(n * 1000) / 1000;
// স্ট্যান্ডের ভেতরের ভাগ (এই ক্রমেই দেখায়); কিছু বাছা না থাকলে মুদি মাল
const groupOf = g => (GROUPS.includes(g) ? g : GROUPS[0]);
// তারিখ অনুযায়ী সাজানো রেকর্ড থেকে ওই দিনের পূর্বের স্টক, নতুন, অবশিষ্ট, খরচ
function dayOf(records, date) {
  let bal = 0, rate = null, today = {};
  for (const r of records) {
    if (r.date > date) break;
    if (r.rate != null) rate = r.rate;
    if (r.date === date) { today = r; break; }
    bal = r.left ?? round(bal + (r.added || 0));
  }
  const total = round(bal + (today.added || 0));
  return { prev: bal, added: today.added ?? null, total, left: today.left ?? null, used: round(total - (today.left ?? total)), rate };
}
const Meta = mongoose.models.InventoryMeta || mongoose.model('InventoryMeta', new mongoose.Schema({ key: String }));
const Legacy = mongoose.models.InventoryItem || mongoose.model('InventoryItem', new mongoose.Schema({ section: String, id: Number, name: String }));

const num = v => {
  if (v === '' || v == null) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 1e9) throw new Error('সংখ্যা সঠিক নয়');
  return n;
};

// একবারই: পুরনো ইনভেন্টরির আইটেমের নামগুলো মূল ভাণ্ডারের আইটেম ও ক্যাটাগরির সারি হয়ে আসে (পুরনো দিনের স্টক সংখ্যা আর ব্যবহার হয় না)
let ready = null;
const ensureReady = () => ready || (ready = (async () => {
  if (!(await Meta.exists({ key: 'links-v1' }))) {
  const old = await Legacy.find({ section: { $in: ['main', ...KEYS] } }).sort('id').lean();
  for (const it of old) {
    const item = await main.ensureItem(it.name);
    if (item != null && KEYS.includes(it.section)) await Link.updateOne({ section: it.section, item }, { $setOnInsert: { ord: it.id } }, { upsert: true });
  }
  await Meta.create({ key: 'links-v1' });
  }
  await seedItems();
  await sortIntoGroups();
})().catch(e => { ready = null; throw e; }));

// একবারই: শিটের আইটেম স্ট্যান্ড অনুযায়ী শিটের ক্রমে যোগ হয় (একই নাম থাকলে দ্বিতীয়বার নয়)
async function seedItems() {
  if (await Meta.exists({ key: 'seed-v1' })) return;
  const names = new Map((await main.MItem.find().lean()).map(i => [i.id, i.name]));
  let next = Date.now();
  const ops = [];
  for (const [section, list] of Object.entries(require('./seed'))) {
    const links = await Link.find({ section }).lean();
    const have = new Map(links.map(l => [l.name || names.get(l.item), l.item]));
    for (const [ord, entry] of list.split('|').entries()) {
      const name = entry.replace('*', ''), unit = entry.endsWith('*') ? 'pcs' : 'kg';
      if (have.has(name)) ops.push({ updateOne: { filter: { section, item: have.get(name) }, update: { $set: { ord } } } });
      else ops.push({ insertOne: { document: { section, item: next++, ord, name, unit } } });
    }
  }
  await Link.bulkWrite(ops); // একবারে সব পাঠানো হয়, তাই দ্রুত
  await Meta.create({ key: 'seed-v1' });
}

// একবারই: আগের আইটেমগুলো নাম দেখে ভাগে বসে। শুধু group বদলায়, স্টকের হিসাব অক্ষত থাকে
async function sortIntoGroups() {
  if (await Meta.exists({ key: 'groups-v1' })) return;
  const names = new Map((await main.MItem.find().lean()).map(i => [i.id, i.name]));
  const ops = [];
  for (const l of await Link.find({}).lean()) {
    const group = guessGroup(l.name || names.get(l.item));
    if (group && group !== groupOf(l.group)) ops.push({ updateOne: { filter: { section: l.section, item: l.item }, update: { $set: { group } } } });
  }
  if (ops.length) await Link.bulkWrite(ops);
  await Meta.create({ key: 'groups-v1' });
}

const checkSection = section => { if (!KEYS.includes(section)) throw new Error('সেকশন সঠিক নয়'); };

// একই নামের আইটেমের দর সব স্ট্যান্ডে এক। গ্রাম আর কেজি একই জিনিস ধরা হয়, বাকি একক আলাদা
const sameName = n => String(n || '').normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');
const priceKey = (name, unit) => sameName(name) + '|' + (unit === 'gram' || unit === 'kg' ? 'weight' : unit);
const fine = n => Math.round(n * 1e6) / 1e6;
const toBase = (rate, unit) => (unit === 'gram' ? fine(rate * 1000) : rate); // কেজি প্রতি
const fromBase = (rate, unit) => (unit === 'gram' ? fine(rate / 1000) : rate);

// সব স্ট্যান্ডের আইটেম: কোন সারি কোন জিনিস ও কোন এককে
async function itemIndex(catalog) {
  const index = new Map();
  for (const l of await Link.find({}).lean()) {
    const src = l.name ? l : catalog.get(l.item);
    if (!src) continue;
    const unit = main.unitOf(src.unit);
    index.set(`${l.section}:${l.item}`, { section: l.section, item: l.item, unit, key: priceKey(src.name, unit) });
  }
  return index;
}

// ওই দিন পর্যন্ত প্রতিটি জিনিসের সবচেয়ে নতুন দর, যে স্ট্যান্ডেই লেখা হোক
async function sharedRates(date, catalog) {
  const [index, records] = await Promise.all([
    itemIndex(catalog),
    Stock.find({ date: { $lte: date }, rate: { $ne: null } }).sort({ date: 1 }).lean()
  ]);
  const rates = new Map();
  for (const r of records) {
    const it = index.get(`${r.section}:${r.item}`);
    if (it && r.rate != null) rates.set(it.key, { date: r.date, base: toBase(r.rate, it.unit) });
  }
  return rates;
}

async function read(date, section) {
  await ensureReady();
  checkSection(section);
  const [links, records, all] = await Promise.all([
    Link.find({ section }).sort({ ord: 1, item: 1 }).lean(),
    Stock.find({ section, date: { $lte: date } }).sort({ date: 1 }).lean(),
    main.MItem.find().lean()
  ]);
  const catalog = new Map(all.map(i => [i.id, i]));
  const recordsByItem = new Map();
  for (const record of records) {
    let itemRecords = recordsByItem.get(record.item);
    if (!itemRecords) recordsByItem.set(record.item, itemRecords = []);
    itemRecords.push(record);
  }
  const rank = x => GROUPS.indexOf(groupOf(x.l.group));
  const shared = await sharedRates(date, catalog);
  const rows = links.map(l => ({ l, src: l.name ? l : catalog.get(l.item) })).filter(x => x.src).sort((a, b) => rank(a) - rank(b)).map(({ l, src }, i) => {
    const unit = main.unitOf(src.unit), own = recordsByItem.get(l.item) || [];
    const day = dayOf(own, date);
    const ownDate = own.reduce((d, r) => (r.rate != null && r.date <= date ? r.date : d), '');
    const other = shared.get(priceKey(src.name, unit));
    if (other && other.date > ownDate) day.rate = fromBase(other.base, unit);
    return { id: l.item, no: i + 1, group: groupOf(l.group), name: src.name, unit, unitLabel: main.UNITS[unit], ...day };
  });
  return { date, section, rows };
}

// শুধু যে ঘরগুলো পাঠানো হয়েছে সেগুলোই বদলায়
async function save(date, body) {
  await ensureReady();
  const { section, id } = body;
  checkSection(section);
  if (date > main.today()) throw new Error('আজকের পরের তারিখে দেওয়া যাবে না');
  if (!Number.isSafeInteger(id) || !(await Link.exists({ section, item: id }))) throw new Error('আইটেম সঠিক নয়');
  const change = {};
  for (const f of ['added', 'left', 'rate']) if (body[f] !== undefined) change[f] = num(body[f]);
  if (!Object.keys(change).length) return;
  // যাচাই আর লেখার মাঝে অন্য কেউ একই আইটেম বদলাতে না পারে
  await withLock(`stock:${section}:${id}`, () => saveStock(date, section, id, change));
  if (change.rate !== undefined) await shareRate(date, section, id, change.rate);
}

// এক স্ট্যান্ডে দর লিখলে বাকি সব স্ট্যান্ডের একই আইটেমে ওই দিনের দর বসে (শুধু দর, স্টক বদলায় না)
async function shareRate(date, section, id, rate) {
  const index = await itemIndex(new Map((await main.MItem.find().lean()).map(i => [i.id, i])));
  const source = index.get(`${section}:${id}`);
  if (!source) return;
  for (const it of index.values()) {
    if (it.key !== source.key || (it.section === section && it.item === id)) continue;
    const value = rate == null ? null : fromBase(toBase(rate, source.unit), it.unit);
    await withLock(`stock:${it.section}:${it.item}`, () => Stock.updateOne(
      { section: it.section, item: it.item, date }, { $set: { rate: value } }, { upsert: value != null }));
  }
}

async function saveStock(date, section, id, change) {
  const records = await Stock.find({ section, item: id }).sort({ date: 1 }).lean();
  const old = records.find(r => r.date === date);
  const next = [...records.filter(r => r.date !== date), { ...old, date, ...change }].sort((a, b) => a.date.localeCompare(b.date));
  // অবশিষ্ট কখনো মোট স্টকের বেশি হতে পারে না (পরের দিনগুলোতেও)
  for (const r of next) {
    const d = dayOf(next, r.date);
    if (d.used < 0) throw new Error(`${r.date} তারিখে অবশিষ্ট (${d.left}) মোট স্টকের (${d.total}) চেয়ে বেশি`);
  }
  await Stock.updateOne({ section, item: id, date }, { $set: change }, { upsert: true });
}

// নতুন আইটেম (body: { section, name, unit, group })
async function saveItem(body) {
  await ensureReady();
  const { section, unit } = body;
  checkSection(section);
  const name = String(body.name || '').trim().slice(0, 80);
  if (!name) throw new Error('আইটেমের নাম দিন');
  const { rows } = await read(main.today(), section);
  const id = body.id;
  if (rows.some(r => r.name === name && r.id !== id)) throw new Error('এই আইটেম আগে থেকেই আছে');
  if (id !== undefined) { // নাম বা একক বদল
    if (!rows.some(r => r.id === id)) throw new Error('আইটেম সঠিক নয়');
    return void await Link.updateOne({ section, item: id }, { $set: { name, unit: main.unitOf(unit), ...(body.group && { group: groupOf(body.group) }) } });
  }
  const item = Date.now();
  await Link.create({ section, item, ord: item, name, unit: main.unitOf(unit), group: groupOf(body.group) });
}

// স্টকের হিসাব থাকলে সারি সরানো যাবে না
async function deleteItem(body) {
  await ensureReady();
  const { section, id } = body;
  checkSection(section);
  if (!Number.isSafeInteger(id) || !(await Link.exists({ section, item: id }))) throw new Error('আইটেম সঠিক নয়');
  if (await Stock.exists({ section, item: id, $or: [{ added: { $gt: 0 } }, { left: { $gt: 0 } }] }))
    throw new Error('এই আইটেমে স্টকের হিসাব আছে, তাই সারি সরানো যাবে না');
  await Stock.deleteMany({ section, item: id });
  await Link.deleteOne({ section, item: id });
}

// সারির ক্রম সাজানো
async function reorderItems({ section, ids }) {
  const { rows } = await read(main.today(), section);
  const have = new Set(rows.map(r => r.id));
  if (!Array.isArray(ids) || ids.length !== have.size || new Set(ids).size !== ids.length || ids.some(i => !have.has(i)))
    throw new Error('আইটেমের তালিকা বদলে গেছে — আবার চেষ্টা করুন');
  if (ids.length) await Link.bulkWrite(ids.map((item, ord) => ({ updateOne: { filter: { section, item }, update: { $set: { ord } } } })));
}

// মূল ভাণ্ডার = সব স্ট্যান্ডের যোগফল। একই নাম এক সারি; গ্রাম আর কেজি একসাথে হলে কেজিতে, বাকি প্রতিটি একক আলাদা সারি
function combine(sheets) {
  const groups = new Map();
  for (const { section, rows } of sheets) for (const r of rows) {
    const key = sameName(r.name) + '|' + (r.unit === 'gram' || r.unit === 'kg' ? 'weight' : r.unit);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ ...r, section });
  }
  const rows = [...groups.values()].map((list, i) => {
    const unit = list.every(r => r.unit === list[0].unit) ? list[0].unit : 'kg';
    const t = { prev: 0, added: 0, total: 0, left: 0, used: 0, money: 0, useMoney: 0 };
    let priced = 0; // দর দেওয়া আছে এমন অবশিষ্ট (গড় দরের জন্য)
    for (const r of list) {
      const f = r.unit === 'gram' && unit === 'kg' ? 1 / 1000 : 1, left = r.left ?? r.total;
      t.prev += r.prev * f; t.added += (r.added || 0) * f; t.total += r.total * f; t.left += left * f; t.used += r.used * f;
      if (r.rate != null) { t.money += left * r.rate; t.useMoney += Math.max(r.used, 0) * r.rate; priced += left * f; }
    }
    for (const k of Object.keys(t)) t[k] = round(t[k]);
    return {
      no: i + 1, name: list[0].name, unit, unitLabel: main.UNITS[unit], ...t, rate: priced > 0 ? round(t.money / priced) : null,
      stands: sectionList(list.map(r => r.section)).map(x => x.label)
    };
  });
  const sum = k => round(rows.reduce((a, r) => a + r[k], 0));
  return { rows, totals: { value: sum('money'), use: sum('useMoney') } };
}
async function summary(date) {
  await ensureReady();
  const sheets = await Promise.all(KEYS.map(section => read(date, section)));
  return { date, ...combine(sheets) };
}

// পার্টি পরে যোগ হয়েছে: আগে থেকে যার বাকি সব সেকশনের অনুমতি আছে, সে পার্টিও পায়
const allowed = list => {
  const own = KEYS.filter(k => (list || []).includes(k));
  return KEYS.every(k => k === 'party' || own.includes(k)) ? [...KEYS] : own;
};

module.exports = { KEYS, read, combine, summary, save, saveItem, deleteItem, reorderItems, allowed, sectionList };
