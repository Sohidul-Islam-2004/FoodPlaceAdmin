/* ছোট QR কোড জেনারেটর (অফলাইনে চলে; বাইরের লাইব্রেরি লাগে না)
 * ব্যবহার: const m = makeQR('EMP-001');  // m[সারি][কলাম] = true হলে কালো ঘর
 * সীমা: ৮৪ বাইট পর্যন্ত লেখা (ভার্সন ১–৫, ত্রুটি-সংশোধন স্তর M) */
(function (root) {
  // [মোট কোডওয়ার্ড, প্রতি ব্লকে EC কোডওয়ার্ড, ব্লক সংখ্যা]
  const VERS = [null, [26, 10, 1], [44, 16, 1], [70, 26, 1], [100, 18, 2], [134, 24, 2]];
  const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30]];

  const EXP = new Array(512), LOG = new Array(256);
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

  function rsGen(n) {
    let g = [1];
    for (let i = 0; i < n; i++) {
      const next = new Array(g.length + 1).fill(0);
      g.forEach((c, j) => { next[j] ^= c; next[j + 1] ^= mul(c, EXP[i]); });
      g = next;
    }
    return g;
  }
  function rsRem(data, n) {
    const g = rsGen(n), r = new Array(n).fill(0);
    data.forEach(b => {
      const f = b ^ r.shift(); r.push(0);
      if (f) for (let i = 0; i < n; i++) r[i] ^= mul(g[i + 1], f);
    });
    return r;
  }

  function utf8(str) { return Array.from(new TextEncoder().encode(str)); }

  function makeQR(text) {
    const bytes = utf8(String(text));
    let ver = 0;
    for (let v = 1; v <= 5; v++) {
      const [total, ec, blocks] = VERS[v];
      if (bytes.length <= total - ec * blocks - 2) { ver = v; break; }
    }
    if (!ver) throw new Error('QR-এর লেখা বেশি বড়');
    const [total, ecLen, nBlocks] = VERS[ver], dataLen = total - ecLen * nBlocks, size = ver * 4 + 17;

    // ডেটা বিট: মোড 0100 + দৈর্ঘ্য (৮ বিট) + বাইটগুলো
    const bits = [];
    const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    put(4, 4); put(bytes.length, 8); bytes.forEach(b => put(b, 8));
    put(0, Math.min(4, dataLen * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let p = 0xEC; data.length < dataLen; p ^= 0xEC ^ 0x11) data.push(p);

    // ব্লকে ভাগ করে EC যোগ ও ইন্টারলিভ
    const per = dataLen / nBlocks, dBlocks = [], eBlocks = [];
    for (let b = 0; b < nBlocks; b++) { const d = data.slice(b * per, (b + 1) * per); dBlocks.push(d); eBlocks.push(rsRem(d, ecLen)); }
    const out = [];
    for (let i = 0; i < per; i++) dBlocks.forEach(d => out.push(d[i]));
    for (let i = 0; i < ecLen; i++) eBlocks.forEach(e => out.push(e[i]));
    const stream = [];
    out.forEach(b => put2(stream, b));
    function put2(arr, v) { for (let i = 7; i >= 0; i--) arr.push((v >>> i) & 1); }

    const mod = Array.from({ length: size }, () => new Array(size).fill(false));
    const fn = Array.from({ length: size }, () => new Array(size).fill(false));
    const setFn = (x, y, dark) => { mod[y][x] = dark; fn[y][x] = true; };

    // টাইমিং
    for (let i = 0; i < size; i++) { setFn(6, i, i % 2 === 0); setFn(i, 6, i % 2 === 0); }
    // ফাইন্ডার + সেপারেটর
    const finder = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const d = Math.max(Math.abs(dx), Math.abs(dy)); setFn(x, y, d !== 2 && d !== 4);
      }
    };
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    // অ্যালাইনমেন্ট
    const ap = ALIGN[ver];
    ap.forEach((ay, i) => ap.forEach((ax, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === ap.length - 1) || (i === ap.length - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setFn(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));

    const drawFormat = mask => {
      const d = (0 << 3) | mask; let rem = d; // EC স্তর M = 00
      for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const f = ((d << 10) | rem) ^ 0x5412, bit = i => ((f >>> i) & 1) === 1;
      for (let i = 0; i <= 5; i++) setFn(8, i, bit(i));
      setFn(8, 7, bit(6)); setFn(8, 8, bit(7)); setFn(7, 8, bit(8));
      for (let i = 9; i < 15; i++) setFn(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) setFn(size - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i++) setFn(8, size - 15 + i, bit(i));
      setFn(8, size - 8, true);
    };
    drawFormat(0); // জায়গা দখল

    // ডেটা বসানো (জিগজ্যাগ)
    let k = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let v = 0; v < size; v++) for (let j = 0; j < 2; j++) {
        const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - v : v;
        if (!fn[y][x]) { mod[y][x] = k < stream.length ? stream[k] === 1 : false; k++; }
      }
    }

    const MASKS = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
      (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0];
    const applyMask = m => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && MASKS[m](x, y)) mod[y][x] = !mod[y][x]; };

    const penalty = () => {
      let p = 0;
      const line = get => {
        let run = 1, prev = get(0);
        for (let i = 1; i < size; i++) { const c = get(i); if (c === prev) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else { run = 1; prev = c; } }
      };
      for (let i = 0; i < size; i++) { line(j => mod[i][j]); line(j => mod[j][i]); }
      for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) { const c = mod[y][x]; if (c === mod[y][x + 1] && c === mod[y + 1][x] && c === mod[y + 1][x + 1]) p += 3; }
      const pat = [true, false, true, true, true, false, true, false, false, false, false], rev = pat.slice().reverse();
      const chk = (get, i0) => { let a = true, b = true; for (let t = 0; t < 11; t++) { const c = get(i0 + t); if (c !== pat[t]) a = false; if (c !== rev[t]) b = false; } return a || b; };
      for (let i = 0; i < size; i++) for (let j = 0; j <= size - 11; j++) { if (chk(t => mod[i][t], j)) p += 40; if (chk(t => mod[t][i], j)) p += 40; }
      let dark = 0; mod.forEach(r => r.forEach(c => { if (c) dark++; }));
      p += Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
      return p;
    };

    let best = 0, bestP = Infinity;
    for (let m = 0; m < 8; m++) { applyMask(m); drawFormat(m); const p = penalty(); if (p < bestP) { bestP = p; best = m; } applyMask(m); }
    applyMask(best); drawFormat(best);
    return mod;
  }

  // SVG স্ট্রিং (শান্ত অঞ্চল ছাড়া; ব্যবহারকারী নিজে প্যাডিং দেবে)
  function qrSvg(text, color) {
    const m = makeQR(text), n = m.length; let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) d += `M${x} ${y}h1v1h-1z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><path d="${d}" fill="${color || '#000'}"/></svg>`;
  }

  root.makeQR = makeQR; root.qrSvg = qrSvg;
  if (typeof module !== 'undefined' && module.exports) module.exports = { makeQR, qrSvg };
})(typeof window !== 'undefined' ? window : globalThis);
