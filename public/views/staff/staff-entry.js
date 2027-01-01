// স্টাফ পোর্টাল: "খরচ এন্ট্রি" ট্যাব — ম্যানেজারের দৈনিক হিসাব শিটের একই তালিকা (নতুন ক্রয় / পার্টি খরচ-বিল / রানিং কস্ট)
// স্টাফ লিখলে ম্যানেজার দেখেন, ম্যানেজার লিখলে এখানে আসে। শুধু যাকে ম্যানেজার অনুমতি দিয়েছেন তার বারে ট্যাব আসে।
(function () {
  const portal = document.getElementById('portal');
  if (!portal || !location.pathname.startsWith('/staff')) return;

  const S = { date: '', today: '', yesterday: '', kind: '', kinds: [], sheet: {}, kv: {}, dirty: false, saving: false, timer: null, status: 'saved' };
  const fmt = n => Number(n || 0).toLocaleString('bn-BD', { maximumFractionDigits: 2 });
  const bn = n => Number(n).toLocaleString('bn-BD');
  const say = m => (typeof toast === 'function' ? toast(m) : alert(m));
  const $p = () => document.getElementById('poEntry');
  const rows = () => S.sheet[S.kind] || (S.sheet[S.kind] = []);
  const total = () => rows().reduce((a, r) => a + (+r.amount || 0), 0);
  const dayOf = d => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd); };
  const dateText = d => dayOf(d).toLocaleDateString('bn-BD', { day: 'numeric', month: 'long' });
  const weekText = d => dayOf(d).toLocaleDateString('bn-BD', { weekday: 'long' });
  const sum = list => (list || []).reduce((a, r) => a + (+r.amount || 0), 0);
  const SHORT = { running: 'রানিং কস্ট', party: 'পার্টি খরচ', purchase: 'নতুন ক্রয়' };

  function apply(d) { // সার্ভারের তথ্য বসানো
    S.date = d.date; S.today = d.today; S.yesterday = d.yesterday; S.kinds = d.kinds; S.kv = d.kv || {};
    S.sheet = Object.fromEntries(Object.entries(d.sheet).map(([k, v]) => [k, v.map(r => ({ label: r.label || '', amount: +r.amount || 0 }))]));
    if (!S.kinds.some(k => k.key === S.kind)) S.kind = S.kinds[0].key;
  }
  async function load(date) {
    apply(await portalApi('/sheet' + (date ? '?date=' + date : '')));
    S.dirty = false; S.status = 'saved'; render();
  }

  function statusText() { return { saving: 'সংরক্ষণ হচ্ছে…', saved: 'সংরক্ষিত ✓', error: 'সংরক্ষণ হয়নি — আবার চেষ্টা হবে' }[S.status] || ''; }
  function updateTotals() {
    const p = $p(); if (!p) return;
    const t = p.querySelector('[data-pe-total]'); if (t) t.textContent = '৳ ' + fmt(total());
    S.kinds.forEach(k => { const el = p.querySelector(`[data-pe-sub="${k.key}"]`); if (el) el.textContent = '৳ ' + fmt(sum(S.sheet[k.key])); });
  }
  function rowHtml(r, i) {
    return `<div class="pe-row">
      <span class="pe-n">${bn(i + 1)}</span>
      <textarea class="pe-lab" rows="1" data-i="${i}" data-f="label" maxlength="120" placeholder="বিবরণ লিখুন" aria-label="বিবরণ">${esc(r.label)}</textarea>
      <label class="pe-money"><span>৳</span><input data-i="${i}" data-f="amount" data-calc value="${r.amount ? fmt(r.amount) : ''}" inputmode="text" enterkeyhint="done" autocomplete="off" placeholder="০" aria-label="টাকা"></label>
      <button type="button" class="pe-x" data-pe-del="${i}" aria-label="সারিটি মুছুন">×</button>
    </div>`;
  }
  function grow(el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; }
  function render() {
    const p = $p(); if (!p || !S.kinds.length) return;
    const k = S.kinds.find(x => x.key === S.kind), canEdit = S.date === S.today;
    p.innerHTML = `<section class="pe-hero">
        <div class="pe-date"><div class="pe-date-mid"><b>${dateText(S.date)}</b></div></div>
        ${S.kinds.length > 1 ? `<div class="pe-seg" role="tablist" style="--n:${S.kinds.length}">${S.kinds.map(x => `<button type="button" role="tab" aria-selected="${S.kind === x.key}" data-pe-kind="${x.key}" class="${S.kind === x.key ? 'on' : ''}"><span>${esc(SHORT[x.key] || x.label)}</span></button>`).join('')}</div>` : ''}
      </section>
      <section class="pe-card">
        <h3 class="pe-title"><i></i>${esc(k.label)}</h3>
        <div class="pe-rows">${rows().map(rowHtml).join('') || '<p class="pe-empty">এখনো কোনো সারি নেই।</p>'}</div>
        <button type="button" class="pe-add" data-pe-add>+ নতুন সারি যোগ করুন</button>
        <p class="pe-note">১৪০০-৪০০ লিখলে নিজে থেকে ১০০০ হবে। যা লিখবেন ম্যানেজারের শিটে চলে যাবে, ম্যানেজার যা যোগ করেন তা এখানে আসবে।</p>
      </section>
      <div class="pe-bar" role="status"><span>${esc(k.label)} · মোট</span><b data-pe-total>৳ ${fmt(total())}</b></div>`;
    p.querySelectorAll('input, textarea').forEach(el => el.disabled = !canEdit);
    p.querySelectorAll('.pe-lab').forEach(grow);
  }

  // সংরক্ষণ: লেখা থামার ০.৭ সেকেন্ড পর নিজে থেকে (ম্যানেজারের শিটের মতো)
  function queue() { S.dirty = true; S.status = 'saving'; updateTotals(); clearTimeout(S.timer); S.timer = setTimeout(() => flush().catch(() => { }), 700); }
  async function flush() {
    clearTimeout(S.timer);
    if (S.saving) return;
    if (!S.dirty) return;
    S.saving = true; S.dirty = false;
    const kind = S.kind, date = S.date;
    try {
      const res = await portalApi('/sheet', 'PUT', { date, kind, base: S.kv[kind] || 0, rows: S.sheet[kind] });
      if (res.kv) S.kv = { ...S.kv, [kind]: res.kv[kind] };
      S.status = S.dirty ? 'saving' : 'saved';
    } catch (e) {
      if (e.status === 409 && e.data) { apply(e.data); S.dirty = false; S.status = 'saved'; render(); say('ম্যানেজার বা অন্য কেউ বদলেছে, নতুন তথ্য এনে দেওয়া হলো'); }
      else { S.dirty = true; S.status = 'error'; setTimeout(() => queue(), 4000); }
    }
    S.saving = false; updateTotals();
    if (S.dirty && S.status !== 'error') flush().catch(() => { });
  }

  portal.addEventListener('input', e => {
    const el = e.target; if (!$p() || !$p().contains(el) || !el.dataset.f) return;
    const r = rows()[+el.dataset.i]; if (!r) return;
    if (el.dataset.f === 'label') { r.label = el.value.replace(/\n/g, ' '); grow(el); queue(); return; }
    if (FPCalc.pending(el.value)) { el.classList.remove('bad'); return; } // "200-" লেখা চলছে
    const n = FPCalc.value(el.value), ok = Number.isFinite(n);
    el.classList.toggle('bad', !ok);
    if (ok) { r.amount = n; queue(); updateTotals(); }
  });
  function commit(el) { // ঘর ছাড়লে বা = চাপলে হিসাবের ফল বসে
    const r = rows()[+el.dataset.i]; if (!r) return;
    let n = FPCalc.value(el.value, true);
    if (!Number.isFinite(n)) n = r.amount;
    if (n !== r.amount) { r.amount = n; queue(); updateTotals(); }
    el.value = n ? fmt(n) : ''; el.classList.remove('bad');
  }
  portal.addEventListener('focusout', e => {
    const el = e.target; if (!$p() || !$p().contains(el) || el.dataset.f !== 'amount') return;
    setTimeout(() => { if (el.isConnected && document.activeElement !== el) commit(el); }, 0);
  });
  portal.addEventListener('keydown', e => {
    const el = e.target; if (!$p() || !$p().contains(el) || !el.dataset.f || e.key !== 'Enter') return;
    e.preventDefault();
    const row = el.closest('.pe-row'), all = [...$p().querySelectorAll('.pe-row')], i = all.indexOf(row);
    if (el.dataset.f === 'label') { row.querySelector('.pe-money input').focus(); return; }
    commit(el);
    const nx = all[i + 1]; if (nx) nx.querySelector('.pe-money input').focus(); else el.blur();
  });
  portal.addEventListener('click', async e => {
    const p = $p(); if (!p || !p.contains(e.target)) return;
    const b = e.target.closest('button'); if (!b) return;
    try {
      if (b.dataset.peDate) { await flush(); await load(b.dataset.peDate); }
      else if (b.dataset.peKind) { S.kind = b.dataset.peKind; render(); }
      else if (b.hasAttribute('data-pe-add')) { rows().push({ label: '', amount: 0 }); render(); const l = p.querySelectorAll('.pe-lab'); if (l.length) { l[l.length - 1].focus(); l[l.length - 1].scrollIntoView({ block: 'center', behavior: 'smooth' }); } }
      else if (b.dataset.peDel !== undefined) {
        const i = +b.dataset.peDel, r = rows()[i]; if (!r) return;
        if ((r.label.trim() || r.amount) && typeof askConfirm === 'function' && !await askConfirm('সারিটি মুছবেন?', `${r.label || 'নামহীন সারি'}${r.amount ? ' — ৳ ' + fmt(r.amount) : ''} মুছে যাবে।`, 'মুছে ফেলুন')) return;
        rows().splice(i, 1); render(); queue();
      }
    } catch (err) { say(err.message); }
  });

  // ম্যানেজার বদলালে এখানে নিজে থেকে আসে: ৮ সেকেন্ড পরপর, লেখার মাঝখানে নয়
  async function pull() {
    const p = $p(); if (!p || p.hidden || document.hidden || S.dirty || S.saving || !S.date) return;
    const d = await portalApi('/sheet?date=' + S.date);
    if (S.dirty || S.saving || d.date !== S.date) return;
    const changed = d.kinds.some(k => (+d.kv[k.key] || 0) !== (+S.kv[k.key] || 0));
    if (!changed) return;
    const act = document.activeElement, keep = act && p.contains(act) && act.dataset.f ? { i: act.dataset.i, f: act.dataset.f, a: act.selectionStart, b: act.selectionEnd } : null;
    apply(d); render();
    if (keep) { const el = p.querySelector(`[data-i="${keep.i}"][data-f="${keep.f}"]`); if (el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(keep.a, keep.b); } catch { } } }
  }
  setInterval(() => { if (!document.hidden) pull().catch(() => { }); }, 8000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pull().catch(() => { }); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pull().catch(() => { }); });

  // ট্যাব: নিচের বারে বোতাম ও আলাদা প্যানেল; অন্য ট্যাবের কোড বদলানো হয়নি
  const baseSet = window.setPoTab;
  window.setPoTab = function (tab) {
    const was = typeof poTab !== 'undefined' ? poTab : '';
    baseSet(tab);
    const p = $p(); if (!p) return;
    const on = tab === 'entry';
    p.hidden = !on;
    const att = document.getElementById('poAtt'); if (att) att.hidden = on; // খালি হাজিরা-প্যানেল জায়গা আটকে রাখত
    if (on) {
      ['poInfo', 'poAttCard', 'poPayCard'].forEach(id => { const el = document.getElementById(id); if (el) el.hidden = true; });
      if (was !== 'entry' || !S.date) load(S.date).catch(err => say(err.message)); else render();
    } else flush().catch(() => { });
  };

  let checking = false;
  async function setup() {
    const nav = document.querySelector('.po-nav'), main = document.querySelector('.po-main');
    if (portal.hidden || !nav || !main || nav.dataset.entryChecked || checking || !localStorage.ptoken) return;
    checking = true;
    try {
      const d = await portalApi('/sheet'); // অনুমতি না থাকলে 403 আসে
      if (!d.kinds.length) throw new Error('no access');
      if (!$p()) { const el = document.createElement('div'); el.id = 'poEntry'; el.className = 'po-stack'; el.hidden = true; main.appendChild(el); }
      if (!nav.querySelector('[data-potab="entry"]')) {
        const btn = document.createElement('button');
        btn.type = 'button'; btn.dataset.potab = 'entry';
        btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16v16H4z"/><path d="M8 9h8M8 13h8M8 17h5"/></svg><span>খরচ এন্ট্রি</span>';
        nav.appendChild(btn);
      }
      apply(d);
    } catch (_) { /* অনুমতি নেই বা নেট নেই: ট্যাব আসবে না */ }
    nav.dataset.entryChecked = '1';
    checking = false;
  }
  new MutationObserver(setup).observe(portal, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  setup();
  window.addEventListener('beforeunload', () => { if (S.dirty) flush(); });
})();