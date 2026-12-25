const test = require('node:test');
const assert = require('node:assert/strict');
const { unitPrice, isMenuItemAvailableInSection } = require('../public/shared/js/calc');

test('cashier uses Chinese prices for Bangla items only on Chinese business bills', () => {
  const tea = { price: 30, chinese_price: 40 };

  assert.equal(unitPrice(tea, 'bangla'), 30);
  assert.equal(unitPrice(tea, 'chinese', 'bangla'), 40);
  assert.equal(unitPrice({ price: 50, chinese_price: 60 }, 'chinese', 'chinese'), 50);
  assert.equal(isMenuItemAvailableInSection('bangla', 'bangla'), true);
  assert.equal(isMenuItemAvailableInSection('bangla', 'chinese'), false);
  assert.equal(isMenuItemAvailableInSection('chinese', 'bangla'), false);
  assert.equal(isMenuItemAvailableInSection('chinese', 'chinese'), true);
});

test('Chinese business pricing falls back to the regular price when no Chinese price is set', () => {
  assert.equal(unitPrice({ price: 30 }, 'chinese'), 30);
});

test('each star adds 5 taka per piece, up to four stars', () => {
  const { bonus } = require('../public/shared/js/calc');
  for (const [special, expected] of [[0, 0], [true, 10], [1, 10], [2, 20], [4, 40], [9, 40]])
    assert.equal(bonus([{ price: 100, qty: 2, special }], 'bangla', 1).starBonus, expected);
});
