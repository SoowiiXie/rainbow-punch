function memberProfileForm(member = {}) {
  return `<form class="admin-form" data-form="member-profile" data-id="${esc(member.member_id)}" data-version="${esc(member.version ?? 0)}" data-member-version="${esc(member.member_version)}">
<div class="form-grid"><label>姓名<input name="name" maxlength="100" value="${esc(member.name)}" placeholder="真實姓名，選填"></label>
<label>身分證字號／居留證號碼<input name="national_id" maxlength="20" value="${esc(member.national_id)}" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
<label>聯絡電話<input name="contact" maxlength="200" value="${esc(member.contact)}" placeholder="手機號碼"></label>
<label>緊急聯絡人<input name="emergency_contact_name" maxlength="100" value="${esc(member.emergency_contact_name)}" placeholder="姓名"></label>
<label>緊急聯絡人電話<input name="emergency_contact_phone" maxlength="40" value="${esc(member.emergency_contact_phone)}" placeholder="電話"></label>
<label>生日<input name="birthday" type="date" value="${esc(member.birthday)}"></label></div>
<label>備註<textarea name="notes" rows="2" maxlength="1200" placeholder="選填，賽務備註">${esc(member.notes)}</textarea></label>
<small>賽務資料長期保存，之後參賽可直接帶入；隊員註冊後也能自行更新。欄位都可留空逐步補齊。證號屬敏感個資，僅供賽事報名使用。</small>
<p><small>賽務資料最後更新：${member.updated_at ? esc(new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', dateStyle: 'short', timeStyle: 'medium' }).format(new Date(member.updated_at))) : '尚未登錄'}</small></p>
<div class="admin-actions"><button>儲存賽務資料</button>
<button class="subtle" type="button" data-action="clear-member-profile">取消編輯</button><span id="member-race-link-slot"></span>
</div></form>`;
}

const memberPreferences = [['','未設定'],['L','左槳'],['R','右槳'],['both','均可'],['L>R','左>右'],['R>L','左<右']];
const memberPreferenceName = value => memberPreferences.find(([key]) => key === value)?.[1] ?? value;

// LINE 官方沒有「直接開啟個人好友頁」的連結，改為複製 ID 並開啟加好友畫面。
function memberContactLinks(member) {
  const line = member.line_contact_id ? `<button class="subtle" type="button" data-action="member-contact-line" data-id="${esc(member.member_id)}">LINE：${esc(member.line_contact_id)}（複製）</button>` : '';
  const instagram = member.instagram_account ? `<a class="button subtle" href="https://www.instagram.com/${encodeURIComponent(member.instagram_account)}/" target="_blank" rel="noopener noreferrer">Instagram：${esc(member.instagram_account)}</a>` : '';
  return line || instagram ? `<span class="member-contacts">${line}${instagram}</span>` : '';
}

function memberAccountPanel(member) {
  const id = esc(member.member_id);
  if (member.account_username) return `<p>登入帳號：${esc(member.account_username)}（${roleName(member.account_role)}${member.account_active ? '' : '，已停用'}）· ${member.account_line_bound ? 'LINE 已綁定' + (member.account_line_name ? '：' + esc(member.account_line_name) : '') : 'LINE 未綁定'}</p>`;
  return `<div><p>尚未註冊帳號。${member.claim_expires_at ? '已有認領連結，有效至 ' + esc(new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', dateStyle: 'short', timeStyle: 'short' }).format(new Date(member.claim_expires_at))) + '。' : '把認領連結私下傳給本人，註冊時就會連結這份資料。'}</p>
<div class="admin-actions"><button class="subtle" type="button" data-action="member-claim" data-id="${id}">${member.claim_expires_at ? '重新產生認領連結' : '產生認領連結'}</button>
${member.claim_expires_at ? `<button class="subtle" type="button" data-action="member-claim-revoke" data-id="${id}">撤銷認領連結</button>` : ''}</div><div data-claim-result></div></div>`;
}

// LINE Bot 舊綁定（僅超級管理員）。
function memberBotPanel(member) {
  return `<p><small>LINE Bot 綁定（與網站登入分開）</small></p><div class="member-line">${member.line_picture ? `<img class="member-thumb" src="${esc(member.line_picture)}" alt="" width="40" height="40" loading="lazy" referrerpolicy="no-referrer">` : member.line_bound ? '<span class="member-thumb-placeholder line-thumb-placeholder" role="img" aria-label="尚無 LINE 頭像">無頭像</span>' : ''}${member.line_bound && member.line_name ? `<button class="member-line-name copyable" type="button" data-action="member-line-copy" data-id="${esc(member.member_id)}" title="點一下複製 LINE 名稱">${esc(member.line_name)}</button>` : `<span class="member-line-name">${member.line_bound ? '已綁定' : '未綁定'}</span>`}
${member.line_bound ? `<button class="subtle" type="button" data-action="member-line-unbind" data-id="${esc(member.member_id)}">解除綁定</button>` : ''}</div>`;
}

function memberMasterForm(member = {}) {
  const editing = Boolean(member.member_id);
  const manages = can('member_management');
  return `<form class="admin-form" data-form="member-create" data-id="${esc(member.member_id)}" data-version="${esc(member.member_version)}" data-name="${esc(member.name)}">
<div class="form-grid">${editing ? '' : '<label>姓名<input name="name" maxlength="100" placeholder="真實姓名，不知道請留空"></label>'}
<label>暱稱<input name="nickname" maxlength="100" value="${esc(member.nickname)}"></label>
<label>常用體重（公斤）<input name="weight" inputmode="decimal" value="${esc(member.weight ?? '')}" placeholder="選填"></label>
<label>槳側偏好<select name="preference">${memberPreferences.map(([v,l]) => `<option value="${esc(v)}" ${member.preference === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
${manages ? `<label>LINE ID<input name="line_contact_id" maxlength="100" value="${esc(member.line_contact_id)}" placeholder="好友搜尋 ID，不公開"></label>
<label>Instagram 帳號<input name="instagram_account" maxlength="100" value="${esc(member.instagram_account)}" placeholder="不公開"></label>` : ''}</div>
${editing && session.account?.role === 'super' ? memberAccountPanel(member) + memberBotPanel(member) : ''}
${manages ? `<label class="check"><input type="checkbox" name="active" ${member.active === false ? '' : 'checked'}>啟用隊員</label>` : ''}
<p><small>${manages ? '社群帳號僅供隊務聯絡，不公開展示。' : ''}${editing ? '一般資料最後更新：' + (member.member_updated_at ? esc(new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', dateStyle: 'short', timeStyle: 'medium' }).format(new Date(member.member_updated_at))) : '尚未更新') : ''}</small></p>
<small>${editing ? can('race') ? '姓名與備註請到賽務資料編輯。' : '' : '新增後會出現在排船名冊，可直接排船，建立後可立即登錄賽務資料。'}</small>
<div class="admin-actions"><button>儲存隊員</button>
<button class="subtle" type="button" data-action="clear-member">取消</button></div></form>`;
}

function memberImportForm() {
  return `<form class="admin-form" data-form="member-import">
<p>每列為姓名、暱稱、常用體重、槳側偏好、賽務備註。欄位以 Tab 分隔。可省略表頭。</p>
<label>隊員資料<textarea name="list" required rows="6"></textarea></label>
<label class="check"><input type="checkbox" name="update">姓名或暱稱只有一筆相符時，允許更新該隊員</label>
<div class="admin-actions"><button>匯入隊員</button></div>
<div data-member-import-result></div></form>`;
}

async function showMembers() {
  const panel = document.querySelector('#panel');
  const { members } = await api('/admin/member-profiles');
  if (!panel.isConnected || session.tab !== 'members') return;
  session.memberProfiles = members;
  panel.innerHTML = `<section class="admin-card"><h2>隊員主檔</h2>
<p>隊員可自行註冊，也可由幹部先建立主檔，再從隊員清單產生認領連結給本人。目前共 ${members.length} 位隊員，名冊與編輯請到隊員清單。</p>
<div class="admin-actions"><button type="button" data-action="new-member">新增隊員</button>
<a class="button subtle" data-admin-tab="member-list" href="/central?admin=member-list">前往隊員清單</a></div></section>
<div id="member-editor"></div>
<section class="admin-card"><h2>批次貼上隊員</h2>${memberImportForm()}</section>`;
}

// 百人規模先前端篩選分頁（API 一次回全部名冊）；未來千人規模再改後端分頁。
const memberListPageSize = 10;
const formatSerial = serial => serial == null ? '—' : String(serial).padStart(3, '0');
function filterMembers(members, query, status) {
  const keyword = String(query ?? '').trim().toLowerCase();
  const serialKeyword = keyword.replace(/^#/, '');
  return members.filter(member =>
    (status === 'all' || (status === 'active') === Boolean(member.active)) &&
    (!keyword || ((member.name ?? '') + ' ' + member.nickname).toLowerCase().includes(keyword) ||
      (/^\d+$/.test(serialKeyword) && Number(serialKeyword) === member.serial_no)));
}
function paginateMembers(members, page, pageSize = memberListPageSize) {
  const pages = Math.max(1, Math.ceil(members.length / pageSize));
  const current = Math.min(Math.max(1, page), pages);
  return { items: members.slice((current - 1) * pageSize, current * pageSize), page: current, pages, total: members.length };
}

function memberListResults() {
  const race = can('race');
  const basic = can('member_management', 'dispatch');
  const filtered = filterMembers(session.memberProfiles, session.memberListQuery, session.memberListStatus);
  const { items, page, pages, total } = paginateMembers(filtered, session.memberListPage);
  session.memberListPage = page;
  return `<p>共 ${session.memberProfiles.length} 位隊員，符合條件 ${total} 位；第 ${page} / ${pages} 頁（每頁 ${memberListPageSize} 位）</p>
${items.length ? `<ul class="admin-list member-list">${items.map(member => `<li class="member-row member-row-admin">
<strong class="member-name">#${formatSerial(member.serial_no)} ${esc(raceMemberName(member))}</strong>
<span class="member-meta">${member.active ? '啟用' : '停用'}·${member.weight == null ? '體重未知' : esc(member.weight) + 'kg'}·${esc(memberPreferenceName(member.preference))}${race ? (member.has_profile ? '·賽務已登錄' : '·賽務未登錄') : ''}${member.contact ? '·聯絡✓' : ''}${member.emergency_contact_name && member.emergency_contact_phone ? '·緊急✓' : member.emergency_contact_name || member.emergency_contact_phone ? '·緊急△' : ''}${member.birthday ? '·生日✓' : ''}${member.has_national_id ? '·證號✓' : ''}${member.registered === undefined ? '' : member.registered ? '·已註冊' : '·未註冊'}</span>
${memberContactLinks(member)}
<span class="member-row-actions">${basic ? `<button class="subtle" type="button" data-action="edit-member" data-id="${esc(member.member_id)}">編輯一般資料</button>` : ''}
${race ? `<button class="subtle" type="button" data-action="edit-member-profile" data-id="${esc(member.member_id)}">${member.has_profile ? '編輯賽務資料' : '登錄賽務資料'}</button>` : ''}</span>
${member.latest_image_attachment_id ? `<a class="member-thumb-link" href="/api/admin/member-profiles/${encodeURIComponent(member.member_id)}/attachments/${esc(member.latest_image_attachment_id)}?inline=1" target="_blank" rel="noopener"><img class="member-thumb" src="/api/admin/member-profiles/${encodeURIComponent(member.member_id)}/attachments/${esc(member.latest_image_attachment_id)}?inline=1" alt="${esc(raceMemberName(member))} 參賽個人照片預覽" loading="lazy"></a>` : !race ? '' : `<span class="member-thumb-link member-thumb-placeholder" role="img" aria-label="${member.has_attachment ? '參賽照片為 PDF 檔，無法預覽' : '尚無參賽照片'}">${member.has_attachment ? 'PDF' : '無照片'}</span>`}</li>`).join('')}</ul>` : '<p>沒有符合條件的隊員。</p>'}
<div class="admin-actions"><button class="subtle" type="button" data-action="member-list-page" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>上一頁</button>
<span>第 ${page} / ${pages} 頁</span>
<button class="subtle" type="button" data-action="member-list-page" data-page="${page + 1}" ${page >= pages ? 'disabled' : ''}>下一頁</button></div>`;
}

function renderMemberListResults() {
  const target = document.querySelector('#member-list-results');
  if (target) target.innerHTML = memberListResults();
}

async function showMemberList() {
  const panel = document.querySelector('#panel');
  const { members } = await api('/admin/member-profiles');
  if (!panel.isConnected || session.tab !== 'member-list') return;
  session.memberProfiles = members;
  panel.innerHTML = `<section class="admin-card"><h2>隊員清單</h2>
<div class="form-grid"><label>搜尋姓名、暱稱或流水號<input id="member-list-query" type="search" value="${esc(session.memberListQuery)}" placeholder="輸入即時篩選"></label>
<label>啟用狀態<select id="member-list-status">${[['all','全部'],['active','啟用'],['inactive','停用']].map(([value,label]) =>
  `<option value="${value}" ${session.memberListStatus === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label></div>
<div id="member-list-results">${memberListResults()}</div></section>
<div id="member-editor"></div>
${can('race') ? `<section class="admin-card" id="member-profile-editor"><h2>隊員賽務資料</h2>
<p>賽務資料長期保存、不隨單場賽事刪除，隊員註冊後也能自行更新。</p></section>` : ''}`;
}

function editMember(member = {}) {
  const editor = document.querySelector('#member-editor');
  editor.innerHTML = `<section class="admin-card"><h2>${member.member_id ? '編輯一般資料' : '新增隊員'}</h2>${memberMasterForm(member)}</section>`;
  editor.querySelector('input').focus();
}

function memberAttachmentList(attachments) {
  if (!attachments.length) return '<div class="attachment-placeholder">尚無照片</div><p>這位隊員在各賽事還沒有參賽個人照片。</p>';
  return `<ul class="admin-list">${attachments.map(item => `<li><h3>參賽個人照片</h3><p><small>${esc(item.filename)}<br>${esc(item.content_type)} · ${Math.max(1, Math.round(item.size / 1024))} KB · 上傳：${esc(item.uploaded_by)}</p>
${item.content_type.startsWith('image/') ? `<a href="/api/admin/member-profiles/${encodeURIComponent(session.profileAttachmentMemberId)}/attachments/${esc(item.id)}?inline=1" target="_blank" rel="noopener"><img class="attachment-thumb" src="/api/admin/member-profiles/${encodeURIComponent(session.profileAttachmentMemberId)}/attachments/${esc(item.id)}?inline=1" alt="${esc(item.filename)} 預覽" loading="lazy"></a>` : ''}
<div class="admin-actions"><a class="button subtle" href="/api/admin/member-profiles/${encodeURIComponent(session.profileAttachmentMemberId)}/attachments/${esc(item.id)}" download>下載參賽個人照片</a>
<button class="danger" type="button" data-action="delete-member-attachment" data-id="${esc(item.id)}" data-member-id="${esc(session.profileAttachmentMemberId)}">刪除參賽個人照片</button></div></li>`).join('')}</ul>`;
}

async function loadMemberAttachments(memberId) {
  const target = document.querySelector('#member-attachments');
  if (!target) return;
  try {
    const { attachments } = await api('/admin/member-profiles/' + encodeURIComponent(memberId) + '/attachments');
    if (!target.isConnected || session.profileAttachmentMemberId !== memberId) return;
    target.innerHTML = memberAttachmentList(attachments) +
'<div data-inline-status data-member-attachment-status role="status" aria-live="polite"></div>';
  } catch (error) {
    if (!target.isConnected || session.profileAttachmentMemberId !== memberId) return;
    target.innerHTML = `<h3>參賽個人照片</h3><div class="attachment-placeholder">照片無法載入</div><p>${esc(error instanceof ApiError ? error.message : '參賽個人照片載入失敗。')}</p>`;
  }
}

async function loadMemberRaces(memberId) {
  const target = document.querySelector('#member-races');
  if (!target) return;
  try {
    const { races } = await api('/admin/member-profiles/' + encodeURIComponent(memberId) + '/races');
    if (!target.isConnected || session.profileAttachmentMemberId !== memberId) return;
    target.innerHTML = races.length ? '<h3>歷史賽事</h3>' + races.map(race => {
      return `<p>${esc(race.race_name)}｜${esc(race.group_name ?? '尚未選船別')}</p>`; }).join('') : '';
    const slot = document.querySelector('#member-race-link-slot');
    if (slot && races.length) slot.innerHTML = races.map(race =>
      '<button class="subtle" type="button" data-action="member-race-link" data-race-id="' + esc(race.race_id) +
      '" data-member-id="' + esc(memberId) + '">產生補件連結' + (races.length > 1 ? '（' + esc(race.race_name) + '）' : '') + '</button>').join('');
  } catch (error) {
    if (target.isConnected) target.innerHTML = '<p>補件連結載入失敗。</p>';
  }
}

// 證號只在開啟單一隊員時讀取，不隨清單下載。
async function editMemberProfile(member) {
  const editor = document.querySelector('#member-profile-editor');
  session.profileAttachmentMemberId = member.member_id;
  const { national_id } = await api('/admin/member-profiles/' + encodeURIComponent(member.member_id));
  if (!editor.isConnected || session.profileAttachmentMemberId !== member.member_id) return;
  member = { ...member, national_id };
  editor.innerHTML = `<h2>${esc(raceMemberName(member))}｜賽務資料</h2>${memberProfileForm(member)}
<div id="member-race-link-result"></div>
<div id="member-attachments"><p>參賽個人照片載入中…</p></div>
<div id="member-races"></div>`;
  editor.querySelector('input').focus();
  loadMemberAttachments(member.member_id);
  loadMemberRaces(member.member_id);
}

