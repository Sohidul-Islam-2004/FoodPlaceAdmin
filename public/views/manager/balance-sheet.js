// ব্যালেন্স শিট: খাতার পাতার মতো দিনের বিক্রি, খরচ, ব্যালেন্স ও নিট লাভ
(function () {
  const COLS = [
    ['sales', 'Total Sales', 'Morning 1st,Morning 2nd,Lunch 1st,Lunch 2nd,Dinner 1st,Dinner 2nd,Party Sales'],
    ['raw', 'Raw Materials', 'Mojo,Chinese,Vegetables,Bread + Others,Fruits,Fish,Bread Cream,Egg,Salami Chicken,Duck,Chicken,Mutton,Beef,Rohani,Doi + Ghee,Drinks,Custard,Moyda,Soyabean,Mudi'],
    ['variable', 'Variable Cost', 'Tissue,Packaging,Lassi Glass,Conveyance,Ponda,Stationery,St. Beef,Onetime,Gas,Koyla'],
    ['salary', 'Staff Salary', 'Over Time,Polish,Mohila,St. Salary'],
    ['fixed', 'Fixed Cost', 'Electric Mistri,Dokan Vara,Party Center,Electric Bill,WASA Bill,VAT,St. House Rent,Moyla Bill,Filter Bill,Generator Room'],
    ['due', 'অতিরিক্ত (Food Bill Due)', '']
  ];
  const nav = document.querySelector('#app aside nav'), main = document.querySelector('#app main');
  if (!nav || !main) return;
  const btn = document.createElement('button');
  btn.type = 'button'; btn.dataset.tab = 'bsheet';
  btn.innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 3h16v18H4zM4 9h16M12 9v12"/></svg><span class="lg">Balance Sheet</span><span class="sm">ব্যালেন্স</span>';
  nav.appendChild(btn);
  const sec = document.createElement('section'); sec.id = 'bsheet'; sec.hidden = true; main.appendChild(sec);

  let date = new Date(Date.now() + 6 * 36e5).toISOString().slice(0, 10), data = null, timer = null, dirty = false;
  const num = v => Math.round((Number(v) || 0) * 100) / 100;
  const tk = v => '৳ ' + num(v).toLocaleString('en-IN');
  const sum = k => data.groups[k].reduce((a, r) => a + num(r.amount), 0);
  const blank = () => Object.fromEntries(COLS.map(([k, , l]) => [k, l ? l.split(',').map(label => ({ label, amount: 0 })) : [{ label: '', amount: 0 }]]));

  const row = (k, r, i) => `<div class="bs-row" data-k="${k}" data-i="${i}"><input data-f="label" value="${esc(r.label)}" maxlength="80" placeholder="বিবরণ"><input data-f="amount" value="${r.amount || ''}" inputmode="decimal" placeholder="0"><button type="button" data-del aria-label="মুছুন">×</button></div>`;
  function render() {
    sec.innerHTML = `<div class="bs-bar"><h2>Balance Sheet</h2><input type="date" id="bsDate" value="${date}"><span id="bsState"></span><button type="button" class="btn" id="bsPrint">প্রিন্ট</button></div>
    <div class="bs-grid">${COLS.map(([k, title]) => `<div class="bs-col"><h3>${title}</h3>${data.groups[k].map((r, i) => row(k, r, i)).join('')}<button type="button" class="bs-add" data-add="${k}">+ সারি যোগ</button><div class="bs-total" data-total="${k}"></div></div>`).join('')}</div>
    <div class="bs-final"><label>Balance Food <input id="bsFood" inputmode="decimal" value="${data.balanceFood || ''}" placeholder="0"></label><div id="bsSum"></div></div>`;
    totals();
  }
  function totals() {
    const sales = sum('sales'), pct = v => sales ? ` (${num(v / sales * 100)}%)` : '';
    COLS.forEach(([k]) => sec.querySelector(`[data-total="${k}"]`).textContent = tk(sum(k)) + (k === 'sales' ? '' : pct(sum(k))));
    const cost = ['raw', 'variable', 'salary', 'fixed', 'due'].reduce((a, k) => a + sum(k), 0);
    const balance = sales - cost, net = balance + sum('due') + num(data.balanceFood);
    sec.querySelector('#bsSum').innerHTML = `<p>Total Costing <b>${tk(cost)}${pct(cost)}</b></p><p>Balance <b>${tk(balance)}</b></p><p class="net">Net Profit <b>${tk(net)}${pct(net)}</b></p><small>Net Profit = Balance + Food Bill Due + Balance Food</small>`;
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
    date = d; data = res.groups ? { groups: { ...blank(), ...res.groups }, balanceFood: res.balanceFood || 0 } : { groups: blank(), balanceFood: 0 };
    render();
  }
  sec.addEventListener('input', e => {
    const el = e.target;
    if (el.id === 'bsDate') return;
    const value = () => { const n = FPCalc.value(el.value, true); return Number.isFinite(n) ? n : null; };
    if (el.id === 'bsFood') { const n = el.value ? value() : 0; if (n !== null) { data.balanceFood = n; queue(); } return; }
    const line = el.closest('.bs-row'); if (!line) return;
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
    if (e.target.id === 'bsPrint') return window.print();
    const add = e.target.dataset.add, del = e.target.closest('[data-del]');
    if (add) { data.groups[add].push({ label: '', amount: 0 }); render(); queue(); }
    if (del) {
      const line = del.closest('.bs-row'), list = data.groups[line.dataset.k], r = list[line.dataset.i];
      if ((r.label || r.amount) && !confirm('সারিটি মুছবেন?')) return;
      list.splice(line.dataset.i, 1); render(); queue();
    }
  });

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
