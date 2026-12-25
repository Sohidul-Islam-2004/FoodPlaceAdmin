const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { withTx } = require('../src/utils/tx');

test('withTx never runs the work without a transaction', async t => {
  let calls = 0, ended = 0;
  t.mock.method(mongoose, 'startSession', async () => ({
    withTransaction: async () => { throw Object.assign(new Error('Transaction numbers are only allowed on a replica set member or mongos'), { code: 20 }); },
    endSession: async () => { ended++; }
  }));
  for (let i = 0; i < 2; i++) await assert.rejects(withTx(async () => { calls++; }), { code: 'TX_UNSUPPORTED' });
  assert.equal(calls, 0);
  assert.equal(ended, 2);
});
