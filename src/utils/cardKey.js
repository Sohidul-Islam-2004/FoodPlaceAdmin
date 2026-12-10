// আইডি কার্ডের QR লিংকের গোপন চাবি: স্টাফ আইডি থেকে HMAC দিয়ে বানানো, তাই ডাটাবেসে কিছু রাখতে হয় না।
// EMP-001, EMP-002… অনুমান করে কেউ সবার তথ্য দেখতে পারবে না; শুধু কার্ডের QR যার হাতে সে-ই দেখবে।
// সতর্কতা: CARD_SECRET (না থাকলে JWT_SECRET) বদলালে আগের ছাপানো কার্ডের QR আর কাজ করবে না।
const crypto = require('crypto');
const SECRET = process.env.CARD_SECRET || process.env.JWT_SECRET || 'dev-secret-change-me';

const cardKey = staffId => crypto.createHmac('sha256', SECRET).update('idcard:' + staffId).digest('base64url').slice(0, 10);
const cardPath = staffId => `/v/${encodeURIComponent(staffId)}/${cardKey(staffId)}`;
const checkKey = (staffId, key) => {
  const a = Buffer.from(cardKey(staffId)), b = Buffer.from(String(key || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

module.exports = { cardKey, cardPath, checkKey };
