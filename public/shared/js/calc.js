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
  // ১) স্টার পণ্য (special = ১–৪টি স্টার): প্রতি পিসে স্টার × ৫ টাকা (১★=৫, ২★=১০, ৩★=১৫, ৪★=২০) — দাম যাই হোক, ডাইন-ইন বা পার্সেল যাই হোক।
  // ২) স্টার পণ্যের মোট দাম মূল বিল থেকে বাদ; বাকি (নন-স্টার) টাকায় প্রতি পূর্ণ ৫০০ টাকায় ৫ টাকা।
  //    চাইনিজ: নন-স্টার সব আইটেম (ডাইন-ইন + পার্সেল) ধরা হয়।
  //    বাংলা: নন-স্টার পার্সেল বাদ; শুধু নন-স্টার ডাইন-ইন ধরা হয়।
  // ৩) গ্রাহকের রসিদে grandTotal-ই যায়। পোর্টালে actualSell = grandTotal - totalBonus, totalBonus আলাদা জমা থাকে।
  const BONUS_PER_STAR = 5, MAX_STARS = 4, SLAB = 500, SLAB_BONUS = 5;
  // special = স্টার সংখ্যা ০–৪; পুরনো ডাটার true = ১ স্টার
  const stars = v => Math.min(MAX_STARS, Math.max(0, Math.floor(Number(v) || 0)));
  const r2 = n => Math.round((+n || 0) * 100) / 100;
  const num = v => { const n = +v; return Number.isFinite(n) && n > 0 ? n : 0; };

  // lines: [{ price, qty, special, parcel }], section: 'bangla' | 'chinese', waiterCount: বাছা ওয়েটারের সংখ্যা
  // ওয়েটার না বাছলে বোনাস ০ (আগের নিয়মের মতোই), তখন actualSell = grandTotal।
  function bonus(lines, section, waiterCount) {
    const isChinese = section === 'chinese';
    let grandTotal = 0, starQty = 0, starUnits = 0, starTotal = 0, parcelTotal = 0, nonStarParcel = 0;
    for (const l of lines || []) {
      const qty = num(l.qty), amount = r2(num(l.price) * qty);
      grandTotal += amount;
      if (l.parcel) parcelTotal += amount;
      const s = stars(l.special);
      if (s) { starQty += qty; starUnits += qty * s; starTotal += amount; }
      else if (l.parcel) nonStarParcel += amount;
    }
    grandTotal = r2(grandTotal); starTotal = r2(starTotal); parcelTotal = r2(parcelTotal); nonStarParcel = r2(nonStarParcel);

    const remainingNonStar = r2(grandTotal - starTotal);
    const eligibleAmount = isChinese ? remainingNonStar : r2(remainingNonStar - nonStarParcel);
    const slabBlocks = Math.floor(eligibleAmount / SLAB);
    const hasWaiters = (+waiterCount || 0) > 0;
    const starBonus = hasWaiters ? starUnits * BONUS_PER_STAR : 0;
    const slabBonus = hasWaiters ? slabBlocks * SLAB_BONUS : 0;
    const totalBonus = starBonus + slabBonus;
    return {
      grandTotal, totalBonus, actualSell: r2(grandTotal - totalBonus),
      starQty, starTotal, starBonus, parcelTotal, remainingNonStar, eligibleAmount, slabBlocks, slabBonus,
      each: hasWaiters ? totalBonus / waiterCount : 0
    };
  }

  // বাংলা মেনুর আইটেম চাইনিজ বিভাগে বিক্রি হলে chinese_price; চাইনিজ মেনু নিজস্ব price ব্যবহার করে।
  // variant = { price, chinese_price? }; section = ব্যবসার বিভাগ; itemSection = মেনুর বিভাগ।
  function unitPrice(variant, section, itemSection = 'bangla') {
    const base = num(variant && variant.price), cp = num(variant && variant.chinese_price);
    return section === 'chinese' && itemSection === 'bangla' && cp > 0 ? cp : base;
  }

  function isMenuItemAvailableInSection(itemSection, businessSection) {
    return businessSection === 'chinese' || itemSection === businessSection; // চাইনিজে দুই মেনুই
  }

  // ইনভেন্টরি FIFO: স্টক কয়েকটি স্তরে থাকে [{ q: পরিমাণ, r: দর }], পুরনো দরের মাল আগে খরচ হয়।
  // উদাহরণ: স্তর [{q:2,r:10},{q:1,r:8}], খরচ ৩ → ২×১০ + ১×৮ = ২৮।
  // layers বদলায় না; ফেরত { cost, parts: [{q,r}] (কোন দরে কতটা খরচ), left: বাকি স্তর }।
  // স্টকের চেয়ে বেশি খরচ হলে বাড়তিটা rate দরে; খরচ ঋণাত্মক হলে (অবশিষ্ট > মোট) বাড়তি মাল rate দরে নতুন স্তর।
  function fifo(layers, used, rate) {
    const r3 = n => Math.round(n * 1000) / 1000;
    const left = (layers || []).filter(l => l.q > 0).map(l => ({ q: l.q, r: num(l.r) }));
    let need = r3(Number(used) || 0), cost = 0; // num() ঋণাত্মককে ০ করে, তাই এখানে সরাসরি
    const parts = [];
    const take = (q, r) => {
      cost += q * r;
      const last = parts[parts.length - 1];
      if (last && last.r === r) last.q = r3(last.q + q); else parts.push({ q, r });
    };
    if (need < 0) {
      left.push({ q: -need, r: num(rate) });
      return { cost: Math.round(need * num(rate) * 100) / 100, parts, left };
    }
    while (need > 0 && left.length) {
      const L = left[0], q = Math.min(L.q, need);
      take(q, L.r);
      L.q = r3(L.q - q); need = r3(need - q);
      if (L.q <= 0) left.shift();
    }
    if (need > 0) take(need, num(rate) || (parts.length ? parts[parts.length - 1].r : 0));
    return { cost: Math.round(cost * 100) / 100, parts, left };
  }

  // দিনের শুরুর স্তর: আগের দিনের বাকি স্তর (হিস্টোরি না থাকলে হাতে লেখা পূর্বের স্টক, আজকের দরে) + আজকের নতুন ক্রয়
  function dayLayers(prev, history, p, n, r) {
    const out = history ? (prev || []).map(l => ({ q: l.q, r: l.r })) : (num(p) > 0 ? [{ q: num(p), r: num(r) }] : []);
    if (num(n) > 0) out.push({ q: num(n), r: num(r) });
    return out;
  }

  // বিলের ডিসকাউন্ট: type 'pct' = শতাংশ, 'tk' = টাকা। পূর্ণ টাকায় রাউন্ড হয়, বিলের মোটের বেশি হয় না।
  // ওয়েটার বোনাস ডিসকাউন্টের আগের দামেই হিসাব হয়।
  function discount(d, subtotal) {
    const type = d && d.type === 'pct' ? 'pct' : 'tk';
    let v = value(d && d.value, true);
    if (!(v > 0)) v = 0;
    if (type === 'pct') v = Math.min(v, 100);
    const amount = Math.min(Math.round(type === 'pct' ? (+subtotal || 0) * v / 100 : v), r2(subtotal));
    return { type, value: v, amount };
  }

  // ---------- ক্যাশ শিটের "বিক্রির বিবরণ": চাইনিজ / বাংলা / কোল্ড ড্রিংকস / পানি ----------
  // বোতলের পানি ও সফট ড্রিংকস আলাদা ঘরে; বাকি সব আইটেম মেনুর বিভাগ অনুযায়ী (চাইনিজ বা বাংলা)।
  const WATER = /(^|\s)(মিনারেল\s*)?(পানি|ওয়াটার|ওয়াটার)(?=\s*($|\(|\d|[০-৯]))|\b(mineral\s+)?water\b/i;
  const SOFT = /কোল্ড\s*ড্রিংক|সফট\s*ড্রিংক|কোমল\s*পানীয়|কোমল\s*পানীয়|মোজো|মোজক|কোকাকোলা|কোকা[\s-]*কোলা|কোক(?!ো)|পেপসি|স্প্রাইট|ফান্টা|মিরিন্ডা|সেভেন\s*আপ|মাউন্টেন\s*ডিউ|(^|\s)ডিউ(?=\s|\(|$)|ক্লেমন|cold\s*drink|soft\s*drink|\b(mojo|coca[\s-]*cola|coke|pepsi|sprite|fanta|mirinda|7\s*up|seven\s*up|mountain\s*dew|clemon)\b/i;

  // চার ঘরে আইটেমের আসল দাম; ডিসকাউন্ট ভাগ হয় না, মোট থেকে একবারে বাদ যায়
  function sellGroups(bills, menu) {
    const byName = new Map();
    (menu || []).forEach(item => {
      byName.set(String(item.name), item);
      (item.variants || []).forEach(v => byName.set(item.name + ' (' + v.label + ')', item));
    });
    const out = { chinese: 0, bangla: 0, drinks: 0, water: 0 };
    (bills || []).forEach(bill => {
      const lines = bill.lines || [];
      lines.forEach(l => {
        const name = String(l.name || '');
        const item = byName.get(name) || byName.get(name.replace(/\s*\([^()]*\)$/, ''));
        const text = name + ' ';
        const category = String((item && item.category) || '');
        const key = SOFT.test(text) ? 'drinks' : WATER.test(name) ? 'water' : SOFT.test(category) ? 'drinks'
          : ((item ? item.section : bill.section) === 'chinese' ? 'chinese' : 'bangla');
        out[key] += (+l.price || 0) * (+l.qty || 0);
      });
    });
    Object.keys(out).forEach(k => { out[k] = r2(out[k]); });
    return out;
  }

  const api = { sellGroups, value, hasOp, pending, discount, stars, bonus, unitPrice, isMenuItemAvailableInSection, fifo, dayLayers };
  if (typeof window !== 'undefined') window.FPCalc = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
