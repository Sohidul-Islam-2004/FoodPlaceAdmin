const test = require('node:test');
const assert = require('node:assert/strict');
const { analyse, topByMenu } = require('../src/modules/cashier/analysis');

test('sales analysis groups by business day, hour and item', () => {
  const line = (name, qty, price, parcel = false) => ({ name, qty, price, parcel });
  const r = analyse([
    // রাত ২টার বিল আগের ব্যবসার দিনের
    { createdAt: '2026-12-31T02:00:00+06:00', total: 300, actualSell: 290, totalBonus: 10, waiters: ['ক', 'খ'], lines: [line('ভাত', 2, 50), line('মাছ', 1, 200, true)] },
    { createdAt: '2026-12-31T13:00:00+06:00', total: 100, waiters: ['ক'], lines: [line('ভাত', 2, 50)] }
  ], ['2026-12-30', '2026-12-31']);
  assert.deepEqual(r.days.map(d => d.sales), [300, 100]);
  assert.equal(r.hours[13].sales, 100);
  assert.deepEqual([r.totals.sales, r.totals.net, r.totals.qty, r.totals.average], [400, 390, 5, 200]);
  assert.deepEqual(r.items[0], { name: 'ভাত', qty: 4, amount: 200 });

});

test('top lists follow the menu an item belongs to, not the bill section', () => {
  const line = name => ({ name, qty: 1, price: 10 });
  const top = topByMenu(
    [{ section: 'chinese', lines: [line('পরোটা'), line('পানি (1 liter)'), line('সুপ'), line('কাস্টম')] }],
    [{ name: 'পরোটা', category: 'নাস্তা' }, { name: 'পানি', section: 'bangla', variants: [{ label: '1 liter' }, { label: '2 liter' }] }, { name: 'সুপ', section: 'chinese' }],
    [{ name: 'নাস্তা', section: 'bangla' }]
  );
  assert.deepEqual(top.bangla.map(x => x.name).sort(), ['পরোটা', 'পানি (1 liter)'].sort());
  assert.deepEqual(top.chinese.map(x => x.name).sort(), ['সুপ', 'কাস্টম'].sort());
});
