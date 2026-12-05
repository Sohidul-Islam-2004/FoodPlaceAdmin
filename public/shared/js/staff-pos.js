// কর্মী যোগ/সম্পাদনার ফর্মে "বিলিং/ক্যাশিয়ার পোর্টালে যুক্ত করবেন?" সুইচ।
// পদ ওয়েটার হলেই সুইচটি দেখা যায়; অন্য পদে লুকানো থাকে এবং মান false যায়।
// manager.js-এর ভেতরে হাত না দিয়ে কাজ করে: ফর্ম সংরক্ষণের অনুরোধে show_in_pos জুড়ে দেয়।
(function () {
  'use strict';

  const dlg = document.getElementById('dlg');
  const wrap = document.getElementById('posWrap');
  const box = document.getElementById('showInPos');
  const roleSel = document.getElementById('roleChoice');
  const customWrap = document.getElementById('customRoleWrap');
  const customRole = document.getElementById('customRole');
  const title = document.getElementById('dlgTitle');
  const form = dlg && dlg.querySelector('form');
  if (!dlg || !wrap || !box || !roleSel || !form) return;

  const style = document.createElement('style');
  style.textContent = `
    #dlg .pos-toggle { position: relative; display: flex; flex-direction: row; align-items: center; gap: .8rem; padding: .7rem .85rem; border: 1px solid #e5e9f2; border-radius: 12px; background: #f8fafc; cursor: pointer; }
    #dlg .pos-toggle[hidden] { display: none; }
    #dlg .pos-toggle input { position: absolute; opacity: 0; width: 0; height: 0; margin: 0; }
    #dlg .pos-sw { position: relative; flex: none; width: 42px; height: 24px; border-radius: 999px; background: #cbd5e1; transition: background .15s; }
    #dlg .pos-sw::after { content: ""; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0, 0, 0, .3); transition: transform .15s; }
    #dlg .pos-toggle input:checked + .pos-sw { background: var(--accent, #315fe8); }
    #dlg .pos-toggle input:checked + .pos-sw::after { transform: translateX(18px); }
    #dlg .pos-toggle input:focus-visible + .pos-sw { box-shadow: 0 0 0 3px rgba(49, 95, 232, .25); }
    #dlg .pos-txt { display: grid; gap: .1rem; font-size: .92rem; }
    #dlg .pos-txt small { color: #64748b; font-size: .76rem; font-weight: 400; }`;
  document.head.appendChild(style);

  // সার্ভারের নিয়মের (src/utils/roles.js) সাথে একই: কোন পদ ওয়েটার ধরা হবে
  const WORDS = ['waiter', 'ওয়েটার', 'ওয়েটার', 'পরিবেশন'].map(word => word.normalize('NFC'));
  const isWaiterText = text => {
    const key = String(text || '').normalize('NFC').replace(/[\u200c\u200d\s._()\-]/g, '').toLowerCase();
    return WORDS.some(word => key.includes(word));
  };
  function roleIsWaiter() {
    const option = roleSel.selectedOptions && roleSel.selectedOptions[0];
    const customShown = customWrap && !customWrap.hidden;
    return isWaiterText(roleSel.value) || isWaiterText(option && option.textContent) || !!(customShown && isWaiterText(customRole && customRole.value));
  }

  let known = false;   // সুইচের বর্তমান মান কর্মীর সংরক্ষিত তথ্য থেকে বা ম্যানেজার নিজে ঠিক করেছেন
  let closedAt = 0;
  const token = () => localStorage.getItem('token') || '';

  function sync() {
    const waiter = roleIsWaiter();
    wrap.hidden = !waiter;
    if (!waiter) box.checked = false;
  }

  box.addEventListener('change', () => { known = true; });
  ['change', 'input', 'click'].forEach(type => dlg.addEventListener(type, () => setTimeout(sync, 0), true));

  const readField = name => {
    const el = form.elements.namedItem(name);
    return el && typeof el.value === 'string' ? el.value.trim() : '';
  };

  // সম্পাদনার সময়: ফর্মে বসা তথ্য মিলিয়ে কর্মীকে চিনে সংরক্ষিত মান সুইচে দেখানো
  async function prefillFromSaved() {
    let list;
    try {
      const response = await origFetch('/manager/api/staff', { headers: { Authorization: 'Bearer ' + token() } });
      if (!response.ok) return;
      list = await response.json();
    } catch (_) { return; }
    const name = readField('name'), salary = Number(readField('salary')), phone = readField('phonePersonal');
    if (!name || !salary) return;
    const hits = list.filter(s => s.name === name && Number(s.salary) === salary && (!phone || (s.phonePersonal || '') === phone));
    if (hits.length !== 1 || known) return;
    sync();
    box.checked = !wrap.hidden && !!hits[0].show_in_pos;
    known = true;
  }

  function onOpen() {
    known = false;
    box.checked = false;
    sync();
    const adding = /যোগ/.test(title ? title.textContent : '');
    if (adding) { known = true; return; }
    [0, 60, 200].forEach(ms => setTimeout(sync, ms));
    [150, 450].forEach(ms => setTimeout(() => { if (!known && dlg.open) prefillFromSaved(); }, ms));
  }

  new MutationObserver(() => {
    if (dlg.open) onOpen();
    else closedAt = Date.now();
  }).observe(dlg, { attributes: true, attributeFilter: ['open'] });
  if (dlg.open) onOpen();

  // ---------- সংরক্ষণের অনুরোধে show_in_pos জুড়ে দেওয়া ----------
  const origFetch = window.fetch.bind(window);
  const STAFF_URL = /(?:^|\/)api\/staff(?:\/[0-9a-f]{24})?\/?(?:\?.*)?$/i;
  window.fetch = function (input, init) {
    try {
      const url = (typeof input === 'string' ? input : (input && input.url) || '').split('#')[0];
      const method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      const formOpen = dlg.open || Date.now() - closedAt < 5000;
      if (formOpen && (method === 'POST' || method === 'PUT') && init && typeof init.body === 'string' && STAFF_URL.test(url)) {
        const body = JSON.parse(init.body);
        if (body && (body.name !== undefined || body.salary !== undefined)) { // শুধু পুরো ফর্মের অনুরোধে; অন্য ছোট বদলে নয়
          const waiter = roleIsWaiter();
          if (method === 'POST') body.show_in_pos = waiter && box.checked;
          else if (!waiter) body.show_in_pos = false;
          else if (known) body.show_in_pos = box.checked;
          init = { ...init, body: JSON.stringify(body) };
        }
      }
    } catch (_) { /* অনুরোধ যেমন ছিল তেমনই যাবে */ }
    return origFetch(input, init);
  };
})();
