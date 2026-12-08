const mongoose = require('mongoose');

const split = (from, text) => text.split('|').map((name, i) => ({ id: from + i, name }));
const SECTIONS = {
  bangla: { label: 'বাংলা সেকশন', items: split(1, 'খাশির কাচ্চি|খাশির ভুনা|খাশির কলিজি|খাশির মাথা|খাশির পায়া|গরুর নেহারী|গরুর কাচ্চি|গরু ভুনা|গরুর তেহারী|দেশি মুরগি|লেয়ার মুরগী|কর্ক মুরগী|চিনি-গুড়া চাউল|মিনিকেট চাউল|মুরগীর ডিম|টিস্যু - ছোট|টিস্যু - বড়|ময়দা|তেহারী বক্স|বিরিয়ানির বক্স|গ্রীল ফুল বক্স|গ্রীল হাফ বক্স|চাইনিজ বিল বই|বাংলা বিল বই|কিউটি বই|বড় কাপড়ের ব্যাগ|ছোট কাপড়ের ব্যাগ|পিৎজা বক্স|পানি ৫০০ মি.লি.|পানি ১০০০ মি.লি.|পানি ২০০০ মি.লি.|কোক ২৫০ মি.লি.|7-আপ ২৫০ মি.লি.|স্প্রাইট ২৫০ মি.লি.|কোক কাচের বোতল|রুই মাছ|পোয়া মাছ|বোয়াল মাছ|শিং মাছ|আই মাছ|লাকড়ি|সিলিন্ডার গ্যাস|বেকিং + কাষ্টার|ডিসওয়াশ সামগ্রী|টক দই|মিষ্টি দই|কাপ দই') },
  kabab: { label: 'কাবাব সেকশন', items: split(47, 'গরুর কাবাব|গ্রীল মুরগী|তান্দুরী|টিক্কা|বডি|নরমাল সস্|কয়লা') },
  chinese: { label: 'চাইনিজ কিচেন', items: split(54, 'গ্রীল মুরগী|কর্ক মুরগী|থাই মুরগী|গরুর কাবাব|মুরগীর ডিম|হাসের ডিম|ছোলা চিংড়ি|রুপচাদা মাছ|চিলি সস|ড্রাগন নুডুলস|থাই নুডুলস|পাস্তা|মেগি সস|কিকোমিন সস|ওয়েস্টার সস্|ফিশ সস্|ছিছিম অয়েল|সুইটকন|বেবিকন|মাশরুম|কালো অলিব|চাট মসলা|বার্গার বন|সেন্ডুইস রুটি|স্লাইচিস|অনথন|মজারুলা চিজ') }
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

// ডিফল্ট নামের ওপর ম্যানেজারের বদলানো নাম ও নতুন আইটেম
const Item = mongoose.models.InventoryItem || mongoose.model('InventoryItem', new mongoose.Schema({ section: String, id: Number, name: String }));
async function items(section) {
  const map = new Map(SECTIONS[section].items.map(i => [i.id, i.name]));
  const saved = await Item.find({ section }).sort('id').lean();
  saved.forEach(x => map.set(x.id, x.name));
  return [...map].map(([id, name]) => ({ id, name }));
}

// id থাকলে নাম বদলায়, না থাকলে নতুন সারি
async function saveItem(body) {
  const { section } = body, name = String(body.name || '').trim().slice(0, 80);
  if (!KEYS.includes(section) || !name) throw new Error('আইটেমের নাম দিন');
  if (body.id != null && !(await items(section)).some(i => i.id === body.id)) throw new Error('আইটেম সঠিক নয়');
  await Item.updateOne({ section, id: body.id ?? Date.now() }, { $set: { name } }, { upsert: true });
}

// পূর্বের স্টক = আগের দিনের অবশিষ্ট স্টক; দরও আগের দিন থেকে আসে
async function read(date, section) {
  const docs = await Inventory.find({ section, date: { $lte: date } }).sort('date').lean();
  const first = SECTIONS[section].items[0].id;
  const rows = (await items(section)).map((item, index) => {
    let stock = 0, rate = 0, history = false, today = {};
    for (const d of docs) {
      const x = (d.rows || {})['i' + item.id];
      if (d.date === date) { today = x || {}; continue; }
      if (!x) continue;
      const total = (history ? stock : x.p || 0) + (x.n || 0);
      stock = round(x.l ?? total - (x.u || 0));
      rate = x.r ?? rate;
      history = true;
    }
    return { ...item, no: first + index, history, p: history ? stock : today.p ?? null, n: today.n ?? null, l: today.l ?? null, r: today.r ?? rate };
  });
  return { date, section, rows };
}

async function save(date, body) {
  const { section, id } = body;
  if (!KEYS.includes(section) || !(await items(section)).some(i => i.id === id)) throw new Error('আইটেম সঠিক নয়');
  const row = { p: num(body.p), n: num(body.n), l: num(body.l), r: num(body.r) };
  await Inventory.updateOne({ date, section }, { $set: { ['rows.i' + id]: row } }, { upsert: true });
}

const allowed = list => KEYS.filter(k => (list || []).includes(k));
const sectionList = keys => keys.map(key => ({ key, label: SECTIONS[key].label }));

module.exports = { KEYS, read, save, saveItem, allowed, sectionList };
