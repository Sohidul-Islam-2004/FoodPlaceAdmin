/* অল্প সময়ের মেমরি cache: একই তারিখে ফিরলে আবার সার্ভারে যেতে হয় না।
   কিছু সেভ বা বদলালে clear() ডাকা হয়, তাই এই কম্পিউটারের নিজের বদল সঙ্গে সঙ্গে দেখা যায়। */
(function (root) {
  const MAX = 40;
  const store = new Map(); // url -> { at, data }
  let epoch = 0;

  async function get(url, ttl, fetcher, signal) {
    const hit = store.get(url);
    if (hit && Date.now() - hit.at < ttl) return hit.data;
    const started = epoch;
    const data = await fetcher(signal);
    if (started === epoch) { // আনার মাঝখানে কিছু বদলালে পুরোনো উত্তর রাখা হয় না
      store.delete(url);
      store.set(url, { at: Date.now(), data });
      if (store.size > MAX) store.delete(store.keys().next().value);
    }
    return data;
  }
  function clear() { epoch++; store.clear(); }

  const cache = Object.freeze({ get, clear });
  if (typeof module === 'object' && module.exports) module.exports = cache;
  else root.FPCache = cache;
})(this);
