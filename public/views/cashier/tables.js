/* টেবিল ম্যাপ: এই কম্পিউটারের চলমান (সেভ না হওয়া) বিল থেকে টেবিলের অবস্থা */
(() => {
  const COUNT = 30; // সার্ভার ১-৩০ নম্বর টেবিল নেয়
  const dlg = document.createElement('dialog');
  dlg.className = 'tm';
  dlg.setAttribute('aria-label', 'টেবিল ম্যাপ');
  document.body.appendChild(dlg);
  let filter = 'all';

  const running = () => DR.filter(d => d.tableNo && !d.bill);
  const of = n => running().filter(d => String(d.tableNo) === String(n));
  const total = list => list.reduce((s, d) => s + netOf(d), 0);
  const pieces = list => list.reduce((s, d) => s + d.cart.reduce((x, c) => x + c.q, 0), 0);

  function draw() {
    const nums = Array.from({ length: COUNT }, (_, i) => i + 1);
    const busy = nums.filter(n => of(n).length);
    const shown = nums.filter(n => filter === 'all' || (filter === 'busy') === busy.includes(n));
    const tab = (k, label, c) => `<button type="button" data-f="${k}" aria-pressed="${filter === k}">${label} (${c})</button>`;
    dlg.innerHTML = `
      <header><h2>টেবিল</h2><div>${tab('all', 'সব', COUNT)}${tab('free', 'ফাঁকা', COUNT - busy.length)}${tab('busy', 'বিল চলছে', busy.length)}</div><button type="button" data-close>বন্ধ করুন</button></header>
      <div class="tm-body">
        <aside>${busy.map(n => `<button type="button" data-t="${n}"><b>টেবিল ${n}</b><span>${pieces(of(n))} পিস</span><strong>${T(total(of(n)))}</strong></button>`).join('') || '<p>কোনো টেবিলে বিল চলছে না। টেবিলে চাপ দিয়ে শুরু করুন।</p>'}</aside>
        <div class="tm-floor">${shown.map(n => {
          const list = of(n);
          return `<button type="button" data-t="${n}" class="tm-table${list.length ? ' busy' : ''}${String(tableNo) === String(n) ? ' now' : ''}"><b>টেবিল ${n}</b><span>${list.length ? T(total(list)) : 'ফাঁকা'}</span></button>`;
        }).join('')}</div>
      </div>`;
  }

  function pick(n) {
    if (printing) return;
    dlg.close();
    go('bill', false);
    const open = of(n)[0];
    if (open) return openDraft(open);
    const now = curDraft();
    if (now && !now.bill && !now.tableNo) return setTableNo(String(n)); // হাতের বিলটিই এই টেবিলে
    openDraft(newDraft([], { tableNo: String(n) }));
  }

  dlg.addEventListener('click', ev => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.t) pick(+b.dataset.t);
    else if (b.dataset.f) { filter = b.dataset.f; draw(); }
    else if ('close' in b.dataset) dlg.close();
  });
  window.openTables = () => { draw(); dlg.showModal(); return false; };
})();
