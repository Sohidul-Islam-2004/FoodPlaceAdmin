const test = require('node:test');
const assert = require('node:assert');
const Module = require('module');
const load = Module._load;
Module._load = function (name, ...rest) { return name === 'mongoose' ? {} : load.call(this, name, ...rest); };
const { applyAdvanceDelta, withAdvances } = require('../src/modules/manager/dailyHisab.service');
Module._load = load;

test('অগ্রিম বাড়লে আজকের তারিখে যোগ হয়, কমলে নতুন এন্ট্রি থেকে কাটে', () => {
  let log = applyAdvanceDelta([], 500, '2026-12-27');
  log = applyAdvanceDelta(log, 300, '2026-12-28');
  log = applyAdvanceDelta(log, 200, '2026-12-28');
  assert.deepStrictEqual(log, [{ date: '2026-12-27', amount: 500 }, { date: '2026-12-28', amount: 500 }]);
  assert.deepStrictEqual(applyAdvanceDelta(log, -700, '2026-12-28'), [{ date: '2026-12-27', amount: 300 }]);
  assert.deepStrictEqual(applyAdvanceDelta(log, -1000, '2026-12-28'), []);
});

test('অগ্রিমের সারি স্টাফ খরচে বসে, বারবার আনলেও দুবার হয় না', () => {
  const sheet = { staffCost: [{ label: 'চা', amount: 50, source: '' }] };
  const list = [{ label: 'করিম (রাঁধুনি)', amount: 500 }];
  const once = withAdvances(sheet, list);
  assert.deepStrictEqual(withAdvances(once, list), once);
  assert.deepStrictEqual(once.staffCost.map(r => r.label), ['করিম (রাঁধুনি)', 'চা']);
  assert.deepStrictEqual(withAdvances(once, []).staffCost, sheet.staffCost);
});
