/* টেবিল প্ল্যান: বিলিং শুরু হয় এখান থেকে। টেবিল বা পার্সেল বাছলে তার বিল খোলে। */
(() => {
  // [টেবিল, x, y, চেয়ারের ধরন, নীল] — রেস্টুরেন্টের নকশার (৮৬৪×১১৫২) মাপে
  // চেয়ার: 'w' = উপরে-নিচে ২টা করে, 'ws' = সাথে দুই পাশে, বাকিগুলো যে দিকে একটা করে (t b l r)
  const PLAN = [
    [1,708,918,'tblr'],[2,647,578,'tblr'],[3,647,481,'tblr'],[4,726,382,'tblr'],[5,633,294,'tblr'],
    [6,498,431,'ws',1],[7,498,541,'ws'],[8,498,672,'ws'],[9,498,797,'ws',1],[10,498,896,'ws',1],[11,498,996,'ws'],
    [17,329,429,'ws'],[16,329,528,'ws',1],[15,329,631,'ws'],[14,329,733,'ws',1],[13,329,864,'ws'],[12,329,991,'ws'],
    [18,166,429,'w'],[19,166,548,'w'],[20,166,669,'w'],[21,172,822,'w'],[22,172,917,'w',1],[23,172,1012,'w']
  ];
  // কিচেনের ভেতরে ৩টি পার্সেল ডেস্ক
  const PARCELS = PARCEL_DESKS.map((n, i) => [n, 135 + i * 85, 274]);
  const page = $('pg-bill'), floor = $('floor');
  const secs = $('secs');
  const of = n => DR.filter(d => !isEditBill(d.bill) && floorOf(d) === SEC && String(d.tableNo) === String(n));
  const running = n => of(n).filter(d => d.cart.length);

  const chair = (x, y, turn) => `<g transform="translate(${x} ${y}) rotate(${turn})"><rect class="ch" x="-11" y="-9" width="22" height="18" rx="6"/><rect class="ch" x="-13" y="-12" width="26" height="6" rx="3"/></g>`;
  // ফাঁকা = সবুজ, বিল চলছে = লাল
  function spot(n, x, y, w, h, label, chairs = '') {
    const list = running(n), amount = list.reduce((s, d) => s + netOf(d), 0);
    const now = !page.classList.contains('on-floor') && String(tableNo) === String(n);
    const from = list.length ? Math.min(...list.map(d => d.startedAt || Date.now())) : 0;
    const timer = from ? `<g class="fl-wait" transform="translate(0 ${h / 2 + 9})"><rect x="-27" y="-10" width="54" height="20" rx="10"/><text y="5" data-start="${from}">${elapsed(from)}</text></g>` : '';
    return `<g class="fl-table${now ? ' now' : ''}${list.length ? ' busy' : ''}" data-t="${n}" transform="translate(${x} ${y})" role="button" tabindex="0" aria-label="${tableName(n)}, ${list.length ? 'বিল চলছে ' + T(amount) : 'ফাঁকা'}">${isParcelNo(n) ? '' : `<rect fill="transparent" x="${x > 600 ? -38 : -56}" y="-37" width="${x > 600 ? 76 : 112}" height="74"/>`}${chairs}<rect class="top" x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="8"/><text class="no" y="${list.length ? -2 : 7}">${label}</text>${list.length ? `<text class="amt" y="${h > 60 ? 34 : 16}">${T(amount)}</text>` : ''}${timer}</g>`;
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
  const parcel = ([n, x, y]) => spot(n, x, y, 70, 44, tableShort(n));

  // দেয়াল, দরজা, জানালা ও রিসিপশন
  const ROOM = `
    <defs><linearGradient id="fl-wood" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6e4329"/><stop offset=".5" stop-color="#5a3420"/><stop offset="1" stop-color="#3f2315"/></linearGradient><linearGradient id="fl-cloth" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e2574a"/><stop offset="1" stop-color="#b32f22"/></linearGradient><pattern id="fl-tile" width="160" height="56" patternUnits="userSpaceOnUse"><rect width="160" height="56" fill="#4a3524"/><rect width="160" height="28" fill="#503928"/><path d="M0 0H160M0 28H160M45 0V28M125 28V56" stroke="#2c1e13" stroke-width="1.5"/></pattern></defs>
    <path class="floor" d="M85 168H578V235H692V322H773V442H692V760H773V1063H85Z"/>
    <rect x="91" y="174" width="297" height="141" fill="#232c3b"/><rect x="388" y="174" width="184" height="141" fill="#3b4a60"/><path d="M388 168V321" stroke="#1e242c" stroke-width="10"/><rect x="105" y="182" width="190" height="34" rx="5" fill="#94a3b8"/><circle cx="128" cy="199" r="12" fill="#111827"/><circle class="fl-fire" cx="128" cy="199" r="7" fill="#f97316"/><circle class="fl-steam" cx="128" cy="190" r="6" fill="#fff" style="animation-delay:-0.0s"/><circle cx="170" cy="199" r="12" fill="#111827"/><circle class="fl-fire" cx="170" cy="199" r="7" fill="#f97316"/><circle class="fl-steam" cx="170" cy="190" r="6" fill="#fff" style="animation-delay:-0.5s"/><circle cx="212" cy="199" r="12" fill="#111827"/><circle class="fl-fire" cx="212" cy="199" r="7" fill="#f97316"/><circle class="fl-steam" cx="212" cy="190" r="6" fill="#fff" style="animation-delay:-1.0s"/><circle cx="254" cy="199" r="12" fill="#111827"/><circle class="fl-fire" cx="254" cy="199" r="7" fill="#f97316"/><circle class="fl-steam" cx="254" cy="190" r="6" fill="#fff" style="animation-delay:-1.5s"/><rect x="340" y="182" width="36" height="62" rx="4" fill="#cbd5e1"/><rect x="404" y="180" width="32" height="18" rx="4" fill="#64748b"/><ellipse cx="420" cy="189" rx="9" ry="6" fill="#fff"/><rect x="449" y="180" width="32" height="18" rx="4" fill="#64748b"/><ellipse cx="465" cy="189" rx="9" ry="6" fill="#fff"/><rect x="505" y="180" width="60" height="64" rx="4" fill="none" stroke="#1e242c" stroke-width="4"/><ellipse cx="538" cy="210" rx="14" ry="10" fill="#fff"/><rect x="549" y="197" width="9" height="26" rx="2" fill="#e2e8f0"/><text x="120" y="308" style="font-size:12px;fill:#e2e8f0">কিচেন</text><text x="534" y="308" style="font-size:12px;fill:#e2e8f0">ওয়াশরুম</text>
    <path class="wall" d="M85 415V168H578V235H692V322H773V442H692V650M692 730V760H773V782M773 865V1063H85V1018M85 830V695"/>
    <path class="wall" d="M85 321H325M368 321H408M450 321H578V168"/>
    <rect class="pillar" x="85" y="745" width="48" height="40"/>
    <path class="window" d="M81 415H97V695H81ZM89 415V695M81 830H97V1018H81ZM89 830V1018"/>
    <path class="door" d="M368 321V278A43 43 0 0 0 325 321M408 321V278A43 43 0 0 1 450 321M692 650H648A44 44 0 0 0 692 690A44 44 0 0 0 648 730H692M773 782H728A45 42 0 0 0 773 823A45 42 0 0 0 728 865H773"/>
    <path class="desk" d="M620 970H767V1057H651V1010H620ZM620 1010V1057H651"/>
    <rect class="seat" x="690" y="1022" width="34" height="28" rx="9"/>
    <g transform="translate(110 348)"><circle r="13" fill="#000" opacity=".3"/><ellipse cx="8" rx="9" ry="4" fill="#22a34a" transform="rotate(0)"/><ellipse cx="8" rx="9" ry="4" fill="#15803d" transform="rotate(51)"/><ellipse cx="8" rx="9" ry="4" fill="#22a34a" transform="rotate(102)"/><ellipse cx="8" rx="9" ry="4" fill="#15803d" transform="rotate(153)"/><ellipse cx="8" rx="9" ry="4" fill="#22a34a" transform="rotate(204)"/><ellipse cx="8" rx="9" ry="4" fill="#15803d" transform="rotate(255)"/><ellipse cx="8" rx="9" ry="4" fill="#22a34a" transform="rotate(306)"/><circle r="5" fill="#78350f"/></g><g transform="translate(110 1036)"><circle r="13" fill="#000" opacity=".3"/><ellipse cx="8" rx="9" ry="4" fill="#22a34a" transform="rotate(0)"/><ellipse cx="8" rx="9" ry="4" fill="#15803d" transform="rotate(51)"/><ellipse cx="8" rx="9" ry="4" fill="#22a34a" transform="rotate(102)"/><ellipse cx="8" rx="9" ry="4" fill="#15803d" transform="rotate(153)"/><ellipse cx="8" rx="9" ry="4" fill="#22a34a" transform="rotate(204)"/><ellipse cx="8" rx="9" ry="4" fill="#15803d" transform="rotate(255)"/><ellipse cx="8" rx="9" ry="4" fill="#22a34a" transform="rotate(306)"/><circle r="5" fill="#78350f"/></g><g transform="translate(556 348)"><circle r="13" fill="#000" opacity=".3"/><ellipse cx="8" rx="9" ry="4" fill="#22a34a" transform="rotate(0)"/><ellipse cx="8" rx="9" ry="4" fill="#15803d" transform="rotate(51)"/><ellipse cx="8" rx="9" ry="4" fill="#22a34a" transform="rotate(102)"/><ellipse cx="8" rx="9" ry="4" fill="#15803d" transform="rotate(153)"/><ellipse cx="8" rx="9" ry="4" fill="#22a34a" transform="rotate(204)"/><ellipse cx="8" rx="9" ry="4" fill="#15803d" transform="rotate(255)"/><ellipse cx="8" rx="9" ry="4" fill="#22a34a" transform="rotate(306)"/><circle r="5" fill="#78350f"/></g><g transform="translate(594 1036)"><circle r="13" fill="#000" opacity=".3"/><ellipse cx="8" rx="9" ry="4" fill="#22a34a" transform="rotate(0)"/><ellipse cx="8" rx="9" ry="4" fill="#15803d" transform="rotate(51)"/><ellipse cx="8" rx="9" ry="4" fill="#22a34a" transform="rotate(102)"/><ellipse cx="8" rx="9" ry="4" fill="#15803d" transform="rotate(153)"/><ellipse cx="8" rx="9" ry="4" fill="#22a34a" transform="rotate(204)"/><ellipse cx="8" rx="9" ry="4" fill="#15803d" transform="rotate(255)"/><ellipse cx="8" rx="9" ry="4" fill="#22a34a" transform="rotate(306)"/><circle r="5" fill="#78350f"/></g><g transform="translate(752 745)"><circle r="13" fill="#000" opacity=".3"/><ellipse cx="8" rx="9" ry="4" fill="#22a34a" transform="rotate(0)"/><ellipse cx="8" rx="9" ry="4" fill="#15803d" transform="rotate(51)"/><ellipse cx="8" rx="9" ry="4" fill="#22a34a" transform="rotate(102)"/><ellipse cx="8" rx="9" ry="4" fill="#15803d" transform="rotate(153)"/><ellipse cx="8" rx="9" ry="4" fill="#22a34a" transform="rotate(204)"/><ellipse cx="8" rx="9" ry="4" fill="#15803d" transform="rotate(255)"/><ellipse cx="8" rx="9" ry="4" fill="#22a34a" transform="rotate(306)"/><circle r="5" fill="#78350f"/></g><g transform="translate(707 1025)"><ellipse rx="17" ry="11" fill="#1f2a3c"/><circle cy="-3" r="9" fill="#e0a979"/><path d="M-9 -4Q0 -18 9 -4Q0 -9 -9 -4Z" fill="#1b1512"/></g>
    <text class="small" x="705" y="992">রিসিপশন</text>
    <rect class="fl-till" x="618" y="962" width="154" height="101" rx="8" role="button" tabindex="0" aria-label="ক্যাশ ডেস্ক: সব বিল দেখুন"/>`;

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
    // যে বিল এখন এডিট হচ্ছে সেটা ডান পাশেই খোলা, তাই নিচে আবার দেখানো হয় না
    const editingNow = d => isEditBill(d.bill) && d.k === CUR && !page.classList.contains('on-floor');
    const other = DR.filter(d => floorOf(d) === SEC && d.cart.length && !saved(d) && !editingNow(d) && (isEditBill(d.bill) || !d.tableNo || running(d.tableNo)[0] !== d));
    floor.innerHTML = `
      <svg class="fl-room" viewBox="76 158 706 916" aria-label="রেস্টুরেন্টের টেবিল প্ল্যান">${ROOM}${PLAN.map(table).join('')}${PARCELS.map(parcel).join('')}</svg>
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
    const pool = found ? found.list : M.map((m, i) => [m, i]).filter(([m]) => availableInSection(m, SEC) && inMenuTab(m));
    const groups = CATS.map(c => [c, pool.filter(([m]) => m.category === c).sort(byCode)]).filter(g => g[1].length);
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
    if (blank) Object.assign(blank, { sec: SEC, tableNo: n, bill: null, ws: [], dc: noDisc(), cashGiven: '', parcel: false });
    const d = open || blank || newDraft([], { tableNo: n });
    if (isParcelNo(n)) d.parcel = true;
    openDraft(d);
  }

  // টেবিলের ওপর মাউস রাখলে ওয়েটারের নাম, ক্যাশ ডেস্কে রাখলে কী হবে তা দেখায়
  const tip = document.createElement('div');
  tip.className = 'fl-tip';
  tip.hidden = true;
  document.body.append(tip);
  const hideTip = () => { tip.hidden = true; };
  function tipHtml(el) {
    if (el.classList.contains('fl-till')) return '<b>সব বিল দেখুন</b>';
    const n = el.dataset.t, list = running(n);
    if (!list.length) return '';
    const names = [...new Set(list.flatMap(d => d.ws || []))];
    return `<b>${e(tableName(n))}</b><span>ওয়েটার: ${e(names.join(', ') || 'বাছা হয়নি')}</span>`;
  }
  function showTip(ev) {
    const el = ev.target.closest('.fl-table, .fl-till');
    const html = el ? tipHtml(el) : '';
    if (!html) return hideTip();
    tip.innerHTML = html;
    tip.hidden = false;
    const r = el.getBoundingClientRect(), half = tip.offsetWidth / 2;
    tip.style.left = Math.max(half + 6, Math.min(innerWidth - half - 6, r.left + r.width / 2)) + 'px';
    const above = r.top - tip.offsetHeight - 8;
    tip.style.top = (above > 6 ? above : r.bottom + 8) + 'px';
  }
  floor.addEventListener('pointerover', ev => { if (ev.pointerType !== 'touch') showTip(ev); });
  floor.addEventListener('pointerleave', hideTip);
  floor.addEventListener('focusin', ev => { if (ev.target.matches(':focus-visible')) showTip(ev); });
  floor.addEventListener('focusout', hideTip);

  floor.addEventListener('click', ev => {
    const b = ev.target.closest('[data-t], button, .fl-till');
    if (!b) return;
    hideTip();
    if (b.classList.contains('fl-till')) return go('hist');
    if (b.dataset.t) pick(b.dataset.t);
    else if (b.dataset.k) pickDraft(+b.dataset.k);
    else if (b.dataset.x) { closeTab(+b.dataset.x); draw(); }
  });
  floor.addEventListener('keydown', ev => {
    const t = ev.target.closest('.fl-table, .fl-till');
    if (!t || (ev.key !== 'Enter' && ev.key !== ' ')) return;
    ev.preventDefault();
    hideTip();
    if (t.dataset.t) pick(t.dataset.t);
    else go('hist');
  });
  // কিবোর্ডেই পুরো বিল: খালি কোড ঘরে Enter → টাকার ঘর, টাকা লিখে Enter → সেভ, Esc → টেবিল প্ল্যান
  // capture: qkey() কোড ঘর মুছে ফেলার আগেই অবস্থা দেখা হয়
  document.addEventListener('keydown', ev => {
    if (ev.repeat || page.hidden || page.classList.contains('on-floor')) return;
    if (ev.key === 'F2') { ev.preventDefault(); toggleMenu(); }
    else if (ev.key === 'Escape') {
      if (page.classList.contains('menu-open')) toggleMenu(false);
      else if (!$('q').value && !document.querySelector('dialog[open], .table-picker[open], .wdd[open]')) showFloor();
    } else if (ev.key === 'Enter') {
      if (ev.target === $('q') && !$('q').value.trim() && cart.length) { ev.preventDefault(); $('cash-given').focus(); }
      else if (ev.target === $('cash-given') && cashGiven.trim()) { ev.preventDefault(); pr(); }
    }
  }, true);
  page.classList.add('on-floor');
})();
