const test = require('node:test');
const assert = require('node:assert');
const { search } = require('../public/shared/js/menu-search');

const one = [{ label: 'Regular' }];
const M = [
  ['A1', 'পরোটা', 'Paratha'], ['A2', 'রুটি', 'Roti'], ['A3', 'ভাজি', 'Bhaji'], ['A5', 'ডাল+ভাজি', 'Dal + Bhaji'],
  ['A7', 'গরুর নেহারী', 'Beef Nehari'], ['A10', 'মুরগির স্যুপ', 'Chicken Soup'], ['C1', 'চিকেন বিরিয়ানি', 'Chicken Biryani'],
  ['', 'Chicken Fried Rice', ''], ['', 'Beef Pizza', '', [{ label: 'Small' }, { label: 'Large' }]]
].map(([code, name, nameEn, variants = one]) => ({ code, name, nameEn, variants }));
const first = q => search(M, q).list[0]?.[0].name;

test('menu search understands code, Bangla, Banglish, English and typos', () => {
  const cases = { a1: 'পরোটা', 'A-10': 'মুরগির স্যুপ', 'রুটি': 'রুটি', porota: 'পরোটা', paratha: 'পরোটা', vaji: 'ভাজি', 'dal vaji': 'ডাল+ভাজি', 'gorur nehari': 'গরুর নেহারী', biriyani: 'চিকেন বিরিয়ানি', cfr: 'Chicken Fried Rice', friedrice: 'Chicken Fried Rice', chikcen: 'মুরগির স্যুপ' };
  for (const [q, name] of Object.entries(cases)) assert.equal(first(q), name, q);
  assert.equal(search(M, 'pizza large').list[0][2], 1);
  assert.equal(search(M, 'xyzq').list.length, 0);
});
