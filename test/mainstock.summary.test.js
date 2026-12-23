const test = require('node:test');
const assert = require('node:assert/strict');
const { combine } = require('../src/modules/inventory/inventory');

const row = (name, unit, o) => ({ name, unit, prev: 0, added: null, total: 0, left: null, used: 0, rate: null, ...o });

test('main store adds up the same item across stands', () => {
  const { rows, totals } = combine([
    { section: 'ruti', rows: [row('ডিম', 'pcs', { added: 30, total: 30, left: 10, used: 20, rate: 10 })] },
    { section: 'tea', rows: [row(' ডিম ', 'pcs', { prev: 5, total: 5, rate: 12 }), row('চিনি', 'gram', { total: 500, left: 500, rate: 1 })] },
    { section: 'grill', rows: [row('চিনি', 'kg', { total: 2, left: 2 })] }
  ]);
  assert.equal(rows.length, 2);
  const [egg, sugar] = rows;
  assert.deepEqual([egg.prev, egg.added, egg.total, egg.left, egg.used, egg.money, egg.useMoney], [5, 30, 35, 15, 20, 160, 200]);
  assert.equal(egg.rate, 10.667);
  assert.deepEqual([sugar.unit, sugar.total, sugar.left, sugar.money], ['kg', 2.5, 2.5, 500]);
  assert.deepEqual(totals, { value: 660, use: 200 });
});
