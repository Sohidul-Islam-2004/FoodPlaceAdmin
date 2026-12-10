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

router.get('/:sid/:key', async (q, s) => {
  s.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
  try {
    const { st, down } = await findStaff(q);
    if (down) return s.status(503).send(page('Please try again', `<div class="msg">The server is starting up. Please refresh in a moment.</div>`));
    if (!st) return s.status(404).send(page('Not verified', `<div class="badge bad">✕ Not a valid Food Place card</div><div class="msg">This QR code does not match any staff card. Please contact the management.</div>`));
    if (st.status !== 'active') return s.send(page('No longer working', `
      <div class="badge bad">✕ No longer working here</div>
      <h1>${esc(st.name)}</h1><div class="eid">${esc(st.staffId)}</div>
      <div class="msg">This card is no longer valid. If you found it, please return it to the restora.</div>`));
    const rows = [
      ['Staff ID', st.staffId], ['Designation', st.role], ['Section', secLabel(st.section)],
      ['Phone', st.phonePersonal, 'tel'], ['Family Phone', st.phoneFamily, 'tel'], ['Blood Group', st.bloodGroup || 'Not provided'],
      ['Age', st.age ? st.age + ' years' : ''], ['Duty Hours', st.dutyHour ? st.dutyHour + ' hours / day' : ''],
      ['Present Address', st.presentAddress], ['Permanent Address', st.permanentAddress]
    ].filter(r => r[1]);
    const photo = st.hasPhoto
      ? `<img src="/v/${encodeURIComponent(st.staffId)}/${esc(q.params.key)}/photo" alt="">`
      : `<svg viewBox="0 0 100 100"><rect width="100" height="100" fill="#eceeed"/><circle cx="50" cy="38" r="17" fill="#b9bfbb"/><path d="M14 100c2-27 18-38 36-38s34 11 36 38z" fill="#b9bfbb"/></svg>`;
    s.send(page(st.name, `
      <div class="ph">${photo}</div>
      <h1>${esc(st.name)}</h1>
      ${st.role ? `<div class="rl">${esc(st.role)}</div>` : ''}
      <div class="badge ok">✓ Verified staff · Currently working</div>
      <dl>${rows.map(([l, v, t]) => `<dt>${l}</dt><dd>${t === 'tel' ? `<a href="tel:${esc(String(v).replace(/[^\d+]/g, ''))}">${esc(v)}</a>` : esc(v)}</dd>`).join('')}</dl>`));
  } catch { s.status(500).send(page('Error', `<div class="msg">Something went wrong. Please try again.</div>`)); }
});

function page(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>${esc(title)} · Food Place</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Nunito+Sans:wght@700;800&family=Hind+Siliguri:wght@500;700&display=swap">
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Hind Siliguri','Nunito Sans',sans-serif;background:#e0e4e1;color:#3d1210;min-height:100vh;display:flex;justify-content:center;padding:20px 14px}
.card{width:100%;max-width:420px;background:#fff;border-radius:22px;overflow:hidden;box-shadow:0 8px 30px rgba(61,18,16,.12)}
.top{background:#3d1210;color:#fff;padding:16px 18px;display:flex;align-items:center;gap:12px;border-bottom:4px solid #f58220}
.top img{width:44px;height:44px;border-radius:50%;background:#fff;object-fit:contain}
.top b{display:block;font:800 19px/1.1 'Nunito Sans',sans-serif;letter-spacing:1px}.top small{font:800 9px/1.6 'Nunito Sans',sans-serif;letter-spacing:1.8px;color:#f58220}
.in{padding:22px 20px 24px;text-align:center}
.ph{width:132px;height:132px;margin:0 auto 12px;border-radius:50%;border:5px solid #3d1210;box-shadow:inset 0 0 0 4px #f58220;padding:8px;background:#f58220}
.ph img,.ph svg{width:100%;height:100%;border-radius:50%;object-fit:cover;display:block;background:#fff}
h1{font-size:24px;line-height:1.3}.rl{color:#f58220;font-weight:700;font-size:16px}.eid{font:800 16px 'Nunito Sans',sans-serif;margin-top:2px}
.badge{display:inline-block;margin:12px 0 4px;padding:6px 14px;border-radius:99px;font:800 12px 'Nunito Sans',sans-serif}
.ok{background:#e3f5e6;color:#1e7a34}.bad{background:#fde7e5;color:#b3261e}
.msg{margin-top:10px;color:#6b5655;font-size:15px}
dl{display:grid;grid-template-columns:auto 1fr;gap:9px 14px;text-align:left;margin-top:18px;padding-top:16px;border-top:1px solid #e6e2e1;font-size:15px}
dt{color:#7a6a68;font-weight:500;white-space:nowrap}dd{font-weight:700;word-break:break-word}dd a{color:inherit}
.ft{text-align:center;padding:14px;background:#f4f5f4;font-size:12.5px;color:#6b5655;line-height:1.6}
</style></head><body><div class="card">
<div class="top"><img src="/shared/images/card-logo.png" alt=""><div><b>FOOD PLACE</b><small>RESTORA &amp; PARTY CENTER</small></div></div>
<div class="in">${body}</div>
<div class="ft">01931-905088, 01991-660265<br>Konapara, Main Road, Demra, Dhaka-1362</div>
</div></body></html>`;
}

module.exports = router;
