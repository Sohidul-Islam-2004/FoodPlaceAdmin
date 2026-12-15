const mongoose = require('mongoose');
const { fifo, dayLayers } = require('../../../public/shared/js/calc'); // ব্রাউজারের সাথে একই FIFO নিয়ম

// ইনভেন্টরি ক্যাটাগরি — আইটেম ম্যানেজার নিজে যোগ করবেন
const SECTIONS = {
  main: { label: 'ফুল ভাণ্ডার' }, // মূল স্টক: এখানে সব ক্রয়, অন্য সেকশনের "নতুন ক্রয়" এখানকার খরচ হয়
  bkitchen: { label: 'বাংলা কিচেন' },
  tea: { label: 'চা স্ট্যান্ড' },
  grill: { label: 'গ্রিল স্ট্যান্ড' },
  ruti: { label: 'রুটি' },
  paratha: { label: 'পরটা' },
  chall: { label: 'চাইনিজ হল' },
  bhall: { label: 'বাংলা হল' }
};
const KEYS = Object.keys(SECTIONS);
const MAIN = 'main';
const nameKey = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

const schema = new mongoose.Schema({ date: String, section: { type: String, enum: KEYS }, rows: { type: mongoose.Schema.Types.Mixed, default: {} } }, { minimize: false });
schema.index({ date: 1, section: 1 }, { unique: true });
const Inventory = mongoose.models.Inventory || mongoose.model('Inventory', schema);

const round = n => Math.round(n * 1000) / 1000;
const num = v => {
  if (v === '' || v == null) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 1e9) throw new Error('সংখ্যা সঠিক নয়');
  return n;
};

// ম্যানেজারের যোগ করা আইটেম
const Item = mongoose.models.InventoryItem || mongoose.model('InventoryItem', new mongoose.Schema({ section: String, id: Number, name: String }));
async function items(section) {
  const saved = await Item.find({ section }).sort('id').lean();
  return saved.map(x => ({ id: x.id, name: x.name }));
}

// পুরনো সেকশনের (বাংলা/কাবাব/চাইনিজ) সব আইটেম ও হিসাব একবার মুছে ফেলা হয়
let cleaned = null;
const cleanOld = () => cleaned || (cleaned = Promise.all([
  Item.deleteMany({ section: { $nin: KEYS } }),
  Inventory.collection.deleteMany({ section: { $nin: KEYS } })
]).catch(e => { cleaned = null; throw e; }));

// id থাকলে নাম বদলায়, না থাকলে নতুন সারি
async function saveItem(body) {
  await cleanOld();
  const { section } = body, name = String(body.name || '').trim().slice(0, 80);
  if (!KEYS.includes(section) || !name) throw new Error('আইটেমের নাম দিন');
  if (body.id != null && !(await items(section)).some(i => i.id === body.id)) throw new Error('আইটেম সঠিক নয়');
  await Item.updateOne({ section, id: body.id ?? Date.now() }, { $set: { name } }, { upsert: true });
}

async function deleteItem(body) {
  await cleanOld();
  const { section, id } = body;
  if (!KEYS.includes(section) || !Number.isSafeInteger(id) || !(await items(section)).some(item => item.id === id))
    throw new Error('আইটেম সঠিক নয়');
  await Inventory.updateMany({ section }, { $unset: { ['rows.i' + id]: 1 } });
  await Item.deleteMany({ section, id });
}

// পূর্বের স্টক = আগের দিনের অবশিষ্ট স্টক; দরও আগের দিন থেকে আসে।
// FIFO: প্রতিদিনের ক্রয় আলাদা স্তর (পরিমাণ + দর) হিসেবে থাকে, খরচ হলে পুরনো স্তর আগে কমে।
// f = আজকের শুরুতে আগের দিনগুলো থেকে আসা বাকি স্তর — খরচের টাকা ব্রাউজারে এই স্তর থেকেই হিসাব হয়।
// ফুল ভাণ্ডারের খরচ = অন্য সেকশনগুলোতে একই নামের আইটেমে দেওয়া "নতুন ক্রয়"-এর যোগফল (তারিখ অনুযায়ী)
async function transfers(date) {
  const others = KEYS.filter(k => k !== MAIN);
  const [docs, its] = await Promise.all([
    Inventory.find({ section: { $in: others }, date: { $lte: date } }).select('date section rows').lean(),
    Item.find({ section: { $in: others } }).lean()
  ]);
  const names = new Map(its.map(i => [i.section + ':' + i.id, nameKey(i.name)]));
  const out = new Map();
  for (const doc of docs) for (const [key, row] of Object.entries(doc.rows || {})) {
    const n = row && row.n, nk = n && names.get(doc.section + ':' + key.slice(1));
    if (!nk) continue;
    const day = out.get(doc.date) || out.set(doc.date, new Map()).get(doc.date);
    day.set(nk, round((day.get(nk) || 0) + n));
  }
  return out;
}

async function read(date, section) {
  await cleanOld();
  const isMain = section === MAIN;
  const [docs, sectionItems, trans] = await Promise.all([
    Inventory.find({ section, date: { $lte: date } }).select('date rows').sort('date').lean(),
    items(section),
    isMain ? transfers(date) : null
  ]);
  const itemKeys = new Set(sectionItems.map(item => 'i' + item.id));
  const nameOf = new Map(sectionItems.map(item => ['i' + item.id, nameKey(item.name)]));
  const moved = (d, key) => (trans && trans.has(d) && trans.get(d).get(nameOf.get(key))) || 0;
  const byDate = new Map(docs.map(doc => [doc.date, doc]));
  const days = isMain
    ? [...new Set([...byDate.keys(), ...trans.keys()])].filter(d => d <= date).sort().map(d => byDate.get(d) || { date: d, rows: {} })
    : docs;
  const states = new Map(), todayRows = new Map();
  for (const doc of days) {
    for (const key of isMain ? itemKeys : Object.keys(doc.rows || {})) {
      if (!itemKeys.has(key)) continue;
      let row = (doc.rows || {})[key];
      if (doc.date === date) { todayRows.set(key, row || {}); continue; }
      const q = moved(doc.date, key);
      if (!row && !q) continue;
      row = row || {};

      const state = states.get(key) || { stock: 0, rate: 0, history: false, layers: [] };
      const rate = row.r ?? state.rate;
      const day = dayLayers(state.layers, state.history, row.p, row.n, rate);
      const total = (state.history ? state.stock : row.p || 0) + (row.n || 0);
      if (isMain) row = { ...row, l: round(total - q) }; // অবশিষ্ট = মোট স্টক − অন্য সেকশনে দেওয়া
      state.stock = round(row.l ?? total - (row.u || 0));
      state.layers = row.l == null ? day : fifo(day, round(total - row.l), rate).left;
      state.rate = rate;
      state.history = true;
      states.set(key, state);
    }
  }
  const rows = sectionItems.map((item, index) => {
    const key = 'i' + item.id;
    const state = states.get(key) || { stock: 0, rate: 0, history: false, layers: [] };
    const today = todayRows.get(key) || {};
    const f = state.layers.filter(layer => layer.q > 0).map(layer => ({ q: round(layer.q), r: layer.r }));
    const p = state.history ? state.stock : today.p ?? null, n = today.n ?? null;
    const u = isMain ? moved(date, key) : undefined;
    return {
      ...item,
      no: index + 1,
      history: state.history,
      p,
      n,
      l: isMain ? round((p || 0) + (n || 0) - u) : today.l ?? null,
      u,
      r: today.r ?? state.rate,
      f
    };
  });
  return { date, section, rows };
}

// শুধু যে ঘরগুলো পাঠানো হয়েছে সেগুলোই বদলায়: স্টাফ ও অ্যাডমিন একই সারিতে আলাদা ঘর লিখলে একে অন্যেরটা মুছে যায় না
async function save(date, body) {
  const { section, id } = body;
  if (!KEYS.includes(section) || !(await items(section)).some(i => i.id === id)) throw new Error('আইটেম সঠিক নয়');
  const set = {};
  for (const f of ['p', 'n', 'l', 'r']) if (body[f] !== undefined && !(f === 'l' && section === MAIN)) set['rows.i' + id + '.' + f] = num(body[f]);
  if (!Object.keys(set).length) return;
  await Inventory.updateOne({ date, section }, { $set: set }, { upsert: true });
}

const allowed = list => KEYS.filter(k => (list || []).includes(k));
const sectionList = keys => keys.map(key => ({ key, label: SECTIONS[key].label }));

module.exports = { KEYS, read, save, saveItem, deleteItem, allowed, sectionList };
