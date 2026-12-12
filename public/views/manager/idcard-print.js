/* কর্মীর আইডি কার্ড প্রিন্ট / PDF (Option 1 — Refined Front & Back CR80 Design)
- প্রতি কর্মীর জন্য ২ পাতা (সামনে + পেছনে), পাতার মাপ ৫৪ × ৮৫.৬ মিমি (CR80 কার্ড)।
- ব্রাউজারের প্রিন্ট ডায়ালগে "Save as PDF" দিলে সুন্দর PDF পাওয়া যায়।
- ফোন/ট্যাবলেটে (এবং কর্মী পোর্টালে) প্রিন্ট ডায়ালগ ছাড়াই সরাসরি PDF ডাউনলোড হয়: কার্ড ছবি করে ৫৪ × ৮৫.৬ মিমি মাপের PDF বানানো হয় (html2canvas + নিজস্ব PDF রাইটার, কোনো সার্ভার লাগে না)।
- window.printIdCard(staffId) — একজন; window.printIdCards([staffId, ...]) — একসাথে অনেক। */
(() => {
  const SC = 0.62224;           // ৩২৮px-এর ডিজাইনকে ৫৪মিমি চওড়ায় আনার মাপ
  const W = 328, H = 520;
  const BRAND = {
    phones: '01931-905088, 01991-660265',
    addr1: 'Konapara, Main Road, Demra,',
    addr2: 'Dhaka-1362, Bangladesh'
  };
  const wait = ms => new Promise(r => setTimeout(r, ms));

  const idText = s => String(s.staffId || '').replace(/^EMP-/i, '') || '—';
  async function photoData(s) {
    if (!s.hasPhoto) return '';
    try {
      const u = await fetchBlob(`/manager/api/staff/${s._id}/photo`, 'token');
      const b = await (await fetch(u)).blob(); URL.revokeObjectURL(u);
      return await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });
    } catch { return photos[s._id] || ''; }
  }

  const ROW_ICONS = [
    '<svg viewBox="0 0 16 16" width="12" height="12"><rect x="1.5" y="2.5" width="13" height="11" rx="2" fill="none" stroke="#b86e1b" stroke-width="1.5"/><circle cx="5.5" cy="7.2" r="1.5" fill="#b86e1b"/><path d="M3.2 11.2c.4-1.3 1.3-1.9 2.3-1.9s1.9.6 2.3 1.9" fill="none" stroke="#b86e1b" stroke-width="1.3" stroke-linecap="round"/><path d="M9.5 6.5h3M9.5 9.2h3" stroke="#b86e1b" stroke-width="1.4" stroke-linecap="round"/></svg>',
    '<svg viewBox="0 0 16 16" width="12" height="12"><path d="M8 1.8C8 1.8 3.5 6.8 3.5 10a4.5 4.5 0 0 0 9 0C12.5 6.8 8 1.8 8 1.8z" fill="#b86e1b"/><path d="M6.3 10.3a1.8 1.8 0 0 0 1.8 1.7" fill="none" stroke="#fbf6ee" stroke-width="1.2" stroke-linecap="round"/></svg>'
  ];

  function frameSvg(isBack) {
    const ell = [0, 30, 60, 90, 120, 150].map(a => `<ellipse rx="178" ry="60" transform="rotate(${a})"/>`).join('');
    const decor = isBack
      ? `<g stroke="#e7d7c2" stroke-width="1.2" fill="none">
          <circle cx="72" cy="30" r="115"/>
          <circle cx="256" cy="55" r="130"/>
          <g transform="translate(278 46)">
            <circle r="30"/><circle r="23"/>
            <path d="M0-23V23M-23 0H23M-16-16L16 16M16-16L-16 16"/>
          </g>
          <g transform="translate(18 332)">
            <circle r="28"/><circle r="21"/>
            <path d="M0-21V21M-21 0H21M-15-15L15 15M15-15L-15 15"/>
          </g>
        </g>`
      : `<g stroke="#ece0ce" stroke-width="0.95" fill="none">
          <g transform="translate(164 226)">${ell}</g>
          <g transform="translate(276 410)">
            <circle r="24"/><circle r="18"/>
            <path d="M0-18V18M-18 0H18M-12.5-12.5L12.5 12.5M12.5-12.5L-12.5 12.5"/>
          </g>
        </g>
      `;

    return `<svg class="abs" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      <defs><clipPath id="inClip"><rect x="15" y="15" width="298" height="490" rx="13"/></clipPath></defs>
      <rect width="${W}" height="${H}" fill="#fbf6ee"/>
      <g clip-path="url(#inClip)">${decor}</g>
      <rect x="10" y="10" width="308" height="500" rx="17" fill="none" stroke="#3d1210" stroke-width="2.5"/>
      <rect x="15" y="15" width="298" height="490" rx="13" fill="none" stroke="#d49b4b" stroke-width="1.2"/>
    </svg>`;
  }

  function front(s, photo) {
    const who = photo
      ? `<img src="${photo}" alt="">`
      : `<svg viewBox="0 0 100 116" width="100%" height="100%">
          <rect width="100" height="116" fill="#efe9df"/>
          <circle cx="50" cy="36" r="16" fill="#c7bcad"/>
          <path d="M18 92c2-22 15-31 32-31s30 9 32 31z" fill="#c7bcad"/>
          <text x="50" y="102" text-anchor="middle" font-family="Nunito Sans,sans-serif" font-size="6.2" font-weight="700" fill="#7a6d5f">PASTE PHOTO HERE</text>
          <text x="50" y="110" text-anchor="middle" font-family="Nunito Sans,sans-serif" font-size="5.6" font-weight="600" fill="#7a6d5f">PASSPORT SIZE PHOTO</text>
        </svg>`;
    const rows = [
      ['Id Number', idText(s)],
      ['Blood Group', s.bloodGroup || '']
    ];
    return `<section class="pg"><div class="cd">
      ${frameSvg(false)}
      <img class="logo" src="/shared/images/card-logo.png" alt="">
      <div class="brand fit" data-min="20">FOOD PLACE</div>
      <div class="bsub">RESTORA &amp; PARTY CENTER</div>
      <div class="band">EMPLOYEE IDENTITY CARD</div>
      <div class="ph"><b>${who}</b></div>
      <div class="nm fit" data-min="14">${esc(s.name)}</div>
      <div class="rl fit" data-min="10">${esc(s.role || '')}</div>
      <svg class="sep" width="120" height="8" viewBox="0 0 120 8">
        <line x1="0" y1="4" x2="52" y2="4" stroke="#d9b27c" stroke-width="1"/>
        <polygon points="60,1 63,4 60,7 57,4" fill="#c47d24"/>
        <line x1="68" y1="4" x2="120" y2="4" stroke="#d9b27c" stroke-width="1"/>
      </svg>
      ${rows.map(([l, v], i) => `<div class="r" style="top:${420 + i * 34}px"><span class="ic">${ROW_ICONS[i]}</span><span class="l">${l}</span><span class="c">:</span><span class="v fit" data-min="9">${esc(v)}</span></div>`).join('')}
    </div></section>`;
  }

  function back(s, link) {
    const terms = [
      'This card is the property of Food Place Restora &amp; Party Center.',
      'It is not transferable and must be carried on duty and shown on request.',
      'Report a lost or damaged card to the management immediately.',
      'Return this card when your service ends. If found, please return it to the restora.'
    ];
    const tops = [114, 146, 179, 211];
    return `<section class="pg"><div class="cd bk">
      ${frameSvg(true)}
      <div class="bbrand">FOOD PLACE</div>
      <div class="bbsub">— RESTORA &amp; PARTY CENTER —</div>
      <div class="tt">TERMS AND CONDITIONS</div>
      ${terms.map((t, i) => `<i class="bd" style="top:${tops[i]}px">${i + 1}</i><p class="tm" style="top:${tops[i]}px">${t}</p>`).join('')}
      <div class="sv">SCAN TO VERIFY</div>
      <div class="hint">Scan the QR code to see this staff member&rsquo;s details online.</div>
      <div class="qbox">
        <div class="qr">${qrSvg(link || ('FOODPLACE|' + s.staffId), '#3d1210')}</div>
        <div class="eid">${esc(s.staffId)}</div>
      </div>
      <div class="sg">
        <img src="/shared/images/signature.png" alt="">
        <i></i>
        <b>Authorized Signature</b>
        <small>Food Place Restora &amp; Party Center</small>
      </div>
      <div class="foot">
        <b>${BRAND.phones}</b>
        <span>${BRAND.addr1} ${BRAND.addr2}</span>
      </div>
    </div></section>`;
  }

  const CSS = `
@page{size:54mm 85.6mm;margin:0}
*{box-sizing:border-box;margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html,body{background:#fff}
body{font-family:Hind,'Hind Siliguri','Noto Serif Bengali',sans-serif;color:#3d1210}
.pg{width:54mm;height:85.5mm;position:relative;overflow:hidden;break-after:page;page-break-after:always}
.pg:last-child{break-after:auto;page-break-after:auto}
.cd{position:absolute;left:0;top:0;width:${W}px;height:${H}px;zoom:${SC};background:#fbf6ee;overflow:hidden}
.cd *{position:absolute;z-index:2}
.cd svg,.cd svg *,.cd br{position:static;z-index:auto}
.cd .abs{position:absolute;left:0;top:0;z-index:0}
.cd .sep{position:absolute;left:104px;top:401px;z-index:2}

/* Front */
.logo{left:32px;top:27px;width:60px;height:60px;object-fit:contain}
.brand{left:100px;top:32px;width:196px;text-align:center;font:800 24.5px/29px 'Nunito Sans','Hind Siliguri',sans-serif;letter-spacing:.8px;white-space:nowrap}
.bsub{left:108px;top:63px;width:180px;height:19px;border-radius:4px;background:linear-gradient(90deg,#8f1623,#c1272d,#8f1623);box-shadow:inset 0 0 0 1px #e0ad5c;text-align:center;font:800 8px/19px 'Nunito Sans',sans-serif;letter-spacing:1px;color:#fff;white-space:nowrap}
.band{left:24px;top:99px;width:280px;height:25px;border-radius:5px;background:linear-gradient(90deg,#f4e8d6 0%,#ead7ba 50%,#f4e8d6 100%);border:1px solid #dec49f;text-align:center;font:800 11.5px/23px 'Nunito Sans',sans-serif;letter-spacing:1.3px;color:#3d1210}
.ph{left:84px;top:133px;width:160px;height:189px;border-radius:11px;border:1.5px solid #c99654;background:#fffdf9;box-shadow:0 3px 10px rgba(61,18,16,.08)}
.ph b{position:absolute;left:3px;top:3px;right:3px;bottom:3px;width:auto;height:auto;border-radius:7.5px;border:1.2px solid #4a1c19;background:#efe9df;overflow:hidden;z-index:auto}
.ph img{position:static;display:block;width:100%;height:100%;object-fit:cover;object-position:center top}
.nm{left:22px;top:328px;width:284px;height:40px;text-align:center;font:700 29px/38px 'Hind Siliguri','Noto Serif Bengali',sans-serif;color:#3d1210;white-space:nowrap}
.rl{left:22px;top:369px;width:284px;height:27px;text-align:center;font:600 18px/25px 'Hind Siliguri','Noto Serif Bengali',sans-serif;color:#b86e1b;white-space:nowrap}
.r{left:24px;width:280px;height:28px;display:grid;grid-template-columns:16px 110px 8px 90px;align-items:center;justify-content:center;column-gap:8px;font:700 16.5px/26px Hind,'Hind Siliguri',sans-serif;color:#3d1210}
.cd .r>span{position:static;z-index:auto}
.r .ic{width:16px;height:16px;display:flex;align-items:center}
.r .ic svg{width:16px;height:16px}
.r .l,.r .c{white-space:nowrap}
.r .v{width:auto;height:26px;min-width:0;padding-left:2px;font-weight:700;white-space:nowrap}

/* Back */
.bbrand{left:20px;top:28px;width:288px;text-align:center;font:800 23px/28px 'Nunito Sans',sans-serif;letter-spacing:1px;white-space:nowrap}
.bbsub{left:20px;top:57px;width:288px;text-align:center;font:800 8.2px/12px 'Nunito Sans',sans-serif;letter-spacing:1.2px;color:#c9832b;white-space:nowrap}
.tt{left:20px;top:86px;width:288px;text-align:center;font:800 13.5px/18px 'Nunito Sans',sans-serif;letter-spacing:1.1px}
.bd{left:30px;width:14px;font:800 11px/13.5px 'Nunito Sans',sans-serif;font-style:normal;color:#3d1210}
.tm{left:46px;width:252px;font:500 10.6px/13.2px Hind,sans-serif;color:#3d1210}
.sv{left:30px;top:266px;width:172px;font:800 12.5px/16px 'Nunito Sans',sans-serif;letter-spacing:.5px;color:#3d1210;white-space:nowrap}
.hint{left:30px;top:285px;width:170px;font:500 10px/13px Hind,sans-serif;color:#4e2a28}
.qbox{left:212px;top:252px;width:86px;padding:5px 5px 4px;background:#fff;border:1.2px solid #c99b63;border-radius:8px;display:flex;flex-direction:column;align-items:center}
.cd .qbox *{position:static}
.qr{width:72px;height:72px}
.qr svg{width:100%;height:100%;display:block}
.eid{margin-top:3px;font:800 10px/13px 'Nunito Sans',sans-serif;letter-spacing:.3px;color:#3d1210;text-align:center;white-space:nowrap}
.sg{left:0;top:362px;width:${W}px;display:flex;flex-direction:column;align-items:center}
.cd .sg *{position:static}
.sg img{width:88px;height:auto;margin-bottom:-2px}
.sg i{display:block;width:148px;height:1px;background:#7c5558}
.sg b{margin-top:4px;font:800 10.5px/14px 'Nunito Sans',sans-serif}
.sg small{font:500 9px/12px Hind,sans-serif;color:#4e2a28}
.foot{left:20px;top:452px;width:288px;text-align:center;font:600 9.6px/13.5px Hind,sans-serif;color:#3d1210}
.cd .foot *{position:static}
.foot b{display:block;font-weight:700;font-size:10.4px}
`;

  // PDF-এর জন্য: মিমি/zoom বাদ, কার্ড নিজের মাপে (৩২৮×৫২০px) বসে। html2canvas zoom বোঝে না।
  const cssPx = () => CSS
    .replace('@page{size:54mm 85.6mm;margin:0}', '')
    .replace('.pg{width:54mm;height:85.5mm;', `.pg{width:${W}px;height:${H}px;`)
    .replace(`zoom:${SC}`, 'zoom:1');

  function pageHtml(items, px) {
    return `<!doctype html><html><head><meta charset="utf-8"><title>Food-Place-ID-Card</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Nunito+Sans:wght@700;800&family=Hind:wght@500;600;700&family=Hind+Siliguri:wght@500;600;700&family=Noto+Serif+Bengali:wght@500;700&display=swap">
<style>${px ? cssPx() : CSS}</style></head><body>${items.map(x => front(x.s, x.photo) + back(x.s, x.link)).join('')}</body></html>`;
  }

  async function printCards(ids) {
    const list = ids.map(id => staff.find(x => x._id === id)).filter(Boolean);
    if (!list.length) return toast('কর্মী পাওয়া যায়নি');
    toast('আইডি কার্ড তৈরি হচ্ছে…');
    let links = {};
    try { links = await api('/idcard-links?ids=' + list.map(s => s._id).join(',')); } catch { }
    const items = [];
    for (const s of list) items.push({ s, photo: await photoData(s), link: links[s._id] ? location.origin + links[s._id] : '' });
    deliver(items, list.length === 1 ? 'ID-Card-' + (list[0].staffId || list[0].name) : 'ID-Cards', isTouch());
  }

  // লুকানো iframe-এ কার্ড সাজিয়ে ফন্ট/ছবি লোডের জন্য অপেক্ষা করে; px=true হলে PDF-এর মাপে
  function buildFrame(items, px) {
    return new Promise(resolve => {
      document.getElementById('idPrintFrame')?.remove();
      const f = document.createElement('iframe');
      f.id = 'idPrintFrame';
      f.style.cssText = px
        ? `position:fixed;left:-10000px;top:0;width:${W + 40}px;height:${H + 40}px;border:0`
        : 'position:fixed;left:-10000px;top:0;width:900px;height:700px;border:0';
      f.onload = async () => {
        const d = f.contentDocument;
        const sample = items.map(x => x.s.name + (x.s.role || '')).join(' ');
        const loads = [
          ['800 24px "Nunito Sans"', 'FOOD'],
          ['700 12px "Nunito Sans"', 'A'],
          ['500 12px Hind', 'Aa'],
          ['700 14px Hind', 'Aa'],
          ['700 22px "Hind Siliguri"', sample],
          ['600 14px "Hind Siliguri"', sample],
          ['700 22px "Noto Serif Bengali"', sample]
        ].map(([font, text]) => d.fonts.load(font, text).catch(() => { }));
        await Promise.race([Promise.all(loads).then(() => d.fonts.ready), wait(5000)]); // ইন্টারনেট না থাকলে ৫ সেকেন্ড পর ডিফল্ট ফন্টে চলবে
        await Promise.all([...d.images].map(im => im.decode ? im.decode().catch(() => { }) : 0));
        // লম্বা লেখা কেটে না গিয়ে ছোট ফন্টে বসবে
        d.querySelectorAll('.fit').forEach(el => {
          const min = +el.dataset.min || 8; let size = parseFloat(d.defaultView.getComputedStyle(el).fontSize);
          while (el.scrollWidth > el.clientWidth + 0.5 && size > min) { size -= 0.5; el.style.fontSize = size + 'px'; }
        });
        resolve(f);
      };
      f.srcdoc = pageHtml(items, px);
      document.body.appendChild(f);
    });
  }

  async function printItems(items) {
    const f = await buildFrame(items, false);
    f.contentWindow.focus();
    f.contentWindow.print();
  }

  /* ---------- সরাসরি PDF ডাউনলোড (প্রিন্ট ডায়ালগ ছাড়া) ---------- */
  const PT_W = 54 / 25.4 * 72, PT_H = 85.6 / 25.4 * 72; // CR80 কার্ড, পয়েন্টে
  let h2cLoading = null;
  function loadH2c() {
    if (window.html2canvas) return Promise.resolve();
    if (h2cLoading) return h2cLoading;
    h2cLoading = new Promise((ok, no) => {
      const sc = document.createElement('script');
      sc.src = '/shared/js/html2canvas.min.js';
      sc.onload = () => ok();
      sc.onerror = () => { h2cLoading = null; no(new Error('PDF টুল লোড হয়নি')); };
      document.head.appendChild(sc);
    });
    return h2cLoading;
  }

  const dataToBytes = u => { const b = atob(u.split(',')[1]), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };

  // প্রতি পাতায় একটি JPEG ছবি, পাতার মাপ = কার্ডের মাপ। pages = [{ jpg: Uint8Array, w, h }]
  function buildPdf(pages) {
    const enc = new TextEncoder(), chunks = [], offs = [];
    let len = 0;
    const put = x => { const u = typeof x === 'string' ? enc.encode(x) : x; chunks.push(u); len += u.length; };
    const n = pages.length, f2 = v => v.toFixed(2);
    put('%PDF-1.4\n');
    offs[1] = len; put('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    offs[2] = len; put(`2 0 obj\n<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + 3 * i} 0 R`).join(' ')}] /Count ${n} >>\nendobj\n`);
    pages.forEach((pg, i) => {
      const pid = 3 + 3 * i, cid = pid + 1, iid = pid + 2;
      const draw = `q ${f2(PT_W)} 0 0 ${f2(PT_H)} 0 0 cm /Im0 Do Q`;
      offs[pid] = len; put(`${pid} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f2(PT_W)} ${f2(PT_H)}] /Resources << /XObject << /Im0 ${iid} 0 R >> >> /Contents ${cid} 0 R >>\nendobj\n`);
      offs[cid] = len; put(`${cid} 0 obj\n<< /Length ${draw.length} >>\nstream\n${draw}\nendstream\nendobj\n`);
      offs[iid] = len; put(`${iid} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pg.w} /Height ${pg.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.jpg.length} >>\nstream\n`);
      put(pg.jpg); put('\nendstream\nendobj\n');
    });
    const total = 3 + 3 * n, xref = len;
    put(`xref\n0 ${total}\n0000000000 65535 f \n`);
    for (let id = 1; id < total; id++) put(`${String(offs[id]).padStart(10, '0')} 00000 n \n`);
    put(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
    return new Blob(chunks, { type: 'application/pdf' });
  }

  function saveBlob(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href); }, 60000);
  }

  async function downloadItems(items, name) {
    await loadH2c();
    const f = await buildFrame(items, true);
    try {
      const pages = [];
      for (const pg of f.contentDocument.querySelectorAll('.pg')) {
        const c = await window.html2canvas(pg, { scale: 3, backgroundColor: '#fbf6ee', useCORS: true, logging: false, width: W, height: H, windowWidth: W + 40, windowHeight: H + 40 });
        pages.push({ jpg: dataToBytes(c.toDataURL('image/jpeg', 0.92)), w: c.width, h: c.height });
      }
      saveBlob(buildPdf(pages), String(name || 'ID-Card').replace(/[^\w.-]+/g, '_') + '.pdf');
    } finally { f.remove(); }
  }

  const isTouch = () => matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  // ছবির দুই পাশের সাদা ফাঁকা অংশ কেটে কার্ডের ঘরের মাপে বানায় (PDF-এ object-fit কাজ করে না, তাই ছবিই কাটা হয়)
  const PHOTO_RATIO = 149 / 178;
  async function fitPhoto(src) {
    if (!src) return '';
    try {
      const im = new Image(); im.src = src; await im.decode();
      const w = im.naturalWidth, h = im.naturalHeight;
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(im, 0, 0);
      const px = g.getImageData(0, 0, w, h).data;
      const blank = x => { let n = 0; for (let y = 0; y < h; y++) { const i = (y * w + x) * 4; if (Math.min(px[i], px[i + 1], px[i + 2]) < 240) n++; } return n <= h * 0.01; };
      let l = 0, r = w;
      while (l < w * 0.25 && blank(l)) l++;
      while (r > w * 0.75 && blank(r - 1)) r--;
      let sw = r - l, sh = h, sx = l;
      if (sw / sh > PHOTO_RATIO) { sw = sh * PHOTO_RATIO; sx = l + (r - l - sw) / 2; }
      else sh = sw / PHOTO_RATIO; // উপর থেকে রাখা হয়, নিচের অংশ কাটে
      const out = document.createElement('canvas'); out.width = 596; out.height = 712;
      out.getContext('2d').drawImage(c, sx, 0, sw, sh, 0, 0, 596, 712);
      return out.toDataURL('image/jpeg', 0.94);
    } catch { return src; }
  }

  // wantPdf হলে সরাসরি PDF; কোনো কারণে না হলে আগের মতো প্রিন্ট ডায়ালগে ফিরে যায়
  async function deliver(items, name, wantPdf) {
    for (const x of items) x.photo = await fitPhoto(x.photo);
    if (!wantPdf) return printItems(items);
    try {
      await downloadItems(items, name);
      toast('PDF ডাউনলোড হয়েছে');
    } catch (err) {
      console.error('ID card PDF failed:', err);
      toast('PDF বানানো যায়নি, প্রিন্ট ডায়ালগ খুলছে…');
      await printItems(items);
    }
  }

  // কর্মী পোর্টাল: কর্মী নিজের কার্ড নিজে নামায় (profile = পোর্টালের প্রোফাইল, photoUrl = ছবির blob URL, link = QR-এর পুরো লিংক)
  async function urlToData(u) {
    const b = await (await fetch(u)).blob();
    return await new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = no; fr.readAsDataURL(b); });
  }
  window.printMyIdCard = async (profile, photoUrl, link) => {
    if (!profile || !profile.staffId) throw new Error('কর্মীর তথ্য পাওয়া যায়নি');
    if (!link) throw new Error('কার্ডের QR লিংক পাওয়া যায়নি');
    toast('আইডি কার্ড তৈরি হচ্ছে…');
    let photo = '';
    if (photoUrl) { try { photo = await urlToData(photoUrl); } catch { } }
    await deliver([{ s: profile, photo, link }], 'ID-Card-' + profile.staffId, true);
  };

  async function downloadCards(ids) {
    const list = ids.map(id => staff.find(x => x._id === id)).filter(Boolean);
    if (!list.length) return toast('কর্মী পাওয়া যায়নি');
    toast('আইডি কার্ড তৈরি হচ্ছে…');
    let links = {};
    try { links = await api('/idcard-links?ids=' + list.map(s => s._id).join(',')); } catch { }
    const items = [];
    for (const s of list) items.push({ s, photo: await photoData(s), link: links[s._id] ? location.origin + links[s._id] : '' });
    await deliver(items, list.length === 1 ? 'ID-Card-' + (list[0].staffId || list[0].name) : 'ID-Cards', true);
  }
  window.downloadIdCards = downloadCards;
  window.downloadIdCard = id => downloadCards([id]);
  window.printIdCards = printCards;
  window.printIdCard = id => printCards([id]);
})();