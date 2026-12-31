/* ---------- বিক্রি বিশ্লেষণ ---------- */
let AN = null, AN_RANGE = '7', AN_SORT = 'qty', AN_SEQ = 0;

const anNum = n => (Math.round(n * 100) / 100).toLocaleString('bn-BD');
const anTk = n => '৳' + anNum(n);
const anShift = (date, n) => new Date(Date.parse(date + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const anDate = (date, opt = { day: 'numeric', month: 'short' }) => new Date(date + 'T00:00:00').toLocaleDateString('bn-BD', opt);
const anHour = h => `${h < 4 || h >= 20 ? 'রাত' : h < 12 ? 'সকাল' : h < 16 ? 'দুপুর' : h < 18 ? 'বিকাল' : 'সন্ধ্যা'} ${anNum(h % 12 || 12)}টা`;

// বাছা সময়সীমা প্রতিবার আজকের তারিখ ধরে বসে, তাই রাত ৩টার পরেও ঠিক থাকে
function anDates() {
  const today = bizToday();
  if (AN_RANGE === 'today') return [today, today];
  if (AN_RANGE === 'yesterday') return [anShift(today, -1), anShift(today, -1)];
  if (AN_RANGE === 'month') return [today.slice(0, 8) + '01', today];
  if (AN_RANGE === 'custom') return [$('an-from').value, $('an-to').value];
  return [anShift(today, 1 - AN_RANGE), today];
}

const al = G(async () => {
  const [from, to] = anDates(), seq = ++AN_SEQ;
  for (const [id, v] of [['an-from', from], ['an-to', to]]) { $(id).value = v; $(id).max = bizToday(); }
  document.querySelectorAll('.an-ranges button').forEach(b => {
    b.classList.toggle('on', b.dataset.r === AN_RANGE);
    b.setAttribute('aria-pressed', b.dataset.r === AN_RANGE);
  });
  AN = null;
  $('an-body').innerHTML = '<div class="blank">হিসাব আনা হচ্ছে…</div>';
  try {
    const data = await api('/reports/analysis?' + new URLSearchParams({ from, to, section: SEC }));
    if (seq !== AN_SEQ) return; // এর মধ্যে অন্য তারিখ বাছা হয়েছে
    AN = { ...data, from, to };
    ra();
  } catch (error) {
    if (seq === AN_SEQ) $('an-body').innerHTML = `<div class="blank">${e(error.message)}<br><button type="button" class="top-print" onclick="al()">আবার চেষ্টা করুন</button></div>`;
    throw error;
  }
});

function anRange(r) { AN_RANGE = r; al(); }
function anCustom() {
  let from = $('an-from').value, to = $('an-to').value;
  if (!from || !to) return;
  if (from > to) [from, to] = [to, from];
  $('an-from').value = from; $('an-to').value = to;
  AN_RANGE = 'custom'; al();
}
function anSort(k) { AN_SORT = k; ra(); }

// আগের সমান সময়ের তুলনায় কত বাড়ল/কমল
function anDelta(now, before) {
  if (!before) return '<small class="an-delta">আগের সময়ে বিক্রি নেই</small>';
  const p = Math.round((now - before) / before * 100);
  if (!p) return '<small class="an-delta">আগের সময়ের সমান</small>';
  return `<small class="an-delta ${p > 0 ? 'up' : 'down'}">${p > 0 ? '▲' : '▼'} ${anNum(Math.abs(p))}% ${p > 0 ? 'বেশি' : 'কম'}</small>`;
}

function anBars(rows, label, short) {
  const max = Math.max(1, ...rows.map(r => r.sales));
  const every = Math.ceil(rows.length / 12);
  return `<div class="an-chart"><div class="an-bars">${rows.map((r, i) => {
    const tip = `${label(r)}: ${anTk(r.sales)} · ${anNum(r.bills)}টি বিল`;
    return `<button type="button" class="an-col${r.sales === max ? ' peak' : ''}" title="${tip}" aria-label="${tip}" data-tip="${tip}" onclick="this.closest('.an-chart').nextElementSibling.textContent = this.dataset.tip">
      <span class="an-bar"><i style="height:${Math.max(r.sales ? 2 : 0, r.sales / max * 100)}%"></i></span>
      <small>${i % every ? '&nbsp;' : short(r)}</small></button>`;
  }).join('')}</div></div><p class="an-tip">${(() => { const top = rows.find(r => r.sales === max); return top ? `সবচেয়ে বেশি: ${label(top)}, ${anTk(top.sales)}` : ''; })()}</p>`;
}

// ব্যবসার দিন রাত ৩টায় শুরু, তাই ঘণ্টাও সেখান থেকে; শুরু ও শেষের ফাঁকা ঘণ্টা বাদ
function anHourRows(hours) {
  const ordered = [...hours.slice(3), ...hours.slice(0, 3)];
  const used = ordered.map((h, i) => h.bills ? i : -1).filter(i => i >= 0);
  return used.length ? ordered.slice(used[0], used[used.length - 1] + 1) : [];
}

const AN_SECTIONS = [['bangla', 'বাংলা'], ['chinese', 'চাইনিজ']];
const anTopItems = k => [...AN.top[k]].sort((a, b) => b[AN_SORT] - a[AN_SORT]).slice(0, 15);

function anTable(top) {
  if (!top.length) return '<p class="an-tip">এই সময়ে কোনো বিক্রি নেই</p>';
  const max = Math.max(1, ...top.map(x => x[AN_SORT]));
  return `<table class="an-table"><thead><tr><th>ক্রম</th><th>খাবার</th><th>কতটি</th><th>টাকা</th></tr></thead><tbody>${top.map((x, i) => `<tr><td>${anNum(i + 1)}</td><td><span>${e(x.name)}</span><i style="width:${x[AN_SORT] / max * 100}%"></i></td><td>${anNum(x.qty)}</td><td>${anTk(x.amount)}</td></tr>`).join('')}</tbody></table><p class="an-tip">খাবারের টাকা ডিসকাউন্টের আগের দামে ধরা।</p>`;
}

function ra() {
  if (!AN) return;
  const t = AN.totals, p = AN.previous, single = AN.from === AN.to;
  const range = single ? anDate(AN.from, { day: 'numeric', month: 'long', year: 'numeric' }) : `${anDate(AN.from)} – ${anDate(AN.to)}`;
  const fact = (name, value, extra = '') => `<div><small>${name}</small><b>${value}</b>${extra}</div>`;
  const panel = (title, body, head = '') => `<section class="an-panel"><header><h2>${title}</h2>${head}</header>${body}</section>`;
  const sorter = `<div class="an-ranges" role="group" aria-label="সাজানোর ধরন">${[['qty', 'পরিমাণে'], ['amount', 'টাকায়']].map(([k, n]) => `<button type="button" class="${AN_SORT === k ? 'on' : ''}" onclick="anSort('${k}')">${n}</button>`).join('')}</div>`;
  const hourRows = anHourRows(AN.hours);
  const days = AN.days;

  $('an-body').innerHTML = (!t.bills ? `<div class="blank">${range}: এই বিভাগে কোনো বিক্রি নেই।</div>` : `
  <div class="an-summary">
    <div class="an-hero"><small>মোট বিক্রি, ${range}</small><b>${anTk(t.sales)}</b>${anDelta(t.sales, p.sales)}</div>
    <div class="an-facts">
      ${fact('মোট বিল', anNum(t.bills) + 'টি', anDelta(t.bills, p.bills))}
      ${fact('গড় বিল', anTk(t.average), anDelta(t.average, p.average))}
      ${fact('খাবার বিক্রি', anNum(t.qty) + 'টি', anDelta(t.qty, p.qty))}
      ${fact('ডিসকাউন্ট', anTk(t.discount))}
      ${fact('ওয়েটার বোনাস', anTk(t.bonus))}
      ${fact('বোনাস বাদে বিক্রি', anTk(t.net))}
    </div>
  </div>
  <div class="an-grid">
    ${single ? '' : panel('দিন অনুযায়ী বিক্রি', anBars(days, r => anDate(r.date, { weekday: 'short', day: 'numeric', month: 'short' }), r => anDate(r.date, { day: 'numeric' })))}
    ${panel(single ? 'ঘণ্টা অনুযায়ী বিক্রি' : 'কোন সময়ে বেশি বিক্রি', anBars(hourRows, r => anHour(r.hour), r => anNum(r.hour % 12 || 12)))}
  </div>`) + `
  <div class="an-grid an-tops">
    ${AN_SECTIONS.map(([k, name]) => panel(`${name}: সেরা ১৫টি খাবার`, anTable(anTopItems(k)), sorter)).join('')}
  </div>`;
}

async function printAnalysis() {
  if (!AN || !AN_SECTIONS.some(([k]) => AN.top[k].length)) return toast('প্রিন্ট করার মতো কোনো বিক্রি নেই', 1);
  const t = AN.totals;
  await printReceipt(`<div class="rcpt r-com">
${slipHead('বিক্রি বিশ্লেষণ', AN.from === AN.to ? anDate(AN.from) : `${anDate(AN.from)} – ${anDate(AN.to)}`)}
<section class="r-slip">
<div class="r-slip-name">${SEC === 'chinese' ? 'চাইনিজ' : 'বাংলা'} বিভাগের হিসাব</div>
${rcRow('মোট বিল', anNum(t.bills) + 'টি')}${rcRow('গড় বিল', slipTk(t.average))}${rcRow('ডিসকাউন্ট', slipTk(t.discount))}
${rcRow('মোট বিক্রি', slipTk(t.sales), 'r-total')}
</section>
${AN_SECTIONS.filter(([k]) => AN.top[k].length).map(([k, name]) => `<section class="r-slip">
<div class="r-slip-name">${name}: সেরা ১৫টি খাবার</div>
${anTopItems(k).map((x, i) => rcRow(`${anNum(i + 1)}. ${e(x.name)}`, anNum(x.qty) + 'টি')).join('')}
</section>`).join('')}
${slipFoot()}
</div>`);
}
