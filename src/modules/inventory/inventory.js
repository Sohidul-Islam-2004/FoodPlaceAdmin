const mongoose = require('mongoose');
const { KEYS, sectionList } = require('./sections');
const main = require('./mainstock');

// ইনভেন্টরি: ৭টি ক্যাটাগরি। প্রতিটিতে মূল ভাণ্ডারের আইটেম বেছে নেওয়া হয়,
// আর প্রতিদিনের জন্য শুধু দুটি সংখ্যা: কত দেওয়া হয়েছে, কত ফেরত আনা হয়েছে।
// দেওয়া → মূল ভাণ্ডারের খরচ বাড়ে; ফেরত → কমে (হিসাব mainstock.js-এ)।
const linkSchema = new mongoose.Schema({ section: String, item: Number, ord: Number });
linkSchema.index({ section: 1, item: 1 }, { unique: true });
const Link = mongoose.models.InventoryLink || mongoose.model('InventoryLink', linkSchema);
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
  if (await Meta.exists({ key: 'links-v1' })) return;
  const old = await Legacy.find({ section: { $in: ['main', ...KEYS] } }).sort('id').lean();
  for (const it of old) {
    const item = await main.ensureItem(it.name);
    if (item != null && KEYS.includes(it.section)) await Link.updateOne({ section: it.section, item }, { $setOnInsert: { ord: it.id } }, { upsert: true });
  }
  await Meta.create({ key: 'links-v1' });
})().catch(e => { ready = null; throw e; }));

const checkSection = section => { if (!KEYS.includes(section)) throw new Error('সেকশন সঠিক নয়'); };

async function read(date, section) {
  await ensureReady();
  checkSection(section);
  const [links, logs, all] = await Promise.all([
    Link.find({ section }).sort({ ord: 1, item: 1 }).lean(),
    main.Log.find({ section, date }).lean(),
    main.MItem.find().sort('id').lean()
  ]);
  const names = new Map(all.map(i => [i.id, i.name])), unitLabel = i => main.UNITS[main.unitOf(i.unit)], units = new Map(all.map(i => [i.id, unitLabel(i)])), byItem = new Map(logs.map(l => [l.item, l]));
  const rows = links.filter(l => names.has(l.item)).map((l, i) => {
    const x = byItem.get(l.item) || {};
    return { id: l.item, no: i + 1, name: names.get(l.item), unitLabel: units.get(l.item), given: x.given ?? null, returned: x.returned ?? null };
  });
  const used = new Set(links.map(l => l.item));
  return { date, section, rows, catalog: all.filter(i => !used.has(i.id)).map(i => ({ id: i.id, name: i.name, unitLabel: unitLabel(i) })) };
}

// শুধু যে ঘরগুলো পাঠানো হয়েছে সেগুলোই বদলায়
async function save(date, body) {
  await ensureReady();
  const { section, id } = body;
  checkSection(section);
  if (date > main.today()) throw new Error('আজকের পরের তারিখে দেওয়া যাবে না');
  if (!Number.isSafeInteger(id) || !(await Link.exists({ section, item: id }))) throw new Error('আইটেম সঠিক নয়');
  const before = await main.Log.findOne({ date, section, item: id }).lean();
  const next = { given: before ? before.given ?? null : null, returned: before ? before.returned ?? null : null };
  let touched = false;
  for (const f of ['given', 'returned']) if (body[f] !== undefined) { next[f] = num(body[f]); touched = true; }
  if (!touched) return;
  const write = async v => {
    if (!v || ((v.given ?? null) === null && (v.returned ?? null) === null)) return main.Log.deleteOne({ date, section, item: id });
    return main.Log.updateOne({ date, section, item: id }, { $set: { given: v.given, returned: v.returned } }, { upsert: true });
  };
  await write(next);
  try { await main.validateItem(id); } catch (e) { await write(before); throw e; } // স্টক বা ফেরতের হিসাব না মিললে আগের অবস্থায় ফেরে
}

// ক্যাটাগরিতে মূল ভাণ্ডারের আইটেম যোগ (body: { section, item })
async function saveItem(body) {
  await ensureReady();
  const { section, item } = body;
  checkSection(section);
  if (!Number.isSafeInteger(item) || !(await main.MItem.exists({ id: item }))) throw new Error('মূল ভাণ্ডারের আইটেম বেছে নিন');
  if (await Link.exists({ section, item })) throw new Error('এই আইটেম আগে থেকেই আছে');
  await Link.create({ section, item, ord: Date.now() });
}

// ক্যাটাগরি থেকে সারি সরানো (মূল ভাণ্ডারের আইটেম থেকে যায়); দেওয়া/ফেরতের হিসাব থাকলে সরানো যাবে না
async function deleteItem(body) {
  await ensureReady();
  const { section, id } = body;
  checkSection(section);
  if (!Number.isSafeInteger(id) || !(await Link.exists({ section, item: id }))) throw new Error('আইটেম সঠিক নয়');
  if (await main.Log.exists({ section, item: id, $or: [{ given: { $gt: 0 } }, { returned: { $gt: 0 } }] }))
    throw new Error('এই আইটেমে দেওয়া/ফেরতের হিসাব আছে, তাই সারি সরানো যাবে না');
  await main.Log.deleteMany({ section, item: id });
  await Link.deleteOne({ section, item: id });
}

const allowed = list => KEYS.filter(k => (list || []).includes(k));

module.exports = { KEYS, read, save, saveItem, deleteItem, allowed, sectionList };
