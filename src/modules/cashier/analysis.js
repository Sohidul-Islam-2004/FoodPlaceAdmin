// বিক্রি বিশ্লেষণের হিসাব (ডাটাবেস ছাড়া শুধু গণনা, তাই আলাদা করে টেস্ট করা যায়)
const { bizDay } = require('../../utils/bizDay');

const money = n => Math.round(n * 100) / 100;
const bdHour = d => new Date(new Date(d).getTime() + 6 * 36e5).getUTCHours();

function totals(bills) {
  const t = { sales: 0, net: 0, bills: bills.length, qty: 0, discount: 0, bonus: 0 };
  for (const b of bills) {
    t.sales += +b.total || 0;
    t.net += +(b.actualSell ?? b.total) || 0;
    t.discount += +b.discount?.amount || 0;
    t.bonus += +b.totalBonus || 0;
    for (const l of b.lines || []) t.qty += +l.qty || 0;
  }
  for (const k of Object.keys(t)) t[k] = money(t[k]);
  t.average = t.bills ? money(t.sales / t.bills) : 0;
  return t;
}

// dates: সময়সীমার সব ব্যবসার দিন
function analyse(bills, dates) {
  const days = new Map(dates.map(date => [date, { date, sales: 0, bills: 0 }]));
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, sales: 0, bills: 0 }));
  const items = new Map();
  for (const b of bills) {
    for (const slot of [days.get(bizDay(b.createdAt)), hours[bdHour(b.createdAt)]]) {
      if (slot) { slot.sales += +b.total || 0; slot.bills++; }
    }
    for (const l of b.lines || []) {
      const qty = +l.qty || 0;
      const item = items.get(l.name) || { name: l.name, qty: 0, amount: 0 };
      item.qty += qty; item.amount += qty * (+l.price || 0);
      items.set(l.name, item);
    }
  }
  const round = list => list.map(x => ({ ...x, sales: money(x.sales) }));
  return {
    totals: totals(bills),
    days: round([...days.values()]),
    hours: round(hours),
    items: [...items.values()].map(x => ({ ...x, qty: money(x.qty), amount: money(x.amount) })).sort((a, b) => b.qty - a.qty || b.amount - a.amount)
  };
}

// সেরা খাবারের দুই তালিকা: খাবার কোন মেনুতে আছে সেই অনুযায়ী (চাইনিজ বিলে বাংলা খাবার থাকলেও বাংলা তালিকায়)
// menu: Item তালিকা, categories: Category তালিকা
function topByMenu(bills, menu, categories) {
  const catSection = new Map(categories.map(c => [c.name, c.section]));
  const menuOf = new Map(); // বিলের লাইনে যে নাম থাকে → কোন কোন মেনুতে আছে
  for (const item of menu) {
    const section = catSection.get(item.category) || item.section || 'bangla';
    const variants = item.variants || [];
    for (const name of [item.name, ...(variants.length > 1 ? variants.map(v => `${item.name} (${v.label})`) : [])]) {
      menuOf.set(name, (menuOf.get(name) || new Set()).add(section));
    }
  }
  const top = { bangla: new Map(), chinese: new Map() };
  for (const b of bills) {
    for (const l of b.lines || []) {
      // দুই মেনুতেই থাকা বা মেনুতে না থাকা (কাস্টম) আইটেম বিলের বিভাগে যায়
      const found = menuOf.get(l.name);
      const key = found?.size === 1 ? [...found][0] : b.section === 'chinese' ? 'chinese' : 'bangla';
      const item = top[key].get(l.name) || { name: l.name, qty: 0, amount: 0 };
      item.qty += +l.qty || 0; item.amount += (+l.qty || 0) * (+l.price || 0);
      top[key].set(l.name, item);
    }
  }
  return Object.fromEntries(Object.entries(top).map(([k, items]) => [k, [...items.values()].map(x => ({ ...x, qty: money(x.qty), amount: money(x.amount) })).sort((x, y) => y.qty - x.qty || y.amount - x.amount)]));
}

module.exports = { analyse, totals, topByMenu };
