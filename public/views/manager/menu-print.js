(() => {
  const SHOP = 'ফুড প্লেস রেস্তোঁরা ও পার্টি সেন্টার';
  const PHONE = 'মোবাইলঃ ০১৯৩১–৯০৫০৮৮, ০১৯৯১–৬৬০২৬৫';

  const CFG = {
    bangla: { cols: 4, cap: 27, page: 'A4 landscape', title: 'খাবারের মূল্য তালিকা' },
    chinese: { cols: 2, cap: 37, page: 'A4 portrait', title: 'Chinese Menu' },
    // বাংলা মেনুর হুবহু লেআউট, শুধু দামের ঘরে চাইনিজ দাম
    diff: { cols: 4, cap: 27, page: 'A4 landscape', title: 'খাবারের মূল্য তালিকা (চাইনিজ)' }
  };

  // প্রতিটি আইটেম/সাইজ থেকে একটি করে সারি
  function groups(sec) {
    const cn = sec === 'chinese', df = sec === 'diff';
    return mn.cats.filter(c => (mn.catSec[c] || 'bangla') === (df ? 'bangla' : sec)).map(c => ({
      name: c,
      rows: mn.items.filter(m => m.category === c).sort(mnByCode).flatMap(m => {
        const name = cn ? (m.nameEn || m.name) : m.name;
        const vs = m.variants && m.variants.length ? m.variants : [{}];
        return vs.map(v => ({
          code: m.code || '–',
          name: vs.length > 1 ? `${name} (${v.label})` : name,
          // চাইনিজ তালিকায়: আলাদা চাইনিজ দাম থাকলে সেটি, নইলে সাধারণ দামই
          price: df && v.chinese_price > 0 ? `${bnNum(v.chinese_price)} /-`
            : v.price > 0 ? (cn ? `${v.price}/-` : `${bnNum(v.price)} /-`) : '–'
        }));
      })
    })).filter(g => g.rows.length);
  }

  // ক্যাটাগরিগুলো কলামে সাজানো; জায়গা না হলে পরের কলামে
  function layout(list, cap) {
    const cols = [];
    let col, used = cap;
    const next = () => { col = []; cols.push(col); used = 0; };
    list.forEach(g => {
      const need = g.rows.length + 1;
      if (used + need > cap && (need <= cap || cap - used < 4)) next();
      let rows = g.rows, name = g.name;
      while (rows.length) {
        if (cap - used < 2) next();
        const part = rows.slice(0, cap - used - 1);
        col.push({ name, rows: part });
        used += part.length + 1;
        rows = rows.slice(part.length);
        name = g.name + (sec(g.name) === 'chinese' ? ' (cont.)' : ' (চলমান)');
      }
    });
    return cols;
  }
  const sec = c => mn.catSec[c] || 'bangla';

  function column(blocks, i, section, cap) {
    const cn = section === 'chinese';
    const head = cn ? ['Code', 'Item Name', 'Price (Tk)'] : ['কোড', '', 'মূল্য'];
    let used = 0;
    const body = blocks.map((b, n) => {
      used += b.rows.length + 1;
      const title = cn || n ? `<tr class="cat"><th colspan="3">${esc(b.name)}</th></tr>` : '';
      return title + b.rows.map(r => `<tr><td class="c">${esc(r.code)}</td><td class="n"><span>${esc(r.name)}</span></td><td class="p">${esc(r.price)}</td></tr>`).join('');
    }).join('');
    const blank = cn ? '' : '<tr><td></td><td></td><td></td></tr>'.repeat(Math.max(0, cap - used + 1));
    return `<table class="t${i % 4}"><colgroup><col class="a"><col><col class="b"></colgroup>
      <thead><tr><th>${head[0]}</th><th>${esc(cn ? head[1] : blocks[0].name)}</th><th>${head[2]}</th></tr></thead>
      <tbody>${body}${blank}</tbody></table>`;
  }

  function html(section) {
    const c = CFG[section], cn = section === 'chinese';
    const cols = layout(groups(section), c.cap);
    const pages = [];
    for (let i = 0; i < cols.length; i += c.cols) pages.push(cols.slice(i, i + c.cols));
    return `<!doctype html><html><head><meta charset="utf-8">
<title>${cn ? 'Food-Place-Chinese-Menu' : section === 'diff' ? 'Food-Place-Chinese-Hall-Price' : 'Food-Place-Bangla-Menu'}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Serif+Bengali:wght@500;700;800&display=swap">
<style>
@page{size:${c.page};margin:7mm}
*{box-sizing:border-box;margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:'Noto Serif Bengali',serif;color:#000;width:${cn ? 196 : 283}mm}
.page{break-after:page}.page:last-child{break-after:auto}
header{text-align:center;height:25mm;line-height:1.3}
h1{font-size:19pt}header p{font-size:9pt;font-weight:700}
h2{font-size:13pt;display:inline-block;border-bottom:.4mm solid #000}
.grid{display:grid;grid-template-columns:repeat(${c.cols},1fr);gap:${cn ? 6 : 4}mm;align-items:start}
table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:9pt;font-weight:700}
col.a{width:11mm}col.b{width:${cn ? 20 : 17}mm}
th,td{border:.25mm solid #000;height:${cn ? 6.3 : 6}mm;padding:0 1mm;overflow:hidden;white-space:nowrap;line-height:1.2}
.c,.p{text-align:center}.n span{display:block;overflow:hidden}
thead th{background:#fff;font-size:10pt}
.cat th{background:#fff;font-size:10.5pt}
.t0 td{background:#8db3e2}.t1 td{background:#fbd4b4}.t2 td{background:#ccc0d9}.t3 td{background:#f2dbdb}
${cn ? `header{color:#7a1220}h2{border-color:#c9a227}
th,td{border-color:#c9a227}table td{background:#fff!important}
tbody tr:nth-child(even) td{background:#fbf5e6!important}
thead th,.cat th{background:#7a1220;color:#fff}.cat th{background:#f0e0ae;color:#7a1220}` : ''}
</style></head><body>
${pages.map(p => `<div class="page"><header><h1>${SHOP}</h1><p>${PHONE}</p><h2>${c.title}</h2></header>
<div class="grid">${p.map((b, i) => column(b, i, section, c.cap)).join('')}</div></div>`).join('')}
</body></html>`;
  }

  function printMenu(section) {
    if (!groups(section).length) return toast('এই বিভাগে কোনো আইটেম নেই');
    document.getElementById('mnPrintFrame')?.remove();
    const f = document.createElement('iframe');
    f.id = 'mnPrintFrame';
    f.style.cssText = 'position:fixed;left:-10000px;top:0;width:1100px;height:800px;border:0';
    f.onload = async () => {
      const d = f.contentDocument;
      await d.fonts.ready;
      // লম্বা নাম কেটে না গিয়ে ছোট ফন্টে বসবে
      d.querySelectorAll('.n span').forEach(s => {
        for (let size = 9; s.scrollWidth > s.clientWidth && size > 6; size -= .5) s.style.fontSize = (size - .5) + 'pt';
      });
      f.contentWindow.focus();
      f.contentWindow.print();
    };
    f.srcdoc = html(section);
    document.body.appendChild(f);
  }

  document.querySelectorAll('[data-mn-print]').forEach(b => { b.onclick = () => printMenu(b.dataset.mnPrint); });
  window.mnPrintHtml = html;
})();
