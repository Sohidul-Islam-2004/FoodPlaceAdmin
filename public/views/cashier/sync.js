/* চলমান বিল সিঙ্ক: সব কম্পিউটার একই টেবিল দেখে। প্রতি ২ সেকেন্ডে নিজের বদল পাঠায়, অন্যের বদল আনে। */
(() => {
  const KEYS = ['rid', 'sec', 'ws', 'cart', 'gone', 'bill', 'dirty', 'dc', 'cashGiven', 'tableNo', 'parcel', 'startedAt'];
  const snap = d => JSON.stringify(KEYS.map(k => d[k] ?? null));
  const data = d => Object.fromEntries(KEYS.filter(k => d[k] != null).map(k => [k, d[k]]));
  let seen = {}, busy = false; // rid -> { rev, s }
  try { seen = JSON.parse(localStorage.getItem('fpSync')) || {}; } catch (_) { }
  const keep = () => { try { localStorage.setItem('fpSync', JSON.stringify(seen)); } catch (_) { } };
  const typing = () => document.activeElement?.matches('#slip input, #slip select');

  // সার্ভারের কপি এই কম্পিউটারে বসায়; লেখার মাঝখানে হলে পরের বার
  function apply(r) {
    let d = DR.find(x => x.rid === r.id);
    if (d && d.k === CUR && typing()) return false;
    if (r.deleted) {
      delete seen[r.id];
      if (d) { toast('একটি চলমান বিল অন্য কম্পিউটারে বন্ধ বা সেভ হয়েছে'); dropDraft(d.k); }
      return true;
    }
    if (!d) DR.push(d = newDraft());
    for (const k of KEYS) delete d[k];
    Object.assign(d, { ws: [], cart: [], bill: null, dirty: true, tableNo: '' }, r.data);
    if (d.k === CUR) { // ফ্লোরে থাকলেও বসাতে হবে, নইলে পুরোনো কার্ট আবার লিখে যায়
      const sec = SEC;
      show(d);
      if ($('pg-bill').classList.contains('on-floor')) SEC = sec;
    }
    seen[r.id] = { rev: r.rev, s: snap(d) };
    return true;
  }

  async function sync() {
    if (busy || printing || !CURRENT_USER) return;
    busy = true;
    let changed = false;
    try {
      // ১) এখানে বন্ধ বা সেভ হওয়া বিল
      for (const id of Object.keys(seen)) {
        if (DR.some(d => d.rid === id)) continue;
        await api('/drafts/' + id, 'DELETE');
        delete seen[id];
      }
      // ২) এখানে বদলানো বিল (এডিট চলছে এমন সেভ হওয়া বিল বাদ)
      for (const d of [...DR]) {
        if (isEditBill(d.bill) || (!d.rid && isBlank(d))) continue;
        const id = requestIdOf(d), s = snap(d);
        if (seen[id]?.s === s || (!seen[id] && isBlank(d))) continue;
        const res = await api('/drafts/' + id, 'PUT', { rev: seen[id]?.rev || 0, section: floorOf(d), data: data(d) });
        if (res.conflict) changed = apply(res.draft) || changed;
        else seen[id] = { rev: res.rev, s };
      }
      // ৩) অন্য কম্পিউটারের বদল
      for (const r of (await api('/drafts')).drafts) {
        const have = seen[r.id], d = DR.find(x => x.rid === r.id);
        if (r.deleted ? !have && !d : have && have.rev >= r.rev) continue;
        if (!r.deleted && d && have && have.s !== snap(d)) continue; // এখানকার নতুন বদল আগে যাবে
        changed = apply(r) || changed;
      }
    } catch (_) { /* নেট না থাকলে পরের বার */ }
    finally {
      keep();
      busy = false;
      if (changed) { storeDrafts(); renderDesk(); window.drawFloor?.(); }
    }
  }
  // পাতা আড়ালে থাকলে প্রতি ১০ সেকেন্ডে, সামনে এলে সঙ্গে সঙ্গে
  let tick = 0;
  setInterval(() => { if (!document.hidden || ++tick % 5 === 0) sync(); }, 2000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  setTimeout(sync, 800);
})();
