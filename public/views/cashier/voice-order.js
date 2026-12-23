/* ==========================================================================
   ভয়েস অর্ডার (ঐচ্ছিক ফিচার) — cashier.js-এর পরে লোড হয়।
   ধাপ: মাইকে বলা → লেখায় রূপান্তর → মেনুর সাথে ফাজি ম্যাচ → প্রিভিউ → ক্যাশিয়ার কনফার্ম করলে তবেই কার্টে যোগ।
   সরাসরি বিলে কিছু বসে না। ভুল হলে প্রিভিউতেই ঠিক করা যায়। ব্রাউজারে SpeechRecognition না থাকলে মাইক বোতাম লুকানো থাকে।
   cashier.js-এর গ্লোবাল: M, SEC, cart, printing, curDraft, secOf, unitPrice, rc, toast, T
   ========================================================================== */
(function () {
  'use strict';

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const LANGS = [['bn-BD', 'বাংলা'], ['en-US', 'English']];
  const ALIAS_KEY = 'fpVoiceAlias';
  const LANG_KEY = 'fpVoiceLang';

  let rec = null, listening = false, rows = [], base = '', langIx = 0, aliases = {}, typingTimer = null;

  try { aliases = JSON.parse(localStorage.getItem(ALIAS_KEY) || '{}') || {}; } catch (_) { aliases = {}; }
  try { const l = localStorage.getItem(LANG_KEY); const k = LANGS.findIndex(x => x[0] === l); if (k >= 0) langIx = k; } catch (_) { }

  /* ---------- সংখ্যা ও শব্দ ---------- */
  const NUM = {
    এক: 1, দুই: 2, দুটো: 2, দুটি: 2, দুটা: 2, দু: 2, তিন: 3, চার: 4, পাঁচ: 5, পাচ: 5, ছয়: 6, সাত: 7, আট: 8, নয়: 9, দশ: 10, এগারো: 11, বারো: 12,
    ek: 1, dui: 2, duto: 2, duti: 2, du: 2, tin: 3, char: 4, panch: 5, pach: 5, choy: 6, chhoy: 6, shat: 7, sat: 7, aat: 8, noy: 9, dosh: 10,
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10
  };
  const QTY_SUFFIX = /(টা|টি|টো|খানা|খানি|পিস|পিচ|ta|ti|pis|pcs|pc|piece|pieces)$/;
  const SEP = new Set(['আর', 'এবং', 'ও', 'আরও', 'আরেকটা', 'and', 'r', 'ar', 'ebong', 'plus', 'then']);
  const FILL = new Set(['দিন', 'দাও', 'দেন', 'দিবেন', 'চাই', 'লাগবে', 'আমাকে', 'আমার', 'অর্ডার', 'please', 'give', 'me', 'want', 'need', 'order', 'din', 'dao', 'den', 'lagbe', 'chai', 'add', 'যোগ', 'করুন', 'করো', 'koro',
    'টা', 'টি', 'টো', 'খানা', 'খানি', 'পিস', 'পিচ', 'ta', 'ti', 'pis', 'pcs', 'pc', 'piece', 'pieces']); // "২ টা", "৩ পিস" — আলাদা শব্দ হলে বাদ

  // সাইজ/ভ্যারিয়েন্টের সমার্থক শব্দ
  const VGROUPS = [
    ['হাফ', 'আধা', 'half', 'haf'],
    ['ফুল', 'পূর্ণ', 'full', 'ful'],
    ['ছোট', 'স্মল', 'small', 'choto', 'chhoto'],
    ['মাঝারি', 'মিডিয়াম', 'medium', 'regular', 'রেগুলার', 'mid'],
    ['বড়', 'লার্জ', 'large', 'boro', 'big']
  ];

  const toEn = s => String(s).replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d));

  function qtyOf(t) {
    if (/^\d{1,3}$/.test(t)) { const n = +t; return n > 0 ? n : 0; }
    if (NUM[t]) return NUM[t];
    const m = QTY_SUFFIX.exec(t);
    if (m) {
      const b = t.slice(0, m.index);
      if (/^\d{1,3}$/.test(b) && +b > 0) return +b;
      if (NUM[b]) return NUM[b];
    }
    return 0;
  }

  // বাংলা বানানের ছোটখাটো পার্থক্য সমান করা (ই/ঈ, উ/ঊ, শ/ষ/স, ণ/ন…)
  function fold(s) {
    return String(s).toLowerCase().normalize('NFC')
      .replace(/[\u200c\u200d\u09bc\u0981]/g, '')
      .replace(/[ীঈ]/g, 'ি').replace(/[ূঊ]/g, 'ু').replace(/[শষ]/g, 'স').replace(/ণ/g, 'ন')
      .replace(/[^\p{L}\p{M}\p{N}]/gu, '');
  }
  const wordsOf = s => (toEn(String(s || '').toLowerCase()).normalize('NFC').match(/[\p{L}\p{M}\p{N}]+/gu) || []).map(fold).filter(Boolean);

  function lev(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[b.length];
  }
  const sim = (a, b) => { const L = Math.max(a.length, b.length); return L ? 1 - lev(a, b) / L : 0; };

  /* ---------- উচ্চারণ-ভিত্তিক কী: বাংলা ও Banglish/English একই "শব্দ-ছাঁচে" আনা ----------
     যেমন বার্গার / বারগার / burger / borgar সবই "bargar"-এর কাছাকাছি হয়। স্বরবর্ণ মোটা করে এক ধরনে আনা হয়, ব্যঞ্জন সুনির্দিষ্ট থাকে। */
  const BN_MAP = {
    'ক': 'k', 'খ': 'k', 'গ': 'g', 'ঘ': 'g', 'ঙ': 'n', 'চ': 'C', 'ছ': 'C', 'জ': 'j', 'ঝ': 'j', 'ঞ': 'n',
    'ট': 't', 'ঠ': 't', 'ড': 'd', 'ঢ': 'd', 'ণ': 'n', 'ত': 't', 'থ': 't', 'দ': 'd', 'ধ': 'd', 'ন': 'n',
    'প': 'p', 'ফ': 'f', 'ব': 'b', 'ভ': 'b', 'ম': 'm', 'য': 'j', 'র': 'r', 'ল': 'l', 'শ': 's', 'ষ': 's',
    'স': 's', 'হ': 'h', 'ৎ': 't', 'ং': 'n', 'ঃ': 'h'
  };
  const BN_VOWELS = 'ািীুূৃেৈোৌঅআইঈউঊঋএঐওঔ';
  const phonCache = new Map();
  function phon(src) {
    const key = String(src || '');
    if (phonCache.has(key)) return phonCache.get(key);
    let t = toEn(key.toLowerCase()).normalize('NFC').replace(/[\u200c\u200d\u0981]/g, '')
      .replace(/য\u09bc/g, 'a').replace(/[ডঢ]\u09bc/g, 'r')
      .replace(/ch/g, 'C').replace(/sh/g, 's').replace(/ph/g, 'f').replace(/[tdbgk]h/g, m => m[0])
      .replace(/ck/g, 'k').replace(/x/g, 'ks');
    let out = '';
    for (const ch of t) {
      if (BN_MAP[ch]) out += BN_MAP[ch];
      else if (BN_VOWELS.includes(ch)) out += 'a';
      else if (/[aeiouyw]/.test(ch)) out += 'a';
      else if (ch === 'c' || ch === 'q') out += 'k';
      else if (ch === 'z') out += 'j';
      else if (ch === 'v') out += 'b';
      else if (/[a-zC]/.test(ch)) out += ch;
      // বাকি সব (হসন্ত, স্পেস, চিহ্ন, অন্য লিপি) বাদ
    }
    out = out.replace(/a+/g, 'a').replace(/([^a])\1+/g, '$1');
    if (out.length > 2) out = out.replace(/a$/, '');
    phonCache.set(key, out);
    return out;
  }
  const rawWords = s => (toEn(String(s || '').toLowerCase()).normalize('NFC').match(/[\p{L}\p{M}\p{N}]+/gu) || []);

  /* ---------- বাক্য → [{ words, qty }] ---------- */
  function segment(text) {
    const toks = toEn(String(text || '').toLowerCase()).normalize('NFC').match(/[\p{L}\p{M}\p{N}]+/gu) || [];
    const segs = [];
    let cur = { w: [], q: 0 };
    const push = () => { if (cur.w.length) segs.push(cur); cur = { w: [], q: 0 }; };
    for (const t of toks) {
      const q = qtyOf(t);
      if (q) {
        if (cur.w.length && !cur.q) { cur.q = q; push(); }       // "বার্গার ২" — সংখ্যা পরে
        else { push(); cur.q = q; }                               // "২ বার্গার" — সংখ্যা আগে
        continue;
      }
      if (SEP.has(t)) { push(); continue; }
      if (FILL.has(t)) continue;
      cur.w.push(t);
    }
    push();
    return segs.map(s => ({ words: s.w, qty: s.q || 1 }));
  }

  /* ---------- মেনু ম্যাচ ---------- */
  // pw = ফোল্ড করা শব্দ (বানান-ভিত্তিক তুলনা), rw = কাঁচা শব্দ (উচ্চারণ-ভিত্তিক তুলনা)
  function scoreItem(pw, rw, m) {
    if (!pw.length) return 0;
    const pj = pw.join('');
    const pph = rw.map(phon).filter(Boolean), ppj = pph.join('');
    let best = 0;
    for (const cand of [m.name, m.nameEn]) {
      if (!cand) continue;
      const cw = wordsOf(cand), cj = cw.join('');
      if (!cj) continue;
      // ১) বানান-ভিত্তিক
      let s = sim(pj, cj);
      if (pj.length >= 3 && cj.length >= 3 && (cj.includes(pj) || pj.includes(cj))) {
        s = Math.max(s, 0.6 + 0.4 * Math.min(pj.length, cj.length) / Math.max(pj.length, cj.length));
      }
      const pAvg = pw.reduce((a, w) => a + Math.max(...cw.map(c => sim(w, c))), 0) / pw.length;
      const cAvg = cw.reduce((a, c) => a + Math.max(...pw.map(w => sim(w, c))), 0) / cw.length;
      s = Math.max(s, 0.7 * pAvg + 0.3 * cAvg);
      // ২) উচ্চারণ-ভিত্তিক (বাংলা ↔ Banglish ↔ English)
      const cph = rawWords(cand).map(phon).filter(Boolean), cpj = cph.join('');
      if (ppj.length >= 2 && cpj.length >= 2) {
        const w1 = sim(ppj, cpj);
        const a1 = pph.reduce((a, w) => a + Math.max(...cph.map(c => sim(w, c))), 0) / pph.length;
        const a2 = cph.reduce((a, c) => a + Math.max(...pph.map(w => sim(w, c))), 0) / cph.length;
        s = Math.max(s, 0.94 * Math.max(w1, 0.7 * a1 + 0.3 * a2));
      }
      if (s > best) best = s;
    }
    return best;
  }

  function variantGroup(words) {
    for (const w of words) {
      const g = VGROUPS.find(gr => gr.some(a => fold(a) === w));
      if (g) return g;
    }
    return null;
  }
  function pickVariant(m, group) {
    const vs = m.variants || [];
    if (vs.length === 1) return 0;
    if (!group) return -1;
    const keys = group.map(fold);
    const j = vs.findIndex(v => { const l = fold(v.label || ''); return l && keys.some(k => l.includes(k) || k.includes(l)); });
    return j;
  }

  function matchSegment(seg) {
    const raw = seg.words, fw = raw.map(fold);
    const group = variantGroup(fw);
    const gKeys = group ? new Set(group.map(fold)) : null;
    let idx = fw.map((_, i) => i).filter(i => !gKeys || !gKeys.has(fw[i]));
    if (!idx.length) idx = fw.map((_, i) => i);
    const pw = idx.map(i => fw[i]), rw = idx.map(i => raw[i]);
    const phrase = raw.join(' ');
    const key = pw.join(''), pkey = phon(rw.join(' '));

    const scored = M.map((m, i) => ({ i, s: scoreItem(pw, rw, m) * (secOf(m) === SEC ? 1 : 0.9) }))
      .filter(x => x.s > 0.35).sort((a, b) => b.s - a.s).slice(0, 6);

    // আগে ক্যাশিয়ারের ঠিক করা ম্যাপিং (বানান বা উচ্চারণ মিললে)
    const learnedId = aliases[key] || (pkey.length >= 3 ? aliases['p:' + pkey] : '');
    const learned = learnedId ? M.findIndex(m => m._id === learnedId) : -1;
    if (learned >= 0) {
      const at = scored.findIndex(x => x.i === learned);
      if (at >= 0) scored.splice(at, 1);
      scored.unshift({ i: learned, s: 1 });
    }

    const top = scored[0], second = scored[1];
    let mi = -1, status = 'none';
    if (top && top.s >= 0.5) {
      mi = top.i;
      status = top.s >= 0.78 && !(second && top.s - second.s < 0.04 && top.s < 0.95) ? 'ok' : 'check';
    }
    return {
      phrase, key, pkey, qty: seg.qty, cands: scored.map(x => x.i), mi, status, score: top ? top.s : 0,
      group, vj: mi >= 0 ? pickVariant(M[mi], group) : -1, changed: false
    };
  }

  const parseText = text => segment(text).map(matchSegment);

  /* ---------- প্রিভিউ ---------- */
  const rowOk = r => r.mi >= 0 && M[r.mi] && (M[r.mi].variants.length === 1 || r.vj >= 0);

  function itemOptions(r) {
    const label = m => (m.code ? m.code + ' · ' : '') + m.name;
    const used = new Set(r.cands);
    const cands = r.cands.map(i => `<option value="${i}"${i === r.mi ? ' selected' : ''}>${esc(label(M[i]))}</option>`).join('');
    const rest = M.map((m, i) => [m, i]).filter(([, i]) => !used.has(i))
      .sort((a, b) => (secOf(a[0]) === SEC ? 0 : 1) - (secOf(b[0]) === SEC ? 0 : 1) || a[0].name.localeCompare(b[0].name, 'bn'))
      .map(([m, i]) => `<option value="${i}"${i === r.mi ? ' selected' : ''}>${esc(label(m))}</option>`).join('');
    return `<option value="-1"${r.mi < 0 ? ' selected' : ''}>— আইটেম বাছুন —</option>` +
      (cands ? `<optgroup label="সম্ভাব্য">${cands}</optgroup>` : '') +
      `<optgroup label="পুরো মেনু">${rest}</optgroup>`;
  }

  function renderRows() {
    const box = $('vo-rows');
    if (!box) return;
    if (!rows.length) {
      box.innerHTML = `<p class="vo-empty">${$('vo-text').value.trim() ? 'কোনো আইটেম বোঝা যায়নি। আবার বলুন বা লিখে ঠিক করুন।' : 'মাইকে ট্যাপ করে অর্ডার বলুন। যেমন: “২টা চিকেন ফ্রাই আর ১টা লাচ্ছি”।'}</p>`;
    } else {
      box.innerHTML = rows.map((r, n) => {
        const m = r.mi >= 0 ? M[r.mi] : null;
        const multi = m && m.variants.length > 1;
        const v = m && r.vj >= 0 ? m.variants[r.vj] : null;
        const amt = v ? T(unitPrice(v, m) * r.qty) : '—';
        const vsel = multi
          ? `<select class="vo-var" data-act="var" aria-label="সাইজ"><option value="-1"${r.vj < 0 ? ' selected' : ''}>সাইজ বাছুন</option>${m.variants.map((x, j) => `<option value="${j}"${j === r.vj ? ' selected' : ''}>${esc(x.label)} · ৳${unitPrice(x, m) || '?'}</option>`).join('')}</select>`
          : '';
        const badge = r.status === 'ok' && rowOk(r) ? '' : `<span class="vo-badge ${r.status === 'none' || !rowOk(r) ? 'bad' : 'warn'}">${r.status === 'none' ? 'পাওয়া যায়নি' : 'যাচাই করুন'}</span>`;
        return `<div class="vo-row${rowOk(r) ? '' : ' need'}" data-n="${n}">
          <div class="vo-heard"><span>“${esc(r.phrase)}”</span>${badge}</div>
          <div class="vo-line">
            <select class="vo-item" data-act="item" aria-label="আইটেম">${itemOptions(r)}</select>
            ${vsel}
          </div>
          <div class="vo-line vo-line-end">
            <span class="vo-stp">
              <button type="button" data-act="dec" aria-label="কমান">−</button>
              <b>${r.qty}</b>
              <button type="button" data-act="inc" aria-label="বাড়ান">+</button>
            </span>
            <b class="vo-amt">${amt}</b>
            <button type="button" class="vo-del" data-act="del" aria-label="সরান">×</button>
          </div>
        </div>`;
      }).join('');
    }
    syncFooter();
  }

  function syncFooter() {
    const ok = rows.length > 0 && rows.every(rowOk);
    const pcs = rows.reduce((s, r) => s + r.qty, 0);
    const btn = $('vo-confirm');
    btn.disabled = !ok;
    btn.textContent = rows.length ? `কার্টে যোগ করুন (${pcs})` : 'কার্টে যোগ করুন';
    const need = rows.filter(r => !rowOk(r)).length;
    $('vo-hint').textContent = !rows.length ? '' : need ? `${need}টি আইটেম বাছাই বাকি — ঠিক করুন বা × দিয়ে সরান` : 'প্রিভিউ দেখে নিশ্চিত করুন; এখনো বিলে কিছু যোগ হয়নি';
  }

  function reparse() {
    rows = parseText($('vo-text').value);
    renderRows();
    renderAlts();
  }

  /* ---------- কার্টে যোগ ---------- */
  function commit() {
    if (printing) return toast('বিল সেভ হচ্ছে, একটু অপেক্ষা করুন', 1);
    if (!rows.length || !rows.every(rowOk)) return;
    const parcel = !!curDraft().parcel;
    let pcs = 0;
    rows.forEach(r => {
      const m = M[r.mi], v = m.variants[r.vj];
      const n = m.name + (m.variants.length > 1 ? ' (' + v.label + ')' : '');
      const p = unitPrice(v, m);
      const f = cart.find(x => x.n === n && x.p === p && !!x.pr === parcel);
      if (f) f.q += r.qty;
      else cart.push({ n, b: m.name, p, q: r.qty, sp: m.special, pr: parcel, mid: m._id, vl: v.label });
      pcs += r.qty;
      // ক্যাশিয়ার যা ঠিক করেছেন বা কম নিশ্চিত ম্যাচ ছিল, সেটি মনে রাখা — পরের বার সরাসরি মিলবে
      if (r.key && (r.changed || r.score < 0.9)) {
        aliases[r.key] = m._id;
        if (r.pkey && r.pkey.length >= 3) aliases['p:' + r.pkey] = m._id;
      }
    });
    try {
      const keys = Object.keys(aliases);
      if (keys.length > 300) keys.slice(0, keys.length - 300).forEach(k => delete aliases[k]);
      localStorage.setItem(ALIAS_KEY, JSON.stringify(aliases));
    } catch (_) { }
    rc();
    toast(`${pcs}টি আইটেম কার্টে যোগ হয়েছে`);
    closeDlg();
  }

  /* ---------- মাইক ---------- */
  function setListening(on) {
    listening = on;
    const mic = $('vo-mic');
    mic.classList.toggle('on', on);
    mic.setAttribute('aria-pressed', on);
    $('vo-status').textContent = on ? 'শুনছি… বলা শেষ হলে মাইকে ট্যাপ করুন' : ($('vo-text').value.trim() ? 'আরও যোগ করতে মাইকে ট্যাপ করুন' : 'মাইকে ট্যাপ করে বলুন');
    const mb = $('voice-btn'); if (mb) mb.classList.toggle('on', on);
  }

  /* ---------- একাধিক সম্ভাব্য শোনা থেকে সেরাটি বাছা ---------- */
  let altState = null;
  const quality = rs => rs.length ? rs.reduce((a, r) => a + (r.mi >= 0 ? r.score : 0), 0) / rs.length : -1;
  function settle(prefix, list, onPick) {
    if (!list.length) return '';
    const join = t => (prefix ? prefix + ' ' : '') + t;
    let bestIx = 0, bestQ = -2;
    list.forEach((t, k) => { const q = quality(parseText(join(t))) - k * 0.001; if (q > bestQ) { bestQ = q; bestIx = k; } });
    altState = { prefix, list, chosen: bestIx, onPick };
    $('vo-text').value = join(list[bestIx]);
    reparse();
    return list[bestIx];
  }
  function renderAlts() {
    const box = $('vo-alts');
    if (!box) return;
    const others = altState ? altState.list.map((t, k) => [t, k]).filter(([t, k]) => k !== altState.chosen && t !== altState.list[altState.chosen]) : [];
    box.hidden = !others.length;
    box.innerHTML = others.length
      ? '<small>অন্যভাবে শুনেছে — ট্যাপ করে বদলান:</small>' + others.slice(0, 4).map(([t, k]) => `<button type="button" data-alt="${k}">${esc(t)}</button>`).join('')
      : '';
  }

  // want = ক্যাশিয়ার মাইক চালু রাখতে চান। ব্রাউজার কিছুক্ষণ চুপ থাকলে নিজে বন্ধ করে দেয়; তখন আমরা আবার চালু করি।
  let want = false, lastActivity = 0, quickFails = 0;
  const IDLE_MS = 25000;

  function stopListen() {
    want = false;
    if (rec) { try { rec.onend = rec.onresult = rec.onerror = null; rec.abort(); } catch (_) { } rec = null; }
    if (listening) setListening(false);
  }

  const ERR = {
    'not-allowed': 'মাইক্রোফোনের অনুমতি দিন (ব্রাউজারের অ্যাড্রেস বারে মাইক আইকন)',
    'service-not-allowed': 'মাইক্রোফোনের অনুমতি দিন (ব্রাউজারের অ্যাড্রেস বারে মাইক আইকন)',
    'no-speech': 'কিছু শোনা যায়নি, আবার বলুন',
    'audio-capture': 'মাইক্রোফোন পাওয়া যাচ্ছে না',
    'network': 'ভয়েসের জন্য ইন্টারনেট লাগবে',
    'language-not-supported': 'এই ভাষা এই ব্রাউজারে চলছে না'
  };

  function giveUp(msg) {
    want = false; rec = null;
    setListening(false);
    if (msg) toast(msg, 1);
    reparse();
  }

  // একটি রিকগনিশন সেশন। শেষ হলে want থাকলে আবার চালু হয়, তাই মাঝখানে থামলেও মাইক বন্ধ হয় না।
  function begin() {
    const r = new SR();
    const startedAt = Date.now();
    let gotSpeech = false;
    const picks = []; // এই সেশনের কোন অংশে কোন বিকল্প বাছা হয়েছে
    r.lang = LANGS[langIx][0];
    r.interimResults = true;
    r.continuous = true;
    r.maxAlternatives = 5;
    r.onresult = ev => {
      gotSpeech = true; lastActivity = Date.now(); quickFails = 0;
      const all = Array.from(ev.results);
      const parts = all.map((x, i) => picks[i] !== undefined ? picks[i] : x[0].transcript.trim());
      $('vo-text').value = [base, ...parts].filter(Boolean).join(' ');
      const li = all.length - 1, last = all[li];
      if (last.isFinal && picks[li] === undefined) {
        const prefix = [base, ...parts.slice(0, -1)].filter(Boolean).join(' ');
        const list = Array.from({ length: last.length }, (_, k) => last[k].transcript.trim()).filter(Boolean);
        picks[li] = settle(prefix, list, t => { picks[li] = t; }) || parts[li];
      }
    };
    r.onerror = ev => {
      if (ev.error === 'aborted' || ev.error === 'no-speech') return; // no-speech: onend-এ আবার চালু হবে
      want = false;
      toast(ERR[ev.error] || 'ভয়েস ধরা যায়নি: ' + ev.error, 1);
    };
    r.onend = () => {
      rec = null;
      if (!want) { setListening(false); reparse(); return; }
      if (Date.now() - lastActivity > IDLE_MS) return giveUp('অনেকক্ষণ কিছু শোনা যায়নি, মাইক বন্ধ হয়েছে');
      if (!gotSpeech && Date.now() - startedAt < 1000 && ++quickFails >= 4) return giveUp('মাইক চালু রাখা যাচ্ছে না — আবার ট্যাপ করুন');
      base = $('vo-text').value.trim();
      setTimeout(() => { if (want && !rec) begin(); }, 150);
    };
    rec = r;
    try { r.start(); }
    catch (_) { rec = null; giveUp('মাইক চালু করা যায়নি'); }
  }

  function startListen() {
    if (!SR) return;
    stopListen();
    base = $('vo-text').value.trim();
    want = true; lastActivity = Date.now(); quickFails = 0;
    setListening(true);
    begin();
  }

  function toggleListen() { listening ? stopListen() : startListen(); }

  /* ---------- ডায়ালগ ---------- */
  function syncLang() { $('vo-lang').textContent = LANGS[langIx][1]; }

  function openDlg() {
    if (!SR) return toast('এই ব্রাউজারে ভয়েস সাপোর্ট নেই — Chrome বা Edge ব্যবহার করুন', 1);
    if (typeof printing !== 'undefined' && printing) return;
    if (window.isSecureContext === false) return toast('ভয়েসের জন্য HTTPS (বা localhost) লাগবে — ব্রাউজার মাইক ব্লক করছে', 1);
    const dlg = $('voice-dlg');
    if (dlg.open) return;
    altState = null;
    $('vo-text').value = '';
    rows = [];
    syncLang();
    renderRows();
    dlg.showModal();
    setListening(false);
    startListen();
  }
  function closeDlg() {
    stopListen();
    const dlg = $('voice-dlg');
    if (dlg.open) dlg.close();
  }

  function init() {
    const btn = $('voice-btn'), dlg = $('voice-dlg');
    if (!btn || !dlg) return;
    if (!SR) { btn.hidden = true; return; }
    btn.hidden = false;
    btn.addEventListener('click', openDlg);
    $('vo-mic').addEventListener('click', toggleListen);
    $('vo-close').addEventListener('click', closeDlg);
    $('vo-cancel').addEventListener('click', closeDlg);
    $('vo-confirm').addEventListener('click', commit);
    $('vo-clear').addEventListener('click', () => { stopListen(); altState = null; $('vo-text').value = ''; rows = []; renderRows(); setListening(false); });
    $('vo-lang').addEventListener('click', () => {
      langIx = (langIx + 1) % LANGS.length;
      try { localStorage.setItem(LANG_KEY, LANGS[langIx][0]); } catch (_) { }
      syncLang();
      if (listening) startListen();
    });
    dlg.addEventListener('close', stopListen);
    dlg.addEventListener('cancel', stopListen);

    // হাতে লিখে ঠিক করলেও আবার পার্স হবে
    $('vo-text').addEventListener('input', () => {
      clearTimeout(typingTimer);
      altState = null;
      typingTimer = setTimeout(reparse, 350);
    });

    $('vo-alts').addEventListener('click', ev => {
      const b = ev.target.closest('button[data-alt]');
      if (!b || !altState) return;
      altState.chosen = +b.dataset.alt;
      if (altState.onPick) altState.onPick(altState.list[altState.chosen]);
      $('vo-text').value = (altState.prefix ? altState.prefix + ' ' : '') + altState.list[altState.chosen];
      reparse();
    });

    // প্রিভিউ সারির কাজ
    const rowsBox = $('vo-rows');
    rowsBox.addEventListener('click', ev => {
      const b = ev.target.closest('button[data-act]');
      if (!b) return;
      const row = b.closest('.vo-row'); if (!row) return;
      const r = rows[+row.dataset.n]; if (!r) return;
      if (b.dataset.act === 'inc') r.qty = Math.min(r.qty + 1, 99);
      else if (b.dataset.act === 'dec') r.qty = Math.max(r.qty - 1, 1);
      else if (b.dataset.act === 'del') rows.splice(+row.dataset.n, 1);
      renderRows();
    });
    rowsBox.addEventListener('change', ev => {
      const s = ev.target.closest('select[data-act]');
      if (!s) return;
      const r = rows[+s.closest('.vo-row').dataset.n]; if (!r) return;
      if (s.dataset.act === 'item') {
        r.mi = +s.value; r.changed = true; r.status = r.mi >= 0 ? 'ok' : 'none';
        r.vj = r.mi >= 0 ? pickVariant(M[r.mi], r.group) : -1;
      } else {
        r.vj = +s.value; r.changed = true;
      }
      renderRows();
    });

    // Alt+V: বিলিং পাতায় ভয়েস অর্ডার খোলা/বন্ধ
    document.addEventListener('keydown', ev => {
      if (!ev.altKey || ev.ctrlKey || ev.code !== 'KeyV') return;
      if (typeof CURRENT_USER === 'undefined' || !CURRENT_USER) return;
      if ($('pg-bill').hidden && !dlg.open) return;
      ev.preventDefault();
      if (ev.repeat) return;
      dlg.open ? closeDlg() : openDlg();
    });
  }

  window.VoiceOrder = { open: openDlg, close: closeDlg, parse: parseText };
  init();
})();
