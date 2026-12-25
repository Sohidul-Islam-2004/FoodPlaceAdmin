/* টেবিল প্ল্যান: বিলিং শুরু হয় এখান থেকে। টেবিল বা পার্সেল বাছলে তার বিল খোলে। */
(() => {
  // [টেবিল, x, y, চেয়ারের ধরন, নীল] — রেস্টুরেন্টের নকশার (৮৬৪×১১৫২) মাপে
  // চেয়ার: 'w' = উপরে-নিচে ২টা করে, 'ws' = সাথে দুই পাশে, বাকিগুলো যে দিকে একটা করে (t b l r)
  const PLAN = [
    [1,708,918,'tblr'],[2,647,578,'tblr'],[3,647,481,'tblr'],[4,726,382,'tblr'],[5,633,294,'tblr'],
    [6,498,431,'ws',1],[7,498,541,'ws'],[8,498,672,'ws'],[9,498,797,'ws',1],[10,498,896,'ws',1],[11,498,996,'ws'],
    [12,329,429,'ws'],[13,329,528,'ws',1],[14,329,631,'ws'],[15,329,733,'ws',1],[16,329,864,'ws'],[17,329,991,'ws'],
    [18,166,429,'w'],[19,166,548,'w'],[20,166,669,'w'],[21,172,822,'w'],[22,172,917,'w',1],[23,172,1012,'w']
  ];
  // উপরের সারিতে ৫টি পার্সেল ঘর
  const PARCELS = PARCEL_NOS.map((n, i) => [n, 135 + i * 98, 224]);
  const page = $('pg-bill'), floor = $('floor');
  const secs = $('secs');
  const of = n => DR.filter(d => !isEditBill(d.bill) && String(d.tableNo) === String(n));
  const running = n => of(n).filter(d => d.cart.length);

  const chair = (x, y, turn) => `<g transform="translate(${x} ${y}) rotate(${turn})"><rect class="ch" x="-11" y="-9" width="22" height="18" rx="6"/><rect class="ch" x="-13" y="-12" width="26" height="6" rx="3"/></g>`;
  // ফাঁকা = সবুজ, বিল চলছে = লাল
  function spot(n, x, y, w, h, label, chairs = '') {
    const list = running(n), amount = list.reduce((s, d) => s + netOf(d), 0);
    const now = !page.classList.contains('on-floor') && String(tableNo) === String(n);
    const from = list.length ? Math.min(...list.map(d => d.startedAt || Date.now())) : 0;
    const timer = from ? `<g class="fl-wait" transform="translate(0 ${h / 2 + 9})"><rect x="-27" y="-10" width="54" height="20" rx="10"/><text y="5" data-start="${from}">${elapsed(from)}</text></g>` : '';
    return `<g class="fl-table${now ? ' now' : ''}${list.length ? ' busy' : ''}" data-t="${n}" transform="translate(${x} ${y})" role="button" tabindex="0" aria-label="${tableName(n)}, ${list.length ? 'বিল চলছে ' + T(amount) : 'ফাঁকা'}">${chairs}<rect class="top" x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="8"/><text class="no" y="${list.length ? -2 : 7}">${label}</text>${list.length ? `<text class="amt" y="${h > 60 ? 34 : 16}">${T(amount)}</text>` : ''}${timer}</g>`;
  }
  function table([n, x, y, kind]) {
    const wide = kind[0] === 'w', w = wide ? 74 : 48, h = wide ? 46 : 48;
    const xs = wide ? [-17, 17] : [0];
    let chairs = '';
    if (wide || kind.includes('t')) chairs += xs.map(i => chair(i, -h / 2 - 6, 0)).join('');
    if (wide || kind.includes('b')) chairs += xs.map(i => chair(i, h / 2 + 6, 180)).join('');
    if (kind === 'ws' || kind.includes('l')) chairs += chair(-w / 2 - 6, 0, -90);
    if (kind === 'ws' || kind.includes('r')) chairs += chair(w / 2 + 6, 0, 90);
    return spot(n, x, y, w, h, n, chairs);
  }
  const parcel = ([n, x, y], i) => spot(n, x, y, 84, 92, `<tspan class="pl" x="0" dy="-16">পার্সেল</tspan><tspan x="0" dy="24">${bnNo(i + 1)}</tspan>`);

  // দেয়াল, দরজা, জানালা ও রিসিপশন
  const ROOM = `
    <defs><pattern id="fl-tile" width="32" height="32" patternUnits="userSpaceOnUse"><rect width="32" height="32" fill="#f7f6f1"/><path d="M32 0H0V32" fill="none" stroke="#e2e0d8" stroke-width="1.5"/></pattern></defs>
    <path class="floor" d="M85 168H578V235H692V322H773V442H692V760H773V1063H85Z"/>
    <path class="wall" d="M85 415V168H578V235H692V322H773V442H692V650M692 730V760H773V782M773 865V1063H85V1018M85 830V695"/>
    <path class="wall" d="M85 321H325M368 321H408M450 321H578V168"/>
    <rect class="pillar" x="85" y="745" width="48" height="40"/>
    <path class="window" d="M81 415H97V695H81ZM89 415V695M81 830H97V1018H81ZM89 830V1018"/>
    <path class="door" d="M368 321V278A43 43 0 0 0 325 321M408 321V278A43 43 0 0 1 450 321M692 650H648A44 44 0 0 0 692 690A44 44 0 0 0 648 730H692M773 782H728A45 42 0 0 0 773 823A45 42 0 0 0 728 865H773"/>
    <g class="stairs" aria-label="সিঁড়ি টেবিল ৪-এর দিকে">
      <path class="stair-rail" d="M699 646V450H766V646"/>
      <path class="stair-step" d="M699 466H766M699 484H766M699 502H766M699 520H766M699 538H766M699 556H766M699 574H766M699 592H766M699 610H766M699 628H766"/>
    </g>
    <path class="desk" d="M620 970H767V1057H651V1010H620ZM620 1010V1057H651"/>
    <rect class="seat" x="690" y="1022" width="34" height="28" rx="9"/>
    <text class="small" x="705" y="992">রিসিপশন</text>
    <text class="small" transform="translate(66 555) rotate(-90)">জানালা</text><text class="small" transform="translate(66 925) rotate(-90)">জানালা</text>`;

  function elapsed(from) {
    const s = Math.max(0, Math.floor((Date.now() - from) / 1000));
    const two = v => String(v).padStart(2, '0'), h = Math.floor(s / 3600);
    return (h ? h + ':' + two(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ':' + two(s % 60);
  }
  // প্রথম আইটেম যোগ হলে সময় শুরু; সেভ/প্রিন্টে খসড়া মুছে যায় বলে সময়ও শেষ
  function stamp() {
    let changed = false;
    DR.forEach(d => {
      if (d.cart.length && !d.startedAt) { d.startedAt = Date.now(); changed = true; }
      else if (!d.cart.length && d.startedAt) { delete d.startedAt; changed = true; }
    });
    if (changed) storeDrafts();
  }
  setInterval(() => floor.querySelectorAll('[data-start]').forEach(x => { x.textContent = elapsed(+x.dataset.start); }), 1000);

  function draw() {
    stamp();
    // টেবিলে চাপ দিয়ে যে বিল খোলা যায় না (সংশোধন, একই টেবিলের দ্বিতীয় বিল ইত্যাদি) সেগুলো প্ল্যানের নিচে থাকে
    const other = DR.filter(d => d.cart.length && (isEditBill(d.bill) || !d.tableNo || running(d.tableNo)[0] !== d));
    floor.innerHTML = `
      <svg class="fl-room" viewBox="46 154 742 920" aria-label="রেস্টুরেন্টের টেবিল প্ল্যান">${ROOM}${PLAN.map(table).join('')}${PARCELS.map(parcel).join('')}</svg>
      ${other.length ? `<div class="fl-side"><h2>অন্য চলমান বিল</h2>` + other.map(d => `<div class="fl-other"><button type="button" data-k="${d.k}"><span>${e(isEditBill(d.bill) ? draftName(d) : tableName(d.tableNo))}</span><b>${T(netOf(d))}</b></button><button type="button" data-x="${d.k}" aria-label="বাতিল করুন">×</button></div>`).join('') + '</div>' : ''}`;
  }

  window.drawFloor = draw;
  let menuCat = ''; // ড্রপডাউনে বাছা ক্যাটাগরি; খালি = সব
  window.toggleMenu = (open = !page.classList.contains('menu-open')) => {
    page.classList.toggle('menu-open', open);
    $('menu-btn').setAttribute('aria-expanded', open);
    if (open) { renderMenu(); $('q').focus({ preventScroll: true }); }
  };
  // মেনু বাম পাশে খোলে, তাই ডান পাশের বিল সবসময় দেখা যায়। উপরের কোড ঘরে লিখলে মেনুও ছেঁকে আসে।
  window.renderMenu = () => {
    if (!page.classList.contains('menu-open')) return;
    const box = $('mpanel'), top = box.querySelector('.mp-list')?.scrollTop || 0;
    const found = findMenu(Q);
    const pool = found ? found.list : M.map((m, i) => [m, i]).filter(([m]) => availableInSection(m, SEC));
    const groups = CATS.map(c => [c, pool.filter(([m]) => m.category === c).sort(byCode)]).filter(g => g[1].length);
    const fav = found ? [] : favList().filter(([m]) => availableInSection(m, SEC));
    if (fav.length) groups.unshift(['⭐ প্রিয়', fav]);
    // অন্য বিভাগে গেলে বা সার্চে বাছা ক্যাটাগরি না থাকলে সব দেখায়
    const picked = groups.filter(([c]) => c === menuCat), shown = picked.length ? picked : groups;
    const item = ([m, i]) => {
      const buttons = m.variants.map((v, j) => {
        const name = m.name + (m.variants.length > 1 ? ' (' + v.label + ')' : '');
        const q = cart.filter(x => x.n === name).reduce((s, x) => s + x.q, 0);
        return `<button type="button" class="${q ? 'in' : ''}" onclick="add(${i},${j})">${m.variants.length > 1 ? `<small>${e(v.label)}</small>` : ''}${T(unitPrice(v, m))}${q ? `<em>×${q}</em>` : ''}</button>`;
      }).join('');
      return `<div class="mp-item"><i>${e(menuCode(m))}</i><span>${e(m.name)}</span><div>${buttons}</div></div>`;
    };
    box.innerHTML = `<header><h2>মেনু · ${SECN[SEC]}</h2><button type="button" onclick="toggleMenu(false)">বন্ধ করুন (Esc)</button></header>
      <select class="mp-cat" aria-label="ক্যাটাগরি"><option value="">সব ক্যাটাগরি</option>${groups.map(([c, l]) => `<option value="${e(c)}"${picked.length && c === menuCat ? ' selected' : ''}>${e(c)} (${l.length})</option>`).join('')}</select>
      <div class="mp-list">${shown.map(([c, l]) => `<section><h3>${e(c)}</h3>${l.map(item).join('')}</section>`).join('') || '<p>কোনো আইটেম পাওয়া যায়নি</p>'}</div>`;
    box.querySelector('header').after(secs);
    box.querySelector('.mp-list').scrollTop = top;
  };
  $('mpanel').addEventListener('change', ev => {
    if (!ev.target.matches('.mp-cat')) return;
    menuCat = ev.target.value;
    renderMenu();
    $('mpanel').querySelector('.mp-list').scrollTop = 0;
  });

  window.showFloor = () => {
    toggleMenu(false);
    closeSlipSheet();
    page.classList.add('on-floor');
    draw();
  };
  window.showBilling = () => {
    page.classList.remove('on-floor');
    title();
    draw();
  };
  const title = () => { $('bill-title').textContent = tableName(tableNo); };
  // বিল বদলালেই (আইটেম, টেবিল) বাম পাশের প্ল্যান ও শিরোনাম হালনাগাদ হয়
  new MutationObserver(() => { title(); draw(); renderMenu(); }).observe($('wl'), { childList: true });

  function pick(n) {
    if (printing) return;
    const open = n && running(n)[0];
    // খালি বা সেভ হওয়া টেবিল সবসময় একদম পরিষ্কার (ফ্রেশ) খুলবে — পুরোনো bill/KOT/ওয়েটার থাকবে না
    const staleEmpty = n && !open ? of(n).filter(d => !d.cart.length && !(d.gone || []).length) : [];
    staleEmpty.forEach(d => { d.bill = null; d.ws = []; d.dc = noDisc(); d.cashGiven = ''; delete d.startedAt; });
    const blank = !open && (staleEmpty[0] || DR.find(d => !d.bill && !d.cart.length && !(d.gone || []).length));
    if (blank) Object.assign(blank, { tableNo: n, bill: null, ws: [], dc: noDisc(), cashGiven: '', parcel: false });
    const d = open || blank || newDraft([], { tableNo: n });
    if (isParcelNo(n)) d.parcel = true;
    openDraft(d);
  }

  floor.addEventListener('click', ev => {
    const b = ev.target.closest('[data-t], button');
    if (!b) return;
    if (b.dataset.t) pick(b.dataset.t);
    else if (b.dataset.k) pickDraft(+b.dataset.k);
    else if (b.dataset.x) { closeTab(+b.dataset.x); draw(); }
  });
  floor.addEventListener('keydown', ev => {
    const t = ev.target.closest('.fl-table');
    if (t && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); pick(t.dataset.t); }
  });
  // কিবোর্ডেই পুরো বিল: খালি কোড ঘরে Enter → টাকার ঘর, টাকা লিখে Enter → সেভ, Esc → টেবিল প্ল্যান
  // capture: qkey() কোড ঘর মুছে ফেলার আগেই অবস্থা দেখা হয়
  document.addEventListener('keydown', ev => {
    if (ev.repeat || page.hidden || page.classList.contains('on-floor')) return;
    if (ev.key === 'F2') { ev.preventDefault(); toggleMenu(); }
    else if (ev.key === 'Escape') {
      if (page.classList.contains('menu-open')) toggleMenu(false);
      else if (!$('q').value && !document.querySelector('dialog[open], .table-picker[open]')) showFloor();
    } else if (ev.key === 'Enter') {
      if (ev.target === $('q') && !$('q').value.trim() && cart.length) { ev.preventDefault(); $('cash-given').focus(); }
      else if (ev.target === $('cash-given') && cashGiven.trim()) { ev.preventDefault(); pr(); }
    }
  }, true);
  page.classList.add('on-floor');
})();
