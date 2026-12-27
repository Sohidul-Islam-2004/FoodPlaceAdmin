// বস রিপোর্ট: Excel-এর ডান পাশের ছকের হুবহু রূপ; ছবি বা লেখা হিসেবে WhatsApp / মেইলে পাঠানো যায়
(function () {
  const btn = document.getElementById('acBoss');
  if (!btn) return;
  const money = n => n ? Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }) : '-';
  const EN_NAMES = { 'চেয়ারম্যান স্যার': 'Chairman Sir', 'কামরুল স্যার': 'Kamrul sir', 'সঞ্জিদা ম্যাম': 'Sanjida mam', 'বাকি আদায়': 'Due collection food' };
  const nfc = s => String(s || '').trim().normalize('NFC');
  const enName = s => Object.entries(EN_NAMES).find(([bn]) => nfc(bn) === nfc(s))?.[1] || nfc(s) || '-';
  const HALL = nfc('হল ভাড়া প্রাপ্ত');

  // [ক্রম, বিবরণ, টাকা, মোটা অক্ষর]
  function rows() {
    acSyncChinese();
    const d = ac.data, t = acTotals(d);
    const hall = acSum((d.other || []).filter(r => [HALL, 'Hall Rent Received'].includes(nfc(r.label))));
    const due = (d.due || []).map(r => ['#', enName(r.label), money(r.amount)]);
    return [
      ['A', 'bangla sell', money(t.bangla)], ['B', 'chinese sell', money(t.chinese)],
      ['C', 'party / ordery sell', money(t.otherOnly - hall)], ['D', 'hall rent', money(hall)],
      ['1', 'total sale', money(t.totalSell)], ['2', 'total buy', money(t.totalBuy)], ['3', 'balance', money(t.gross)],
      ['4', 'foundation', money(t.foundationNoShop)], ['5', 'New Purchase', money(t.purchase)], ['6', 'Net Profit/Loss', money(t.balance)],
      ['7', 'advance pay', money(t.staffCost)], ['8', 'today deposit', money(t.todayDeposit)], ['9', 'staff present', money(ac.staffPresent)],
      ['#', 'stock', t.stock ? money(t.stock) : ''], ['#', 'Management Due', ''], ...due,
      ['#', 'Due Food Bill', money(t.due), true], ['#', 'Due collection food', t.dueCollect ? money(t.dueCollect) : ''],
      ['#', 'Bank Deposit', money(t.bankDeposit), true]
    ];
  }

  function draw(list) {
    const W = 720, H = 44, top = 150, scale = 2;
    const c = document.createElement('canvas');
    c.width = W * scale; c.height = (top + list.length * H + 16) * scale;
    const g = c.getContext('2d');
    g.scale(scale, scale);
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, c.height);
    g.fillStyle = '#000'; g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.font = 'bold 24px Arial, sans-serif'; g.fillText('Food Place Restora Chinese & Party Center', W / 2, 34);
    g.font = '16px Arial, sans-serif'; g.fillText('Konapara (Pradan Sarak), Demra, Dhaka-1362', W / 2, 66);
    g.textAlign = 'right'; g.font = '22px Arial, sans-serif'; g.fillText('Date : ' + acDateText(), W - 28, 118);
    g.strokeStyle = '#c9c9c9'; g.lineWidth = 1;
    const line = (x1, y1, x2, y2) => { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
    list.forEach(([sl, label, value, bold], i) => {
      const y = top + i * H, font = `italic ${bold ? 'bold ' : ''}22px Arial, "Noto Sans Bengali", sans-serif`;
      line(16, y, W - 16, y);
      g.font = font; g.textAlign = 'center'; g.fillText(sl, 45, y + H / 2);
      g.textAlign = 'left'; g.fillText(label, 88, y + H / 2, 370);
      g.textAlign = 'right'; g.fillText(value, W - 28, y + H / 2, 220);
    });
    const end = top + list.length * H;
    line(16, end, W - 16, end);
    [16, 74, 470, W - 16].forEach(x => line(x, top, x, end));
    return c;
  }

  const asText = list => ['*Food Place* — Date : ' + acDateText(), '', ...list.map(([sl, l, v, b]) => {
    const s = `${sl === '#' ? '•' : sl + '.'} ${l}${v ? ' : ' + v : ''}`;
    return b ? `*${s}*` : s;
  })].join('\n');

  // দৈনিক হিসাবের ভেতরের অংশ: হিসাবের ঘর নিজে বসে; বাকি, স্টক, আদায় এখানেই লেখা যায় (একই শিটে সংরক্ষণ হয়)
  const input = (k, i, f, value, label) => `<input data-k="${k}" data-i="${i}" data-f="${f}"${f === 'amount' ? ' data-calc inputmode="decimal" placeholder="-"' : ' maxlength="120"'} value="${esc(value)}" aria-label="${esc(label)}" autocomplete="off">`;
  const en = n => n ? Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }) : '';

  window.acBossSection = () => {
    const list = k => ac.data[k] || [];
    const tr = (sl, label, value, bold) => `<tr${bold ? ' class="b"' : ''}><td>${sl}</td><td>${label}</td><td>${value}</td></tr>`;
    const extra = (k, name) => {
      const n = Math.max(list(k).length, 1);
      return Array.from({ length: n }, (_, i) => tr('#', i ? '' : name, input(k, i, 'amount', en(list(k)[i]?.amount), name))).join('');
    };
    const due = list('due').map((r, i) => tr('#',
      input('due', i, 'label', enName(r.label) === '-' ? '' : enName(r.label), 'নাম') + `<button type="button" data-del="due" data-i="${i}" aria-label="মুছুন">×</button>`,
      input('due', i, 'amount', en(r.amount), enName(r.label)))).join('');
    const auto = rows().map(([sl, label, value, bold], i) => ({ sl, label, i, bold }));
    const top = auto.filter(r => r.sl !== '#').map(r => tr(r.sl, r.label, `<span data-boss="${r.i}"></span>`)).join('');
    const sum = label => auto.find(r => r.label === label).i;
    const auto2 = (label, key, bold) => tr('', label, `<span data-x="${key}"></span>`, bold);
    const block = (title, body) => `<table><tbody><tr class="h"><td colspan="2">${title}</td></tr>${body}</tbody></table>`;
    const less = list('less').map((r, i) => tr('',
      input('less', i, 'label', r.label || '', 'বাদের বিবরণ') + `<button type="button" data-del="less" data-i="${i}" aria-label="মুছুন">×</button>`,
      input('less', i, 'amount', en(r.amount), 'বাদ'))).join('');
    const left = block('Final Statement', auto2('Party Cost / Bill', 'partyCost') + auto2('New Purchase', 'purchase') + auto2('Running + Foundation', 'fr') + auto2('Staff Cost + Salary + Advance', 'staffCost') + auto2('Total Sell', 'totalSell') + auto2('Total Cost', 'totalCost') + auto2('Remaining Balance', 'balance', true))
      + block('Management &amp; Bank', auto2('Management', 'management') + auto2('Party Bill + Bank Deposit', 'partyDeposit') + less + tr('', '<button type="button" data-add="less">+ বাদ যোগ</button>', '') + auto2('Remaining', 'remain', true) + auto2('Balance %', 'grossPct') + auto2('Net Profit %', 'netPct'))
      + block('Total Sell', auto2('Party Bill', 'partyCost') + auto2('Running Cost', 'running') + auto2('Shop Rental', 'shopRent') + auto2('Staff Advance', 'staffCost') + auto2('New Purchase', 'purchase') + auto2('Management', 'management') + auto2('Profit', 'balance') + auto2('Total Sell', 'totalSell', true));
    return `<div class="boss"><div class="boss-sheet boss-left">${left}</div><div>
      <div class="boss-sheet"><header><b>Food Place Restora Chinese &amp; Party Center</b><span>Konapara (Pradan Sarak), Demra, Dhaka-1362</span><em>Date : ${acDateText()}</em></header>
      <table><tbody>${top}${extra('stock', 'stock')}${tr('#', 'Management Due', '')}${due}
        ${tr('', '<button type="button" data-add="due">+ নাম যোগ</button>', '')}
        ${tr('#', 'Due Food Bill', `<span data-boss="${sum('Due Food Bill')}"></span>`, true)}${extra('dueCollect', 'Due collection food')}
        ${tr('#', 'Bank Deposit', `<span data-boss="${sum('Bank Deposit')}"></span>`, true)}</tbody></table></div>
      <div class="boss-send">
        ${navigator.share ? '<button type="button" class="btn" data-send="share">ছবি পাঠান (WhatsApp / মেইল)</button>' : ''}
        <button type="button" class="btn" data-send="save">ছবি ডাউনলোড</button>
        <button type="button" class="btn" data-send="wa">WhatsApp-এ লেখা</button>
        <button type="button" class="btn" data-send="mail">মেইলে লেখা</button>
      </div></div></div>`;
  };

  window.acBossRefresh = () => {
    const cells = document.querySelectorAll('#acBody [data-boss]');
    if (!cells.length) return;
    const all = rows(), t = acTotals(ac.data);
    document.querySelectorAll('#acBody [data-x]').forEach(el => { el.textContent = money(t[el.dataset.x]) + (el.dataset.x.endsWith('Pct') && t[el.dataset.x] ? '%' : ''); });
    cells.forEach(el => { el.textContent = all[el.dataset.boss][2]; });
  };

  const name = () => `hisab-${ac.date}.png`;
  const download = url => { const a = document.createElement('a'); a.href = url; a.download = name(); document.body.appendChild(a); a.click(); a.remove(); };
  window.acBossPrint = () => {
    const w = window.open('', '_blank');
    if (!w) return toast('প্রিন্ট করতে পপ-আপ চালু করুন');
    const img = w.document.createElement('img');
    img.style.cssText = 'display:block;max-width:100%;max-height:95vh;margin:auto';
    img.onload = () => w.print();
    img.src = draw(rows()).toDataURL('image/png');
    w.document.body.appendChild(img);
  };

  document.getElementById('acBody').addEventListener('click', e => {
    const b = e.target.closest('[data-send]');
    if (!b || ac.loadedDate !== ac.date) return;
    flushAc().catch(err => toast(err.message));
    const list = rows(), how = b.dataset.send, title = 'Daily Hisab ' + acDateText();
    if (how === 'wa') return window.open('https://wa.me/?text=' + encodeURIComponent(asText(list)), '_blank', 'noopener');
    if (how === 'mail') return void (location.href = `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(asText(list).replace(/\*/g, ''))}`);
    const url = draw(list).toDataURL('image/png');
    if (how === 'save') return download(url);
    // চাপ দেওয়ার সাথে সাথেই শেয়ার খুলতে হয়, তাই ফাইল অপেক্ষা ছাড়া বানানো
    const file = new File([Uint8Array.from(atob(url.split(',')[1]), c => c.charCodeAt(0))], name(), { type: 'image/png' });
    if (!navigator.canShare?.({ files: [file] })) { download(url); return toast('এই ব্রাউজারে ছবি শেয়ার হয় না, ডাউনলোড হলো'); }
    navigator.share({ files: [file], title }).catch(err => { if (err.name !== 'AbortError') { download(url); toast('শেয়ার হয়নি, ছবি ডাউনলোড হলো'); } });
  });

  btn.onclick = () => acGoView('final');
})();
