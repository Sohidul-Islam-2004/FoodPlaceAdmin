/* কিচেন অর্ডার (KOT): নতুন আইটেম প্রিন্ট, বাংলা/চাইনিজ আলাদা টিকেট, আর কতক্ষণ লাগছে তার টাইমার */
(() => {
  const KN = { bangla: 'বাংলা কিচেন', chinese: 'চাইনিজ কিচেন' };
  let tickets = [], skew = 0, sending = false;
  const KOT_PRINT = true; // প্রিন্টার না থাকলে false করুন

  const kitchenOf = x => {
    // সেভ হওয়া বিল থেকে আসা লাইনে mid থাকে না, তাই নাম দিয়েও খোঁজা হয়
    const m = M.find(i => i._id === x.mid) || M.find(i => x.n === i.name || x.n.startsWith(i.name + ' ('));
    return m ? secOf(m) : SEC;
  };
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
    const n = isEditBill(bill) ? 0 : pendingCount(), btn = $('kot-btn'), mob = $('kot-btn-m');
    btn.disabled = mob.disabled = sending || !n;
    btn.innerHTML = `KOT${n ? ` (${n})` : ''} <kbd>F8</kbd>`;
    mob.textContent = `KOT${n ? ` (${n})` : ''}`;
  }

  function printTickets(list, info) {
    $('inv').innerHTML = list.map(t => `<div class="kot"><h2>${KN[t.kitchen]}</h2>
      <div class="meta"><div class="rw"><b>বিল #${info.no} · KOT ${t.id}</b></div>
      <div>${e(tableName(info.tableNo))} · ওয়েটার: ${e((info.waiters || []).join(', '))}</div>
      <div>${new Date(t.sentAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</div></div>
      ${t.items.map(x => `<div class="rw"><span>${e(x.name)}${x.parcel ? ' [পার্সেল]' : ''}</span><span>× ${x.qty}</span></div>`).join('')}</div>`).join('');
    window.print();
    ri(dirty); // প্রিন্টের পর রসিদের অংশ আগের অবস্থায়
  }

  // সেভ হওয়া বিলে নতুন যোগ করা আইটেমের টিকেট (রান্নাঘর অনুযায়ী আলাদা)
  window.printAddedKot = (lines, info) => {
    if (!KOT_PRINT || !lines.length) return;
    const by = {};
    lines.forEach(x => (by[kitchenOf(x)] ||= []).push({ name: x.n, qty: x.q, parcel: !!x.pr }));
    printTickets(Object.entries(by).map(([kitchen, items]) => ({ id: 'ADD', kitchen, sentAt: new Date(), items })), info);
  };

  // কিচেনে না যাওয়া পিস থাকলে ফাইনাল বিল হবে না
  window.kotPending = () => isEditBill(bill) ? 0 : pendingCount();

  window.sendKot = async () => {
    if (sending || printing || isEditBill(bill) || !pendingCount()) return;
    if (sel.size !== 1) return toast('আগে ওয়েটার বাছুন', 1);
    sending = true; printing = true; syncButton(); // পাঠানো চলাকালে টেবিল বদলানো বন্ধ
    const draft = curDraft();
    let done;
    try {
      done = await api('/kot', 'POST', {
        billId: bill && bill._id, requestId: draft.kotRid || (draft.kotRid = bill ? Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12) : requestIdOf(draft)), section: curSection(), tableNo, waiters: [...sel],
        discount: { type: disc.type, value: calc().dc.value },
        lines: cart.map(x => ({ name: x.n, price: x.p, qty: x.q, special: x.sp, parcel: !!x.pr, kitchen: kitchenOf(x) }))
      });
      delete draft.kotRid; // পরের কিচেন অর্ডার নতুন অনুরোধ
      bill = draft.bill = done.bill;
      rc(true);
    } catch (x) { storeDrafts(); toast(x.message, 1); }
    finally { sending = false; printing = false; syncButton(); }
    if (!done) return;
    if (KOT_PRINT) printTickets(done.tickets, done.bill);
    toast('বিল #' + done.bill.no + ' কিচেনে পাঠানো হয়েছে');
    refresh();
  };

  const since = (from, to) => {
    const s = Math.max(0, Math.floor((to - new Date(from)) / 1000));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  };
  // বিলের উপরে ছোট তালিকা: কোন আইটেম কতক্ষণ ধরে কিচেনে, বা আনতে কতক্ষণ লেগেছে
  const clock = t => `<b data-since="${e(t.sentAt)}">${since(t.sentAt, Date.now() + skew)}</b>`;
  const itemsText = t => t.items.map(x => `${x.name}${x.parcel ? ' (পার্সেল)' : ''} × ${x.qty}`).join(', ');
  // ছোট বাক্স: K1, K2 … আর টাইমার। K-তে চাপলে আইটেম দেখায়
  const row = t => `<div class="km-row${t.doneAt ? ' done' : ''}" title="${e(itemsText(t))}">
    <button type="button" class="k" data-items="${t.billId}:${t.id}">K${e(t.id)}</button>
    ${t.doneAt ? `<small>${since(t.sentAt, new Date(t.doneAt))} ✓</small>` : clock(t)}
    ${KOT_PRINT ? `<button type="button" data-print="${t.billId}:${t.id}" title="কিচেন টিকেট আবার প্রিন্ট" aria-label="K${e(t.id)} আবার প্রিন্ট">⎙</button>` : ''}
    ${t.doneAt ? '' : `<button type="button" class="ok" data-done="${t.billId}:${t.id}">এসেছে</button>`}</div>`;
  function drawMini() {
    const active = !!bill && bill.status === 'open' && !isEditBill(bill) && cart.length > 0;
    const list = active ? tickets.filter(t => t.billId === bill._id).sort((a, b) => a.id - b.id) : [];
    $('kot-mini').hidden = !list.length;
    $('kot-mini').innerHTML = list.map(row).join('');
  }
  // টেবিল প্ল্যানের জন্য: এই বিলগুলোর সবচেয়ে পুরনো যে অর্ডার এখনো আসেনি
  window.kotWaiting = ids => {
    const t = tickets.filter(x => !x.doneAt && ids.includes(x.billId)).sort((a, b) => new Date(a.sentAt) - new Date(b.sentAt))[0];
    return t && { from: t.sentAt, text: since(t.sentAt, Date.now() + skew) };
  };

  async function refresh() {
    if (!CURRENT_USER) return;
    try {
      const r = await api('/kot');
      skew = new Date(r.now) - Date.now();
      tickets = r.tickets;
      applyDept(r.banglaOn);
      drawMini();
      drawFloor();
    } catch (_) { /* পরের বার আবার চেষ্টা */ }
  }

  $('kot-mini').addEventListener('click', async ev => {
    const b = ev.target.closest('[data-done], [data-print], [data-items]');
    if (!b) return;
    const [billId, id] = (b.dataset.done || b.dataset.print || b.dataset.items).split(':');
    const t = tickets.find(x => x.billId === billId && x.id === id);
    if (b.dataset.items) return t && toast(`K${t.id}: ${itemsText(t)}`);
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
  window.refreshKot = refresh;
  window.clearKotMini = () => { $('kot-mini').hidden = true; $('kot-mini').innerHTML = ''; };
  new MutationObserver(() => { syncButton(); drawMini(); }).observe($('wl'), { childList: true });
  setInterval(() => document.querySelectorAll('#pg-bill [data-since]').forEach(x => { x.textContent = since(x.dataset.since, Date.now() + skew); }), 1000);
  setInterval(refresh, 20000);
  setTimeout(refresh, 800);
})();
