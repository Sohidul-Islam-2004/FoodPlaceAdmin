const test = require('node:test');
const assert = require('node:assert');
const { sheetTotals } = require('../src/modules/manager/dailyHisab.service');

// 19/12/2026-এর Excel শিটের যোগফল
test('সমাপনী হিসাব Excel-এর সাথে মেলে', () => {
  const r = (label, amount) => ({ label, amount });
  const t = sheetTotals({
    other: [r('পার্টি সেল', 259430)],
    foundation: [r('স্টাফ বেতন', 27500), r('দৈনিক দোকান ভাড়া', 16000), r('মহিলা দৈনিক বেতন - ২ জন', 800), r('অন্যান্য', 12400)],
    running: [r('রানিং', 17180)], party: [r('পার্টি', 145980)], purchase: [r('ক্রয়', 3910)],
    staffCost: [r('অগ্রিম', 10000)], due: [r('বাকি', 100)], less: [r('বাদ', 106660)]
  });
  assert.equal(t.balance, 35660);
  assert.equal(t.management, 29900);
  assert.equal(t.todayDeposit, 65560);
  assert.equal(t.bankDeposit, 65460);
  assert.equal(t.remain, 104780);
  assert.equal(t.partyCost + t.running + t.shopRent + t.staffCost + t.purchase + t.management + t.balance, t.totalSell);
});
