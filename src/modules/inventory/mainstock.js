const mongoose = require('mongoose');
const { KEYS, sectionList, labelOf } = require('./sections');
const { withTx, withLock } = require('../../utils/tx');

// মূল ভাণ্ডার: সব কেনা মাল প্রথমে এখানে ঢোকে (ক্রয়)।
// ৯টি ইনভেন্টরি ক্যাটাগরিতে মাল "দেওয়া" হলে ভাণ্ডারের খরচ বাড়ে, "ফেরত আনা" হলে খরচ কমে (স্টক ফিরে আসে)।
// দেওয়া/ফেরতের হিসাব থাকে SectionLog-এ (তারিখ + ক্যাটাগরি + আইটেম)।
// একক: প্রতিটি আইটেমের একটি একক থাকে (UNITS দেখুন)। পুরনো আইটেমে একক না থাকলে পিস ধরা হয়।
const UNITS = { pcs: 'পিস', gram: 'গ্রাম', kg: 'কেজি', liter: 'লিটার', packet: 'প্যাকেট', bottle: 'বোতল', dozen: 'ডজন', hali: 'হালি', ati: 'আঁটি', bosta: 'বস্তা', carton: 'কার্টন', tin: 'টিন' };
const unitOf = u => (Object.prototype.hasOwnProperty.call(UNITS, u) ? u : 'pcs');
const unitList = () => Object.keys(UNITS).map(key => ({ key, label: UNITS[key] }));
const MItem = mongoose.models.MainItem || mongoose.model('MainItem', new mongoose.Schema({ id: Number, name: String, unit: { type: String, enum: Object.keys(UNITS), default: 'pcs' }, sortOrder: Number }));
const entrySchema = new mongoose.Schema({
  date: String, item: Number, type: { type: String, enum: ['in'], default: 'in' },
  qty: Number, rate: Number // ক্রয়ের পরিমাণ ও প্রতি একক দর
}, { timestamps: true });
entrySchema.index({ item: 1, date: 1 });
const Entry = mongoose.models.MainEntry || mongoose.model('MainEntry', entrySchema);

const logSchema = new mongoose.Schema({ date: String, section: String, item: Number, given: Number, returned: Number }, { timestamps: true });
logSchema.index({ date: 1, section: 1, item: 1 }, { unique: true });
logSchema.index({ item: 1, date: 1 });
const Log = mongoose.models.SectionLog || mongoose.model('SectionLog', logSchema);

const EPS = 1e-9;
const round = n => Math.round(n * 1000) / 1000;
const money = n => Math.round(n * 100) / 100;
const today = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10); // স্টকের দিন বাংলাদেশ সময় রাত ৩টায় বদলায় (UTC+6 − ৩ ঘণ্টা)
const nameKey = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
let lastId = 0;
const newId = () => (lastId = Math.max(Date.now(), lastId + 1));
const positive = (v, what) => {
  if (v === '' || v == null) throw new Error(what + ' দিন');
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0 || n > 1e9) throw new Error(what + ' সঠিক নয়');
  return n;
};
// দর: পিস → প্রতি পিস, কেজি → প্রতি কেজি, গ্রাম → সবসময় প্রতি কেজি (তাই গ্রামের হিসাবে ÷১০০০)
const rateFactor = u => (u === 'gram' ? 1 / 1000 : 1);
const sum = layers => layers.reduce((a, l) => a + l.q, 0);

// FIFO: পুরনো দরের মাল আগে বের হয়। strict = false হলে স্টকের বেশি চাইলেও যা আছে তাই নেয় (শুধু দেখানোর জন্য)
function consume(layers, qty, strict) {
  let need = qty, cost = 0;
  while (need > EPS && layers.length) {
    const l = layers[0], take = Math.min(l.q, need);
    cost += take * l.r; l.q = round(l.q - take); need = round(need - take);
    if (l.q <= EPS) layers.shift();
  }
  if (need > EPS && strict) { const e = new Error('short'); e.short = true; throw e; }
  return cost;
}

// একটি আইটেমের পুরো ইতিহাস দিন ধরে চালায়।
// প্রতিদিন: ক্রয় আগে ঢোকে → তারপর সব ক্যাটাগরির "দেওয়া" FIFO দরে বের হয় → "ফেরত" সেই দরেই স্টকে ফেরে।
// purchases: [{date, qty, rate}]; logs: [{date, given, returned}] (সব ক্যাটাগরির)
function simulate(purchases, logs, strict) {
  const dates = [...new Set([...purchases.map(p => p.date), ...logs.map(l => l.date)])].sort();
  const layers = [], days = new Map();
  let lastIn = 0, lastOut = null;
  for (const date of dates) {
    const d = { p: round(sum(layers)), inQ: 0, inM: 0, outQ: 0, outM: 0, retQ: 0, retM: 0, gRate: 0, rRate: 0 };
    for (const p of purchases) if (p.date === date) { layers.push({ q: p.qty, r: p.rate }); d.inQ += p.qty; d.inM += p.qty * p.rate; lastIn = p.rate; }
    let G = 0, R = 0;
    for (const l of logs) if (l.date === date) { G += l.given || 0; R += l.returned || 0; }
    G = round(G); R = round(R);
    if (G > EPS) {
      const have = round(sum(layers));
      try { d.outM = consume(layers, G, strict); } catch (e) { if (e.short) { e.date = date; e.have = have; e.need = G; } throw e; }
      d.outQ = G; d.gRate = d.outM / G; lastOut = d.gRate;
    }
    if (R > EPS) {
      d.rRate = G > EPS ? d.gRate : (lastOut != null ? lastOut : lastIn);
      layers.unshift({ q: R, r: d.rRate }); // ফেরত আসা মাল আগে বেরোনো স্তরেই ফিরে যায়
      d.retQ = R; d.retM = R * d.rRate;
    }
    days.set(date, d);
  }
  return { days, layers };
}

// দেওয়া/ফেরত সেভ বা ক্রয় মোছার পর ইতিহাস ঠিক আছে কিনা দেখে
async function validateItem(itemId, session) {
  // একই session-এ অপারেশন একটার পর একটা চালাতে হয়
  const item = await MItem.findOne({ id: itemId }).session(session || null).lean();
  const purchases = await Entry.find({ item: itemId }).session(session || null).lean();
  const logs = await Log.find({ item: itemId }).session(session || null).lean();
  const name = item ? item.name : '';
  const perSection = new Map();
  for (const l of [...logs].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))) {
    const run = round((perSection.get(l.section) || 0) + (l.given || 0) - (l.returned || 0));
    perSection.set(l.section, run);
    if (run < -EPS) throw new Error(`${labelOf(l.section)}: "${name}" — ফেরত আনা মাল দেওয়া মালের চেয়ে বেশি হতে পারে না`);
  }
  try { simulate(purchases, logs, true); } catch (e) {
    if (e.short) throw new Error(`মূল ভাণ্ডারে "${name}" যথেষ্ট নেই (${e.date} তারিখে আছে ${e.have}, লাগবে ${e.need}) — আগে মূল ভাণ্ডারে ক্রয় যোগ করুন`);
    throw e;
  }
}

async function read(date) {
  const [items, purchases, logs] = await Promise.all([
    MItem.find().sort('id').lean(),
    Entry.find({ date: { $lte: date } }).sort({ date: 1, _id: 1 }).lean(),
    Log.find({ date: { $lte: date } }).lean()
  ]);
  items.sort((a, b) => (a.sortOrder ?? a.id) - (b.sortOrder ?? b.id) || a.id - b.id);
  const names = new Map(items.map(i => [i.id, i.name])), unitLabels = new Map(items.map(i => [i.id, UNITS[unitOf(i.unit)]]));
  const fOf = new Map(items.map(i => [i.id, rateFactor(unitOf(i.unit))]));
  const sim = new Map(items.map(i => [i.id, simulate(purchases.filter(p => p.item === i.id).map(p => ({ ...p, rate: p.rate * fOf.get(i.id) })), logs.filter(l => l.item === i.id), false)]));
  const rows = items.map((it, i) => {
    const s = sim.get(it.id), d = s.days.get(date), bal = round(sum(s.layers)), value = money(s.layers.reduce((a, l) => a + l.q * l.r, 0));
    const x = d || { p: bal, inQ: 0, inM: 0, outQ: 0, outM: 0, retQ: 0, retM: 0 };
    return { id: it.id, name: it.name, unit: unitOf(it.unit), unitLabel: UNITS[unitOf(it.unit)], no: i + 1, p: x.p, inR: x.inQ ? money(x.inM / x.inQ / fOf.get(it.id)) : 0, inQ: round(x.inQ), outQ: round(x.outQ), retQ: round(x.retQ), useQ: round(x.outQ - x.retQ),
      bal, rate: bal ? money(value / bal / fOf.get(it.id)) : 0, value, inM: money(x.inM), outM: money(x.outM), retM: money(x.retM), useM: money(x.outM - x.retM) };
  });
  const sections = sectionList(KEYS);
  const dayLogs = logs.filter(l => l.date === date && ((l.given || 0) > 0 || (l.returned || 0) > 0));
  const dayStat = id => { const s = sim.get(id); return (s && s.days.get(date)) || { gRate: 0, rRate: 0 }; };
  const moves = dayLogs.map(l => ({ section: l.section, sectionLabel: labelOf(l.section), item: names.get(l.item) || '', unitLabel: unitLabels.get(l.item) || UNITS.pcs, given: l.given || 0, returned: l.returned || 0 }))
    .sort((a, b) => KEYS.indexOf(a.section) - KEYS.indexOf(b.section));
  const bySection = sections.map(s => {
    const list = dayLogs.filter(l => l.section === s.key);
    const given = money(list.reduce((a, l) => a + (l.given || 0) * dayStat(l.item).gRate, 0));
    const returned = money(list.reduce((a, l) => a + (l.returned || 0) * dayStat(l.item).rRate, 0));
    return { key: s.key, label: s.label, lines: list.length, given, returned, net: money(given - returned) };
  });
  const tot = k => money(rows.reduce((a, r) => a + r[k], 0));
  return {
    date, rows, units: unitList(), sections, moves, bySection,
    entries: purchases.filter(e => e.date === date).map(e => ({ id: String(e._id), item: names.get(e.item) || '', unitLabel: unitLabels.get(e.item) || UNITS.pcs, qty: e.qty, rate: e.rate, money: money(e.qty * e.rate * (fOf.get(e.item) || 1)) })),
    totals: { value: tot('value'), inM: tot('inM'), outM: tot('outM'), retM: tot('retM'), useM: tot('useM') }
  };
}

async function saveItem(body) {
  const name = String(body.name || '').trim().slice(0, 80);
  if (!name) throw new Error('আইটেমের নাম দিন');
  const hasUnit = body.unit !== undefined && body.unit !== null && body.unit !== '';
  if (hasUnit && !Object.prototype.hasOwnProperty.call(UNITS, body.unit)) throw new Error('একক সঠিক নয়');
  const all = await MItem.find().lean();
  if (all.some(i => nameKey(i.name) === nameKey(name) && i.id !== body.id)) throw new Error('এই নামে আইটেম আগে থেকেই আছে');
  if (body.id != null) {
    const cur = all.find(i => i.id === body.id);
    if (!cur) throw new Error('আইটেম সঠিক নয়');
    const set = { name };
    if (hasUnit && body.unit !== unitOf(cur.unit)) {
      // একক একবার ঠিক হওয়ার পর ক্রয়/হিসাব থাকলে বদলানো যাবে না (নইলে পুরনো সংখ্যার মানে বদলে যায়)।
      // পুরনো আইটেমে একক কখনো দেওয়া হয়নি (cur.unit নেই) — তাদের একবার ঠিক করে দেওয়া যাবে।
      if (cur.unit != null && ((await Entry.exists({ item: cur.id })) || (await Log.exists({ item: cur.id }))))
        throw new Error('এই আইটেমের ক্রয়/হিসাব আছে, তাই একক বদলানো যাবে না');
      set.unit = body.unit;
    } else if (hasUnit && cur.unit == null) set.unit = body.unit; // পুরনো আইটেমে "পিস"ই ঠিক করে রাখা
    await MItem.updateOne({ id: body.id }, { $set: set });
  } else await MItem.create({ id: newId(), name, unit: hasUnit ? body.unit : 'pcs' });
}

async function reorderItems(ids) {
  if (!Array.isArray(ids) || !ids.every(Number.isSafeInteger) || new Set(ids).size !== ids.length)
    throw new Error('আইটেমের সাজানো ক্রম সঠিক নয়');
  const items = await MItem.find().select('id').lean();
  const existing = new Set(items.map(item => item.id));
  if (ids.length !== existing.size || ids.some(id => !existing.has(id)))
    throw new Error('আইটেমের তালিকা বদলে গেছে — আবার চেষ্টা করুন');
  if (ids.length) await MItem.bulkWrite(ids.map((id, sortOrder) => ({
    updateOne: { filter: { id }, update: { $set: { sortOrder } } }
  })));
}

// পুরনো ইনভেন্টরি থেকে আসা নাম: না থাকলে বানায়, থাকলে আগেরটার id দেয়
async function ensureItem(name) {
  const clean = String(name || '').trim().slice(0, 80);
  if (!clean) return null;
  const found = (await MItem.find().lean()).find(i => nameKey(i.name) === nameKey(clean));
  if (found) return found.id;
  const id = newId();
  await MItem.create({ id, name: clean, unit: 'pcs' });
  return id;
}

async function deleteItem(id) {
  if (!Number.isSafeInteger(id) || !(await MItem.exists({ id }))) throw new Error('আইটেম সঠিক নয়');
  if (await Entry.exists({ item: id })) throw new Error('এই আইটেমের ক্রয় আছে, তাই মোছা যাবে না');
  if (await Log.exists({ item: id, $or: [{ given: { $gt: 0 } }, { returned: { $gt: 0 } }] })) throw new Error('এই আইটেম কোনো ক্যাটাগরিতে দেওয়া হয়েছে, তাই মোছা যাবে না');
  await Log.deleteMany({ item: id });
  await MItem.deleteOne({ id });
}

async function addEntry(date, body) {
  const item = await MItem.findOne({ id: body.item }).lean();
  if (!item) throw new Error('আইটেম সঠিক নয়');
  await Entry.create({ date, item: item.id, type: 'in', qty: round(positive(body.qty, 'পরিমাণ')), rate: money(positive(body.rate, 'দর')) });
}

// বদল আর যাচাই একই transaction-এ: যাচাই ব্যর্থ হলে বা মাঝপথে সার্ভার বন্ধ হলে আগের ক্রয় অক্ষত থাকে
async function changePurchases(itemId, change) {
  await withLock('mainstock:' + itemId, () => withTx(async session => {
    await change(session);
    await validateItem(itemId, session);
  }));
}

async function deleteEntry(id) {
  if (!mongoose.isValidObjectId(id)) throw new Error('লেনদেন সঠিক নয়');
  const e = await Entry.findById(id).lean();
  if (!e) throw new Error('লেনদেন পাওয়া যায়নি');
  try {
    await changePurchases(e.item, session => Entry.deleteOne({ _id: e._id }, { session }));
  } catch (err) {
    if (err.code === 'TX_UNSUPPORTED') throw err;
    throw new Error('এই ক্রয় মোছা যাবে না — এর পরে এই মাল ক্যাটাগরিতে দেওয়া হয়েছে। ' + err.message);
  }
}

// দিনের ক্রয় (আইটেম প্রতি একটি): পরিমাণ ফাঁকা/০ হলে ওই দিনের ক্রয় মুছে যায়
async function setPurchase(date, body) {
  const item = await MItem.findOne({ id: body.item }).lean();
  if (!item) throw new Error('আইটেম সঠিক নয়');
  const empty = body.qty === '' || body.qty == null || Number(body.qty) === 0;
  const doc = empty ? null : { date, item: item.id, type: 'in', qty: round(positive(body.qty, 'পরিমাণ')), rate: money(positive(body.rate, 'দর')) };
  await changePurchases(item.id, async session => {
    await Entry.deleteMany({ item: item.id, date }, { session });
    if (doc) await Entry.create([doc], { session });
  });
}

module.exports = { UNITS, unitOf, unitList, setPurchase, read, saveItem, reorderItems, deleteItem, addEntry, deleteEntry, ensureItem, validateItem, simulate, MItem, Log, round, today };
