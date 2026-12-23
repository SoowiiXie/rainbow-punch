'use strict';

(() => {
  const root = document.querySelector('#member-app');
  if (!root) return;
  const flash = document.querySelector('[data-member-flash]');
  const lineCode = takeLineResult();
  const { view } = root.dataset;
  // 登入後要回到的站內頁面：首頁與註冊頁看 ?next=，其他頁面就是自己。
  const nextPath = safeReturnPath(['home', 'register'].includes(view) ? new URL(location.href).searchParams.get('next') : location.pathname + location.search);
  const lineLoginUrl = '/line/login?next=' + encodeURIComponent(nextPath ?? '/home');
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const serial = value => '#' + String(value).padStart(3, '0');
  const when = value => value ? i18nDateTime(value) : t('members.not_updated_yet');
  let me = null;

  async function api(path, method = 'GET', payload) {
    const form = payload instanceof FormData;
    const response = await fetch('/api' + path, { method, credentials: 'same-origin', cache: 'no-store',
      ...(method === 'GET' ? {} : form ? { body: payload } : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload ?? {}) }) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(i18nError(body, t('common.didnt_work_try_again_later'))), { status: response.status });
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
  const preferenceOptions = [['', t('common.maybe')], ['L', t('common.left')], ['R', t('common.right')], ['both', t('common.either')], ['L>R', t('common.left_right')], ['R>L', t('common.right_left')]];
  const basicFields = (member, chosen) => `${input('nickname', t('members.nickname'), member.nickname, 'maxlength="100" required autocomplete="nickname"')}
<label>${t('members.approximate_weight_kg')}<input name="weight" inputmode="decimal" value="${esc(member.weight)}" required autocomplete="off" aria-describedby="weight-hint"></label>
<p id="weight-hint"><small>${t('members.enter_approximate_weight_its_used_balance')}</small></p>
<label>${t('common.paddling_side')}<select name="preference" required>${chosen ? '' : '<option value="" disabled selected>' + t('common.select') + '</option>'}${preferenceOptions.map(([value, label]) =>
  `<option value="${esc(value || 'unset')}"${chosen && member.preference === value ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select></label>`;
  const contactFields = member => `${input('line_contact_id', 'LINE ID', member.line_contact_id, 'maxlength="100" autocapitalize="none" autocomplete="off"')}
<p><small>${t('members.id_used_for_friend_search_not')}</small></p>
${input('instagram_account', t('members.instagram_account'), member.instagram_account, 'maxlength="100" autocapitalize="none" autocomplete="off"')}`;
  const raceFields = member => `${input('name', t('members.legal_name'), member.name, 'maxlength="100" autocomplete="name"')}
${input('national_id', t('common.national_id_arc_number'), member.national_id, 'maxlength="20" autocapitalize="characters" autocomplete="off" spellcheck="false"')}
${nationalIdRequested ? '' : '<p><small>' + t('members.dont_need_enter_id_number_for') + '</small></p>'}
${input('contact', t('members.mobile_number'), member.contact, 'type="tel" maxlength="200" autocomplete="tel"')}
${input('birthday', t('members.date_birth'), member.birthday, 'type="date" autocomplete="bday"')}
${input('emergency_contact_name', t('members.emergency_contact_name'), member.emergency_contact_name, 'maxlength="100" autocomplete="off"')}
${input('emergency_contact_phone', t('common.emergency_contact_phone'), member.emergency_contact_phone, 'type="tel" maxlength="40" autocomplete="off"')}`;
  const contactPurpose = t('members.only_for_staff_contact_about_team');
  const racePurpose = t('members.only_needed_when_enter_race_can');
  const collapsible = (title, purpose, content) => `<h2>${title}<small>${t('members.optional_2')}</small></h2><p>${purpose}</p>
<details class="member-optional"><summary>${t('members.open_fill_in')}</summary><div class="member-fields">${content}</div></details>`;
  function values(form) {
    const data = Object.fromEntries(new FormData(form));
    if (data.preference === 'unset') data.preference = '';
    return data;
  }
  const picture = line => line.picture ? `<img class="member-thumb" src="${esc(line.picture)}" alt="" width="40" height="40" referrerpolicy="no-referrer">` : '';
  const password = (name, label, autocomplete) => `<label>${label}<input name="${name}" type="password" autocomplete="${autocomplete}" maxlength="128" ${autocomplete === 'new-password' ? 'minlength="4"' : ''} required></label>`;
  const showPassword = '<label class="check"><input type="checkbox" data-show-password>' + t('members.show_password') + '</label>';
  const username = '<label>' + t('common.username') + '<input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" minlength="3" maxlength="32" required></label>';

  // ---- 註冊 ----
  async function showRegister() {
    const { pending, claim, claim_invalid } = await api('/register');
    if (!pending || claim_invalid) {
      root.innerHTML = `<section class="admin-card auth-card"><h2>${claim_invalid ? t('members.claim_link_no_longer_valid') : t('members.verify_with_line_first')}</h2>
<p>${claim_invalid ? t('members.ask_staff_for_new_claim_link') : t('members.first_time_registration_needs_line_confirm')}</p>
${claim_invalid ? '' : '<div class="admin-actions"><a class="button line-button" href="${esc(lineLoginUrl)}">' + t('members.sign_up_log_in_with_line') + '</a></div>'}</section>`;
      return;
    }
    root.innerHTML = `<section class="admin-card"><div class="member-line">${picture(pending)}<span class="member-line-name">LINE${punct.colon}${esc(pending.name || t('members.verified'))}</span></div>
${claim ? `<p>${t('members.linked_member_record_staff_created_for', { serial: serial(claim.serial_no), nickname: esc(claim.nickname) })}</p>` : ''}
<p><small>${t('members.already_have_account_dont_register_again', { link: '<a href="/members">' })}</small></p></section>
<form data-member-form="register"><section class="admin-card"><h2>${t('common.account_settings')}</h2><div class="member-fields">${username}
<p><small>${t('members.3_32_characters_starting_with_letter')}</small></p>
${password('password', t('members.password_at_least_4_characters'), 'new-password')}${showPassword}</div></section>
<section class="admin-card"><h2>${t('members.basic_details')}</h2><div class="member-fields">${basicFields(claim ?? {}, Boolean(claim))}</div></section>
<section class="admin-card">${collapsible(t('members.social_account'), contactPurpose, contactFields({}))}</section>
<section class="admin-card">${collapsible(t('common.race_details'), racePurpose, raceFields({}) + '<p><small>' + t('members.after_registering_can_upload_race_photo') + '</small></p>')}</section>
<section class="admin-card"><div data-status role="status" aria-live="polite"></div><div class="admin-actions"><button>${t('members.finish_registration')}</button></div></section></form>`;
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
    root.closest('main').classList.remove('home-ready');
    root.innerHTML = `<section class="admin-card auth-card login-card"><h2>${t('common.log_in_sign_up_2')}</h2>
<div class="login-line"><a class="button line-button" href="${esc(lineLoginUrl)}${lineCode === 'retry' ? '&amp;retry=1' : ''}">${t('members.log_in_sign_up_with_line')}</a>
<p>${t('members.first_time_here_tap_button_above')}</p><p class="line-divider">${t('common.use_username_password')}</p></div>
<form data-member-form="login" class="admin-form">${username}${password('password', t('common.password'), 'current-password')}
<div data-status role="status" aria-live="polite"></div><button>${t('common.log_in')}</button></form>
<p><a href="/reset-password">${t('common.forgot_password')}</a></p></section>`;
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
  const passwordCard = mandatory => `<section class="admin-card"><h2>${t('common.change_password')}</h2>${mandatory ? '<p>' + t('common.change_initial_reset_password_then_log') + '</p>' : ''}
<form data-member-form="password" class="member-fields">${password('current', t('common.current_password'), 'current-password')}${password('password', t('common.new_password_at_least_4_characters'), 'new-password')}${showPassword}
<div data-status role="status" aria-live="polite"></div><div class="admin-actions"><button>${t('common.update_password')}</button></div></form>
<p><a href="/reset-password">${t('common.forgot_current_password_verify_with_line')}</a></p></section>`;
  const editForm = (name, content, button) => `<form data-member-form="${name}"><div class="member-form-body">${content}</div>
<div data-status role="status" aria-live="polite"></div><div class="admin-actions"><button>${button}</button></div></form>`;

  function photoContent() {
    const photo = me.member.photo;
    return `${photo ? `${photo.content_type.startsWith('image/') ? `<a href="/api/me/photo/${photo.id}?inline=1" target="_blank" rel="noopener"><img class="attachment-thumb" src="/api/me/photo/${photo.id}?inline=1" alt="${t('members.my_race_photo')}"></a>` : `<p>${esc(photo.filename)}</p>`}
<div class="admin-actions"><a class="button subtle" href="/api/me/photo/${photo.id}" download>${t('members.download')}</a><button type="button" class="danger" data-member-action="photo-delete">${t('members.delete_photo')}</button></div>`
      : '<div class="attachment-placeholder">' + t('common.no_photo_yet') + '</div>'}
<label>${photo ? t('members.replace_photo') : t('members.upload_photo')}${t('members.jpg_png_pdf_up_5_mb')}<input type="file" data-member-photo accept="image/jpeg,image/png,application/pdf"></label>`;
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
  const accountCard = account => `<section class="admin-card"><p>${t('members.username_username', { username: esc(account.username) })}</p><div class="admin-actions">${isStaff(account) ? '<a class="button subtle" href="/central">' + t('members.go_staff_console') + '</a>' : ''}<button type="button" class="subtle" data-member-action="logout">${t('common.log_out')}</button></div></section>`;
  const noMemberCard = account => `<section class="admin-card"><h2>${t('members.no_member_record_linked_yet')}</h2><p>${t('members.account_has_no_member_record_yet')}${isStaff(account) ? t('common.staff_console_still_works') : ''}</p></section>`;
  const inactiveNote = '<p>' + t('members.member_status_currently_inactive_can_still') + '</p>';
  const raceForm = member => editForm('race', collapsible(t('common.race_details'), racePurpose, raceFields(member)), t('members.save_race_details'));
  const photoCard = () => `<section class="admin-card"><h2>${t('common.race_photo')}<small>${t('members.optional_2')}</small></h2><div data-status="photo" role="status" aria-live="polite"></div><div data-photo>${photoContent()}</div></section>`;

  // ---- 隊員首頁：畫面在 modules/home/member-home.js ----
  async function showHome() {
    if (!await signedIn()) return;
    // 已登入又帶著返回頁（例如從繳費頁過來）就直接過去。
    if (nextPath && nextPath !== '/home' && !lineCode) { location.replace(nextPath); return; }
    await window.rpHome.mount(root);
  }

  // ---- 我的賽事與補件 ----
  const linkNotes = {
    invalid: t('members.info_link_has_expired_been_revoked'),
    mismatch: t('members.info_link_isnt_for_account_logged'),
    absent: t('members.not_on_list_for_race_in'),
  };
  const raceList = races => races.length ? `<ul class="member-races">${races.map(race => `<li><strong>${esc(race.race_name)}</strong>${race.group_name ? `${punct.open}${esc(race.group_name)}${punct.close}` : ''}
<p>${race.missing.length ? t('members.still_missing_missing', { missing: esc(race.missing.join(punct.list)) }) : t('members.all_details_complete')}</p></li>`).join('')}</ul>` : '<p>' + t('members.havent_been_selected_for_any_race') + '</p>';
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
    root.innerHTML = `${/^[a-f0-9-]{36}$/.test(activity ?? '') ? `<section class="admin-card"><p>${t('members.fill_in_details_below_then_go')}</p><div class="admin-actions"><a class="button dark" href="/activities?id=${activity}">${t('members.back_activity_registration')}</a></div></section>` : ''}${note ? `<section class="admin-card"><p><strong>${note}</strong></p></section>` : ''}
<section class="admin-card"><h2>${serial(me.member.serial_no)} ${esc(me.member.nickname || me.member.name)}</h2><div data-races>${raceList(races)}</div>
<p><small>${t('members.fill_in_once_every_race_updated')}</small></p></section>
<section class="admin-card">${raceForm(me.member)}</section>${photoCard()}${accountCard(account)}`;
    if (activity || races.some(race => race.missing.length)) root.querySelector('details').open = true;
  }

  // ---- 忘記密碼：以 LINE 重新驗證 ----
  async function showReset() {
    const { pending } = await api('/password-reset');
    root.innerHTML = pending ? `<section class="admin-card auth-card"><h2>${t('members.set_new_password')}</h2><div class="member-line">${picture(pending)}<span class="member-line-name">${t('members.line_verified')}${pending.name ? punct.colon + esc(pending.name) : ''}</span></div>
<form data-member-form="reset" class="member-fields"><label>${t('common.username')}<input value="${esc(pending.username)}" autocomplete="username" readonly></label>${password('password', t('common.new_password_at_least_4_characters'), 'new-password')}${showPassword}
<p><small>${t('members.finish_within_10_minutes_other_devices')}</small></p>
<div data-status role="status" aria-live="polite"></div><div class="admin-actions"><button>${t('members.set_new_password')}</button></div></form></section>`
      : `<section class="admin-card auth-card"><h2>${t('members.verify_its_with_line')}</h2><p>${t('members.if_account_linked_line_can_set')}</p>
<div class="admin-actions"><a class="button line-button" href="/line/login?mode=reset">${t('members.verify_with_line')}</a></div>
<p>${t('members.if_never_linked_line_cant_use')}</p></section>`;
  }

  async function submitReset(form) {
    const { account } = await api('/password-reset', 'POST', values(form));
    root.innerHTML = `<section class="admin-card auth-card"><h2>${t('members.new_password_set')}</h2><p>${t('members.logged_in_with_new_password_all')}</p>
<div class="admin-actions">${isStaff(account) ? '<a class="button" href="/central">' + t('members.go_staff_console') + '</a>' : ''}<a class="button${isStaff(account) ? ' subtle' : ''}" href="/home">${t('common.go_member_home')}</a></div></section>`;
  }

  async function showMe() {
    const account = await signedIn();
    if (!account) return;
    const [self, line] = await Promise.all([api('/me'), api('/line-login').catch(() => null)]);
    me = self;
    const member = me.member;
    root.innerHTML = `${member ? `<section class="admin-card"><h2>${serial(member.serial_no)} ${esc(member.nickname || member.name)}</h2>
${member.active ? '' : inactiveNote}
${editForm('basic', `<div class="member-fields">${basicFields(member, true)}</div>`, t('members.save_basic_details'))}
<p><small>${t('members.last_updated')}<span data-updated="member">${when(member.member_updated_at)}</span></small></p></section>
<section class="admin-card">${editForm('contact', collapsible(t('members.social_account'), contactPurpose, contactFields(member)), t('members.save_social_accounts'))}</section>
<section class="admin-card">${raceForm(member)}</section>
${photoCard()}`
      : noMemberCard(account)}
${passwordCard(false)}
<section class="admin-card"><h2>${t('common.line_login')}</h2>${line?.linked ? `<div class="member-line">${picture(line.linked)}<span class="member-line-name">${t('common.linked')}${line.linked.name ? punct.colon + esc(line.linked.name) : ''}</span></div><p>${isStaff(account) ? t('members.unlink_change_line_go_password_line') : t('members.unlink_change_line_contact_staff')}</p>`
      : '<p>' + t('members.once_linked_can_log_in_with') + '</p><div class="admin-actions"><a class="button line-button" href="/line/login?mode=link&amp;next=/members">' + t('common.link_line') + '</a></div>'}</section>
${accountCard(account)}`;
  }

  // 只送出有變更的欄位；不同區塊各自儲存，不影響其他區塊尚未儲存的內容。
  async function saveSection(form, status) {
    const data = values(form);
    const changes = Object.fromEntries(Object.entries(data).filter(([key, value]) => value.trim() !== String(me.member[key] ?? '')));
    if (!Object.keys(changes).length) return say(status, t('members.no_changes'), 'neutral');
    me = await api('/me', 'PATCH', { ...changes, member_version: me.member.member_version, profile_version: me.member.profile_version });
    for (const key of Object.keys(data)) if (key !== 'preference') form.elements[key].value = me.member[key] ?? '';
    const updated = root.querySelector('[data-updated="member"]');
    if (updated) updated.textContent = when(me.member.member_updated_at);
    say(status, t('members.saved'));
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
          say(flash, t('common.password_updated_log_in_with_new'));
          break;
        default: await saveSection(form, status);
      }
    } catch (error) {
      if (error.status === 401 && me) { showLogin(); say(flash, t('members.login_has_expired_log_in_again'), 'error'); }
      else say(status, error.status ? error.message : t('common.cant_connect_try_again_later'), 'error');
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
    say(status, t('members.uploading_photo'), 'neutral');
    try {
      me = { ...me, member: { ...me.member, photo: (await api('/me/photo', 'POST', data)).member.photo } };
      say(status, t('members.photo_uploaded'));
      await refreshRaces().catch(() => {});
    } catch (error) { say(status, error.status ? error.message : t('members.upload_failed_try_again_later'), 'error'); }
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
        say(flash, t('common.logged_out'));
      } else if (confirm(t('members.delete_race_photo'))) {
        me = { ...me, member: { ...me.member, photo: (await api('/me/photo/' + me.member.photo.id, 'DELETE')).member.photo } };
        root.querySelector('[data-photo]').innerHTML = photoContent();
        say(status, t('members.photo_deleted'));
        await refreshRaces().catch(() => {});
      }
    } catch (error) { say(button.dataset.memberAction === 'logout' ? flash : status, error.message, 'error'); }
    finally { button.disabled = false; }
  });

  const views = { home: showHome, me: showMe, races: showRaces, register: showRegister, reset: showReset };
  const render = () => views[view]();

  (async () => {
    try { await render(); }
    catch { root.innerHTML = '<section class="admin-card"><p>' + t('common.couldnt_load_refresh') + '</p></section>'; }
    const url = new URL(location.href);
    if (url.searchParams.has('welcome')) {
      url.searchParams.delete('welcome');
      history.replaceState(null, '', url);
      say(flash, t('members.registered_from_now_on_can_log'));
    }
    if (lineCode) say(flash, lineMessages[lineCode][0], lineMessages[lineCode][1] ? 'error' : 'success');
  })();
})();
