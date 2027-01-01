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
      ...(method === 'GET' ? {} : form ? { body: payload } : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload ?? {}) }) }).catch(() => { throw new Error(t('common.cant_connect_try_again_later')); });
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
  const optional = t('members.optional_2');
  const input = (name, label, value, attributes = '') => `<label>${label}<input name="${name}" value="${esc(value)}" ${attributes}></label>`;
  const preferenceOptions = [['', t('common.maybe')], ['L', t('common.left')], ['R', t('common.right')], ['both', t('common.either')], ['L>R', t('common.left_right')], ['R>L', t('common.right_left')]];
  const basicFields = (member, chosen) => `${input('nickname', t('members.nickname'), member.nickname, 'maxlength="100" required autocomplete="nickname" aria-describedby="nickname-hint"')}
<p id="nickname-hint"><small>${t('members.nickname_rule')}</small></p>
<label>${t('members.approximate_weight_kg')}<input name="weight" inputmode="decimal" value="${esc(member.weight)}" required autocomplete="off" aria-describedby="weight-hint"></label>
<p id="weight-hint"><small>${t('members.enter_approximate_weight_its_used_balance')}</small></p>
<label>${t('common.paddling_side')}<select name="preference" required>${chosen ? '' : '<option value="" disabled selected>' + t('common.select') + '</option>'}${preferenceOptions.map(([value, label]) =>
  `<option value="${esc(value || 'unset')}"${chosen && member.preference === value ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select></label>`;
  // needed(欄位)：註冊時必填；之後編輯時，只有原本有值的不能清空，不強迫既有隊員補填。
  const need = on => on ? 'required' : '';
  const phoneFields = (member, needed) => `${input('contact', t('members.mobile_number'), member.contact, 'type="tel" maxlength="200" autocomplete="tel" ' + need(needed('contact')))}
${input('line_contact_id', 'LINE ID' + optional, member.line_contact_id, 'maxlength="100" autocapitalize="none" autocomplete="off"')}
<p><small>${t('members.id_used_for_friend_search_not')}<br>${t('members.how_to_set_line_id')}</small></p>
${input('instagram_account', t('members.instagram_account') + optional, member.instagram_account, 'maxlength="100" autocapitalize="none" autocomplete="off"')}`;
  // 有賽事要補件時（/race-entry），緊急聯絡人、證號、地址與證件是必要的，不標「選填」，也不收起來。
  let raceMode = false;
  const optionalMark = () => raceMode ? '' : optional;
  const emergencyFields = member => `${input('emergency_contact_name', t('members.emergency_contact_name') + optionalMark(), member.emergency_contact_name, 'maxlength="100" autocomplete="off"')}
${input('emergency_contact_phone', t('common.emergency_contact_phone') + optionalMark(), member.emergency_contact_phone, 'type="tel" maxlength="40" autocomplete="off"')}
<p><small>${t('members.emergency_contact_needed_for_races')}</small></p>`;
  const contactFields = (member, needed = key => Boolean(member[key])) => phoneFields(member, needed) + emergencyFields(member);
  const select = (name, label, value, options, attributes = '') => `<label>${label}<select name="${name}" ${attributes}><option value="">${t('common.select')}</option>${options.map(([key, text]) => `<option value="${key}"${key === value ? ' selected' : ''}>${esc(text)}</option>`).join('')}</select></label>`;
  // 台灣排第一，其餘依目前語言的名稱排序。
  const nationalities = () => { const [first, ...rest] = nationalityCodes.map(code => [code, nationalityName(code, i18nLanguage())]); return [first, ...rest.sort((a, b) => a[1].localeCompare(b[1], i18nLanguage()))]; };
  const raceFields = (member, needed = () => false) => `${input('name', t('members.legal_name'), member.name, 'maxlength="100" autocomplete="name" ' + need(needed('name') || member.name))}
${select('nationality', t('common.nationality'), member.nationality, nationalities(), need(needed('nationality')))}
${select('sex', t('common.sex'), member.sex, [['male', t('common.male')], ['female', t('common.female')]], need(needed('sex')))}
${input('birthday', t('members.date_birth'), member.birthday, 'type="date" autocomplete="bday" ' + need(needed('birthday')))}`;
  const identityNote = () => Object.values(raceCollects).some(Boolean) ? '<p><small>' + t('members.identity_needed_for_races') + '</small></p>' : '';
  const identityFields = member => `${identityNote()}
${input('national_id', t('common.national_id_arc_number') + optionalMark(), member.national_id, 'maxlength="20" autocapitalize="characters" autocomplete="off" spellcheck="false"')}
${input('address', t('common.address') + optionalMark(), member.address, 'maxlength="300" autocomplete="street-address"')}`;
  const optionalBlock = (title, content) => `<details class="member-optional"${raceMode ? ' open' : ''}><summary>${title}${optionalMark()}</summary><div class="member-fields">${content}</div></details>`;
  const fileKinds = [['athlete', t('common.race_photo')], ['id_front', t('common.id_front')], ['id_back', t('common.id_back')]];
  const fileTypes = 'accept="image/jpeg,image/png,application/pdf"';
  const contactPurpose = t('members.only_for_staff_contact_about_team');
  const racePurpose = t('members.only_needed_when_enter_race_can');
  const purposeFields = (purpose, content) => `<p>${purpose}</p><div class="member-fields">${content}</div>`;
  const section = (title, purpose, content) => `<h2>${title}</h2>${purposeFields(purpose, content)}`;
  function values(form) {
    const data = Object.fromEntries(new FormData(form));
    if (data.preference === 'unset') data.preference = '';
    return data;
  }
  const picture = line => line.picture ? `<img class="member-thumb" src="${esc(line.picture)}" alt="" width="40" height="40" referrerpolicy="no-referrer">` : '';
  const password = (name, label, autocomplete) => `<label>${label}<input name="${name}" type="password" autocomplete="${autocomplete}" maxlength="128" ${autocomplete === 'new-password' ? 'minlength="8"' : ''} required></label>`;
  const username = '<label>' + t('common.username') + '<input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" minlength="3" maxlength="32" required></label>';

  // ---- 個資告知：內容與版本由伺服器提供 ----
  const privacyText = notice => `<div class="privacy-notice" tabindex="0" role="region" aria-label="${t('members.privacy_notice')}">${notice.sections.map(item => `<h3>${esc(item.title)}</h3><p>${esc(item.body)}</p>`).join('')}<p><small>${t('members.privacy_version', { version: esc(notice.version) })}</small></p></div>`;
  const privacyBody = ({ notice, acknowledged_at, updates }) => `${updates.length ? `<p><strong>${t('members.privacy_changed')}</strong></p><ul>${updates.map(text => `<li>${esc(text)}</li>`).join('')}</ul>` : ''}${acknowledged_at ? `<p>${t('members.privacy_confirmed', { time: when(acknowledged_at) })}</p>` : ''}<details class="member-optional"${acknowledged_at || updates.length ? '' : ' open'}><summary>${t('members.privacy_read')}</summary>${privacyText(notice)}</details>${acknowledged_at ? '' : `<div data-status="privacy" role="status" aria-live="polite"></div><div class="admin-actions"><button type="button" data-member-action="privacy" data-version="${esc(notice.version)}">${updates.length ? t('members.privacy_ok') : t('members.privacy_agree')}</button></div>`}`;

  // ---- 註冊 ----
  async function showRegister() {
    const { pending, claim, claim_invalid, privacy, invited_only } = await api('/register');
    if (!pending || claim_invalid) {
      root.innerHTML = `<section class="admin-card auth-card"><h2>${claim_invalid ? t('members.claim_link_no_longer_valid') : t('members.verify_with_line_first')}</h2>
<p>${claim_invalid ? t('members.ask_staff_for_new_claim_link') : t('members.first_time_registration_needs_line_confirm')}</p>${invited_only ? `<p><strong>${t('members.registration_by_invitation')}</strong></p>` : ''}
${claim_invalid ? '' : `<div class="admin-actions"><a class="button line-button" href="${esc(lineLoginUrl)}">${t('members.sign_up_log_in_with_line')}</a></div>`}</section>`;
      return;
    }
    // 認領的主檔已有的項目可以留空沿用；只告訴本人有哪些，不顯示內容。
    const onFile = claim?.on_file ?? [];
    const needed = key => !onFile.includes(key);
    const labels = { line_contact_id: 'LINE ID', contact: t('members.mobile_number'), name: t('members.legal_name'), nationality: t('common.nationality'), sex: t('common.sex'), birthday: t('members.date_birth') };
    root.innerHTML = `<section class="admin-card"><div class="member-line">${picture(pending)}<span class="member-line-name">LINE${punct.colon}${esc(pending.name || t('members.verified'))}</span></div>
${claim ? `<p>${t('members.linked_member_record_staff_created_for', { serial: serial(claim.serial_no), nickname: esc(claim.nickname) })}</p>${onFile.length ? `<p>${t('members.already_on_file_leave_blank', { fields: onFile.map(key => labels[key]) })}</p>` : ''}` : ''}
<p>${t('members.register_intro')}</p>
<p><small>${t('members.already_have_account_dont_register_again', { link: '<a href="/members">' })}</small></p></section>
<form data-member-form="register"><section class="admin-card"><h2>${t('common.account_settings')}</h2><div class="member-fields">${username}
<p><small>${t('members.3_32_characters_starting_with_letter')}</small></p>
${password('password', t('members.password_at_least_4_characters'), 'new-password')}${newPasswordFields.again(t('members.password_again'))}${newPasswordFields.show()}</div></section>
<section class="admin-card"><h2>${t('members.basic_details')}</h2><div class="member-fields">${basicFields(claim ?? {}, Boolean(claim))}</div></section>
<section class="admin-card">${section(t('members.contact_details'), contactPurpose, phoneFields({}, needed))}
${optionalBlock(t('common.emergency_contact'), emergencyFields({}))}</section>
<section class="admin-card">${section(t('common.race_details'), racePurpose, raceFields({}, needed))}
${optionalBlock(t('members.identity_documents'), identityFields({}) + fileKinds.slice(1).map(([kind, label]) => `<label>${label}${optional}<input type="file" data-register-file="${kind}" ${fileTypes}></label>`).join(''))}
${optionalBlock(t('common.race_photo'), `<p><small>${t('members.after_registering_can_upload_race_photo')}</small></p><label>${t('common.race_photo')}<input type="file" data-register-file="athlete" ${fileTypes}></label>`)}</section>
<section class="admin-card"><h2>${t('members.privacy_notice')}</h2>${privacyText(privacy)}<label class="check"><input type="checkbox" required><span>${t('members.privacy_agree')}</span></label>
<div data-status role="status" aria-live="polite"></div><div class="admin-actions"><button>${t('members.finish_registration')}</button></div></section></form>`;
    root.dataset.privacyVersion = privacy.version;
    root.dataset.memberVersion = claim?.member_version ?? '';
  }

  async function submitRegister(form) {
    const data = Object.fromEntries(Object.entries(values(form)).filter(([key, value]) => value !== '' || key === 'preference'));
    if (root.dataset.memberVersion) data.member_version = Number(root.dataset.memberVersion);
    data.privacy_version = root.dataset.privacyVersion;
    await api('/register', 'POST', data);
    // 帳號已建立才能上傳；檔案失敗不影響註冊，請本人到「我的資料」重傳。
    const files = [...form.querySelectorAll('[data-register-file]')].filter(field => field.files.length);
    if (files.length) say(form.querySelector('[data-status]'), t('members.uploading_photo'), 'neutral');
    let failed = false;
    for (const field of files) await upload(field.dataset.registerFile, field.files[0]).catch(() => { failed = true; });
    if (failed) { location.replace('/members?upload=failed'); return; }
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
  const card = (title, body) => `<section class="admin-card"><h2>${title}</h2>${body}</section>`;
  const passwordBody = mandatory => `${mandatory ? '<p>' + t('common.change_initial_reset_password_then_log') + '</p>' : ''}
<form data-member-form="password" class="member-fields">${password('current', t('common.current_password'), 'current-password')}${password('password', t('common.new_password_at_least_4_characters'), 'new-password')}${newPasswordFields.again(t('common.new_password_again'))}${newPasswordFields.show()}
<div data-status role="status" aria-live="polite"></div><div class="admin-actions"><button>${t('common.update_password')}</button></div></form>
<p><a href="/reset-password">${t('common.forgot_current_password_verify_with_line')}</a></p>`;
  const editForm = (name, content, button) => `<form data-member-form="${name}"><div class="member-form-body">${content}</div>
<div data-status role="status" aria-live="polite"></div><div class="admin-actions"><button>${button}</button></div></form>`;

  const upload = (kind, file) => {
    const data = new FormData();
    data.append('file', file);
    return api('/me/photo?kind=' + kind, 'POST', data);
  };
  const fileOf = kind => me.member[kind === 'athlete' ? 'photo' : kind];
  function photoContent(kind, label) {
    const photo = fileOf(kind);
    return `${photo ? `${photo.content_type.startsWith('image/') ? `<a href="/api/me/photo/${photo.id}?inline=1" target="_blank" rel="noopener"><img class="attachment-thumb" src="/api/me/photo/${photo.id}?inline=1" alt="${label}"></a>` : `<p>${esc(photo.filename)}</p>`}
<div class="admin-actions"><a class="button subtle" href="/api/me/photo/${photo.id}" download>${t('members.download')}</a><button type="button" class="danger" data-member-action="photo-delete" data-kind="${kind}">${t('members.delete_photo')}</button></div>`
      : '<div class="attachment-placeholder">' + t('common.no_photo_yet') + '</div>'}
<label>${photo ? t('members.replace_photo') : t('members.upload_photo')}${t('members.jpg_png_pdf_up_5_mb')}<input type="file" data-member-photo="${kind}" ${fileTypes}></label>`;
  }

  // ---- 右上角的照片：只有本人看得到 ----
  const avatarNames = { line: t('members.avatar_line'), race: t('members.avatar_race'), initial: t('members.avatar_initial') };
  const avatarContent = ({ choice, line, race, picture: url }) => {
    const ready = { line, race, initial: true };
    const missing = { line: t('members.avatar_no_line'), race: t('members.avatar_no_race') };
    return `<fieldset class="activity-fees"><legend>${t('members.avatar_choose')}</legend>${Object.entries(avatarNames).map(([key, label]) => `<label class="check avatar-option"><input type="radio" name="avatar" value="${key}" data-avatar ${key === choice ? 'checked' : ''} ${ready[key] || key === choice ? '' : 'disabled'}><span>${label}${ready[key] ? '' : `<br><small>${missing[key]}</small>`}</span></label>`).join('')}</fieldset>
${ready[choice] ? '' : `<p><small>${t('members.avatar_fallback', { shown: url ? avatarNames.line : avatarNames.initial })}</small></p>`}`;
  };
  // 照片上傳、刪除或清除後也會呼叫，頁首立即跟著換。
  async function refreshAvatar(data) {
    const view = data ?? await api('/me/avatar');
    const target = root.querySelector('[data-avatar-options]');
    if (target) target.innerHTML = avatarContent(view);
    document.dispatchEvent(new CustomEvent('rp:picture', { detail: view.picture }));
  }
  const avatarBody = () => `<p><small>${t('members.avatar_only_you')}</small></p><p class="avatar-now"><span class="account-avatar" data-avatar-preview aria-hidden="true"></span>${t('members.avatar_now')}</p><div data-avatar-options></div><p data-status="avatar" role="status"></p>`;

  // 未登入顯示登入卡、須改密碼顯示修改表單，並回傳 null；否則回傳帳號。
  async function signedIn() {
    let account;
    try { account = (await api('/session')).account; }
    catch (error) { if (error.status === 401) { showLogin(); return null; } throw error; }
    if (!account.mustChange) return account;
    root.innerHTML = card(t('common.change_password'), passwordBody(true));
    return null;
  }
  const isStaff = account => account.role !== 'member';
  const accountCard = account => `<section class="admin-card"><p>${t('members.username_username', { username: esc(account.username) })}</p><div class="admin-actions">${isStaff(account) ? '<a class="button subtle" href="/central">' + t('members.go_staff_console') + '</a>' : ''}<button type="button" class="subtle" data-member-action="logout">${t('common.log_out')}</button></div></section>`;
  const noMemberCard = account => `<section class="admin-card"><h2>${t('members.no_member_record_linked_yet')}</h2><p>${t('members.account_has_no_member_record_yet')}${isStaff(account) ? t('common.staff_console_still_works') : ''}</p></section>`;
  const inactiveNote = '<p>' + t('members.member_status_currently_inactive_can_still') + '</p>';
  const contactForm = member => editForm('contact', purposeFields(contactPurpose, contactFields(member)), t('members.save_contact_details'));
  const raceForm = member => editForm('race', purposeFields(racePurpose, raceFields(member)) + optionalBlock(t('members.identity_documents'), identityFields(member)), t('members.save_race_details'));
  const fileBox = ([kind, label]) => `<h3>${label}</h3><div data-status="${kind}" role="status" aria-live="polite"></div><div data-photo="${kind}">${photoContent(kind, label)}</div>`;
  const photoBody = () => `<p>${t('members.race_files_are_private')}</p>${fileBox(fileKinds[0])}
<details class="member-optional"${raceMode || me.member.id_front || me.member.id_back ? ' open' : ''}><summary>${t('members.id_photos')}${optionalMark()}</summary>${identityNote()}${fileKinds.slice(1).map(fileBox).join('')}</details>`;
  function drawFile(kind) {
    root.querySelector(`[data-photo="${kind}"]`).innerHTML = photoContent(kind, fileKinds.find(([key]) => key === kind)[1]);
  }

  // ---- 賽務資料的保留與清除 ----
  function retentionContent() {
    const { retention, clearing, cleared_at, pending, files_left } = me.member.race_data;
    const choices = [['keep', t('members.keep_race_data')], ['files', t('members.clear_files_after_submission')], ['all', t('members.clear_all_after_submission')]];
    return `<p>${t('members.race_data_retention_explained')}</p>
<form data-member-form="retention"><fieldset class="activity-fees"><legend>${t('members.after_races_submitted')}</legend>${choices.map(([value, label]) => `<label class="check"><input type="radio" name="retention" value="${value}" required${retention === value ? ' checked' : ''}><span>${label}</span></label>`).join('')}</fieldset>
${retention ? '' : `<p><small>${t('members.not_chosen_so_kept')}</small></p>`}
<div data-status role="status" aria-live="polite"></div><div class="admin-actions"><button>${t('members.save_choice')}</button></div></form>
<details class="member-optional"><summary>${t('members.what_gets_cleared')}</summary><p>${t('members.clearing_removes')}</p><p>${t('members.clearing_keeps')}</p><p>${t('members.clearing_cannot_reach')}</p></details>
${pending.length ? `<p>${t('members.races_waiting_for_submission')}</p><ul>${pending.map(race => `<li>${race.activity_id ? `<a href="/activities?id=${race.activity_id}">${esc(race.name)}</a>` : esc(race.name)}</li>`).join('')}</ul><p><small>${t('members.to_clear_now_cancel_first')}</small></p>` : ''}
${clearing ? `<p><strong>${t('members.clearing_in_progress')}</strong></p>` : ''}${files_left ? `<p><strong>${t('members.files_still_being_deleted', { count: files_left })}</strong></p>` : ''}
${cleared_at ? `<p><small>${t('members.last_cleared', { time: when(cleared_at) })}</small></p>` : ''}
<div data-status="clear" role="status" aria-live="polite"></div><div class="admin-actions"><button type="button" class="subtle" data-member-action="clear" data-scope="files"${pending.length ? ' disabled' : ''}>${t('members.clear_files_now')}</button><button type="button" class="danger" data-member-action="clear" data-scope="all"${pending.length ? ' disabled' : ''}>${t('members.clear_all_now')}</button></div>`;
  }
  const retentionBody = () => `<div data-retention>${retentionContent()}</div>`;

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
  let listedRaces = [];
  const racePageSize = 10;
  const racesIn = key => listedRaces.filter(race => Boolean(race.submitted) === (key === 'submitted')).sort((a, b) => key === 'pending' ? Number(Boolean(b.missing.length)) - Number(Boolean(a.missing.length)) : 0);
  function racePage(key, requested = 1) {
    const rows = racesIn(key);
    const pages = Math.max(1, Math.ceil(rows.length / racePageSize));
    const page = Math.min(pages, Math.max(1, requested));
    const markup = rows.slice((page - 1) * racePageSize, page * racePageSize).map(race => `<li><strong>${esc(race.race_name)}</strong>${race.group_name ? `${punct.open}${esc(race.group_name)}${punct.close}` : ''}
${race.submitted ? '' : `<p>${race.missing.length ? t('members.still_missing_missing', { missing: esc(race.missing.join(punct.list)) }) : t('members.all_details_complete')}</p>`}</li>`).join('');
    return `<ul class="member-races">${markup}</ul>${pages > 1 ? `<div class="admin-actions member-page-controls"><button type="button" class="subtle" data-race-page="${page - 1}" ${page === 1 ? 'disabled' : ''}>${t('common.previous')}</button><span role="status">${t('common.page_page_pages', { page, pages })}</span><button type="button" class="subtle" data-race-page="${page + 1}" ${page === pages ? 'disabled' : ''}>${t('common.next')}</button></div>` : ''}`;
  }
  function raceList(races, previous = {}) {
    listedRaces = races;
    return races.length ? ['pending', 'submitted'].map(key => {
      const count = racesIn(key).length;
      if (!count) return '';
      const label = key === 'pending' ? t('races.not_submitted') : t('races.submitted_filter');
      const open = previous[key]?.open ?? (key === 'pending' || !racesIn('pending').length);
      const page = Math.min(Math.ceil(count / racePageSize), previous[key]?.page ?? 1);
      return `<details class="member-optional race-list-group" data-race-group="${key}" data-page="${page}"${open ? ' open' : ''}><summary>${label}${punct.open}${count}${punct.close}</summary><div data-race-list-content>${racePage(key, page)}</div></details>`;
    }).join('') : '<p>' + t('members.havent_been_selected_for_any_race') + '</p>';
  }
  async function refreshRaces() {
    const kept = root.querySelector('[data-retention]');
    if (kept && !kept.contains(document.activeElement)) kept.innerHTML = retentionContent();
    const list = root.querySelector('[data-races]');
    if (list) {
      const { races } = await api('/me/races');
      const previous = Object.fromEntries([...list.querySelectorAll('[data-race-group]')].map(group => [group.dataset.raceGroup, { open: group.open, page: Number(group.dataset.page) }]));
      list.innerHTML = raceList(races, previous);
    }
  }

  async function showRaces() {
    const account = await signedIn();
    if (!account) return;
    if (!account.memberId) { root.innerHTML = noMemberCard(account) + accountCard(account); return; }
    const [self, { races, link }] = await Promise.all([api('/me'), api('/me/races')]);
    me = self;
    raceMode = races.some(race => !race.submitted && race.missing.length);
    const note = link && linkNotes[link.status === 'ok' && !races.some(race => race.race_id === link.race_id) ? 'absent' : link.status];
    // 從活動報名過來補件：補齊後回到該活動確認報名。
    const activity = new URL(location.href).searchParams.get('activity');
    root.innerHTML = `${/^[a-f0-9-]{36}$/.test(activity ?? '') ? `<section class="admin-card"><p>${t('members.fill_in_details_below_then_go')}</p><div class="admin-actions"><a class="button dark" href="/activities?id=${activity}">${t('members.back_activity_registration')}</a></div></section>` : ''}${note ? `<section class="admin-card"><p><strong>${note}</strong></p></section>` : ''}
<section class="admin-card"><h2>${serial(me.member.serial_no)} ${esc(me.member.nickname || me.member.name)}</h2><div data-races>${raceList(races)}</div>
<p><small>${t('members.fill_in_once_every_race_updated')}</small></p></section>
${formPart('contact', t('members.contact_details'), contactForm(me.member))}
${formPart('race', t('common.race_details'), raceForm(me.member))}
${part('files', t('members.race_files'), photoBody(), { status: partStatus('files'), open: !partState.files()[0] })}
${part('retention', t('members.race_data_retention'), retentionBody())}`;
  }

  // ---- 忘記密碼：以 LINE 重新驗證 ----
  async function showReset() {
    const { pending } = await api('/password-reset');
    root.innerHTML = pending ? `<section class="admin-card auth-card"><h2>${t('members.set_new_password')}</h2><div class="member-line">${picture(pending)}<span class="member-line-name">${t('members.line_verified')}${pending.name ? punct.colon + esc(pending.name) : ''}</span></div>
<form data-member-form="reset" class="member-fields"><label>${t('common.username')}<input value="${esc(pending.username)}" autocomplete="username" readonly></label>${password('password', t('common.new_password_at_least_4_characters'), 'new-password')}${newPasswordFields.again(t('common.new_password_again'))}${newPasswordFields.show()}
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

  // 我的資料與我的賽事分段收合：一段一列，右邊寫狀態；還沒填完的先展開。
  const filled = (...keys) => keys.every(key => !['', null, undefined].includes(me.member[key]));
  const partState = {
    basic: () => [filled('nickname', 'weight')],
    contact: () => [filled('contact', ...(raceMode ? ['emergency_contact_name', 'emergency_contact_phone'] : []))],
    race: () => [filled('name', 'nationality', 'sex', 'birthday', ...(raceMode ? ['national_id', 'address'].filter(key => raceCollects[key]) : []))],
    files: () => [filled('photo', ...(raceMode ? ['id_front', 'id_back'].filter(key => raceCollects[key]) : [])), ['photo', 'id_front', 'id_back'].filter(key => me.member[key]).length + ' / 3'],
  };
  function partStatus(name) {
    const [done, text = done ? t('members.part_done') : t('members.part_missing')] = partState[name]();
    return `<small data-done="${done}">${text}</small>`;
  }
  const part = (name, title, body, { status = '', open = false } = {}) => `<details class="admin-card member-part" data-part="${name}"${open ? ' open' : ''}><summary><h2>${title}</h2>${status}</summary><div>${body}</div></details>`;
  const formPart = (name, title, body) => part(name, title, body, { status: partStatus(name), open: !partState[name]()[0] });
  const openPart = name => root.querySelector(`[data-part="${name}"]`)?.setAttribute('open', '');
  function refreshParts() {
    for (const name of Object.keys(partState)) { const old = root.querySelector(`[data-part="${name}"]>summary>small`); if (old) old.outerHTML = partStatus(name); }
  }
  async function showMe() {
    const account = await signedIn();
    if (!account) return;
    raceMode = false;
    const [self, line, privacy] = await Promise.all([api('/me'), api('/line-login').catch(() => null), api('/me/privacy').catch(() => null)]);
    me = self;
    const member = me.member;
    const linked = Boolean(line?.linked);
    root.innerHTML = `${member ? `<p class="member-self">${serial(member.serial_no)} ${esc(member.nickname || member.name)}</p>${member.active ? '' : inactiveNote}
${formPart('basic', t('members.basic_details'), `${editForm('basic', `<div class="member-fields">${basicFields(member, true)}</div>`, t('members.save_basic_details'))}
<p><small>${t('members.last_updated')}<span data-updated="member">${when(member.member_updated_at)}</span></small></p>`)}
${formPart('contact', t('members.contact_details'), contactForm(member))}
${formPart('race', t('common.race_details'), raceForm(member))}
${part('files', t('members.race_files'), photoBody(), { status: partStatus('files') })}
${part('retention', t('members.race_data_retention'), retentionBody())}`
      : noMemberCard(account)}
${part('avatar', t('members.avatar_title'), avatarBody())}
${part('line', t('common.line_login'), linked ? `<div class="member-line">${picture(line.linked)}<span class="member-line-name">${t('common.linked')}${line.linked.name ? punct.colon + esc(line.linked.name) : ''}</span></div><p>${isStaff(account) ? t('members.unlink_change_line_go_password_line') : t('members.unlink_change_line_contact_staff')}</p>`
      : '<p>' + t('members.once_linked_can_log_in_with') + '</p><div class="admin-actions"><a class="button line-button" href="/line/login?mode=link&amp;next=/members">' + t('common.link_line') + '</a></div>', { status: `<small data-done="${linked}">${linked ? t('common.linked') : t('members.line_not_linked')}</small>` })}
${part('password', t('common.change_password'), passwordBody(false))}
${privacy?.notice ? part('privacy', t('members.privacy_notice'), `<div data-privacy>${privacyBody(privacy)}</div>`, { open: !privacy.acknowledged_at }) : ''}${accountCard(account)}`;
    // 從提醒點進來（/members?part=privacy）：直接打開並捲到那一段。
    const wanted = root.querySelector(`[data-part="${CSS.escape(new URLSearchParams(location.search).get('part') ?? '')}"]`);
    if (wanted) { wanted.open = true; wanted.scrollIntoView({ block: 'start' }); }
    void refreshAvatar().catch(() => {});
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
    refreshParts();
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
        case 'retention':
          me = await api('/me/race-data', 'PUT', { ...values(form), profile_version: me.member.profile_version });
          root.querySelector('[data-retention]').innerHTML = retentionContent();
          say(root.querySelector('[data-status="clear"]'), t('members.saved'));
          break;
        default: await saveSection(form, status);
      }
    } catch (error) {
      if (error.status === 401 && me) { showLogin(); say(flash, t('members.login_has_expired_log_in_again'), 'error'); }
      else say(status, error.status ? error.message : t('common.cant_connect_try_again_later'), 'error');
    } finally { button.disabled = false; }
  });

  root.addEventListener('change', async event => {
    if (event.target.matches('[data-avatar]')) {
      const status = root.querySelector('[data-status="avatar"]');
      const { value } = event.target;
      try {
        await refreshAvatar(await api('/me/avatar', 'PUT', { choice: value }));
        root.querySelector(`[data-avatar][value="${value}"]`)?.focus({ preventScroll: true });
        say(status, t('members.saved'));
      } catch (error) {
        await refreshAvatar().catch(() => {}); // 照片可能剛被刪除：恢復成實際狀態
        say(status, error.status ? error.message : t('common.cant_connect_try_again_later'), 'error');
      }
      return;
    }
    if (!event.target.matches('[data-member-photo]') || !event.target.files.length) return;
    const kind = event.target.dataset.memberPhoto;
    const status = root.querySelector(`[data-status="${kind}"]`);
    event.target.disabled = true;
    say(status, t('members.uploading_photo'), 'neutral');
    try {
      const { member } = await upload(kind, event.target.files[0]);
      me = { ...me, member: { ...me.member, photo: member.photo, id_front: member.id_front, id_back: member.id_back, race_data: member.race_data } };
      say(status, t('members.photo_uploaded'));
      refreshParts();
      void refreshAvatar().catch(() => {});
      await refreshRaces().catch(() => {});
    } catch (error) { say(status, error.status ? error.message : t('members.upload_failed_try_again_later'), 'error'); }
    drawFile(kind);
  });

  root.addEventListener('click', async event => {
    const paging = event.target.closest('[data-race-page]');
    if (paging) {
      const group = paging.closest('[data-race-group]');
      group.dataset.page = paging.dataset.racePage;
      group.querySelector('[data-race-list-content]').innerHTML = racePage(group.dataset.raceGroup, Number(group.dataset.page));
      group.querySelector('summary').focus({ preventScroll: true });
      group.scrollIntoView({ block: 'start' });
      return;
    }
    const button = event.target.closest('[data-member-action]');
    if (!button) return;
    button.disabled = true;
    const { kind, scope } = button.dataset;
    const status = root.querySelector(`[data-status="${button.dataset.memberAction === 'privacy' ? 'privacy' : kind ?? 'clear'}"]`);
    try {
      if (button.dataset.memberAction === 'logout') {
        await api('/logout', 'POST');
        showLogin();
        say(flash, t('common.logged_out'));
      } else if (button.dataset.memberAction === 'privacy') {
        root.querySelector('[data-privacy]').innerHTML = privacyBody(await api('/me/privacy', 'POST', { version: button.dataset.version }));
      } else if (scope) {
        if (!confirm(scope === 'all' ? t('members.confirm_clear_all') : t('members.confirm_clear_files'))) return;
        me = await api('/me/race-data/clear', 'POST', { scope, profile_version: me.member.profile_version });
        const left = me.member.race_data.files_left;
        await render();
        openPart('retention');
        say(root.querySelector('[data-status="clear"]'), left ? t('members.cleared_but_files_left') : t('members.race_data_cleared'), left ? 'warning' : 'success');
        root.querySelector('[data-status="clear"]').scrollIntoView({ block: 'center' });
      } else if (confirm(t('members.delete_race_photo'))) {
        const { member } = await api('/me/photo/' + fileOf(kind).id, 'DELETE');
        me = { ...me, member: { ...me.member, photo: member.photo, id_front: member.id_front, id_back: member.id_back, race_data: member.race_data } };
        drawFile(kind);
        refreshParts();
        say(status, member.race_data.files_left ? t('members.cleared_but_files_left') : t('members.photo_deleted'), member.race_data.files_left ? 'warning' : 'success');
        void refreshAvatar().catch(() => {});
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
    if (url.searchParams.has('upload')) {
      url.searchParams.delete('upload');
      history.replaceState(null, '', url);
      openPart('files');
      say(flash, t('members.registered_but_upload_failed'), 'warning');
    }
    if (lineCode) say(flash, lineMessages[lineCode][0], lineMessages[lineCode][1] ? 'error' : 'success');
  })();
})();
