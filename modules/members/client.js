'use strict';

(() => {
  const root = document.querySelector('#member-app');
  if (!root) return;
  const flash = document.querySelector('[data-member-flash]');
  const lineCode = takeLineResult();
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const serial = value => '#' + String(value).padStart(3, '0');
  const when = value => value ? new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)) : '尚未更新';
  let me = null;

  async function api(path, method = 'GET', payload) {
    const form = payload instanceof FormData;
    const response = await fetch('/api' + path, { method, credentials: 'same-origin', cache: 'no-store',
      ...(method === 'GET' ? {} : form ? { body: payload } : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload ?? {}) }) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(body.error ?? '操作失敗，請稍後再試。'), { status: response.status });
    return body;
  }
  function say(target, text = '', tone = 'success') {
    if (!target) return;
    target.dataset.inlineStatus = '';
    target.dataset.tone = tone;
    target.textContent = text;
  }

  // ---- 註冊與本人資料共用的欄位 ----
  const input = (name, label, value, attributes = '') => `<label>${label}<input name="${name}" value="${esc(value)}" ${attributes}></label>`;
  const preferenceOptions = [['', '尚未確定'], ['L', '左槳'], ['R', '右槳'], ['both', '均可'], ['L>R', '左>右'], ['R>L', '左<右']];
  const basicFields = (member, chosen) => `${input('nickname', '暱稱', member.nickname, 'maxlength="100" required autocomplete="nickname"')}
<label>大約體重（kg）<input name="weight" inputmode="decimal" value="${esc(member.weight)}" required autocomplete="off" aria-describedby="weight-hint"></label>
<p id="weight-hint"><small>提供大概的體重即可，主要供排船配重使用，日後可隨時修改。</small></p>
<label>槳側偏好<select name="preference" required>${chosen ? '' : '<option value="" disabled selected>請選擇</option>'}${preferenceOptions.map(([value, label]) =>
  `<option value="${esc(value || 'unset')}"${chosen && member.preference === value ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select></label>`;
  const contactFields = member => `${input('line_contact_id', 'LINE ID', member.line_contact_id, 'maxlength="100" autocapitalize="none" autocomplete="off"')}
<p><small>好友搜尋用的 ID，不是 LINE 顯示名稱。</small></p>
${input('instagram_account', 'Instagram 帳號', member.instagram_account, 'maxlength="100" autocapitalize="none" autocomplete="off"')}`;
  const raceFields = member => `${input('name', '真實姓名', member.name, 'maxlength="100" autocomplete="name"')}
${input('national_id', '身分證字號／居留證號碼', member.national_id, 'maxlength="20" autocapitalize="characters" autocomplete="off" spellcheck="false"')}
${input('contact', '手機號碼', member.contact, 'type="tel" maxlength="200" autocomplete="tel"')}
${input('birthday', '出生日期', member.birthday, 'type="date" autocomplete="bday"')}
${input('emergency_contact_name', '緊急聯絡人姓名', member.emergency_contact_name, 'maxlength="100" autocomplete="off"')}
${input('emergency_contact_phone', '緊急聯絡人電話', member.emergency_contact_phone, 'type="tel" maxlength="40" autocomplete="off"')}`;
  const contactPurpose = '僅供幹部因隊務需要與您聯絡，不公開展示，亦不作其他用途。';
  const racePurpose = '報名賽事時才需要，可以之後再補。只有你本人和有賽務權限的幹部看得到。';
  const collapsible = (title, purpose, content) => `<h2>${title}<small>（選填）</small></h2><p>${purpose}</p>
<details class="member-optional"><summary>展開填寫</summary><div class="member-fields">${content}</div></details>`;
  function values(form) {
    const data = Object.fromEntries(new FormData(form));
    if (data.preference === 'unset') data.preference = '';
    return data;
  }
  const picture = line => line.picture ? `<img class="member-thumb" src="${esc(line.picture)}" alt="" width="40" height="40" referrerpolicy="no-referrer">` : '';
  const password = (name, label, autocomplete) => `<label>${label}<input name="${name}" type="password" autocomplete="${autocomplete}" maxlength="128" ${autocomplete === 'new-password' ? 'minlength="4"' : ''} required></label>`;
  const showPassword = '<label class="check"><input type="checkbox" data-show-password>顯示密碼</label>';
  const username = '<label>登入帳號<input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" minlength="3" maxlength="32" required></label>';

  // ---- 註冊 ----
  async function showRegister() {
    const { pending, claim, claim_invalid } = await api('/register');
    if (!pending || claim_invalid) {
      root.innerHTML = `<section class="admin-card auth-card"><h2>${claim_invalid ? '認領連結已失效' : '請先使用 LINE 驗證'}</h2>
<p>${claim_invalid ? '請聯絡幹部重新產生認領連結，再從新的連結開始。' : '首次註冊須先用 LINE 確認身分；驗證後 30 分鐘內完成填寫。'}</p>
${claim_invalid ? '' : '<div class="admin-actions"><a class="button line-button" href="/line/login?from=members">使用 LINE 註冊或登入</a></div>'}</section>`;
      return;
    }
    root.innerHTML = `<section class="admin-card"><div class="member-line">${picture(pending)}<span class="member-line-name">LINE：${esc(pending.name || '已驗證')}</span></div>
${claim ? `<p>完成後會連結到幹部為你建立的隊員資料 <strong>${serial(claim.serial_no)} ${esc(claim.nickname)}</strong>。選填欄位留空會保留原有資料。</p>` : ''}
<p><small>已經有帳號了？請不要重複註冊，改到<a href="/members">我的資料</a>用帳號密碼登入，再綁定這個 LINE。</small></p></section>
<form data-member-form="register"><section class="admin-card"><h2>帳號設定</h2><div class="member-fields">${username}
<p><small>3–32 字，以英文字母開頭，可用英文、數字、底線或連字號；不分大小寫。</small></p>
${password('password', '密碼（至少 4 字元）', 'new-password')}${showPassword}</div></section>
<section class="admin-card"><h2>基本資料</h2><div class="member-fields">${basicFields(claim ?? {}, Boolean(claim))}</div></section>
<section class="admin-card">${collapsible('社群帳號', contactPurpose, contactFields({}))}</section>
<section class="admin-card">${collapsible('賽務資料', racePurpose, raceFields({}) + '<p><small>參賽照片請在註冊完成後，到「我的資料」上傳。</small></p>')}</section>
<section class="admin-card"><div data-status role="status" aria-live="polite"></div><div class="admin-actions"><button>完成註冊</button></div></section></form>`;
    root.dataset.memberVersion = claim?.member_version ?? '';
  }

  async function submitRegister(form) {
    const data = Object.fromEntries(Object.entries(values(form)).filter(([key, value]) => value !== '' || key === 'preference'));
    if (root.dataset.memberVersion) data.member_version = Number(root.dataset.memberVersion);
    await api('/register', 'POST', data);
    location.replace('/members?welcome=1');
  }

  // ---- 登入 ----
  function showLogin() {
    me = null;
    root.innerHTML = `<section class="admin-card auth-card login-card"><h2>登入或註冊</h2>
<div class="login-line"><a class="button line-button" href="/line/login?from=members${lineCode === 'retry' ? '&retry=1' : ''}">使用 LINE 登入或註冊</a>
<p>第一次使用請按上面的按鈕，用 LINE 驗證後設定帳號密碼。</p><p class="line-divider">或用帳號密碼</p></div>
<form data-member-form="login" class="admin-form">${username}${password('password', '密碼', 'current-password')}
<div data-status role="status" aria-live="polite"></div><button>登入</button></form></section>`;
  }

  // ---- 本人資料 ----
  const passwordCard = mandatory => `<section class="admin-card"><h2>修改密碼</h2>${mandatory ? '<p>請先修改初始或重設密碼，再重新登入。</p>' : ''}
<form data-member-form="password" class="member-fields">${password('current', '目前密碼', 'current-password')}${password('password', '新密碼（至少 4 字元）', 'new-password')}${showPassword}
<div data-status role="status" aria-live="polite"></div><div class="admin-actions"><button>更新密碼</button></div></form></section>`;
  const editForm = (name, content, button) => `<form data-member-form="${name}"><div class="member-form-body">${content}</div>
<div data-status role="status" aria-live="polite"></div><div class="admin-actions"><button>${button}</button></div></form>`;

  function photoContent() {
    const photo = me.member.photo;
    return `${photo ? `${photo.content_type.startsWith('image/') ? `<a href="/api/me/photo/${photo.id}?inline=1" target="_blank" rel="noopener"><img class="attachment-thumb" src="/api/me/photo/${photo.id}?inline=1" alt="我的參賽照片"></a>` : `<p>${esc(photo.filename)}</p>`}
<div class="admin-actions"><a class="button subtle" href="/api/me/photo/${photo.id}" download>下載</a><button type="button" class="danger" data-member-action="photo-delete">刪除照片</button></div>`
      : '<div class="attachment-placeholder">尚無照片</div>'}
<label>${photo ? '更換照片' : '上傳照片'}（JPG、PNG 或 PDF，5MB 以內，選完自動上傳）<input type="file" data-member-photo accept="image/jpeg,image/png,application/pdf"></label>`;
  }

  async function showMe() {
    let account;
    try { account = (await api('/session')).account; }
    catch (error) { if (error.status === 401) return showLogin(); throw error; }
    if (account.mustChange) { root.innerHTML = passwordCard(true); return; }
    const [self, line] = await Promise.all([api('/me'), api('/line-login').catch(() => null)]);
    me = self;
    const member = me.member;
    const staff = account.role !== 'member';
    root.innerHTML = `${member ? `<section class="admin-card"><h2>${serial(member.serial_no)} ${esc(member.nickname || member.name)}</h2>
${member.active ? '' : '<p><strong>你的隊員狀態目前是停用。</strong>仍可查看及更新自己的資料；如需參加練習或賽事，請聯絡幹部。</p>'}
${editForm('basic', `<div class="member-fields">${basicFields(member, true)}</div>`, '儲存基本資料')}
<p><small>最後更新：<span data-updated="member">${when(member.member_updated_at)}</span></small></p></section>
<section class="admin-card">${editForm('contact', collapsible('社群帳號', contactPurpose, contactFields(member)), '儲存社群帳號')}</section>
<section class="admin-card">${editForm('race', collapsible('賽務資料', racePurpose, raceFields(member)), '儲存賽務資料')}</section>
<section class="admin-card"><h2>參賽照片<small>（選填）</small></h2><div data-status="photo" role="status" aria-live="polite"></div><div data-photo>${photoContent()}</div></section>`
      : `<section class="admin-card"><h2>尚未連結隊員資料</h2><p>這個帳號還沒有對應的隊員主檔，請由超級管理員到「帳號與權限」連結。</p></section>`}
${passwordCard(false)}
<section class="admin-card"><h2>LINE 登入</h2>${line?.linked ? `<div class="member-line">${picture(line.linked)}<span class="member-line-name">已綁定${line.linked.name ? '：' + esc(line.linked.name) : ''}</span></div><p>要解除或更換 LINE，${staff ? '請到隊務管理的「密碼與 LINE 登入」。' : '請聯絡幹部。'}</p>`
      : '<p>綁定後可直接用 LINE 登入，帳號密碼仍可使用。</p><div class="admin-actions"><a class="button line-button" href="/line/login?mode=link&from=members">綁定 LINE</a></div>'}</section>
<section class="admin-card"><p>登入帳號：${esc(account.username)}</p><div class="admin-actions">${staff ? '<a class="button subtle" href="/central">前往隊務管理</a>' : ''}<button type="button" class="subtle" data-member-action="logout">登出</button></div></section>`;
  }

  // 只送出有變更的欄位；不同區塊各自儲存，不影響其他區塊尚未儲存的內容。
  async function saveSection(form, status) {
    const data = values(form);
    const changes = Object.fromEntries(Object.entries(data).filter(([key, value]) => value.trim() !== String(me.member[key] ?? '')));
    if (!Object.keys(changes).length) return say(status, '沒有變更。', 'neutral');
    me = await api('/me', 'PATCH', { ...changes, member_version: me.member.member_version, profile_version: me.member.profile_version });
    for (const key of Object.keys(data)) if (key !== 'preference') form.elements[key].value = me.member[key] ?? '';
    document.querySelector('[data-updated="member"]').textContent = when(me.member.member_updated_at);
    say(status, '✓ 已儲存。');
  }

  root.addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.target;
    const status = form.querySelector('[data-status]');
    const button = form.querySelector('button:not([type="button"])');
    button.disabled = true;
    say(status);
    try {
      switch (form.dataset.memberForm) {
        case 'register': await submitRegister(form); return;
        case 'login':
          await api('/session', 'POST', values(form));
          await showMe();
          break;
        case 'password':
          await api('/password', 'POST', values(form));
          showLogin();
          say(flash, '密碼已更新，請用新密碼登入。');
          break;
        default: await saveSection(form, status);
      }
    } catch (error) {
      if (error.status === 401 && me) { showLogin(); say(flash, '登入已失效，請重新登入。', 'error'); }
      else say(status, error.status ? error.message : '無法連線，請稍後再試。', 'error');
    } finally { button.disabled = false; }
  });

  root.addEventListener('change', async event => {
    if (event.target.matches('[data-show-password]')) {
      for (const field of event.target.closest('form').querySelectorAll('input[name="password"],input[name="current"]')) field.type = event.target.checked ? 'text' : 'password';
      return;
    }
    if (!event.target.matches('[data-member-photo]') || !event.target.files.length) return;
    const status = root.querySelector('[data-status="photo"]');
    const data = new FormData();
    data.append('file', event.target.files[0]);
    event.target.disabled = true;
    say(status, '照片上傳中…', 'neutral');
    try {
      me = { ...me, member: { ...me.member, photo: (await api('/me/photo', 'POST', data)).member.photo } };
      say(status, '✓ 照片已上傳。');
    } catch (error) { say(status, error.status ? error.message : '上傳失敗，請稍後再試。', 'error'); }
    root.querySelector('[data-photo]').innerHTML = photoContent();
  });

  root.addEventListener('click', async event => {
    const button = event.target.closest('[data-member-action]');
    if (!button) return;
    button.disabled = true;
    const status = root.querySelector('[data-status="photo"]');
    try {
      if (button.dataset.memberAction === 'logout') {
        await api('/logout', 'POST');
        showLogin();
        say(flash, '已登出。');
      } else if (confirm('確定要刪除參賽照片？')) {
        me = { ...me, member: { ...me.member, photo: (await api('/me/photo/' + me.member.photo.id, 'DELETE')).member.photo } };
        root.querySelector('[data-photo]').innerHTML = photoContent();
        say(status, '照片已刪除。');
      }
    } catch (error) { say(button.dataset.memberAction === 'logout' ? flash : status, error.message, 'error'); }
    finally { button.disabled = false; }
  });

  (async () => {
    try { await (root.dataset.view === 'register' ? showRegister() : showMe()); }
    catch { root.innerHTML = '<section class="admin-card"><p>暫時無法載入，請重新整理。</p></section>'; }
    const url = new URL(location.href);
    if (url.searchParams.has('welcome')) {
      url.searchParams.delete('welcome');
      history.replaceState(null, '', url);
      say(flash, '註冊完成！之後可用 LINE 或帳號密碼登入。有參賽照片的話，可以在下方上傳。');
    }
    if (lineCode) say(flash, lineMessages[lineCode][0], lineMessages[lineCode][1] ? 'error' : 'success');
  })();
})();
