const test = require('node:test');
const assert = require('node:assert/strict');
const { letterFor, nextCode } = require('../public/shared/js/bangla-menu-codes');

test('Bangla category names map to the printed A–E menu groups', () => {
  const items = [
    { category: 'সকালের নাস্তা', code: 'A1' },
    { category: 'সকালের নাস্তা', code: 'A2' },
    { category: 'দুপুরের খাবার', code: 'B1' },
    { category: 'বিরিয়ানী আইটেম', code: 'C1' },
    { category: 'বিকেল ও রাতের খাবার', code: 'D1' },
    { category: 'জুস কর্ণার', code: 'E1' },
    { category: 'চাইনিজ খাবার', code: 'X1' }
  ];

  assert.equal(letterFor('বিকেলের নাস্তা'), 'D');
  assert.equal(letterFor('বিরিয়ানী আইটেম'), 'C');
  assert.equal(nextCode('সকালের নাস্তা', items), 'A3');
  assert.equal(nextCode('বিরিয়ানী আইটেম', items), 'C2');
  assert.equal(nextCode('চাইনিজ খাবার', items), '');
});
