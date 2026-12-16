// ব্যালেন্স শিট: খাতার পাতার মতো দিনের বিক্রি, খরচ, ব্যালেন্স ও নিট লাভ
(function () {
  const COLS = [
    ['sales', 'মোট বিক্রি', 'সকাল ১ম,সকাল ২য়,দুপুর ১ম,দুপুর ২য়,রাত ১ম,রাত ২য়,পার্টি বিক্রি'],
    ['raw', 'কাঁচামাল', 'মোজো,চাইনিজ,সবজি,পাউরুটি + অন্যান্য,ফল,মাছ,ব্রেড ক্রিম,ডিম,সালামি মুরগি,হাঁস,মুরগি,খাসি,গরু,রোহানি,দই + ঘি,ড্রিংকস,কাস্টার্ড,ময়দা,সয়াবিন,মুদি'],
    ['variable', 'পরিবর্তনশীল খরচ', 'টিস্যু,প্যাকেজিং,লাচ্ছি গ্লাস,যাতায়াত,পোন্ডা,স্টেশনারি,স্টাফ গরু,ওয়ানটাইম,গ্যাস,কয়লা'],
    ['salary', 'স্টাফ বেতন', 'ওভারটাইম,পলিশ,মহিলা,স্টাফ বেতন'],
    ['fixed', 'স্থায়ী খরচ', 'ইলেকট্রিক মিস্ত্রি,দোকান ভাড়া,পার্টি সেন্টার,বিদ্যুৎ বিল,ওয়াসা বিল,ভ্যাট,স্টাফ বাসা ভাড়া,ময়লা বিল,ফিল্টার বিল,জেনারেটর রুম']
  ];
  const COSTS = ['raw', 'variable', 'salary', 'fixed'];
  const BN = { sales: 'আয়', raw: 'ব্যয়', variable: 'ব্যয়', salary: 'ব্যয়', fixed: 'ব্যয়' };
  // আগে ইংরেজিতে সেভ হওয়া ডিফল্ট নাম খোলার সময় বাংলা দেখাবে
  const EN = {
    sales: 'Morning 1st,Morning 2nd,Lunch 1st,Lunch 2nd,Dinner 1st,Dinner 2nd,Party Sales',
    raw: 'Mojo,Chinese,Vegetables,Bread + Others,Fruits,Fish,Bread Cream,Egg,Salami Chicken,Duck,Chicken,Mutton,Beef,Rohani,Doi + Ghee,Drinks,Custard,Moyda,Soyabean,Mudi',
    variable: 'Tissue,Packaging,Lassi Glass,Conveyance,Ponda,Stationery,St. Beef,Onetime,Gas,Koyla',
    salary: 'Over Time,Polish,Mohila,St. Salary',
    fixed: 'Electric Mistri,Dokan Vara,Party Center,Electric Bill,WASA Bill,VAT,St. House Rent,Moyla Bill,Filter Bill,Generator Room'
  };
  const LEG = {};
  COLS.forEach(([k, , l]) => { const bn = l.split(','); EN[k].split(',').forEach((e, i) => { LEG[k + '|' + e] = bn[i]; }); });
  const nav = document.querySelector('#app aside nav'), main = document.querySelector('#app main');
  if (!nav || !main) return;
  const btn = document.createElement('button');
  btn.type = 'button'; btn.dataset.tab = 'bsheet';
  btn.innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 3h16v18H4zM4 9h16M12 9v12"/></svg><span class="lg">ব্যালেন্স শিট</span><span class="sm">ব্যালেন্স</span>';
  nav.appendChild(btn);
  const sec = document.createElement('section'); sec.id = 'bsheet'; sec.hidden = true; main.appendChild(sec);

  let date = new Date(Date.now() + 6 * 36e5).toISOString().slice(0, 10), data = null, timer = null, dirty = false;
  const num = v => Math.round((Number(v) || 0) * 100) / 100;
  const bn = v => String(v).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
  const tk = v => (v < 0 ? '−' : '') + '৳ ' + bn(Math.abs(num(v)).toLocaleString('en-IN'));
  const shortDate = d => bn(d.split('-').reverse().join('/'));
  const sum = k => data.groups[k].reduce((a, r) => a + num(r.amount), 0);
  const blank = () => Object.fromEntries(COLS.map(([k, , l]) => [k, l ? l.split(',').map(label => ({ label, amount: 0 })) : [{ label: '', amount: 0 }]]));
  const dayLabel = d => new Date(d + 'T00:00').toLocaleDateString('bn-BD', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  const shut = new Set();   // ফোনে বন্ধ করা কার্ড
  const row = (k, r, i) => `<div class="bs-row" data-k="${k}" data-i="${i}"><input data-f="label" value="${esc(r.label)}" maxlength="80" placeholder="বিবরণ"><input data-f="amount" value="${r.amount ? bn(r.amount) : ''}" inputmode="decimal" data-calc placeholder="০"><button type="button" data-del aria-label="মুছুন">×</button></div>`;
  const card = ([k, title]) => `<section class="bs-col${shut.has(k) ? ' shut' : ''}" data-c="${k}"><header data-fold="${k}"><h3>${title}</h3><small>${BN[k]}</small><i class="bs-chev"></i></header><div class="bs-rows">${data.groups[k].map((r, i) => row(k, r, i)).join('')}</div><button type="button" class="bs-add" data-add="${k}">+ সারি যোগ</button><footer class="bs-total"><span>মোট</span><b data-total="${k}"></b><em data-pct="${k}"></em></footer></section>`;
  function render() {
    sec.innerHTML = `<div class="bs-bar"><div class="bs-title"><h2>ব্যালেন্স শিট</h2><p>${esc(dayLabel(date))}</p></div><span class="bs-datewrap"><button type="button" class="bs-datebtn" id="bsDateBtn">তারিখ: ${shortDate(date)}</button><input type="date" id="bsDate" value="${date}" tabindex="-1" aria-hidden="true"></span><span id="bsState"></span><button type="button" class="btn" id="bsPrint">প্রিন্ট</button></div>
    <div class="bs-sum">
      <div class="bs-kpi in"><span>মোট বিক্রি</span><b id="kSales"></b><small>সব বেলার মোট</small></div>
      <i class="bs-op">−</i>
      <div class="bs-kpi out"><span>মোট খরচ</span><b id="kCost"></b><small id="kCostP"></small></div>
      <i class="bs-op">=</i>
      <div class="bs-kpi net" id="kNetBox"><span id="kNetT">নিট লাভ</span><b id="kNet"></b><small id="kNetP"></small></div>
    </div>
    <p class="bs-formula">মোট বিক্রি − মোট খরচ = নিট লাভ</p>
    <div class="bs-share"><div class="bs-bar2" id="bsBar"></div><div class="bs-legend" id="bsLegend"></div></div>
    <div class="bs-body">
      <div class="bs-zone in"><h4>আয়</h4><div class="bs-cards">${card(COLS[0])}</div></div>
      <div class="bs-zone out"><h4>ব্যয়</h4><div class="bs-cards">${COLS.slice(1).map(card).join('')}</div></div>
    </div>`;
    totals();
  }
  const SEG = { raw: '#0f7b78', variable: '#8b8178', salary: '#c28a1d', fixed: '#b3434a', profit: '#1f8f55' };
  function totals() {
    const sales = sum('sales'), pct = v => sales ? bn(num(v / sales * 100)) + '%' : '';
    const cost = COSTS.reduce((a, k) => a + sum(k), 0), net = sales - cost;
    const $s = id => sec.querySelector(id);
    sec.querySelector('[data-total="sales"]').textContent = tk(sales);
    COSTS.forEach(k => { sec.querySelector(`[data-total="${k}"]`).textContent = tk(sum(k)); sec.querySelector(`[data-pct="${k}"]`).textContent = pct(sum(k)); });
    $s('#kSales').textContent = tk(sales);
    $s('#kCost').textContent = tk(cost); $s('#kCostP').textContent = sales ? 'বিক্রির ' + pct(cost) : '';
    $s('#kNetT').textContent = net < 0 ? 'নিট লোকসান' : 'নিট লাভ';
    $s('#kNet').textContent = tk(net); $s('#kNetP').textContent = sales ? 'বিক্রির ' + pct(Math.abs(net)) : '';
    $s('#kNetBox').classList.toggle('neg', net < 0);
    const base = Math.max(sales, cost), parts = [...COSTS.map(k => [k, sum(k), COLS.find(c => c[0] === k)[1]]), ['profit', Math.max(net, 0), 'নিট লাভ']];
    $s('#bsBar').innerHTML = base ? parts.filter(p => p[1] > 0).map(p => `<i data-k="${p[0]}" style="width:${p[1] / base * 100}%;background:${SEG[p[0]]}" title="${p[2]}: ${tk(p[1])}"></i>`).join('') : '';
    $s('#bsLegend').innerHTML = base ? parts.filter(p => p[1] > 0).map(p => `<span><i data-k="${p[0]}" style="background:${SEG[p[0]]}"></i>${p[2]} ${bn(num(p[1] / base * 100))}%</span>`).join('') : '<span>বিক্রি ও খরচ লিখলে এখানে ভাগ দেখাবে</span>';
  }
  const state = t => { const el = sec.querySelector('#bsState'); if (el) el.textContent = t; };
  async function save() {
    clearTimeout(timer);
    if (!dirty || !data) return;
    dirty = false;
    try { await api('/balance-sheet/' + date, 'PUT', data); state(dirty ? '' : 'সংরক্ষিত ✓'); }
    catch (e) { dirty = true; state('সংরক্ষণ হয়নি'); toast(e.message); throw e; }
  }
  const queue = () => { dirty = true; state('সংরক্ষণ হচ্ছে…'); totals(); clearTimeout(timer); timer = setTimeout(() => save().catch(() => { }), 800); };
  async function load(d) {
    const res = await api('/balance-sheet/' + d);
    date = d; const base = blank(), cv = (k, l) => LEG[k + '|' + l.label] ? { ...l, label: LEG[k + '|' + l.label] } : l; data = { groups: Object.fromEntries(COLS.map(([k]) => { const saved = Array.isArray(res.groups?.[k]) ? res.groups[k].map(l => cv(k, l)).filter(l => String(l.label || '').trim() || num(l.amount)) : null; return [k, saved && saved.length ? saved : (Array.isArray(res.groups?.[k]) && res.groups[k].length ? [{ label: '', amount: 0 }] : base[k])]; })) };
    render();
  }
  sec.addEventListener('input', e => {
    const el = e.target;
    if (el.id === 'bsDate') return;
    const value = () => { const n = FPCalc.value(el.value, true); return Number.isFinite(n) ? n : null; };
    const line = el.closest('.bs-row'); if (!line) return;
    if (el.dataset.f === 'amount') { const b = bn(el.value); if (b !== el.value) { const pos = el.selectionStart; el.value = b; try { el.setSelectionRange(pos, pos); } catch { } } }
    const r = data.groups[line.dataset.k][line.dataset.i];
    if (el.dataset.f === 'label') r.label = el.value;
    else { const n = el.value ? value() : 0; if (n === null) return; r.amount = n; }
    queue();
  });
  sec.addEventListener('change', safe(async e => {
    if (e.target.id !== 'bsDate' || !e.target.value) return;
    const next = e.target.value; await save(); await load(next);
  }));
  sec.addEventListener('click', e => {
    const fold = e.target.closest('[data-fold]');
    if (fold && matchMedia('(max-width: 800px)').matches) { const k = fold.dataset.fold, c = fold.parentElement; c.classList.toggle('shut', !shut.has(k)); shut.has(k) ? shut.delete(k) : shut.add(k); return; }
    if (e.target.closest('#bsDateBtn')) { const d = sec.querySelector('#bsDate'); try { d.showPicker(); } catch { d.focus(); d.click(); } return; }
    if (e.target.id === 'bsPrint') { prep(); return window.print(); }
    const add = e.target.dataset.add, del = e.target.closest('[data-del]');
    if (add) { data.groups[add].push({ label: '', amount: 0 }); render(); queue(); }
    if (del) {
      const line = del.closest('.bs-row'), list = data.groups[line.dataset.k], r = list[line.dataset.i];
      if ((r.label || r.amount) && !confirm('সারিটি মুছবেন?')) return;
      list.splice(line.dataset.i, 1); render(); queue();
    }
  });

  // প্রিন্টের আগে: ফাঁকা সারি লুকানো, আর সবচেয়ে লম্বা কার্ডের সারি গুনে সারির উচ্চতা ঠিক করা
  const prep = () => {
    if (sec.hidden) return;
    let most = 0;
    sec.querySelectorAll('.bs-col').forEach(col => {
      let n = 0;
      col.querySelectorAll('.bs-row').forEach(l => { const empty = !l.children[0].value.trim() && !num(l.children[1].value); l.classList.toggle('blank', empty); if (!empty) n++; });
      most = Math.max(most, n);
    });
    sec.style.setProperty('--nrows', Math.max(most, 10));
  };
  addEventListener('beforeprint', prep);

  const baseShow = show;
  show = function (tab) {
    if (tab !== 'bsheet') { sec.hidden = true; save().catch(() => { }); return baseShow(tab); }
    curTab = tab;
    $('#pageToolbar').hidden = true;
    main.classList.remove('sheet-active', 'acct-fit');
    $$('aside nav button').forEach(b => b.classList.toggle('on', b === btn));
    ['staff', 'att', 'logins', 'acct', 'menu'].forEach(id => $('#' + id).hidden = true);
    sec.hidden = false; window.scrollTo(0, 0);
    if (dirty) return render();
    sec.innerHTML = '<p>লোড হচ্ছে…</p>';
    load(date).catch(e => { sec.innerHTML = `<p>${esc(e.message)}</p>`; });
  };
  btn.onclick = () => show('bsheet');
})();
