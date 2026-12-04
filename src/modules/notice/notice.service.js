const webpush = require('web-push');
const { Staff, PushSub } = require('../../config/schema');

// VAPID কী .env / Render environment-এ থাকতে হবে (তৈরির নিয়ম README-তে):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (যেমন mailto:you@example.com)
let state = null; // null = এখনো যাচাই হয়নি

function init() {
  if (state !== null) return state;
  const publicKey = process.env.VAPID_PUBLIC_KEY || '';
  const privateKey = process.env.VAPID_PRIVATE_KEY || '';
  state = { enabled: false, publicKey: '' };
  if (!publicKey || !privateKey) {
    console.log('VAPID কী নেই — নোটিশ কাজ করবে, কিন্তু ফোনে পুশ নোটিফিকেশন যাবে না');
    return state;
  }
  try {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@example.com', publicKey, privateKey);
    state = { enabled: true, publicKey };
  } catch (error) {
    console.warn('VAPID কী সঠিক নয়, পুশ বন্ধ থাকবে:', error.message);
  }
  return state;
}

const clip = (text, max) => (text.length > max ? text.slice(0, max - 1) + '…' : text);

// একটি নোটিশের জন্য টার্গেট কর্মীদের সব ফোনে নোটিফিকেশন পাঠায়।
// ফোন অফলাইন থাকলে পুশ সার্ভিস ৭ দিন পর্যন্ত ধরে রাখে এবং অনলাইনে এলেই পৌঁছে দেয়।
async function pushNotice(notice) {
  if (!init().enabled) return { enabled: false, total: 0, sent: 0, failed: 0 };

  const filter = { status: 'active' };
  if (notice.audience && notice.audience.length) filter.section = { $in: notice.audience };
  const staffIds = (await Staff.find(filter).select('_id')).map(staff => staff._id);
  const subs = await PushSub.find({ staff: { $in: staffIds } });

  const payload = JSON.stringify({
    title: (notice.important ? '📌 ' : '') + notice.title,
    body: clip(notice.body || '', 140) || 'নতুন নোটিশ এসেছে',
    tag: 'notice-' + notice._id,
    url: '/staff/#notice'
  });

  let sent = 0;
  let failed = 0;
  const dead = [];
  await Promise.all(subs.map(async sub => {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } },
        payload,
        { TTL: 7 * 24 * 60 * 60, urgency: 'high' }
      );
      sent++;
    } catch (error) {
      failed++;
      if (error.statusCode === 404 || error.statusCode === 410) dead.push(sub._id); // ফোন আনইনস্টল/অনুমতি বাতিল
      else console.warn('পুশ পাঠানো যায়নি:', error.statusCode || '', error.body || error.message);
    }
  }));
  if (dead.length) await PushSub.deleteMany({ _id: { $in: dead } });

  return { enabled: true, total: subs.length, sent, failed };
}

module.exports = { init, pushNotice };
