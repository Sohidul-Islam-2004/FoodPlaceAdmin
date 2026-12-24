const test = require('node:test');
const assert = require('node:assert/strict');
const { newTickets } = require('../src/modules/cashier/kot');

test('KOT splits by kitchen and sends only what is new', () => {
  const lines = [{ name: 'ভাত', qty: 5, kitchen: 'bangla' }, { name: 'স্যুপ', qty: 1, kitchen: 'chinese' }];
  const first = newTickets(lines, []);
  assert.deepEqual(first.map(t => [t.id, t.kitchen, t.items[0].qty]), [['1', 'bangla', 5], ['2', 'chinese', 1]]);
  assert.deepEqual(newTickets(lines, first), []);
  lines[0].qty = 8;
  const more = newTickets(lines, first);
  assert.deepEqual(more.map(t => [t.id, t.kitchen, t.items[0].qty]), [['3', 'bangla', 3]]);
});
