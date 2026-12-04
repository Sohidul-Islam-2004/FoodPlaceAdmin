// কর্মীর পোর্টালে "নোটিশ" অংশ: নোটিশের তালিকা, না-পড়া সংখ্যা, ফোনে নোটিফিকেশন চালু করার বোতাম।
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

  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const token = () => localStorage.getItem('ptoken') || '';
  const when = value => new Date(value).toLocaleString('bn-BD', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const bn = number => new Intl.NumberFormat('bn-BD').format(number);

  // ---------- ট্যাব ও অংশ ----------
  const tabs = document.createElement('nav');
  tabs.className = 'nt-tabs nt';
  tabs.innerHTML = '<button type="button" class="on" data-nt="me">আমার হিসাব</button><button type="button" data-nt="notice">নোটিশ <i class="nt-badge" id="ntBadge" hidden></i></button>';
  mainEl.parentNode.insertBefore(tabs, mainEl);

  const section = document.createElement('section');
  section.id = 'poNotice';
  section.className = 'nt';
  section.hidden = true;
  section.innerHTML = '<div class="nt-wrap"><div id="ntPushBar"></div><div id="ntOffline" class="nt-offline" hidden>অফলাইন আছেন, আগের দেখা নোটিশ দেখানো হচ্ছে।</div><div id="ntList"></div></div>';
  mainEl.appendChild(section);

  const badge = tabs.querySelector('#ntBadge');
  const pushBar = section.querySelector('#ntPushBar');
  const listEl = section.querySelector('#ntList');
  const offlineEl = section.querySelector('#ntOffline');
  let notices = [];
  let seenAtOpen = '';
  let timer = null;

  const seen = () => localStorage.getItem(SEEN_KEY) || '';
  const unread = () => notices.filter(item => item.createdAt > seen()).length;

  function updateBadge() {
    const count = unread();
    badge.hidden = !count;
    badge.textContent = count > 99 ? '৯৯+' : bn(count);
    if (navigator.setAppBadge) (count ? navigator.setAppBadge(count) : navigator.clearAppBadge()).catch(() => {});
  }

  function show(which) {
    const isNotice = which === 'notice';
    portal.classList.toggle('nt-away', isNotice);
    section.hidden = !isNotice;
    tabs.querySelectorAll('button').forEach(item => item.classList.toggle('on', item.dataset.nt === which));
    if (isNotice) {
      seenAtOpen = seen(); // এই খোলায় যেগুলো নতুন ছিল সেগুলোতে "নতুন" চিহ্ন থাকবে
      render();
      if (notices.length) localStorage.setItem(SEEN_KEY, notices.reduce((max, item) => (item.createdAt > max ? item.createdAt : max), ''));
      updateBadge();
      refreshPushBar();
    }
  }

  tabs.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (target) show(target.dataset.nt);
  });

  // ---------- তালিকা ----------
  function render() {
    if (!notices.length) { listEl.innerHTML = '<div class="nt-card nt-empty">এখনো কোনো নোটিশ নেই।</div>'; return; }
    listEl.innerHTML = notices.map(item => `
      <article class="nt-card${item.important ? ' imp' : ''}">
        <h3>${esc(item.title)}</h3>
        ${item.body ? `<p>${esc(item.body)}</p>` : ''}
        <div class="nt-meta">
          ${item.important ? '<span class="nt-tag pin">📌 গুরুত্বপূর্ণ</span>' : ''}
          ${item.createdAt > seenAtOpen ? '<span class="nt-tag new">নতুন</span>' : ''}
          <span>${esc(when(item.createdAt))}</span>
        </div>
      </article>`).join('');
  }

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
    if (!section.hidden) {
      render();
      if (notices.length) localStorage.setItem(SEEN_KEY, notices.reduce((max, item) => (item.createdAt > max ? item.createdAt : max), ''));
    }
    updateBadge();
  }

  // ---------- নোটিফিকেশন চালু/বন্ধ ----------
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;

  async function refreshPushBar() {
    const current = await window.FoodPlacePush.state();
    let html;
    if (current === 'on') {
      html = '<span>🔔 এই ফোনে নোটিফিকেশন চালু আছে</span><button type="button" class="btn ghost" data-push="off">বন্ধ করুন</button>';
    } else if (current === 'denied') {
      html = '<span>নোটিফিকেশন বন্ধ করা আছে। ফোন বা ব্রাউজারের সেটিংস থেকে এই সাইটের নোটিফিকেশন অনুমতি দিন।</span>';
    } else if (current === 'unsupported') {
      html = isIos && !isStandalone
        ? '<span>আইফোনে নোটিফিকেশন পেতে Safari-র Share বোতাম থেকে "Add to Home Screen" করুন, তারপর হোম স্ক্রিনের অ্যাপ থেকে খুলে এখানে আসুন।</span>'
        : '<span>এই ব্রাউজারে নোটিফিকেশন চলে না। Chrome ব্যবহার করে দেখুন।</span>';
    } else {
      html = '<span>নতুন নোটিশ এলে ফোনে জানাতে চান? অ্যাপ বন্ধ থাকলেও আসবে।</span><button type="button" class="btn" data-push="on">নোটিফিকেশন চালু করুন</button>';
    }
    pushBar.innerHTML = `<div class="nt-card nt-push${current === 'on' ? ' on' : ''}">${html}</div>`;
  }

  pushBar.addEventListener('click', async event => {
    const target = event.target.closest('[data-push]');
    if (!target) return;
    target.disabled = true;
    try {
      if (target.dataset.push === 'on') await window.FoodPlacePush.enable(token());
      else await window.FoodPlacePush.disable(token());
    } catch (error) {
      pushBar.insertAdjacentHTML('beforeend', `<div class="nt-offline">${esc(error.message)}</div>`);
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
