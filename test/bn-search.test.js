const test = require('node:test');
const assert = require('node:assert');
const search = require('../public/shared/js/bn-search');

const names = ['কাটারীর চাউল', 'মিনিকেট চাউল', 'বাশমতি চাউল', 'চিনিগুড়া চাউল', 'মোটা চাউল', 'মুগ ডাউল', 'মুশরি ডাউল', 'চনার ডাউল', 'খেসারির ডাউল', 'মাসকলাই ডাউল', 'এংকর ডাউল', 'হালিমের গম', 'সয়াবিন তেল', 'সরিষার তেল', 'সিটি তেল', 'ঘি', 'ডালডা', 'চিনি', 'সিটি সুগার', 'গোল্ডি সুগার'];
const find = q => [...search(q, names)].map(i => names[i]);

test('Banglish, English and Bangla queries find the item', () => {
  const cases = { katari: 'কাটারীর চাউল', miniket: 'মিনিকেট চাউল', basmati: 'বাশমতি চাউল', chinigura: 'চিনিগুড়া চাউল', 'mota chal': 'মোটা চাউল', 'mug dal': 'মুগ ডাউল', mosur: 'মুশরি ডাউল', musuri: 'মুশরি ডাউল', chonar: 'চনার ডাউল', khesari: 'খেসারির ডাউল', mashkolai: 'মাসকলাই ডাউল', anchor: 'এংকর ডাউল', 'halim gom': 'হালিমের গম', soyabean: 'সয়াবিন তেল', sorisha: 'সরিষার তেল', 'city oil': 'সিটি তেল', ghee: 'ঘি', dalda: 'ডালডা', chini: 'চিনি', goldy: 'গোল্ডি সুগার', 'মুগ': 'মুগ ডাউল' };
  for (const [q, want] of Object.entries(cases)) assert.ok(find(q).includes(want), `${q}: ${find(q)}`);
});
test('results stay narrow', () => {
  assert.strictEqual(find('chal').filter(n => n.includes('চাউল')).length, 5);
  assert.deepStrictEqual(find('miniket'), ['মিনিকেট চাউল']);
  assert.deepStrictEqual(find('ghee'), ['ঘি']);
  assert.deepStrictEqual(find('xyz'), []);
});
