const test = require('node:test');
const assert = require('node:assert/strict');

process.env.ADMIN_USER = 'root-only';
process.env.ADMIN_PASS = 'root-password';
process.env.JWT_SECRET = 'portal-integration-test-secret';

const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { Admin, CashierEditPin, SiteTheme, DeptSetting } = require('../src/config/schema');
const app = require('../src/app');

const accounts = [];
let siteTheme = null;
let deptSetting = null;
DeptSetting.findById = () => ({ lean: async () => deptSetting });
const copy = value => value ? { ...value } : null;

Admin.findOne = async query => copy(accounts.find(account => account.username === query.username));
SiteTheme.findById = () => ({ lean: async () => copy(siteTheme) });
SiteTheme.findOneAndUpdate = (_query, update) => ({
  lean: async () => {
    siteTheme = { ...(siteTheme || {}), ...update.$set, _id: 'global-theme' };
    return copy(siteTheme);
  }
});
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
  for (const [field, value] of Object.entries(update.$set || {})) {
    const parts = field.split('.');
    let target = account;
    while (parts.length > 1) {
      const part = parts.shift();
      target = target[part] || (target[part] = {});
    }
    target[parts[0]] = value;
  }
  for (const [field, amount] of Object.entries(update.$inc || {})) account[field] = (account[field] || 0) + amount;
  return copy(account);
};
CashierEditPin.findById = () => ({
  select() { return this; },
  lean: async () => ({ _id: 'cashier-edit' })
});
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
    const markup = await page.text();
    assert.match(markup, /\/shared\/js\/theme\.js/, `${route} should load the global theme`);
    if (route === '/manager/') {
      assert.doesNotMatch(markup, /shops\.js|balance-sheet\.js/);
    }
  }
  assert.equal((await fetch(base + '/shared/js/theme.js')).status, 200);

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
  const defaultTheme = await json('/super-admin/api/theme');
  assert.equal(defaultTheme.status, 200);
  assert.deepEqual(defaultTheme.body.theme, {
    name: 'Food Place',
    accent: '#a26f21',
    canvas: '#fbf8f3',
    surface: '#ffffff',
    text: '#1f1c1d',
    sidebar: '#242122',
    radius: 16
  });
  assert.equal((await json('/super-admin/api/theme', { method: 'PUT', body: defaultTheme.body.theme })).status, 401);
  assert.equal((await json('/super-admin/api/theme', {
    method: 'PUT',
    token: rootToken,
    body: { ...defaultTheme.body.theme, accent: 'red' }
  })).status, 400);
  assert.equal((await json('/super-admin/api/theme', {
    method: 'PUT',
    token: rootToken,
    body: { ...defaultTheme.body.theme, accent: '#ffffff' }
  })).status, 400);
  const savedTheme = await json('/super-admin/api/theme', {
    method: 'PUT',
    token: rootToken,
    body: { ...defaultTheme.body.theme, name: 'Ocean', accent: '#147d80', radius: 20 }
  });
  assert.equal(savedTheme.status, 200);
  assert.equal(savedTheme.body.theme.name, 'Ocean');
  assert.equal(savedTheme.body.theme.accent, '#147d80');
  assert.equal((await json('/super-admin/api/theme')).body.theme.radius, 20);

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
  const defaultManagerPermissions = {
    on: true,
    staff: 'edit',
    att: 'edit',
    pay: 'edit',
    logins: 'edit',
    acct: 'edit',
    menu: 'edit',
    inventory: 'edit',
    mainstock: 'edit'
  };
  assert.deepEqual(validCreated.body.perm.manager, defaultManagerPermissions);

  const firstLogin = await json('/manager/api/auth/login', {
    method: 'POST',
    body: { username: 'manager-one', password: 'first-manager-password' }
  });
  assert.equal(firstLogin.status, 200);
  const firstToken = firstLogin.body.token;
  assert.deepEqual((await json('/manager/api/auth/me', { token: firstToken })).body, {
    name: 'Manager One',
    perm: defaultManagerPermissions,
    dailyOn: true
  });
  deptSetting = { dailyOn: false };
  assert.equal((await json('/manager/api/auth/me', { token: firstToken })).body.dailyOn, false);
  assert.equal((await json('/manager/api/daily/day/2026-01-01', { token: firstToken })).status, 403);
  deptSetting = null;
  assert.equal((await json('/manager/api/cashier-edit-pin', { token: firstToken })).status, 200);

  accounts.find(account => account._id === validCreated.body.id).perm = { manager: { on: true } };
  assert.equal((await json('/manager/api/cashier-edit-pin', { token: firstToken })).status, 200);
  const restoreDefaultPermissions = await json(`/super-admin/api/admins/${validCreated.body.id}/perm`, {
    method: 'PUT',
    token: rootToken,
    body: { manager: defaultManagerPermissions }
  });
  assert.equal(restoreDefaultPermissions.status, 200);

  const viewOnly = {
    on: true,
    logins: 'view'
  };
  const savedViewPermission = await json(`/super-admin/api/admins/${validCreated.body.id}/perm`, {
    method: 'PUT',
    token: rootToken,
    body: { manager: viewOnly }
  });
  assert.equal(savedViewPermission.status, 200);
  assert.equal((await json('/manager/api/cashier-edit-pin', { token: firstToken })).status, 200);
  assert.equal((await json('/manager/api/cashier-edit-pin', {
    method: 'PUT',
    token: firstToken,
    body: { pin: 'invalid' }
  })).status, 403);

  const editPermission = await json(`/super-admin/api/admins/${validCreated.body.id}/perm`, {
    method: 'PUT',
    token: rootToken,
    body: { manager: { on: true, logins: 'edit' } }
  });
  assert.equal(editPermission.status, 200);
  const invalidPin = await json('/manager/api/cashier-edit-pin', {
    method: 'PUT',
    token: firstToken,
    body: { pin: 'invalid' }
  });
  assert.equal(invalidPin.status, 400);
  assert.match(invalidPin.body.error, /৬ অঙ্কের/);

  const disabledManager = await json(`/super-admin/api/admins/${validCreated.body.id}/perm`, {
    method: 'PUT',
    token: rootToken,
    body: { manager: { on: false, logins: 'edit' } }
  });
  assert.equal(disabledManager.status, 200);
  assert.equal((await json('/manager/api/cashier-edit-pin', { token: firstToken })).status, 403);
  await json(`/super-admin/api/admins/${validCreated.body.id}/perm`, {
    method: 'PUT',
    token: rootToken,
    body: { manager: defaultManagerPermissions }
  });

  const removedModulePermissions = await json(`/super-admin/api/admins/${validCreated.body.id}/perm`, {
    method: 'PUT',
    token: rootToken,
    body: { manager: { on: true, pay: 'view', shop: 'edit', balance: 'edit' } }
  });
  assert.equal(removedModulePermissions.status, 200);
  assert.equal(removedModulePermissions.body.perm.manager.shop, undefined);
  assert.equal(removedModulePermissions.body.perm.manager.balance, undefined);
  assert.equal((await json('/manager/api/payroll?month=bad', { token: firstToken })).status, 400);
  assert.equal((await json('/manager/api/attendance?month=2026-12', { token: firstToken })).status, 403);
  accounts.find(account => account._id === validCreated.body.id).perm.manager.shop = 'edit';
  accounts.find(account => account._id === validCreated.body.id).perm.manager.balance = 'edit';
  assert.equal((await json('/manager/api/shops', { token: firstToken })).status, 403);
  assert.equal((await json('/manager/api/balance-sheet/2026-12-24', { token: firstToken })).status, 403);
  await json(`/super-admin/api/admins/${validCreated.body.id}/perm`, {
    method: 'PUT',
    token: rootToken,
    body: { manager: defaultManagerPermissions }
  });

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
  assert.deepEqual((await json('/manager/api/auth/me', { token: firstToken })).body, {
    name: 'Updated Manager',
    perm: defaultManagerPermissions,
    dailyOn: true
  });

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
