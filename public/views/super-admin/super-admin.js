(() => {
  const $ = selector => document.querySelector(selector);
  const tokenKey = 'foodPlaceSuperAdminToken';
  const token = () => sessionStorage.getItem(tokenKey) || '';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
  const loginView = $('#loginView'), dashboard = $('#dashboard');

  function showLogin(message = '') {
    sessionStorage.removeItem(tokenKey);
    loginView.hidden = false;
    dashboard.hidden = true;
    $('#loginError').textContent = message;
  }

  function showDashboard() {
    loginView.hidden = true;
    dashboard.hidden = false;
    $('#welcomeName').textContent = 'Super Admin';
  }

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

  async function loadAdmins() {
    const list = await request('/admins');
    $('#adminCount').textContent = list.length.toLocaleString('bn-BD');
    $('#adminList').innerHTML = list.length ? list.map(admin => `
      <article class="admin-card${admin.active ? '' : ' disabled'}" data-id="${esc(admin.id)}">
        <div class="admin-head">
          <span class="avatar" aria-hidden="true">${esc([...admin.name][0] || '?')}</span>
          <span class="admin-title"><b>${esc(admin.name)}</b><small>@${esc(admin.username)}</small></span>
          <span class="badge${admin.active ? ' on' : ''}">${admin.active ? 'অ্যাক্সেস চালু' : 'অ্যাক্সেস বন্ধ'}</span>
        </div>
        <div class="edit-grid">
          <label class="field"><span>Admin-এর নাম</span><input class="edit-name" value="${esc(admin.name)}" maxlength="60" aria-label="Admin-এর নাম"></label>
          <label class="field"><span>Login username</span><input class="edit-username" value="${esc(admin.username)}" maxlength="40" autocapitalize="none" aria-label="Login username"></label>
        </div>
        <div class="perm-grid">${admin.areas.map(area => `<label class="field"><span>${esc(area.label)}</span><select class="edit-perm" data-area="${esc(area.key)}">${[['none', 'বন্ধ'], ['read', 'শুধু দেখা'], ['write', 'দেখা ও বদলানো']].map(([value, text]) => `<option value="${value}"${admin.perms[area.key] === value ? ' selected' : ''}>${text}</option>`).join('')}</select></label>`).join('')}</div>
        <div class="card-buttons">
          <button type="button" class="secondary" data-action="save-profile">নাম / username সংরক্ষণ</button>
          <button type="button" class="secondary" data-action="toggle">${admin.active ? 'অ্যাক্সেস বন্ধ করুন' : 'অ্যাক্সেস চালু করুন'}</button>
          <label class="password-change"><input class="new-password" type="password" placeholder="নতুন password (১২+ অক্ষর)" minlength="12" maxlength="72" autocomplete="new-password"><button type="button" class="secondary" data-action="password">Password বদল</button></label>
          <button type="button" class="danger" data-action="delete">Admin মুছুন</button>
        </div>
      </article>
    `).join('') : '<div class="empty-state">এখনো কোনো Admin account নেই।<br>বাম পাশের ফর্ম থেকে প্রথম Admin তৈরি করুন—তারপর সে Manager portal-এ ঢুকতে পারবে।</div>';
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

  $('#createForm').addEventListener('submit', async event => {
    event.preventDefault();
    const button = $('#createButton');
    $('#createError').textContent = '';
    setBusy(button, true);
    try {
      await request('/admins', 'POST', {
        name: $('#createName').value,
        username: $('#createUsername').value,
        password: $('#createPassword').value,
        active: $('#createActive').checked
      });
      event.target.reset();
      $('#createActive').checked = true;
      await loadAdmins();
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

  $('#adminList').addEventListener('change', async event => {
    const select = event.target.closest('.edit-perm');
    if (!select) return;
    $('#listError').textContent = '';
    select.disabled = true;
    try {
      await request('/admins/' + encodeURIComponent(select.closest('.admin-card').dataset.id), 'PUT', { perm: { area: select.dataset.area, level: select.value } });
      await loadAdmins();
    } catch (error) {
      $('#listError').textContent = error.message;
      await loadAdmins().catch(() => {});
    }
  });

  $('#logoutButton').addEventListener('click', () => showLogin());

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

  restoreSession();
})();
