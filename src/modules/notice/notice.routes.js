const { Notice, PushSub, Staff, NOTICE_SECTIONS } = require('../../config/schema');
const { init, pushNotice } = require('./notice.service');

const MAX_DEVICES_PER_STAFF = 5;

const sectionList = value => (Array.isArray(value) ? value : value ? [value] : []);

function cleanNotice(body = {}) {
  const title = String(body.title || '').trim();
  const text = String(body.body || '').trim();
  if (!title) throw new Error('নোটিশের শিরোনাম লিখুন');
  if (title.length > 120) throw new Error('শিরোনাম ১২০ অক্ষরের মধ্যে লিখুন');
  if (text.length > 2000) throw new Error('নোটিশ ২০০০ অক্ষরের মধ্যে লিখুন');
  const audience = Array.isArray(body.audience) ? [...new Set(body.audience)] : [];
  if (!audience.every(item => NOTICE_SECTIONS.includes(item))) throw new Error('বিভাগ সঠিক নয়');
  return { title, body: text, audience, important: !!body.important };
}

const publicNotice = notice => ({
  id: String(notice._id),
  title: notice.title,
  body: notice.body,
  important: !!notice.important,
  createdAt: notice.createdAt
});

// কর্মীর দিক
function mountPortal(app, { staffOnly }) {
  // লগইনের আগেই ব্রাউজারের লাগে (শুধু পাবলিক কী, গোপন কিছু নয়)
  app.get('/api/push/key', (q, s) => {
    const { enabled, publicKey } = init();
    s.json({ enabled, publicKey });
  });

  // কর্মী শুধু নিজের বিভাগ ও "সব কর্মী"-র নোটিশ দেখে; গুরুত্বপূর্ণগুলো আগে
  app.get('/api/portal/notices', staffOnly(async (q, s, st) => {
    const mine = sectionList(st.section);
    const notices = await Notice.find({
      $or: [{ audience: { $size: 0 } }, { audience: { $exists: false } }, { audience: { $in: mine } }]
    }).sort({ important: -1, createdAt: -1 }).limit(50);
    s.json({ notices: notices.map(publicNotice) });
  }));

  app.post('/api/portal/push/subscribe', staffOnly(async (q, s, st) => {
    const sub = q.body && q.body.subscription;
    const endpoint = sub && sub.endpoint;
    const keys = sub && sub.keys;
    if (typeof endpoint !== 'string' || !/^https:\/\//.test(endpoint) || endpoint.length > 1000
      || !keys || typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string'
      || keys.p256dh.length > 200 || keys.auth.length > 100) throw new Error('সাবস্ক্রিপশন সঠিক নয়');

    // একই ফোনে অন্য কর্মী লগইন করলে ফোনটি এখন তার নামে যাবে
    await PushSub.findOneAndUpdate(
      { endpoint },
      { $set: { staff: st._id, keys: { p256dh: keys.p256dh, auth: keys.auth } } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    const old = await PushSub.find({ staff: st._id }).sort('-updatedAt').skip(MAX_DEVICES_PER_STAFF).select('_id');
    if (old.length) await PushSub.deleteMany({ _id: { $in: old.map(item => item._id) } });
    s.json({ ok: true });
  }));

  app.post('/api/portal/push/unsubscribe', staffOnly(async (q, s, st) => {
    const endpoint = q.body && q.body.endpoint;
    if (typeof endpoint === 'string') await PushSub.deleteOne({ endpoint, staff: st._id });
    s.json({ ok: true });
  }));
}

// ম্যানেজারের দিক (createManagerAuth-এর পরে বসে)
function mountManager(app, { wrap }) {
  app.get('/api/notices', wrap(async (q, s) => {
    const [notices, subscribedIds, activeStaff] = await Promise.all([
      Notice.find().sort({ important: -1, createdAt: -1 }).limit(100),
      PushSub.distinct('staff'),
      Staff.countDocuments({ status: 'active' })
    ]);
    const subscribers = await Staff.countDocuments({ _id: { $in: subscribedIds }, status: 'active' });
    s.json({
      notices: notices.map(notice => ({ ...publicNotice(notice), audience: notice.audience || [] })),
      push: { enabled: init().enabled, subscribers, staff: activeStaff }
    });
  }));

  app.post('/api/notices', wrap(async (q, s) => {
    const notice = await Notice.create(cleanNotice(q.body));
    const push = q.body.push === false ? { enabled: init().enabled, skipped: true, total: 0, sent: 0, failed: 0 } : await pushNotice(notice);
    s.json({ notice: { ...publicNotice(notice), audience: notice.audience }, push });
  }));

  app.put('/api/notices/:id', wrap(async (q, s) => {
    const notice = await Notice.findByIdAndUpdate(q.params.id, { $set: cleanNotice(q.body) }, { new: true, runValidators: true });
    if (!notice) throw new Error('নোটিশ পাওয়া যায়নি');
    s.json({ notice: { ...publicNotice(notice), audience: notice.audience } });
  }));

  app.delete('/api/notices/:id', wrap(async (q, s) => {
    await Notice.findByIdAndDelete(q.params.id);
    s.json({ ok: true });
  }));
}

module.exports = { mountPortal, mountManager };
