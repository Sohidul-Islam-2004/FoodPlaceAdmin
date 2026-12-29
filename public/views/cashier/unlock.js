/* ম্যানেজার PIN-এর পপ-আপ: লক (🔒) খোলা ও "সরানো" তালিকা থেকে ডিলিট।
   পাশে বসা কেউ যেন PIN না দেখে, তাই স্ক্রিনে কোনো নম্বর বাটন নেই; শুধু কিবোর্ডে লেখা যায় আর পর্দায় ● দেখায়। */
(() => {
  const dlg = document.createElement('dialog');
  dlg.id = 'unlock-dlg';
  dlg.setAttribute('aria-labelledby', 'ul-title');
  dlg.innerHTML = `<form class="ul-box" novalidate autocomplete="off">
    <button type="button" class="ul-close" aria-label="বন্ধ">×</button>
    <div class="ul-ico" aria-hidden="true">🔒</div>
    <h2 id="ul-title"></h2>
    <p class="ul-item"></p>
    <div class="ul-qty"><span>কয়টি সরাবেন?</span>
      <div><button type="button" data-step="-1" aria-label="কমান">−</button><b></b><button type="button" data-step="1" aria-label="বাড়ান">+</button></div>
    </div>
    <label class="ul-pin">
      <input type="text" inputmode="numeric" maxlength="6" autocomplete="off" spellcheck="false" aria-label="৬ অঙ্কের PIN">
      <span class="ul-dots" aria-hidden="true">${'<i></i>'.repeat(6)}</span>
    </label>
    <p class="ul-hint">কিবোর্ডে ৬ অঙ্কের PIN লিখে Enter চাপুন</p>
    <p class="ul-err" role="alert"></p>
    <button type="submit" class="ul-ok"></button>
  </form>`;
  document.body.appendChild(dlg);

  const q = s => dlg.querySelector(s);
  const input = q('input'), err = q('.ul-err'), ok = q('.ul-ok');
  let job = null, busy = false;

  function draw() {
    q('.ul-qty').hidden = !(job.max > 1);
    q('.ul-qty b').textContent = job.qty;
    q('[data-step="-1"]').disabled = job.qty <= 1;
    q('[data-step="1"]').disabled = job.qty >= job.max;
    dlg.querySelectorAll('.ul-dots i').forEach((d, i) => d.classList.toggle('on', i < input.value.length));
    ok.disabled = busy || input.value.length !== 6;
    ok.textContent = busy ? 'যাচাই হচ্ছে…' : job.ok;
  }
  function setPin(v) {
    input.value = toEnDigits(v).replace(/\D/g, '').slice(0, 6);
    draw();
  }

  // run(pin, qty) ভুল হলে error ছোড়ে; তখন পপ-আপেই দেখায়
  window.askPin = ({ title, text, max = 1, ok: label, run }) => {
    if (dlg.open) return;
    job = { qty: max, max, ok: label, run };
    q('#ul-title').textContent = title;
    q('.ul-item').textContent = text;
    busy = false;
    err.textContent = '';
    setPin('');
    dlg.showModal();
    input.focus();
  };

  // কিচেনে যাওয়া আইটেম সার্ভারে কমানো; PIN না দিলে অ্যাডমিন কন্ট্রোলের অনুমতিতে চলে
  async function removeSent(draft, line, qty, rid, managerPin) {
    if (curDraft() !== draft || !cart.includes(line) || !bill) return;
    printing = true; // শেষ না হওয়া পর্যন্ত সেভ বা টেবিল বদল নয়
    let saved;
    try {
      saved = await api(`/bills/${bill._id}/remove-line`, 'POST', {
        rid, draft: String(CUR), name: line.n, price: line.p, parcel: !!line.pr, qty, managerPin, rev: bill.rev || 0
      });
    } finally { printing = false; }
    line.q -= qty;
    if (line.q < 1) cart.splice(cart.indexOf(line), 1);
    if (saved.voidedAt) { // বিলে আর কোনো পাঠানো আইটেম নেই
      bill = draft.bill = null; delete draft.rid; delete draft.kotRid;
      window.clearKotMini?.();
      if (!cart.length) dropDraft(draft.k); else rc();
    } else {
      bill = draft.bill = saved;
      rc();
    }
    toast(`${line.n} × ${qty} সরানো হয়েছে`);
    window.refreshKot?.();
  }

  window.openUnlock = i => {
    const line = cart[i], draft = curDraft();
    if (printing || !line || !bill || bill.status !== 'open') return;
    const rid = uid();
    askPin({
      title: 'অ্যাডমিন PIN দিন', text: `${line.n}${line.pr ? ' (পার্সেল)' : ''} · ${T(line.p)}`,
      max: line.q, ok: 'লক খুলে সরান',
      run: (managerPin, qty) => removeSent(draft, line, qty, rid, managerPin)
    });
  };

  // অ্যাডমিন কন্ট্রোল: যে পিস এখনো কিচেনে যায়নি সেটা আগে, বাকিটা সার্ভার থেকে
  window.adminReduce = async (i, count) => {
    const line = cart[i], draft = curDraft();
    if (printing || !line) return;
    const free = Math.min(count, freeQty(line));
    if (free) { toGone(line, free); line.q -= free; }
    try { await removeSent(draft, line, count - free, uid()); }
    catch (x) { toast(x.message, 1); rc(); }
  };

  /* ---------- অ্যাডমিন কন্ট্রোল: একবার PIN, তারপর বের হওয়া পর্যন্ত আর লাগে না ---------- */
  const btn = $('admin-btn'), label = btn.querySelector('span');

  function redraw() {
    rc(dirty);
    if (!$('pg-hist').hidden) rh();
  }
  window.exitAdmin = () => {
    if (!window.adminToken) return;
    window.adminToken = '';
    document.body.classList.remove('admin-on');
    label.textContent = 'অ্যাডমিন কন্ট্রোল';
    redraw();
    toast('অ্যাডমিন কন্ট্রোল বন্ধ');
  };
  window.toggleAdmin = () => {
    if (window.adminToken) return exitAdmin();
    askPin({
      title: 'অ্যাডমিন কন্ট্রোল', text: 'একবার PIN দিলে বের হওয়া পর্যন্ত আর লাগবে না', ok: 'চালু করুন',
      run: async managerPin => {
        window.adminToken = (await api('/admin-mode', 'POST', { managerPin })).token;
        document.body.classList.add('admin-on');
        label.textContent = 'অ্যাডমিন থেকে বের হোন';
        redraw();
        toast('অ্যাডমিন কন্ট্রোল চালু');
      }
    });
  };
  async function submit() {
    if (busy || input.value.length !== 6) return;
    busy = true;
    draw();
    try {
      await job.run(input.value, job.qty);
      busy = false;
      dlg.close();
    } catch (x) {
      busy = false;
      setPin('');
      err.textContent = x.message;
      q('.ul-box').classList.remove('shake');
      void q('.ul-box').offsetWidth;
      q('.ul-box').classList.add('shake');
      input.focus();
    }
  }

  dlg.addEventListener('click', ev => {
    const b = ev.target.closest('button');
    if (!b || b.type === 'submit' || busy) return;
    if (b.classList.contains('ul-close')) return dlg.close();
    if (b.dataset.step) job.qty = Math.min(job.max, Math.max(1, job.qty + +b.dataset.step));
    draw();
    input.focus();
  });
  input.addEventListener('input', () => { err.textContent = ''; setPin(input.value); });
  q('form').addEventListener('submit', ev => { ev.preventDefault(); submit(); });
  // পপ-আপ খোলা থাকলে F8/F9 ইত্যাদি পেছনের বিলে যাবে না
  dlg.addEventListener('keydown', ev => {
    ev.stopPropagation();
    if (/^F(2|8|9)$/.test(ev.key)) ev.preventDefault();
  });
  dlg.addEventListener('cancel', ev => { if (busy) ev.preventDefault(); });
  dlg.addEventListener('close', () => { input.value = ''; });

  /* ---------- কাস্টমার বিল: টাকা দেওয়ার আগে দেখার কপি। সেভ হয় না, টেবিল খোলা থাকে ---------- */
  let printingPre = false;
  window.preBill = async () => {
    if (printing || printingPre || dlg.open || !cart.length || isEditBill(bill)) return;
    if (sel.size !== 1 || !activeW().some(w => sel.has(w.name))) return toast('কাস্টমার বিল প্রিন্ট করতে একজন সক্রিয় ওয়েটার বাছুন', 1);
    printingPre = true;
    const k = calc();
    const lines = cart.map(x => ({ name: x.n, price: x.p, qty: x.q, parcel: !!x.pr }));
    const waiters = [...sel], table = tableNo, open = bill, draft = curDraft();
    try {
      // আগে সার্ভারে লক, তারপর ছাপা; সার্ভার না পেলে ছাপা হয় না
      printing = true;
      let done;
      try {
        done = await api('/prebill', 'POST', {
          billId: open && open._id, requestId: requestIdOf(draft), rev: open ? open.rev || 0 : undefined, section: curSection(), tableNo: table, waiters,
          discount: { type: disc.type, value: k.dc.value },
          lines: cart.map(x => ({ name: x.n, price: x.p, qty: x.q, special: x.sp, parcel: !!x.pr }))
        });
      } finally { printing = false; }
      bill = draft.bill = done;
      rc(true);
      const no = done.no;
      await printReceipt(buildInvoiceHtml({
        no, createdAt: Date.now(), waiters, tableNo: table,
        cashier: done.cashierName || (CURRENT_USER && CURRENT_USER.name),
        lines,
        total: k.t, discount: k.dc, status: 'open', preBill: true
      }));
    } catch (x) {
      toast(x.message, 1);
    } finally {
      printingPre = false;
      ri(dirty); // প্রিন্টের পর রসিদের অংশ আগের অবস্থায়
    }
  };
  document.addEventListener('keydown', ev => {
    if (ev.key !== 'F7' || $('pg-bill').hidden || $('pg-bill').classList.contains('on-floor')) return;
    ev.preventDefault();
    if (!ev.repeat) preBill();
  });
})();
