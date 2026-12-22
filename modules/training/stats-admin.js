// 後台出席統計：全隊列表與單一隊員歷史。只有 training 與超管會看到入口。
const attendanceStatsView = { query: '', data: null, search: '', sort: 'serial', active: true, member: null };
const attendanceSorts = { serial: '編號', season_high: '賽季出席率高到低', season_low: '賽季出席率低到高', expected_high: '應到出席率高到低', expected_low: '應到出席率低到高', present: '出席日數多到少', no_show: '未到日數多到少', excused: '請假日數多到少' };

// 沒有分母（—）的人一律排在最後，不當成 0%。
function sortAttendanceMembers(members, sort) {
  const value = { season_high: member => member.season_rate.percent, season_low: member => member.season_rate.percent, expected_high: member => member.expected_rate.percent, expected_low: member => member.expected_rate.percent,
    present: member => member.present, no_show: member => member.no_show, excused: member => member.excused }[sort];
  const direction = sort.endsWith('_low') ? 1 : -1;
  return [...members].sort((a, b) => {
    const [x, y] = value ? [value(a), value(b)] : [0, 0];
    if ((x === null) !== (y === null)) return x === null ? 1 : -1;
    return (x - y) * direction || a.serial_no - b.serial_no;
  });
}

async function showAttendanceStats(query = attendanceStatsView.query, member = attendanceStatsView.member) {
  const panel = document.querySelector('#panel');
  const data = await api('/admin/training/stats' + (member ? '/members/' + encodeURIComponent(member) : '') + (query ? '?' + query : ''));
  if (!panel.isConnected || session.tab !== 'training') return;
  Object.assign(attendanceStatsView, { data, query, member });
  renderAttendanceStats();
}

function renderAttendanceStats() {
  const { data, member } = attendanceStatsView;
  const empty = `<section class="admin-card"><p>${data.seasons.length ? '目前沒有進行中的賽季，請在上方選擇其他賽季或日期。' : '還沒有已啟用的賽季。'}</p></section>`;
  const pending = data.days?.pending ? `<p class="dispatch-warning">期間內有 ${data.days.pending} 日已到但尚未完成出席紀錄，沒有列入計算。</p>` : '';
  document.querySelector('#panel').innerHTML = `<section class="admin-card"><p><button type="button" class="subtle" data-action="attendance-stats-back">← ${member ? '全隊統計' : '賽季與練習日'}</button></p><h2>${member ? attendanceName(data.member) + '的出席' : '出席統計'}</h2>${attendancePeriodForm(data)}<div data-attendance-status data-inline-status role="status"></div></section>
${!data.period ? empty : member ? `<section class="admin-card">${attendanceStatCards(data)}${pending}${attendanceBasis()}</section><section class="admin-card"><h2>歷史紀錄</h2>${attendanceHistory(data.history)}</section>`
    : `<section class="admin-card"><p>已確認的練習 <strong>${data.days.held}</strong> 日${data.days.cancelled ? '　已取消 ' + data.days.cancelled + ' 日（不計）' : ''}</p>${pending}${attendanceBasis()}
<div class="admin-form"><label>搜尋編號或暱稱<input id="attendance-stats-query" type="search" value="${esc(attendanceStatsView.search)}" autocomplete="off"></label><label>排序<select id="attendance-stats-sort">${Object.entries(attendanceSorts).map(([key, label]) => `<option value="${key}" ${attendanceStatsView.sort === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
<label class="check"><input type="checkbox" id="attendance-stats-active" ${attendanceStatsView.active ? 'checked' : ''}>只列啟用中的隊員</label></div><div id="attendance-stats-list"></div></section>`}`;
  renderAttendanceStatsList();
}

function renderAttendanceStatsList() {
  const target = document.querySelector('#attendance-stats-list');
  if (!target) return;
  const { data, search, sort, active } = attendanceStatsView;
  const query = search.trim().toLowerCase();
  const members = sortAttendanceMembers(data.members.filter(member => (!active || member.active) && attendanceMatch(member, query)), sort);
  const rate = (label, value) => `<span class="attendance-cell"><small>${label}</small><strong>${attendancePercent(value)}</strong><small>${value.count}／${value.days} 日</small></span>`;
  target.innerHTML = `<p>${members.length} 人</p><ul class="attendance-table">${members.map(member => `<li><button type="button" class="subtle" data-action="attendance-stats-member" data-id="${esc(member.member_id)}">${attendanceName(member)}</button>${member.active ? '' : '<span class="admin-tag">已停用</span>'}
${rate('賽季', member.season_rate)}${rate('應到', member.expected_rate)}<span class="attendance-cell attendance-notes"><small>未到 ${member.no_show}・請假 ${member.excused}${member.extra ? '・臨時 ' + member.extra : ''}</small></span></li>`).join('')}</ul>`;
}

async function attendanceStatsClick(action, id) {
  if (action === 'attendance-stats-open') { trainingState.stats = true; await showAttendanceStats(attendanceStatsView.query, null); }
  else if (action === 'attendance-stats-member') { await showAttendanceStats(attendanceStatsView.query, id); document.querySelector('#panel').scrollIntoView({ block: 'start' }); }
  else if (attendanceStatsView.member) await showAttendanceStats(attendanceStatsView.query, null);
  else { trainingState.stats = false; await showTraining(); }
}

// 期間表單沒有 data-form，由 admin-router 的 submit／change 轉到這裡。
async function attendanceStatsPeriod(form) {
  const status = document.querySelector('[data-attendance-status]');
  inlineStatus(status);
  try { await showAttendanceStats(attendancePeriodQuery(form)); }
  catch (error) { if (error.status === 401) throw error; inlineStatus(status, error.message, 'error'); }
}
function attendanceStatsInput(target) {
  if (target.id === 'attendance-stats-query') { attendanceStatsView.search = target.value; renderAttendanceStatsList(); }
}
async function attendanceStatsChange(target) {
  if (target.id === 'attendance-stats-sort') { attendanceStatsView.sort = target.value; renderAttendanceStatsList(); }
  if (target.id === 'attendance-stats-active') { attendanceStatsView.active = target.checked; renderAttendanceStatsList(); }
  const form = target.closest?.('[data-attendance-period]');
  if (form && target.name === 'mode' && attendancePeriodChange(form)) await attendanceStatsPeriod(form);
}
