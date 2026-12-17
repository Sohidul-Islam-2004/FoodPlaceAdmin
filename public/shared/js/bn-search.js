// বাংলা নাম Bangla, Banglish বা ইংরেজিতে খোঁজা
(function (root) {
  const C = { ক: 'k', খ: 'kh', গ: 'g', ঘ: 'gh', ঙ: 'ng', চ: 'ch', ছ: 'ch', জ: 'j', ঝ: 'jh', ঞ: 'n', ট: 't', ঠ: 'th', ড: 'd', ঢ: 'dh', ণ: 'n', ত: 't', থ: 'th', দ: 'd', ধ: 'dh', ন: 'n', প: 'p', ফ: 'f', ব: 'b', ভ: 'bh', ম: 'm', য: 'j', র: 'r', ল: 'l', শ: 's', ষ: 's', স: 's', হ: 'h', ৎ: 't', 'ং': 'ng', 'ঁ': '', 'ঃ': '', '\u09bc': '' };
  const V = { অ: 'o', আ: 'a', ই: 'i', ঈ: 'i', উ: 'u', ঊ: 'u', ঋ: 'ri', এ: 'e', ঐ: 'oi', ও: 'o', ঔ: 'ou', 'া': 'a', 'ি': 'i', 'ী': 'i', 'ু': 'u', 'ূ': 'u', 'ৃ': 'ri', 'ে': 'e', 'ৈ': 'oi', 'ো': 'o', 'ৌ': 'ou', '্': '' };
  // ইংরেজি শব্দ → দোকানের বাংলা নাম
  const ALIAS = { rice: ['চাউল', 'চাল'], oil: ['তেল'], lentil: ['ডাউল', 'ডাল'], sugar: ['চিনি', 'সুগার'], salt: ['লবণ', 'লবন'], onion: ['পেঁয়াজ', 'পিয়াজ'], garlic: ['রসুন'], ginger: ['আদা'], chili: ['মরিচ'], chilli: ['মরিচ'], flour: ['আটা', 'ময়দা'], egg: ['ডিম'], milk: ['দুধ'], potato: ['আলু'], chicken: ['মুরগি', 'মুরগী'], fish: ['মাছ'], beef: ['গরু'], wheat: ['গম'] };

  const clean = s => String(s || '').normalize('NFC').replace(/[\u200c\u200d]/g, '').replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d)).toLowerCase();
  const words = s => clean(s).split(/[^a-z0-9\u0980-\u09ff]+/).filter(Boolean);
  const roman = w => [...w.replace(/য\u09bc/g, 'y').replace(/[ডঢ]\u09bc/g, 'r')].map(ch => C[ch] ?? V[ch] ?? ch).join('');
  const fold = w => roman(w)
    .replace(/city/g, 'siti').replace(/nch|nk/g, 'ngk').replace(/ngk/g, 'nk')
    .replace(/a[uw](?=l)/g, 'a').replace(/ee/g, 'i').replace(/oo|ou/g, 'u').replace(/y$/, 'i')
    .replace(/chh|ch/g, 'C').replace(/sh/g, 's').replace(/ph/g, 'f').replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k')
    .replace(/q/g, 'k').replace(/z/g, 'j').replace(/[vw](?=[aeiou])/g, 'b').replace(/([kgjtdbpr])h/g, '$1')
    .replace(/(.)\1+/g, '$1');
  const skeleton = f => f[0] + f.slice(1).replace(/[aeiouyw]/g, '').replace(/(.)\1+/g, '$1');

  function distance(a, b) {
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const row = [i];
      for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = row;
    }
    return prev[b.length];
  }
  // শুরুর স্বরবর্ণ (অ/আ/এ/ও) নানাভাবে লেখা হয়, তাই এক ধরা হয়
  const head = s => s.replace(/^[aeo]/, 'a');

  // কম স্কোর = ভালো মিল; মিল না থাকলে Infinity
  function wordScore(q, w) {
    if (w.startsWith(q)) return 0;
    if ((ALIAS[q] || ALIAS[q.replace(/s$/, '')] || []).some(a => w === a.normalize('NFC'))) return 0;
    if (/[\u0980-\u09ff]/.test(q)) return w.includes(q) ? 1 : Infinity;
    const a = fold(q), b = fold(w);
    if (!a || !b) return Infinity;
    if (b.startsWith(a)) return 1;
    if (!head(skeleton(b)).startsWith(head(skeleton(a)))) return Infinity;
    let best = Infinity;
    for (let n = Math.max(1, a.length - 2); n <= a.length + 2; n++) best = Math.min(best, distance(a, b.slice(0, n)));
    return best <= Math.ceil(a.length / 2) ? 1 + best : Infinity;
  }

  // names-এর কোন কোনটি মিলেছে তার index-এর Set
  function search(query, names) {
    const qs = words(query);
    if (!qs.length) return new Set(names.map((_, i) => i));
    const scores = names.map(name => {
      const ws = words(name);
      if (ws.length > 1) ws.push(ws.join(''));
      return qs.map(q => Math.min(Infinity, ...ws.map(w => wordScore(q, w))));
    });
    // প্রতিটি শব্দে সবচেয়ে ভালো মিলের কাছাকাছি গুলোই থাকবে
    const best = qs.map((_, k) => Math.min(Infinity, ...scores.map(s => s[k])));
    return new Set(scores.flatMap((s, i) => s.every((v, k) => v < Infinity && v <= Math.max(1, best[k])) ? [i] : []));
  }
  root.bnSearch = search;
  if (typeof module !== 'undefined') module.exports = search;
})(typeof window !== 'undefined' ? window : globalThis);
