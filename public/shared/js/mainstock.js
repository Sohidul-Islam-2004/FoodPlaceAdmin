// মূল ভাণ্ডার: সব স্ট্যান্ডের যোগফল, ইনভেন্টরি শিটের একই চেহারায়। শুধু দেখা ও প্রিন্ট; সংখ্যা লেখা হয় স্ট্যান্ডের পাতায়।
(function () {
  // ম্যানেজার: সাইডবারের বোতাম; স্টাফ পোর্টাল: অনুমতি থাকলে আলাদা ট্যাব (portal-tabs.js)
  const admin = location.pathname.startsWith('/manager');
  if (!admin && !location.pathname.startsWith('/staff')) return;
  const nav = admin ? document.querySelector('aside nav') : null, main = document.querySelector(admin ? '#app main' : '.po-main');
  if (!main || (admin && !nav)) return;
  const call = (url, method, body) => (admin ? api : portalApi)(url, method, body);

  const today = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10); // স্টকের দিন বাংলাদেশ সময় রাত ৩টায় বদলায় (UTC+6 − ৩ ঘণ্টা)
  const fmt = n => Number(Number(n || 0).toFixed(3)).toLocaleString('bn-BD');
  const money = n => '৳ ' + Number(n || 0).toLocaleString('bn-BD', { maximumFractionDigits: 2 });
  const esc = t => String(t ?? '').replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
  const longDate = d => new Date(d + 'T00:00:00').toLocaleDateString('bn-BD', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  const S = { date: today(), data: null };
  const sec = document.createElement('section');
  sec.className = 'inv inv-ms'; sec.hidden = true; main.appendChild(sec);
  sec.innerHTML = `<div class="inv-bar"><div class="inv-date"><button type="button" data-step="-1" aria-label="আগের দিন">‹</button><input type="date" aria-label="তারিখ"><button type="button" data-step="1" aria-label="পরের দিন">›</button></div>
      <button type="button" class="inv-print">প্রিন্ট করুন</button></div>
      <div class="inv-head"><h3>মূল ভাণ্ডার — ইনভেন্টরি</h3><span class="ms-date"></span><span class="inv-status" role="status"></span></div>
      <div class="inv-card"><div class="inv-scroll"><table><colgroup><col class="c-no"><col class="c-name"><col><col><col><col><col><col><col class="c-money"></colgroup><thead class="inv-sheet-head"><tr><th rowspan="2" class="hx-green">ক্রমিক<br>নং</th><th rowspan="2" class="hx-green">আইটেমের নাম</th><th colspan="3" class="hx-blue">স্টক</th><th colspan="2" class="hx-purple">ব্যবহার</th><th rowspan="2" class="hx-teal">দর</th><th rowspan="2" class="hx-brown">মোট টাকা<br><small>অবশিষ্ট × দর</small></th></tr><tr><th class="hx-blue">পূর্বের</th><th class="hx-blue">নতুন স্টক</th><th class="hx-blue">মোট</th><th class="hx-purple">অবশিষ্ট</th><th class="hx-purple">খরচ</th></tr></thead><tbody></tbody></table></div>
      <div class="inv-totals"><div class="inv-tcard"><span>সর্বমোট টাকা<small>অবশিষ্ট × দর</small></span><b class="inv-sum"></b></div><div class="inv-tcard use"><span>সর্বমোট খরচের টাকা<small>খরচ × দর</small></span><b class="inv-use"></b></div></div>
      <p class="inv-empty" hidden>কোনো স্ট্যান্ডে এখনো আইটেম নেই।</p></div>`;

  const searchBox = document.createElement('div');
  searchBox.className = 'ms-find';
  searchBox.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input class="ms-search" type="text" inputmode="search" enterkeyhint="search" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="খুঁজুন: chal, tel, চিনি" aria-label="মূল ভাণ্ডারের আইটেম খুঁজুন"><span class="ms-count" role="status"></span><button type="button" class="ms-clear" aria-label="খোঁজা মুছুন" hidden>×</button>';
  sec.querySelector('.inv-date').after(searchBox);
  const noResults = document.createElement('p');
  noResults.className = 'ms-no-results';
  noResults.setAttribute('role', 'status');
  noResults.textContent = 'কোনো আইটেম পাওয়া যায়নি।';
  noResults.hidden = true;
  const card = sec.querySelector('.inv-card');
  card.insertBefore(noResults, card.querySelector('.inv-empty'));

  const $ = s => sec.querySelector(s);
  const status = t => { $('.inv-status').textContent = t; };
  const fail = e => { status(e.message); if (window.toast) toast(e.message); };
  const rowsEls = () => [...sec.querySelectorAll('tbody tr')];
  function filterRows() {
    const query = $('.ms-search').value.trim(), rows = rowsEls();
    const found = bnSearch(query, rows.map(tr => tr.dataset.name));
    rows.forEach((tr, i) => { tr.hidden = !found.has(i); });
    $('.ms-clear').hidden = !query;
    $('.ms-count').textContent = query ? fmt(found.size) + 'টি' : '';
    $('.ms-no-results').hidden = !query || found.size > 0 || !rows.length;
  }
  const clearSearch = () => { $('.ms-search').value = ''; filterRows(); };

  const cells = r => [fmt(r.prev), r.added ? fmt(r.added) : '', fmt(r.total), fmt(r.left), fmt(r.used), r.rate == null ? '' : fmt(r.rate), r.money ? money(r.money) : ''];
  function render() {
    const d = S.data;
    $('.inv-head .ms-date').textContent = longDate(d.date);
    const label = ['পূর্বের', 'নতুন স্টক', 'মোট', 'অবশিষ্ট', 'খরচ', 'দর', 'মোট টাকা'], cls = ['auto p0', 'auto', 'auto t', 'auto lq', 'auto u', 'auto', 'auto m'];
    $('tbody').innerHTML = d.rows.map(r => `<tr data-name="${esc(r.name)}"><th>${fmt(r.no)}</th><td class="name" data-l="আইটেম" title="${esc(r.stands.join(', '))}">${esc(r.name)} <small>(${esc(r.unitLabel)})</small></td>${cells(r).map((v, i) => `<td class="${cls[i]}" data-l="${label[i]}">${v}</td>`).join('')}</tr>`).join('');
    $('.inv-empty').hidden = d.rows.length > 0;
    $('.inv-sum').textContent = money(d.totals.value); $('.inv-use').textContent = money(d.totals.use);
  }
  async function load() {
    const want = S.date, d = await call('/mainstock?date=' + want);
    if (want !== S.date) return; // এর মধ্যে তারিখ বদলে গেছে
    S.data = d; $('[type=date]').value = d.date;
    const json = JSON.stringify(d);
    if (json !== S.snap) { S.snap = json; render(); }
    filterRows();
  }

  function print() {
    const d = S.data;
    if (!d) return;
    const rows = d.rows.map(r => `<tr><td>${fmt(r.no)}</td><td>${esc(r.name)} (${esc(r.unitLabel)})</td>${cells(r).map(v => `<td>${v}</td>`).join('')}</tr>`).join('');
    const frame = document.createElement('iframe');
    frame.title = 'মূল ভাণ্ডার PDF';
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:1100px;height:800px;border:0';
    frame.onload = async () => {
      try { const w = frame.contentWindow; if (frame.contentDocument.fonts) await frame.contentDocument.fonts.ready; w.addEventListener('afterprint', () => frame.remove(), { once: true }); w.focus(); w.print(); }
      catch (e) { frame.remove(); fail(e); }
    };
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--fp-accent').trim() || '#a26f21';
    frame.srcdoc = `<!doctype html><html lang="bn"><head><meta charset="utf-8"><title>ফুড প্লেস - মূল ভাণ্ডার - ${esc(d.date)}</title><style>
      @page{size:A4 landscape;margin:12mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      body{font-family:'Noto Sans Bengali','Nirmala UI',sans-serif;color:#201e1e}header{text-align:center;margin:0 0 16px}h1{margin:0 0 4px;color:${accent};font-size:19px}p{margin:0;color:#5f574e;font-size:12px}
      table{width:100%;border-collapse:collapse;font-size:11px}thead{display:table-header-group}th,td{padding:7px 5px;border:1px solid #d9d0c1;text-align:right}
      th{background:color-mix(in srgb,${accent} 52%,#14100a);color:#fff;text-align:center}tbody td:nth-child(2){text-align:left}
      tbody tr:nth-child(even){background:#f8f5f0}tr{break-inside:avoid}tfoot td{background:#fff1c7;color:#6b4300;font-weight:700}</style></head><body>
      <header><h1>ফুড প্লেস — মূল ভাণ্ডার ইনভেন্টরি</h1><p>${longDate(d.date)}</p></header>
      <table><thead><tr><th rowspan="2">ক্রমিক নং</th><th rowspan="2">আইটেমের নাম</th><th colspan="3">স্টক</th><th colspan="2">ব্যবহার</th><th rowspan="2">দর</th><th rowspan="2">মোট টাকা (অবশিষ্ট × দর)</th></tr>
      <tr><th>পূর্বের</th><th>নতুন স্টক</th><th>মোট</th><th>অবশিষ্ট</th><th>খরচ</th></tr></thead>
      <tbody>${rows}</tbody><tfoot><tr><td colspan="8">সর্বমোট টাকা (অবশিষ্ট × দর)</td><td>${money(d.totals.value)}</td></tr><tr><td colspan="8">সর্বমোট খরচের টাকা (খরচ × দর)</td><td>${money(d.totals.use)}</td></tr></tfoot></table></body></html>`;
    document.body.appendChild(frame);
  }

  $('.ms-search').addEventListener('keydown', e => { if (e.key === 'Escape') clearSearch(); });
  document.addEventListener('keydown', e => { // "/" চাপলে খোঁজার ঘরে যায়
    if (e.key !== '/' || sec.hidden || e.target.matches('input, textarea, select')) return;
    e.preventDefault(); $('.ms-search').focus();
  });
  sec.addEventListener('input', e => { if (e.target.matches('.ms-search')) filterRows(); });
  sec.addEventListener('change', e => { if (e.target.type === 'date' && e.target.value) { S.date = e.target.value; load().catch(fail); } });
  sec.addEventListener('click', e => {
    const t = e.target;
    if (t.closest('.inv-print')) return print();
    if (t.closest('.ms-clear')) { clearSearch(); return $('.ms-search').focus(); }
    const step = t.closest('[data-step]');
    if (step) { const day = new Date(S.date + 'T00:00:00Z'); day.setUTCDate(day.getUTCDate() + Number(step.dataset.step)); S.date = day.toISOString().slice(0, 10); load().catch(fail); }
  });

  // ---- সাইডবার বোতাম ----
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'ms-open';
  btn.innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 10l9-6 9 6v10H3zM8 20v-6h8v6M3 10h18"/></svg><span>মূল ভাণ্ডার</span>';
  if (admin) {
  const after = nav.querySelector('.inv-open');
  after ? after.after(btn) : nav.appendChild(btn);
  const hide = () => { sec.hidden = true; main.classList.remove('ms-on', 'inv-on'); btn.classList.remove('on'); };
  nav.addEventListener('click', e => { const b = e.target.closest('button'); if (b && b !== btn) hide(); }, true);
  btn.onclick = e => {
    e.stopPropagation();
    document.querySelectorAll('main > section.inv').forEach(x => { x.hidden = true; });
    main.classList.remove('inv-on');
    document.querySelectorAll('aside nav button').forEach(b => b.classList.toggle('on', b === btn));
    ['staff', 'att', 'logins', 'acct', 'menu', 'bsheet'].forEach(id => { const el = document.getElementById(id); if (el) el.hidden = true; });
    document.getElementById('pageToolbar') && (document.getElementById('pageToolbar').hidden = true);
    document.getElementById('navClose')?.click();
    main.classList.add('ms-on', 'inv-on'); sec.hidden = false; window.scrollTo(0, 0);
    S.date = today(); status('সব স্ট্যান্ডের যোগফল; বদলাতে হলে স্ট্যান্ডের পাতায় লিখুন');
    load().catch(fail);
  };
  } else {
    window.PortalTabs && PortalTabs.add({ key: 'ms', cls: 'po-ms', need: 'mainstock', label: 'মূল ভাণ্ডার', sec,
      icon: btn.querySelector('svg').outerHTML.replace(' class="nav-icon"', ''),
      show() { S.date = today(); sec.hidden = false; status('সব স্ট্যান্ডের যোগফল; বদলাতে হলে স্ট্যান্ডের পাতায় লিখুন'); load().catch(fail); },
      hide() { sec.hidden = true; } });
  }
  setInterval(() => { if (!sec.hidden && !document.hidden) load().catch(() => {}); }, 30000);
})();
