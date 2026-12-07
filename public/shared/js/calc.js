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
  window.FPCalc = { value, hasOp, pending };
})();
