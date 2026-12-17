// দোকান: দোকানের নামে খাতা। দোকানে ক্লিক করলে তার নিচের সব আইটেম — নাম, পরিমাণ, দর, মোট টাকা
(function () {
  // ম্যানেজার: সাইডবারের বোতাম; স্টাফ পোর্টাল: অনুমতি থাকলে আলাদা ট্যাব (portal-tabs.js)
  const admin = location.pathname.startsWith('/manager');
  if (!admin && !location.pathname.startsWith('/staff')) return;
  const nav = admin ? document.querySelector('aside nav') : null, main = document.querySelector(admin ? '#app main' : '.po-main');
  if (!main || (admin && !nav)) return;
  const call = (url, method, body) => (admin ? api : portalApi)(url, method, body);

  const today = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10); // স্টকের দিন বাংলাদেশ সময় রাত ৩টায় বদলায় (UTC+6 − ৩ ঘণ্টা)
  const bnDigits = v => String(v).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[Number(d)]);
  const parse = v => String(v).trim().replace(/,/g, '').replace(/৳/g, '').replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d));
  const fmt = n => Number(Number(n || 0).toFixed(2)).toLocaleString('bn-BD');
  const tk = n => '৳ ' + fmt(n);
  const esc = t => String(t ?? '').replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
  const day = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('bn-BD', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const banglify = el => {
    const s = el.selectionStart, e = el.selectionEnd, v = bnDigits(el.value);
    if (v !== el.value) { el.value = v; if (s != null) el.setSelectionRange(s, e); }
  };
  const SHOP = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3M10 20v-5h4v5"/></svg>';
  const DEL = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';

  const S = { shop: null, data: null, list: null };
  const sec = document.createElement('section');
  sec.className = 'shp'; sec.hidden = true; main.appendChild(sec);
  const $ = s => sec.querySelector(s);
  const status = t => { const el = $('.shp-status'); if (el) el.textContent = t; };
  const fail = e => { status(e.message); if (window.toast) toast(e.message); };

  // ---------- দোকানের তালিকা ----------
  function renderList() {
    const d = S.list;
    sec.innerHTML = `<div class="shp-hero"><div><h2>দোকান</h2><p>দোকান খুলুন, তারপর ভেতরে কেনা আইটেম যোগ করুন</p></div>
        <div class="shp-grand"><span>সব দোকানে মোট</span><b>${tk(d.total)}</b></div></div>
      <form class="shp-new"><input name="name" placeholder="নতুন দোকানের নাম লিখুন" maxlength="80" required autocomplete="off" aria-label="নতুন দোকানের নাম"><button>+ দোকান খুলুন</button></form>
      <div class="shp-grid">${d.shops.length ? d.shops.map(s => `<button type="button" class="shp-tile" data-shop="${s.id}">
          <span class="shp-ic">${SHOP}</span><strong>${esc(s.name)}</strong>
          <span class="shp-meta">${s.count ? fmt(s.count) + 'টি আইটেম' + (s.last ? ' · শেষ ' + day(s.last) : '') : 'এখনো কিছু কেনা হয়নি'}</span>
          <em>${tk(s.total)}</em></button>`).join('') : '<p class="shp-empty">এখনো কোনো দোকান নেই। উপরে নাম লিখে প্রথম দোকান খুলুন।</p>'}</div>
      <p class="shp-status" role="status"></p>`;
  }
  async function showList() {
    S.shop = null; S.data = null;
    S.list = await call('/shops');
    renderList();
  }

  // ---------- একটি দোকানের ভেতরে ----------
  function totals() {
    const d = S.data;
    $('.shp-sum').textContent = tk(d.items.reduce((a, i) => a + i.qty * i.rate, 0));
    $('.shp-cnt').textContent = fmt(d.items.length);
  }
  function renderShop() {
    const d = S.data;
    sec.innerHTML = `<div class="shp-bar"><button type="button" class="shp-back">‹ সব দোকান</button>
        <div class="shp-acts"><button type="button" class="shp-rename">নাম বদলান</button><button type="button" class="shp-print">প্রিন্ট</button><button type="button" class="shp-delshop">দোকান মুছুন</button></div></div>
      <div class="shp-hero shp-hero-in"><div class="shp-big">${SHOP}</div><div><h2>${esc(d.shop.name)}</h2><p>এই দোকান থেকে কেনা সব আইটেম</p></div>
        <div class="shp-stats"><div><span>মোট আইটেম</span><b class="shp-cnt"></b></div><div class="gold"><span>মোট টাকা</span><b class="shp-sum"></b></div></div></div>
      <div class="shp-book"><div class="shp-scroll"><table><thead><tr><th>ক্রমিক<br>নং</th><th>আইটেমের নাম</th><th>পরিমাণ</th><th>দর</th><th>মোট টাকা</th><th>তারিখ</th><th></th></tr></thead>
        <tbody>${d.items.length ? d.items.map((i, n) => `<tr data-id="${i.id}"><th>${fmt(d.items.length - n)}</th>
          <td class="name" data-l="আইটেম"><input data-f="name" value="${esc(i.name)}" maxlength="80" aria-label="আইটেমের নাম"></td>
          <td data-l="পরিমাণ"><input data-f="qty" value="${bnDigits(i.qty)}" inputmode="decimal" autocomplete="off" aria-label="পরিমাণ"></td>
          <td data-l="দর"><input data-f="rate" value="${bnDigits(i.rate)}" inputmode="decimal" autocomplete="off" aria-label="দর"></td>
          <td class="tot" data-l="মোট টাকা">${fmt(i.qty * i.rate)}</td>
          <td class="dt" data-l="তারিখ"><input data-f="date" type="date" value="${i.date}" max="${today()}" aria-label="তারিখ"></td>
          <td><button type="button" class="shp-del" aria-label="আইটেম মুছুন">${DEL}</button></td></tr>`).join('')
          : '<tr><td colspan="7" class="empty">এই দোকান থেকে এখনো কিছু কেনা হয়নি। নিচে আইটেম যোগ করুন।</td></tr>'}</tbody>
        <tfoot><tr><td colspan="4">সর্বমোট টাকা</td><td colspan="3"><b class="shp-sum"></b></td></tr></tfoot></table></div>
        <form class="shp-add"><label class="w2">আইটেমের নাম<input name="name" required maxlength="80" placeholder="যেমন: চাল, তেল" autocomplete="off"></label>
          <label>পরিমাণ<input name="qty" inputmode="decimal" placeholder="০" autocomplete="off"></label>
          <label>দর<input name="rate" inputmode="decimal" placeholder="০" autocomplete="off"></label>
          <label>তারিখ<input name="date" type="date" value="${today()}" max="${today()}"></label>
          <div class="shp-live"><span>মোট টাকা</span><b>৳ ০</b></div><button>+ আইটেম যোগ করুন</button></form></div>
      <p class="shp-status" role="status"></p>`;
    totals();
  }
  async function showShop(id) {
    S.shop = id;
    S.data = await call('/shops/detail?id=' + encodeURIComponent(id));
    renderShop();
  }
  const reload = () => (S.shop ? showShop(S.shop) : showList());

  // ---------- ঘটনা ----------
  sec.addEventListener('input', e => {
    const t = e.target, f = t.closest('.shp-add');
    if (t.matches('input:not([type=date]):not([name=name]):not([data-f=name])')) banglify(t);
    if (f) {
      const q = Number(parse(f.elements.qty.value)) || 0, r = Number(parse(f.elements.rate.value)) || 0;
      f.querySelector('.shp-live b').textContent = tk(q * r);
    }
    const tr = t.closest('tbody tr[data-id]');
    if (tr && (t.dataset.f === 'qty' || t.dataset.f === 'rate')) {
      const q = Number(parse(tr.querySelector('[data-f=qty]').value)) || 0, r = Number(parse(tr.querySelector('[data-f=rate]').value)) || 0;
      tr.querySelector('.tot').textContent = fmt(q * r);
    }
  });
  sec.addEventListener('change', async e => {
    const t = e.target, tr = t.closest('tbody tr[data-id]');
    if (!tr || !t.dataset.f) return;
    const item = S.data.items.find(i => i.id === tr.dataset.id), f = t.dataset.f;
    const v = f === 'name' || f === 'date' ? t.value.trim() : parse(t.value);
    try {
      status('সংরক্ষণ হচ্ছে…');
      await call('/shops/items', 'PUT', { id: item.id, [f]: v });
      item[f] = f === 'qty' || f === 'rate' ? Number(v) : v;
      tr.querySelector('.tot').textContent = fmt(item.qty * item.rate);
      totals(); status('সংরক্ষিত ✓');
    } catch (err) { fail(err); reload().catch(() => {}); }
  });
  sec.addEventListener('focusin', e => { if (e.target.matches('tbody input[data-f]:not([type=date])')) setTimeout(() => { if (document.activeElement === e.target) e.target.select(); }); });
  sec.addEventListener('keydown', e => {
    const tr = e.target.closest('tbody tr[data-id]');
    if (e.key !== 'Enter' || !tr || !e.target.dataset.f) return;
    e.preventDefault();
    const next = tr.nextElementSibling?.querySelector(`[data-f="${e.target.dataset.f}"]`);
    if (next) next.focus(); else e.target.blur();
  });
  sec.addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.target, btn = form.querySelector('button');
    if (btn.disabled) return; btn.disabled = true;
    try {
      if (form.classList.contains('shp-new')) {
        const r = await call('/shops', 'PUT', { name: form.elements.name.value.trim() });
        await showShop(r.id);
      } else {
        const f = form.elements;
        await call('/shops/items', 'POST', { shop: S.shop, name: f.name.value.trim(), qty: parse(f.qty.value), rate: parse(f.rate.value), date: f.date.value });
        await showShop(S.shop); status('আইটেম যোগ হয়েছে ✓');
        $('.shp-add input[name=name]').focus();
      }
    } catch (err) { fail(err); } finally { btn.disabled = false; }
  });
  sec.addEventListener('click', async e => {
    const t = e.target;
    try {
      const tile = t.closest('.shp-tile'); if (tile) return await showShop(tile.dataset.shop);
      if (t.closest('.shp-back')) return await showList();
      const del = t.closest('.shp-del');
      if (del) {
        const tr = del.closest('tr'), name = tr.querySelector('[data-f=name]').value;
        if (!confirm(`"${name}" আইটেমটি মুছবেন?`)) return;
        await call('/shops/items?id=' + tr.dataset.id, 'DELETE'); return await showShop(S.shop);
      }
      if (t.closest('.shp-rename')) {
        const name = (prompt('দোকানের নতুন নাম', S.data.shop.name) || '').trim();
        if (!name || name === S.data.shop.name) return;
        await call('/shops', 'PUT', { id: S.shop, name }); return await showShop(S.shop);
      }
      if (t.closest('.shp-delshop')) {
        if (!confirm(`"${S.data.shop.name}" দোকান এবং এর সব আইটেমের হিসাব স্থায়ীভাবে মুছবেন?`)) return;
        await call('/shops?id=' + S.shop, 'DELETE'); return await showList();
      }
      if (t.closest('.shp-print')) return print();
    } catch (err) { fail(err); }
  });

  function print() {
    const d = S.data, total = d.items.reduce((a, i) => a + i.qty * i.rate, 0);
    const rows = [...d.items].reverse().map((i, n) => `<tr><td>${fmt(n + 1)}</td><td>${esc(i.name)}</td><td>${fmt(i.qty)}</td><td>${fmt(i.rate)}</td><td>${fmt(i.qty * i.rate)}</td><td>${day(i.date)}</td></tr>`).join('');
    const frame = document.createElement('iframe');
    frame.title = 'দোকানের হিসাব';
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:900px;height:800px;border:0';
    frame.onload = async () => {
      try { const w = frame.contentWindow; if (frame.contentDocument.fonts) await frame.contentDocument.fonts.ready; w.addEventListener('afterprint', () => frame.remove(), { once: true }); w.focus(); w.print(); }
      catch (err) { frame.remove(); fail(err); }
    };
    frame.srcdoc = `<!doctype html><html lang="bn"><head><meta charset="utf-8"><title>ফুড প্লেস - ${esc(d.shop.name)}</title><style>
      @page{size:A4 portrait;margin:12mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      body{font-family:'Noto Sans Bengali','Nirmala UI',sans-serif;color:#17231c}header{text-align:center;margin:0 0 16px}h1{margin:0 0 4px;color:#1d6f42;font-size:20px}p{margin:0;color:#526357;font-size:12px}
      table{width:100%;border-collapse:collapse;font-size:12px}thead{display:table-header-group}th,td{padding:8px 6px;border:1px solid #cfd8d3;text-align:center}
      th{background:#1d6f42;color:#fff}tbody td:nth-child(2){text-align:left}tbody tr:nth-child(even){background:#f1f7f3}tr{break-inside:avoid}tfoot td{background:#fff1c7;color:#6b4300;font-weight:700}</style></head><body>
      <header><h1>${esc(d.shop.name)}</h1><p>ফুড প্লেস — দোকানের হিসাব</p></header>
      <table><thead><tr><th>ক্রমিক নং</th><th>আইটেমের নাম</th><th>পরিমাণ</th><th>দর</th><th>মোট টাকা</th><th>তারিখ</th></tr></thead><tbody>${rows}</tbody>
      <tfoot><tr><td colspan="4">সর্বমোট টাকা</td><td colspan="2">${fmt(total)}</td></tr></tfoot></table></body></html>`;
    document.body.appendChild(frame);
  }

  // ---------- সাইডবার বোতাম ----------
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'shp-open';
  btn.innerHTML = `<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3M10 20v-5h4v5"/></svg><span>দোকান</span>`;
  if (admin) {
  const after = nav.querySelector('.ms-open') || nav.querySelector('.inv-open');
  after ? after.after(btn) : nav.appendChild(btn);
  const hide = () => { sec.hidden = true; main.classList.remove('shp-on'); btn.classList.remove('on'); };
  nav.addEventListener('click', e => { const b = e.target.closest('button'); if (b && b !== btn) hide(); }, true);
  btn.onclick = e => {
    e.stopPropagation();
    document.querySelectorAll('main > section.inv').forEach(x => { x.hidden = true; });
    main.classList.remove('inv-on', 'ms-on');
    document.querySelectorAll('aside nav button').forEach(b => b.classList.toggle('on', b === btn));
    ['staff', 'att', 'logins', 'acct', 'menu', 'bsheet'].forEach(id => { const el = document.getElementById(id); if (el) el.hidden = true; });
    document.getElementById('pageToolbar') && (document.getElementById('pageToolbar').hidden = true);
    document.getElementById('navClose')?.click();
    main.classList.add('shp-on'); sec.hidden = false; window.scrollTo(0, 0);
    showList().catch(fail);
  };
  } else {
    window.PortalTabs && PortalTabs.add({ key: 'shp', cls: 'po-shp', need: 'shop', label: 'দোকান', sec,
      icon: btn.querySelector('svg').outerHTML.replace(' class="nav-icon"', ''),
      show() { sec.hidden = false; showList().catch(fail); },
      hide() { sec.hidden = true; } });
  }
})();
