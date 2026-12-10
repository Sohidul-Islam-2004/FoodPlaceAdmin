// টাকার ঘরে ইনলাইন হিসাব: 1400-400 লিখলে ১০০০ হয়। eval ছাড়া নিজস্ব পার্সার; বাংলা সংখ্যা, কমা ও ৳ চিহ্ন চলে।
(function () {
  const clean = v => String(v ?? '')
    .replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d))
    .replace(/[৳,\s]/g, '')
    .replace(/[×xX✕]/g, '*').replace(/÷/g, '/').replace(/[−–—]/g, '-');

  function parse(src) { // ছোট recursive-descent পার্সার: + - * / ( ) আর দশমিক
    let i = 0;
    const peek = () => src[i];
    function number() {
      const m = /^(\d+\.?\d*|\.\d+)/.exec(src.slice(i));
      if (!m) throw 0;
      i += m[0].length; return parseFloat(m[0]);
    }
    function factor() {
      if (peek() === '-') { i++; return -factor(); }
      if (peek() === '+') { i++; return factor(); }
      if (peek() === '(') { i++; const v = expr(); if (peek() !== ')') throw 0; i++; return v; }
      return number();
    }
    function term() {
      let v = factor();
      while (peek() === '*' || peek() === '/') {
        const op = src[i++], r = factor();
        if (op === '/' && r === 0) throw 0;
        v = op === '*' ? v * r : v / r;
      }
      return v;
    }
    function expr() {
      let v = term();
      while (peek() === '+' || peek() === '-') { const op = src[i++], r = term(); v = op === '+' ? v + r : v - r; }
      return v;
    }
    const v = expr();
    if (i !== src.length) throw 0;
    return v;
  }

  const hasOp = v => /[+\-*/()]/.test(clean(v).replace(/^-/, ''));
  const pending = v => /[+\-*/(]$/.test(clean(v)); // লেখা চলছে (যেমন "1400-")
  // খালি = ০; ভুল বা ঋণাত্মক = NaN। lenient হলে শেষের চিহ্ন বাদ দিয়ে হিসাব করে
  function value(v, lenient) {
    let s = clean(v);
    if (lenient) s = s.replace(/[+\-*/(]+$/, '');
    if (s === '') return 0;
    if (/[^0-9.+\-*/()]/.test(s)) return NaN;
    try { const n = Math.round(parse(s) * 100) / 100; return Number.isFinite(n) && n >= 0 ? n : NaN; } catch { return NaN; }
  }

  // ---------- ওয়েটার বোনাস (ব্রাউজার ও সার্ভার দুই জায়গায় একই নিয়ম) ----------
  // ১) স্টার (special) পণ্য: প্রতি পিসে ফ্ল্যাট ৫ টাকা (qty * 5) — দাম যাই হোক, ডাইন-ইন বা পার্সেল যাই হোক।
  // ২) স্টার পণ্যের মোট দাম মূল বিল থেকে বাদ; বাকি (নন-স্টার) টাকায় প্রতি পূর্ণ ৫০০ টাকায় ৫ টাকা।
  //    চাইনিজ: নন-স্টার সব আইটেম (ডাইন-ইন + পার্সেল) ধরা হয়।
  //    বাংলা: নন-স্টার পার্সেল বাদ; শুধু নন-স্টার ডাইন-ইন ধরা হয়।
  // ৩) গ্রাহকের রসিদে grandTotal-ই যায়। পোর্টালে actualSell = grandTotal - totalBonus, totalBonus আলাদা জমা থাকে।
  const BONUS_PER_STAR = 5, SLAB = 500, SLAB_BONUS = 5;
  const r2 = n => Math.round((+n || 0) * 100) / 100;
  const num = v => { const n = +v; return Number.isFinite(n) && n > 0 ? n : 0; };

  // lines: [{ price, qty, special, parcel }], section: 'bangla' | 'chinese', waiterCount: বাছা ওয়েটারের সংখ্যা
  // ওয়েটার না বাছলে বোনাস ০ (আগের নিয়মের মতোই), তখন actualSell = grandTotal।
  function bonus(lines, section, waiterCount) {
    const isChinese = section === 'chinese';
    let grandTotal = 0, starQty = 0, starTotal = 0, parcelTotal = 0, nonStarParcel = 0;
    for (const l of lines || []) {
      const qty = num(l.qty), amount = r2(num(l.price) * qty);
      grandTotal += amount;
      if (l.parcel) parcelTotal += amount;
      if (l.special) { starQty += qty; starTotal += amount; }
      else if (l.parcel) nonStarParcel += amount;
    }
    grandTotal = r2(grandTotal); starTotal = r2(starTotal); parcelTotal = r2(parcelTotal); nonStarParcel = r2(nonStarParcel);

    const remainingNonStar = r2(grandTotal - starTotal);
    const eligibleAmount = isChinese ? remainingNonStar : r2(remainingNonStar - nonStarParcel);
    const slabBlocks = Math.floor(eligibleAmount / SLAB);
    const hasWaiters = (+waiterCount || 0) > 0;
    const starBonus = hasWaiters ? starQty * BONUS_PER_STAR : 0;
    const slabBonus = hasWaiters ? slabBlocks * SLAB_BONUS : 0;
    const totalBonus = starBonus + slabBonus;
    return {
      grandTotal, totalBonus, actualSell: r2(grandTotal - totalBonus),
      starQty, starTotal, starBonus, parcelTotal, remainingNonStar, eligibleAmount, slabBlocks, slabBonus,
      each: hasWaiters ? totalBonus / waiterCount : 0
    };
  }

  // ডুয়াল প্রাইসিং: চাইনিজ বিভাগে অর্ডার হলে এবং chinese_price > 0 থাকলে সেটিই ইউনিট দাম, নইলে সাধারণ price।
  // variant = { price, chinese_price? }; section = অর্ডারের বিভাগ ('bangla' | 'chinese')
  function unitPrice(variant, section) {
    const base = num(variant && variant.price), cp = num(variant && variant.chinese_price);
    return section === 'chinese' && cp > 0 ? cp : base;
  }

  const api = { value, hasOp, pending, bonus, unitPrice };
  if (typeof window !== 'undefined') window.FPCalc = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
