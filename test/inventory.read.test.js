const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const inventory = require('../src/modules/inventory/inventory');
const main = require('../src/modules/inventory/mainstock');

test('inventory read groups stock history per item and keeps items without history', async () => {
  const Link = mongoose.models.InventoryLink;
  const Stock = mongoose.models.CategoryStock;
  const Meta = mongoose.models.InventoryMeta;
  const { MItem } = main;
  const original = {
    metaExists: Meta.exists,
    linkFind: Link.find,
    stockFind: Stock.find,
    itemFind: MItem.find
  };
  const links = [
    { section: 'bkitchen', item: 1, ord: 0, name: 'Rice', unit: 'kg' },
    { section: 'bkitchen', item: 2, ord: 1, name: 'Oil', unit: 'pcs' },
    { section: 'bkitchen', item: 3, ord: 2, name: 'Eggs', unit: 'pcs' }
  ];
  const records = [
    { section: 'bkitchen', item: 1, date: '2025-01-01', added: 10, left: 7, rate: 2 },
    { section: 'bkitchen', item: 1, date: '2025-01-02', added: 4, left: 8, rate: 3 },
    { section: 'bkitchen', item: 2, date: '2025-01-02', added: 5, left: 5, rate: 4 }
  ];
  Meta.exists = async () => true;
  // দ্বিতীয় স্ট্যান্ডে ডিমের দর দেওয়া আছে: প্রথম স্ট্যান্ডেও সেটাই দেখাবে
  const otherLink = { section: 'tea', item: 9, ord: 0, name: 'Eggs', unit: 'pcs' };
  const otherRecord = { section: 'tea', item: 9, date: '2025-01-02', rate: 10 };
  Link.find = filter => (filter.section
    ? { sort: () => ({ lean: async () => links }) }
    : { lean: async () => [...links, otherLink] });
  Stock.find = filter => ({ sort: () => ({ lean: async () => (filter.section ? records : [...records, otherRecord]) }) });
  MItem.find = () => ({ lean: async () => [] });

  try {
    const result = await inventory.read('2025-01-02', 'bkitchen');
    assert.deepEqual(result.rows, [
      { id: 1, no: 1, group: 'grocery', name: 'Rice', unit: 'kg', unitLabel: 'কেজি', prev: 7, added: 4, total: 11, left: 8, used: 3, rate: 3 },
      { id: 2, no: 2, group: 'grocery', name: 'Oil', unit: 'pcs', unitLabel: 'পিস', prev: 0, added: 5, total: 5, left: 5, used: 0, rate: 4 },
      { id: 3, no: 3, group: 'grocery', name: 'Eggs', unit: 'pcs', unitLabel: 'পিস', prev: 0, added: null, total: 0, left: null, used: 0, rate: 10 }
    ]);
  } finally {
    Meta.exists = original.metaExists;
    Link.find = original.linkFind;
    Stock.find = original.stockFind;
    MItem.find = original.itemFind;
  }
});
