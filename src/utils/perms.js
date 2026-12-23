// ম্যানেজার পোর্টালের বিভাগ ধরে অনুমতি: 'none' (বন্ধ), 'read' (শুধু দেখা), 'write' (দেখা ও বদলানো)
const AREAS = [
  { key: 'staff', label: 'কর্মী তালিকা', paths: ['staff', 'idcard-links', 'photos'] },
  { key: 'att', label: 'হাজিরা ও বেতন', paths: ['attendance', 'payroll', 'adjust'] },
  { key: 'acct', label: 'দৈনিক হিসাব', paths: ['daily'] },
  { key: 'bsheet', label: 'ব্যালেন্স শিট', paths: ['balance-sheet'] },
  { key: 'menu', label: 'মেনু', paths: ['menu'] },
  { key: 'inventory', label: 'ইনভেন্টরি', paths: ['inventory'] },
  { key: 'mainstock', label: 'মূল ভাণ্ডার', paths: ['mainstock'] },
  { key: 'shop', label: 'দোকান', paths: ['shops'] }
];
const LEVELS = ['none', 'read', 'write'];

// আগে থেকে থাকা অ্যাকাউন্টে perms নেই: পুরনো readOnly অনুযায়ী সব বিভাগ
const permsOf = admin => Object.fromEntries(AREAS.map(a => {
  const v = admin.perms && admin.perms[a.key];
  return [a.key, LEVELS.includes(v) ? v : admin.readOnly ? 'read' : 'write'];
}));

// কর্মীর ক্ষেত্রে শুরুতে সব বন্ধ; Super Admin যা খুলবেন শুধু তাই
const staffPerms = staff => Object.fromEntries(AREAS.map(a => {
  const v = staff.adminPerms && staff.adminPerms[a.key];
  return [a.key, LEVELS.includes(v) ? v : 'none'];
}));
const hasAny = perms => Object.values(perms).some(v => v !== 'none');

// path হলো /manager/api-এর পরের অংশ। অচেনা পথ বন্ধ থাকে
function allows(perms, method, path) {
  const first = String(path).split('/')[1].toLowerCase();
  const reading = ['GET', 'HEAD', 'OPTIONS'].includes(method);
  if (first === 'auth') return reading;
  // কর্মীর ছবি হাজিরার পাতাতেও লাগে
  if (reading && first === 'photos' && perms.att !== 'none') return true;
  const area = AREAS.find(a => a.paths.includes(first));
  if (!area) return false;
  return perms[area.key] === 'write' || (reading && perms[area.key] === 'read');
}

module.exports = { AREAS, LEVELS, permsOf, staffPerms, hasAny, allows };
