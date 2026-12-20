/* আইডি কার্ডের QR স্ক্যান করলে এই পাবলিক পাতা খোলে: /v/EMP-003/<চাবি>
 * বেতন ও ভেতরের হিসাবের কিছু দেখায় না। কর্মী আর্কাইভ হলে শুধু "এখন কর্মরত নন" দেখায়, ব্যক্তিগত তথ্য নয়। */
const express = require('express');
const mongoose = require('mongoose');
const rateLimit = require('express-rate-limit');
const { Staff, StaffPhoto } = require('../../config/schema');
const { checkKey } = require('../../utils/cardKey');

const router = express.Router();
router.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 120 }));

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BN = 'বাংলা রেস্টুরেন্ট', CN = 'চাইনিজ রেস্টুরেন্ট';
const secLabel = a => { a = a || []; const b = a.includes(BN), c = a.includes(CN); return (!a.length || (b && c)) ? 'All Departments' : b ? 'Bangla Restaurant' : 'Chinese Restaurant'; };

async function findStaff(q) {
  if (mongoose.connection.readyState !== 1) return { down: true };
  if (!checkKey(q.params.sid, q.params.key)) return {};
  return { st: await Staff.findOne({ staffId: q.params.sid }).select('-salary -openLeave -trackFrom -invAccess -show_in_pos') };
}

router.get('/:sid/:key/photo', async (q, s) => {
  try {
    const { st } = await findStaff(q);
    if (!st || st.status !== 'active' || !st.hasPhoto) return s.sendStatus(404);
    const p = await StaffPhoto.findOne({ staff: st._id }).select('full');
    if (!p) return s.sendStatus(404);
    s.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=300', 'X-Robots-Tag': 'noindex' });
    s.send(p.full);
  } catch { s.sendStatus(500); }
});

const PHONE = '01931-905088', PHONE2 = '01991-660265';
const tel = v => String(v || '').replace(/[^\d+]/g, '');
const fmtDate = d => d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Dhaka' }) : '';
const fmtScan = d => {
  const day = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Dhaka' });
  const time = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Dhaka' });
  return `${day} · ${time}`;
};
const ICON = {
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/></svg>',
  cross: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6z"/><path d="M9.5 9.5l5 5M14.5 9.5l-5 5"/></svg>',
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg>',
  flag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>'
};

function viewActive(st, key, now = new Date()) {
  const photo = st.hasPhoto
    ? `<img src="/v/${encodeURIComponent(st.staffId)}/${esc(key)}/photo" alt="">`
    : `<svg viewBox="0 0 100 100"><rect width="100" height="100" fill="#eceeed"/><circle cx="50" cy="38" r="17" fill="#b9bfbb"/><path d="M14 100c2-27 18-38 36-38s34 11 36 38z" fill="#b9bfbb"/></svg>`;
  const blood = st.bloodGroup ? `<span class="blood">${esc(st.bloodGroup)}</span>` : null;
  const phone = v => v ? `<a href="tel:${esc(tel(v))}">${esc(v)}</a>` : null;
  const rows = [
    ['Section', esc(secLabel(st.section))],
    ['Blood Group', blood],
    ['Age', st.age ? esc(st.age) + ' years' : null],
    ['Duty Hours', st.dutyHour ? esc(st.dutyHour) + ' hours / day' : null],
    ['Joining Date', fmtDate(st.joinDate) || null],
    ['Phone', phone(st.phonePersonal)],
    ['Family Phone', phone(st.phoneFamily)],
    ['Present Address', st.presentAddress ? esc(st.presentAddress) : null],
    ['Permanent Address', st.permanentAddress ? esc(st.permanentAddress) : null]
  ].map(([l, v]) => `<div class="row${/Address/.test(l) ? ' addr' : ''}"><span class="k">${l}</span><span class="v${v ? '' : ' na'}">${v || 'Not provided'}</span></div>`).join('');
  const emergency = st.phoneFamily || st.phonePersonal;
  return `
  <div class="ok-banner"><div class="ic">${ICON.shield}</div><div><b>Verified Official ID</b><small>Scanned: ${esc(fmtScan(now))}</small></div></div>
  <div class="who">
    <div class="ph"><div class="ring">${photo}</div><i class="dot" title="Currently working"></i></div>
    <h1>${esc(st.name)}</h1>
    ${st.role ? `<div class="rl">${esc(st.role)}</div>` : ''}
    <button type="button" class="chip" id="cp" data-v="${esc(st.staffId)}">${esc(st.staffId)} ${ICON.copy}</button>
    <div class="state">● Currently working</div>
  </div>
  <div class="panel"><div class="ph-t">Verified Credentials</div>${rows}</div>
  <div class="acts">
    ${emergency ? `<a class="btn pri" href="tel:${esc(tel(emergency))}">${ICON.phone} Call ${st.phoneFamily ? 'Emergency Contact' : 'Staff'}</a>` : ''}
    <div class="two">
      ${st.phonePersonal && st.phoneFamily ? `<a class="btn" href="tel:${esc(tel(st.phonePersonal))}">${ICON.phone} Call Staff</a>` : `<a class="btn" href="tel:${tel(PHONE)}">${ICON.phone} Call Restora</a>`}
      <a class="btn" href="tel:${tel(PHONE)}">${ICON.flag} Report Found / Lost</a>
    </div>
  </div>
  <div class="vf">${ICON.lock} Verified via QR · ${esc(fmtScan(now))}</div>
  <script>document.getElementById('cp').onclick=function(){var b=this,v=b.dataset.v;try{navigator.clipboard.writeText(v)}catch(e){}b.classList.add('done');setTimeout(function(){b.classList.remove('done')},1400)}</script>`;
}

function viewBad(title, text) {
  return `<div class="bad-banner"><div class="ic">${ICON.cross}</div><div><b>${esc(title)}</b></div></div>
  <div class="panel msgbox"><p>${esc(text)}</p></div>
  <div class="acts"><a class="btn pri" href="tel:${tel(PHONE)}">${ICON.phone} Contact Management</a></div>`;
}

router.get('/:sid/:key', async (q, s) => {
  s.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
  try {
    const { st, down } = await findStaff(q);
    if (down) return s.status(503).send(page('Please try again', `<div class="panel msgbox"><p>The server is starting up. Please refresh in a moment.</p></div>`));
    if (!st) return s.status(404).send(page('Not verified', viewBad('Not a valid Food Place card', 'This QR code does not match any staff card. Please contact the management.')));
    if (st.status !== 'active') return s.send(page('No longer working', `
      <div class="bad-banner"><div class="ic">${ICON.cross}</div><div><b>No longer working here</b></div></div>
      <div class="who"><h1>${esc(st.name)}</h1><button type="button" class="chip" style="cursor:default">${esc(st.staffId)}</button></div>
      <div class="panel msgbox"><p>This card is no longer valid. If you found it, please return it to the restora.</p></div>
      <div class="acts"><a class="btn pri" href="tel:${tel(PHONE)}">${ICON.phone} Contact Management</a></div>`));
    s.send(page(st.name, viewActive(st, q.params.key)));
  } catch { s.status(500).send(page('Error', `<div class="panel msgbox"><p>Something went wrong. Please try again.</p></div>`)); }
});

function page(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<meta name="theme-color" content="#201e1e">
<title>${esc(title)} · Food Place</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@400;500;600;700&display=swap">
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Noto Sans Bengali','Nirmala UI',system-ui,sans-serif;background:#f0eae1;color:#1a1818;min-height:100vh;display:flex;justify-content:center;-webkit-font-smoothing:antialiased}
.app{width:100%;max-width:440px;min-height:100vh;background:#fbf9f5;display:flex;flex-direction:column}
.top{background:radial-gradient(320px 220px at 100% 0,rgba(168,116,36,.55),transparent 70%),radial-gradient(360px 260px at -10% 120%,rgba(183,125,37,.4),transparent 70%),linear-gradient(160deg,#201e1e,#2c2929);color:#fff;padding:calc(14px + env(safe-area-inset-top)) 18px 52px;display:flex;align-items:center;gap:11px;border-bottom:3px solid #a87424}
.top img{width:42px;height:42px;border-radius:50%;background:#fff;object-fit:contain;flex:none}
.top b{display:block;font-weight:800;font-size:17px;line-height:1.1;letter-spacing:1px}
.top small{display:block;font-weight:700;font-size:8.5px;line-height:1.7;letter-spacing:1.6px;color:#d9a54a}
.pill{margin-left:auto;border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.1);border-radius:99px;padding:5px 10px;font-weight:700;font-size:9px;letter-spacing:.8px;white-space:nowrap}
.in{padding:0 16px 18px;margin-top:-34px;flex:1}
.ok-banner,.bad-banner{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:14px;background:#e7f6ee;border:1px solid #bfe3d0;box-shadow:0 4px 14px rgba(15,122,77,.12)}
.bad-banner{background:#fff0f2;border-color:#f3c3cb;box-shadow:0 4px 14px rgba(200,30,58,.12)}
.ic{width:38px;height:38px;border-radius:11px;background:#0f7a4d;color:#fff;display:grid;place-items:center;flex:none}
.bad-banner .ic{background:#c81e3a}
.ic svg{width:21px;height:21px}
.ok-banner b{display:block;font-weight:700;font-size:15px;color:#0b5e3a}
.bad-banner b{display:block;font-weight:700;font-size:15px;color:#a3162d}
.ok-banner small{display:block;font-size:11.5px;color:#4a7a63;margin-top:1px}
.who{text-align:center;padding:20px 0 6px}
.ph{position:relative;width:128px;height:128px;margin:0 auto 12px}
.ring{width:100%;height:100%;border-radius:50%;padding:4px;background:#fff;border:4px solid #0f7a4d;box-shadow:0 6px 18px rgba(32,30,30,.15);overflow:hidden}
.ring img,.ring svg{width:100%;height:100%;border-radius:50%;object-fit:cover;display:block;background:#fff}
.dot{position:absolute;right:8px;bottom:8px;width:22px;height:22px;border-radius:50%;background:#0f7a4d;border:4px solid #fbf9f5}
h1{font-size:25px;line-height:1.3;font-weight:700;color:#201e1e}
.rl{color:#93641e;font-weight:700;font-size:16px;margin-top:1px}
.chip{display:inline-flex;align-items:center;gap:7px;margin-top:10px;padding:5px 12px;border-radius:8px;border:0;background:#f0eae1;color:#201e1e;font:700 13px/1 ui-monospace,'SF Mono',Menlo,monospace;letter-spacing:.6px;cursor:pointer}
.chip svg{width:14px;height:14px;opacity:.6}.chip.done{background:#cdeedd;color:#0b5e3a}
.state{margin-top:9px;font-weight:600;font-size:12.5px;color:#0f7a4d}
.panel{background:#fff;border:1px solid #f0eae1;border-radius:16px;padding:6px 16px;margin-top:14px;box-shadow:0 1px 2px rgba(32,30,30,.05),0 4px 14px rgba(32,30,30,.05)}
.ph-t{font-weight:700;font-size:11px;letter-spacing:1.2px;color:#93641e;text-transform:uppercase;padding:12px 0 6px}
.row{display:flex;justify-content:space-between;align-items:center;gap:14px;padding:12px 0;border-top:1px solid #f0eae1;font-size:15px}
.row.addr{align-items:flex-start}
.k{color:#786e65;font-weight:500;flex:none}
.v{font-weight:700;text-align:right;word-break:break-word;color:#1a1818}
.v.na{font-weight:500;color:#aaa3a2;font-size:14px}
.v a{color:#1a1818;text-decoration:none}
.blood{display:inline-block;background:#fff0f2;color:#c81e3a;border:1px solid #f3c3cb;border-radius:99px;padding:2px 12px;font-weight:700;font-size:13.5px}
.msgbox{padding:16px;text-align:center;color:#786e65;font-size:15px}
.acts{margin-top:14px;display:grid;gap:10px}
.two{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.btn{display:flex;align-items:center;justify-content:center;gap:8px;padding:13px 10px;border-radius:12px;background:#fff;border:1px solid #ece1ce;color:#201e1e;font-weight:700;font-size:13.5px;text-decoration:none}
.btn svg{width:17px;height:17px;flex:none}
.btn.pri{background:#201e1e;border-color:#201e1e;color:#fff;font-size:15px;padding:15px;box-shadow:0 6px 16px rgba(32,30,30,.25)}
.vf{display:flex;align-items:center;justify-content:center;gap:6px;margin-top:16px;font-size:11.5px;color:#786e65;text-align:center}
.vf svg{width:13px;height:13px;flex:none}
.ft{text-align:center;padding:14px 16px calc(14px + env(safe-area-inset-bottom));background:#fff;border-top:1px solid #f0eae1;font-size:12.5px;color:#786e65;line-height:1.6}
</style></head><body><div class="app">
<div class="top"><img src="/shared/images/card-logo.png" alt=""><div><b>FOOD PLACE</b><small>RESTORA &amp; PARTY CENTER</small></div><span class="pill">OFFICIAL STAFF ID</span></div>
<div class="in">${body}</div>
<div class="ft">01931-905088, 01991-660265<br>Konapara, Main Road, Demra, Dhaka-1362</div>
</div></body></html>`;
}

module.exports = router;
module.exports.view = { viewActive, page };
