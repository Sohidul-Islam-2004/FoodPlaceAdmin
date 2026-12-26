// মেনু সার্চ: কোড, বাংলা, বাংলিশ, ইংরেজি, সমার্থক শব্দ, আদ্যক্ষর, ভুল বানান ও সাইজ
(function (root) {
  const C = { ক: 'k', খ: 'kh', গ: 'g', ঘ: 'gh', ঙ: 'ng', চ: 'ch', ছ: 'ch', জ: 'j', ঝ: 'jh', ঞ: 'n', ট: 't', ঠ: 'th', ড: 'd', ঢ: 'dh', ণ: 'n', ত: 't', থ: 'th', দ: 'd', ধ: 'dh', ন: 'n', প: 'p', ফ: 'f', ব: 'b', ভ: 'bh', ম: 'm', য: 'j', র: 'r', ল: 'l', শ: 's', ষ: 's', স: 's', হ: 'h', ৎ: 't', 'ং': 'ng', 'ঁ': '', 'ঃ': '', '\u09bc': '' };
  const V = { অ: 'o', আ: 'a', ই: 'i', ঈ: 'i', উ: 'u', ঊ: 'u', ঋ: 'ri', এ: 'e', ঐ: 'oi', ও: 'o', ঔ: 'ou', 'া': 'a', 'ি': 'i', 'ী': 'i', 'ু': 'u', 'ূ': 'u', 'ৃ': 'ri', 'ে': 'e', 'ৈ': 'oi', 'ো': 'o', 'ৌ': 'ou', '্': '' };
  const clean = s => String(s || '').replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d)).normalize('NFC').replace(/[\u200c\u200d]/g, '').toLowerCase().trim();
  const split = s => clean(s).split(/[^a-z0-9\u0980-\u09ff]+/).filter(Boolean);
  const fold = w => [...w.replace(/য\u09bc/g, 'y').replace(/[ডঢ]\u09bc/g, 'r')].map(c => C[c] ?? V[c] ?? c).join('')
    .replace(/ee|ea/g, 'i').replace(/oo|ou/g, 'u').replace(/y$/, 'i').replace(/chh|ch/g, 'C').replace(/sh/g, 's').replace(/ph/g, 'f')
    .replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k').replace(/q/g, 'k').replace(/z/g, 'j').replace(/[vw](?=[aeiou])/g, 'b')
    .replace(/([kgjtdbpr])h/g, '$1').replace(/(.)\1+/g, '$1');
  // স্বরবর্ণ বাদ দিয়ে শুধু ব্যঞ্জন: porota = পরোটা
  const bones = f => f.replace(/^[aeiou]/, 'a').replace(/(?!^)[aeiouyw]/g, '').replace(/(.)\1+/g, '$1');

  // পাশাপাশি অক্ষর উল্টে গেলেও (chikcen) একটি ভুল ধরা হয়
  function distance(a, b) {
    const d = [Array.from({ length: b.length + 1 }, (_, j) => j)];
    for (let i = 1; i <= a.length; i++) {
      d[i] = [i];
      for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[a.length][b.length];
  }
  const word = w => { const f = fold(w); return { w, f, b: bones(f) }; };
  const token = (t, aliases) => ({ ...word(t), al: (aliases && aliases.get(t)) || [] });

  // কম স্কোর = ভালো মিল
  function score(q, x) {
    if (x.w === q.w) return 0;
    if (x.w.startsWith(q.w)) return 1;
    if ((q.al || []).some(a => a !== q.w && (x.w === a || (a.length > 2 && x.w.startsWith(a))))) return 1.5;
    if (q.f.length < 2) return Infinity;
    if (x.f === q.f) return 1.5;
    if (x.f.startsWith(q.f)) return 2;
    if (q.b.length > 1 && x.b === q.b) return 2.5;
    if (q.b.length > 1 && x.b.startsWith(q.b)) return 3.5;
    if (q.f.length >= 3 && x.f.includes(q.f)) return 4;
    if (q.f.length >= 4 && x.f[0] === q.f[0]) {
      const max = q.f.length >= 7 ? 2 : 1;
      let best = Infinity;
      for (let n = q.f.length - 1; n <= q.f.length + 1; n++) best = Math.min(best, distance(q.f, x.f.slice(0, n)));
      if (best <= max) return 5 + best;
    }
    return Infinity;
  }

  const cache = new WeakMap();
  function meta(m) {
    const sig = [m.code, m.name, m.nameEn, m.category, m.note].join('|');
    let x = cache.get(m);
    if (x && x.sig === sig) return x;
    const bn = split(m.name), en = split(m.nameEn);
    const joined = [bn, en].filter(l => l.length > 1).map(l => word(l.join('')));
    x = {
      sig, code: clean(m.code).replace(/[\s-]/g, ''), names: [clean(m.name), clean(m.nameEn)],
      own: [...bn, ...en].map(word).concat(joined), extra: split(`${m.category || ''} ${m.note || ''}`).map(word),
      initials: [bn, en].filter(l => l.length > 1).map(l => l.map(w => w[0]).join(''))
    };
    cache.set(m, x);
    return x;
  }

  // ফেরত: { exact, list: [[item, index, variantIndex?]] }
  function search(items, raw, { aliases, inSection = () => true, compare = () => 0 } = {}) {
    const q = clean(raw);
    if (!q) return null;
    const code = q.replace(/[\s-]/g, ''), codeLike = /^[a-z]{0,2}\d+$/.test(code) || /^[a-z]$/.test(code);
    const tokens = split(q).map(t => token(t, aliases)), whole = tokens.length > 1 ? word(tokens.map(t => t.w).join('')) : null;
    let found = [], exact = false;
    items.forEach((m, i) => {
      const x = meta(m), penalty = inSection(m) ? 0 : 0.6;
      const add = (s, j) => found.push({ m, i, j, s: s + penalty });
      if (x.code && (x.code === code || (codeLike && x.code.startsWith(code)))) {
        if (x.code === code && !penalty) exact = true;
        return add(x.code === code ? -2 : -1);
      }
      if (x.names.some(n => n && n === q)) return add(-0.5);
      if (x.names.some(n => n.startsWith(q))) return add(0.5);
      let total = 0, size, own = 0;
      for (const t of tokens) {
        let s = Math.min(Infinity, ...x.own.map(w => score(t, w)));
        if (s < Infinity) own++;
        else s = 3 + Math.min(Infinity, ...x.extra.map(w => score(t, w)));
        if (s === Infinity && m.variants.length > 1) {
          const j = m.variants.findIndex(v => split(v.label).map(word).some(w => score(t, w) <= 2));
          if (j >= 0) { size = j; s = 0.5; }
        }
        total += s;
      }
      let s = total / tokens.length;
      if (whole) s = Math.min(s, ...x.own.map(w => score(whole, w)));
      if (tokens.length === 1 && q.length > 1 && x.initials.some(a => a.startsWith(q))) s = Math.min(s, 3);
      if (s < Infinity && (own || size === undefined)) add(s, size);
    });
    // এক অক্ষরে কোড মিললে শুধু কোড; ভালো মিল থাকলে দূরের আন্দাজ বাদ
    if (/^[a-z]$/.test(code) && found.some(r => r.s < 0)) found = found.filter(r => r.s < 0);
    const best = Math.min(...found.map(r => r.s));
    found = found.filter(r => r.s <= Math.max(best, 0) + 3.5);
    found.sort((a, b) => a.s - b.s || compare(a.m, b.m));
    return { exact, list: found.map(r => [r.m, r.i, r.j]) };
  }

  // লেখার কোন শব্দগুলো মিলেছে তা <mark> করে দেয়
  function mark(raw, text, escape, aliases) {
    const tokens = split(raw).map(t => token(t, aliases));
    return String(text || '').split(/([^a-zA-Z0-9\u0980-\u09ff\u200c\u200d]+)/).map(part => {
      const w = word(clean(part));
      return w.w && tokens.some(t => score(t, w) < 5) ? `<mark>${escape(part)}</mark>` : escape(part);
    }).join('');
  }

  const api = { search, mark };
  root.FPMenuSearch = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
