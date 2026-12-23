const crypto = require('crypto');
const { Staff, StaffLogin } = require('../../config/schema');

const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const STAFF_SECRET = crypto.createHmac('sha256', SECRET).update('staff-portal').digest('hex');
const PIN_KEY = crypto.createHash('sha256').update('staff-pin:' + SECRET).digest();
const MAX_FAILS = 5, LOCK_MS = 15 * 60 * 1000;

const sealStaffPin = pin => {
  const iv = crypto.randomBytes(12), cipher = crypto.createCipheriv('aes-256-gcm', PIN_KEY, iv);
  const data = Buffer.concat([cipher.update(pin, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map(value => value.toString('base64')).join('.');
};

const openStaffPin = sealed => {
  try {
    const [iv, tag, data] = String(sealed).split('.').map(value => Buffer.from(value, 'base64'));
    const decipher = crypto.createDecipheriv('aes-256-gcm', PIN_KEY, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
};

const enDigits = value => String(value ?? '').replace(/[০-৯]/g, digit => '০১২৩৪৫৬৭৮৯'.indexOf(digit)).replace(/\s+/g, '');
const normStaffId = value => {
  const match = enDigits(value).toUpperCase().match(/^(?:EMP-?)?(\d{1,6})$/);
  return match ? 'EMP-' + String(+match[1]).padStart(3, '0') : null;
};

async function authenticateStaffPin(staffId, pin) {
  const id = normStaffId(staffId);
  const staff = id && await Staff.findOne({ staffId: id, status: 'active' });
  let login = staff && await StaffLogin.findOne({ staff: staff._id });
  if (!login || !login.enabled) return { staff: null, login: null, locked: false };
  if (login.lockUntil && login.lockUntil > Date.now()) return { staff: null, login: null, locked: true };

  login = await StaffLogin.findOneAndUpdate({ _id: login._id }, { $inc: { fails: 1 } }, { new: true });
  if (!login) return { staff: null, login: null, locked: false };
  const realPin = openStaffPin(login.pin);
  const hash = value => crypto.createHash('sha256').update(value).digest();
  const valid = login.fails <= MAX_FAILS && realPin !== null
    && crypto.timingSafeEqual(hash(realPin), hash(enDigits(pin)));
  if (!valid) {
    if (login.fails < MAX_FAILS) return { staff: null, login: null, locked: false };
    await StaffLogin.findOneAndUpdate(
      { _id: login._id },
      { $set: { fails: 0, lockUntil: new Date(Date.now() + LOCK_MS) } }
    );
    return { staff: null, login: null, locked: true };
  }

  await StaffLogin.findOneAndUpdate({ _id: login._id }, { $set: { fails: 0, lockUntil: null } });
  return { staff, login, locked: false };
}

module.exports = { STAFF_SECRET, sealStaffPin, openStaffPin, enDigits, normStaffId, authenticateStaffPin };
