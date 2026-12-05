// পদবী চেনার সাধারণ নিয়ম: ম্যানেজার ও ক্যাশিয়ার পোর্টাল দুই জায়গায় একই নিয়মে ওয়েটার চেনা হয়
const normalizeRoleKey = role =>
  String(role || '').normalize('NFC').replace(/[\u200c\u200d\s._()\-]/g, '').toLowerCase();

// 'ওয়েটার' শব্দের য় অক্ষর দুইভাবে লেখা যায় (একটি অক্ষর বা য + নুক্তা); NFC করা তালিকায় দুটোই মেলে
const WAITER_WORDS = ['waiter', 'ওয়েটার', 'ওয়েটার', 'পরিবেশন'].map(word => word.normalize('NFC'));

const isWaiterRole = role => {
  const key = normalizeRoleKey(role);
  return WAITER_WORDS.some(word => key.includes(word));
};

const isTruthyFlag = value => value === true || value === 'true' || value === 'on' || value === 1 || value === '1';

module.exports = { normalizeRoleKey, isWaiterRole, isTruthyFlag };
