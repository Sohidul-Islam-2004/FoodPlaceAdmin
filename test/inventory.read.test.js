const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const inventory = require('../src/modules/inventory/inventory');

test('inventory read preserves FIFO history, current values, and items without history', async () => {
  const Inventory = mongoose.models.Inventory;
  const Item = mongoose.models.InventoryItem;
  const docs = [
    { date: '2025-01-01', rows: { i1: { p: 10, n: 5, r: 2, l: 12, u: 3 }, i2: { p: 4, n: 1, r: 5, l: 5 } } },
    { date: '2025-01-02', rows: { i1: { p: 12, n: 4, r: 3, l: 13, u: 3 } } },
    { date: '2025-01-03', rows: { i1: { p: 13, n: 7, r: 4 }, i2: { p: 5, n: 2, l: 6, r: 3 }, i3: { p: 8, n: 1, r: 6 } } }
  ];
  const itemList = [
    { id: 1, name: 'Rice' },
    { id: 2, name: 'Oil' },
    { id: 3, name: 'Eggs' },
    { id: 4, name: 'Spice' }
  ];

  Inventory.collection.deleteMany = async () => ({ deletedCount: 0 });
  Inventory.find = filter => {
    assert.deepEqual(filter, { section: 'bkitchen', date: { $lte: '2025-01-03' } });
    return {
      select(fields) { assert.equal(fields, 'date rows'); return this; },
      sort(field) { assert.equal(field, 'date'); return this; },
      lean: async () => docs
    };
  };
  Item.deleteMany = async () => ({ deletedCount: 0 });
  Item.find = filter => {
    assert.deepEqual(filter, { section: 'bkitchen' });
    return { sort() { return this; }, lean: async () => itemList };
  };

  const result = await inventory.read('2025-01-03', 'bkitchen');
  assert.deepEqual(result.rows, [
    { id: 1, name: 'Rice', no: 1, history: true, p: 13, n: 7, l: null, r: 4, f: [{ q: 4, r: 2 }, { q: 5, r: 2 }, { q: 4, r: 3 }] },
    { id: 2, name: 'Oil', no: 2, history: true, p: 5, n: 2, l: 6, r: 3, f: [{ q: 4, r: 5 }, { q: 1, r: 5 }] },
    { id: 3, name: 'Eggs', no: 3, history: false, p: 8, n: 1, l: null, r: 6, f: [] },
    { id: 4, name: 'Spice', no: 4, history: false, p: null, n: null, l: null, r: 0, f: [] }
  ]);
});
