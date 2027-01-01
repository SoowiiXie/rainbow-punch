'use strict';

const app = document.querySelector('#app');
const flash = document.querySelector('#flash');
const events = {
  'account.bootstrap': t('admin.set_up_super_admin'), 'account.created': t('admin.add_account'),
  'account.username_changed': t('admin.change_username'), 'account.position_changed': t('admin.change_title'), 'account.role_changed': t('admin.change_account_level'), 'account.permissions_changed': t('admin.change_permissions'),
  'account.enabled': t('common.activate_account'), 'account.disabled': t('admin.deactivate_account'),
  'account.password_reset': t('common.reset_password'), 'account.password_changed': t('common.change_password'), 'account.password_reset_line': t('admin.set_new_password_via_line'),
  'account.member_linked': t('admin.link_account_member_record'), 'account.member_unlinked': t('admin.unlink_account_from_member_record'),
  'member.registered': t('common.member_registration'), 'privacy.acknowledged': t('admin.privacy_notice_confirmed'), 'member.claimed': t('admin.member_claimed_their_record'), 'member.self_updated': t('admin.member_updated_own_details'),
  'registration_link.created': t('auth.audit_registration_link_created'), 'registration_link.revoked': t('auth.audit_registration_link_revoked'),
  'member_claim.created': t('common.create_claim_link'), 'member_claim.revoked': t('common.revoke_claim_link'),
  'account.line_linked': t('admin.link_line_login'), 'account.line_unlinked': t('admin.unlink_line_login'),
  'fee.settings_updated': t('admin.switch_member_payment_reporting_on_off'), 'fee.payment_submitted': t('admin.member_reported_payment'), 'fee.payment_updated': t('admin.member_updated_payment'), 'fee.payment_manual': t('admin.staff_recorded_payment'), 'fee.payment_corrected': t('admin.staff_corrected_payment'), 'fee.payment_revoked': t('admin.withdraw_payment_record'), 'fee.reviewed': t('admin.post_payment_change_handled'), 'fee.season_updated': t('admin.set_season_practice_fee'),
  'fee.created': t('common.add_fee_item'), 'fee.updated': t('admin.edit_fee_item'),
  'fee_method.created': t('common.add_payment_method'), 'fee_method.updated': t('admin.edit_payment_method'),
  'fee_entry.added': t('common.add_payment_list'), 'fee_entry.updated': t('admin.change_members_amount_due'), 'fee_entry.removed': t('admin.remove_from_payment_list'),
  'race.created': t('common.add_race'), 'race.updated': t('admin.edit_race_draft'),
  'race_field.created': t('admin.add_race_field'), 'race_field.updated': t('admin.edit_race_field'), 'race_field.deleted': t('admin.delete_race_field'),
  'race_entry.created': t('admin.add_registration_list'), 'race_entry.updated': t('admin.edit_registration_list'), 'race_entry.removed': t('admin.remove_from_registration_list'), 'race_entry.group_updated': t('admin.update_race_division'), 'race_entry.processed': t('admin.change_registration_status'), 'race_field_value.updated': t('admin.update_supplementary_details'),
  'member_profile.updated': t('admin.update_member_race_details'), 'line_binding.removed': t('admin.unlink_members_line'),
  'race_link.created': t('admin.create_timed_link_for_member'), 'race_link.revoked': t('admin.revoke_timed_link'),
  'race_demo.seeded': t('common.create_test_race_members'), 'race_officers.updated': t('admin.assign_race_manager'),
  'race_export.created': t('admin.export_race_list'), 'race_attachment.uploaded': t('admin.upload_race_photo'), 'race_attachment.deleted': t('common.delete_race_photo'), 'race_supplements.purged': t('admin.clear_race_supplementary_data'), 'member_race_data.purged': t('admin.clear_member_race_details'), 'member_race_data.retention_updated': t('admin.member_chose_race_data_retention'), 'member_race_data.clear_requested': t('admin.member_requested_race_data_clearing'), 'race.submitted': t('admin.mark_race_as_submitted'), 'race.submission_cleared': t('admin.unmark_race_as_submitted'),
  'staff.marquee_updated': t('home.marquee_edit'), 'breakfast.saved': t('breakfast.event_saved'), 'breakfast.removed': t('breakfast.event_removed'), 'friendlyshops.saved': t('friendlyshops.event_saved'), 'friendlyshops.removed': t('friendlyshops.event_removed'),
  'member_tag.created': t('members.event_tag_created'), 'member_tag.updated': t('members.event_tag_updated'), 'member_tag.archived': t('members.event_tag_archived'), 'member_tag.restored': t('members.event_tag_restored'), 'member_tag.members_updated': t('members.event_tag_members'),
  'notice.created': t('common.add_notice'), 'notice.updated': t('admin.edit_notice'), 'notice.deleted': t('admin.delete_notice'),
  'dispatch.member': t('common.save_member'), 'dispatch.practice': t('admin.save_practice_session'), 'dispatch.boat': t('admin.save_boat'),
  'dispatch.import': t('admin.import_boats'), 'dispatch.publish': t('common.publish_boats'), 'dispatch.unpublish': t('admin.unpublish_boat'),
  'dispatch.privacy': t('admin.change_lineup_visibility'), 'dispatch.sheet': t('admin.set_spreadsheet_source'), 'dispatch.delete': t('admin.delete_lineup_draft'),
  'activity.created': t('common.add_activity'), 'activity.updated': t('admin.edit_activity'), 'activity.published': t('admin.publish_activity'), 'activity.cancelled': t('common.cancel_activity'), 'activity.restored': t('admin.restore_activity'), 'activity.deleted': t('admin.delete_activity_draft'),
  'activity.race_linked': t('admin.link_race_activity'), 'activity.cover_updated': t('admin.update_activity_cover'), 'activity.registration_updated': t('admin.activity_registration_changed'), 'activity.fees_updated': t('admin.set_how_activity_charged'), 'activity.fees_charged': t('admin.create_charges_for_registered_members'), 'activity.items_updated': t('admin.update_order_items'), 'activity.orders_exported': t('admin.export_orders'), 'fee.exported': t('admin.export_payments'),
  'activity_category.created': t('admin.add_activity_category'), 'activity_category.updated': t('admin.edit_activity_category'), 'notice_category.created': t('admin.add_notice_category'), 'notice_category.updated': t('admin.edit_notice_category'),
  'ai.connected': t('connect.audit_connected'), 'ai.disconnected': t('connect.audit_disconnected'), 'ai.tool_used': t('connect.audit_used'),
  'route.created': t('routes.audit_created'), 'route.replaced': t('routes.audit_replaced'), 'route.deleted': t('routes.audit_deleted'),
  'training.season_created': t('common.add_season'), 'training.season_updated': t('admin.edit_season_settings'), 'training.season_opened': t('admin.open_season'), 'training.season_closed': t('common.end_season'), 'training.season_deleted': t('common.delete_season'),
  'training.days_added': t('admin.add_practice_days'), 'training.days_updated': t('admin.edit_practice_days'), 'training.day_deleted': t('admin.delete_practice_day'),
  'training.intention_updated': t('admin.member_updated_practice_availability'), 'training.intention_proxied': t('admin.staff_entered_practice_availability'), 'training.exception_granted': t('admin.extend_answers_for_one_member'), 'training.exception_revoked': t('admin.withdraw_individual_extension'),
  'training.attendance_marked': t('common.record_attendance'), 'training.attendance_finalized': t('common.finalize_days_attendance'), 'training.attendance_corrected': t('admin.correct_attendance'),
  'line.attendance_enabled': t('admin.enable_line_group_check_in'), 'line.attendance_disabled': t('admin.disable_line_group_check_in'),
  'river.seeded': t('admin.set_up_camera_sources'), 'river.created': t('common.add_camera'), 'river.updated': t('common.edit_camera'),
  'notice.published': t('admin.publish_notice'), 'notice.hidden': t('admin.hide_notice'), 'theme.updated': t('admin.update_home_page_theme_retired'), 'translation.requested': t('admin.generate_translations'), 'translation.edited': t('admin.edit_translation'), 'translation.removed': t('admin.remove_translation'), 'schedule.updated': t('admin.change_automatic_notification_settings'),
};
function initialAdminTab() {
  const params = new URLSearchParams(location.search);
  if (params.has('river')) return 'river';
  if (params.has('export')) return 'export';
  if (params.get('tab') === 'members') return 'members';
  if (params.has('dispatch') || params.has('import')) return 'dispatch';
  const tab = params.get('admin');
  return ['home','training','activities','dispatch','river','notices','races','fees','members','member-list','accounts','audit','export','schedule','feedback','password'].includes(tab) ? tab : 'home';
}

const session = { account: null, tab: initialAdminTab(), notices: [], noticeCategories: [], noticePages: {}, accounts: [], accountQuery: '', accountPage: 1, accountOpen: new URLSearchParams(location.search).get('account'), cameras: [], races: [], raceFields: [], raceFieldRaceId: null, raceEntries: [], raceMembers: [], raceEntryRaceId: null, raceLinks: [], raceLinkOnce: null, raceAccounts: [], memberProfiles: [], memberListQuery: '', memberListStatus: 'all', memberListPage: 1 };
const roleName = role => role === 'super' ? t('common.super_admin') : role === 'member' ? t('common.member') : t('common.staff');
// 與 auth/access.js 的 permissionNames 對應；前端只決定顯示，實際驗權在伺服器。
const permissionLabels = { dispatch: t('common.lineup_management'), training: t('common.training_management'), race: t('common.race_management'), activity: t('common.activity_management'), finance: t('common.finance_management'), administration: t('common.administration'), feedback: t('feedback.title'), member_management: t('common.member_management') };
const can = (...codes) => session.account?.role === 'super' || codes.some(code => session.account?.permissions?.includes(code));
const accountTitle = account => account.position || account.username;
const accountLabel = account => account.position ? account.position + punct.open + account.username + punct.close : account.username;
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
// 台灣日期與時間顯示；localInput 供 datetime-local 欄位使用。
const dateText = i18nDate;
const localInput = iso => iso ? new Date(Date.parse(iso) + 8 * 3600000).toISOString().slice(0, 16) : '';
const momentText = i18nMoment;
// 先看列表再新增：新增表單平常收成一個按鈕，點了才展開。編輯時由各頁換成展開的表單。
const adminAdd = (label, form) => `<details class="admin-add"><summary>＋ ${label}</summary>${form}</details>`;
// 後台各清單的折疊狀態只存在這次操作的記憶體，不寫入網站或帳號資料。
const adminFoldState = new Map();
const adminFoldAttrs = (key, defaultOpen = false, forceOpen = false) => `data-admin-fold="${esc(key)}" ${forceOpen || (adminFoldState.get(key) ?? defaultOpen) ? 'open' : ''}`;
const adminFoldGroup = (key, label, content, defaultOpen = false, forceOpen = false) => `<details class="member-optional admin-fold-group" ${adminFoldAttrs(key, defaultOpen, forceOpen)}><summary>${label}</summary>${content}</details>`;
// 共用清單分頁：各模組保有自己的篩選、選取與頁碼。
const adminPageControls = (action, group, page, pages, attr = 'data-action') => pages > 1 ? `<div class="admin-actions"><button class="subtle" type="button" ${attr}="${action}" data-group="${esc(group)}" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>${t('common.previous')}</button><span>${t('common.page_page_pages', { page, pages })}</span><button class="subtle" type="button" ${attr}="${action}" data-group="${esc(group)}" data-page="${page + 1}" ${page >= pages ? 'disabled' : ''}>${t('common.next')}</button></div>` : '';
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', dateStyle: 'short' }).format(new Date());

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function apiForm(path, formData) {
  const response = await fetch('/api' + path, { method: 'POST', credentials: 'same-origin',
    cache: 'no-store', body: formData });
  const body = await response.json();
  if (!response.ok) throw new ApiError(response.status, i18nError(body, t('admin.didnt_work')));
  return body;
}

async function api(path, method = 'GET', payload) {
  const config = { method, credentials: 'same-origin', cache: 'no-store' };
  if (method !== 'GET') {
    config.headers = { 'Content-Type': 'application/json' };
    config.body = JSON.stringify(payload ?? {});
  }
  const send = () => fetch('/api' + path, config);
  // 手機切換網路或剛從背景回來時，第一個請求常會失敗；只有讀取才自動再試一次，寫入不重送。
  const response = await send().catch(async error => { if (method !== 'GET') throw error; await new Promise(resolve => setTimeout(resolve, 1000)); return send(); });
  const body = await response.json();
  if (!response.ok) throw new ApiError(response.status, i18nError(body, t('admin.didnt_work')));
  // 登入狀態改變時，讓共用頁首的通知鈴鐺重新確認。
  if (method === 'POST' && ['/session', '/logout', '/password'].includes(path)) document.dispatchEvent(new CustomEvent('rp:session', { detail: path }));
  return body;
}

// 批次寫入：伺服器每次能處理的筆數有限，未處理（unprocessed）的自動續送，結果的 index 仍對應原本的順序。
async function apiBatch(path, items) {
  const done = [];
  let queue = items.map((item, index) => ({ item, index }));
  while (queue.length) {
    const sent = queue.slice(0, 80);
    let results;
    try { ({ results } = await api(path, 'POST', { items: sent.map(entry => entry.item) })); }
    catch (error) {
      if (!done.length) throw error;
      return [...done, ...queue.map(({ index }) => ({ index, error: error.message }))]; // 前面已儲存的仍要顯示
    }
    const left = new Set(results.filter(result => result.unprocessed).map(result => result.index));
    if (left.size === sent.length) return [...done, ...queue.map(({ index }) => ({ index, error: results[0].error }))];
    done.push(...results.filter(result => !result.unprocessed).map(result => ({ ...result, index: sent[result.index].index })));
    queue = [...sent.filter((entry, index) => left.has(index)), ...queue.slice(sent.length)];
  }
  return done;
}

function inlineStatus(target, text = '', kind = 'neutral') {
  if (!target) return;
  target.textContent = text;
  target.dataset.tone = kind;
}

function statusIn(container) {
  if (!container) return flash;
  let target = container.querySelector(':scope > [data-inline-status]');
  if (!target) {
    target = document.createElement('div');
    target.dataset.inlineStatus = '';
    target.setAttribute('role', 'status');
    container.prepend(target);
  }
  return target;
}

function setRaceEntryStatus(entryId, kind, text, tone = 'success') {
  const target = [...document.querySelectorAll('[data-race-entry-status]')]
    .find(element => element.dataset.raceEntryStatus === kind + ':' + entryId);
  if (target) inlineStatus(target, text, tone);
}

function message(text = '', error = false, target) {
  if (!text) {
    inlineStatus(flash);
    if (target) inlineStatus(target);
    return;
  }
  const panel = document.querySelector('#panel');
  const status = target?.isConnected ? target : statusIn(panel?.querySelector('.admin-card') ?? panel);
  inlineStatus(status, text, error ? 'error' : 'success');
  // 結果在畫面外時用浮動提示，不捲動：在長名單中間點名或登記時才不會被帶離原位。
  const box = status?.getBoundingClientRect?.();
  document.querySelector('.admin-toast')?.remove(); // 上一則還浮著時不要跟新的結果打架
  if (box && (box.bottom < 0 || box.top > innerHeight)) adminToast(text, error);
}

let adminToastTimer;
function adminToast(text, error) {
  const toast = document.createElement('div');
  toast.className = 'admin-toast';
  toast.setAttribute('aria-hidden', 'true'); // 內容已由原本的 role="status" 讀出
  toast.dataset.tone = error ? 'error' : 'success';
  toast.textContent = text;
  document.body.append(toast);
  clearTimeout(adminToastTimer);
  adminToastTimer = setTimeout(() => toast.remove(), error ? 8000 : 3000);
}

function passwordInput(name, label, type = 'new-password') {
  return `<label>${label}<input name="${name}" type="password" autocomplete="${type}" maxlength="128" ${type === 'new-password' ? 'minlength="8"' : ''} required></label>`;
}

function usernameInput(autocomplete = 'off', value = '') {
  return `<label>${t('common.username')}<input name="username" value="${esc(value)}" autocomplete="${autocomplete}" autocapitalize="none" maxlength="32" required></label>`;
}

function showLogin() {
  adminFoldState.clear();
  resetAuditView();
  resetRaceRoster();
  document.body.classList.remove('admin-signed-in');
  session.account = null;
  session.tab = initialAdminTab();
  session.cameras = [];
  session.noticePages = {};
  session.accounts = [];
  session.accountQuery = '';
  session.accountPage = session.accountInactivePage = 1;
  session.races = [];
  session.raceFields = [];
  session.raceFieldRaceId = null;
  session.raceEntries = [];
  session.raceMembers = [];
  session.raceEntryRaceId = null;
  session.raceLinks = [];
  session.raceLinkOnce = null;
  session.raceAccounts = [];
  session.memberProfiles = [];
  session.memberListQuery = '';
  session.memberListStatus = 'all';
  session.memberListTag = '';
  resetMemberTags();
  session.memberListPage = 1;
  resetDispatchView();
  resetTrainingView();
  resetActivityView();
  const setup = new URLSearchParams(location.search).has('setup');
  // LINE 按鈕一律顯示；未設定時按下後提示改用帳密。
  app.innerHTML = `<section class="admin-card auth-card login-card"><h2>${setup ? t('admin.first_time_setup') : t('admin.staff_login')}</h2>
${setup ? '' : `<div class="login-line">${lineLoginLink('login', t('admin.log_in_with_line'))}<p class="line-divider">${t('common.use_username_password')}</p></div>`}
<form data-form="${setup ? 'setup' : 'login'}" class="admin-form">
${setup ? '<label>' + t('admin.one_time_setup_code') + '<input name="code" type="password" autocomplete="off" maxlength="128" required></label>' : ''}
${usernameInput(setup ? 'off' : 'username')}
${passwordInput('password', setup ? t('common.initial_password_at_least_4_characters') : t('common.password'), setup ? 'new-password' : 'current-password')}
<button>${setup ? t('admin.create_super_admin') : t('common.log_in')}</button></form>
${setup ? '' : '<p><a href="/reset-password">' + t('common.forgot_password') + '</a></p><p>' + t('admin.members_go_linkmember_home_log_in', { link: '<a href="/home">' }) + '</p>'}</section>`;
}

function showPassword() {
  const mandatory = session.account.mustChange;
  document.querySelector('#panel').innerHTML = `<section class="admin-card auth-card"><h2>${t('common.change_password')}</h2>
${mandatory ? '<p>' + t('common.change_initial_reset_password_then_log') + '</p>' : ''}
<form data-form="password" class="admin-form">${passwordInput('current', t('common.current_password'), 'current-password')}
${passwordInput('password', t('common.new_password_at_least_4_characters'))}${newPasswordFields.again(t('common.new_password_again'))}${newPasswordFields.show()}
<div><button>${t('common.update_password')}</button></div></form><p><a href="/reset-password">${t('common.forgot_current_password_verify_with_line')}</a></p></section>${mandatory ? '' : '<section class="admin-card auth-card" data-line-settings><h2>' + t('common.line_login') + '</h2></section>'}`;
  if (!mandatory) showLineSettings();
}

function adminTabs(account) {
  // 隊員帳號沒有後台功能。
  if (account.role === 'member') return [];
  // 每個入口對應一項功能權限；allowed() 不帶權限為超級管理員限定。
  const allowed = (...codes) => account.role === 'super' || codes.some(code => account.permissions?.includes(code));
  const tabs = [
    [true, ['home', t('common.staff_home'), 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', 'team']],
    [true, ['member-list', t('common.member_list'), 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01', 'team']],
    [allowed('member_management'), ['members', t('common.member_records'), 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0', 'team']],
    [allowed('administration'), ['notices', t('admin.notices'), 'M3 9v4h4l9 4V5L7 9H3Zm4 4 2 6h3l-2-5m9-5 2-2m-2 6 2 2', 'team']],
    [allowed('feedback'), ['feedback', t('feedback.title'), 'M4 5h16v12h-9l-5 4v-4H4zM8 9h8m-8 4h5', 'team']],
    [allowed('training', 'dispatch'), ['training', t('common.training_management'), 'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4m-7 8.5 2.2 2.2L15.5 13', 'training']],
    [allowed('dispatch'), ['dispatch', t('common.lineup_management'), 'M3 14h18l-4 5H7l-4-5Zm9 0V4l6 7h-6M4 22c2-1 3-1 5 0 2-1 4-1 6 0 2-1 3-1 5 0', 'training']],
    [allowed('administration'), ['river', t('admin.cameras'), 'M3 6h12v12H3zM15 10l6-3v10l-6-3', 'training']],
    [allowed('activity', 'race') || account.raceOfficer, ['activities', t('common.activity_management'), 'M4 9V6h16v3a3 3 0 0 0 0 6v3H4v-3a3 3 0 0 0 0-6Zm10-3v2m0 3v2m0 3v2', 'activity']],
    [allowed('race') || account.raceOfficer, ['races', t('admin.races'), 'M4 5h16v16H4zM4 9h16M8 3v4m8-4v4M8 14h8m-8 3h5', 'activity']],
    [allowed('finance'), ['fees', t('admin.payments'), 'M4 6h16v12H4zM4 10h16M8 14h4', 'activity']],
    [allowed(), ['accounts', t('common.accounts_permissions'), 'M4 19v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M13 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm5 6a4 4 0 0 1 3 4v2', 'settings']],
    [allowed(), ['schedule', t('common.automatic_notifications'), 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm0 4v4.5l3 2M4 3 2 5m18-2 2 2', 'settings']],
    [allowed(), ['audit', t('common.activity_log'), 'M7 4H4v16h16V4h-3M8 3h8v4H8zm0 9h8m-8 4h8', 'settings']],
    [allowed(), ['export', t('admin.full_data_export'), 'M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5', 'settings']],
  ];
  return tabs.filter(([show]) => show).map(([, tab]) => tab);
}

function adminLocation(tab) {
  const url = new URL(location.href);
  for (const key of ['river','export','dispatch','import','admin','tab','account']) url.searchParams.delete(key);
  if (tab === 'dispatch') {
    url.searchParams.set('dispatch','1');
    if (dispatch.tab !== 'boats') url.searchParams.set('tab',dispatch.tab);
  } else if (['river','export'].includes(tab)) url.searchParams.set(tab,'1');
  else if (tab !== 'home') url.searchParams.set('admin',tab);
  return url;
}

function rememberAdminLocation() {
  history.replaceState(history.state, '', adminLocation(session.tab));
}

function adminHref(tab) {
  const url = adminLocation(tab);
  return esc(url.pathname + url.search);
}

// 先由 adminTabs() 依原權限過濾，再分組顯示，分組不是新的權限。
function adminMenu(tabs, current) {
  const sections = [...tabs,
    ['password', t('admin.password_line_login'), 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5zM12 15v2', 'settings'],
    ['connect', t('connect.title'), 'M9 3v5m6-5v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4', 'settings'],
  ];
  const groups = [
    ['team', t('admin.menu_team')],
    ['training', t('admin.menu_training')],
    ['activity', t('admin.menu_activity')],
    ['settings', t('admin.menu_settings')],
  ];
  const link = ([key, title, icon]) => `<a ${key === 'connect' ? 'href="/connect"' : `data-admin-tab="${key}" href="${adminHref(key)}"`}${current === key ? ' aria-current="page"' : ''}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icon}"/></svg><span>${esc(title)}</span></a>`;
  return `<nav class="admin-sections" aria-label="${t('admin.management')}">${groups.map(([group, title]) => {
    const entries = sections.filter(([, , , category]) => (category ?? 'settings') === group);
    return entries.length ? `<section class="admin-menu-group" data-menu-group="${group}" aria-labelledby="admin-menu-${group}"><h2 id="admin-menu-${group}">${esc(title)}</h2><div class="admin-menu-links">${entries.map(link).join('')}</div></section>` : '';
  }).join('')}</nav>`;
}

function showShell() {
  document.body.classList.add('admin-signed-in');
  const { account, tab } = session;
  const tabs = adminTabs(account);
  const current = tabs.find(([key]) => key === tab)?.[1] ?? t('admin.password_line_login');
  // 手機先收合，只顯示目前功能；寬螢幕直接展開。
  const wide = matchMedia('(min-width:601px)').matches;
  const title = account.mustChange ? t('admin.change_initial_password') : current;
  // 頁面標題就是目前的功能；登出與個人資料在右上角的個人選單。
  const toolbar = `<div class="admin-navigation"><h1>${esc(title)}</h1>
    ${account.mustChange ? `<button type="button" class="subtle" data-action="logout">${t('common.log_out')}</button>` : `<details class="admin-menu"${wide ? ' open' : ''}><summary>${t('admin.menu')}</summary>${adminMenu(tabs, tab)}</details>`}
    </div>`;
  app.innerHTML = toolbar + '<div id="panel"></div>';
}

async function changeAdminTab(next) {
  if (!session.account || session.account.mustChange || next === session.tab) return;
  if (next !== 'password' && !adminTabs(session.account).some(([key]) => key === next)) return;
  stashDispatchImport(document.querySelector('[data-dispatch-root]'));
  saveAdminHistory();
  message();
  session.tab = next;
  history.pushState(null, '', adminLocation(next));
  const loading = refresh();
  document.querySelector(document.querySelector('.admin-menu')?.open ? '.admin-sections [aria-current="page"]' : '.admin-menu summary')?.focus({ preventScroll:true });
  await loading;
  if (session.tab === next) saveAdminHistory();
}

