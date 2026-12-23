// স্টাফ পোর্টাল: ম্যানেজারের দেওয়া অনুমতি অনুযায়ী সাইডবারে অতিরিক্ত ট্যাব (মূল ভাণ্ডার, দোকান)।
// mainstock.js ও shops.js এখানে নিজেদের ট্যাব নিবন্ধন করে; অনুমতি থাকলেই বোতাম আসে।
(function () {
  if (!location.pathname.startsWith('/staff')) return;
  const tabs = [];
  let wrapped = false, busy = false;
  const portal = () => document.getElementById('portal');

  function wrap() {
    if (wrapped || typeof window.setPoTab !== 'function') return;
    wrapped = true;
    const base = window.setPoTab;
    window.setPoTab = function (tab) {
      base(tab);
      const main = document.querySelector('.po-main'); if (!main) return;
      tabs.forEach(t => {
        const on = tab === t.key;
        main.classList.toggle(t.cls, on);
        if (!t.added) return;
        if (on) { main.scrollTop = 0; t.show(); } else if (!t.sec || !t.sec.hidden) t.hide();
      });
    };
  }

  function addButton(nav, t) {
    if (nav.querySelector(`[data-potab="${t.key}"]`)) return;
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.potab = t.key;
    b.innerHTML = `${t.icon}<span>${t.label}</span>`;
    nav.appendChild(b);
    t.added = true;
  }

  async function setup() {
    const p = portal(), nav = document.querySelector('.po-nav');
    if (!p || p.hidden) { tabs.forEach(t => { if (t.added) { t.hide(); t.added = false; } }); return; }
    if (busy || !nav || nav.dataset.pt || !localStorage.ptoken) return;
    busy = true;
    try {
      const a = await portalApi('/access');
      const out = document.getElementById('poOut');
      if (a.manager && out && !document.getElementById('poManage')) {
        const b = document.createElement('button');
        b.type = 'button'; b.id = 'poManage'; b.className = 'btn ghost'; b.textContent = 'ব্যবস্থাপনা';
        b.onclick = () => { localStorage.token = localStorage.ptoken; location.href = '/manager/'; };
        out.before(b);
      }
      wrap();
      tabs.forEach(t => { if (a[t.need]) addButton(nav, t); });
    } catch { /* অনুমতি নেই বা নেট সমস্যা — ট্যাব আসবে না */ }
    nav.dataset.pt = '1'; busy = false;
  }

  window.PortalTabs = {
    add(t) { tabs.push(t); if (portal()) setup(); }
  };
  const p = portal(); if (!p) return;
  new MutationObserver(setup).observe(p, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  setup();
})();
