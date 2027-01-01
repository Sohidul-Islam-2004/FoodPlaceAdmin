const test = require('node:test');
const assert = require('node:assert');
const cache = require('../public/views/cashier/data-cache');

test('cache: TTL-এর ভেতরে আবার আনে না, clear-এর পরে আনে', async () => {
  let calls = 0;
  const load = async () => ++calls;
  assert.equal(await cache.get('/a', 1000, load), 1);
  assert.equal(await cache.get('/a', 1000, load), 1);
  cache.clear();
  assert.equal(await cache.get('/a', 1000, load), 2);
  assert.equal(await cache.get('/a', 0, load), 3);
});

test('cache: আনার মাঝখানে clear হলে পুরোনো উত্তর জমা হয় না', async () => {
  await cache.get('/b', 1000, async () => { cache.clear(); return 'old'; });
  assert.equal(await cache.get('/b', 1000, async () => 'new'), 'new');
});
