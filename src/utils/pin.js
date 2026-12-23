const crypto = require('crypto');
const { StaffLogin } = require('../config/schema');

// কর্মী পোর্টালের PIN: ডাটাবেসে এনক্রিপ্ট থাকে, শুধু Super Admin দেখতে পান
const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const KEY = crypto.createHash('sha256').update('staff-pin:' + SECRET).digest();
const sealPin = pin => {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const data = Buffer.concat([c.update(pin, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map(b => b.toString('base64')).join('.');
};
const openPin = sealed => {
  try {
    const [iv, tag, data] = String(sealed).split('.').map(x => Buffer.from(x, 'base64'));
    const d = crypto.createDecipheriv('aes-256-gcm', KEY, iv); d.setAuthTag(tag);
    return Buffer.concat([d.update(data), d.final()]).toString('utf8');
  } catch { return null; } // JWT_SECRET বদলালে পুরনো PIN আর পড়া যায় না
};
const setPin = staff => StaffLogin.findOneAndUpdate({ staff },
  { $set: { pin: sealPin(String(crypto.randomInt(0, 1000000)).padStart(6, '0')), fails: 0, lockUntil: null }, $inc: { ver: 1 } },
  { upsert: true, new: true, setDefaultsOnInsert: true });

module.exports = { openPin, setPin };
