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

// কিচেনে পাঠানো কোনো পিস বিল থেকে বাদ পড়েছে কি না
function removedSent(lines, kots) {
  const have = new Map();
  (Array.isArray(lines) ? lines : []).filter(Boolean).forEach(l => have.set(key(l), (have.get(key(l)) || 0) + Math.max(1, +l.qty || 1)));
  (kots || []).forEach(t => t.items.forEach(x => have.set(key(x), (have.get(key(x)) || 0) - x.qty)));
  return [...have.values()].some(v => v < 0);
}

// কিচেনে যাওয়া আইটেম ক্যাশিয়ার সরালে টিকেট থেকেও ততটুকু কমে (নতুন টিকেট থেকে আগে)
function trimTickets(lines, kots, name, parcel) {
  const k = key({ name, parcel });
  const left = lines.filter(l => key(l) === k).reduce((s, l) => s + l.qty, 0);
  let extra = kots.reduce((s, t) => s + t.items.reduce((a, x) => a + (key(x) === k ? x.qty : 0), 0), 0) - left;
  for (let i = kots.length - 1; i >= 0; i--) {
    for (const x of kots[i].items) {
      if (extra <= 0 || key(x) !== k) continue;
      const cut = Math.min(x.qty, extra);
      x.qty -= cut; extra -= cut;
    }
    kots[i].items = kots[i].items.filter(x => x.qty > 0);
  }
  return kots; // খালি টিকেটও থাকে, নইলে পরের টিকেট নম্বর আবার ব্যবহার হতো
}

module.exports = { newTickets, removedSent, trimTickets };
