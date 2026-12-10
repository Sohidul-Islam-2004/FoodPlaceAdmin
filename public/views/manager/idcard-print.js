/* কর্মীর আইডি কার্ড প্রিন্ট / PDF
 * প্রতি কর্মীর জন্য ২ পাতা (সামনে + পেছনে), পাতার মাপ ৫৪ × ৮৫.৬ মিমি (CR80 কার্ড)।
 * ব্রাউজারের প্রিন্ট ডায়ালগে "Save as PDF" দিলে সুন্দর PDF পাওয়া যায়।
 * window.printIdCard(staffId) — একজন; window.printIdCards([staffId, ...]) — একসাথে অনেক। */
(() => {
  const SC = 0.62224;           // ৩২৮px-এর ডিজাইনকে ৫৪মিমি চওড়ায় আনার মাপ
  const W = 328, H = 520;
  const BRAND = {
    phones: '01931-905088, 01991-660265',
    addr1: 'Konapara, Main Road, Demra,',
    addr2: 'Dhaka-1362, Bangladesh'
  };
  const BN = 'বাংলা রেস্টুরেন্ট', CN = 'চাইনিজ রেস্টুরেন্ট';
  const wait = ms => new Promise(r => setTimeout(r, ms));

  const secLabel = v => {
    const a = sectionList(v), b = a.includes(BN), c = a.includes(CN);
    return (!a.length || (b && c)) ? 'All Departments' : b ? 'Bangla Restaurant' : 'Chinese Restaurant';
  };
  const idText = s => String(s.staffId || '').replace(/^EMP-/i, '') || '—';
  async function photoData(s) {
    if (!s.hasPhoto) return '';
    try {
      const u = await fetchBlob(`/manager/api/staff/${s._id}/photo`, 'token');
      const b = await (await fetch(u)).blob(); URL.revokeObjectURL(u);
      return await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });
    } catch { return photos[s._id] || ''; }
  }

  const ICON_PHONE = '<svg viewBox="0 0 24 24" width="12" height="12"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" fill="#f58220"/></svg>';
  const ICON_PIN = '<svg viewBox="0 0 24 24" width="15" height="15"><path d="M12 1.5a7.5 7.5 0 0 0-7.5 7.5c0 5.4 7.5 13.5 7.5 13.5S19.5 14.4 19.5 9A7.5 7.5 0 0 0 12 1.5z" fill="#f58220"/><circle cx="12" cy="9" r="2.6" fill="#fff"/></svg>';

  function front(s, photo) {
    const ell = [0, 30, 60, 90, 120, 150].map(a => `<ellipse rx="190" ry="68" transform="rotate(${a})"/>`).join('');
    const who = photo
      ? `<img src="${photo}" alt="">`
      : `<svg viewBox="0 0 100 100" width="100%" height="100%"><rect width="100" height="100" fill="#eceeed"/><circle cx="50" cy="38" r="17" fill="#b9bfbb"/><path d="M14 100c2-27 18-38 36-38s34 11 36 38z" fill="#b9bfbb"/></svg>`;
    const rows = [['Id Number', idText(s)], ['Phone', s.phonePersonal || '—'], ['Blood Group', s.bloodGroup || '—'], ['Section', secLabel(s.section)]];
    return `<section class="pg"><div class="cd">
      <svg class="abs" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
        <g fill="none" stroke="#d8d8d8" stroke-width="1.2" transform="translate(164 205)">${ell}</g>
        <path d="M0 358Q164 394 328 358V${H}H0Z" fill="#e0e4e1"/>
        <rect y="506" width="${W}" height="14" fill="#3d1210"/><rect y="503" width="${W}" height="3" fill="#f58220"/>
      </svg>
      <img class="logo" src="/shared/images/card-logo.png" alt="">
      <div class="brand fit" data-min="22">FOOD PLACE</div>
      <div class="bsub">— RESTORA &amp; PARTY CENTER —</div>
      <div class="ph"><i></i><b>${who}</b></div>
      <div class="nm fit" data-min="15">${esc(s.name)}</div>
      <div class="rl fit" data-min="11">${esc(s.role || '')}</div>
      ${rows.map(([l, v], i) => `<div class="r" style="top:${382 + i * 22}px"><span class="l">${l}</span><span class="c">:</span><span class="v fit" data-min="9">${esc(v)}</span></div>`).join('')}
    </div></section>`;
  }

  function back(s, link) {
    const terms = [
      'This card is the property of Food Place Restora &amp; Party Center.',
      'It is not transferable and must be carried on duty and shown on request.',
      'Report a lost or damaged card to the management immediately.',
      'Return this card when your service ends. If found, please return it to the restora.'
    ];
    const tops = [117, 149, 182, 214];
    return `<section class="pg"><div class="cd bk">
      <svg class="abs" width="${W}" height="100" viewBox="0 0 ${W} 100" fill="none" stroke-linejoin="round" stroke-linecap="round">
        <circle cx="0" cy="-8" r="84" fill="#f6f7f6" stroke="#9ba19d" stroke-width="3.5"/><circle cx="0" cy="-8" r="71" stroke="#cfd5d1" stroke-width="1.5"/>
        <path d="M18 40L42 3L66 40Z" fill="#f4a63f" stroke="#c07a22" stroke-width="2"/><path d="M48 46L62 15L78 46Z" fill="#f4a63f" stroke="#c07a22" stroke-width="2"/>
        <ellipse cx="6" cy="49" rx="21" ry="9" fill="#6aab3a" stroke="#4b8a22" stroke-width="2"/>
        <g stroke="#3d1210" stroke-width="2.4"><circle cx="196" cy="29" r="26"/><circle cx="196" cy="29" r="20"/>
          <path d="M196 9V49M176 29H216M182 15L210 43M210 15L182 43"/></g>
        <g stroke="#3d1210" stroke-width="2"><path d="M157 44Q163 60 157 76Q151 60 157 44Z"/><path d="M142 60Q157 54 172 60Q157 66 142 60Z"/><circle cx="157" cy="60" r="2.4"/></g>
        <g stroke="#3d1210" stroke-width="3.2" transform="translate(297 -5) scale(.8) translate(-297 0)"><path d="M297 18C300 32 324 40 326 64C328 84 314 94 297 94C280 94 266 84 268 64C270 40 294 32 297 18Z"/><path d="M297 38C309 56 309 78 297 92C285 78 285 56 297 38Z"/></g>
      </svg>
      <div class="tt">TERMS AND CONDITIONS</div>
      ${terms.map((t, i) => `<i class="bd" style="top:${tops[i] + 1}px">${i + 1}</i><p class="tm" style="top:${tops[i]}px">${t}</p>`).join('')}
      <div class="vbox"></div>
      <div class="qr">${qrSvg(link || ('FOODPLACE|' + s.staffId), '#3d1210')}</div>
      <div class="sv">SCAN TO VERIFY</div><div class="eid">${esc(s.staffId)}</div>
      <div class="hint">Scan the QR code to see this staff member&rsquo;s details online.</div>
      <div class="sg">
        <img src="/shared/images/signature.png" alt="">
        <i></i>
        <b>Authorized Signature</b><small>Food Place Restora &amp; Party Center</small>
      </div>
      <div class="fn">Food Place Restora &amp; Party Center</div>
      <div class="foot">
        <div class="fr">${ICON_PHONE}<span>${BRAND.phones}</span></div>
        <div class="fr">${ICON_PIN}<span>${BRAND.addr1}<br>${BRAND.addr2}</span></div>
      </div>
      <div class="obar"></div>
    </div></section>`;
  }

  const CSS = `
@page{size:54mm 85.6mm;margin:0}
*{box-sizing:border-box;margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html,body{background:#fff}
body{font-family:Hind,'Hind Siliguri','Noto Serif Bengali',sans-serif;color:#3d1210}
.pg{width:54mm;height:85.5mm;position:relative;overflow:hidden;break-after:page;page-break-after:always}
.pg:last-child{break-after:auto;page-break-after:auto}
.cd{position:absolute;left:0;top:0;width:${W}px;height:${H}px;zoom:${SC};background:#fff;overflow:hidden}
.cd.bk{background:#e0e4e1}
.cd *{position:absolute;z-index:2}.cd svg,.cd svg *,.cd br{position:static;z-index:auto}.cd .abs{position:absolute;left:0;top:0;z-index:0}.cd .vbox{z-index:1}.cd .ph i,.cd .ph b,.cd .ph img{z-index:auto}
.logo{left:16px;top:20px;width:58px;height:58px;object-fit:contain}
.brand{left:86px;top:20px;width:232px;font:800 34px/40px 'Nunito Sans','Hind Siliguri',sans-serif;letter-spacing:1.2px;white-space:nowrap}
.bsub{left:84px;top:60px;padding:0 3px;background:#fff;font:800 10.5px/14px 'Nunito Sans',sans-serif;letter-spacing:2px;color:#ee6a08;white-space:nowrap}
.ph{left:67px;top:103px;width:194px;height:194px;border-radius:50%;background:#3d1210}
.ph i{inset:5px;border-radius:50%;background:#f58220}
.ph b{inset:12px;border-radius:50%;background:#fff;overflow:hidden}
.ph img{left:0;top:0;width:100%;height:100%;object-fit:cover}
.nm{left:14px;top:305px;width:300px;height:36px;text-align:center;font:400 29px/36px Fondamento,'Noto Serif Bengali','Hind Siliguri',serif;white-space:nowrap}
.rl{left:14px;top:336px;width:300px;height:24px;text-align:center;font:400 19px/24px Fondamento,'Noto Serif Bengali','Hind Siliguri',serif;color:#f58220;white-space:nowrap}
.r{left:32px;width:280px;height:22px;font:700 14.5px/22px Hind,'Hind Siliguri',sans-serif}
.r .l{left:0;top:0;white-space:nowrap}.r .c{left:92px;top:0}.r .v{left:103px;top:0;width:177px;white-space:nowrap}
.tt{left:0;top:90px;width:${W}px;text-align:center;font:800 18.5px/24px 'Nunito Sans',sans-serif;letter-spacing:1.6px}
.bd{left:29px;width:14px;height:14px;border-radius:50%;background:#f58220;color:#fff;font:800 8px/14px 'Nunito Sans',sans-serif;text-align:center;font-style:normal}
.tm{left:49px;width:255px;font:500 11.4px/13.2px Hind,sans-serif}
.vbox{left:26px;top:248px;width:276px;height:92px;border-radius:18px;background:#fff}
.qr{left:37px;top:257px;width:74px;height:74px}.qr svg{width:100%;height:100%;display:block}
.sv{left:124px;top:262px;font:800 7.2px/10px 'Nunito Sans',sans-serif;letter-spacing:1.6px;color:#f58220;white-space:nowrap}
.eid{left:124px;top:272px;font:800 18px/22px 'Nunito Sans',sans-serif;white-space:nowrap}
.hint{left:124px;top:298px;width:166px;font:500 8.8px/11px Hind,sans-serif;color:#6b5655}
.sg{left:0;top:349px;width:${W}px;display:flex;flex-direction:column;align-items:center}
.cd .sg *{position:static}
.sg img{width:92px;height:auto;margin-bottom:-2px}
.sg i{display:block;width:150px;height:1px;background:#7c5558}
.sg b{margin-top:4px;font:800 11px/15px 'Nunito Sans',sans-serif}
.sg small{font:500 8.6px/12px Hind,sans-serif;color:#6b5655}
.fn{left:0;top:429px;width:${W}px;text-align:center;font:800 14.5px/20px 'Nunito Sans',sans-serif}
.foot{left:50%;top:451px;transform:translateX(-50%);display:flex;flex-direction:column;align-items:flex-start;gap:4px}
.cd .foot *{position:static}
.fr{display:flex;align-items:center;gap:6px;font:700 11px/15px Hind,sans-serif;white-space:nowrap}
.fr svg{flex:none;display:block;width:15px}
.obar{left:0;top:509px;width:${W}px;height:11px;background:#f58220}
`;

  function pageHtml(items) {
    return `<!doctype html><html><head><meta charset="utf-8"><title>Food-Place-ID-Card</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Nunito+Sans:wght@700;800&family=Fondamento&family=Hind:wght@500;600;700&family=Hind+Siliguri:wght@500;700&family=Noto+Serif+Bengali:wght@500&display=swap">
<style>${CSS}</style></head><body>${items.map(x => front(x.s, x.photo) + back(x.s, x.link)).join('')}</body></html>`;
  }

  async function printCards(ids) {
    const list = ids.map(id => staff.find(x => x._id === id)).filter(Boolean);
    if (!list.length) return toast('কর্মী পাওয়া যায়নি');
    toast('আইডি কার্ড তৈরি হচ্ছে…');
    let links = {};
    try { links = await api('/idcard-links?ids=' + list.map(s => s._id).join(',')); } catch { }
    const items = [];
    for (const s of list) items.push({ s, photo: await photoData(s), link: links[s._id] ? location.origin + links[s._id] : '' });
    printItems(items);
  }

  function printItems(items) {
    document.getElementById('idPrintFrame')?.remove();
    const f = document.createElement('iframe');
    f.id = 'idPrintFrame';
    f.style.cssText = 'position:fixed;left:-10000px;top:0;width:900px;height:700px;border:0';
    f.onload = async () => {
      const d = f.contentDocument;
      const sample = items.map(x => x.s.name + (x.s.role || '')).join(' ');
      const loads = [['800 34px "Nunito Sans"', 'FOOD'], ['700 12px "Nunito Sans"', 'A'], ['400 29px Fondamento', sample], ['500 12px Hind', 'Aa'], ['700 14px Hind', 'Aa'], ['500 12px "Hind Siliguri"', sample], ['500 12px "Noto Serif Bengali"', sample]]
        .map(([font, text]) => d.fonts.load(font, text).catch(() => { }));
      await Promise.race([Promise.all(loads).then(() => d.fonts.ready), wait(5000)]); // ইন্টারনেট না থাকলে ৫ সেকেন্ড পর ডিফল্ট ফন্টে চলবে
      await Promise.all([...d.images].map(im => im.decode ? im.decode().catch(() => { }) : 0));
      // লম্বা লেখা কেটে না গিয়ে ছোট ফন্টে বসবে
      d.querySelectorAll('.fit').forEach(el => {
        const min = +el.dataset.min || 8; let size = parseFloat(d.defaultView.getComputedStyle(el).fontSize);
        while (el.scrollWidth > el.clientWidth + 0.5 && size > min) { size -= 0.5; el.style.fontSize = size + 'px'; }
      });
      f.contentWindow.focus();
      f.contentWindow.print();
    };
    f.srcdoc = pageHtml(items);
    document.body.appendChild(f);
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
    printItems([{ s: profile, photo, link }]);
  };

  window.printIdCards = printCards;
  window.printIdCard = id => printCards([id]);
})();
