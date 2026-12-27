// সিমুলেটর HTML-এর আঁকার কোড (canvas)। SVG অদৃশ্য থেকে ক্লিক ও নড়াচড়ার হিসাব দেয়, এই ফাইল শুধু আঁকে।
(() => {
  const floor = document.getElementById('floor');
  if (!floor) return;
  const cv = document.createElement('canvas'), main = cv.getContext('2d');
  const still = document.createElement('canvas'), stillCtx = still.getContext('2d');
  let ctx = main, cached = '';
  cv.style.cssText = 'position:absolute;pointer-events:none';
  const CASHIER = { x: 0, y: 0, w: 170, h: 240, seatX: 104, seatY: 120 };
  const state = { time: 0, tables: [], selectedTarget: null, hoverTarget: null,
    cashier: { x: 94, y: 120, headAngle: 0, handPhase: 0, typingTimer: 1, mouseTimer: 0, monitorFlicker: 0, monitorFlash: 0, receiptAnim: 0, drawerAnim: 0, typing: 0, angle: 0, armPhase: 0 },
    plants: [[110, 348], [110, 1036], [560, 348], [592, 1036], [752, 745]].map(([x, y]) => ({ x, y, r: 16 })) };
  const since = {};
  function rRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function drawTablesAndChairs() {
    const statusColors = {
      free: '#94a3b8', reserved: '#fbbf24', ordering: '#f59e0b',
      waiting_food: '#38bdf8', eating: '#34d399', bill_requested: '#f472b6', dirty: '#ef4444'
    };

    for (const t of state.tables) {
      const isSel = state.selectedTarget?.type === 'table' && state.selectedTarget.id === t.id;
      const isHov = state.hoverTarget?.type === 'table' && state.hoverTarget.id === t.id;

      // Plush cream/beige curved-back cushioned chairs
      for (const ch of t.chairs) {
        const slide = ch.slide * 8;
        const cx = t.x + ch.ox - Math.cos(ch.angle) * slide;
        const cy = t.y + ch.oy - Math.sin(ch.angle) * slide;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(ch.angle);
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        ctx.beginPath(); ctx.arc(2, 3, 13.5, 0, Math.PI * 2); ctx.fill();

        ctx.fillStyle = '#efe5d5';
        rRect(-11, -12, 20, 24, 7);
        ctx.fill();
        ctx.strokeStyle = '#c9b79c'; ctx.lineWidth = 1.1; ctx.stroke();

        ctx.fillStyle = '#5c3d28';
        rRect(-15, -13, 6, 26, 3);
        ctx.fill();
        ctx.restore();
      }

      // Rich dark espresso/walnut glossy rectangular tabletop
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.52)';
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 7;

      const tGrad = ctx.createLinearGradient(t.x - t.w / 2, t.y - t.h / 2, t.x + t.w / 2, t.y + t.h / 2);
      const cloth = t.status !== 'free'; // চলতি বিলে লাল চাদর, প্লেট তার ওপরে
      tGrad.addColorStop(0, cloth ? '#8f2a1c' : '#362116');
      tGrad.addColorStop(0.5, cloth ? '#9c3020' : '#4c3122');
      tGrad.addColorStop(1, cloth ? '#7a2116' : '#25160e');
      ctx.fillStyle = tGrad;
      rRect(t.x - t.w / 2, t.y - t.h / 2, t.w, t.h, 12);
      ctx.fill();
      ctx.restore();

      // Subtle bevel shine & selection highlight
      ctx.strokeStyle = isSel ? '#fbbf24' : (isHov ? 'rgba(251, 191, 36, 0.65)' : cloth ? '#f6c453' : 'rgba(255, 224, 185, 0.22)');
      ctx.lineWidth = isSel ? 3 : 1.4;
      rRect(t.x - t.w / 2, t.y - t.h / 2, t.w, t.h, 12);
      ctx.stroke();

      // Food plates (deplete as guests eat)
      for (const p of t.foodPlates) {
        const px = t.x + p.ox, py = t.y + p.oy;
        if (p.type === 'drink') {
          ctx.fillStyle = 'rgba(255,255,255,0.28)';
          ctx.beginPath(); ctx.arc(px, py, 5.5, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = p.color;
          ctx.beginPath(); ctx.arc(px, py, 4.2 * (1 - p.eaten * 0.7), 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.fillStyle = '#f8fafc';
          ctx.beginPath(); ctx.arc(px, py, 8.5, 0, Math.PI * 2); ctx.fill();
          if (p.eaten < 0.92) {
            ctx.fillStyle = p.color;
            ctx.beginPath(); ctx.arc(px, py, 6.4 * (1 - p.eaten * 0.78), 0, Math.PI * 2); ctx.fill();
          }
        }
      }
    }
  }
  function drawCharacter(ent, opts) {
    ctx.save();
    ctx.translate(ent.x, ent.y);

    // Soft ground drop shadow
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath(); ctx.ellipse(2, 4, 15, 11, 0, 0, Math.PI * 2); ctx.fill();

    ctx.rotate(ent.angle + (ent.path && ent.path.length ? Math.sin(ent.stepPhase) * 0.07 : 0));
    const breathe = 1 + Math.sin(state.time * 2.2 + (opts.seed || 0)) * 0.018 - (opts.sit || 0) * 0.06;
    ctx.scale(breathe, breathe);

    // Animated stepping feet when walking
    const isMoving = ent.path && ent.path.length > 0;
    if (isMoving) {
      const stride = Math.sin(ent.stepPhase) * 6;
      ctx.fillStyle = '#18181b';
      ctx.beginPath(); ctx.ellipse(stride, -6, 4.5, 3, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(-stride, 6, 4.5, 3, 0, 0, Math.PI * 2); ctx.fill();
    }

    // Arms
    ctx.strokeStyle = opts.shirt; ctx.lineWidth = 5; ctx.lineCap = 'round';
    const swing = isMoving ? Math.sin(ent.stepPhase) * 4.5 : 0;
    const eatOff = opts.eating ? Math.sin(ent.armPhase * 2) * 3.5 : 0;

    if (opts.carryingTray) {
      ctx.beginPath(); ctx.moveTo(2, -11); ctx.lineTo(14, -7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(2, 11); ctx.lineTo(14, 7); ctx.stroke();
      // Steaming food tray
      ctx.fillStyle = '#18181b';
      ctx.beginPath(); ctx.arc(17, 0, 12, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.fillStyle = '#f8fafc'; ctx.beginPath(); ctx.arc(15, -4, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d97706'; ctx.beginPath(); ctx.arc(19, 4, 3.8, 0, Math.PI * 2); ctx.fill();
    } else if (opts.holdingMenu) {
      ctx.beginPath(); ctx.moveTo(2, -11); ctx.lineTo(12, -5); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(2, 11); ctx.lineTo(12, 5); ctx.stroke();
      ctx.fillStyle = '#7c2d12';
      rRect(11, -8, 6, 16, 1.5);
      ctx.fill();
    } else if (opts.waving) {
      ctx.beginPath(); ctx.moveTo(2, -11); ctx.lineTo(10, -16 + Math.sin(state.time * 10) * 3); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(2, 11); ctx.lineTo(8, 10); ctx.stroke();
    } else if (opts.wiping) {
      const sw = Math.sin(state.time * 14) * 7;
      ctx.beginPath(); ctx.moveTo(2, 10); ctx.lineTo(14, sw); ctx.stroke();
      ctx.fillStyle = '#e0f2fe'; ctx.fillRect(13, sw - 3, 6, 6);
    } else if (opts.meal) {
      // এক হাত প্লেট থেকে মুখে ওঠে, অন্য হাত টেবিলে
      const bite = Math.max(0, Math.sin(state.time * 2.4 + opts.seed)) ** 2;
      const hx = 19 - 9 * bite, hy = -9 + 7 * bite;
      ctx.beginPath(); ctx.moveTo(0, -11); ctx.quadraticCurveTo(13, -15 + 4 * bite, hx, hy); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, 11); ctx.lineTo(13, 9); ctx.stroke();
      ctx.fillStyle = opts.skin;
      ctx.beginPath(); ctx.arc(hx, hy, 3, 0, Math.PI * 2); ctx.arc(13, 9, 3, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(4 + swing + eatOff, -12); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, 11); ctx.lineTo(4 - swing, 12); ctx.stroke();
      if (opts.holdingNotepad) {
        ctx.fillStyle = '#fef3c7'; ctx.fillRect(9, 6, 6, 8);
      }
    }

    // Shoulders / Torso
    ctx.fillStyle = opts.shirt;
    ctx.beginPath(); ctx.ellipse(0, 0, 10.5, 15.5, 0, 0, Math.PI * 2); ctx.fill();
    if (opts.apron) {
      ctx.fillStyle = opts.apron;
      ctx.beginPath(); ctx.ellipse(3, 0, 7, 12, 0, -Math.PI / 2, Math.PI / 2); ctx.fill();
    }

    // Head
    ctx.fillStyle = opts.skin;
    ctx.beginPath(); ctx.arc(1, 0, 9.5, 0, Math.PI * 2); ctx.fill();

    // Hair / Hijab / Cap / Chef Toque
    if (opts.isChef) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(-1, 0, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.2; ctx.stroke();
    } else if (opts.hairStyle === 2) {
      // Hijab
      ctx.fillStyle = '#be185d';
      ctx.beginPath(); ctx.arc(-1, 0, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = opts.skin;
      ctx.beginPath(); ctx.arc(4, 0, 5.5, -Math.PI / 2, Math.PI / 2); ctx.fill();
    } else if (opts.hairStyle === 3) {
      // Cap
      ctx.fillStyle = '#1e3a8a';
      ctx.beginPath(); ctx.arc(0, 0, 9.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(6, -6, 6, 12);
    } else {
      ctx.fillStyle = opts.hair;
      ctx.beginPath(); ctx.arc(-1.5, 0, 9.2, Math.PI * 0.45, Math.PI * 1.55); ctx.fill();
      if (opts.hairStyle === 1) {
        ctx.beginPath(); ctx.arc(-10, 0, 4.2, 0, Math.PI * 2); ctx.fill();
      }
    }

    // Subtle glasses
    if (opts.hasGlasses) {
      ctx.strokeStyle = '#18181b'; ctx.lineWidth = 1.1;
      ctx.strokeRect(7, -5.5, 3, 4);
      ctx.strokeRect(7, 1.5, 3, 4);
    }

    ctx.restore();
  }
  function drawCashierDesk() {
    const c = CASHIER;
    const isSel = state.selectedTarget?.type === 'cashier';
    const isHov = state.hoverTarget?.type === 'cashier';

    if (isSel || isHov) {
      ctx.strokeStyle = isSel ? '#fbbf24' : 'rgba(251, 191, 36, 0.55)';
      ctx.lineWidth = 3;
      rRect(c.x - 4, c.y - 4, c.w + 8, c.h + 8, 12);
      ctx.stroke();
    }

    // Black leather ergonomic swivel chair behind desk
    ctx.save();
    ctx.translate(c.seatX - 10, c.seatY);
    ctx.fillStyle = '#18181b';
    ctx.beginPath(); ctx.arc(0, 0, 19, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3f3f46';
    rRect(-20, -16, 11, 32, 5);
    ctx.fill();
    ctx.restore();

    // L-Shaped Dark Walnut/Wood Counter
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.48)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 5;
    const dGrad = ctx.createLinearGradient(c.x, c.y, c.x + c.w, c.y + c.h);
    dGrad.addColorStop(0, '#3a2316');
    dGrad.addColorStop(0.5, '#523422');
    dGrad.addColorStop(1, '#26150d');
    ctx.fillStyle = dGrad;
    // Top leg of L-counter
    rRect(c.x, c.y, c.w, 40, 7);
    ctx.fill();
    // Right customer-facing leg of L-counter
    rRect(c.x + c.w - 58, c.y, 58, c.h, 7);
    ctx.fill();
    // Bottom return
    rRect(c.x, c.y + c.h - 32, c.w, 32, 7);
    ctx.fill();
    ctx.restore();

    // Glowing Angled POS Computer Monitor
    const mx = c.x + c.w - 36;
    const my = c.seatY - 12;
    ctx.fillStyle = '#0f172a';
    rRect(mx - 10, my - 22, 22, 44, 3);
    ctx.fill();

    const gA = 0.25 + state.cashier.monitorFlicker * 0.25;
    const mg = ctx.createRadialGradient(mx, my, 2, mx, my, 38);
    mg.addColorStop(0, state.cashier.monitorFlash > 0.1 ? `rgba(52, 211, 153, ${gA + 0.2})` : `rgba(56, 189, 248, ${gA})`);
    mg.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = mg;
    ctx.beginPath(); ctx.arc(mx, my, 38, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = '#38bdf8'; ctx.fillRect(mx - 6, my - 15, 3, 14 + Math.sin(state.time * 5) * 3);
    ctx.fillStyle = '#34d399'; ctx.fillRect(mx - 1, my - 15, 3, 20 + Math.cos(state.time * 4) * 3);
    ctx.fillStyle = '#fbbf24'; ctx.fillRect(mx + 4, my - 15, 3, 11);

    // Keyboard & Mouse
    ctx.fillStyle = '#1e293b';
    rRect(mx - 24, my - 14, 10, 28, 2);
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.beginPath(); ctx.ellipse(mx - 19, my + 24, 5, 3.5, 0, 0, Math.PI * 2); ctx.fill();

    // Thermal Receipt Printer + Ejecting Paper Slip
    const py = my + 38;
    ctx.fillStyle = '#18181b';
    rRect(mx - 8, py, 18, 20, 3);
    ctx.fill();
    if (state.cashier.receiptAnim > 0.05) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(mx + 8, py + 3, 15 * state.cashier.receiptAnim, 14);
    }

    // Sliding Cash Drawer
    ctx.fillStyle = state.cashier.drawerAnim > 0.1 ? '#10b981' : '#27272a';
    rRect(mx - 12, my - 56, 22 + state.cashier.drawerAnim * 8, 28, 3);
    ctx.fill();

    // bKash / Nagad QR Standee on customer side
    ctx.fillStyle = '#e11d48';
    rRect(c.x + c.w - 14, c.y + 48, 11, 16, 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(c.x + c.w - 12, c.y + 51, 7, 7);

    // Architectural Label
    ctx.fillStyle = 'rgba(255, 226, 185, 0.88)';
    ctx.font = '800 9.5px Inter, sans-serif';
    ctx.fillText('CASHIER / COUNTER', c.x + 12, c.y + c.h - 12);
  }
  function drawCashierCharacter() {
    const ca = state.cashier;
    ctx.save();
    ctx.translate(ca.x, ca.y);

    // Shoulders
    ctx.fillStyle = '#1e293b';
    ctx.beginPath(); ctx.ellipse(0, 0, 11, 17, 0, 0, Math.PI * 2); ctx.fill();

    // Alternating animated typing hands reaching right toward keyboard
    const typing = ca.typingTimer > 0;
    const lX = typing ? 15 + Math.sin(ca.handPhase) * 3.2 : 12;
    const rX = typing ? 15 + Math.cos(ca.handPhase + 0.8) * 3.2 : 12;
    const rY = ca.mouseTimer > 0 ? 15 : 8;

    ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 5.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(3, -12); ctx.lineTo(lX, -9); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(3, 12); ctx.lineTo(rX, rY); ctx.stroke();

    ctx.fillStyle = '#e5b287';
    ctx.beginPath(); ctx.arc(lX + 2, -9, 3.8, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(rX + 2, rY, 3.8, 0, Math.PI * 2); ctx.fill();

    // Head
    ctx.rotate(ca.headAngle);
    ctx.fillStyle = '#e5b287'; ctx.beginPath(); ctx.arc(0, 0, 10.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1b1512'; ctx.beginPath(); ctx.arc(-2, 0, 10, Math.PI * 0.5, Math.PI * 1.5); ctx.fill();
    ctx.restore();
  }
  function drawPlants() {
    for (const p of state.plants) {
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath(); ctx.arc(p.x + 2, p.y + 3, p.r + 2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#78350f';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.64, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 7; i++) {
        const ang = (Math.PI * 2 * i) / 7 + Math.sin(state.time * 0.7 + p.x) * 0.04;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(ang);
        ctx.fillStyle = i % 2 === 0 ? '#15803d' : '#16a34a';
        ctx.beginPath();
        ctx.ellipse(p.r * 0.44, 0, p.r * 0.5, p.r * 0.23, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  const at = el => (/translate\(([-\d.]+)[ ,]+([-\d.]+)\)/.exec(el.getAttribute('transform') || '') || []).slice(1).map(Number);
  const box = (x, y, w, h, r, fill, line, lw = 2) => {
    rRect(x, y, w, h, r);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (line) { ctx.strokeStyle = line; ctx.lineWidth = lw; ctx.stroke(); }
  };
  const dot = (x, y, r, fill) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); };
  const text = (t, x, y, color, size = 11, align = 'center') => {
    ctx.fillStyle = color; ctx.font = `800 ${size}px "Hind Siliguri", sans-serif`; ctx.textAlign = align; ctx.fillText(t, x, y);
  };

  // ঘড়ি অনুযায়ী বাইরের আলো: ভোর, সকাল, দুপুর, বিকেল, রাত
  function sky() {
    const now = new Date(), h = now.getHours() + now.getMinutes() / 60;
    if (h >= 5 && h < 7) return { key: 'dawn', beam: '255,184,140', power: .34, reach: 170, slant: 60, glass: '#f9b48a', dim: .1, lamp: .7 };
    if (h >= 7 && h < 11) return { key: 'morning', beam: '255,232,180', power: .38, reach: 160, slant: 45, glass: '#a5dcff', dim: 0, lamp: .45 };
    if (h >= 11 && h < 16) return { key: 'noon', beam: '255,250,225', power: .42, reach: 115, slant: 8, glass: '#7dd3fc', dim: 0, lamp: .4 };
    if (h >= 16 && h < 18.5) return { key: 'sunset', beam: '255,146,60', power: .45, reach: 200, slant: -55, glass: '#fb9a4b', dim: .08, lamp: .75 };
    return { key: 'night', beam: '140,175,255', power: .2, reach: 110, slant: -20, glass: '#1e3a6e', dim: .27, lamp: 1 };
  }
  const WINDOWS = [[415, 280], [830, 188]];

  function room() {
    const FLOOR = new Path2D('M85 168H578V235H692V322H773V442H692V760H773V1063H85Z');
    ctx.save(); ctx.clip(FLOOR);
    ctx.fillStyle = '#8a6646'; ctx.fillRect(46, 154, 742, 920);
    // প্রতিটি তক্তার আলাদা রং ও কাঠের আঁশ
    const tones = ['#8f6a49', '#856140', '#93704f', '#805d3e', '#8a6545'];
    for (let y = 168, row = 0; y < 1063; y += 24, row++) {
      for (let x = 85 + (row % 2) * 45 - 90, i = 0; x < 773; x += 90, i++) {
        ctx.fillStyle = tones[(row * 7 + i * 3) % tones.length]; ctx.fillRect(x, y, 90, 24);
        ctx.fillStyle = 'rgba(60,34,14,.13)';
        ctx.fillRect(x + 8 + (row * 13 + i * 29) % 30, y + 6, 34, 1);
        ctx.fillRect(x + 20 + (row * 31 + i * 11) % 40, y + 16, 26, 1);
      }
    }
    ctx.strokeStyle = 'rgba(50,28,12,.3)'; ctx.lineWidth = 1;
    for (let y = 168, row = 0; y < 1063; y += 24, row++) {
      ctx.beginPath(); ctx.moveTo(85, y); ctx.lineTo(773, y);
      for (let x = 85 + (row % 2) * 45; x < 773; x += 90) { ctx.moveTo(x, y); ctx.lineTo(x, y + 24); }
      ctx.stroke();
    }
    // রাতে ঘর একটু আবছা, তাতে বাতিগুলো ফুটে ওঠে
    const out = sky();
    if (out.dim) { ctx.fillStyle = `rgba(12,14,44,${out.dim})`; ctx.fillRect(46, 154, 742, 920); }
    // জানালা দিয়ে আসা আলো, বেলা অনুযায়ী রং ও হেলে পড়া
    WINDOWS.forEach(([y, h]) => {
      const sun = ctx.createLinearGradient(85, 0, 85 + out.reach, 0);
      sun.addColorStop(0, `rgba(${out.beam},${out.power})`); sun.addColorStop(1, `rgba(${out.beam},0)`);
      ctx.fillStyle = sun;
      for (let i = 0; i < 3; i++) { // জানালার তিন পাল্লা দিয়ে তিন ফালি
        const top = y + i * h / 3 + 5, size = h / 3 - 10;
        ctx.beginPath();
        ctx.moveTo(85, top); ctx.lineTo(85 + out.reach, top + out.slant);
        ctx.lineTo(85 + out.reach, top + size + out.slant + 14); ctx.lineTo(85, top + size);
        ctx.fill();
      }
    });
    // দেয়ালের গোড়ায় হালকা ছায়া
    ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 22;
    ctx.strokeStyle = '#1e242c'; ctx.lineWidth = 14; ctx.stroke(FLOOR);
    ctx.restore();
    // কিচেন
    for (let y = 172, r = 0; y < 321; y += 22, r++) for (let x = 89, c = 0; x < 388; x += 23, c++) {
      ctx.fillStyle = (r + c) % 2 ? '#cbd5e1' : '#e2e8f0'; ctx.fillRect(x, y, Math.min(23, 388 - x), Math.min(22, 321 - y));
    }
    box(103, 180, 190, 38, 5, '#94a3b8'); box(114, 184, 160, 30, 4, '#181b20');
    box(342, 186, 34, 60, 4, '#cbd5e1', '#64748b');
    ctx.fillStyle = '#64748b'; ctx.fillRect(345, 214, 28, 2); ctx.fillRect(367, 195, 3, 12); ctx.fillRect(367, 222, 3, 16); // ফ্রিজ
    box(303, 180, 32, 30, 3, '#94a3b8', '#64748b', 1); dot(319, 195, 9, '#64748b'); box(317, 180, 4, 11, 1, '#e2e8f0'); // সিঙ্ক
    box(352, 252, 26, 60, 4, '#64748b');
    // ওয়াশরুম
    ctx.fillStyle = '#cbd5e1'; ctx.fillRect(388, 172, 186, 149);
    [424, 470].forEach(x => { box(x - 19, 180, 38, 24, 5, '#334155'); ctx.fillStyle = '#7dd3fc'; ctx.fillRect(x - 13, 180, 26, 3); dot(x, 193, 8, '#f8fafc'); });
    [180, 228].forEach(y => { box(510, y, 60, 44, 4, '#9ca9b8', '#1e293b', 3); dot(543, y + 22, 9, '#fff'); box(553, y + 11, 8, 22, 2, '#fff'); });
    box(478, 298, 86, 18, 4, '#475569'); text('WASHROOM', 521, 311, '#e2e8f0', 10);
    // দেয়াল, জানালা, দরজা
    const line = (d, color, w) => { ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke(new Path2D(d)); };
    line('M85 415V168H578V235H692V322H773V442H692V650M692 730V760H773V782M773 865V1063H85V1018M85 830V695M85 321H325M368 321H408M450 321H578V168M388 168V321', '#1e242c', 13);
    line('M85 168H578V235H692V322H773V442M773 865V1063H85', 'rgba(255,255,255,.09)', 3);
    line('M85 415V695M85 830V1018', out.glass, 7);
    line('M85 415V695M85 830V1018', 'rgba(255,255,255,.55)', 1.5);
    WINDOWS.forEach(([y, h]) => {
      for (let i = 1; i < 3; i++) box(80, y + i * h / 3 - 2, 11, 4, 1, '#d8c3a5');
      if (out.key === 'night') for (let i = 0; i < 6; i++) dot(83 + (i * 7) % 5, y + 14 + i * h / 6, 1, '#fff'); // তারা
      [y - 4, y + h + 4].forEach(cy => { // দুই পাশে গুটানো পর্দা
        [[92, 9], [98, 7], [103, 5]].forEach(([x, r]) => dot(x, cy, r, '#8f2a1c'));
        box(94, cy - 2, 8, 4, 2, '#f6c453');
      });
    });
  }

  const DOORS = [[692, 690, Math.PI / 2, 80, true], [773, 823, Math.PI / 2, 83], [346.5, 321, Math.PI, 43], [429, 321, Math.PI, 42]]
    .map(([x, y, turn, w, mat]) => ({ x, y, turn, w, mat, openAmt: 0 }));
  function doors(dt) {
    const near = [...floor.querySelectorAll('.fl-people > g')].filter(g => g.style.display !== 'none').map(at);
    for (const d of DOORS) {
      const want = near.some(([x, y]) => Math.hypot(x - d.x, y - d.y) < 62) ? 1 : 0;
      d.openAmt += Math.max(-dt * 2, Math.min(dt * 3.5, want - d.openAmt));
      const half = d.w / 2, swing = d.openAmt * 1.35;
      ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.turn);
      if (d.mat) { box(-38, 9, 76, 22, 4, '#472c1c', 'rgba(251,191,36,.55)', 1); text('ENTRANCE', 0, 24, '#ffe8c6', 10); }
      for (const side of [-1, 1]) { // দুই পাল্লা
        ctx.save(); ctx.translate(side * half, 0); ctx.rotate(-side * swing);
        const px = side < 0 ? 0 : -(half - 1);
        ctx.fillStyle = 'rgba(186,230,253,.55)'; ctx.fillRect(px, -4, half - 1, 8);
        ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 2.5; ctx.strokeRect(px, -4, half - 1, 8);
        ctx.restore();
      }
      ctx.restore();
    }
  }

  function flames() {
    [134, 174, 214, 254].forEach((x, i) => {
      dot(x, 199, 12 + Math.sin(state.time * 15 + i * 1.9) * 1.6, i % 2 ? 'rgba(56,189,248,.35)' : 'rgba(251,146,60,.4)');
      dot(x, 199, 9, '#b45309');
      dot(x, 199, 10, i % 2 ? '#475569' : '#94a3b8'); dot(x, 199, 7, ['#b45309', '#e8d9a8', '#7c2d12', '#4d7c0f'][i]);
      box(x - 2, 207, 4, 9, 2, '#1f2937'); // হাঁড়ির হাতল
      const k = (state.time * 0.6 + i * 0.27) % 1;
      dot(x + Math.sin(k * 6) * 3, 192 - k * 20, 4 + k * 5, `rgba(255,255,255,${0.45 * (1 - k)})`);
    });
  }

  // দেয়াল ঘেঁষে ঝোলানো ছোট ছোট বাতি
  const STRINGS = [
    [[96, 331], [318, 331]], [[458, 331], [586, 331]], [[586, 244], [682, 244]], [[682, 331], [762, 331]],
    [[762, 334], [762, 432]], [[682, 450], [682, 640]], [[762, 872], [762, 1052]],
    [[96, 705], [96, 815]], [[96, 1052], [606, 1052]]
  ];
  const BULBS = STRINGS.flatMap(([[x1, y1], [x2, y2]]) => {
    const len = Math.hypot(x2 - x1, y2 - y1), spans = Math.max(1, Math.round(len / 70)), list = [];
    const flat = y1 === y2;
    for (let s = 0; s < spans; s++) for (let i = 0; i < 4; i++) { // প্রতি ঝুলে ৪টি বাতি
      const t = (s + i / 4) / spans, sag = Math.sin(i / 4 * Math.PI) * 6;
      list.push([x1 + (x2 - x1) * t + (flat ? 0 : (x1 < 400 ? sag : -sag)), y1 + (y2 - y1) * t + (flat ? (y1 > 700 ? -sag : sag) : 0)]);
    }
    list.push([x2, y2]);
    return [list];
  });
  const LAMPS = [[96, 370], [96, 762], [682, 545], [762, 385], [762, 940], [330, 1052]];
  const COLORS = ['255,205,90', '255,110,90', '255,205,90', '110,230,140', '255,205,90', '110,190,255'];
  const calmLights = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function lights() {
    const out = sky(), t = calmLights ? 0 : state.time;
    // বাতিদান: গোল উষ্ণ আলো
    LAMPS.forEach(([x, y], i) => {
      const r = 26 + 30 * out.lamp + Math.sin(t * 1.3 + i) * 1.5;
      const g = ctx.createRadialGradient(x, y, 3, x, y, r);
      g.addColorStop(0, `rgba(255,196,100,${.5 * out.lamp})`); g.addColorStop(1, 'rgba(255,196,100,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      dot(x, y, 6.5, '#3b2415'); dot(x, y, 4, '#ffdc8a');
    });
    let n = 0;
    BULBS.forEach(list => {
      ctx.beginPath(); list.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.strokeStyle = 'rgba(20,12,6,.75)'; ctx.lineWidth = 1; ctx.stroke();
      list.forEach(([x, y]) => {
        const c = COLORS[n % COLORS.length], on = .65 + .35 * Math.sin(t * 2.6 + n * 1.7);
        dot(x, y, 4.5 + 5 * out.lamp, `rgba(${c},${.2 * on * out.lamp})`);
        dot(x, y, 2.6, `rgba(${c},${.55 + .45 * on})`);
        dot(x - .7, y - .7, .9, 'rgba(255,255,255,.85)');
        n++;
      });
    });
  }

  // সদ্য পরিবেশন করা খাবার থেকে ধোঁয়া
  function steam(tables) {
    tables.forEach(el => {
      const id = el.dataset.t, p = at(el);
      if (!since[id] || state.time - since[id] > 25 || !p.length) return;
      const fade = 1 - (state.time - since[id]) / 25;
      [-31, 31].forEach((ox, i) => {
        const k = (state.time * 0.7 + i * 0.45) % 1;
        dot(p[0] + (p[0] > 600 ? ox * 0.6 : ox) + Math.sin(k * 7) * 3, p[1] - 12 - k * 18, 2.5 + k * 3.5, `rgba(255,255,255,${0.38 * (1 - k) * fade})`);
      });
    });
  }

  // কিচেনের পার্সেল ডেস্ক: কাউন্টার, প্যাকেট, আর চলমান বিল থাকলে টাকা ও সময়
  function parcelDesk(el, x, y, busy) {
    const active = el.classList.contains('now') || el.matches(':hover');
    box(x - 35, y - 22, 70, 44, 6, busy ? '#b32f22' : '#7a4a2a', active ? '#f59e0b' : '#3f2315', active ? 4 : 2);
    box(x + 15, y - 17, 15, 14, 2, '#e7c58f', '#8a6646'); // কাগজের প্যাকেট
    text(el.querySelector('.no').textContent, x - 7, busy ? y - 5 : y + 7, '#fff7e6', 19);
    if (!busy) return;
    const amt = el.querySelector('.amt')?.textContent, wait = el.querySelector('.fl-wait text')?.textContent;
    if (amt) text(amt, x, y + 16, '#fff', 14);
    if (wait) { box(x - 26, y + 22, 52, 18, 9, '#ffd45c'); text(wait, x, y + 35, '#14181c', 13); }
  }

  function table(el) {
    const id = el.dataset.t, p = at(el);
    if (!/^\d+$/.test(id) || !p.length) return;
    const [x, y] = p, busy = el.classList.contains('busy'), small = x > 600, S = small ? 0.66 : 0.68;
    const w = small ? 76 : 124, h = 60, chairs = [];
    const chair = (ox, oy, angle) => chairs.push({ ox, oy, angle, slide: busy ? 1 : 0 });
    for (const ox of small ? [0] : [-28, 28]) { chair(ox, -h / 2 - 13, Math.PI / 2); chair(ox, h / 2 + 13, -Math.PI / 2); }
    if (x > 250) { chair(-w / 2 - 13, 0, 0); chair(w / 2 + 13, 0, Math.PI); }
    if (isParcelNo(id)) return parcelDesk(el, x, y, busy);
    const served = busy && (window.fpServed?.has(id) ?? true);
    since[id] = served ? since[id] || state.time : 0;
    const eaten = Math.min(0.9, (state.time - since[id]) / 300);
    const foodPlates = served ? (small ? [[-29, -16, '#d97706'], [29, -16, '#65a30d']] : [[-47, -15, '#d97706'], [47, -15, '#b91c1c'], [-47, 13, '#ca8a04'], [47, 13, '#65a30d']])
      .map(([ox, oy, color]) => ({ ox, oy, color, eaten })) : [];
    state.tables = [{ id: 'T' + id, x: 0, y: 0, w, h, chairs, foodPlates, status: busy ? 'eating' : 'free' }];
    state.selectedTarget = el.classList.contains('now') ? { type: 'table', id: 'T' + id } : null;
    state.hoverTarget = el.matches(':hover') ? { type: 'table', id: 'T' + id } : null;
    // টেবিলের ওপর ঝোলানো বাতির উষ্ণ আলো
    const glow = ctx.createRadialGradient(x, y, 8, x, y, small ? 48 : 68);
    glow.addColorStop(0, 'rgba(255,214,140,.22)'); glow.addColorStop(1, 'rgba(255,214,140,0)');
    ctx.fillStyle = glow; ctx.fillRect(x - 70, y - 70, 140, 140);
    ctx.save(); ctx.translate(x, y); ctx.scale(S, S); ctx.textAlign = 'left'; drawTablesAndChairs(); ctx.restore();
    // কাঠের আঁশ
    ctx.fillStyle = 'rgba(255,220,180,.09)';
    const half = w * S / 2 - 8;
    [-12, 9, 15].forEach(oy => ctx.fillRect(x - half, y + oy, half * 2, 1));
    if (!busy) { // ফাঁকা টেবিলে টিস্যু বক্স, লবণ ও পানির জগ
      const side = small ? 18 : 30;
      box(x - side - 5, y - 6, 11, 12, 2, '#e9dfcd', '#b9a88c', 1);
      dot(x - side, y, 2.5, '#fff');
      dot(x + side, y - 4, 5.5, 'rgba(190,230,250,.75)'); dot(x + side, y - 4, 2.5, '#e0f2fe');
      dot(x + side - 2, y + 8, 2.8, '#f8fafc'); dot(x + side + 5, y + 8, 2.8, '#b91c1c');
    }
    if (!busy) { text(id, x, y + 7, '#fbeed6', 21); return; }
    const amt = el.querySelector('.amt')?.textContent, wait = el.querySelector('.fl-wait text')?.textContent;
    // চলতি বিলের টেবিল: লাল চাদর ও সোনালি বর্ডার, ভেতরে নম্বর আর টাকা
    const th = h * S;
    text(id, x, y - 4, '#ffdfa8', 13);
    if (amt) text(amt, x, y + 14, '#fff', 16);
    if (wait) { // সময়: টেবিলের নিচের কিনারায় ছোট গাঢ় ট্যাগ
      box(x - 21, y + th / 2 - 3, 42, 15, 7.5, '#1d140d', '#f6c453', 1);
      text(wait, x, y + th / 2 + 8.5, '#ffe6b0', 11);
    }
  }

  // ছোট নাম: "মো:" বাদ, প্রথম অংশ; দুজনের এক হলে পরের অংশের আদ্যক্ষর
  const parts = n => { const p = n.split(/\s+/).filter(w => !/^(মো[:ঃ.]?|মোঃ|মোহাম্মদ|md\.?|mr\.?)$/i.test(w)); return p.length ? p : [n]; };
  // একই প্রথম নাম দুজনের হলে প্রথমজন সেটাই, পরেরজন দ্বিতীয় নাম
  function short(name) {
    const [first, next] = parts(name);
    const same = [...floor.querySelectorAll('.fl-people > g[data-name]')].map(g => g.dataset.name).filter(n => parts(n)[0] === first);
    return same.indexOf(name) > 0 && next ? next : first;
  }
  function tag(name, x = 0, y = 26) {
    if (name.includes('বাবুর্চি')) return;
    const text = short(name);
    ctx.font = '700 12px "Hind Siliguri", "Noto Sans Bengali", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.strokeStyle = '#2b1a0f'; ctx.strokeText(text, x, y);
    ctx.fillStyle = '#fff7e6'; ctx.fillText(text, x, y);
  }
  function people() {
    floor.querySelectorAll('.fl-people > g').forEach(g => {
      const body = g.querySelector('.body'), p = at(g);
      if (!body || !p.length || g.style.display === 'none') return;
      const shirt = body.querySelector(':scope > ellipse').getAttribute('fill'), stride = +g.querySelector('.f1').getAttribute('cx') || 0;
      const tray = g.querySelector('.tray'), chef = shirt === '#f8fafc';
      const angle = (+(/rotate\(([-\d.]+)/.exec(body.getAttribute('transform') || '') || [0, 0])[1]) * Math.PI / 180;
      const ent = { x: 0, y: 0, angle: angle + (g.dataset.talk ? Math.sin(state.time * 5) * 0.14 : 0), path: stride ? [1] : [], stepPhase: Math.asin(Math.max(-1, Math.min(1, stride / 6))), armPhase: state.time * 2 };
      ctx.save(); ctx.translate(...p); ctx.scale(0.95, 0.95);
      drawCharacter(ent, { shirt, skin: body.querySelector('circle').getAttribute('fill'), hair: body.querySelector(':scope > path:not(.arms)')?.getAttribute('fill') || '#1b1512',
        isChef: chef, hairStyle: +g.dataset.style || 0, hasGlasses: !!g.dataset.glasses, holdingNotepad: !!g.dataset.pad, meal: !!g.dataset.meal, sit: +g.dataset.sit || 0, seed: +g.dataset.seed || 0, apron: tray ? '#1e293b' : chef ? '#e2e8f0' : null, carryingTray: tray && tray.getAttribute('display') !== 'none' });
      if (g.dataset.name) tag(g.dataset.name);
      ctx.restore();
    });
  }

  function overlay() {
    floor.querySelectorAll('.fl-say').forEach(g => {
      const p = at(g), t = g.querySelector('text')?.textContent;
      if (!p.length || !t) return;
      ctx.font = '700 12px "Hind Siliguri", sans-serif';
      const w = ctx.measureText(t).width + 30, x = Math.max(48, Math.min(786 - w, p[0] - w / 2)), y = p[1] < 240 ? 327 : p[1] - 30; // কিচেনের কথা চুলা না ঢেকে দরজার বাইরে
      box(x, y, w, 23, 11, 'rgba(20,14,10,.94)', '#f6c453', 1.4);
      dot(x + 11, y + 11.5, 3, '#fbbf24'); text(t, x + 20, y + 16, '#fff', 12, 'left');
    });
    floor.querySelectorAll('.fl-money text').forEach(t => text(t.textContent, 660, 945 - (state.time * 20) % 8, '#4ade80', 20));
  }

  let last = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    state.time += dt; last = now;
    const svg = floor.querySelector('svg.fl-room');
    if (!svg) return;
    if (cv.parentNode !== floor) { floor.style.position = 'relative'; floor.appendChild(cv); floor.classList.add('fl-canvas'); }
    const r = svg.getBoundingClientRect(), f = floor.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1);
    if (!r.width || !r.height) return;
    Object.assign(cv.style, { left: r.left - f.left + floor.scrollLeft + 'px', top: r.top - f.top + floor.scrollTop + 'px', width: r.width + 'px', height: r.height + 'px' });
    const W = Math.round(r.width * d), H = Math.round(r.height * d);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const k = Math.min(W / 706, H / 916), view = [k, 0, 0, k, (W - 706 * k) / 2 - 76 * k, (H - 916 * k) / 2 - 158 * k];
    const tables = [...floor.querySelectorAll('.fl-table[data-t]')];
    const sign = [W, H, sky().key, document.fonts?.status, ...tables.map(t => t.textContent + t.classList.contains('busy') + t.classList.contains('now') + t.matches(':hover') + window.fpServed?.has(t.dataset.t))].join('|');
    if (sign !== cached) { // টেবিল বদলালে বা সেকেন্ডে একবার
      cached = sign;
      still.width = W; still.height = H;
      ctx = stillCtx; ctx.setTransform(...view);
      room(); drawPlants(); tables.forEach(table);
      ctx = main;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H); ctx.drawImage(still, 0, 0);
    ctx.setTransform(...view);
    const paid = !!floor.querySelector('.fl-money'), c = state.cashier;
    c.handPhase = state.time * 12; c.headAngle = Math.sin(state.time * 0.8) * 0.25; c.mouseTimer = state.time % 5 > 4 ? 1 : 0;
    c.monitorFlicker = Math.abs(Math.sin(state.time * 3)); c.typing = paid ? 1 : 0.5; c.armPhase = state.time * 9;
    c.monitorFlash = c.receiptAnim = c.drawerAnim = paid ? 1 : 0;
    lights();
    flames();
    steam(tables);
    // কাউন্টার উল্টো করে বসানো, যাতে কাস্টমারের দিক ঘরের দিকে থাকে
    ctx.save(); ctx.translate(626, 1062); ctx.rotate(-Math.PI / 2); ctx.scale(0.6, 0.6);
    const write = ctx.fillText; ctx.fillText = () => {};
    state.hoverTarget = floor.querySelector('.fl-till:is(:hover, :focus-visible)') ? { type: 'cashier' } : null;
    drawCashierDesk(); drawCashierCharacter(); ctx.fillText = write; ctx.restore();
    text('CASHIER', 698, 1057, '#ffe2b9', 10);
    doors(dt);
    people();
    overlay();
  }
  requestAnimationFrame(frame);
})();
