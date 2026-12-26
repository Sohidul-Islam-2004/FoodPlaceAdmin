const test = require('node:test');
const assert = require('node:assert/strict');
const { trimTickets } = require('../src/modules/cashier/kot');

test('unlocked quantity is trimmed from the newest kitchen ticket first', () => {
  const kots = [{ id: '1', items: [{ name: 'রুটি', qty: 2, parcel: false }] }, { id: '2', items: [{ name: 'রুটি', qty: 1, parcel: false }] }];
  trimTickets([{ name: 'রুটি', qty: 1, parcel: false }], kots, 'রুটি', false);
  assert.deepEqual(kots.map(t => t.items.map(x => x.qty)), [[1], []]);
});
