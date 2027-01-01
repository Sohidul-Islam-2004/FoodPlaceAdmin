const test = require('node:test');
const assert = require('node:assert/strict');

process.env.ADMIN_USER = 'pin-test-root';
process.env.ADMIN_PASS = 'pin-test-root-password';
process.env.JWT_SECRET = 'cashier-edit-pin-test-secret';
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { Admin, Staff, StaffLogin, CashierEditPin } = require('../src/config/schema');
const { sealStaffPin } = require('../src/modules/staff/staff-pin-auth');
const app = require('../src/app');
mongoose.connection.readyState = 1;
const billDb = mongoose.connection.useDb('FoodPlace', { useCache: true });
const Bill = billDb.models.Bill;
const Counter = billDb.models.Counter;

const manager = {
  _id: new mongoose.Types.ObjectId().toString(),
  username: 'manager-test',
  name: 'Manager Test',
  password: bcrypt.hashSync('manager-test-password', 4),
  active: true,
  ver: 0,
  perm: { manager: { on: true, logins: 'edit' } }
};
Admin.findOne = ({ username }) => ({
  lean: async () => username === manager.username ? manager : null,
  then(resolve, reject) { return Promise.resolve(username === manager.username ? manager : null).then(resolve, reject); }
});
Admin.findById = id => ({
  select() { return this; },
  lean: async () => String(id) === manager._id ? manager : null
});

const query = value => ({
  collation() { return this; },
  sort() { return this; },
  select() { return this; },
  lean() { return Promise.resolve(value); },
  then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); }
});
const cashierStaff = {
  _id: new mongoose.Types.ObjectId().toString(),
  staffId: 'EMP-012',
  name: 'Cashier Staff',
  role: 'Cashier',
  section: ['বাংলা রেস্টুরেন্ট'],
  status: 'active'
};
const waiterStaff = {
  _id: new mongoose.Types.ObjectId().toString(),
  staffId: 'EMP-063',
  name: 'Waiter Test',
  role: 'Waiter',
  section: ['বাংলা রেস্টুরেন্ট'],
  status: 'active',
  show_in_pos: true
};
const staffLogin = {
  _id: new mongoose.Types.ObjectId().toString(),
  staff: cashierStaff._id,
  pin: sealStaffPin('107768'),
  ver: 2,
  enabled: true,
  fails: 0,
  lockUntil: null
};
Staff.findOne = async ({ staffId, status }) => staffId === cashierStaff.staffId && status === 'active' ? cashierStaff : null;
Staff.findById = id => query(String(id) === cashierStaff._id ? cashierStaff : null);
Staff.find = () => query([waiterStaff]);
StaffLogin.findOne = ({ staff }) => query(String(staff) === cashierStaff._id ? staffLogin : null);
StaffLogin.findOneAndUpdate = async (_filter, update) => {
  if (update.$inc) Object.keys(update.$inc).forEach(key => { staffLogin[key] = (staffLogin[key] || 0) + update.$inc[key]; });
  if (update.$set) Object.assign(staffLogin, update.$set);
  return staffLogin;
};

const storedBill = {
  _id: new mongoose.Types.ObjectId().toString(),
  no: 71,
  status: 'paid',
  section: 'bangla',
  rev: 0,
  waiters: [],
  lines: [{ name: 'Test item', price: 100, qty: 1, special: false, parcel: false }],
  subtotal: 100,
  discount: { type: 'tk', value: 0, amount: 0 },
  total: 100,
  actualSell: 100,
  totalBonus: 0,
  bonus: {},
  edits: [],
  toObject() {
    const { toObject, ...bill } = this;
    return { ...bill, lines: this.lines.map(line => ({ ...line })), edits: this.edits.slice() };
  }
};
Bill.findById = id => query(String(id) === storedBill._id ? storedBill : null);
Bill.findOneAndUpdate = async (_filter, update) => {
  Object.assign(storedBill, update.$set);
  storedBill.edits.push(update.$push.edits);
  return storedBill;
};
Bill.create = async value => value;
billDb.models.Item.find = () => query([]); // মেনুতে নেই → কাস্টম আইটেম
Counter.findOneAndUpdate = async () => ({ n: 72 });
let managerPinHash = null;
require('../src/config/schema').DeptSetting.findById = () => ({ lean: async () => null });
CashierEditPin.findById = () => ({
  select() { return this; },
  lean: async () => managerPinHash ? { hash: managerPinHash } : null
});
CashierEditPin.findOneAndUpdate = async (_filter, update) => { managerPinHash = update.$set.hash; };

let server, base;
test.before(async () => {
  server = await new Promise(resolve => {
    const listener = app.listen(0, () => resolve(listener));
  });
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => {
  if (server) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});

async function json(path, { method = 'GET', body, token } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return { status: response.status, body: await response.json() };
}

test('only active cashier staff can sign in; saved bills only allow additions', async () => {
  const managerLogin = await json('/manager/api/auth/login', {
    method: 'POST',
    body: { username: manager.username, password: 'manager-test-password' }
  });
  assert.equal(managerLogin.status, 200);
  const pinStatus = await json('/manager/api/cashier-edit-pin', { token: managerLogin.body.token });
  assert.deepEqual(pinStatus.body, { configured: false });
  const pinSaved = await json('/manager/api/cashier-edit-pin', {
    method: 'PUT',
    token: managerLogin.body.token,
    body: { pin: '১২৩৪৫৬' }
  });
  assert.deepEqual(pinSaved.body, { configured: true });

  const managerDenied = await json('/cashier/api/auth/login', {
    method: 'POST',
    body: { username: manager.username, password: 'manager-test-password' }
  });
  assert.equal(managerDenied.status, 401);

  cashierStaff.role = 'Waiter';
  const nonCashierDenied = await json('/cashier/api/auth/login', {
    method: 'POST',
    body: { staffId: '012', pin: '107768' }
  });
  assert.equal(nonCashierDenied.status, 403);
  cashierStaff.role = 'Cashier';

  const login = await json('/cashier/api/auth/login', {
    method: 'POST',
    body: { staffId: '০১২', pin: '১০৭৭৬৮' }
  });
  assert.equal(login.status, 200);
  const token = login.body.token;
  const session = await json('/cashier/api/auth/session', { token });
  assert.deepEqual(session.body.user, {
    name: 'Cashier Staff',
    role: 'cashier',
    staffId: 'EMP-012',
    staffRole: 'Cashier',
    section: ['বাংলা রেস্টুরেন্ট'],
    isAdmin: false,
    canEditBills: true
  });

  const waiters = await json('/cashier/api/waiters', { token });
  assert.deepEqual(waiters.body.map(waiter => waiter.name), ['Waiter Test']);

  const noWaiter = await json('/cashier/api/bills', {
    method: 'POST',
    token,
    body: { lines: [{ name: 'Test item', price: 100, qty: 1 }], waiters: [] }
  });
  assert.equal(noWaiter.status, 400);
  const invalidTable = await json('/cashier/api/bills', {
    method: 'POST',
    token,
    body: { lines: [{ name: 'Test item', price: 100, qty: 1 }], waiters: ['Waiter Test'], tableNo: '31' }
  });
  assert.equal(invalidTable.status, 400);
  const nonWaiter = await json('/cashier/api/bills', {
    method: 'POST',
    token,
    body: { lines: [{ name: 'Test item', price: 100, qty: 1 }], waiters: ['Cashier Staff'] }
  });
  assert.equal(nonWaiter.status, 400);

  const saved = await json('/cashier/api/bills', {
    method: 'POST',
    token,
    body: { lines: [{ name: 'Test item', price: 100, qty: 1 }], waiters: ['Waiter Test'], tableNo: '7' }
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.tableNo, '7');

  storedBill.waiters = ['Waiter Test'];
  const edit = body => json(`/cashier/api/bills/${storedBill._id}`, {
    method: 'PUT',
    token,
    body: { rev: storedBill.rev, lines: [{ name: 'Test item', price: 100, qty: 2 }], waiters: ['Waiter Test'], tableNo: '7', ...body }
  });
  assert.equal((await edit({ lines: [] })).status, 400);
  assert.equal((await edit({ lines: [{ name: 'Other', price: 500, qty: 1 }] })).status, 409);
  assert.equal((await edit({ discount: { type: 'tk', value: 50 } })).status, 403);
  assert.equal((await edit({ waiters: [] })).status, 403);
  assert.equal((await edit({ rev: undefined })).status, 409);
  const corrected = await edit({ tableNo: '8' });
  assert.equal(corrected.status, 200);
  assert.equal(corrected.body.total, 200);
  assert.equal(corrected.body.tableNo, '8');

  // অ্যাডমিন কন্ট্রোল: একবার PIN, তারপর টোকেনে কমানো ও ডিসকাউন্ট চলে
  assert.equal((await json('/cashier/api/admin-mode', { method: 'POST', token, body: { managerPin: '000000' } })).status, 403);
  const mode = await json('/cashier/api/admin-mode', { method: 'POST', token, body: { managerPin: '১২৩৪৫৬' } });
  assert.equal(mode.status, 200);
  const reduce = adminToken => fetch(`${base}/cashier/api/bills/${storedBill._id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Admin-Token': adminToken },
    body: JSON.stringify({ rev: storedBill.rev, lines: [{ name: 'Test item', price: 100, qty: 1 }], waiters: ['Waiter Test'], tableNo: '8', discount: { type: 'tk', value: 10 } })
  });
  assert.equal((await reduce('bad-token')).status, 403);
  const reduced = await reduce(mode.body.token);
  assert.equal(reduced.status, 200);
  assert.equal((await reduced.json()).total, 90);

  // অ্যাডমিন কন্ট্রোলে সেভ হওয়া বিল সরাসরি ডিলিট; "সরানো"-তে রাখতে হয় না
  let voidFilter;
  const original = Bill.findOneAndDelete;
  Bill.findOneAndDelete = async filter => { voidFilter = filter; return storedBill; };
  const voided = await fetch(`${base}/cashier/api/bills/${storedBill._id}/void`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'X-Admin-Token': mode.body.token }
  });
  assert.equal(voided.status, 200);
  assert.equal('held' in voidFilter, false);
  Bill.findOneAndDelete = original;

  cashierStaff.status = 'archived';
  const archivedSession = await json('/cashier/api/auth/session', { token });
  assert.equal(archivedSession.body.user, null);
});
