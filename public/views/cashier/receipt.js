// ৮০মিমি থার্মাল রসিদ: টেমপ্লেট, কাগজের মাপ ও প্রিন্ট। e, T, isParcelNo, tableName আসে cashier.js থেকে।
const RECEIPT_LOGO = '/shared/images/logo-clear.png';
// MIN_RECEIPT_HEIGHT_MM ও RECEIPT_CREDIT আছে cashier.js-এর ওপরে
new Image().src = RECEIPT_LOGO; // প্রথম প্রিন্টের আগেই লোগো ক্যাশে থাকুক

const rcNum = n => (Math.round(n * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rcTk = n => 'Tk ' + rcNum(n);
const rcRow = (label, value, cls = '') => `<div class="r-row ${cls}"><span>${label}</span><span>${value}</span></div>`;

function buildInvoiceHtml({ no, createdAt, waiters, cashier, tableNo, lines, total, discount, paid = 0, status, duplicate = false, preBill = false }) {
  const off = discount && discount.amount > 0 ? discount : null;
  const when = new Date(createdAt || Date.now());
  const date = when.toLocaleDateString('en-GB');
  const time = when.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  const table = isParcelNo(tableNo) ? `Parcel ${PARCEL_NOS.indexOf(String(tableNo)) + 1}` : tableNo ? `Table No: ${e(tableNo)}` : '';

  const rows = lines.map(l => `<div class="r-item r-cols">
<span class="r-item-name">${e(l.name)}${l.parcel ? ' [Parcel]' : ''}</span>
<span>${l.qty}</span><span>${rcNum(l.price)}</span><span>${rcNum(l.price * l.qty)}</span>
</div>`).join('');
  const count = lines.reduce((sum, l) => sum + Number(l.qty), 0);

  // টাকা লেখা না থাকলে "দিয়েছে/ফেরত" ছাপা হয় না; কম দিলে "বাকি"
  const diff = Math.round((paid - total) * 100) / 100;
  const due = paid > 0 && diff < 0;
  const cash = paid > 0
    ? rcRow('Cash Received:', rcTk(paid)) + rcRow(due ? 'Due:' : 'Change Return:', rcTk(Math.abs(diff)))
    : '';
  // নিচের সিল: কাস্টমার বিল ও খোলা বিলে NOT PAID, কম দিলে DUE, পুরো দেওয়া সেভ বিলে PAID
  const seal = (title, note) => `<div class="r-stamp"><div><b>${title}</b><span>${note}</span></div></div>`;
  const stamp = preBill || status === 'open' ? seal('NOT PAID', 'PLEASE PAY AT THE COUNTER')
    : status !== 'paid' ? ''
    : due ? seal('DUE', rcTk(-diff))
    : seal('★ PAID ★', 'CASH RECEIVED');

  return `<div class="rcpt">
<header class="r-head">
<img class="r-logo" src="${RECEIPT_LOGO}" alt="">
<div class="r-name">FOOD PLACE - RESTAURANT &amp; PARTY CENTER</div>
<div>Main Road, Konapara Paradogair,<br>Demra, Dhaka</div>
<div>Phone: 01931-905088, 01991-660265</div>
</header>
<div class="r-title">${preBill ? 'CUSTOMER BILL' : 'CASH MEMO'}${duplicate ? ' <span class="r-dup">DUPLICATE</span>' : ''}</div>
<div class="r-meta">
<div class="r-meta-top"><b>Bill No: #${no || '—'}</b><b>${table}</b></div>
${rcRow(`Date: ${date}`, time)}
<div>Cashier: ${e(cashier || '-')}</div>
<div>Waiter: ${e((waiters || []).join(', ') || '-')}</div>
</div>
<div class="r-cols r-th"><span>Item</span><span>Qty</span><span>Rate</span><span>Amount</span></div>
<div class="r-items">${rows}</div>
<div class="r-sum">
${rcRow(`Subtotal (${count} items):`, rcTk(total + (off ? off.amount : 0)))}
${rcRow(`Discount${off && off.type === 'pct' ? ` (${off.value}%)` : ''}:`, off ? `-${rcTk(off.amount)}` : rcTk(0))}
${rcRow('NET TOTAL:', rcTk(total), 'r-total')}
${cash}
</div>
${stamp}
<footer class="r-foot">
<div>Thank You, Please Visit Again!</div>
${RECEIPT_CREDIT ? `<small>${e(RECEIPT_CREDIT)}</small>` : ''}
</footer>
</div>`;
}

/* কাগজের উচ্চতা: CSS-এ "size: 80mm auto" বৈধ নয় (ব্রাউজার বাদ দিয়ে দেয়),
   তাই রসিদ মেপে প্রতিবার ঠিক সেই উচ্চতার @page বসানো হয়। কিচেন টিকেটে এটি সরিয়ে ফেলা হয়। */
function sizeReceiptPage() {
  let style = document.getElementById('receipt-page');
  const box = document.getElementById('inv'), rcpt = box && box.querySelector(':scope > .rcpt');
  if (!rcpt) { style?.remove(); return; }
  rcpt.querySelector('.receipt-spacer')?.remove();
  const before = box.style.cssText;
  box.style.cssText = 'display:block;position:absolute;left:-10000px;top:0;width:80mm;padding:0';
  // শিরোনাম এক লাইনেই রাখা: অন্য ফন্টে চওড়া হলে অক্ষর ছোট হয়
  const name = rcpt.querySelector('.r-name');
  name.style.fontSize = '';
  for (let size = parseFloat(getComputedStyle(name).fontSize); name.scrollWidth > name.clientWidth && size > 8; ) name.style.fontSize = (size -= 0.25) + 'px';
  let px = rcpt.getBoundingClientRect().height;
  const minPx = MIN_RECEIPT_HEIGHT_MM * 96 / 25.4;
  if (px < minPx) {
    const spacer = document.createElement('div');
    spacer.className = 'receipt-spacer';
    spacer.style.height = minPx - px + 'px';
    rcpt.querySelector('.r-foot').before(spacer); // ফুটার রসিদের নিচে থাকে
    px = minPx;
  }
  box.style.cssText = before;
  const mm = Math.ceil(px * 25.4 / 96) + 1; // +1মিমি: গোল করার ভুলে ফাঁকা দ্বিতীয় পাতা যেন না আসে
  if (!style) {
    style = document.createElement('style');
    style.id = 'receipt-page';
    document.head.appendChild(style);
  }
  style.textContent = `@page { size: 80mm ${mm}mm; margin: 0; }`;
}
addEventListener('beforeprint', sizeReceiptPage); // বাটন বা Ctrl+P, দুই ক্ষেত্রেই

// লোগো ও ফন্ট লোড হওয়ার পর প্রিন্ট; নেট খারাপ হলে সর্বোচ্চ ২ সেকেন্ড অপেক্ষা
async function printReceipt(html) {
  const box = document.getElementById('inv');
  box.innerHTML = html;
  const assets = Promise.allSettled([
    box.querySelector('.r-logo').decode(),
    document.fonts.load("400 12px 'FP Receipt'", 'বিল 1'),
    document.fonts.load("700 12px 'FP Receipt'", 'বিল 1')
  ]);
  await Promise.race([assets, new Promise(done => setTimeout(done, 2000))]);
  box.innerHTML = html; // অপেক্ষার মধ্যে স্ক্রিন #inv বদলে থাকতে পারে
  sizeReceiptPage();
  window.print();
}
