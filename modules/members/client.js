'use strict';

(() => {
  const root = document.querySelector('#member-app');
  if (!root) return;
  const flash = document.querySelector('[data-member-flash]');
  const lineCode = takeLineResult();
  const { view } = root.dataset;
  const theme = document.body.dataset.theme === 'campaign' ? '?theme=campaign' : '';
  // 登入後要回到的站內頁面：首頁與註冊頁看 ?next=，其他頁面就是自己。
  const nextPath = safeReturnPath(['home', 'register'].includes(view) ? new URL(location.href).searchParams.get('next') : location.pathname + location.search);
  const lineLoginUrl = '/line/login?next=' + encodeURIComponent(nextPath ?? '/home');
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
    // 登入狀態改變時，讓共用頁首的通知鈴鐺重新確認。
    if (method === 'POST' && ['/session', '/logout', '/password', '/password-reset'].includes(path)) document.dispatchEvent(new CustomEvent('rp:session', { detail: path }));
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
<p id="weight-hint"><small>請填寫大約體重，供排船配重及訓練安全使用。船次公布後，同船隊員及相關管理幹部可查看。您可以隨時更新。</small></p>
<label>槳側偏好<select name="preference" required>${chosen ? '' : '<option value="" disabled selected>請選擇</option>'}${preferenceOptions.map(([value, label]) =>
  `<option value="${esc(value || 'unset')}"${chosen && member.preference === value ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select></label>`;
  const contactFields = member => `${input('line_contact_id', 'LINE ID', member.line_contact_id, 'maxlength="100" autocapitalize="none" autocomplete="off"')}
<p><small>好友搜尋用的 ID，不是 LINE 顯示名稱。</small></p>
${input('instagram_account', 'Instagram 帳號', member.instagram_account, 'maxlength="100" autocapitalize="none" autocomplete="off"')}`;
  const raceFields = member => `${input('name', '真實姓名', member.name, 'maxlength="100" autocomplete="name"')}
${input('national_id', '身分證字號／居留證號碼', member.national_id, 'maxlength="20" autocapitalize="characters" autocomplete="off" spellcheck="false"')}
${nationalIdRequested ? '' : '<p><small>證號目前先不用填寫，需要時會另外通知。</small></p>'}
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
${claim_invalid ? '' : '<div class="admin-actions"><a class="button line-button" href="${esc(lineLoginUrl)}">使用 LINE 註冊或登入</a></div>'}</section>`;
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
    location.replace(nextPath && nextPath !== '/home' ? nextPath : '/home?welcome=1');
  }

  // ---- 登入 ----
  function showLogin() {
    me = null;
    root.innerHTML = `<section class="admin-card auth-card login-card"><h2>登入或註冊</h2>
<div class="login-line"><a class="button line-button" href="${esc(lineLoginUrl)}${lineCode === 'retry' ? '&amp;retry=1' : ''}">使用 LINE 登入或註冊</a>
<p>第一次使用請按上面的按鈕，用 LINE 驗證後設定帳號密碼。</p><p class="line-divider">或用帳號密碼</p></div>
<form data-member-form="login" class="admin-form">${username}${password('password', '密碼', 'current-password')}
<div data-status role="status" aria-live="polite"></div><button>登入</button></form>
<p><a href="/reset-password">忘記密碼？</a></p></section>`;
  }

  async function login(form) {
    const { account } = await api('/session', 'POST', values(form));
    // 幹部從隊員首頁登入、又沒有指定返回頁時，仍進幹部後台；隊員不導向後台。
    const staffHome = view === 'home' && account.role !== 'member' && !account.mustChange && (!nextPath || nextPath === '/home');
    if (staffHome) { location.replace('/central'); return; }
    say(flash);
    await render();
  }

  // ---- 本人資料 ----
  const passwordCard = mandatory => `<section class="admin-card"><h2>修改密碼</h2>${mandatory ? '<p>請先修改初始或重設密碼，再重新登入。</p>' : ''}
<form data-member-form="password" class="member-fields">${password('current', '目前密碼', 'current-password')}${password('password', '新密碼（至少 4 字元）', 'new-password')}${showPassword}
<div data-status role="status" aria-live="polite"></div><div class="admin-actions"><button>更新密碼</button></div></form>
<p><a href="/reset-password">忘記目前密碼？用 LINE 驗證設定新密碼</a></p></section>`;
  const editForm = (name, content, button) => `<form data-member-form="${name}"><div class="member-form-body">${content}</div>
<div data-status role="status" aria-live="polite"></div><div class="admin-actions"><button>${button}</button></div></form>`;

  function photoContent() {
    const photo = me.member.photo;
    return `${photo ? `${photo.content_type.startsWith('image/') ? `<a href="/api/me/photo/${photo.id}?inline=1" target="_blank" rel="noopener"><img class="attachment-thumb" src="/api/me/photo/${photo.id}?inline=1" alt="我的參賽照片"></a>` : `<p>${esc(photo.filename)}</p>`}
<div class="admin-actions"><a class="button subtle" href="/api/me/photo/${photo.id}" download>下載</a><button type="button" class="danger" data-member-action="photo-delete">刪除照片</button></div>`
      : '<div class="attachment-placeholder">尚無照片</div>'}
<label>${photo ? '更換照片' : '上傳照片'}（JPG、PNG 或 PDF，5MB 以內，選完自動上傳）<input type="file" data-member-photo accept="image/jpeg,image/png,application/pdf"></label>`;
  }

  // 未登入顯示登入卡、須改密碼顯示修改表單，並回傳 null；否則回傳帳號。
  async function signedIn() {
    let account;
    try { account = (await api('/session')).account; }
    catch (error) { if (error.status === 401) { showLogin(); return null; } throw error; }
    if (!account.mustChange) return account;
    root.innerHTML = passwordCard(true);
    return null;
  }
  const isStaff = account => account.role !== 'member';
  const accountCard = account => `<section class="admin-card"><p>登入帳號：${esc(account.username)}</p><div class="admin-actions">${isStaff(account) ? '<a class="button subtle" href="/central">前往隊務管理</a>' : ''}<button type="button" class="subtle" data-member-action="logout">登出</button></div></section>`;
  const noMemberCard = account => `<section class="admin-card"><h2>尚未連結隊員資料</h2><p>這個帳號還沒有對應的隊員主檔，所以沒有個人資料、繳費與賽事。請由超級管理員到「帳號與權限」連結${isStaff(account) ? '；幹部後台功能不受影響' : ''}。</p></section>`;
  const inactiveNote = '<p><strong>你的隊員狀態目前是停用。</strong>仍可查看及更新自己的資料；如需參加練習或賽事，請聯絡幹部。</p>';
  const raceForm = member => editForm('race', collapsible('賽務資料', racePurpose, raceFields(member)), '儲存賽務資料');
  const photoCard = () => `<section class="admin-card"><h2>參賽照片<small>（選填）</small></h2><div data-status="photo" role="status" aria-live="polite"></div><div data-photo>${photoContent()}</div></section>`;

  // ---- 隊員首頁 ----
  const reminderCards = ({ reminders, incomplete }) => `${reminders.map(({ title, items, action }) => `<div class="member-reminder"><h3>${esc(title)}</h3>
<ul>${items.map(item => `<li>${esc(item)}</li>`).join('')}</ul><a class="button dark" href="${esc(action.url)}">${esc(action.label)}</a></div>`).join('')}
${incomplete ? '<p>部分提醒暫時無法載入，請稍後重新整理。</p>' : reminders.length ? '' : '<p>目前沒有待辦事項。</p>'}`;
  const scopeLabels = { member: '隊內公告', staff: '幹部公告' };
  const noticeCards = notices => notices.length ? notices.map(notice => `<article class="member-notice"><p><small>${esc([notice.category, notice.publish_date, ...(notice.pinned ? ['置頂'] : []), scopeLabels[notice.viewer_scope] ?? '公開公告'].join(' · '))}</small></p>
<h3>${esc(notice.title)}</h3><p class="notice-body">${esc(notice.body)}</p>${notice.link_url ? `<a class="button dark" href="${esc(notice.link_url)}" target="_blank" rel="noopener noreferrer">${esc(notice.link_label)}</a>` : ''}</article>`).join('') : '<p>目前沒有公告。</p>';

  async function showHome() {
    const account = await signedIn();
    if (!account) return;
    // 已登入又帶著返回頁（例如從繳費頁過來）就直接過去。
    if (nextPath && nextPath !== '/home' && !lineCode) { location.replace(nextPath); return; }
    const [personal, notices] = await Promise.all([api('/me/reminders'), api('/notices' + theme).catch(() => null)]);
    const { member } = personal;
    const link = (path, label) => `<a class="button subtle" href="${path}${theme}">${label}</a>`;
    root.innerHTML = `${member ? `<section class="admin-card"><h2>${serial(member.serial_no)} ${esc(member.nickname)}</h2>${member.active ? '' : inactiveNote}</section>
<section class="admin-card"><h2>待辦提醒</h2>${reminderCards(personal)}</section>` : noMemberCard(account)}
<section class="admin-card"><h2>隊員功能</h2><div class="admin-actions">${member ? link('/members', '我的資料') + link('/calendar', '行事曆') + link('/training', '練習意願') + link('/activities', '活動') + link('/fees', '我的繳費') + link('/race-entry', '我的賽事與補件') : link('/members', '帳號設定')}
${link('/dispatch', '我的船次')}${link('/river', '河道監控與天氣')}</div></section>
<section class="admin-card"><h2>公告</h2>${notices ? noticeCards(notices.notices) : '<p>公告暫時無法載入，請稍後重新整理。</p>'}</section>
${accountCard(account)}`;
  }

  // ---- 我的賽事與補件 ----
  const linkNotes = {
    invalid: '這條補件連結已過期或已撤銷。你已登入，可以直接在這裡補件。',
    mismatch: '這條補件連結不是給目前登入的帳號，無法使用。若連結是傳給你的，請登出後改用自己的帳號登入；以下只會顯示目前帳號本人的資料。',
    absent: '你目前不在這條連結指定的賽事名單中，如有疑問請聯絡賽務。',
  };
  const raceList = races => races.length ? `<ul class="member-races">${races.map(race => `<li><strong>${esc(race.race_name)}</strong>${race.group_name ? `（${esc(race.group_name)}）` : ''}
<p>${race.missing.length ? '尚缺：' + esc(race.missing.join('、')) : '✓ 資料已齊全'}</p></li>`).join('')}</ul>` : '<p>目前沒有被選入的賽事。</p>';
  async function refreshRaces() {
    const list = root.querySelector('[data-races]');
    if (list) list.innerHTML = raceList((await api('/me/races')).races);
  }

  async function showRaces() {
    const account = await signedIn();
    if (!account) return;
    if (!account.memberId) { root.innerHTML = noMemberCard(account) + accountCard(account); return; }
    const [self, { races, link }] = await Promise.all([api('/me'), api('/me/races')]);
    me = self;
    const note = link && linkNotes[link.status === 'ok' && !races.some(race => race.race_id === link.race_id) ? 'absent' : link.status];
    // 從活動報名過來補件：補齊後回到該活動確認報名。
    const activity = new URL(location.href).searchParams.get('activity');
    root.innerHTML = `${/^[a-f0-9-]{36}$/.test(activity ?? '') ? `<section class="admin-card"><p><strong>補齊下方資料後，請回到活動完成報名。</strong>儲存資料不等於報名；參賽照片可以之後再補。</p><div class="admin-actions"><a class="button dark" href="/activities?id=${activity}">回到活動報名</a></div></section>` : ''}${note ? `<section class="admin-card"><p><strong>${note}</strong></p></section>` : ''}
<section class="admin-card"><h2>${serial(me.member.serial_no)} ${esc(me.member.nickname || me.member.name)}</h2><div data-races>${raceList(races)}</div>
<p><small>在下面補一次，所有賽事都會更新。名單與參賽組別由賽務幹部設定。</small></p></section>
<section class="admin-card">${raceForm(me.member)}</section>${photoCard()}${accountCard(account)}`;
    if (activity || races.some(race => race.missing.length)) root.querySelector('details').open = true;
  }

  // ---- 忘記密碼：以 LINE 重新驗證 ----
  async function showReset() {
    const { pending } = await api('/password-reset');
    root.innerHTML = pending ? `<section class="admin-card auth-card"><h2>設定新密碼</h2><div class="member-line">${picture(pending)}<span class="member-line-name">LINE 已驗證${pending.name ? '：' + esc(pending.name) : ''}</span></div>
<form data-member-form="reset" class="member-fields"><label>登入帳號<input value="${esc(pending.username)}" autocomplete="username" readonly></label>${password('password', '新密碼（至少 4 字元）', 'new-password')}${showPassword}
<p><small>請在 10 分鐘內完成。設定後其他裝置會登出；LINE 綁定與隊員資料不變。</small></p>
<div data-status role="status" aria-live="polite"></div><div class="admin-actions"><button>設定新密碼</button></div></form></section>`
      : `<section class="admin-card auth-card"><h2>用 LINE 驗證本人</h2><p>帳號有綁定 LINE 就能自己設定新密碼，不需要原密碼。為了安全，LINE 會請你重新登入一次。</p>
<div class="admin-actions"><a class="button line-button" href="/line/login?mode=reset">用 LINE 驗證</a></div>
<p>沒有綁定 LINE，或原本的 LINE 也無法使用時，請聯絡超級管理員；確認本人身分後會協助重設密碼並解除舊的 LINE 綁定。</p></section>`;
  }

  async function submitReset(form) {
    const { account } = await api('/password-reset', 'POST', values(form));
    root.innerHTML = `<section class="admin-card auth-card"><h2>新密碼已設定</h2><p>已用新密碼登入，其他裝置的登入都已失效。</p>
<div class="admin-actions">${isStaff(account) ? '<a class="button" href="/central">前往隊務管理</a>' : ''}<a class="button${isStaff(account) ? ' subtle' : ''}" href="/home">前往隊員首頁</a></div></section>`;
  }

  async function showMe() {
    const account = await signedIn();
    if (!account) return;
    const [self, line] = await Promise.all([api('/me'), api('/line-login').catch(() => null)]);
    me = self;
    const member = me.member;
    root.innerHTML = `${member ? `<section class="admin-card"><h2>${serial(member.serial_no)} ${esc(member.nickname || member.name)}</h2>
${member.active ? '' : inactiveNote}
${editForm('basic', `<div class="member-fields">${basicFields(member, true)}</div>`, '儲存基本資料')}
<p><small>最後更新：<span data-updated="member">${when(member.member_updated_at)}</span></small></p></section>
<section class="admin-card">${editForm('contact', collapsible('社群帳號', contactPurpose, contactFields(member)), '儲存社群帳號')}</section>
<section class="admin-card">${raceForm(member)}</section>
${photoCard()}`
      : noMemberCard(account)}
${passwordCard(false)}
<section class="admin-card"><h2>LINE 登入</h2>${line?.linked ? `<div class="member-line">${picture(line.linked)}<span class="member-line-name">已綁定${line.linked.name ? '：' + esc(line.linked.name) : ''}</span></div><p>要解除或更換 LINE，${isStaff(account) ? '請到隊務管理的「密碼與 LINE 登入」。' : '請聯絡幹部。'}</p>`
      : '<p>綁定後可直接用 LINE 登入，帳號密碼仍可使用。</p><div class="admin-actions"><a class="button line-button" href="/line/login?mode=link&amp;next=/members">綁定 LINE</a></div>'}</section>
${accountCard(account)}`;
  }

  // 只送出有變更的欄位；不同區塊各自儲存，不影響其他區塊尚未儲存的內容。
  async function saveSection(form, status) {
    const data = values(form);
    const changes = Object.fromEntries(Object.entries(data).filter(([key, value]) => value.trim() !== String(me.member[key] ?? '')));
    if (!Object.keys(changes).length) return say(status, '沒有變更。', 'neutral');
    me = await api('/me', 'PATCH', { ...changes, member_version: me.member.member_version, profile_version: me.member.profile_version });
    for (const key of Object.keys(data)) if (key !== 'preference') form.elements[key].value = me.member[key] ?? '';
    const updated = root.querySelector('[data-updated="member"]');
    if (updated) updated.textContent = when(me.member.member_updated_at);
    say(status, '✓ 已儲存。');
    await refreshRaces().catch(() => {});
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
          await login(form);
          break;
        case 'reset': await submitReset(form); return;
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
      await refreshRaces().catch(() => {});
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
        await refreshRaces().catch(() => {});
      }
    } catch (error) { say(button.dataset.memberAction === 'logout' ? flash : status, error.message, 'error'); }
    finally { button.disabled = false; }
  });

  const views = { home: showHome, me: showMe, races: showRaces, register: showRegister, reset: showReset };
  const render = () => views[view]();

  (async () => {
    try { await render(); }
    catch { root.innerHTML = '<section class="admin-card"><p>暫時無法載入，請重新整理。</p></section>'; }
    const url = new URL(location.href);
    if (url.searchParams.has('welcome')) {
      url.searchParams.delete('welcome');
      history.replaceState(null, '', url);
      say(flash, '註冊完成！之後可用 LINE 或帳號密碼登入。參賽照片可到「我的資料」上傳。');
    }
    if (lineCode) say(flash, lineMessages[lineCode][0], lineMessages[lineCode][1] ? 'error' : 'success');
  })();
})();
