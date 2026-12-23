(function (root) {
  const rules = [
    ['C', /(বিরিয়ান|বিরিয়ান|biryani|biriyani|কাচ্চি|তেহারি|পোলাও)/],
    ['E', /(জুস|juice|শরবত)/],
    ['D', /(বিকেল|সন্ধ্যা|রাত|evening|dinner|night)/],
    ['A', /(সকাল|morning|breakfast|নাস্তা)/],
    ['B', /(দুপুর|মধ্যাহ্ন|lunch|noon)/]
  ];

  function letterFor(category) {
    const text = String(category || '').normalize('NFC').replace(/[\s\u200c\u200d]+/g, '').toLowerCase();
    const match = rules.find(([, pattern]) => pattern.test(text));
    return match ? match[0] : '';
  }

  function nextCode(category, items) {
    const letter = letterFor(category);
    if (!letter) return '';
    const numbers = (items || [])
      .filter(item => letterFor(item.category) === letter)
      .map(item => /^([A-Z]+)(\d+)$/i.exec(String(item.code || '').trim()))
      .filter(match => match && match[1].toUpperCase() === letter)
      .map(match => Number(match[2]));
    return letter + (Math.max(0, ...numbers) + 1);
  }

  const api = { letterFor, nextCode };
  root.FPBanglaMenuCodes = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
