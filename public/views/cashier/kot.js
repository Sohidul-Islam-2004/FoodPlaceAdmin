/* কিচেন অর্ডার (KOT): নতুন আইটেম প্রিন্ট, বাংলা/চাইনিজ আলাদা টিকেট, আর কতক্ষণ লাগছে তার টাইমার */
(() => {
  const KN = { bangla: 'বাংলা কিচেন', chinese: 'চাইনিজ কিচেন' };
  let tickets = [], skew = 0, sending = false;

  const kitchenOf = x => { const m = x.mid && M.find(i => i._id === x.mid); return m ? secOf(m) : SEC; };
  // এখনো কিচেনে যায়নি এমন পিস (সার্ভার একই নিয়মে আবার মিলিয়ে নেয়)
  function pendingCount() {
    const sent = {};
    ((bill && bill.kots) || []).forEach(t => t.items.forEach(x => { const k = x.name + '|' + !!x.parcel; sent[k] = (sent[k] || 0) + x.qty; }));
    return cart.reduce((s, x) => {
      const k = x.n + '|' + !!x.pr, used = Math.min(sent[k] || 0, x.q);
      sent[k] = (sent[k] || 0) - used;
      return s + x.q - used;
    }, 0);
  }
  function syncButton() {
    const n = isEditBill(bill) ? 0 : pendingCount(), btn = $('kot-btn');
    btn.disabled = sending || !n;
    btn.innerHTML = `কিচেনে পাঠান${n ? ` (নতুন ${n} পিস)` : ''} <kbd>F8</kbd>`;
  }

  function printTickets(list, info) {
    $('inv').innerHTML = list.map(t => `<div class="kot"><h2>${KN[t.kitchen]}</h2>
      <div class="meta"><div class="rw"><b>বিল #${info.no} · KOT ${t.id}</b></div>
      <div>${info.tableNo ? 'টেবিল ' + e(info.tableNo) : 'পার্সেল'} · ওয়েটার: ${e((info.waiters || []).join(', '))}</div>
      <div>${new Date(t.sentAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</div></div>
      ${t.items.map(x => `<div class="rw"><span>${e(x.name)}${x.parcel ? ' [পার্সেল]' : ''}</span><span>× ${x.qty}</span></div>`).join('')}</div>`).join('');
    window.print();
    ri(dirty); // প্রিন্টের পর রসিদের অংশ আগের অবস্থায়
  }

  window.sendKot = async () => {
    if (sending || printing || isEditBill(bill) || !pendingCount()) return;
    if (sel.size !== 1) return toast('আগে ওয়েটার বাছুন', 1);
    sending = true; printing = true; syncButton(); // পাঠানো চলাকালে টেবিল বদলানো বন্ধ
    const draft = curDraft();
    let done;
    try {
      done = await api('/kot', 'POST', {
        billId: bill && bill._id, section: SEC, tableNo, waiters: [...sel],
        discount: { type: disc.type, value: calc().dc.value },
        lines: cart.map(x => ({ name: x.n, price: x.p, qty: x.q, special: x.sp, parcel: !!x.pr, kitchen: kitchenOf(x) }))
      });
      bill = draft.bill = done.bill;
      ri(true);
    } catch (x) { toast(x.message, 1); }
    finally { sending = false; printing = false; syncButton(); }
    if (!done) return;
    printTickets(done.tickets, done.bill);
    toast('বিল #' + done.bill.no + ' কিচেনে পাঠানো হয়েছে');
    refresh();
  };

  const since = (from, to) => {
    const s = Math.max(0, Math.floor((to - new Date(from)) / 1000));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  };
  const row = t => `<article class="kot-card${t.doneAt ? ' done' : ''}">
    <header><h3>${t.tableNo ? 'টেবিল ' + e(t.tableNo) : 'পার্সেল'}</h3>
      <b ${t.doneAt ? '' : `data-since="${e(t.sentAt)}"`}>${since(t.sentAt, t.doneAt ? new Date(t.doneAt) : Date.now() + skew)}</b></header>
    <p>বিল #${t.no}, ${KN[t.kitchen]}</p>
    <ul>${t.items.map(x => `<li><span>${e(x.name)}${x.parcel ? ' (পার্সেল)' : ''}</span><span>× ${x.qty}</span></li>`).join('')}</ul>
    <footer><button type="button" data-print="${t.billId}:${t.id}">আবার প্রিন্ট</button>
    ${t.doneAt ? '' : `<button type="button" class="ok" data-done="${t.billId}:${t.id}">খাবার এসেছে</button>`}</footer></article>`;
  const column = (title, list, empty) => `<section><h2>${title} (${list.length})</h2>
    <div class="kot-cards">${list.map(row).join('') || `<p class="kot-empty">${empty}</p>`}</div></section>`;
  window.kotServed = id => { const l = tickets.filter(t => t.billId === id); return l.length > 0 && l.every(t => t.doneAt); };
  window.drawKot = () => {
    const open = tickets.filter(t => !t.doneAt).sort((a, b) => new Date(a.sentAt) - new Date(b.sentAt));
    const ready = tickets.filter(t => t.doneAt).sort((a, b) => new Date(b.doneAt) - new Date(a.doneAt)).slice(0, 12);
    document.querySelectorAll('.kot-badge').forEach(x => { x.textContent = open.length; x.hidden = !open.length; });
    $('kot-board').innerHTML = column('রান্না হচ্ছে', open, 'এখন কোনো অর্ডার বাকি নেই।')
      + column('খাবার এসেছে', ready, 'খাবার এলে অর্ডারটি এখানে দেখাবে।');
  };

  window.refreshKot = refresh;
  async function refresh() {
    if (!CURRENT_USER) return;
    try {
      const r = await api('/kot');
      skew = new Date(r.now) - Date.now();
      tickets = r.tickets;
      drawKot();
      drawFloor();
    } catch (_) { /* পরের বার আবার চেষ্টা */ }
  }

  $('kot-board').addEventListener('click', async ev => {
    const b = ev.target.closest('[data-done], [data-print]');
    if (!b) return;
    const [billId, id] = (b.dataset.done || b.dataset.print).split(':');
    const t = tickets.find(x => x.billId === billId && x.id === id);
    if (b.dataset.print) return t && printTickets([t], t);
    b.disabled = true;
    try { await api(`/kot/${billId}/${id}/done`, 'PUT', {}); await refresh(); }
    catch (x) { toast(x.message, 1); b.disabled = false; }
  });
  document.addEventListener('keydown', ev => {
    if (ev.key !== 'F8' || $('pg-bill').hidden || $('pg-bill').classList.contains('on-floor')) return;
    ev.preventDefault();
    if (!ev.repeat) sendKot();
  });
  new MutationObserver(syncButton).observe($('wl'), { childList: true });
  setInterval(() => document.querySelectorAll('.kot-card [data-since]').forEach(x => { x.textContent = since(x.dataset.since, Date.now() + skew); }), 1000);
  setInterval(refresh, 20000);
  setTimeout(refresh, 800);
})();
