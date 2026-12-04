// ম্যানেজারের "নোটিশ" ট্যাব: নোটিশ লেখা, বিভাগ বেছে পাঠানো, সম্পাদনা ও মোছা।
// manager.js-এর সাথে মেশে না; নিজের ট্যাব নিজেই নাভিগেশনে যোগ করে ও দেখায়।
(function () {
  'use strict';

  const main = document.querySelector('#app main');
  const nav = document.querySelector('#app aside nav');
  if (!main || !nav || !window.FoodPlaceAPI) return;

  const API = '/manager/api';
  const SECTIONS = ['বাংলা রেস্টুরেন্ট', 'চাইনিজ রেস্টুরেন্ট'];
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const token = () => localStorage.getItem('token') || '';
  const call = (path, options = {}) => FoodPlaceAPI.request(API + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() }
  });
  const when = value => new Date(value).toLocaleString('bn-BD', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

  // ---------- নাভিগেশন বোতাম ও অংশ ----------
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.ntab = 'notice'; // data-tab নয়, যাতে manager.js এটাকে নিজের ট্যাব ভেবে গোলমাল না করে
  button.innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6M10 19a2 2 0 0 0 4 0"></path></svg><span class="lg">নোটিশ</span><span class="sm">নোটিশ</span>';
  nav.appendChild(button);

  const section = document.createElement('section');
  section.id = 'notice';
  section.className = 'nt';
  section.hidden = true;
  section.innerHTML = `
    <div class="nt-wrap">
      <div class="nt-head"><h2>নোটিশ</h2><p>এখানে লিখলে কর্মীদের পোর্টালের "নোটিশ" অংশে দেখা যাবে এবং ফোনে নোটিফিকেশন যাবে।</p></div>
      <form class="nt-card nt-form" id="ntForm" novalidate>
        <label>শিরোনাম<input type="text" id="ntTitle" maxlength="120" placeholder="যেমন: কাল সকাল ৮টায় মিটিং" required></label>
        <label>বিস্তারিত<textarea id="ntBody" maxlength="2000" placeholder="নোটিশের বিস্তারিত লিখুন"></textarea></label>
        <div><b style="font-size:.9rem">কাদের জন্য</b>
          <div class="nt-radios" id="ntAudience">
            <label><input type="radio" name="ntAud" value="" checked> সব কর্মী</label>
            ${SECTIONS.map(name => `<label><input type="radio" name="ntAud" value="${esc(name)}"> ${esc(name)}</label>`).join('')}
          </div>
        </div>
        <div class="nt-checks">
          <label><input type="checkbox" id="ntImportant"> 📌 গুরুত্বপূর্ণ (সবার উপরে থাকবে)</label>
          <label id="ntPushWrap"><input type="checkbox" id="ntPush" checked> ফোনে নোটিফিকেশন পাঠান</label>
        </div>
        <div class="nt-pushinfo" id="ntPushInfo"></div>
        <div class="nt-actions">
          <button class="btn" id="ntSubmit" type="submit">নোটিশ পাঠান</button>
          <button class="btn ghost" id="ntCancel" type="button" hidden>সম্পাদনা বাতিল</button>
        </div>
        <div class="nt-status" id="ntStatus" role="status"></div>
      </form>
      <div id="ntList"></div>
    </div>`;
  main.appendChild(section);

  const $ = selector => section.querySelector(selector);
  const form = $('#ntForm'), statusEl = $('#ntStatus'), listEl = $('#ntList');
  let editingId = null;
  let notices = [];

  function say(message, kind) {
    statusEl.textContent = message || '';
    statusEl.className = 'nt-status' + (kind ? ' ' + kind : '');
  }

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

  // ---------- তালিকা ----------
  function renderList() {
    if (!notices.length) { listEl.innerHTML = '<div class="nt-card nt-empty">এখনো কোনো নোটিশ দেওয়া হয়নি।</div>'; return; }
    listEl.innerHTML = notices.map(item => `
      <article class="nt-card${item.important ? ' imp' : ''}" data-id="${esc(item.id)}">
        <h3>${esc(item.title)}</h3>
        ${item.body ? `<p>${esc(item.body)}</p>` : ''}
        <div class="nt-meta">
          ${item.important ? '<span class="nt-tag pin">📌 গুরুত্বপূর্ণ</span>' : ''}
          <span class="nt-tag">${item.audience.length ? esc(item.audience.join(', ')) : 'সব কর্মী'}</span>
          <span>${esc(when(item.createdAt))}</span>
        </div>
        <div class="nt-actions">
          <button type="button" class="btn ghost" data-edit>সম্পাদনা</button>
          <button type="button" class="btn ghost" data-del>মুছুন</button>
        </div>
      </article>`).join('');
  }

  function renderPushInfo(push) {
    const info = $('#ntPushInfo');
    if (!push) return;
    if (!push.enabled) {
      info.className = 'nt-pushinfo warn';
      info.textContent = 'সার্ভারে নোটিফিকেশনের কী (VAPID) সেট করা নেই। নোটিশ কর্মীদের পোর্টালে দেখা যাবে, কিন্তু ফোনে নোটিফিকেশন যাবে না।';
      $('#ntPush').checked = false;
      $('#ntPush').disabled = true;
    } else {
      info.className = 'nt-pushinfo';
      info.textContent = `${push.staff} জন কর্মীর মধ্যে ${push.subscribers} জনের ফোনে নোটিফিকেশন চালু আছে। বাকিরা পোর্টাল খুলে "নোটিফিকেশন চালু করুন" চাপলে পাবে।`;
      $('#ntPush').disabled = false;
    }
  }

  async function load() {
    try {
      const data = await call('/notices');
      notices = data.notices;
      renderList();
      renderPushInfo(data.push);
    } catch (error) {
      listEl.innerHTML = `<div class="nt-card nt-empty">${esc(error.message)}</div>`;
    }
  }

  // ---------- ফর্ম ----------
  function resetForm() {
    editingId = null;
    form.reset();
    $('#ntSubmit').textContent = 'নোটিশ পাঠান';
    $('#ntCancel').hidden = true;
    $('#ntPushWrap').hidden = false;
  }

  function startEdit(item) {
    editingId = item.id;
    $('#ntTitle').value = item.title;
    $('#ntBody').value = item.body || '';
    $('#ntImportant').checked = item.important;
    const aud = item.audience.length === 1 ? item.audience[0] : '';
    form.querySelectorAll('input[name=ntAud]').forEach(radio => { radio.checked = radio.value === aud; });
    $('#ntSubmit').textContent = 'আপডেট করুন';
    $('#ntCancel').hidden = false;
    $('#ntPushWrap').hidden = true; // সম্পাদনায় আবার নোটিফিকেশন যায় না
    say('সম্পাদনা করছেন। আপডেট করলে নোটিফিকেশন আবার যাবে না।');
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function pushMessage(push) {
    if (!push || push.skipped) return 'নোটিশ দেওয়া হয়েছে (নোটিফিকেশন পাঠানো হয়নি)।';
    if (!push.enabled) return 'নোটিশ দেওয়া হয়েছে। সার্ভারে নোটিফিকেশন কী সেট না থাকায় ফোনে নোটিফিকেশন যায়নি।';
    if (!push.total) return 'নোটিশ দেওয়া হয়েছে। এখনো কারো ফোনে নোটিফিকেশন চালু নেই, তাই পোর্টালে দেখা যাবে।';
    return `নোটিশ দেওয়া হয়েছে। ${push.sent}টি ফোনে নোটিফিকেশন পাঠানো হয়েছে${push.failed ? `, ${push.failed}টি যায়নি` : ''}।`;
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
