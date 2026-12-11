const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { createManagerAuth } = require('../src/middlewares/auth.middleware');

const SECRET = 'manager-auth-test-secret';

async function authenticate(claims, loadAdmin) {
  const req = { headers: { authorization: `Bearer ${jwt.sign(claims, SECRET)}` } };
  const res = {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
  let continued = false;
  await createManagerAuth(SECRET, { loadAdmin })(req, res, () => { continued = true; });
  return { req, res, continued };
}

test('active database admin is authenticated and gets the current display name', async () => {
  const result = await authenticate(
    { id: 'admin-id', v: 3 },
    async () => ({ active: true, ver: 3, name: 'Manager Name', username: 'manager-user' })
  );
  assert.equal(result.continued, true);
  assert.equal(result.req.admin.name, 'Manager Name');
});

test('Super Admin tokens cannot authenticate in the manager portal', async () => {
  let lookupCalled = false;
  const result = await authenticate(
    { id: 'super-admin', su: true },
    async () => { lookupCalled = true; return null; }
  );
  assert.equal(result.continued, false);
  assert.equal(result.res.statusCode, 401);
  assert.equal(lookupCalled, false);
});

test('disabled or stale database admin sessions are rejected', async t => {
  await t.test('disabled', async () => {
    const result = await authenticate({ id: 'admin-id', v: 3 }, async () => ({ active: false, ver: 3 }));
    assert.equal(result.res.statusCode, 401);
  });
  await t.test('stale version', async () => {
    const result = await authenticate({ id: 'admin-id', v: 2 }, async () => ({ active: true, ver: 3 }));
    assert.equal(result.res.statusCode, 401);
  });
});

test('database verification errors return service unavailable', async () => {
  const result = await authenticate({ id: 'admin-id', v: 1 }, async () => { throw new Error('database unavailable'); });
  assert.equal(result.continued, false);
  assert.equal(result.res.statusCode, 503);
});
