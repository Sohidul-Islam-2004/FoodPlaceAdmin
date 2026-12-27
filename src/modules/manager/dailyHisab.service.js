const mongoose = require('mongoose');

const BD_OFFSET_MS = 6 * 3600 * 1000;
const AUTO_KEYS = ['breakfast', 'lunch', 'dinner', 'chinese'];

const BANGLA_BREAKFAST_SLOTS = [
  'সকাল ৬টা – ৭টা',
  'সকাল ৭টা – ৮টা',
  'সকাল ৮টা – ৯টা',
  'সকাল ৯টা – ১০টা',
  'সকাল ১০টা – ১১টা',
  'সকাল ১১টা – ১২টা'
];
const BANGLA_LUNCH_SLOTS = [
  'দুপুর ১২টা – ১টা',
  'দুপুর ১টা – ২টা',
  'দুপুর ২টা – ৩টা',
  'বিকাল ৩টা – ৪টা',
  'বিকাল ৪টা – ৫টা'
];
const BANGLA_DINNER_SLOTS = [
  'সন্ধ্যা ৫টা – ৬টা',
  'সন্ধ্যা ৬টা – ৭টা',
  'সন্ধ্যা ৭টা – ৮টা',
  'রাত ৮টা – ৯টা',
  'রাত ৯টা – ১০টা',
  'রাত ১০টা – ১১টা',
  'রাত ১১টা – ১২টা',
  'ক্লোজিং সেল'
];
const CHINESE_SLOTS = [
  'সকাল ৬টা – দুপুর ১২টা',
  'দুপুর ১২টা – বিকাল ৫টা',
  'বিকাল ৫টা – সন্ধ্যা ৬টা',
  'সন্ধ্যা ৬টা – রাত ৮টা',
  'রাত ৮টা – রাত ১০টা',
  'রাত ১০টা – রাত ১১টা',
  'ক্লোজিং সেল'
];
// [শুরু, শেষ) ঘণ্টা (বাংলাদেশ সময়) — CHINESE_SLOTS-এর একই ক্রমে; এর বাইরে (রাত ১১টার পর) ক্লোজিং সেল
const CHINESE_HOURS = [[6, 12], [12, 17], [17, 18], [18, 20], [20, 22], [22, 23]];

const round2 = n => Math.round((+n || 0) * 100) / 100;
const normLabel = s => String(s || '').trim().replace(/\s*[-–—]\s*/g, '–').replace(/\s+/g, ' ');
const isChineseSellRow = row => String((row && row.label) || '').trim() === 'চাইনিজ সেল';

function sumRows(rows) {
  return (rows || []).reduce((total, row) => total + (+row.amount || 0), 0);
}

function slotForBill(section, createdAt) {
  const d = new Date(createdAt);
  if (Number.isNaN(d.getTime())) return null;
  const bd = new Date(d.getTime() + BD_OFFSET_MS);
  const hour = bd.getUTCHours();
  const sec = section === 'chinese' ? 'chinese' : 'bangla';
  if (sec === 'chinese') {
    const i = CHINESE_HOURS.findIndex(([from, to]) => hour >= from && hour < to);
    const label = i >= 0 ? CHINESE_SLOTS[i] : 'ক্লোজিং সেল';
    return { key: 'chinese', label, section: 'chinese' };
  }
  if (hour >= 6 && hour <= 11) return { key: 'breakfast', label: BANGLA_BREAKFAST_SLOTS[hour - 6], section: 'bangla' };
  if (hour >= 12 && hour <= 16) return { key: 'lunch', label: BANGLA_LUNCH_SLOTS[hour - 12], section: 'bangla' };
  if (hour >= 17 && hour <= 23) return { key: 'dinner', label: BANGLA_DINNER_SLOTS[hour - 17], section: 'bangla' };
  return { key: 'dinner', label: 'ক্লোজিং সেল', section: 'bangla' };
}

function emptyCashierDay() {
  return {
    slots: { breakfast: {}, lunch: {}, dinner: {}, chinese: {} },
    totals: { bangla: 0, chinese: 0, total: 0 },   // আয় = actualSell (ওয়েটার বোনাস বাদে রেস্টুরেন্টের নিট বিক্রি)
    counts: { bangla: 0, chinese: 0, total: 0 },
    bonus: { bangla: 0, chinese: 0, total: 0 },    // ওয়েটার বোনাস (totalBonus) আলাদা
    gross: { bangla: 0, chinese: 0, total: 0 }     // গ্রাহকের বিলের মোট (grandTotal) — মিলিয়ে দেখার জন্য
  };
}

// আয় = actualSell। actualSell নেই এমন পুরনো বিলে আগের মতোই total ধরা হয় (পুরনো হিসাব বদলায় না)
const billRevenue = bill => round2(bill && bill.actualSell != null ? bill.actualSell : bill && bill.total);
const BILL_PROJECTION = { total: 1, actualSell: 1, totalBonus: 1, section: 1, createdAt: 1 };

function addBillToSummary(summary, bill) {
  const gross = round2(bill && bill.total);
  if (!(gross > 0)) return;
  const amt = billRevenue(bill);
  const bonus = bill.actualSell != null ? round2(bill.totalBonus) : 0;
  const hit = slotForBill(bill.section, bill.createdAt);
  if (!hit) return;
  const bucket = summary.slots[hit.key];
  const cur = bucket[hit.label] || (bucket[hit.label] = { amount: 0, count: 0 });
  cur.amount = round2(cur.amount + amt);
  cur.count += 1;
  summary.totals[hit.section] = round2(summary.totals[hit.section] + amt);
  summary.totals.total = round2(summary.totals.total + amt);
  summary.counts[hit.section] += 1;
  summary.counts.total += 1;
  summary.bonus[hit.section] = round2(summary.bonus[hit.section] + bonus);
  summary.bonus.total = round2(summary.bonus.total + bonus);
  summary.gross[hit.section] = round2(summary.gross[hit.section] + gross);
  summary.gross.total = round2(summary.gross.total + gross);
}

function getBillsCollection() {
  if (mongoose.connection.readyState !== 1) return null;
  const menuDb = mongoose.connection.useDb(process.env.MENU_DB_NAME || 'FoodPlace', { useCache: true });
  return menuDb.collection('bills');
}

async function getCashierDaySales(date) {
  const summary = emptyCashierDay();
  const col = getBillsCollection();
  if (!col) return summary;
  const start = new Date(date + 'T00:00:00+06:00');
  const end = new Date(date + 'T23:59:59.999+06:00');
  const bills = await col.find(
    { status: { $ne: 'open' }, voidedAt: null, held: { $ne: true }, createdAt: { $gte: start, $lte: end } }, // সরানো ও ডিলিট করা বিল বাদ
    { projection: BILL_PROJECTION }
  ).toArray();
  for (const b of bills) addBillToSummary(summary, b);
  return summary;
}

async function getCashierMonthSales(ym) {
  const byDate = new Map();
  const col = getBillsCollection();
  if (!col) return byDate;
  const [Y, M] = ym.split('-').map(Number);
  const lastDay = String(new Date(Y, M, 0).getDate()).padStart(2, '0');
  const start = new Date(`${ym}-01T00:00:00+06:00`);
  const end = new Date(`${ym}-${lastDay}T23:59:59.999+06:00`);
  const bills = await col.find(
    { status: { $ne: 'open' }, voidedAt: null, held: { $ne: true }, createdAt: { $gte: start, $lte: end } }, // সরানো ও ডিলিট করা বিল বাদ
    { projection: BILL_PROJECTION }
  ).toArray();
  for (const b of bills) {
    const d = new Date(b.createdAt);
    if (Number.isNaN(d.getTime())) continue;
    const dateKey = new Date(d.getTime() + BD_OFFSET_MS).toISOString().slice(0, 10);
    let day = byDate.get(dateKey);
    if (!day) {
      day = emptyCashierDay();
      byDate.set(dateKey, day);
    }
    addBillToSummary(day, b);
  }
  return byDate;
}

function mergeCashierIntoSheet(sheet, cashier, { saved = false, force = false } = {}) {
  const out = {};
  for (const [k, rows] of Object.entries(sheet)) {
    out[k] = (rows || []).map(r => ({
      label: r.label || '',
      amount: round2(r.amount),
      source: ['cashier', 'manual', 'advance'].includes(r.source) ? r.source : ''
    }));
  }

  const cSlots = (cashier && cashier.slots) || {};
  for (const key of AUTO_KEYS) {
    const slotMap = cSlots[key] || {};
    const entries = Object.entries(slotMap);
    if (key === 'chinese' && !out.chinese.length && entries.length > 0) {
      out.chinese = CHINESE_SLOTS.map(label => ({ label, amount: 0, source: '' }));
    }
    const byNorm = new Map(entries.map(([label, info]) => [normLabel(label), { label, amount: round2(info.amount), count: info.count || 0 }]));
    const matched = new Set();

    out[key] = (out[key] || []).map(r => {
      const nk = normLabel(r.label);
      const hit = byNorm.get(nk);
      const autoAmt = hit ? hit.amount : 0;
      const src = r.source || '';
      if (hit) matched.add(nk);

      if (force) {
        if (hit || src === 'cashier') {
          return { label: r.label, amount: autoAmt, source: autoAmt > 0 ? 'cashier' : '' };
        }
        return r;
      }

      if (src === 'manual') return r; // ম্যানেজার হাতে এডিট করলে কখনোই নিজে বদলাবে না
      if (src === 'cashier') {
        return { label: r.label, amount: autoAmt, source: autoAmt > 0 ? 'cashier' : '' };
      }
      if (autoAmt > 0 && (!saved || r.amount === 0)) {
        return { label: r.label, amount: autoAmt, source: 'cashier' };
      }
      if (saved && r.amount > 0 && autoAmt > 0 && Math.abs(r.amount - autoAmt) < 0.01) {
        return { label: r.label, amount: r.amount, source: 'cashier' };
      }
      return r;
    });

    for (const [nk, hit] of byNorm.entries()) {
      if (!matched.has(nk) && hit.amount > 0) {
        out[key].push({ label: hit.label, amount: hit.amount, source: 'cashier' });
      }
    }
  }

  // চাইনিজ আয়ের যোগফল স্বয়ংক্রিয়ভাবে 'চাইনিজ সেল'-এ বসানো হবে
  if (out.chinese && out.chinese.length > 0) {
    const chineseTotal = round2(sumRows(out.chinese));
    const other = out.other || (out.other = []);
    const idx = other.findIndex(isChineseSellRow);
    if (idx >= 0) other[idx].amount = chineseTotal;
    else other.splice(Math.min(1, other.length), 0, { label: 'চাইনিজ সেল', amount: chineseTotal, source: '' });
  }

  return out;
}

// ফাউন্ডেশনের 'স্টাফ বেতন' সারিতে মাসের/দিনের স্টাফ বেতন আগেই ধরা থাকে; তাই 'স্টাফ খরচ + বেতন + অগ্রিম'-এর যোগফল সেখান থেকে বাদ যায় (দুবার গোনা এড়াতে)
const isStaffSalaryRow = row => {
  const s = String((row && row.label) || '').trim().normalize('NFC');
  return s === 'স্টাফ বেতন'.normalize('NFC') || s === 'Staff Salary';
};
function staffDeduction(sheet) {
  const row = (sheet.foundation || []).find(isStaffSalaryRow);
  if (!row) return 0;
  return round2(Math.min(sumRows(sheet.staffCost), Math.max(+row.amount || 0, 0)));
}

// দোকান ভাড়া + মহিলা বেতন (Excel-এর ১৬,০০০ + ৮০০): ম্যানেজমেন্ট হিসাবে ফাউন্ডেশন থেকে বাদ যায়
const SHOP_LABELS = ['দৈনিক দোকান ভাড়া', 'মহিলা দৈনিক বেতন - ২ জন', 'Daily Shop Rent', 'Mohila Daily Salary - 2 Person'].map(s => s.normalize('NFC'));
const isShopRow = row => SHOP_LABELS.includes(String((row && row.label) || '').trim().normalize('NFC'));

// Excel শিটের ডান পাশের সমাপনী হিসাব
function closingTotals(sheet, t) {
  const shopRent = round2(sumRows((sheet.foundation || []).filter(isShopRow)));
  const management = round2(t.foundation - shopRent);
  const gross = round2(t.totalSell - t.running - t.partyCost);
  const due = round2(sumRows(sheet.due));
  const dueCollect = round2(sumRows(sheet.dueCollect));
  const less = round2(sumRows(sheet.less));
  const todayDeposit = round2(management + t.balance);
  const bankDeposit = round2(todayDeposit - due + dueCollect);
  const partyDeposit = round2(t.partyCost + bankDeposit);
  const pct = n => t.totalSell ? round2(n / t.totalSell * 100) : 0;
  return {
    shopRent, management, gross, totalBuy: round2(t.running + t.partyCost), foundationNoShop: round2(t.foundationRaw - shopRent),
    due, dueCollect, less, stock: round2(sumRows(sheet.stock)), todayDeposit, bankDeposit, partyDeposit, remain: round2(partyDeposit - less),
    grossPct: pct(gross), netPct: pct(t.balance)
  };
}

// বেতন শিটে অগ্রিম কমলে/বাড়লে কোন তারিখে কত — বাড়লে আজকের তারিখে, কমলে সবচেয়ে নতুন এন্ট্রি থেকে কাটে
function applyAdvanceDelta(log, delta, date) {
  const out = (log || []).map(e => ({ date: e.date, amount: round2(e.amount) })).sort((a, b) => a.date.localeCompare(b.date));
  if (delta > 0) {
    const today = out.find(e => e.date === date);
    if (today) today.amount = round2(today.amount + delta);
    else out.push({ date, amount: round2(delta) });
  }
  let cut = round2(-delta);
  for (let i = out.length - 1; i >= 0 && cut > 0; i--) {
    const take = Math.min(cut, out[i].amount);
    out[i].amount = round2(out[i].amount - take);
    cut = round2(cut - take);
  }
  return out.filter(e => e.amount > 0);
}

// ওই দিনের অগ্রিমগুলো 'স্টাফ খরচ + বেতন + অগ্রিম' অংশের শুরুতে বসে; পুরনো অটো সারি বাদ (বেতন শিটই আসল হিসাব)
function withAdvances(sheet, advances) {
  const own = (sheet.staffCost || []).filter(r => r.source !== 'advance');
  const auto = (advances || []).map(a => ({ label: a.label.slice(0, 120), amount: round2(a.amount), source: 'advance' }));
  return { ...sheet, staffCost: [...auto, ...own] };
}

function sheetTotals(sheet) {
  const breakfast = sumRows(sheet.breakfast);
  const lunch = sumRows(sheet.lunch);
  const dinner = sumRows(sheet.dinner);
  const chineseRows = sheet.chinese || [];
  const otherRows = sheet.other || [];
  const chinese = chineseRows.length
    ? sumRows(chineseRows)
    : sumRows(otherRows.filter(isChineseSellRow));
  const otherManual = sumRows(otherRows.filter(r => !isChineseSellRow(r)));
  const other = otherManual + chinese;
  const foundationRaw = sumRows(sheet.foundation);
  const staffDeduct = staffDeduction(sheet);
  const foundation = round2(foundationRaw - staffDeduct);
  const running = sumRows(sheet.running);
  const partyCost = sumRows(sheet.party);
  const purchase = sumRows(sheet.purchase);
  const staffCost = sumRows(sheet.staffCost);
  const bangla = breakfast + lunch + dinner;
  const totalSell = bangla + other;
  const totalCost = partyCost + purchase + foundation + running + staffCost;

  const totals = {
    breakfast,
    lunch,
    dinner,
    bangla,
    chinese,
    other,
    totalSell,
    foundation,
    foundationRaw,
    staffDeduct,
    running,
    fr: foundation + running,
    partyCost,
    purchase,
    staffCost,
    totalCost,
    balance: totalSell - totalCost
  };
  return { ...totals, ...closingTotals(sheet, totals) };
}

module.exports = {
  BANGLA_BREAKFAST_SLOTS,
  BANGLA_LUNCH_SLOTS,
  BANGLA_DINNER_SLOTS,
  CHINESE_SLOTS,
  AUTO_KEYS,
  isChineseSellRow,
  applyAdvanceDelta,
  withAdvances,
  isStaffSalaryRow,
  staffDeduction,
  normLabel,
  slotForBill,
  emptyCashierDay,
  getCashierDaySales,
  getCashierMonthSales,
  mergeCashierIntoSheet,
  sheetTotals
};