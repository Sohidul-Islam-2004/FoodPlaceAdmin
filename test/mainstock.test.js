const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const mainstock = require('../src/modules/inventory/mainstock');

test('future main-stock purchases can be saved', async () => {
  const { MItem, Log } = mainstock;
  const Entry = mongoose.models.MainEntry;
  const original = {
    itemFindOne: MItem.findOne,
    entryFind: Entry.find,
    entryDeleteMany: Entry.deleteMany,
    entryCreate: Entry.create,
    logFind: Log.find
  };
  const purchases = [];
  const query = value => ({ session() { return this; }, lean: async () => value() });
  const startSession = mongoose.startSession;
  mongoose.startSession = async () => ({ withTransaction: async work => work(), endSession: async () => {} });
  MItem.findOne = () => query(() => ({ id: 42, name: 'Rice' }));
  Entry.find = filter => query(() => filter.date
    ? purchases.filter(p => p.item === filter.item && p.date === filter.date)
    : purchases.filter(p => p.item === filter.item));
  Entry.deleteMany = async filter => {
    for (let i = purchases.length - 1; i >= 0; i--)
      if (purchases[i].item === filter.item && purchases[i].date === filter.date) purchases.splice(i, 1);
  };
  Entry.create = async docs => { purchases.push(...docs); return docs; };
  Log.find = () => query(() => []);

  try {
    const tomorrow = new Date(mainstock.today() + 'T00:00:00Z');
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const date = tomorrow.toISOString().slice(0, 10);
    await mainstock.setPurchase(date, { item: 42, qty: 5, rate: 3 });
    assert.deepEqual(purchases, [{ date, item: 42, type: 'in', qty: 5, rate: 3 }]);
  } finally {
    MItem.findOne = original.itemFindOne;
    Entry.find = original.entryFind;
    Entry.deleteMany = original.entryDeleteMany;
    Entry.create = original.entryCreate;
    Log.find = original.logFind;
    mongoose.startSession = startSession;
  }
});

test('main-stock reorder persists a complete unique item sequence', async () => {
  const { MItem } = mainstock;
  const original = { find: MItem.find, bulkWrite: MItem.bulkWrite };
  const items = [{ id: 11 }, { id: 22 }, { id: 33 }];
  let writes;
  MItem.find = () => ({ select: () => ({ lean: async () => items }) });
  MItem.bulkWrite = async operations => { writes = operations; };

  try {
    await mainstock.reorderItems([33, 11, 22]);
    assert.deepEqual(writes.map(op => [op.updateOne.filter.id, op.updateOne.update.$set.sortOrder]), [
      [33, 0], [11, 1], [22, 2]
    ]);
    await assert.rejects(mainstock.reorderItems([11, 11, 22]), /সঠিক নয়/);
    await assert.rejects(mainstock.reorderItems([11, 22]), /তালিকা বদলে গেছে/);
  } finally {
    MItem.find = original.find;
    MItem.bulkWrite = original.bulkWrite;
  }
});

test('main-stock read applies saved order and keeps legacy items ordered by ID', async () => {
  const { MItem, Log } = mainstock;
  const Entry = mongoose.models.MainEntry;
  const original = { itemFind: MItem.find, entryFind: Entry.find, logFind: Log.find };
  const items = [
    { id: 11, name: 'First', sortOrder: 1 },
    { id: 22, name: 'Second', sortOrder: 0 },
    { id: 5, name: 'Legacy' }
  ];
  MItem.find = () => {
    const query = { sort: () => query, lean: async () => items };
    return query;
  };
  Entry.find = () => {
    const query = { sort: () => query, lean: async () => [] };
    return query;
  };
  Log.find = () => ({ lean: async () => [] });

  try {
    const result = await mainstock.read(mainstock.today());
    assert.deepEqual(result.rows.map(row => row.id), [22, 11, 5]);
  } finally {
    MItem.find = original.itemFind;
    Entry.find = original.entryFind;
    Log.find = original.logFind;
  }
});
