// ম্যানেজারের "নোটিশ" ট্যাব: নোটিশ লেখা, কাদের জন্য বাছা, সম্পাদনা ও মোছা।
// manager.js-এর সাথে মেশে না; নিজের ট্যাব নিজেই নাভিগেশনে যোগ করে ও দেখায়।
(function () {
  'use strict';

  const main = document.querySelector('#app main');
  const nav = document.querySelector('#app aside nav');
  if (!main || !nav || !window.FoodPlaceAPI) return;

  const API = '/manager/api';
  const SECTIONS = ['বাংলা রেস্টুরেন্ট', 'চাইনিজ রেস্টুরেন্ট'];
  const ICON = {
    bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6M10 19a2 2 0 0 0 4 0"></path></svg>',
    pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17v5M8 3h8l-1.5 6.5L18 13H6l3.5-3.5L8 3z"></path></svg>'
  };
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const bn = number => new Intl.NumberFormat('bn-BD').format(number);
  const token = () => localStorage.getItem('token') || '';
  const call = (path, options = {}) => FoodPlaceAPI.request(API + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() }
  });
  const full = value => new Date(value).toLocaleString('bn-BD', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  function ago(value) {
    const seconds = Math.max(0, (Date.now() - new Date(value).getTime()) / 1000);
    if (seconds < 60) return 'এইমাত্র';
    if (seconds < 3600) return bn(Math.floor(seconds / 60)) + ' মিনিট আগে';
    if (seconds < 86400) return bn(Math.floor(seconds / 3600)) + ' ঘণ্টা আগে';
    if (seconds < 7 * 86400) return bn(Math.floor(seconds / 86400)) + ' দিন আগে';
    return new Date(value).toLocaleDateString('bn-BD', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', year: 'numeric' });
  }

  // ---------- নাভিগেশন বোতাম ও অংশ ----------
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.ntab = 'notice'; // data-tab নয়, যাতে manager.js এটাকে নিজের ট্যাব ভেবে গোলমাল না করে
  button.innerHTML = `${ICON.bell.replace('<svg ', '<svg class="nav-icon" ')}<span class="lg">নোটিশ</span><span class="sm">নোটিশ</span>`;
  nav.appendChild(button);

  const section = document.createElement('section');
  section.id = 'notice';
  section.className = 'nt';
  section.hidden = true;
  section.innerHTML = `
    <div class="nt-wrap">
      <header class="nt-pagehead"><h2>নোটিশ বোর্ড</h2><p>এখানে লিখলে কর্মীদের পোর্টালে দেখা যাবে এবং চাইলে ফোনে নোটিফিকেশনও যাবে।</p></header>
      <div class="nt-stats" id="ntStats"></div>

      <form class="nt-form" id="ntForm" novalidate>
        <h3 class="nt-formtitle" id="ntFormTitle">নতুন নোটিশ</h3>
        <div class="nt-field">
          <label for="ntTitle">শিরোনাম <small id="ntTitleCount">০/১২০</small></label>
          <input type="text" id="ntTitle" maxlength="120" placeholder="যেমন: কাল সকাল ৮টায় মিটিং" autocomplete="off" required>
        </div>
        <div class="nt-field">
          <label for="ntBody">বিস্তারিত <small id="ntBodyCount">০/২০০০</small></label>
          <textarea id="ntBody" maxlength="2000" placeholder="নোটিশের বিস্তারিত লিখুন"></textarea>
        </div>
        <div>
          <div class="nt-fieldlabel">কাদের জন্য</div>
          <div class="nt-seg" id="ntAudience">
            <label class="nt-segopt"><input type="radio" name="ntAud" value="" checked><span>সব কর্মী</span></label>
            ${SECTIONS.map(name => `<label class="nt-segopt"><input type="radio" name="ntAud" value="${esc(name)}"><span>${esc(name)}</span></label>`).join('')}
          </div>
        </div>
        <div class="nt-switches">
          <label class="nt-switch"><input type="checkbox" id="ntImportant"><span class="nt-sw"></span><span class="nt-swtext"><b>গুরুত্বপূর্ণ নোটিশ</b><small>সবার উপরে পিন করা থাকবে</small></span></label>
          <label class="nt-switch" id="ntPushWrap"><input type="checkbox" id="ntPush" checked><span class="nt-sw"></span><span class="nt-swtext"><b>ফোনে নোটিফিকেশন পাঠান</b><small>অ্যাপ বন্ধ থাকলেও কর্মীর ফোনে পৌঁছাবে</small></span></label>
        </div>
        <p class="nt-pushinfo" id="ntPushInfo"></p>
        <div class="nt-formactions">
          <button class="btn" id="ntSubmit" type="submit">নোটিশ পাঠান</button>
          <button class="btn ghost" id="ntCancel" type="button" hidden>সম্পাদনা বাতিল</button>
          <span class="nt-status" id="ntStatus" role="status"></span>
        </div>
      </form>

      <div class="nt-sectionhead"><span>পাঠানো নোটিশ</span><small id="ntCount"></small></div>
      <div id="ntList"></div>
    </div>`;
  main.appendChild(section);

  const $ = selector => section.querySelector(selector);
  const form = $('#ntForm'), statusEl = $('#ntStatus'), listEl = $('#ntList');
  let editingId = null;
  let notices = [];
  let pushOn = true; // সার্ভারে VAPID কী আছে কি না

  function say(message, kind) {
    statusEl.textContent = message || '';
    statusEl.className = 'nt-status' + (kind ? ' ' + kind : '');
  }

  function counters() {
    $('#ntTitleCount').textContent = `${bn($('#ntTitle').value.length)}/${bn(120)}`;
    $('#ntBodyCount').textContent = `${bn($('#ntBody').value.length)}/${bn(2000)}`;
  }
  $('#ntTitle').addEventListener('input', counters);
  $('#ntBody').addEventListener('input', counters);

  // ---------- ট্যাব বদল ----------
  let hiddenBefore = [];
  let toolbarWasHidden = false;
  const toolbar = document.getElementById('pageToolbar');

  function activate() {
    const sections = [...main.querySelectorAll(':scope > section')].filter(item => item !== section);
    hiddenBefore = sections.filter(item => !item.hidden);
    sections.forEach(item => { item.hidden = true; });
    if (toolbar) { toolbarWasHidden = toolbar.hidden; toolbar.hidden = true; }
    nav.querySelectorAll('button').forEach(item => item.classList.toggle('on', item === button));
    section.hidden = false;
    load();
  }

  function deactivate() {
    if (section.hidden) return;
    section.hidden = true;
    hiddenBefore.forEach(item => { item.hidden = false; }); // manager.js তার ট্যাব নিজে ঠিক করবে; এটা শুধু আগের অবস্থা ফেরায়
    hiddenBefore = [];
    if (toolbar) toolbar.hidden = toolbarWasHidden;
    button.classList.remove('on');
  }

  nav.addEventListener('click', event => {
    const clicked = event.target.closest('button');
    if (!clicked) return;
    if (clicked === button) {
      event.stopPropagation();
      if (section.hidden) activate();
    } else {
      deactivate();
    }
  }, true);

  // ---------- পরিসংখ্যান ও তালিকা ----------
  function renderStats(push) {
    const stats = [`<div class="nt-stat"><small>মোট নোটিশ</small><b>${bn(notices.length)}</b></div>`];
    if (push && push.enabled) {
      stats.push(`<div class="nt-stat"><small>ফোনে নোটিফিকেশন চালু</small><b>${bn(push.subscribers)} / ${bn(push.staff)} জন</b></div>`);
    } else if (push) {
      stats.push('<div class="nt-stat warn"><small>ফোনে নোটিফিকেশন</small><b>সার্ভারে চালু করা হয়নি</b></div>');
    }
    $('#ntStats').innerHTML = stats.join('');
  }

  function renderPushInfo(push) {
    const info = $('#ntPushInfo'), toggle = $('#ntPush');
    pushOn = !!(push && push.enabled);
    toggle.disabled = !pushOn;
    toggle.checked = pushOn && !(editingId);
    info.textContent = pushOn || !push ? '' : 'সার্ভারে নোটিফিকেশনের কী (VAPID) সেট করা নেই। নোটিশ কর্মীদের পোর্টালে দেখা যাবে, কিন্তু ফোনে নোটিফিকেশন যাবে না।';
  }

  function renderList() {
    $('#ntCount').textContent = notices.length ? `${bn(notices.length)}টি` : '';
    if (!notices.length) {
      listEl.innerHTML = `<div class="nt-empty"><span class="circle">${ICON.bell}</span><b>এখনো কোনো নোটিশ দেওয়া হয়নি</b><span>উপরের ফর্ম থেকে প্রথম নোটিশ পাঠান।</span></div>`;
      return;
    }
    listEl.innerHTML = `<div class="nt-list">${notices.map(item => `
      <article class="nt-card nt-note${item.important ? ' imp' : ''}" data-id="${esc(item.id)}">
        <span class="nt-note-ico">${item.important ? ICON.pin : ICON.bell}</span>
        <div class="nt-note-main">
          <h3>${esc(item.title)}</h3>
          ${item.body ? `<p class="nt-note-body">${esc(item.body)}</p>` : ''}
          <div class="nt-note-meta">
            ${item.important ? '<span class="nt-chip pin">গুরুত্বপূর্ণ</span>' : ''}
            <span class="nt-chip aud">${item.audience.length ? esc(item.audience.join(', ')) : 'সব কর্মী'}</span>
            <span title="${esc(full(item.createdAt))}">${esc(ago(item.createdAt))}</span>
          </div>
          <div class="nt-note-actions">
            <button type="button" class="nt-mini" data-edit>সম্পাদনা</button>
            <button type="button" class="nt-mini danger" data-del>মুছুন</button>
          </div>
        </div>
      </article>`).join('')}</div>`;
  }

  async function load() {
    try {
      const data = await call('/notices');
      notices = data.notices;
      renderStats(data.push);
      renderPushInfo(data.push);
      renderList();
    } catch (error) {
      listEl.innerHTML = `<div class="nt-empty"><b>${esc(error.message)}</b></div>`;
    }
  }

  // ---------- ফর্ম ----------
  function resetForm() {
    editingId = null;
    form.reset();
    $('#ntPush').checked = pushOn;
    $('#ntFormTitle').textContent = 'নতুন নোটিশ';
    $('#ntSubmit').textContent = 'নোটিশ পাঠান';
    $('#ntCancel').hidden = true;
    $('#ntPushWrap').hidden = false;
    counters();
  }

  function startEdit(item) {
    editingId = item.id;
    $('#ntTitle').value = item.title;
    $('#ntBody').value = item.body || '';
    $('#ntImportant').checked = item.important;
    const aud = item.audience.length === 1 ? item.audience[0] : '';
    form.querySelectorAll('input[name=ntAud]').forEach(radio => { radio.checked = radio.value === aud; });
    $('#ntFormTitle').textContent = 'নোটিশ সম্পাদনা';
    $('#ntSubmit').textContent = 'আপডেট করুন';
    $('#ntCancel').hidden = false;
    $('#ntPushWrap').hidden = true; // সম্পাদনায় আবার নোটিফিকেশন যায় না
    counters();
    say('আপডেট করলে নোটিফিকেশন আবার যাবে না।');
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function pushMessage(push) {
    if (!push || push.skipped) return 'নোটিশ দেওয়া হয়েছে (নোটিফিকেশন পাঠানো হয়নি)।';
    if (!push.enabled) return 'নোটিশ দেওয়া হয়েছে। সার্ভারে নোটিফিকেশন কী সেট না থাকায় ফোনে নোটিফিকেশন যায়নি।';
    if (!push.total) return 'নোটিশ দেওয়া হয়েছে। এখনো কারো ফোনে নোটিফিকেশন চালু নেই, তাই পোর্টালে দেখা যাবে।';
    return `নোটিশ দেওয়া হয়েছে। ${bn(push.sent)}টি ফোনে নোটিফিকেশন পাঠানো হয়েছে${push.failed ? `, ${bn(push.failed)}টি যায়নি` : ''}।`;
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const aud = form.querySelector('input[name=ntAud]:checked').value;
    const payload = {
      title: $('#ntTitle').value,
      body: $('#ntBody').value,
      audience: aud ? [aud] : [],
      important: $('#ntImportant').checked,
      push: $('#ntPush').checked
    };
    const submit = $('#ntSubmit');
    submit.disabled = true;
    say('অপেক্ষা করুন…');
    try {
      if (editingId) {
        await call('/notices/' + editingId, { method: 'PUT', body: JSON.stringify(payload) });
        resetForm();
        say('নোটিশ আপডেট হয়েছে।', 'ok');
      } else {
        const result = await call('/notices', { method: 'POST', body: JSON.stringify(payload) });
        resetForm();
        say(pushMessage(result.push), 'ok');
      }
      await load();
    } catch (error) {
      say(error.message, 'err');
    } finally {
      submit.disabled = false;
    }
  });

  $('#ntCancel').addEventListener('click', () => { resetForm(); say(''); });

  listEl.addEventListener('click', async event => {
    const card = event.target.closest('[data-id]');
    if (!card) return;
    const item = notices.find(entry => entry.id === card.dataset.id);
    if (!item) return;
    if (event.target.closest('[data-edit]')) startEdit(item);
    if (event.target.closest('[data-del]')) {
      if (!window.confirm('এই নোটিশ মুছে ফেলবেন? কর্মীদের পোর্টাল থেকেও সরে যাবে।')) return;
      try {
        await call('/notices/' + item.id, { method: 'DELETE' });
        if (editingId === item.id) resetForm();
        say('নোটিশ মোছা হয়েছে।', 'ok');
        await load();
      } catch (error) {
        say(error.message, 'err');
      }
    }
  });
})();