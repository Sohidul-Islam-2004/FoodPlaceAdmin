// ব্রাউজারের পাঠানো লাইন বিশ্বাস না করে মেনুর দামের সাথে মিলিয়ে দেখা।
const { unitPrice, stars } = require('../../../public/shared/js/calc');

const MAX_LINES = 500, MAX_QTY = 10000, MAX_PRICE = 1e6;
const fail = (message, code) => Object.assign(new Error(message), { status: code === 'PRICE_CHANGED' ? 409 : 400, code });
const priceKey = (name, price) => name + '\u0000' + price;

function checkShape(lines) {
  if (!Array.isArray(lines)) return;
  if (lines.length > MAX_LINES) throw fail('বিলে অনেক বেশি লাইন');
  for (const l of lines.filter(Boolean)) {
    const price = Number(l.price), qty = Number(l.qty);
    if (!String(l.name || '').trim() || String(l.name).length > 200) throw fail('আইটেমের নাম সঠিক নয়');
    if (!Number.isFinite(price) || price < 0 || price > MAX_PRICE) throw fail(`"${l.name}"-এর দাম সঠিক নয়`);
    if (!Number.isFinite(qty) || qty <= 0 || qty > MAX_QTY) throw fail(`"${l.name}"-এর পরিমাণ সঠিক নয়`);
  }
}

// lines: clean() করা লাইন; trusted: এই বিলেই আগে সেভ হওয়া লাইন (পুরনো দাম বৈধ)।
// মেনুর আইটেমের দাম না মিললে বাতিল; special সবসময় মেনু থেকে; মেনুতে নেই এমন লাইন custom: true হয়ে থাকে।
function authoritativeLines(lines, items, section, trusted = []) {
  const menu = new Map();
  for (const item of items) {
    const variants = item.variants || [];
    for (const v of variants) {
      const name = String(item.name) + (variants.length > 1 ? ' (' + v.label + ')' : '');
      const entry = menu.get(name) || { prices: new Map() };
      entry.prices.set(unitPrice(v, section, item.section || 'bangla'), stars(item.special));
      menu.set(name, entry);
    }
  }
  const known = new Map((trusted || []).map(l => [priceKey(String(l.name), Number(l.price)), l]));
  return lines.map(line => {
    const old = known.get(priceKey(line.name, line.price));
    if (old) return { ...line, special: stars(old.special), ...(old.custom && { custom: true }) };
    const entry = menu.get(line.name);
    // মেনুতে দাম বসানো না থাকলে (০) ক্যাশিয়ারের লেখা দামই চলে, কাস্টম হিসেবে
    if (!entry || [...entry.prices.keys()].every(p => !p)) {
      // কাস্টম আইটেম: মেনুর বেস নামের সাথে মিললে special সেখান থেকে (ক্যাশিয়ার স্ক্রিনের নিয়মের মতো)
      const base = items.find(i => String(i.name) === line.name);
      return { ...line, special: stars(base && base.special), custom: true };
    }
    if (!entry.prices.has(line.price))
      throw fail(`"${line.name}"-এর দাম মেনুর সাথে মিলছে না। মেনু নতুন করে আনা হচ্ছে, মোট দেখে আবার সেভ করুন। (কাস্টম আইটেম হলে অন্য নাম দিন)`, 'PRICE_CHANGED');
    return { ...line, special: entry.prices.get(line.price) };
  });
}

module.exports = { checkShape, authoritativeLines };
