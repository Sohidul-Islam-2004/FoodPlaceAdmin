const mongoose = require('mongoose');
const inventory = require('./inventory');

// মূল ভাণ্ডার: রেস্টুরেন্টের সব কেনা মাল প্রথমে এখানে ঢোকে (ক্রয়), তারপর সেকশনে বিতরণ হয়।
// বিতরণ হলে ওই সেকশনের ইনভেন্টরির "নতুন ক্রয়" ঘর নিজে থেকে ভরে যায় (দর = ভাণ্ডারের FIFO দর)।
const MItem = mongoose.models.MainItem || mongoose.model('MainItem', new mongoose.Schema({ id: Number, name: String }));
const entrySchema = new mongoose.Schema({
  date: String, item: Number,
  type: { type: String, enum: ['in', 'out'] },
  qty: Number, rate: Number, cost: Number,   // in: rate = ক্রয়ের দর; out: cost = FIFO মোট টাকা, rate = গড় দর
  section: String, secItem: Number
}, { timestamps: true });
entrySchema.index({ item: 1, date: 1 });
const Entry = mongoose.models.MainEntry || mongoose.model('MainEntry', entrySchema);

const round = n => Math.round(n * 1000) / 1000;
const money = n => Math.round(n * 100) / 100;
const today = () => new Date(Date.now() + 6 * 36e5).toISOString().slice(0, 10);
const positive = (v, what) => {
  if (v === '' || v == null) throw new Error(what + ' দিন');
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0 || n > 1e9) throw new Error(what + ' সঠিক নয়');
  return n;
};
const sum = layers => layers.reduce((a, l) => a + l.q, 0);

// FIFO: পুরনো দরের মাল আগে বের হয়
function consume(layers, qty) {
  let need = qty, cost = 0;
  while (need > 1e-9 && layers.length) {
    const l = layers[0], take = Math.min(l.q, need);
    cost += take * l.r; l.q = round(l.q - take); need = round(need - take);
    if (l.q <= 1e-9) layers.shift();
  }
  if (need > 1e-9) throw new Error('ভাণ্ডারে এত স্টক নেই');
  return money(cost);
}

// entries: তারিখ+_id ক্রমে সাজানো; date দিনের হিসাব বের করে (খালি date = সব লেনদেন পর্যন্ত)
function compute(items, entries, date) {
  const st = new Map(items.map(i => [i.id, { layers: [], p: undefined, inQ: 0, inM: 0, outQ: 0, outM: 0 }]));
  for (const e of entries) {
    const s = st.get(e.item); if (!s) continue;
    const todayE = e.date === date;
    if (todayE && s.p === undefined) s.p = round(sum(s.layers));
    if (e.type === 'in') { s.layers.push({ q: e.qty, r: e.rate }); if (todayE) { s.inQ += e.qty; s.inM += e.qty * e.rate; } }
    else { const c = consume(s.layers, e.qty); if (todayE) { s.outQ += e.qty; s.outM += c; } }
  }
  return items.map((it, i) => {
    const s = st.get(it.id), bal = round(sum(s.layers)), value = money(s.layers.reduce((a, l) => a + l.q * l.r, 0));
    return { id: it.id, name: it.name, no: i + 1, p: s.p === undefined ? bal : s.p, inQ: round(s.inQ), outQ: round(s.outQ),
      bal, rate: bal ? money(value / bal) : 0, value, inM: money(s.inM), outM: money(s.outM) };
  });
}

async function read(date) {
  const [items, entries] = await Promise.all([
    MItem.find().sort('id').lean(),
    Entry.find({ date: { $lte: date } }).sort({ date: 1, _id: 1 }).lean()
  ]);
  const rows = compute(items, entries, date);
  const names = new Map(items.map(i => [i.id, i.name]));
  const sections = inventory.sectionList(inventory.KEYS), label = k => (sections.find(x => x.key === k) || {}).label || '';
  const day = entries.filter(e => e.date === date).map(e => ({
    id: String(e._id), type: e.type, item: names.get(e.item) || '', qty: e.qty, rate: e.rate,
    money: e.type === 'in' ? money(e.qty * e.rate) : e.cost, section: e.section || '', sectionLabel: label(e.section)
  }));
  const bySection = sections.map(s => {
    const list = day.filter(e => e.type === 'out' && e.section === s.key);
    return { key: s.key, label: s.label, lines: list.length, money: money(list.reduce((a, e) => a + e.money, 0)) };
  });
  const tot = k => money(rows.reduce((a, r) => a + r[k], 0));
  return { date, rows, entries: day, sections, bySection, totals: { value: tot('value'), inM: tot('inM'), outM: tot('outM') } };
}

async function saveItem(body) {
  const name = String(body.name || '').trim().slice(0, 80);
  if (!name) throw new Error('আইটেমের নাম দিন');
  if (body.id != null) {
    const r = await MItem.updateOne({ id: body.id }, { $set: { name } });
    if (!r.matchedCount && !r.n) throw new Error('আইটেম সঠিক নয়');
  } else {
    if (await MItem.exists({ name })) throw new Error('এই নামে আইটেম আগে থেকেই আছে');
    await MItem.create({ id: Date.now() + Math.floor(Math.random() * 1000), name });
  }
}

async function deleteItem(id) {
  if (!Number.isSafeInteger(id) || !(await MItem.exists({ id }))) throw new Error('আইটেম সঠিক নয়');
  if (await Entry.exists({ item: id })) throw new Error('এই আইটেমের লেনদেন আছে, তাই মোছা যাবে না');
  await MItem.deleteOne({ id });
}

async function addEntry(date, body) {
  if (date > today()) throw new Error('আজকের পরের তারিখে লেনদেন দেওয়া যাবে না');
  const type = body.type, item = await MItem.findOne({ id: body.item }).lean();
  if (!['in', 'out'].includes(type) || !item) throw new Error('আইটেম বা ধরন সঠিক নয়');
  const qty = round(positive(body.qty, 'পরিমাণ'));
  const last = await Entry.findOne({ item: item.id }).sort({ date: -1 }).lean();
  if (last && last.date > date) throw new Error('এই আইটেমে পরের তারিখে লেনদেন আছে — ওই তারিখ বা তার পরের তারিখ দিন');
  if (type === 'in') return void await Entry.create({ date, item: item.id, type, qty, rate: money(positive(body.rate, 'দর')) });

  const section = body.section;
  if (!inventory.KEYS.includes(section)) throw new Error('সেকশন সঠিক নয়');
  const layers = [];
  for (const e of await Entry.find({ item: item.id }).sort({ date: 1, _id: 1 }).lean()) {
    if (e.type === 'in') layers.push({ q: e.qty, r: e.rate }); else consume(layers, e.qty);
  }
  const cost = consume(layers, qty), rate = money(cost / qty);
  const doc = await Entry.create({ date, item: item.id, type, qty, rate, cost, section });
  try {
    const secItem = await inventory.receive({ date, section, name: item.name, qty, cost });
    await Entry.updateOne({ _id: doc._id }, { $set: { secItem } });
  } catch (e) { await Entry.deleteOne({ _id: doc._id }); throw e; }
}

async function deleteEntry(id) {
  if (!mongoose.isValidObjectId(id)) throw new Error('লেনদেন সঠিক নয়');
  const e = await Entry.findById(id).lean();
  if (!e) throw new Error('লেনদেন পাওয়া যায়নি');
  if (e.type === 'in') {
    const later = await Entry.exists({ item: e.item, type: 'out', $or: [{ date: { $gt: e.date } }, { date: e.date, _id: { $gt: e._id } }] });
    if (later) throw new Error('এই ক্রয়ের পরে বিতরণ হয়েছে — আগে সেই বিতরণ বাতিল করুন');
  } else {
    await inventory.unreceive({ date: e.date, section: e.section, id: e.secItem, qty: e.qty, cost: e.cost });
  }
  await Entry.deleteOne({ _id: e._id });
}

module.exports = { read, saveItem, deleteItem, addEntry, deleteEntry, compute };
