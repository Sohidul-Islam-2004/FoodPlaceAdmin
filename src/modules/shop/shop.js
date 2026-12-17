const mongoose = require('mongoose');

// দোকান: দোকানের নামে খাতা। প্রতিটি দোকানের নিচে কেনা আইটেম — নাম, পরিমাণ, দর; মোট টাকা = পরিমাণ × দর
const Shop = mongoose.models.Shop || mongoose.model('Shop', new mongoose.Schema({ name: String }, { timestamps: true }));
const itemSchema = new mongoose.Schema({ shop: String, date: String, name: String, qty: Number, rate: Number }, { timestamps: true });
itemSchema.index({ shop: 1, date: -1 });
const ShopItem = mongoose.models.ShopItem || mongoose.model('ShopItem', itemSchema);

const round = n => Math.round(n * 1000) / 1000;
const money = n => Math.round(n * 100) / 100;
const today = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10); // স্টকের দিন বাংলাদেশ সময় রাত ৩টায় বদলায় (UTC+6 − ৩ ঘণ্টা)
const nameKey = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
const cleanName = (v, what) => {
  const n = String(v || '').trim().slice(0, 80);
  if (!n) throw new Error(what + ' লিখুন');
  return n;
};
const num = (v, what, allowZero) => {
  if (v === '' || v == null) throw new Error(what + ' দিন');
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 1e9 || (!allowZero && n === 0)) throw new Error(what + ' সঠিক নয়');
  return n;
};
const dateOf = v => {
  const d = v === undefined || v === '' || v == null ? today() : String(v);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(new Date(d + 'T00:00:00Z').getTime())) throw new Error('তারিখ সঠিক নয়');
  if (d > today()) throw new Error('আজকের পরের তারিখ দেওয়া যাবে না');
  return d;
};
const okId = id => mongoose.isValidObjectId(id);
const view = i => ({ id: String(i._id), date: i.date, name: i.name, qty: i.qty, rate: i.rate, total: money(i.qty * i.rate) });

async function list() {
  const [shops, sums] = await Promise.all([
    Shop.find().sort({ name: 1 }).lean(),
    ShopItem.aggregate([{ $group: { _id: '$shop', count: { $sum: 1 }, total: { $sum: { $multiply: ['$qty', '$rate'] } }, last: { $max: '$date' } } }])
  ]);
  const by = new Map(sums.map(s => [s._id, s]));
  const rows = shops.map(s => { const x = by.get(String(s._id)) || {}; return { id: String(s._id), name: s.name, count: x.count || 0, total: money(x.total || 0), last: x.last || '' }; });
  return { shops: rows, total: money(rows.reduce((a, r) => a + r.total, 0)) };
}

async function detail(id) {
  if (!okId(id)) throw new Error('দোকান সঠিক নয়');
  const shop = await Shop.findById(id).lean();
  if (!shop) throw new Error('দোকান পাওয়া যায়নি');
  const items = (await ShopItem.find({ shop: String(shop._id) }).sort({ date: -1, _id: -1 }).lean()).map(view);
  return { shop: { id: String(shop._id), name: shop.name }, items, total: money(items.reduce((a, i) => a + i.total, 0)) };
}

async function saveShop(body) {
  const name = cleanName(body.name, 'দোকানের নাম');
  const all = await Shop.find().lean();
  if (all.some(s => nameKey(s.name) === nameKey(name) && String(s._id) !== String(body.id))) throw new Error('এই নামে দোকান আগে থেকেই আছে');
  if (body.id != null && body.id !== '') {
    if (!okId(body.id) || !(await Shop.exists({ _id: body.id }))) throw new Error('দোকান সঠিক নয়');
    await Shop.updateOne({ _id: body.id }, { $set: { name } });
    return String(body.id);
  }
  return String((await Shop.create({ name }))._id);
}

async function deleteShop(id) {
  if (!okId(id) || !(await Shop.exists({ _id: id }))) throw new Error('দোকান সঠিক নয়');
  await ShopItem.deleteMany({ shop: String(id) });
  await Shop.deleteOne({ _id: id });
}

async function addItem(body) {
  if (!okId(body.shop) || !(await Shop.exists({ _id: body.shop }))) throw new Error('দোকান সঠিক নয়');
  await ShopItem.create({ shop: String(body.shop), date: dateOf(body.date), name: cleanName(body.name, 'আইটেমের নাম'), qty: round(num(body.qty, 'পরিমাণ')), rate: money(num(body.rate, 'দর', true)) });
}

// যে ঘরগুলো পাঠানো হয়েছে শুধু সেগুলো বদলায়
async function saveItem(body) {
  if (!okId(body.id) || !(await ShopItem.exists({ _id: body.id }))) throw new Error('আইটেম সঠিক নয়');
  const set = {};
  if (body.name !== undefined) set.name = cleanName(body.name, 'আইটেমের নাম');
  if (body.qty !== undefined) set.qty = round(num(body.qty, 'পরিমাণ'));
  if (body.rate !== undefined) set.rate = money(num(body.rate, 'দর', true));
  if (body.date !== undefined) set.date = dateOf(body.date);
  if (Object.keys(set).length) await ShopItem.updateOne({ _id: body.id }, { $set: set });
}

async function deleteItem(id) {
  if (!okId(id)) throw new Error('আইটেম সঠিক নয়');
  await ShopItem.deleteOne({ _id: id });
}

module.exports = { list, detail, saveShop, deleteShop, addItem, saveItem, deleteItem };
