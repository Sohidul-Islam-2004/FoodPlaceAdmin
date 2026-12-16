// Excel-এর মতো হিসাব: data-calc দেওয়া যেকোনো ঘরে 2500+500 লিখে Enter দিলে বা ঘর ছাড়লে 3000 বসে। (+ − × ÷ ও বন্ধনী)
// হিসাবটি FPCalc (calc.js) করে; এই ফাইল শুধু ঘরে ফল বসায় আর মোবাইলে চিহ্নের বোতাম দেখায়।
(function () {
  const isCalc = el => el instanceof HTMLInputElement && el.hasAttribute('data-calc') && !el.readOnly && !el.disabled;
  const plain = v => /^\d*\.?\d*$/.test(v.trim());
  // data-calc="num": আগে সংখ্যার ঘর ছিল, তাই বাংলা সংখ্যা বা কমাও সাধারণ সংখ্যায় বদলাতে হয়
  const needs = el => el.value.trim() !== '' && (FPCalc.hasOp(el.value) || (el.dataset.calc === 'num' && !plain(el.value)));
  const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
  const before = new WeakMap(); // ঘরে ঢোকার সময়ের সংখ্যা

  // ফল বসায়। ভুল হিসাব হলে আগের সংখ্যা ফিরে আসে, যাতে ভুল কিছু সেভ না হয়
  function resolve(el) {
    const n = FPCalc.value(el.value, true), ok = Number.isFinite(n);
    if (!ok && window.toast) window.toast('হিসাবটি ঠিক নেই, আগের সংখ্যা রাখা হলো');
    el.value = ok ? String(n) : (before.get(el) ?? '');
    el.classList.remove('bad');
    fire(el, 'input');
  }

  window.addEventListener('focusin', e => { if (isCalc(e.target)) { before.set(e.target, e.target.value); showBar(e.target); } }, true);
  // হিসাব লেখা চলাকালে অন্য কোড যেন অর্ধেক লেখা সেভ না করে
  window.addEventListener('input', e => { if (isCalc(e.target) && FPCalc.hasOp(e.target.value)) e.stopImmediatePropagation(); }, true);
  window.addEventListener('change', e => { if (isCalc(e.target) && needs(e.target)) resolve(e.target); }, true);
  window.addEventListener('keydown', e => {
    const el = e.target;
    if ((e.key !== 'Enter' && e.key !== '=') || !isCalc(el)) return;
    if (e.key === '=') e.preventDefault();
    if (needs(el)) { resolve(el); fire(el, 'change'); }
  }, true);
  window.addEventListener('focusout', e => {
    const el = e.target; if (!isCalc(el)) return;
    hideBar();
    if (needs(el)) { resolve(el); fire(el, 'change'); }
  }, true);

  // ---------- মোবাইল: সংখ্যার কিবোর্ডে + − × ÷ থাকে না, তাই কিবোর্ডের ওপরে বোতাম ----------
  let bar, field;
  function place() {
    const v = window.visualViewport;
    if (bar && v) bar.style.bottom = Math.max(0, window.innerHeight - v.height - v.offsetTop) + 'px';
  }
  function showBar(el) {
    if (!matchMedia('(pointer: coarse)').matches) return;
    field = el;
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'noprint';
      bar.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:2147483647;display:flex;gap:6px;padding:6px;background:#eef0f4;border-top:1px solid #c9ced8';
      for (const [op, text] of [['+', '+'], ['-', '−'], ['*', '×'], ['/', '÷'], ['=', '=']]) {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = text; b.tabIndex = -1;
        b.style.cssText = 'flex:1;min-width:0;height:42px;margin:0;border:1px solid #c9ced8;border-radius:8px;background:#fff;color:#17213a;font-size:22px;font-weight:600';
        b.addEventListener('pointerdown', e => e.preventDefault()); // ঘর থেকে কার্সর যেন না সরে
        b.addEventListener('click', () => {
          if (!field) return;
          if (op === '=') { if (needs(field)) { resolve(field); fire(field, 'change'); } return; }
          const a = field.selectionStart ?? field.value.length, z = field.selectionEnd ?? a;
          field.setRangeText(op, a, z, 'end');
          fire(field, 'input');
        });
        bar.appendChild(b);
      }
      window.visualViewport?.addEventListener('resize', place);
      window.visualViewport?.addEventListener('scroll', place);
    }
    (el.closest('dialog[open]') || document.body).appendChild(bar);
    place();
  }
  function hideBar() { field = null; bar?.remove(); }
})();
