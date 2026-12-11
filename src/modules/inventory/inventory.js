const mongoose = require('mongoose');
const { fifo, dayLayers } = require('../../../public/shared/js/calc'); // ব্রাউজারের সাথে একই FIFO নিয়ম

// ইনভেন্টরি ক্যাটাগরি — আইটেম ম্যানেজার নিজে যোগ করবেন
const SECTIONS = {
  bkitchen: { label: 'বাংলা কিচেন' },
  tea: { label: 'চা স্ট্যান্ড' },
  grill: { label: 'গ্রিল স্ট্যান্ড' },
  ruti: { label: 'রুটি' },
  paratha: { label: 'পরটা' },
  chall: { label: 'চাইনিজ হল' },
  bhall: { label: 'বাংলা হল' }
};
const KEYS = Object.keys(SECTIONS);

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
async function read(date, section) {
  await cleanOld();
  const docs = await Inventory.find({ section, date: { $lte: date } }).sort('date').lean();
  const rows = (await items(section)).map((item, index) => {
    let stock = 0, rate = 0, history = false, layers = [], today = {};
    for (const d of docs) {
      const x = (d.rows || {})['i' + item.id];
      if (d.date === date) { today = x || {}; continue; }
      if (!x) continue;
      const r = x.r ?? rate;
      const day = dayLayers(layers, history, x.p, x.n, r);
      const total = (history ? stock : x.p || 0) + (x.n || 0);
      stock = round(x.l ?? total - (x.u || 0));
      layers = x.l == null ? day : fifo(day, round(total - x.l), r).left;
      rate = r;
      history = true;
    }
    const f = layers.filter(l => l.q > 0).map(l => ({ q: round(l.q), r: l.r }));
    return { ...item, no: index + 1, history, p: history ? stock : today.p ?? null, n: today.n ?? null, l: today.l ?? null, r: today.r ?? rate, f };
  });
  return { date, section, rows };
}

// শুধু যে ঘরগুলো পাঠানো হয়েছে সেগুলোই বদলায়: স্টাফ ও অ্যাডমিন একই সারিতে আলাদা ঘর লিখলে একে অন্যেরটা মুছে যায় না
async function save(date, body) {
  const { section, id } = body;
  if (!KEYS.includes(section) || !(await items(section)).some(i => i.id === id)) throw new Error('আইটেম সঠিক নয়');
  const set = {};
  for (const f of ['p', 'n', 'l', 'r']) if (body[f] !== undefined) set['rows.i' + id + '.' + f] = num(body[f]);
  if (!Object.keys(set).length) return;
  await Inventory.updateOne({ date, section }, { $set: set }, { upsert: true });
}

const allowed = list => KEYS.filter(k => (list || []).includes(k));
const sectionList = keys => keys.map(key => ({ key, label: SECTIONS[key].label }));

module.exports = { KEYS, read, save, saveItem, deleteItem, allowed, sectionList };
