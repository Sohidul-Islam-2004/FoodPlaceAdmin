// কর্মীর পোর্টালে নিচের নেভ বার ("আমার হিসাব" ও "নোটিশ") এবং নোটিশ বোর্ড।
// staff.js-এর সাথে মেশে না; পোর্টাল দেখা গেলেই নিজে চালু হয়।
(function () {
  'use strict';

  const portal = document.getElementById('portal');
  const mainEl = portal && portal.querySelector('.po-main');
  if (!portal || !mainEl || !window.FoodPlaceAPI) return;

  const API = '/manager/api';
  const SEEN_KEY = 'fpNoticeSeen';
  const CACHE_KEY = 'fpNoticeCache';
  const POLL_MS = 60000;

  const ICON = {
    bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6M10 19a2 2 0 0 0 4 0"></path></svg>',
    pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17v5M8 3h8l-1.5 6.5L18 13H6l3.5-3.5L8 3z"></path></svg>',
    me: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2.5"></rect><path d="M8 3v4M16 3v4M3.5 10h17M9 15l2 2 4-4"></path></svg>',
    info: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 11v5M12 8h.01"></path></svg>'
  };

  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const token = () => localStorage.getItem('ptoken') || '';
  const bn = number => new Intl.NumberFormat('bn-BD').format(number);
  const full = value => new Date(value).toLocaleString('bn-BD', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  function ago(value) {
    const seconds = Math.max(0, (Date.now() - new Date(value).getTime()) / 1000);
    if (seconds < 60) return 'এইমাত্র';
    if (seconds < 3600) return bn(Math.floor(seconds / 60)) + ' মিনিট আগে';
    if (seconds < 86400) return bn(Math.floor(seconds / 3600)) + ' ঘণ্টা আগে';
    if (seconds < 7 * 86400) return bn(Math.floor(seconds / 86400)) + ' দিন আগে';
    return new Date(value).toLocaleDateString('bn-BD', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', year: 'numeric' });
  }

  // ---------- নিচের নেভ বার ----------
  const bottom = document.createElement('nav');
  bottom.className = 'nt-bottom nt';
  bottom.setAttribute('aria-label', 'প্রধান মেনু');
  bottom.innerHTML = `
    <button type="button" class="on" data-nt="me"><span class="pill">${ICON.me}</span><span>আমার হিসাব</span></button>
    <button type="button" data-nt="notice"><span class="pill">${ICON.bell}<i class="nt-badge" id="ntBadge" hidden></i></span><span>নোটিশ</span></button>`;
  portal.appendChild(bottom);
  portal.classList.add('nt-has-nav');

  const section = document.createElement('section');
  section.id = 'poNotice';
  section.className = 'nt';
  section.hidden = true;
  section.innerHTML = `
    <div class="nt-wrap">
      <header class="nt-pagehead"><h2>নোটিশ বোর্ড</h2><p id="ntSub">অফিসের সব ঘোষণা এখানে দেখুন</p></header>
      <div id="ntPushBar"></div>
      <div id="ntOffline" class="nt-offline" hidden>অফলাইন আছেন, আগে দেখা নোটিশ দেখানো হচ্ছে।</div>
      <div id="ntList"></div>
    </div>`;
  mainEl.appendChild(section);

  const badge = bottom.querySelector('#ntBadge');
  const pushBar = section.querySelector('#ntPushBar');
  const listEl = section.querySelector('#ntList');
  const offlineEl = section.querySelector('#ntOffline');
  const subEl = section.querySelector('#ntSub');
  let notices = [];
  let seenAtOpen = '';
  let timer = null;

  const seen = () => localStorage.getItem(SEEN_KEY) || '';
  const latest = () => notices.reduce((max, item) => (item.createdAt > max ? item.createdAt : max), '');
  const unread = () => notices.filter(item => item.createdAt > seen()).length;
  const markSeen = () => { if (notices.length) localStorage.setItem(SEEN_KEY, latest()); };

  function updateBadge() {
    const count = unread();
    badge.hidden = !count;
    badge.textContent = count > 99 ? '৯৯+' : bn(count);
    if (navigator.setAppBadge) (count ? navigator.setAppBadge(count) : navigator.clearAppBadge()).catch(() => { });
  }

  function show(which) {
    const isNotice = which === 'notice';
    portal.classList.toggle('nt-away', isNotice);
    section.hidden = !isNotice;
    bottom.querySelectorAll('button').forEach(item => item.classList.toggle('on', item.dataset.nt === which));
    if (isNotice) {
      seenAtOpen = seen(); // এই খোলায় যেগুলো নতুন ছিল সেগুলোতে "নতুন" চিহ্ন থাকবে
      render();
      markSeen();
      updateBadge();
      refreshPushBar();
    }
    window.scrollTo(0, 0);
  }

  bottom.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (target) show(target.dataset.nt);
  });

  // ---------- নোটিশ কার্ড ----------
  function card(item) {
    const long = (item.body || '').length > 180 || (item.body || '').split('\n').length > 4;
    return `
      <article class="nt-card nt-note${item.important ? ' imp' : ''}">
        <span class="nt-note-ico">${item.important ? ICON.pin : ICON.bell}</span>
        <div class="nt-note-main">
          <h3>${esc(item.title)}</h3>
          ${item.body ? `<p class="nt-note-body${long ? ' clamp' : ''}">${esc(item.body)}</p>` : ''}
          ${long ? '<button type="button" class="nt-more">আরও পড়ুন</button>' : ''}
          <div class="nt-note-meta">
            ${item.important ? '<span class="nt-chip pin">গুরুত্বপূর্ণ</span>' : ''}
            ${item.createdAt > seenAtOpen ? '<span class="nt-chip new">নতুন</span>' : ''}
            <span title="${esc(full(item.createdAt))}">${esc(ago(item.createdAt))}</span>
          </div>
        </div>
      </article>`;
  }

  function render() {
    const fresh = notices.filter(item => item.createdAt > seenAtOpen).length;
    subEl.textContent = notices.length
      ? `${bn(notices.length)}টি নোটিশ${fresh ? ` · ${bn(fresh)}টি নতুন` : ''}`
      : 'অফিসের সব ঘোষণা এখানে দেখুন';

    if (!notices.length) {
      listEl.innerHTML = `<div class="nt-empty"><span class="circle">${ICON.bell}</span><b>এখনো কোনো নোটিশ নেই</b><span>নতুন নোটিশ এলে এখানে দেখা যাবে।</span></div>`;
      return;
    }
    const important = notices.filter(item => item.important);
    const others = notices.filter(item => !item.important);
    const group = (label, items) => (items.length ? (label ? `<div class="nt-label">${label}</div>` : '') + `<div class="nt-list">${items.map(card).join('')}</div>` : '');
    const both = important.length && others.length;
    listEl.innerHTML = `<div class="nt-list" style="gap:1rem">${group(both ? 'গুরুত্বপূর্ণ' : '', important)}${group(both ? 'সাম্প্রতিক' : '', others)}</div>`;
  }

  listEl.addEventListener('click', event => {
    const more = event.target.closest('.nt-more');
    if (!more) return;
    const body = more.parentNode.querySelector('.nt-note-body');
    const open = body.classList.toggle('clamp');
    more.textContent = open ? 'আরও পড়ুন' : 'কম দেখুন';
  });

  async function fetchNotices() {
    if (!token()) return;
    try {
      const data = await FoodPlaceAPI.request(API + '/portal/notices', { headers: { Authorization: 'Bearer ' + token() } });
      notices = data.notices;
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(notices)); } catch (_) { }
      offlineEl.hidden = true;
    } catch (error) {
      if (/আবার প্রবেশ/.test(error.message)) return; // লগইন শেষ; staff.js নিজে সামলায়
      try { notices = JSON.parse(localStorage.getItem(CACHE_KEY) || '[]'); } catch (_) { notices = []; }
      offlineEl.hidden = false;
    }
    if (!section.hidden) { render(); markSeen(); }
    updateBadge();
  }

  // ---------- নোটিফিকেশন চালু/বন্ধ ----------
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;

  async function refreshPushBar() {
    const current = await window.FoodPlacePush.state();
    let html;
    if (current === 'on') {
      html = `<div class="nt-push on"><span class="txt">🔔 এই ফোনে নোটিফিকেশন চালু আছে</span><button type="button" class="link" data-push="off">বন্ধ করুন</button></div>`;
    } else if (current === 'off') {
      html = `<div class="nt-push promo"><span class="ico">${ICON.bell}</span><span class="txt"><b>নতুন নোটিশ মিস করবেন না</b>অ্যাপ বন্ধ থাকলেও ফোনে জানিয়ে দেব।</span><button type="button" class="btn-w" data-push="on">চালু করুন</button></div>`;
    } else {
      const text = current === 'denied'
        ? 'নোটিফিকেশন বন্ধ করা আছে। ফোন বা ব্রাউজারের সেটিংস থেকে এই সাইটের নোটিফিকেশন অনুমতি দিন।'
        : isIos && !isStandalone
          ? 'আইফোনে নোটিফিকেশন পেতে Safari-র Share বোতাম থেকে "Add to Home Screen" করুন, তারপর হোম স্ক্রিনের অ্যাপ থেকে খুলে এখানে আসুন।'
          : 'এই ব্রাউজারে নোটিফিকেশন চলে না। Chrome ব্যবহার করে দেখুন।';
      html = `<div class="nt-push info"><span class="ico" style="background:#eef2f9">${ICON.info}</span><span class="txt">${esc(text)}</span></div>`;
    }
    pushBar.innerHTML = html;
  }

  pushBar.addEventListener('click', async event => {
    const target = event.target.closest('[data-push]');
    if (!target) return;
    target.disabled = true;
    try {
      if (target.dataset.push === 'on') await window.FoodPlacePush.enable(token());
      else await window.FoodPlacePush.disable(token());
    } catch (error) {
      pushBar.insertAdjacentHTML('beforeend', `<div class="nt-offline" style="margin-top:.5rem">${esc(error.message)}</div>`);
      return;
    }
    refreshPushBar();
  });

  // লগআউটের আগে এই ফোনকে এই কর্মীর সাথে থেকে আলাদা করা হয়, যাতে অন্যজনের নোটিশ এখানে না আসে
  document.addEventListener('click', event => {
    if (event.target.closest('#poOut') && token()) window.FoodPlacePush.unlink(token());
  }, true);

  // ---------- চালু ও বন্ধ ----------
  function start() {
    if (timer || !token()) return;
    window.FoodPlacePush.refresh(token());
    fetchNotices();
    timer = setInterval(() => { if (!document.hidden) fetchNotices(); }, POLL_MS);
    if (location.hash === '#notice') show('notice');
  }

  function stop() {
    clearInterval(timer);
    timer = null;
    show('me');
    notices = [];
    updateBadge();
  }

  function sync() { (portal.hidden ? stop : start)(); }

  new MutationObserver(sync).observe(portal, { attributes: true, attributeFilter: ['hidden'] });
  if (!portal.hidden) start();

  document.addEventListener('visibilitychange', () => { if (!document.hidden && timer) fetchNotices(); });
  window.addEventListener('hashchange', () => { if (location.hash === '#notice' && timer) show('notice'); });

  // অ্যাপ খোলা থাকা অবস্থায় নোটিফিকেশনে চাপ দিলে
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', event => {
      if (event.data && event.data.type === 'OPEN_NOTICE' && timer) { fetchNotices(); show('notice'); }
    });
  }
})();