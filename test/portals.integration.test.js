const test = require('node:test');
const assert = require('node:assert/strict');

process.env.ADMIN_USER = 'root-only';
process.env.ADMIN_PASS = 'root-password';
process.env.JWT_SECRET = 'portal-integration-test-secret';

const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { Admin } = require('../src/config/schema');
const app = require('../src/app');

const accounts = [];
const copy = value => value ? { ...value } : null;

Admin.findOne = async query => copy(accounts.find(account => account.username === query.username));
Admin.find = () => ({
  sort() { return this; },
  lean: async () => accounts.map(copy)
});
Admin.create = async data => {
  const account = {
    ...data,
    _id: new mongoose.Types.ObjectId().toString(),
    ver: 0,
    createdAt: new Date()
  };
  accounts.push(account);
  return copy(account);
};
Admin.findById = id => ({
  select() { return this; },
  lean: async () => copy(accounts.find(account => account._id === String(id)))
});
Admin.findByIdAndUpdate = async (id, update) => {
  const account = accounts.find(row => row._id === String(id));
  if (!account) return null;
  Object.assign(account, update.$set || {});
  for (const [field, amount] of Object.entries(update.$inc || {})) account[field] = (account[field] || 0) + amount;
  return copy(account);
};
Admin.findByIdAndDelete = async id => {
  const index = accounts.findIndex(account => account._id === String(id));
  return index < 0 ? null : accounts.splice(index, 1)[0];
};
mongoose.connection.readyState = 1;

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

test('Super Admin bootstraps and controls separate manager accounts', async () => {
  const health = await fetch(base + '/health');
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok' });
  for (const route of ['/manager/', '/staff/', '/cashier/', '/super-admin/']) {
    const page = await fetch(base + route);
    assert.equal(page.status, 200, `${route} should be served`);
    assert.match(page.headers.get('content-type'), /text\/html/);
  }

  const rootLogin = await json('/super-admin/api/login', {
    method: 'POST',
    body: { username: 'root-only', password: 'root-password' }
  });
  assert.equal(rootLogin.status, 200);
  assert.deepEqual(Object.keys(rootLogin.body), ['token']);
  const rootToken = rootLogin.body.token;
  assert.ok(rootToken);
  assert.equal(jwt.decode(rootToken).id, 'super-admin');
  assert.deepEqual((await json('/super-admin/api/session', { token: rootToken })).body, { authenticated: true });
  assert.equal((await json('/manager/api/auth/me', { token: rootToken })).status, 401);
  assert.deepEqual((await json('/super-admin/api/admins', { token: rootToken })).body, []);

  const created = await json('/super-admin/api/admins', {
    method: 'POST',
    token: rootToken,
    body: { name: 'Manager One', username: 'manager-one', password: 'abcd' }
  });
  assert.equal(created.status, 400);
  assert.match(created.body.error, /১২/);
  const validCreated = await json('/super-admin/api/admins', {
    method: 'POST',
    token: rootToken,
    body: { name: 'Manager One', username: 'manager-one', password: 'first-manager-password' }
  });
  assert.equal(validCreated.status, 201);
  assert.equal(validCreated.body.active, true);

  const firstLogin = await json('/manager/api/auth/login', {
    method: 'POST',
    body: { username: 'manager-one', password: 'first-manager-password' }
  });
  assert.equal(firstLogin.status, 200);
  const firstToken = firstLogin.body.token;
  assert.deepEqual((await json('/manager/api/auth/me', { token: firstToken })).body, { name: 'Manager One', perm: { on: true } });

  const weakReset = await json(`/super-admin/api/admins/${validCreated.body.id}`, {
    method: 'PUT',
    token: rootToken,
    body: { password: 'short-pass' }
  });
  assert.equal(weakReset.status, 400);
  await json(`/super-admin/api/admins/${validCreated.body.id}`, {
    method: 'PUT',
    token: rootToken,
    body: { name: 'Updated Manager' }
  });
  assert.deepEqual((await json('/manager/api/auth/me', { token: firstToken })).body, { name: 'Updated Manager', perm: { on: true } });

  await json(`/super-admin/api/admins/${validCreated.body.id}`, {
    method: 'PUT',
    token: rootToken,
    body: { password: 'updated-manager-password' }
  });
  assert.equal((await json('/manager/api/auth/me', { token: firstToken })).status, 401);
  assert.equal((await json('/manager/api/auth/login', {
    method: 'POST',
    body: { username: 'manager-one', password: 'first-manager-password' }
  })).status, 401);

  const secondLogin = await json('/manager/api/auth/login', {
    method: 'POST',
    body: { username: 'manager-one', password: 'updated-manager-password' }
  });
  assert.equal(secondLogin.status, 200);
  const secondToken = secondLogin.body.token;

  await json(`/super-admin/api/admins/${validCreated.body.id}`, {
    method: 'PUT',
    token: rootToken,
    body: { active: false }
  });
  assert.equal((await json('/manager/api/auth/me', { token: secondToken })).status, 401);

  assert.equal((await json(`/super-admin/api/admins/${validCreated.body.id}`, {
    method: 'DELETE',
    token: rootToken
  })).status, 200);
  assert.deepEqual((await json('/super-admin/api/admins', { token: rootToken })).body, []);
});
