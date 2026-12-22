// 出席管理：由賽季頁的練習日進入。平常只點例外，再按「完成當日出席紀錄」；完成後改用「更正」。每次點選立即儲存。
const attendanceView = { detail: null, query: '', filter: 'all', editing: null, addQuery: '' };
const attendanceLabels = { pending: '待確認', present: '已出席', no_show: '未到', excused: '請假', not_expected: '不需出席', extra: '臨時出席' };
const attendanceTones = { pending: 'none', present: 'yes', no_show: 'no', excused: 'maybe', not_expected: 'none', extra: 'yes' };
const attendanceDayTags = { finalized: '出席已完成', open: '出席待完成', upcoming: '尚未到', cancelled: '已取消', draft: '賽季未啟用' };
const attendanceKind = entry => entry.status === 'present' && !entry.expected ? 'extra' : entry.status;
const attendanceChip = kind => `<span class="training-chip" data-response="${attendanceTones[kind]}">${attendanceLabels[kind]}</span>`;
const attendanceName = member => '#' + String(member.serial_no).padStart(3, '0') + ' ' + esc(member.nickname || member.name);
const attendancePath = (suffix = '') => '/admin/training/days/' + attendanceView.detail.day.id + '/attendance' + suffix;
const attendanceRoles = { coach: '教練', helm: '舵手', paddler: '槳手' };

async function showAttendance(id) {
  const panel = document.querySelector('#panel');
  const detail = await api('/admin/training/days/' + id + '/attendance');
  if (!panel.isConnected || session.tab !== 'training') return;
  Object.assign(attendanceView, { detail, editing: null });
  renderAttendance();
}

const attendanceSummary = counts => ['pending', 'present', 'no_show', 'excused', 'extra', 'not_expected'].filter(key => counts[key]).map(key => `<span class="training-chip" data-response="${attendanceTones[key]}">${attendanceLabels[key]} ${counts[key]}</span>`).join(' ');

function renderAttendance() {
  const { day, boats, counts } = attendanceView.detail;
  const unlinked = boats.flatMap(boat => boat.unlinked.map(person => boat.name + ' ' + attendanceRoles[person.role] + '「' + person.name + '」'));
  const done = day.state === 'finalized';
  const intro = { open: '名單來自當日已公布的船次，預設都是待確認。只要標記未到、請假、不需出席與臨時參加的人，再按下方完成。', upcoming: '練習日還沒到，可以先登記請假或加入應到名單；當天之後才能完成。',
    finalized: '這是正式出席紀錄。之後改船、重新公布都不會影響；需要修改請用「更正」。', cancelled: '練習已取消，不列入出席，也不能登記。', draft: '賽季尚未啟用，不能登記出席。' }[day.state];
  document.querySelector('#panel').innerHTML = `<section class="admin-card"><p><button type="button" class="subtle" data-action="attendance-back">← ${esc(day.season_name)}</button></p>
<h2>${dateText(day.practice_date)}出席 <span class="admin-tag">${attendanceDayTags[day.state]}</span></h2>${day.venue ? `<p>${esc(day.venue)}</p>` : ''}<p>${intro}</p>
${done ? `<p><small>${momentText(day.finalized_at)} 由 ${esc(day.finalized_by ?? '已刪除的帳號')} 完成</small></p>` : ''}
<p>應到 <strong>${counts.expected}</strong> 人　${attendanceSummary(counts)}</p>
${unlinked.length ? `<div class="dispatch-warning"><p>以下的人沒有對應隊員主檔，不會列入出席。如果是隊員，請在下方手動加入，或到排船確認對應後重新公布：</p><p>${unlinked.map(esc).join('、')}</p></div>` : ''}
${!done && !boats.length && ['open', 'upcoming'].includes(day.state) ? '<p>當日沒有已公布的船次，可以手動加入參加的隊員，例如陸上訓練。</p>' : ''}
<div class="admin-actions"><button type="button" class="subtle" data-action="attendance-reload">重新整理名單</button></div></section>
<section class="admin-card"><h2>${done ? '出席紀錄' : '當日名單'}</h2><div class="admin-form"><label>搜尋編號或暱稱<input id="attendance-query" type="search" value="${esc(attendanceView.query)}" autocomplete="off"></label>
<label>顯示<select id="attendance-filter">${Object.entries({ all: '全部', exception: '只看例外與臨時', ...attendanceLabels }).map(([key, label]) => `<option value="${key}" ${attendanceView.filter === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label></div><div id="attendance-entries"></div></section>
${['open', 'upcoming', 'finalized'].includes(day.state) ? `<section class="admin-card"><h2>${done ? '補登隊員' : '加入名單外的隊員'}</h2><p><small>${done ? '補登會記在操作紀錄。' : '臨時參加、沒有排船但有來，或參加陸上訓練的隊員。'}</small></p><div class="admin-form"><label>搜尋編號或暱稱<input id="attendance-add-query" type="search" value="${esc(attendanceView.addQuery)}" autocomplete="off"></label></div><div id="attendance-others"></div></section>` : ''}
${day.state === 'open' ? `<section class="admin-card attendance-finish"><h2>完成當日出席紀錄</h2><p>完成後，<strong>${counts.pending}</strong> 位待確認的人會記為已出席，其他人依標記儲存。</p><div class="admin-actions"><button type="button" data-action="attendance-finalize">完成當日出席紀錄</button></div></section>` : ''}`;
  renderAttendanceEntries();
  renderAttendanceOthers();
}

function attendanceEditor(entry) {
  const done = attendanceView.detail.day.state === 'finalized';
  return `<form class="admin-form" data-form="attendance-edit" data-id="${esc(entry.member_id)}">
${done ? `<label>更正為<select name="kind">${['present', 'extra', 'no_show', 'excused', 'not_expected'].map(key => `<option value="${key}" ${attendanceKind(entry) === key ? 'selected' : ''}>${{ present: '已出席（應到）', extra: '臨時出席（非應到）' }[key] ?? attendanceLabels[key]}</option>`).join('')}</select></label>` : ''}
<label>備註（只有訓練幹部看得到）<input name="note" maxlength="200" value="${esc(entry.note)}" autocomplete="off"></label><div class="admin-actions"><button>${done ? '儲存更正' : '儲存備註'}</button><button type="button" class="subtle" data-action="attendance-edit" data-id="">取消</button></div></form>`;
}

const attendanceMatch = (member, query) => !query || (String(member.serial_no).padStart(3, '0') + ' ' + member.nickname + ' ' + member.name).toLowerCase().includes(query);

function renderAttendanceEntries() {
  const target = document.querySelector('#attendance-entries');
  if (!target) return;
  const { day, entries } = attendanceView.detail;
  const editable = ['open', 'upcoming'].includes(day.state);
  const query = attendanceView.query.trim().toLowerCase();
  const shown = entries.filter(entry => attendanceMatch(entry, query) && (attendanceView.filter === 'all' || (attendanceView.filter === 'exception' ? !['pending', 'present'].includes(attendanceKind(entry)) : attendanceKind(entry) === attendanceView.filter)));
  const mark = (entry, status, label) => `<button type="button" class="subtle" data-action="attendance-mark" data-id="${esc(entry.member_id)}" data-status="${status}" aria-pressed="${entry.status === status}">${label}</button>`;
  target.innerHTML = shown.length ? `<p>${shown.length} 人</p><ul class="admin-list attendance-list">${shown.map(entry => `<li><div class="attendance-head"><strong>${attendanceName(entry)}</strong> ${attendanceChip(attendanceKind(entry))}${[!entry.active && '已停用', entry.source === 'manual' && '手動加入', entry.corrected && '曾更正', !entry.on_roster && entry.source === 'roster' && editable && '已不在公布的船次'].filter(Boolean).map(text => `<span class="admin-tag">${text}</span>`).join('')}</div>
${entry.places.length && editable ? `<p><small>${entry.places.map(place => place.starts + ' ' + esc(place.boat) + ' ' + attendanceRoles[place.role]).join('、')}</small></p>` : ''}${entry.note ? `<p><small>備註：${esc(entry.note)}</small></p>` : ''}
${attendanceView.editing === entry.member_id ? attendanceEditor(entry) : editable ? `<div class="attendance-marks" role="group" aria-label="${attendanceName(entry)}的出席">${day.state === 'open' ? mark(entry, 'no_show', '未到') : ''}${mark(entry, 'excused', '請假')}${mark(entry, 'not_expected', '不需出席')}${entry.on_roster || ['no_show', 'excused', 'not_expected'].includes(entry.status) ? `<button type="button" class="subtle" data-action="attendance-mark" data-id="${esc(entry.member_id)}" data-status="pending" ${entry.status === 'pending' ? 'disabled' : ''}>恢復</button>` : ''}
${entry.on_roster ? '' : `<button type="button" class="subtle" data-action="attendance-remove" data-id="${esc(entry.member_id)}">移出名單</button>`}<button type="button" class="subtle" data-action="attendance-edit" data-id="${esc(entry.member_id)}">備註</button></div>`
    : day.state === 'finalized' ? `<div class="attendance-marks"><button type="button" class="subtle" data-action="attendance-edit" data-id="${esc(entry.member_id)}">更正</button></div>` : ''}</li>`).join('')}</ul>` : `<p>${entries.length ? '沒有符合的隊員。' : '目前沒有名單。'}</p>`;
}

function renderAttendanceOthers() {
  const target = document.querySelector('#attendance-others');
  if (!target) return;
  const { day, others } = attendanceView.detail;
  const query = attendanceView.addQuery.trim().toLowerCase();
  if (!query) { target.innerHTML = '<p><small>輸入後會列出不在名單上的隊員。</small></p>'; return; }
  const shown = others.filter(member => member.active && attendanceMatch(member, query));
  const add = (member, kind, label) => `<button type="button" class="subtle" data-action="attendance-add" data-id="${esc(member.member_id)}" data-kind="${kind}">${label}</button>`;
  target.innerHTML = shown.length ? `<ul class="admin-list attendance-list">${shown.slice(0, 20).map(member => `<li><strong>${attendanceName(member)}</strong><div class="attendance-marks">${day.state === 'upcoming' ? add(member, 'expected', '列入應到') + add(member, 'excused', '登記請假')
    : add(member, 'extra', '臨時參加（已到）') + (day.state === 'finalized' ? add(member, 'present', '應到且已出席') + add(member, 'no_show', '應到未到') + add(member, 'excused', '應到但請假') : add(member, 'expected', '列入應到'))}</div></li>`).join('')}</ul>${shown.length > 20 ? '<p><small>結果較多，請輸入更完整的編號或暱稱。</small></p>' : ''}` : '<p>找不到不在名單上的隊員；停用的隊員不能加入。</p>';
}

// kind 為畫面上的分類；extra 是非應到但已出席，expected 是列入應到、待確認。
const attendanceStatus = kind => ({ extra: { status: 'present', expected: false }, present: { status: 'present', expected: true }, expected: { status: 'pending', expected: true } })[kind] ?? { status: kind, ...(kind === 'not_expected' ? {} : { expected: true }) };

async function saveAttendanceItem(id, change, text) {
  const { detail } = attendanceView;
  const entry = detail.entries.find(item => item.member_id === id);
  const member = entry ?? detail.others.find(item => item.member_id === id);
  try {
    attendanceView.detail = await api(attendancePath(), 'PUT', { items: [{ member_id: id, version: entry?.version ?? 0, ...change }], correction: detail.day.state === 'finalized' });
  } catch (error) {
    // 名單或狀態已變動：載入最新內容再顯示原因，避免畫面停在舊狀態。
    if (error.status === 409) await showAttendance(detail.day.id);
    throw error;
  }
  attendanceView.editing = null;
  renderAttendance();
  message('「' + (member.nickname || member.name) + '」' + text);
}

// 名單很長時頁首的訊息可能在畫面外：失敗時捲回頁首，成功時由該列的標籤直接反映。
async function attendanceAdminClick(action, id, button) {
  try { await attendanceAction(action, id, button); }
  catch (error) { document.querySelector('#panel')?.scrollIntoView({ block: 'start' }); throw error; }
}

async function attendanceAction(action, id, button) {
  const { detail } = attendanceView;
  const entry = detail?.entries.find(item => item.member_id === id);
  switch (action) {
    case 'attendance-open': Object.assign(attendanceView, { query: '', addQuery: '', filter: 'all' }); trainingState.attendance = id; await showAttendance(id); break;
    case 'attendance-back': trainingState.attendance = null; attendanceView.detail = null; await showTraining(); break;
    case 'attendance-reload': await showAttendance(detail.day.id); message('已載入最新名單。'); break;
    case 'attendance-mark': {
      const { status } = button.dataset;
      const next = entry.status === status ? 'pending' : status; // 再點一次即取消
      await saveAttendanceItem(id, { status: next, ...(next === 'pending' ? { note: '' } : {}) }, next === 'pending' ? '已恢復為待確認。' : '已標記為' + attendanceLabels[next] + '。');
      document.querySelector(`#attendance-entries [data-id="${CSS.escape(id)}"][data-status="${status}"]`)?.focus({ preventScroll: true });
      break;
    }
    case 'attendance-remove': await saveAttendanceItem(id, { status: null }, '已移出名單。'); break;
    case 'attendance-add': {
      const { kind } = button.dataset;
      const { state } = detail.day;
      if (state === 'finalized' && !confirm('當日紀錄已完成。確定補登「' + button.textContent + '」？')) break;
      attendanceView.addQuery = '';
      await saveAttendanceItem(id, attendanceStatus(kind), '已加入：' + button.textContent + '。');
      break;
    }
    case 'attendance-edit': attendanceView.editing = id || null; renderAttendanceEntries(); document.querySelector('form[data-form="attendance-edit"] [name="note"]')?.focus({ preventScroll: true }); break;
    case 'attendance-finalize': {
      const { counts, day } = detail;
      const lines = ['已出席（應到）' + (counts.pending + counts.present), ...['no_show', 'excused', 'extra', 'not_expected'].filter(key => counts[key]).map(key => attendanceLabels[key] + ' ' + counts[key])];
      if (!confirm('完成 ' + dateText(day.practice_date) + '的出席紀錄？\n\n' + lines.join('\n') + '\n\n完成後會成為正式紀錄，之後只能逐筆更正。')) break;
      try { attendanceView.detail = await api(attendancePath('/finalize'), 'POST', { version: day.version, roster_key: detail.roster_key }); }
      catch (error) { if (error.status === 409) await showAttendance(day.id); throw error; }
      renderAttendance();
      message('當日出席紀錄已完成。');
      break;
    }
  }
}

async function attendanceAdminSubmit(form, data, id) {
  const entry = attendanceView.detail.entries.find(item => item.member_id === id);
  if (!data.kind) return saveAttendanceItem(id, { status: entry.status, expected: entry.expected, note: data.note }, '的備註已儲存。');
  if (!confirm('更正「' + (entry.nickname || entry.name) + '」：' + attendanceLabels[attendanceKind(entry)] + ' → ' + attendanceLabels[data.kind] + '？')) return;
  await saveAttendanceItem(id, { ...attendanceStatus(data.kind), note: data.note }, '已更正為' + attendanceLabels[data.kind] + '。');
}

function attendanceAdminInput(target) {
  if (target.id === 'attendance-query') { attendanceView.query = target.value; renderAttendanceEntries(); }
  if (target.id === 'attendance-add-query') { attendanceView.addQuery = target.value; renderAttendanceOthers(); }
}
function attendanceAdminChange(target) {
  if (target.id === 'attendance-filter') { attendanceView.filter = target.value; renderAttendanceEntries(); }
}

// 賽季頁上方：已到日期但還沒完成的紀錄。
function attendanceDue(days) {
  const due = days.filter(day => day.attendance_state === 'open');
  return due.length ? `<section class="admin-card"><h2>待完成的出席紀錄（${due.length}）</h2><p><small>完成前不會列入出席，也不會算成缺席。</small></p><div class="admin-actions">${due.slice(-12).map(day => `<button type="button" data-action="attendance-open" data-id="${day.id}">${dateText(day.practice_date)}</button>`).join('')}</div>${due.length > 12 ? '<p><small>只列最近 12 日，其他請從下方練習日進入。</small></p>' : ''}</section>` : '';
}
