(() => {
  const $ = selector => document.querySelector(selector);
  const tokenKey = 'foodPlaceSuperAdminToken';
  const token = () => sessionStorage.getItem(tokenKey) || '';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
  const loginView = $('#loginView'), dashboard = $('#dashboard');
  const THEME_PRESETS = {
    food: { name: 'Food Place', accent: '#a26f21', canvas: '#fbf8f3', surface: '#ffffff', text: '#1f1c1d', sidebar: '#242122', radius: 16 },
    ocean: { name: 'Ocean', accent: '#117c83', canvas: '#f2f8f8', surface: '#ffffff', text: '#183235', sidebar: '#112b31', radius: 16 },
    forest: { name: 'Forest', accent: '#278158', canvas: '#f3f8f3', surface: '#ffffff', text: '#202922', sidebar: '#172b22', radius: 16 },
    royal: { name: 'Royal', accent: '#5956a4', canvas: '#f5f5fb', surface: '#ffffff', text: '#25243b', sidebar: '#24233d', radius: 16 },
    rose: { name: 'Rose', accent: '#b24d66', canvas: '#fdf5f6', surface: '#ffffff', text: '#30232a', sidebar: '#33232a', radius: 16 }
  };
  const themeFields = {
    name: $('#themeName'), accent: $('#themeAccent'), canvas: $('#themeCanvas'),
    surface: $('#themeSurface'), text: $('#themeText'), sidebar: $('#themeSidebar'),
    radius: $('#themeRadius')
  };

  function showLogin(message = '') {
    sessionStorage.removeItem(tokenKey);
    loginView.hidden = false;
    $('#nav').hidden = true;
    dashboard.hidden = true;
    $('#loginError').textContent = message;
  }

  function showDashboard() {
    loginView.hidden = true;
    $('#nav').hidden = false;
    dashboard.hidden = false;
    $('#welcomeName').textContent = 'Super Admin';
    showStorage();
    loadDept();
  }

  // ডাটাবেস ভরে আসছে কি না (৭০% থেকে লাল সতর্কতা)
  async function showStorage() {
    try {
      const r = await request('/storage');
      let box = $('#storageNote');
      if (!box) {
        box = document.createElement('p');
        box.id = 'storageNote';
        dashboard.prepend(box);
      }
      box.textContent = `ডাটাবেস: ${r.percent}% ব্যবহৃত (${(r.usedBytes / 1048576).toFixed(1)} / 512 MB)`
        + (r.level === 'ok' ? '' : ' — জায়গা ফুরিয়ে আসছে, ব্যাকআপ নিয়ে আপগ্রেডের ব্যবস্থা করুন।');
      box.style.cssText = r.level === 'ok' ? 'opacity:.7' : 'color:#a3162d;font-weight:700';
    } catch (_) { /* সতর্কতা দেখানো না গেলে পাতা আগের মতোই চলে */ }
  }

  function themeFromForm() {
    return Object.fromEntries(Object.entries(themeFields).map(([key, input]) => [
      key, key === 'radius' ? Number(input.value) : input.value
    ]));
  }

  function setThemeForm(theme) {
    Object.entries(themeFields).forEach(([key, input]) => {
      input.value = theme[key];
    });
    $('#themeRadiusValue').textContent = Number(theme.radius).toLocaleString('bn-BD') + 'px';
    updateThemePreview();
    document.querySelectorAll('[data-theme-preset]').forEach(button => button.classList.remove('on'));
    const preset = Object.keys(THEME_PRESETS).find(key =>
      Object.entries(THEME_PRESETS[key]).every(([field, value]) =>
        String(theme[field]).toLowerCase() === String(value).toLowerCase()));
    if (preset) document.querySelector(`[data-theme-preset="${preset}"]`).classList.add('on');
  }

  function updateThemePreview() {
    const theme = themeFromForm(), preview = $('#themePreview');
    preview.style.setProperty('--preview-accent', theme.accent);
    preview.style.setProperty('--preview-canvas', theme.canvas);
    preview.style.setProperty('--preview-surface', theme.surface);
    preview.style.setProperty('--preview-text', theme.text);
    preview.style.setProperty('--preview-sidebar', theme.sidebar);
    const readableText = window.FoodPlaceTheme && window.FoodPlaceTheme.readableText;
    preview.style.setProperty('--preview-sidebar-ink', readableText ? readableText(theme.sidebar) : '#ffffff');
    preview.style.setProperty('--preview-accent-ink', readableText ? readableText(theme.accent) : '#ffffff');
    preview.style.setProperty('--preview-muted', `color-mix(in srgb,${theme.text} 68%,${theme.surface})`);
    preview.style.setProperty('--preview-radius', theme.radius + 'px');
    $('#themeRadiusValue').textContent = Number(theme.radius).toLocaleString('bn-BD') + 'px';
  }

  async function loadTheme() {
    try {
      const { theme } = await request('/theme');
      setThemeForm(theme);
      if (window.FoodPlaceTheme) window.FoodPlaceTheme.apply(theme);
      $('#themeStatus').textContent = `বর্তমান থিম: ${theme.name}`;
    } catch (error) {
      $('#themeStatus').textContent = error.message;
    }
  }

  // বাংলা বিভাগ চালু/বন্ধ
  const SWITCHES = [
    ['banglaOn', '#deptStatus', 'এখন চালু: ক্যাশিয়ার বাংলা ও চাইনিজ দুটোই দেখছেন', 'এখন বন্ধ: ক্যাশিয়ার শুধু চাইনিজ দেখছেন'],
    ['kotOn', '#kotStatus', 'এখন চালু: ক্যাশিয়ার KOT বাটন পাচ্ছেন, টিকেট প্রিন্ট হবে', 'এখন বন্ধ: KOT ছাড়াই সরাসরি ফাইনাল বিল'],
    ['printOn', '#printStatus', 'এখন চালু: ফাইনাল বিল সেভ হলে প্রিন্ট হবে', 'এখন বন্ধ: ফাইনাল বিল শুধু সেভ হবে; দরকারে কাস্টমার বিল প্রিন্ট করুন'],
    ['dailyOn', '#dailyStatus', 'এখন চালু: ব্যবস্থাপক দৈনিক হিসাব দেখছেন', 'এখন বন্ধ: ব্যবস্থাপক দৈনিক হিসাব দেখছেন না']
  ];
  const paintSwitch = ([key, status, onText, offText], on) => {
    const box = $('#' + key);
    box.checked = on;
    box.disabled = false;
    $(status).textContent = on ? onText : offText;
  };
  async function loadDept() {
    try {
      const data = await request('/departments');
      SWITCHES.forEach(s => paintSwitch(s, data[s[0]]));
    } catch (error) { SWITCHES.forEach(s => { $(s[1]).textContent = error.message; }); }
  }
  SWITCHES.forEach(s => {
    const [key, status] = s, box = $('#' + key);
    box.addEventListener('change', async () => {
      const on = box.checked;
      box.disabled = true;
      try { paintSwitch(s, (await request('/departments', 'PUT', { [key]: on }))[key]); }
      catch (error) { paintSwitch(s, !on); $(status).textContent = error.message; }
    });
  });

  async function request(url, method = 'GET', body) {
    const response = await fetch('/super-admin/api' + url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token() ? { Authorization: 'Bearer ' + token() } : {})
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401 && url !== '/login') showLogin('সেশন শেষ হয়েছে। আবার Super Admin হিসেবে প্রবেশ করুন।');
    if (!response.ok) throw new Error(data.error || 'অনুরোধটি সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।');
    return data;
  }

  function setBusy(button, busy, label) {
    button.disabled = busy;
    if (label) button.textContent = busy ? 'অপেক্ষা করুন…' : label;
  }

  const MODULES = { staff: 'কর্মী', att: 'হাজিরা', pay: 'বেতন শিট', logins: 'কর্মী লগইন (PIN)', acct: 'দৈনিক হিসাব', menu: 'রেস্টুরেন্ট মেনু', inventory: 'ইনভেন্টরি', mainstock: 'মূল ভাণ্ডার' };
  const tick = (key, label, on) => `<label style="display:flex;gap:.4rem;align-items:center"><input type="checkbox" data-perm="${key}" style="width:auto"${on ? ' checked' : ''}>${label}</label>`;
  function permHtml(admin) {
    const savedManager = admin.perm && admin.perm.manager;
    const hasModulePermissions = savedManager && Object.keys(MODULES).some(k =>
      Object.prototype.hasOwnProperty.call(savedManager, k)
    );
    const m = hasModulePermissions
      ? savedManager
      : { on: true, ...Object.fromEntries(Object.keys(MODULES).map(k => [k, 'edit'])) };
    const rows = Object.entries(MODULES).map(([k, t]) => `<fieldset class="perm-row"><legend>${t}</legend><div class="seg">${[['none', 'বন্ধ'], ['view', 'শুধু দেখা'], ['edit', 'দেখা ও এডিট']]
      .map(([v, l]) => `<label><input type="radio" name="p-${esc(admin.id)}-${k}" data-perm="${k}" value="${v}"${(m[k] || 'none') === v ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div></fieldset>`).join('');
    return `<section class="perm-box">
      <label class="perm-main"><input type="checkbox" data-perm="manager"${m.on ? ' checked' : ''}> ব্যবস্থাপক পোর্টালের অনুমতি</label>
      <div class="perm-mods"${m.on ? '' : ' hidden'}>${rows}</div>
    </section>`;
  }

  $('#adminList').addEventListener('change', async event => {
    if (!event.target.dataset.perm) return;
    const card = event.target.closest('.admin-card'), box = card.querySelector('.perm-box');
    const get = k => box.querySelector(`[data-perm="${k}"]`);
    const manager = { on: get('manager').checked };
    $('#listOk').textContent = '';
    Object.keys(MODULES).forEach(k => { manager[k] = box.querySelector(`[data-perm="${k}"]:checked`)?.value || 'none'; });
    box.querySelector('.perm-mods').hidden = !manager.on;
    try {
      await request('/admins/' + card.dataset.id + '/perm', 'PUT', { manager });
      $('#listError').textContent = '';
      $('#listOk').textContent = 'অনুমতি সেভ হয়েছে';
    } catch (error) {
      await loadAdmins();
      $('#listError').textContent = error.message;
    }
  });

  const face = a => a.photo ? `<img src="${esc(a.photo)}" alt="">` : esc([...a.name][0] || '?');
  // মাঝখান থেকে চৌকো করে ছোট JPEG
  async function shrink(file) {
    const img = await createImageBitmap(file).catch(() => { throw new Error('ছবিটি পড়া যায়নি, JPG বা PNG দিন'); });
    const side = Math.min(img.width, img.height), canvas = document.createElement('canvas');
    canvas.width = canvas.height = 320;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 320, 320);
    ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 320, 320);
    return canvas.toDataURL('image/jpeg', .85).split(',')[1];
  }
  $('#adminList').addEventListener('change', async event => {
    const input = event.target;
    if (!input.classList.contains('photo-input') || !input.files[0]) return;
    $('#listError').textContent = $('#listOk').textContent = '';
    try {
      await request('/admins/' + input.closest('.admin-card').dataset.id, 'PUT', { photo: await shrink(input.files[0]) });
      await loadAdmins();
      $('#listOk').textContent = 'ছবি সেভ হয়েছে';
    } catch (error) {
      $('#listError').textContent = error.message;
    }
  });

  let selected = '';
  function select(id) {
    selected = id;
    document.querySelectorAll('.admin-card').forEach(c => { c.hidden = c.dataset.id !== id; });
    document.querySelectorAll('#people button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === id));
  }
  function showView(view) {
    document.querySelectorAll('[data-page]').forEach(p => { p.hidden = p.dataset.page !== view; });
    document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === view));
  }
  $('#nav').addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (b) showView(b.dataset.view); });
  $('#people').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { $('#listOk').textContent = ''; select(b.dataset.id); } });

  async function loadAdmins() {
    const list = await request('/admins');
    $('#adminCount').textContent = list.length.toLocaleString('bn-BD');
    $('#adminList').innerHTML = list.length ? list.map(admin => `
      <article class="admin-card${admin.active ? '' : ' disabled'}" data-id="${esc(admin.id)}">
        <div class="admin-head">
          <span class="avatar" aria-hidden="true">${face(admin)}</span>
          <span class="admin-title"><b>${esc(admin.name)}</b><small>@${esc(admin.username)}</small>
        <span class="photo-row">
          <label class="secondary">${admin.photo ? 'ছবি বদলান' : 'ছবি যোগ করুন'}<input class="photo-input" type="file" accept="image/*"></label>
          ${admin.photo ? '<button type="button" class="danger" data-action="remove-photo">ছবি সরান</button>' : ''}
        </span>
</span>
          <span class="badge${admin.active ? ' on' : ''}">${admin.active ? 'অ্যাক্সেস চালু' : 'অ্যাক্সেস বন্ধ'}</span>
        </div>
        <div class="edit-grid">
          <label class="field"><span>Admin-এর নাম</span><input class="edit-name" value="${esc(admin.name)}" maxlength="60" aria-label="Admin-এর নাম"></label>
          <label class="field"><span>Login username</span><input class="edit-username" value="${esc(admin.username)}" maxlength="40" autocapitalize="none" aria-label="Login username"></label>
        </div>
        <div class="card-buttons">
          <button type="button" class="primary" data-action="save-profile">নাম / username সংরক্ষণ</button>
          <button type="button" class="secondary" data-action="toggle">${admin.active ? 'অ্যাক্সেস বন্ধ করুন' : 'অ্যাক্সেস চালু করুন'}</button>
          <label class="password-change"><input class="new-password" type="password" placeholder="নতুন password (১২+ অক্ষর)" minlength="12" maxlength="72" autocomplete="new-password"><button type="button" class="secondary" data-action="password">Password বদল</button></label>
          ${permHtml(admin)}
        <button type="button" class="danger" data-action="delete">Admin মুছুন</button>
        </div>
      </article>
    `).join('') : '<div class="empty-state">এখনো কোনো Admin account নেই।<br>“নতুন Admin” থেকে প্রথম Admin তৈরি করুন—তারপর সে Manager portal-এ ঢুকতে পারবে।</div>';
    $('#people').innerHTML = list.map(a => `<button type="button" data-id="${esc(a.id)}"><span class="mini${a.active ? ' on' : ''}">${face(a)}</span><span><b>${esc(a.name)}</b><small>@${esc(a.username)}${a.active ? '' : ' (বন্ধ)'}</small></span></button>`).join('');
    select(list.some(a => String(a.id) === selected) ? selected : String(list[0]?.id || ''));
  }

  $('#loginForm').addEventListener('submit', async event => {
    event.preventDefault();
    const button = $('#loginButton'), username = $('#loginUser').value, password = $('#loginPass').value;
    $('#loginError').textContent = '';
    setBusy(button, true);
    try {
      const data = await request('/login', 'POST', { username, password });
      sessionStorage.setItem(tokenKey, data.token);
      $('#loginPass').value = '';
      showDashboard();
      loadAdmins().catch(error => { $('#listError').textContent = error.message; });
    } catch (error) {
      $('#loginError').textContent = error.message;
    } finally {
      setBusy(button, false, 'নিরাপদে প্রবেশ করুন');
    }
  });

  function previewPhoto() {
    const file = $('#createPhoto').files[0];
    $('#createPreview').innerHTML = file ? `<img src="${URL.createObjectURL(file)}" alt="">` : '📷';
  }
  $('#createPhoto').addEventListener('change', previewPhoto);
  $('#createForm').addEventListener('reset', () => setTimeout(previewPhoto));

  $('#createForm').addEventListener('submit', async event => {
    event.preventDefault();
    const button = $('#createButton');
    $('#createError').textContent = '';
    setBusy(button, true);
    try {
      const username = $('#createUsername').value.trim();
      const file = $('#createPhoto').files[0];
      await request('/admins', 'POST', {
        photo: file ? await shrink(file) : undefined,
        name: $('#createName').value,
        username: $('#createUsername').value,
        password: $('#createPassword').value,
        active: $('#createActive').checked
      });
      event.target.reset();
      $('#createActive').checked = true;
      await loadAdmins();
      const last = [...document.querySelectorAll('#people button')].find(b => b.querySelector('small').textContent.startsWith('@' + username));
      if (last) select(last.dataset.id);
      showView('accounts');
    } catch (error) {
      $('#createError').textContent = error.message;
    } finally {
      setBusy(button, false, 'Admin account তৈরি করুন');
    }
  });

  $('#adminList').addEventListener('click', async event => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const card = button.closest('.admin-card');
    if (!card) return;
    const id = encodeURIComponent(card.dataset.id), action = button.dataset.action;
    const name = card.querySelector('.edit-name').value.trim();
    const username = card.querySelector('.edit-username').value.trim();
    $('#listError').textContent = '';
    button.disabled = true;
    try {
      if (action === 'save-profile') {
        await request('/admins/' + id, 'PUT', { name, username });
      } else if (action === 'toggle') {
        await request('/admins/' + id, 'PUT', { active: card.classList.contains('disabled') });
      } else if (action === 'password') {
        const passwordInput = card.querySelector('.new-password');
        if (passwordInput.value.length < 12) throw new Error('নতুন password কমপক্ষে ১২ অক্ষরের হতে হবে');
        await request('/admins/' + id, 'PUT', { password: passwordInput.value });
      } else if (action === 'remove-photo') {
        await request('/admins/' + id, 'PUT', { photo: '' });
      } else if (action === 'delete') {
        if (!window.confirm(`${name || username}-এর Admin account স্থায়ীভাবে মুছে দেবেন?`)) return;
        await request('/admins/' + id, 'DELETE');
      }
      await loadAdmins();
    } catch (error) {
      $('#listError').textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });

  $('#logoutButton').addEventListener('click', () => showLogin());

  document.querySelectorAll('[data-theme-preset]').forEach(button => {
    button.addEventListener('click', () => {
      setThemeForm(THEME_PRESETS[button.dataset.themePreset]);
      $('#themeStatus').textContent = 'প্রিভিউ দেখছেন · সেভ করলে সব portal-এ প্রয়োগ হবে';
    });
  });
  Object.values(themeFields).forEach(input => input.addEventListener('input', () => {
    updateThemePreview();
    document.querySelectorAll('[data-theme-preset]').forEach(button => button.classList.remove('on'));
    $('#themeStatus').textContent = 'পরিবর্তন সেভ করা হয়নি';
  }));
  $('#themeForm').addEventListener('submit', async event => {
    event.preventDefault();
    const button = $('#themeForm [type="submit"]');
    $('#themeStatus').textContent = '';
    setBusy(button, true);
    try {
      const { theme } = await request('/theme', 'PUT', themeFromForm());
      setThemeForm(theme);
      if (window.FoodPlaceTheme) window.FoodPlaceTheme.apply(theme);
      $('#themeStatus').textContent = `“${theme.name}” থিম সব portal-এ সেভ ও প্রয়োগ হয়েছে`;
    } catch (error) {
      $('#themeStatus').textContent = error.message;
    } finally {
      setBusy(button, false, 'থিম সেভ ও প্রয়োগ করুন');
    }
  });

  const bdDay = () => new Date(Date.now() + 6 * 36e5).toISOString().slice(0, 10);
  const num = v => v.toLocaleString('bn-BD');
  const clock = at => at ? new Date(at).toLocaleTimeString('bn-BD', { timeZone: 'Asia/Dhaka', hour: 'numeric', minute: '2-digit' }) : '—';
  let activity = null;
  const PORTALS = { manager: 'ব্যবস্থাপক', cashier: 'ক্যাশিয়ার', staff: 'কর্মী', 'super-admin': 'সুপার অ্যাডমিন' };
  function drawActivity() {
    if (!activity) return;
    const a = activity, portal = $('#actPortal').value, word = $('#actSearch').value.trim().toLowerCase();
    const match = x => !word || `${x.who} ${x.what || ''}`.toLowerCase().includes(word);
    const isToday = a.day === bdDay();
    $('#actStats').innerHTML = [['এখন সক্রিয়', a.people.filter(p => p.online).length], ['মোট এসেছে', a.people.length], ['লগইন', a.logins], ['ব্যর্থ লগইন', a.failed], ['পরিবর্তন', a.changes]]
      .map(([label, v]) => `<div><b>${num(v)}</b><span>${label}</span></div>`).join('');
    $('#actPeople').innerHTML = a.people.filter(p => (!portal || p.portal === portal) && match(p)).map(p => `<article class="${p.online ? 'live' : ''}">
      <b>${esc(p.who)}</b><em>${esc(PORTALS[p.portal] || p.portal)}</em>
      <span>${p.online ? '● এখন সক্রিয়' : 'শেষ দেখা ' + clock(p.last)}</span>
      <small>প্রথম ${clock(p.first)} · লগইন ${num(p.logins)} · পরিবর্তন ${num(p.changes)}</small></article>`).join('') || '<small>কেউ নেই।</small>';
    $('#actRows').innerHTML = a.logs.filter(match).map(l => `<tr class="${l.ok ? '' : 'bad'}"><td>${clock(l.at)}</td><td>${esc(l.who)}</td><td>${esc(PORTALS[l.portal] || l.portal)}</td><td>${esc(l.what)}</td><td>${esc(l.device || '—')}</td></tr>`).join('') || '<tr><td colspan="5">কোনো রেকর্ড নেই।</td></tr>';
    $('#actStatus').textContent = isToday ? 'আজকের হিসাব · প্রতি ৩০ সেকেন্ডে হালনাগাদ হয়' : `${a.day} তারিখের হিসাব`;
  }
  async function loadActivity() {
    if (dashboard.hidden || $('[data-page="activity"]').hidden) return;
    if (!$('#actDate').value) $('#actDate').value = $('#actDate').max = bdDay();
    try {
      activity = await request(`/activity?portal=${$('#actPortal').value}&date=${$('#actDate').value}`);
      drawActivity();
    } catch (error) {
      $('#actStatus').textContent = error.message;
    }
  }
  $('#actDate').addEventListener('change', loadActivity);
  $('#actSearch').addEventListener('input', drawActivity);
  $('#nav').addEventListener('click', () => setTimeout(loadActivity));
  $('#actPortal').addEventListener('change', loadActivity);
  setInterval(() => { if (!document.hidden) loadActivity(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadActivity(); });

  // ---- বিল মোছা ----
  let salesFound = 0, salesSeq = 0;
  const salesQuery = () => $('#salesAll').checked ? '' : $('#salesDate').value;
  async function countSales() {
    const seq = ++salesSeq, all = $('#salesAll').checked, date = salesQuery();
    $('#salesDate').disabled = all;
    $('#salesButton').disabled = true;
    $('#salesError').textContent = '';
    if (!all && !date) { $('#salesCount').textContent = 'তারিখ বাছুন'; return; }
    $('#salesCount').textContent = 'গোনা হচ্ছে…';
    try {
      const r = await request('/sales?date=' + date);
      if (seq !== salesSeq) return;
      salesFound = r.bills + r.removed;
      $('#salesCount').textContent = `বিল: ${r.bills.toLocaleString('bn-BD')}টি · সরানো আইটেম: ${r.removed.toLocaleString('bn-BD')}টি`;
      $('#salesButton').disabled = !salesFound;
    } catch (error) {
      if (seq === salesSeq) { $('#salesCount').textContent = ''; $('#salesError').textContent = error.message; }
    }
  }
  const refreshSales = () => { $('#salesOk').textContent = ''; countSales(); };
  $('#salesAll').addEventListener('change', refreshSales);
  $('#salesDate').addEventListener('change', refreshSales);
  $('#nav').addEventListener('click', e => {
    if (!e.target.closest('[data-view="sales"]')) return;
    if (!$('#salesDate').value) $('#salesDate').value = new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
    $('#salesPass').value = '';
    refreshSales();
  });
  $('#salesForm').addEventListener('submit', async event => {
    event.preventDefault();
    const all = $('#salesAll').checked, date = salesQuery(), button = $('#salesButton');
    if (!confirm(`${all ? 'সব দিনের' : date + ' তারিখের'} বিল ও সরানো আইটেম মুছবেন?\n${$('#salesCount').textContent}`)) return;
    button.disabled = true;
    $('#salesError').textContent = '';
    try {
      const r = await request('/sales/clear', 'POST', { all, date, password: $('#salesPass').value });
      $('#salesPass').value = '';
      await countSales();
      $('#salesOk').textContent = `${r.bills.toLocaleString('bn-BD')}টি বিল ও ${r.removed.toLocaleString('bn-BD')}টি সরানো আইটেম মোছা হয়েছে`;
    } catch (error) {
      $('#salesError').textContent = error.message;
      button.disabled = false;
    }
  });

  async function restoreSession() {
    if (!token()) return;
    try {
      await request('/session');
      showDashboard();
      loadAdmins().catch(error => { $('#listError').textContent = error.message; });
    } catch (error) {
      showLogin(error.message);
    }
  }

  loadTheme();
  restoreSession();
})();
