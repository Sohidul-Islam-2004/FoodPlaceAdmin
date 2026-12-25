// আসল MongoDB-তে পরীক্ষা। TEST_MONGO_URI (replica set) না দিলে বাদ যায়।
// শুধু fp_safety_test নামের ডাটাবেস ব্যবহার ও মোছে; production URI কখনো দেবেন না।
const test = require('node:test');
const assert = require('node:assert/strict');

const URI = process.env.TEST_MONGO_URI;
process.env.JWT_SECRET = 'safety-test-secret';
process.env.MENU_DB_NAME = 'fp_safety_test_menu';

test('database safety', { skip: !URI && 'TEST_MONGO_URI দেওয়া নেই' }, async t => {
  const jwt = require('jsonwebtoken');
  const mongoose = require('mongoose');
  const { Staff, StaffLogin } = require('../src/config/schema');
  const { STAFF_SECRET, sealStaffPin } = require('../src/modules/staff/staff-pin-auth');
  const { withTx } = require('../src/utils/tx');
  const { planShowInPos, applyShowInPos } = require('../src/config/show-in-pos');
  const app = require('../src/app');

  await mongoose.connect(URI, { dbName: 'fp_safety_test' });
  const menu = mongoose.connection.useDb(process.env.MENU_DB_NAME, { useCache: true });
  const drop = () => Promise.all([mongoose.connection.dropDatabase(), menu.dropDatabase()]);
  await drop();
  await Promise.all(Object.values(menu.models).map(m => m.init()));

  const cashier = await Staff.create({ name: 'Cashier', role: 'Cashier', salary: 1 });
  await Staff.create({ name: 'W', role: 'Waiter', salary: 1, show_in_pos: true });
  await StaffLogin.create({ staff: cashier._id, pin: sealStaffPin('111111'), ver: 1, enabled: true });
  const server = app.listen(0);
  t.after(async () => { server.close(); await drop(); await mongoose.disconnect(); });

  const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + jwt.sign({ sid: String(cashier._id), v: 1 }, STAFF_SECRET) };
  const kot = async body => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/cashier/api/kot`, { method: 'POST', headers, body: JSON.stringify({ tableNo: '1', waiters: ['W'], ...body }) });
    return { status: r.status, body: await r.json() };
  };
  const line = name => ({ name, price: 10, qty: 1 });
  const Bill = menu.models.Bill;

  await t.test('simultaneous first KOT creates one bill and one ticket', async () => {
    const out = await Promise.all(Array.from({ length: 8 }, () => kot({ requestId: 'new-bill-request', lines: [line('A')] })));
    assert.deepEqual(out.map(o => o.status), Array(8).fill(200));
    assert.equal(await Bill.countDocuments(), 1);
    assert.equal((await Bill.findOne().lean()).kots.length, 1);
  });

  await t.test('simultaneous KOT on an open bill: one ticket, same reply to all', async () => {
    const id = String((await Bill.findOne().lean())._id);
    for (let round = 1; round <= 10; round++) {
      const requestId = 'open-bill-request-' + round;
      const lines = [line('A'), ...Array.from({ length: round }, (_, i) => line('B' + i))];
      const out = await Promise.all(Array.from({ length: 6 }, () => kot({ billId: id, requestId, lines })));
      assert.deepEqual(out.map(o => o.status), Array(6).fill(200));
      assert.equal(new Set(out.map(o => o.body.tickets[0].id)).size, 1);
      assert.equal((await Bill.findById(id).lean()).kots.filter(k => k.requestId === requestId).length, 1);
    }
  });

  await t.test('failed transaction leaves nothing behind', async () => {
    const col = mongoose.connection.db.collection('txcheck');
    await col.insertOne({ _id: 'keep' });
    await assert.rejects(withTx(async session => {
      await col.deleteOne({ _id: 'keep' }, { session });
      await col.insertOne({ _id: 'half' }, { session });
      throw new Error('boom');
    }), /boom/);
    assert.deepEqual((await col.find().toArray()).map(d => d._id), ['keep']);
  });

  await t.test('main-stock purchase commits inside a real transaction', async () => {
    const mainstock = require('../src/modules/inventory/mainstock');
    await mainstock.MItem.collection.insertOne({ id: 990001, name: 'Safety item', unit: 'kg' });
    await mainstock.setPurchase('2026-12-01', { item: 990001, qty: 5, rate: 10 });
    assert.equal(await mongoose.connection.db.collection('mainentries').countDocuments({ item: 990001, qty: 5 }), 1);
  });

  await t.test('migration: dry run writes nothing, apply never overwrites', async () => {
    await Staff.collection.insertMany([
      { staffId: 'EMP-901', name: 'old waiter', role: 'Waiter', salary: 1 },
      { staffId: 'EMP-902', name: 'old helper', role: 'Helper', salary: 1 },
      { staffId: 'EMP-903', name: 'chosen off', role: 'Waiter', salary: 1, show_in_pos: false }
    ]);
    const plan = await planShowInPos(Staff);
    assert.deepEqual(plan.map(r => r.show_in_pos).sort(), [false, true]);
    assert.equal(await Staff.countDocuments({ show_in_pos: { $exists: false } }), 2);
    await Staff.collection.updateOne({ staffId: 'EMP-901' }, { $set: { show_in_pos: false } }); // plan-এর পর ম্যানেজার বদলাল
    assert.equal(await applyShowInPos(Staff, plan), 1);
    const flags = await Staff.collection.find({ staffId: /^EMP-9/ }).sort({ staffId: 1 }).toArray();
    assert.deepEqual(flags.map(f => f.show_in_pos), [false, false, false]);
  });

  await t.test('API reports 503 when the database is down', async () => {
    await mongoose.disconnect();
    const r = await kot({ requestId: 'offline-request', lines: [line('A')] });
    assert.equal(r.status, 503);
    await mongoose.connect(URI, { dbName: 'fp_safety_test' });
  });
});
