const raceDeadlines = [
  ['interest_deadline', '隊內報名截止'],
  ['supplement_deadline', '隊內補件截止'],
  ['official_deadline', '官方送件截止'],
];

function raceForm(race = {}) {
  return `<form class="admin-form" data-form="race" data-id="${esc(race.id)}" data-version="${esc(race.version)}">
<label>賽事名稱<input name="name" maxlength="120" required value="${esc(race.name)}"></label>
<label>船別／組別（每行一個，可隨時新增）<textarea name="groups" rows="4" maxlength="4000" placeholder="男子組一船&#10;男子組二船">${esc((race.groups ?? ['公開組','混合組','女子組']).join('\n'))}</textarea></label>
<small>建好後到報名名單搜尋選人，看誰缺資料。</small>
<div class="admin-actions"><button>${race.id ? '儲存變更' : '新增賽事'}</button>
${race.id ? '<button class="subtle" type="button" data-action="clear-race">取消編輯</button>' : ''}</div></form>`;
}

function raceOfficerForm(race) {
  const assigned = new Set((race.officers ?? []).map(officer => officer.account_id));
  return `<form class="admin-form" data-form="race-officers" data-id="${esc(race.id)}">
<p>指派賽務（一般幹部；已有賽務管理權限者不需要指派）：被指派者只能處理這場賽事的報名名單、補件連結與匯出。</p>
${session.raceAccounts.length ? session.raceAccounts.map(account =>
  `<label class="check"><input type="checkbox" name="account_ids" value="${esc(account.id)}" ${assigned.has(account.id) ? 'checked' : ''}>${esc(accountLabel(account))}</label>`).join('')
  : '<p>還沒有啟用中的一般幹部帳號，請先到「帳號與權限」設定。</p>'}
<div class="admin-actions"><button class="subtle">儲存賽務指派</button></div></form>`;
}

async function showRaces() {
  const panel = document.querySelector('#panel');
  const { races, accounts } = await api('/admin/races');
  if (!panel.isConnected || session.tab !== 'races') return;
  session.races = races;
  session.raceAccounts = accounts ?? [];
  const isSuper = session.account?.role === 'super';
  const manages = can('race');
  panel.innerHTML = `${manages ? `<section class="admin-card" id="race-editor"><h2>新增賽事</h2>${raceForm()}</section>` : ''}${isSuper ? `
<section class="admin-card"><h2>實測用測試資料</h2>
<p>一鍵建立「範例賽事（測試）」與停用的「測試隊員」（合成資料，已勾入報名名單，缺件只剩參賽組別），可直接實測報名名單與補件連結。重複按不會重複建立；測試隊員已停用並標記測試，不參與排船。賽事目前沒有刪除功能，測試後可把隊員移出名單。</p>
<div class="admin-actions"><button class="subtle" type="button" data-action="seed-race-demo">建立測試賽事與隊員</button></div></section>` : ''}
<section class="admin-card"><h2>${manages ? '賽事列表' : '我被指派的賽事'}</h2>${races.length ? `<ul class="admin-list">${races.map(race => `<li>
<strong>${esc(race.name)}</strong>${race.activity_id ? ` <span class="admin-tag">活動${{ draft: '草稿', published: '已發布', cancelled: '已取消' }[race.activity_status]}</span>` : ''}
<p>賽務：${race.officers?.length ? race.officers.map(officer => esc(accountLabel(officer))).join('、') : '尚未指派'}</p>
<div class="admin-actions">${manages ? `<button class="subtle" type="button" data-action="edit-race" data-id="${esc(race.id)}">編輯</button>
` : ''}
<button class="subtle" type="button" data-action="race-entries" data-id="${esc(race.id)}">報名名單</button>
<a class="button subtle" href="/api/admin/races/${esc(race.id)}/export" download>匯出名單 CSV</a></div>
${isSuper ? raceOfficerForm(race) : ''}</li>`).join('')}</ul>` : `<p>${manages ? '還沒有賽事。' : '還沒有被指派的賽事，請聯絡超級管理員指派。'}</p>`}</section>`;
}

function editRace(race = {}) {
  const editor = document.querySelector('#race-editor');
  editor.innerHTML = `<h2>${race.id ? '編輯賽事草稿' : '新增賽事'}</h2>${raceForm(race)}`;
  editor.querySelector('input').focus();
}

const staleWarning = (...times) => {
  const latest = times.filter(Boolean).sort().at(-1);
  if (!latest) return '⚠ 賽務資料尚未登錄';
  const months = (Date.now() - Date.parse(latest)) / 2629800000;
  if (months >= 36) return '⚠ 超過三年沒更新';
  if (months >= 24) return '⚠ 超過兩年沒更新';
  if (months >= 12) return '⚠ 超過一年沒更新';
  if (months >= 6) return '⚠ 超過半年沒更新';
  return '';
};
const raceMemberName = member => member.nickname ? member.nickname + (member.name ? '（' + member.name + '）' : '') : member.name;

function raceEntryForm() {
  return `<form class="admin-form" data-form="race-entry">
<p>輸入編號、綽號或姓名搜尋，勾選要報名的隊員（含備取）。缺的資料再請隊員用限時連結補齊。</p>
<label>搜尋隊員<input id="race-member-query" type="search" placeholder="編號、綽號或姓名"></label>
<div id="race-member-picker">${raceMemberPicker()}</div>
${session.raceFee?.mode === 'priced' ? `<label>新加入者的收費方案<select name="fee_option_id">${session.raceFee.options.length > 1 ? '<option value="">請選擇</option>' : ''}${session.raceFee.options.map(option => `<option value="${esc(option.id)}">${esc(option.name)}｜NT$ ${option.amount.toLocaleString('en-US')}</option>`).join('')}</select><small>加入名單會為新加入者建立應收；移出名單會取消還沒繳的應收。</small></label>` : ''}
<div class="admin-actions"><button>儲存報名名單</button></div></form>`;
}

function raceMemberPicker(query = '') {
  const q = query.trim().toLowerCase().replace(/^#/, '');
  const matches = session.raceMembers.filter(member => member.enrolled || !q ||
    String(member.serial_no ?? '').includes(q) ||
    String(member.serial_no ?? '').padStart(3, '0').includes(q) ||
    (member.nickname ?? '').toLowerCase().includes(q) ||
    (member.name ?? '').toLowerCase().includes(q));
  if (!matches.length) return '<p>找不到符合的隊員。</p>';
  return matches.map(member => `<label class="check"><input type="checkbox" name="member_ids" value="${esc(member.id)}" ${member.enrolled ? 'checked' : ''}>#${esc(String(member.serial_no ?? '').padStart(3, '0'))} ${esc(raceMemberName(member))}${member.active ? '' : '（停用）'}</label>`).join('');
}

function raceGroupInput(entry, groups) {
  const options = [...new Set([...groups, ...(entry.group_name ? [entry.group_name] : [])])];
  return '<select name="group_name"><option value="">尚未選船別</option>' + options.map(option =>
    '<option value="' + esc(option) + '"' + (option === entry.group_name ? ' selected' : '') + '>' +
    esc(option) + '</option>').join('') + '</select>';
}

async function showRaceEntries(raceId = session.raceEntryRaceId) {
  const panel = document.querySelector('#panel');
  const race = session.races.find(item => item.id === raceId);
  const [{ entries, members, groups, fee }, { links }] = await Promise.all([
    api('/admin/races/' + raceId + '/entries'), api('/admin/races/' + raceId + '/links')]);
  if (!panel.isConnected || session.tab !== 'races') return;
  session.raceEntryRaceId = raceId;
  session.raceEntries = entries;
  session.raceMembers = members;
  session.raceFee = fee;
  session.raceLinks = links;
  panel.innerHTML = `<section class="admin-card" id="race-entry-editor"><h2>${esc(race?.name ?? '賽事')}｜報名名單</h2>${raceEntryForm()}
${race?.activity_id ? '<p>這場賽事可由隊員自行報名；在這裡勾選或移出，會同步更新活動報名狀態。</p>' : ''}<p>名單共 ${entries.length} 人（含備取），CSV 匯出全部名單，缺件欄位留白。</p>
<a class="button subtle" href="/api/admin/races/${esc(raceId)}/export" download>匯出名單 CSV</a>
<div class="admin-actions"><button class="subtle" type="button" data-action="back-races">回賽事列表</button></div></section>
<section class="admin-card"><h2>報名隊員與缺件</h2>${entries.length ? `<ul class="admin-list">${entries.map(entry => `<li>
<strong>${esc(raceMemberName({ name: entry.member_name, nickname: entry.member_nickname }))}</strong>
<p>${entry.missing.length ? '⚠ 資料不全，尚缺：' + esc(entry.missing.join('、')) : '必填欄位已齊全'}${entry.attachments?.length ? '' : ' · ⚠ 缺參賽個人照片'}${staleWarning(entry.profile.updated_at, entry.attachments?.[0]?.created_at) ? ' · ' + staleWarning(entry.profile.updated_at, entry.attachments?.[0]?.created_at) : ''}</p>
<p>永久資料：聯絡電話${entry.profile.contact ? '已填' : '未填'} · 緊急聯絡人${entry.profile.emergency_contact_name ? '已填' : '未填'} · 緊急聯絡人電話${entry.profile.emergency_contact_phone ? '已填' : '未填'} · 生日${entry.profile.birthday ? '已填' : '未填'}</p>
${entry.fields.filter(field => field.profile_source).map(field => `<p>${esc(field.label)}：${esc(field.value ?? '尚未填寫')}</p>`).join('')}
<form class="admin-form" data-form="race-entry-group" data-id="${esc(entry.id)}" data-version="${esc(entry.version)}"><label>參賽組別（幹部選）${raceGroupInput(entry, groups ?? [])}${!entry.group_name && entry.previous_group ? `<small>重新報名，原組別：${esc(entry.previous_group)}</small>` : ''}</label></form>
<p>參賽個人照片：${entry.attachments?.length ? '' : '尚無'}</p>
${entry.attachments?.length ? `<ul class="admin-list">${entry.attachments.map(item => `<li><strong>${esc(item.filename)}</strong>
<p>${esc(item.content_type)} · ${Math.max(1, Math.round(item.size / 1024))} KB · 上傳：${esc(item.uploaded_by)}</small></p>
${item.content_type.startsWith('image/') ? `<a href="/api/admin/races/${esc(raceId)}/attachments/${esc(item.id)}?inline=1" target="_blank" rel="noopener"><img class="attachment-thumb" src="/api/admin/races/${esc(raceId)}/attachments/${esc(item.id)}?inline=1" alt="${esc(item.filename)} 預覽" loading="lazy"></a>` : ''}
<div class="admin-actions"><a class="button subtle" href="/api/admin/races/${esc(raceId)}/attachments/${esc(item.id)}" download>下載參賽個人照片</a>
<button class="danger" type="button" data-action="delete-race-attachment" data-id="${esc(item.id)}" data-entry-id="${esc(entry.id)}">刪除參賽個人照片</button></div></li>`).join('')}</ul>` : '<div class="attachment-placeholder">尚無照片</div>'}
<div class="admin-actions"><button class="danger" type="button" data-action="remove-race-entry" data-id="${esc(entry.id)}" data-version="${esc(entry.version)}">移出名單</button></div></li>`).join('')}</ul>` : '<p>還沒有報名隊員，請在上方勾選。</p>'}</section>
<section class="admin-card"><h2>隊員補件限時連結</h2>
<p>請在隊員清單的賽務資料編輯頁產生個人補件連結。連結只是入口，隊員須登入自己的帳號才能補件；已註冊的隊員也會在隊員首頁看到缺件提醒。</p>
${links.length ? `<ul class="admin-list">${links.map(link => `<li>
<strong>${esc(raceMemberName({ name: link.member_name, nickname: link.member_nickname }))}</strong>
<p>${{ active: '有效', expired: '已過期', revoked: '已撤銷' }[link.status] ?? esc(link.status)} · 到期：${esc(link.expires_at.replace('T', ' ').slice(0, 16))}${link.last_used_at ? ' · 最後使用：' + esc(link.last_used_at.replace('T', ' ').slice(0, 16)) : ''}</p>
${link.status === 'active' ? `<div class="admin-actions"><button class="danger" type="button" data-action="revoke-race-link" data-id="${esc(link.id)}">撤銷連結</button></div>` : ''}
</li>`).join('')}</ul>` : '<p>還沒有產生過連結。</p>'}</section>`;
}

