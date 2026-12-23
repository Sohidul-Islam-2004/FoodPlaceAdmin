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
