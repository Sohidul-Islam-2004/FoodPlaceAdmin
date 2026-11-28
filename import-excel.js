// একবার চালালেই সব সেট:   node import-excel.js
// (ফোল্ডারে থাকা Excel ফাইলটি নিজেই খুঁজে নেয়। দরকারে: node import-excel.js ফাইল.xlsx [YYYY-MM] [--dry])
// ঢোকায়: নাম, পদবী, সেকশন, বেতন, ভাতা, লোন কর্তন, অগ্রিম এবং হাজিরা। Excel-এ যা নেই (বয়স, ফোন, ঠিকানা...) তা ফাঁকা থাকে।
const fs = require('fs'), dns = require('dns'); dns.setServers(['8.8.8.8', '1.1.1.1']);
require('dotenv').config();
let XLSX; try { XLSX = require('xlsx'); } catch { console.log('xlsx প্যাকেজ বসানো হচ্ছে...'); require('child_process').execSync('npm install xlsx', { stdio: 'inherit' }); XLSX = require('xlsx'); }
const mongoose = require('mongoose'), { Staff, Adjust, Attendance } = require('./schema');

const args = process.argv.slice(2), dry = args.includes('--dry');
const file = args.find(a => /\.xlsx?$/i.test(a)) || fs.readdirSync('.').find(f => /\.xlsx?$/i.test(f) && !f.startsWith('~$'));
if (!file) { console.log('কোনো Excel ফাইল পাওয়া যায়নি। ফাইলটি এই ফোল্ডারে রাখুন।'); process.exit(1); }
const MN = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const fm = file.toLowerCase().match(new RegExp(`(${MN.join('|')})\\D*(\\d{4})`));
const month = args.find(a => /^\d{4}-\d{2}$/.test(a)) || (fm ? `${fm[2]}-${String(MN.indexOf(fm[1]) + 1).padStart(2, '0')}` : '2026-11');
const [Y, M] = month.split('-').map(Number), days = new Date(Y, M, 0).getDate();

const wb = XLSX.readFile(file), rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
const hi = rows.findIndex(r => String(r[0]).trim() === 'ক্রমিক নং');
if (hi < 0) { console.log('হেডার সারি ("ক্রমিক নং") পাওয়া যায়নি'); process.exit(1); }
const H = rows[hi].map(h => String(h).replace(/\s+/g, ' ').trim()), col = f => H.findIndex(f);
const C = { name: col(h => h === 'নাম'), role: col(h => h === 'পদবী'), sec: col(h => h.startsWith('সেকশন')), att: col(h => h.startsWith('মোট উপ')),
  salary: col(h => h === 'বেতন'), bonus: col(h => h === 'ভাতা'), loan: col(h => h.includes('লোন')), adv: col(h => h.includes('অগ্রিম')) };
const num = v => +String(v).replace(/,/g, '') || 0, txt = v => String(v ?? '').replace(/\s+/g, ' ').trim();

const people = [];
for (const r of rows.slice(hi + 1)) {
  if (!/^\d+$/.test(String(r[0]).trim())) break;
  const att = String(r[C.att]).trim();
  people.push({ name: txt(r[C.name]), role: txt(r[C.role]), section: txt(r[C.sec]), salary: num(r[C.salary]), bonus: num(r[C.bonus]), loan: num(r[C.loan]), advance: num(r[C.adv]),
    absent: att === '' ? 0 : Math.max(0, days - num(att)) });   // অনুপস্থিত = মাসের দিন − মোট উপস্থিতি
}
const keys = people.map(p => [p.name, p.role, p.section].join('|')), dup = keys.filter((k, i) => keys.indexOf(k) !== i);
if (dup.length) { console.log('একই নাম+পদ+সেকশনের দুইজন আছে:', dup.join(', ')); process.exit(1); }

const sum = k => people.reduce((a, p) => a + p[k], 0), tot = rows.find(r => String(r[0]).startsWith('মোট টাকা')) || [];
const chk = (l, mine, t) => console.log(`${t === undefined || t === '' ? '·' : num(t) === mine ? '✔' : '✖'} ${l}: ${mine}${t === undefined || t === '' ? '' : ' (Excel: ' + t + ')'}`);
console.log(`ফাইল: ${file} · মাস: ${month} (${days} দিন) · কর্মী: ${people.length} জন`);
chk('মোট বেতন', sum('salary'), tot[C.salary]); chk('ভাতা', sum('bonus'), tot[C.bonus]); chk('লোন কর্তন', sum('loan'), tot[C.loan]); chk('অগ্রিম', sum('advance'), tot[C.adv]);
console.log(`· হাজিরা: মোট ${sum('absent')} অনুপস্থিত দিন, ${people.filter(p => p.absent).length} জনের`);
const bad = people.filter(p => !p.name || !p.role || !p.salary);
if (bad.length) console.log('⚠ নাম/পদবী/বেতন ফাঁকা:', bad.map(p => p.name || '(নাম নেই)').join(', '));
if (dry) { console.log('--dry: কিছু সংরক্ষণ করা হয়নি'); process.exit(0); }

(async () => {
  await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/staffpro');
  let added = 0, skipped = 0;
  for (const p of people) {
    if (!p.name || !p.salary) { skipped++; continue; }
    if (await Staff.findOne({ name: p.name, role: p.role, section: p.section })) { skipped++; continue; }   // আগে থেকে থাকলে ছোঁয়া হয় না
    // যোগদান ও হিসাব শুরু = ওই মাসের ১ তারিখ (আসল তারিখ পরে কর্মীর তথ্য বদলান থেকে ঠিক করা যাবে)
    const s = await Staff.create({ name: p.name, role: p.role, section: p.section, salary: p.salary, joinDate: new Date(month + '-01'), trackFrom: month, openLeave: 0 });
    if (p.bonus || p.loan || p.advance) await Adjust.create({ staff: s._id, month, bonus: p.bonus, loan: p.loan, advance: p.advance });
    // Excel-এ তারিখ নেই, তাই অনুপস্থিত দিনগুলো মাসের শুরুর দিকের তারিখে বসানো হয় (note: 'excel')
    if (p.absent) await Attendance.insertMany(Array.from({ length: Math.min(p.absent, days) }, (_, k) => ({ staff: s._id, date: `${month}-${String(k + 1).padStart(2, '0')}`, note: 'excel' })));
    added++;
  }
  console.log(`✅ শেষ: নতুন কর্মী ${added} জন, বাদ/আগে থেকেই ছিল ${skipped} জন`);
  await mongoose.disconnect();
})().catch(e => { console.error('ত্রুটি:', e.message); process.exit(1); });
