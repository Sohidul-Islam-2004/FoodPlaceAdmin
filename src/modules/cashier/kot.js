// KOT (কিচেন অর্ডার টিকেট): আগে যা পাঠানো হয়েছে তা বাদ দিয়ে শুধু নতুন আইটেম, রান্নাঘর (বিভাগ) অনুযায়ী আলাদা
const KITCHENS = ['bangla', 'chinese'];
const key = x => String(x.name) + '|' + !!x.parcel;

function newTickets(lines, kots, at = new Date()) {
  const sent = new Map();
  (kots || []).forEach(t => t.items.forEach(x => sent.set(key(x), (sent.get(key(x)) || 0) + x.qty)));
  const items = { bangla: [], chinese: [] };
  (Array.isArray(lines) ? lines : []).filter(Boolean).forEach(line => {
    const have = sent.get(key(line)) || 0, qty = Math.max(1, +line.qty || 1);
    const used = Math.min(have, qty);
    sent.set(key(line), have - used);
    if (qty > used) items[line.kitchen === 'chinese' ? 'chinese' : 'bangla'].push({ name: String(line.name), qty: qty - used, parcel: !!line.parcel });
  });
  let no = (kots || []).length;
  return KITCHENS.filter(k => items[k].length).map(k => ({ id: String(++no), kitchen: k, sentAt: at, doneAt: null, items: items[k] }));
}

module.exports = { newTickets };
