// মূল ভাণ্ডার: রেস্টুরেন্টের মূল স্টক — সব ক্রয় এখানে, এখান থেকে সেকশনে বিতরণ (সেকশনের "নতুন ক্রয়" নিজে ভরে যায়)
(function () {
  if (!location.pathname.startsWith('/manager')) return;
  const nav = document.querySelector('aside nav'), main = document.querySelector('#app main');
  if (!nav || !main) return;

  const today = () => new Date(Date.now() + 6 * 36e5).toISOString().slice(0, 10);
  const bnDigits = v => String(v).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[Number(d)]);
  const parse = v => String(v).trim().replace(/,/g, '').replace(/৳/g, '').replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d));
  const fmt = n => Number(Number(n || 0).toFixed(2)).toLocaleString('bn-BD');
  const tk = n => '৳ ' + fmt(n);
  const esc = t => String(t ?? '').replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
  const banglify = el => { // টাইপ করতেই ইংরেজি অঙ্ক বাংলা হয়ে যায়
    const s = el.selectionStart, e = el.selectionEnd, v = bnDigits(el.value);
    if (v !== el.value) { el.value = v; if (s != null) el.setSelectionRange(s, e); }
  };
  const DEL = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';

  const S = { date: today(), type: 'in', data: null };
  const sec = document.createElement('section');
  sec.className = 'ms'; sec.hidden = true; main.appendChild(sec);
  sec.innerHTML = `
    <div class="ms-bar">
      <div class="ms-date"><button type="button" data-step="-1" aria-label="আগের দিন">‹</button><input type="date" aria-label="তারিখ"><button type="button" data-step="1" aria-label="পরের দিন">›</button></div>
      <span class="ms-status" role="status"></span>
      <button type="button" class="ms-print">প্রিন্ট করুন</button>
    </div>
    <div class="ms-book">
      <div class="ms-title"><h3>মূল ভাণ্ডার — স্টক ও বিতরণ</h3><span></span></div>
      <div class="ms-scroll"><table class="ms-stock"><thead><tr>
        <th class="g">ক্রমিক<br>নং</th><th class="g">আইটেমের নাম</th><th class="b">পূর্বের স্টক</th><th class="b">আজকের ক্রয়</th>
        <th class="p">আজকের বিতরণ</th><th class="b">অবশিষ্ট স্টক</th><th class="t">গড় দর</th><th class="y">স্টকের মূল্য</th><th class="g"></th>
      </tr></thead><tbody></tbody></table></div>
      <div class="ms-foot"><span>মোট স্টকের মূল্য</span><b id="msValue"></b></div>
      <form class="ms-additem"><input placeholder="নতুন আইটেমের নাম" maxlength="80" required aria-label="নতুন আইটেমের নাম"><button>+ আইটেম যোগ করুন</button></form>
    </div>
    <form class="ms-form ms-book">
      <div class="ms-title"><h3>লেনদেন যোগ করুন</h3><span>ক্রয় = বাজার থেকে ভাণ্ডারে · বিতরণ = ভাণ্ডার থেকে সেকশনে</span></div>
      <div class="ms-fields">
        <div class="ms-seg" role="group" aria-label="ধরন"><button type="button" data-t="in" aria-pressed="true">ক্রয়</button><button type="button" data-t="out" aria-pressed="false">বিতরণ</button></div>
        <label>আইটেম<select name="item"></select></label>
        <label class="ms-sp" hidden>সেকশন<select name="section"></select></label>
        <label>পরিমাণ<input name="qty" inputmode="decimal" placeholder="০" autocomplete="off"></label>
        <label class="ms-rt">দর (প্রতি একক)<input name="rate" inputmode="decimal" placeholder="০" autocomplete="off"></label>
        <button class="ms-go">+ যোগ করুন</button>
      </div>
      <p class="ms-hint"></p>
    </form>
    <div class="ms-two">
      <div class="ms-book"><div class="ms-title"><h3>আজকের লেনদেন</h3></div>
        <div class="ms-scroll"><table class="ms-ledger"><thead><tr><th class="g">ধরন</th><th class="g">আইটেম</th><th class="g">সেকশন</th><th class="b">পরিমাণ</th><th class="t">দর</th><th class="y">টাকা</th><th class="g"></th></tr></thead><tbody></tbody></table></div></div>
      <div class="ms-book"><div class="ms-title"><h3>সেকশন অনুযায়ী বিতরণ</h3></div>
        <div class="ms-scroll"><table class="ms-bysec"><thead><tr><th class="g">সেকশন</th><th class="b">লাইন</th><th class="y">মোট টাকা</th></tr></thead><tbody></tbody></table></div>
        <div class="ms-foot"><span>মোট বিতরণ</span><b id="msOut"></b></div></div>
    </div>
    <div class="ms-sum"><span>আজ মোট ক্রয় <b id="msIn"></b></span><span>আজ মোট বিতরণ <b id="msOut2"></b></span><span>মূল ভাণ্ডারে আছে <b id="msValue2"></b></span></div>`;

  const $ = s => sec.querySelector(s), form = $('.ms-form');
  const status = t => { $('.ms-status').textContent = t; };
  const fail = e => { status(e.message); if (window.toast) toast(e.message); };

  function render() {
    const d = S.data;
    $('.ms-title span').textContent = new Date(d.date + 'T00:00:00').toLocaleDateString('bn-BD', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    $('.ms-stock tbody').innerHTML = d.rows.length ? d.rows.map(r => `<tr data-id="${r.id}"><th>${fmt(r.no)}</th>
      <td class="name"><input class="ms-name" value="${esc(r.name)}" maxlength="80" aria-label="আইটেমের নাম"></td>
      <td>${fmt(r.p)}</td><td>${r.inQ ? fmt(r.inQ) : '—'}</td><td>${r.outQ ? fmt(r.outQ) : '—'}</td>
      <td class="bal${r.bal ? '' : ' zero'}">${fmt(r.bal)}</td><td>${r.rate ? fmt(r.rate) : '—'}</td><td class="val">${fmt(r.value)}</td>
      <td><button type="button" class="ms-del" data-item="${r.id}" aria-label="আইটেম মুছুন">${DEL}</button></td></tr>`).join('')
      : '<tr><td colspan="9" class="empty">এখনো কোনো আইটেম নেই। নিচে নাম লিখে আইটেম যোগ করুন।</td></tr>';
    const pick = (n, html) => { const el = form.elements[n], v = el.value; el.innerHTML = html; if ([...el.options].some(o => o.value === v)) el.value = v; };
    pick('item', d.rows.map(r => `<option value="${r.id}">${esc(r.name)}</option>`).join(''));
    pick('section', d.sections.map(x => `<option value="${x.key}">${esc(x.label)}</option>`).join(''));
    $('.ms-ledger tbody').innerHTML = d.entries.length ? d.entries.map(e => `<tr><td><span class="tag ${e.type}">${e.type === 'in' ? 'ক্রয়' : 'বিতরণ'}</span></td>
      <td class="name">${esc(e.item)}</td><td>${e.type === 'out' ? esc(e.sectionLabel) : '—'}</td><td>${fmt(e.qty)}</td><td>${fmt(e.rate)}</td><td class="val">${fmt(e.money)}</td>
      <td><button type="button" class="ms-del" data-entry="${e.id}" aria-label="লেনদেন বাতিল">×</button></td></tr>`).join('')
      : '<tr><td colspan="7" class="empty">আজ কোনো লেনদেন নেই</td></tr>';
    $('.ms-bysec tbody').innerHTML = d.bySection.map(s => `<tr><td class="name">${esc(s.label)}</td><td>${s.lines ? fmt(s.lines) : '—'}</td><td class="val">${s.money ? fmt(s.money) : '—'}</td></tr>`).join('');
    $('#msValue').textContent = $('#msValue2').textContent = tk(d.totals.value);
    $('#msOut').textContent = $('#msOut2').textContent = tk(d.totals.outM);
    $('#msIn').textContent = tk(d.totals.inM);
    hint();
  }
  function hint() {
    const d = S.data; if (!d) return;
    const r = d.rows.find(x => String(x.id) === form.elements.item.value), q = Number(parse(form.elements.qty.value)) || 0;
    $('.ms-hint').textContent = !r ? '' : S.type === 'out'
      ? `ভাণ্ডারে আছে: ${fmt(r.bal)}${r.rate ? ` · গড় দর ${tk(r.rate)}` : ''}${q > r.bal ? ' — এত স্টক নেই' : ''}`
      : (q && Number(parse(form.elements.rate.value)) ? `মোট টাকা: ${tk(q * Number(parse(form.elements.rate.value)))}` : '');
  }
  async function load() {
    const d = await api('/mainstock?date=' + S.date);
    S.data = d; S.date = d.date;
    const box = $('[type=date]'); box.value = d.date; box.max = today();
    $('[data-step="1"]').disabled = d.date >= today();
    render();
  }
  function setType(t) {
    S.type = t;
    sec.querySelectorAll('.ms-seg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === t));
    form.querySelector('.ms-sp').hidden = t !== 'out';
    form.querySelector('.ms-rt').hidden = t !== 'in';
    hint();
  }

  sec.addEventListener('input', e => { if (e.target.matches('.ms-form input')) { banglify(e.target); hint(); } });
  sec.addEventListener('change', e => {
    const t = e.target;
    if (t.type === 'date') { if (t.value) { S.date = t.value > today() ? today() : t.value; load().catch(fail); } return; }
    if (t.matches('.ms-form select')) return hint();
    if (t.matches('.ms-name')) {
      const tr = t.closest('tr'), name = t.value.trim();
      if (!name) return load().catch(fail);
      api('/mainstock/item', 'PUT', { id: Number(tr.dataset.id), name }).then(() => status('সংরক্ষিত ✓'), fail);
    }
  });
  sec.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = e.target.querySelector('button:not([type])');
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      if (e.target.classList.contains('ms-additem')) {
        const box = e.target.querySelector('input');
        await api('/mainstock/item', 'PUT', { name: box.value.trim() }); box.value = '';
      } else {
        const f = form.elements;
        await api('/mainstock/entry', 'POST', { date: S.date, type: S.type, item: Number(f.item.value), qty: parse(f.qty.value), rate: parse(f.rate.value), section: f.section.value });
        f.qty.value = ''; f.rate.value = '';
      }
      await load(); status('সংরক্ষিত ✓');
    } catch (err) { fail(err); } finally { btn.disabled = false; }
  });
  sec.addEventListener('click', async e => {
    const t = e.target;
    if (t.closest('.ms-print')) return window.print();
    const seg = t.closest('.ms-seg button'); if (seg) return setType(seg.dataset.t);
    const step = t.closest('[data-step]');
    if (step) { const day = new Date(S.date + 'T00:00:00Z'); day.setUTCDate(day.getUTCDate() + Number(step.dataset.step)); const nd = day.toISOString().slice(0, 10); if (nd <= today()) { S.date = nd; load().catch(fail); } return; }
    const del = t.closest('.ms-del'); if (!del) return;
    try {
      if (del.dataset.item) {
        const name = del.closest('tr').querySelector('.ms-name').value;
        if (!confirm(`"${name}" আইটেমটি মুছবেন?`)) return;
        await api('/mainstock/item?id=' + del.dataset.item, 'DELETE');
      } else {
        if (!confirm('লেনদেনটি বাতিল করবেন? বিতরণ হলে সেকশনের "নতুন ক্রয়" থেকেও কমে যাবে।')) return;
        await api('/mainstock/entry?id=' + del.dataset.entry, 'DELETE');
      }
      await load(); status('সংরক্ষিত ✓');
    } catch (err) { fail(err); }
  });
  sec.addEventListener('focusin', e => { if (e.target.matches('.ms-form input')) setTimeout(() => { if (document.activeElement === e.target) e.target.select(); }); });

  // ---- সাইডবার বোতাম ও দেখানো/লুকানো (ইনভেন্টরি ও অন্য ট্যাবের সাথে মিলিয়ে) ----
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'ms-open';
  btn.innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 10l9-6 9 6v10H3zM8 20v-6h8v6M3 10h18"/></svg><span>মূল ভাণ্ডার</span>';
  const after = nav.querySelector('.inv-open');
  after ? after.after(btn) : nav.appendChild(btn);
  const hide = () => { sec.hidden = true; main.classList.remove('ms-on'); btn.classList.remove('on'); };
  nav.addEventListener('click', e => { const b = e.target.closest('button'); if (b && b !== btn) hide(); }, true); // অন্য যেকোনো ট্যাবে গেলে লুকাবে
  btn.onclick = e => {
    e.stopPropagation();
    document.querySelectorAll('main > section.inv').forEach(x => { x.hidden = true; }); // ইনভেন্টরি খোলা থাকলে বন্ধ
    main.classList.remove('inv-on');
    document.querySelectorAll('aside nav button').forEach(b => b.classList.toggle('on', b === btn));
    ['staff', 'att', 'logins', 'acct', 'menu', 'bsheet'].forEach(id => { const el = document.getElementById(id); if (el) el.hidden = true; });
    document.getElementById('pageToolbar') && (document.getElementById('pageToolbar').hidden = true);
    document.getElementById('navClose')?.click();
    main.classList.add('ms-on'); sec.hidden = false; window.scrollTo(0, 0);
    S.date = today(); setType(S.type); status('');
    load().catch(fail);
  };
})();
