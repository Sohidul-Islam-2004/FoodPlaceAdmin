// কার্টুন অতিথি: টেবিল লাল (busy) হলে সিঁড়ি দিয়ে এসে বসে, সবুজ হলে সিঁড়ি দিয়ে চলে যায়। শুধু সাজ, হিসাবে কোনো প্রভাব নেই।
(() => {
  const floor = document.getElementById('floor');
  if (!floor) return;
  const NS = 'http://www.w3.org/2000/svg';
  const layer = document.createElementNS(NS, 'g');
  layer.setAttribute('pointer-events', 'none');
  layer.setAttribute('class', 'fl-people');
  layer.setAttribute('aria-hidden', 'true');
  const served = window.fpServed = new Set(); // যে টেবিলে খাবার পৌঁছেছে
  const groups = new Map(), SPEED = 150;
  let born = Date.now(), shownSec = null;
  const STAIR = [732, 465], DOOR = [[732, 690], [660, 690]], PAY = [596, 996]; // STAIR = মূল দরজার বাইরে
  const COLORS = ['#e4572e', '#2e86ab', '#8e5ea2', '#f2a104', '#3b7a57', '#d6336c'];
  const bags = {};
  const mood = () => floor.querySelectorAll('.fl-table.busy').length >= 3 ? 'busy' : 'idle';
  function line(cat) { // শেষ না হওয়া পর্যন্ত কোনো লাইন আবার আসে না
    const [who, state] = { enter: ['customer', 'waiting'], order: ['customer', 'waiting'], wash: ['customer', 'waiting'], eat: ['customer', 'eating'], bye: ['customer', 'billing'],
      cashier: ['cashier', mood()], chef: ['chef', mood()] }[cat] || ['waiter', mood()];
    let b = bags[who + state];
    if (!b?.length) b = bags[who + state] = DIALOGUES[who][state].split('|').sort(() => Math.random() - 0.5);
    return b.pop();
  }
  // এই টেবিলে যা অর্ডার হয়েছে তার একটা নাম
  function dish(id) {
    const items = DR.find(d => floorOf(d) === SEC && String(d.tableNo) === String(id) && d.cart.length)?.cart;
    return items ? e(pick(items).n.replace(/\s*\(.*\)$/, '')) : '';
  }
  const FOOD = {
    waiting: ['{x} কতক্ষণে আসবে ভাই? 😋', '{x} কিন্তু গরম গরম চাই!', 'আজকে {x} খাওয়ার জন্যই আসলাম।', '{x} এর কথা ভেবেই ক্ষুধা বাড়ছে!'],
    eating: ['{x} টা দারুণ হইছে! 👌', '{x} আরেকটা নিবি?', '{x} এর টেস্ট সেরা! ❤️', 'আমাকে একটু {x} দে তো।'],
    reply: ['হ, {x} আসলেই সেরা!', 'আমারও {x} খুব পছন্দ।', 'পরের বার আবার {x} নিবো।']
  };
  const food = (kind, x) => pick(FOOD[kind]).replace('{x}', x);

  let hush = 0;
  const bubbles = document.createElementNS(NS, 'g'), says = [];
  bubbles.setAttribute('pointer-events', 'none');
  bubbles.setAttribute('aria-hidden', 'true');
  function say(p, cat, text) {
    const pace = window.fpChat;
    if (!text && (pace === 'off' || hush > 0 || says.length >= (pace === 'calm' ? 1 : pace === 'lively' ? 4 : 1 + Math.floor(Math.random() * 3)) || says.some(b => Math.hypot(b.p.at[0] - p.at[0], b.p.at[1] - p.at[1]) < 120))) return;
    hush = (3 + Math.random() * 6) * (pace === 'calm' ? 2 : pace === 'lively' ? .35 : 1);
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'fl-say');
    g.innerHTML = `<path fill="#1b1511" stroke="#e9b949" stroke-width="1.4"/><text y="-12" style="font-size:13px;font-weight:600;fill:#fff">${text || line(cat)}</text>`;
    bubbles.appendChild(g);
    p.el.dataset.talk = 1;
    const w = (g.lastChild.getComputedTextLength() || 110) / 2 + 11;
    g.firstChild.setAttribute('d', `M${-w + 11} -31H${w - 11}A13.5 13.5 0 0 1 ${w - 11} -4H5L0 3L-5 -4H${-w + 11}A13.5 13.5 0 0 1 ${-w + 11} -31Z`);
    says.push({ g, p, left: 3, w });
  }

  // ক্যাশিয়ার ডেস্ক: মনিটর, টাইপিং হাত, আর চ্যাট নিয়ন্ত্রণ
  const desk = document.createElementNS(NS, 'g');
  desk.innerHTML = `<rect class="fl-screen" x="655" y="988" width="30" height="20" rx="2"/><rect x="694" y="1001" width="26" height="9" rx="2" fill="#111827"/>
    <circle class="fl-hand" cx="700" cy="1009" r="3.5" fill="#e0a979"/><circle class="fl-hand two" cx="714" cy="1009" r="3.5" fill="#e0a979"/>
    <rect x="740" y="985" width="16" height="16" fill="#e2136e"/><text x="748" y="996" style="font-size:7px;fill:#fff">bKash</text>`;
  function settle(amount) {
    const t = document.createElementNS(NS, 'g');
    t.innerHTML = `<g class="fl-money"><rect x="668" y="962" width="14" height="22" fill="#fff"/><text x="690" y="958" style="font-size:19px;fill:#4ade80">+${amount}</text></g>`;
    desk.appendChild(t);
    setTimeout(() => t.remove(), 2000);
    hush = 0;
    say({ at: [690, 1000], el: desk }, 'cashier');
  }
  const jobs = [];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pick = a => a[Math.floor(Math.random() * a.length)];

  function person(role) {
    const g = document.createElementNS(NS, 'g');
    const shirt = role === 'chef' ? '#f8fafc' : role === 'waiter' ? '#f4efe8' : pick(COLORS);
    const hat = role === 'chef' ? '<circle cx="-1" r="8" fill="#fff" stroke="#cbd5e1"/>' : `<path d="M2 -8Q-11 -11 -10 0Q-11 11 2 8Q-3 0 2 -8Z" fill="${pick(['#1b1512', '#2b2320', '#4a2c1a'])}"/>`;
    g.innerHTML = `<ellipse cx="2" cy="4" rx="15" ry="11" fill="#000" opacity=".34"/><g class="body">
      <g fill="#18181b"><ellipse class="f1" cy="-6" rx="4.5" ry="3"/><ellipse class="f2" cy="6" rx="4.5" ry="3"/></g>
      <path class="arms" fill="none" stroke="${shirt}" stroke-width="5" stroke-linecap="round"/>
      <ellipse rx="9" ry="13" fill="${shirt}"/>
      <circle cx="1" r="8" fill="${pick(['#f6c9a0', '#e0a979', '#c68a5e'])}"/>${hat}
      ${role === 'waiter' ? '<g class="tray"><circle cx="18" r="11" fill="#18181b" stroke="#fbbf24" stroke-width="1.4"/><circle cx="16" cy="-4" r="4" fill="#f8fafc"/><circle cx="20" cy="4" r="3.8" fill="#d97706"/></g>' : ''}</g>`;
    if (role === 'guest' || !['chef', 'waiter'].includes(role)) {
      g.dataset.style = Math.floor(Math.random() * 4);
      if (Math.random() < 0.25) g.dataset.glasses = 1;
    }
    g.dataset.seed = (Math.random() * 6).toFixed(2);
    layer.appendChild(g);
    return g;
  }

  function pose(el, x, y, angle, walking, phase, eating, tray) {
    const s = walking ? Math.sin(phase) * 6 : 0, e = eating ? Math.sin(phase * 0.5) * 3.5 : 0, q = n => el.querySelector(n);
    el.setAttribute('transform', `translate(${x} ${y})`);
    q('.body').setAttribute('transform', `rotate(${angle * 180 / Math.PI})`);
    q('.f1').setAttribute('cx', s);
    q('.f2').setAttribute('cx', -s);
    q('.arms').setAttribute('d', tray ? 'M2 -11L14 -7M2 11L14 7' : `M0 -11L${7 + s * 0.7 + e} -11M0 11L${7 - s * 0.7 - e} 11`);
  }

  // পথ ধরে এক ধাপ এগোয়; হাঁটলে true। ধীরে শুরু, গন্তব্যের আগে গতি কমে, বাঁকে আস্তে ঘোরে
  function step(a, dt, speed) {
    if (a.next >= a.path.length) { a.v = 0; return false; }
    const [tx, ty] = a.path[a.next], [x, y] = a.at, d = Math.hypot(tx - x, ty - y);
    let turn = 0;
    if (d > 0.5) {
      turn = Math.atan2(ty - y, tx - x) - a.angle;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      a.angle += turn * Math.min(1, dt * 8);
    }
    let want = speed * (a.pace ||= 0.85 + Math.random() * 0.3) * (Math.abs(turn) > 1.4 ? 0.5 : 1);
    if (a.next === a.path.length - 1) want *= Math.max(0.3, Math.min(1, d / 40));
    a.v = (a.v || 0) + (want - (a.v || 0)) * Math.min(1, dt * 5);
    const s = a.v * dt;
    if (d <= Math.max(s, 0.5)) { a.at = [tx, ty]; a.next++; }
    else a.at = [x + (tx - x) * s / d, y + (ty - y) * s / d];
    a.phase += Math.min(s, d) * 0.21; // পা ফেলা দূরত্বের সাথে মেলে, পিছলায় না
    return true;
  }

  // হাঁটার সময় একজন আরেকজনের গায়ের ভেতর দিয়ে যায় না, পাশ কাটায়
  function avoid(dt) {
    const walkers = [...staff, ...[...groups.values()].flatMap(g => g.people)]
      .filter(a => a.role === 'waiter' || (a.next < a.path.length && !(a.wait > 0 && a.leaving !== undefined)));
    if (walkers.length < 2) return;
    const ok = walkable();
    for (let i = 0; i < walkers.length; i++) for (let j = i + 1; j < walkers.length; j++) {
      const a = walkers[i], b = walkers[j];
      const dx = b.at[0] - a.at[0], dy = b.at[1] - a.at[1], d = Math.hypot(dx, dy);
      // দুই ওয়েটারের মাঝে বেশি ফাঁক, যাতে নাম একটার ওপর আরেকটা না পড়ে
      const gap = a.role === 'waiter' && b.role === 'waiter' ? 44 : 24;
      if (d >= gap) continue;
      const push = (gap - d) * Math.min(1, dt * 4);
      // সামান্য পাশেও সরে, যাতে মুখোমুখি আটকে না থাকে
      const vx = d < 0.1 ? 1 : dx / d, vy = d < 0.1 ? 0 : dy / d; // ঠিক একই জায়গায় থাকলেও সরবে
      const ux = (vx - vy * 0.6) * push, uy = (vy + vx * 0.6) * push;
      for (const [m, sign] of [[a, -1], [b, 1]]) {
        const to = [m.at[0] + ux * sign, m.at[1] + uy * sign];
        if (ok(...to)) m.at = to;
      }
    }
  }

  const actor = (role, at) => ({ role, el: person(role), at, path: [at], next: 1, angle: 0, phase: 0, wait: Math.random() * 3 });
  const go = (a, path) => Object.assign(a, { path, next: 1 });
  const staff = [];
  const SPOTS = [[128, 234], [178, 234], [220, 234], [262, 234], [320, 234]]; // চুলার সামনে, পার্সেল ডেস্কের উপরে
  const KDOOR = [[346, 285], [346, 345]];
  function hire() {
    staff.push(actor('chef', [178, 234]), actor('chef', [262, 234]));
    staff[0].el.dataset.name = 'বাংলা বাবুর্চি';
    staff[1].el.dataset.name = 'চাইনিজ বাবুর্চি';
  }

  // সিমুলেটরের নিয়ম: অর্ডার নেওয়া → কিচেন থেকে ট্রে → একবার পরিবেশন → নিজের জায়গায় ফেরা
  const HOMES = [[415, 360], [415, 720], [580, 365], [248, 480], [248, 780], [580, 720]];
  // অন্য ওয়েটার যেখানে দাঁড়িয়ে বা যাচ্ছে, সেই জায়গা বাদ দিয়ে টহল
  const freeHome = me => {
    const taken = staff.filter(a => a !== me && a.role === 'waiter').map(a => a.path[a.path.length - 1] || a.at);
    const open = HOMES.filter(h => taken.every(t => Math.hypot(t[0] - h[0], t[1] - h[1]) > 70));
    return pick(open.length ? open : HOMES);
  };
  const tableSide = id => {
    const t = floor.querySelector(`.fl-table[data-t="${id}"]`);
    const m = t && /translate\(([\d.]+)[ ,]+([\d.]+)\)/.exec(t.getAttribute('transform'));
    return m && { busy: t.classList.contains('busy'), at: [+m[1] + (+m[1] > 600 ? -68 : 82), +m[2] + 20] };
  };
  const walkTo = (a, to) => go(a, [a.at, ...findPath(a.at, to)]);

  function dispatch() {
    while (jobs.length) {
      const idle = staff.filter(a => a.role === 'waiter' && !a.job);
      if (!idle.length) return;
      const job = jobs.shift(), to = tableSide(job.id);
      if (!to || (job.kind === 'serve' && !to.busy)) continue; // টেবিল আর নেই বা বিল শেষ
      const far = a => Math.hypot(a.at[0] - to.at[0], a.at[1] - to.at[1]);
      const a = idle.reduce((best, x) => far(x) < far(best) ? x : best);
      a.job = { id: job.id, kind: job.kind === 'serve' ? 'order' : job.kind, stage: 'table' };
      walkTo(a, to.at);
      a.wait = 2;
    }
  }

  function work(a, dt) {
    const moving = step(a, dt, a.role === 'chef' ? 55 : a.job?.kind === 'serve' ? 88 : 108);
    if (!moving && (a.wait -= dt) <= 0) {
      if (a.role === 'chef') { go(a, [a.at, pick(SPOTS)]); a.wait = 1 + Math.random() * 2; }
      else if (!a.job) { // কাজ না থাকলে খালি হাতে ধীরে টহল
        walkTo(a, freeHome(a));
        a.wait = 4 + Math.random() * 6;
      } else if (a.job.stage === 'kitchen') { // ট্রে নিয়ে টেবিলে
        const to = tableSide(a.job.id);
        if (to?.busy) { go(a, [a.at, KDOOR[0], KDOOR[1], ...findPath(KDOOR[1], to.at)]); a.job.stage = 'table'; a.wait = 1.8; }
        else { a.job = null; a.wait = 0; }
      } else {
        const guest = groups.get(String(a.job.id))?.people.find(p => !p.leaving && p.next >= p.path.length);
        const x = dish(a.job.id);
        if (a.job.kind === 'serve') served.add(a.job.id);
        const [ask, reply] = a.job.kind === 'order' ? ['স্যার, কী অর্ডার করবেন বলুন?', x ? `${x} দেন ভাই।` : 'মেনু কার্ডটা একটু দিবেন?']
          : a.job.kind === 'serve' ? [x ? `স্যার, গরম গরম ${x} রেডি!` : 'স্যার, খাবার রেডি!', 'ধন্যবাদ ভাই! 😊'] : ['টেবিলটা মুছে রাখি। ✨', null];
        a.chain = guest && reply ? [[guest, reply]] : null;
        say(a, '', ask);
        if (a.job.kind === 'order') {
          go(a, [a.at, ...findPath(a.at, KDOOR[1]), KDOOR[1], KDOOR[0], [310, 260]]);
          a.job.kind = 'serve'; a.job.stage = 'kitchen'; a.wait = 2.5;
        } else { a.job = null; walkTo(a, freeHome(a)); a.wait = 3; }
      }
    }
    a.el.dataset.pad = a.job?.kind === 'order' ? 1 : '';
    const carrying = a.role === 'waiter' && a.job?.kind === 'serve' && a.job.stage === 'table';
    a.el.querySelector('.tray')?.setAttribute('display', carrying ? '' : 'none');
    // দাঁড়িয়ে থাকলে এদিক-ওদিক তাকায়
    if (!moving && a.role === 'waiter' && !calm) a.angle += Math.sin(performance.now() / 900 + +a.el.dataset.seed) * dt * 0.9;
    pose(a.el, ...a.at, a.angle, moving, a.phase, a.role === 'chef' && !moving, carrying);
  }

  const CELL = 7, COLS = 107, ROWS = 131, X0 = 46, Y0 = 154;
  const cell = ([x, y]) => [Math.round((x - X0) / CELL), Math.round((y - Y0) / CELL)];
  const point = (c, r) => [X0 + c * CELL, Y0 + r * CELL];

  // হাঁটা যায় এমন জায়গা: ঘরের ভেতর, কিন্তু টেবিল, রিসিপশন ও পিলার নয়
  let paths = null; // টেবিল আঁকা বদলালে sync() মুছে দেয়
  function walkable() {
    if (paths) return paths;
    const boxes = [[620, 963, 773, 1063], [85, 735, 145, 795]];
    floor.querySelectorAll('.fl-table[data-t]').forEach(t => {
      const m = /translate\(([\d.]+)[ ,]+([\d.]+)\)/.exec(t.getAttribute('transform') || '');
      if (!m || !/^\d+$/.test(t.dataset.t) || isParcelNo(t.dataset.t)) return;
      const x = +m[1], y = +m[2], w = x > 600 ? 40 : 62, h = x > 600 ? 40 : 44;
      boxes.push([x - w, y - h, x + w, y + h]);
    });
    return paths = (x, y) => (y > 333 || (y > 245 && x > 592 && x < 680)) && y < 1052 && x > 97 && x < (y < 442 ? (x > 680 ? 760 : 773) : y < 772 ? 680 : 760)
      && !boxes.some(([l, t, r, b]) => x > l && x < r && y > t && y < b);
  }

  function findPath(from, to) {
    const ok = walkable(), grid = ok.grid ||= new Int8Array(COLS * ROWS); // 0 = অজানা, 1 = ফাঁকা, -1 = বাধা
    const free = (c, r) => c >= 0 && r >= 0 && c < COLS && r < ROWS && (grid[r * COLS + c] ||= ok(...point(c, r)) ? 1 : -1) > 0;
    const near = p => {
      const [c, r] = cell(p);
      for (let d = 0; d < 14; d++) for (let i = -d; i <= d; i++) for (let j = -d; j <= d; j++) if (free(c + i, r + j)) return [c + i, r + j];
      return [c, r];
    };
    const start = near(from), goal = near(to), key = (c, r) => r * COLS + c;
    const prev = new Map([[key(...start), null]]), queue = [start];
    for (let n = 0; n < queue.length && !prev.has(key(...goal)); n++) {
      const [c, r] = queue[n];
      for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const k = key(c + i, r + j);
        if (prev.has(k) || !free(c + i, r + j) || (i && j && !(free(c + i, r) && free(c, r + j)))) continue;
        prev.set(k, [c, r]);
        queue.push([c + i, r + j]);
      }
    }
    const raw = [];
    for (let at = prev.has(key(...goal)) ? goal : start; at; at = prev.get(key(...at))) raw.unshift(point(...at));
    // সোজা যাওয়া গেলে মাঝের বাঁক বাদ
    const clear = (a, b) => {
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4);
      for (let i = 1; i < n; i++) if (!ok(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n)) return false;
      return true;
    };
    const out = [raw[0]];
    for (let i = 0; i < raw.length - 1;) {
      let j = raw.length - 1;
      while (j > i + 1 && !clear(raw[i], raw[j])) j--;
      out.push(raw[j]);
      i = j;
    }
    // কোণা গোল করা, যাতে হঠাৎ না ঘোরে
    return out.flatMap((p, i) => {
      if (!i || i === out.length - 1) return [p];
      const toward = q => {
        const d = Math.hypot(q[0] - p[0], q[1] - p[1]), k = d ? Math.min(14, d / 3) / d : 0;
        return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
      };
      const before = toward(out[i - 1]), after = toward(out[i + 1]);
      return [before, [(before[0] + 2 * p[0] + after[0]) / 4, (before[1] + 2 * p[1] + after[1]) / 4], after];
    });
  }

  function arrive(x, y) {
    const small = x > 600;
    const seats = small ? [[0, -30], [-36, 0], [36, 0]] : [[-19, -31], [19, -31], [-52, 0], [52, 0]];
    const count = 2 + Math.floor(Math.random() * (seats.length - 1));
    const instant = calm || Date.now() - born < 2500; // পাতা খোলার সময় আগের অতিথিরা বসেই থাকে
    return seats.slice(0, count).map(([dx, dy], i) => {
      const side = [x + (dx > 0 ? 1 : -1) * (small ? 48 : 66), y + dy], seat = [x + dx, y + dy];
      const path = [STAIR, ...DOOR, ...findPath(DOOR[1], side), side, seat];
      return { el: person(), path, seat, center: [x, y], angle: 0, phase: Math.random() * 6, at: instant ? seat : STAIR, next: instant ? path.length : 1, wait: i * 0.45, leaving: false };
    });
  }

  function leave(list, amount) {
    list.forEach((p, i) => {
      const out = p.at[1] < 333 ? [[429, 270], [429, 345]] : [];
      if (!i) { hush = 0; say(p, 'bye'); }
      const from = out.length ? out[1] : p.at;
      const toPay = i ? [] : findPath(from, PAY);
      const back = findPath(i ? from : PAY, DOOR[1]);
      Object.assign(p, { path: [p.at, ...out, ...toPay, ...back, DOOR[0], STAIR], payIndex: i ? 0 : 1 + out.length + toPay.length, amount, next: 1, wait: i * 0.4, leaving: true, trip: false });
    });
  }

  function sync() {
    const svg = floor.querySelector('svg.fl-room');
    if (!svg) return;
    paths = null;
    if (!staff.length) hire();
    // ফ্লোর বদলালে আগের ফ্লোরের অতিথি ও কাজ সরে যায় (উঠে গিয়ে বিল দেওয়ার দৃশ্য ছাড়া)
    if (shownSec !== SEC) {
      shownSec = SEC; born = Date.now(); jobs.length = 0; served.clear();
      groups.forEach(g => g.people.forEach(p => { p.el.remove(); p.plate?.remove(); }));
      groups.clear();
      staff.forEach(a => { a.job = null; a.chain = null; });
    }
    if (layer.parentNode !== svg) svg.append(desk, layer, bubbles);
    svg.querySelectorAll('.fl-table[data-t]').forEach(t => {
      const amt = t.querySelector('.amt')?.textContent;
      const id = t.dataset.t, m = /translate\(([\d.]+)[ ,]+([\d.]+)\)/.exec(t.getAttribute('transform') || '');
      if (!m || !/^\d+$/.test(id) || isParcelNo(id)) return; // পার্সেল বাদ
      const busy = t.classList.contains('busy'), g = groups.get(id);
      if (!busy) served.delete(id);
      else if (Date.now() - born <= 2500) served.add(id);
      if (busy && g) g.amount = amt;
      if (Date.now() - born > 2500) {
        const kind = busy && (!g || g.leaving) ? 'serve' : !busy && g && !g.leaving ? 'clean' : '';
        if (kind) {
          const old = jobs.findIndex(j => j.id === id);
          if (old >= 0) jobs.splice(old, 1);
          jobs.push({ id, kind });
        }
      }
      if (busy && !g) groups.set(id, { people: arrive(+m[1], +m[2]), amount: amt, leaving: false });
      else if (busy && g.leaving) { g.people.forEach(p => { p.el.remove(); p.plate?.remove(); }); g.people = arrive(+m[1], +m[2]); g.leaving = false; }
      else if (!busy && g && !g.leaving) { g.leaving = true; if (calm) { g.people.forEach(p => { p.el.remove(); p.plate?.remove(); }); groups.delete(id); } else leave(g.people, g.amount); }
    });
  }

  let last = performance.now();
  // একই টেবিলের দুজন পালা করে কথা বলে, বেশিরভাগ সময় নিজেদের অর্ডার নিয়ে
  function chat(p) {
    const found = [...groups].find(([, g]) => g.people.includes(p));
    const mates = found?.[1].people.filter(m => m !== p && !m.leaving && !m.trip);
    if (!mates?.length) return;
    const phase = p.age < 25 ? 'order' : 'eat', x = dish(found[0]), mate = pick(mates);
    const about = x && Math.random() < 0.7;
    p.chain = [[mate, about ? food('reply', x) : line(phase)]];
    say(p, phase, about ? food(phase === 'eat' ? 'eating' : 'waiting', x) : line(phase));
    hush = 4 + Math.random() * 5;
  }

  // ওয়েটার সিস্টেমের তালিকা থেকে: যতজন, ততজন, নামসহ
  function roster() {
    const names = activeW().map(w => w.name); // শুধু চলতি ফ্লোরের ওয়েটার
    const now = staff.filter(a => a.role === 'waiter');
    if (now.map(a => a.el.dataset.name).join('|') === names.join('|')) return;
    now.forEach(a => { a.el.remove(); staff.splice(staff.indexOf(a), 1); });
    names.forEach((name, i) => {
      const [x, y] = HOMES[i % HOMES.length];
      const a = actor('waiter', [x, y + Math.floor(i / HOMES.length) * 50]);
      a.el.dataset.name = name;
      staff.push(a);
    });
  }

  // ক্যাশিয়ার ডেস্কে ক্লিক → সব বিল; ওয়েটারে ক্লিক → তার বোনাস ও বিক্রির তালিকা
  function personAt(ev) {
    const m = floor.querySelector('svg.fl-room')?.getScreenCTM();
    if (!m) return null;
    const { x, y } = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse());
    const w = staff.find(a => a.role === 'waiter' && Math.hypot(a.at[0] - x, a.at[1] - y) < 30);
    if (w) return { waiter: w.el.dataset.name };
    return x > 620 && x < 768 && y > 955 && y < 1060 ? { cashier: true } : null;
  }
  floor.addEventListener('click', ev => {
    const hit = personAt(ev);
    if (!hit) return;
    ev.stopPropagation();
    if (hit.cashier) { window.go('hist'); return; } // এই ফাইলের go() হাঁটার পথ বসায়
    window.go('wtr');
    let tries = 25; // রিপোর্ট লোড হওয়া পর্যন্ত অপেক্ষা
    const open = () => {
      const i = WD.findIndex(w => w.name === hit.waiter);
      if (i >= 0) wd(i);
      else if (--tries) setTimeout(open, 200);
    };
    setTimeout(open, 300);
  }, true);
  floor.addEventListener('mousemove', ev => { floor.style.cursor = personAt(ev) ? 'pointer' : ''; });

  function frame(now) {
    // অন্য পাতায় থাকলে বা ফ্লোর লুকানো থাকলে হিসাব চলে না
    if (!floor.offsetParent) { last = now; return requestAnimationFrame(frame); }
    roster();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    hush -= dt;
    if (hush <= 0) {
      const seated = [...groups.values()].flatMap(g => g.people.filter(p => !p.leaving && !p.trip && p.next >= p.path.length));
      const crew = [...staff, { at: [690, 1000], el: desk, role: 'cashier' }];
      if (seated.length && Math.random() < 0.65) chat(pick(seated));
      else if (crew.length) { const c = pick(crew); say(c, c.role); }
    }
    for (let i = says.length - 1; i >= 0; i--) {
      const b = says[i], [x, y] = b.p.at;
      b.left -= dt;
      b.g.setAttribute('transform', `translate(${Math.min(786 - b.w, Math.max(48 + b.w, x))} ${y - 20})`);
      if (b.left <= 0 || !b.p.el.isConnected) {
        b.g.remove(); says.splice(i, 1);
        delete b.p.el.dataset.talk;
        const next = b.p.chain?.shift();
        if (next && next[0].el.isConnected) { next[0].chain = b.p.chain; say(next[0], '', next[1]); }
        b.p.chain = null;
      }
    }
    groups.forEach((g, id) => {
      g.people = g.people.filter(p => {
        if (p.wait > 0) p.wait -= dt;
        else if (p.payIndex && p.next >= p.payIndex) { p.payIndex = 0; p.wait = 1.8; if (p.amount) settle(p.amount); }
        else if (!step(p, dt, SPEED * 0.7)) { // অতিথি স্বাভাবিক গতিতে হাঁটে
          p.phase ||= 0;
          if (p.leaving) { p.el.remove(); p.plate?.remove(); return false; }
          if (p.trip) { // ওয়াশরুমে কিছুক্ষণ, তারপর নিজের চেয়ারে
            if ((p.stay -= dt) <= 0) { go(p, [p.at, [429, 270], [429, 345], ...findPath([429, 345], p.path[0]), p.seat]); p.trip = false; }
          } else if (!calm && Math.random() < dt / 90) {
            const from = p.seat;
            go(p, [from, ...findPath(from, [429, 345]), [429, 345], [429, 270], [455, 225]]);
            p.trip = true;
            say(p, 'wash');
            p.stay = 2.5;
          }
        }
        const walking = p.wait <= 0 && p.next < p.path.length;
        const seated = !walking && !p.leaving && !p.trip;
        if (seated) {
          const face = Math.atan2(p.center[1] - p.at[1], p.center[0] - p.at[0]) + Math.sin(performance.now() / 1400 + +p.el.dataset.seed) * 0.16;
          const turn = face - p.angle;
          p.angle += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 4);
          p.phase += dt * 5;
        }
        p.sit = Math.max(0, Math.min(1, (p.sit || 0) + (seated ? dt : -dt) * 2.5)); // আস্তে বসে, আস্তে ওঠে
        p.el.dataset.sit = p.sit.toFixed(2);
        p.el.dataset.meal = seated && served.has(id) && !p.el.dataset.talk ? 1 : '';
        p.el.style.display = p.wait > 0 && !p.leaving ? 'none' : '';
        pose(p.el, ...p.at, p.angle, walking, p.phase, seated);
        if (seated) p.age = (p.age || 0) + dt;
        if (p.age > 40) served.add(id); // ওয়েটার তালিকায় কেউ না থাকলেও খাবার আসে
        const seatedNow = seated;
        if (seatedNow && !p.plate) { // বসলে সামনে খাবারের প্লেট
          const [cx, cy] = p.center, dx = p.seat[0] - cx, dy = p.seat[1] - cy;
          p.plate = document.createElementNS(NS, 'g');
          p.plate.innerHTML = '<circle r="6.5" fill="#fff" stroke="#b9b2a8"/><circle r="3.5" fill="#e8a13a"/><circle cx="1" cy="-1" r="1.2" fill="#b83227"/>';
          p.plate.setAttribute('transform', `translate(${cx + Math.sign(dx) * 28} ${cy + (dy ? -13 : 8)})`);
          layer.prepend(p.plate);
        } else if (p.leaving && p.plate) { p.plate.remove(); p.plate = null; }
        return true;
      });
      if (g.leaving && !g.people.length) groups.delete(id);
    });
    dispatch();
    staff.forEach(a => work(a, dt));
    avoid(dt);
    requestAnimationFrame(frame);
  }

  new MutationObserver(sync).observe(floor, { childList: true, subtree: false });
  sync();
  requestAnimationFrame(frame);
})();
