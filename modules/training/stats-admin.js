// 後台出席統計：全隊列表與單一隊員歷史。只有 training 與超管會看到入口。
const attendanceStatsView = { query: '', data: null, search: '', sort: 'serial', active: true, member: null, page: 1, historyPage: 1 };
const attendanceSorts = { serial: t('common.no'), season_high: t('training.season_attendance_high_low'), season_low: t('training.season_attendance_low_high'), expected_high: t('training.expected_attendance_high_low'), expected_low: t('training.expected_attendance_low_high'), present: t('training.most_days_attended'), no_show: t('training.most_no_shows'), excused: t('training.most_excused_days') };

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
  const empty = `<section class="admin-card"><p>${data.seasons.length ? t('training.no_season_running_choose_another_season') : t('training.no_season_has_been_opened_yet')}</p></section>`;
  const pending = data.days?.pending ? `<p class="dispatch-warning">${t('training.pending_past_day_has_no_finalized', { pending: data.days.pending })}</p>` : '';
  document.querySelector('#panel').innerHTML = `<section class="admin-card"><p><button type="button" class="subtle" data-action="attendance-stats-back">← ${member ? t('training.team_statistics') : t('training.seasons_practice_days')}</button></p><h2>${member ? t('training.attendance_for_attendance_name', { attendance_name: attendanceName(data.member) }) : t('training.attendance_statistics')}</h2><p><small>${t('training.staff_rates_official_only')}</small></p>${attendancePeriodForm(data)}<div data-attendance-status data-inline-status role="status"></div></section>
${!data.period ? empty : member ? `<section class="admin-card">${attendanceStatCards(data)}${pending}${attendanceBasis()}</section><section class="admin-card"><h2>${t('training.history')}</h2><div id="attendance-stats-history"></div></section>`
    : `<section class="admin-card"><p>${t('training.held_confirmed_practice_days', { held: data.days.held })}${data.days.cancelled ? '　' + t('training.cancelled_cancelled_not_counted', { cancelled: data.days.cancelled }) : ''}</p>${pending}${attendanceBasis()}
<div class="admin-form form-pair"><label>${t('common.search_by_number_nickname')}<input id="attendance-stats-query" type="search" value="${esc(attendanceStatsView.search)}" autocomplete="off"></label><label>${t('common.order')}<select id="attendance-stats-sort">${Object.entries(attendanceSorts).map(([key, label]) => `<option value="${key}" ${attendanceStatsView.sort === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
<label class="check"><input type="checkbox" id="attendance-stats-active" ${attendanceStatsView.active ? 'checked' : ''}>${t('training.active_members_only')}</label></div><div id="attendance-stats-list"></div></section>`}`;
  renderAttendanceStatsList();
  renderAttendanceStatsHistory();
}

function renderAttendanceStatsList() {
  const target = document.querySelector('#attendance-stats-list');
  if (!target) return;
  const { data, search, sort, active } = attendanceStatsView;
  const query = search.trim().toLowerCase();
  const members = sortAttendanceMembers(data.members.filter(member => (!active || member.active) && attendanceMatch(member, query)), sort);
  const { items, page, pages, total } = paginateMembers(members, attendanceStatsView.page);
  attendanceStatsView.page = page;
  const rate = (label, value) => `<span class="attendance-cell"><small>${label}</small><strong>${attendancePercent(value)}</strong><small>${t('training.count_days_day', { count: value.count, days: value.days })}</small></span>`;
  target.innerHTML = `<p>${t('common.count_person', { count: total })}</p><ul class="attendance-table">${items.map(member => `<li><button type="button" class="subtle attendance-member-link" data-action="attendance-stats-member" data-id="${esc(member.member_id)}">${attendanceName(member)}${member.active ? '' : ' <span class="admin-tag">' + t('common.inactive') + '</span>'}</button>
${rate(t('training.finalized_short'), member.season_rate)}${rate(t('training.expected_2'), member.expected_rate)}<span class="attendance-cell attendance-notes"><small>${t('training.no_show_no_show_excused_excused', { no_show: member.no_show, excused: member.excused })}${member.extra ? t('training.walk_in_extra', { extra: member.extra }) : ''}</small></span></li>`).join('')}</ul>${adminPageControls('attendance-stats-page', 'members', page, pages)}`;
}

function renderAttendanceStatsHistory() {
  const target = document.querySelector('#attendance-stats-history');
  if (!target) return;
  const { items, page, pages } = paginateMembers(attendanceStatsView.data.history, attendanceStatsView.historyPage);
  attendanceStatsView.historyPage = page;
  target.innerHTML = attendanceHistory(items) + adminPageControls('attendance-stats-page', 'history', page, pages);
}

async function attendanceStatsClick(action, id, button) {
  if (action === 'attendance-stats-page') {
    const page = Number(button.dataset.page);
    const history = button.dataset.group === 'history';
    if (history) { attendanceStatsView.historyPage = page; renderAttendanceStatsHistory(); }
    else { attendanceStatsView.page = page; renderAttendanceStatsList(); }
    document.querySelector(history ? '#attendance-stats-history' : '#attendance-stats-list')?.scrollIntoView({ block: 'start' });
    return;
  }
  if (action === 'attendance-stats-open') { trainingState.stats = true; await showAttendanceStats(attendanceStatsView.query, null); }
  else if (action === 'attendance-stats-member') { attendanceStatsView.historyPage = 1; await showAttendanceStats(attendanceStatsView.query, id); document.querySelector('#panel').scrollIntoView({ block: 'start' }); }
  else if (attendanceStatsView.member) await showAttendanceStats(attendanceStatsView.query, null);
  else { trainingState.stats = false; await showTraining(); }
}

// 期間表單沒有 data-form，由 admin-router 的 submit／change 轉到這裡。
async function attendanceStatsPeriod(form) {
  const status = document.querySelector('[data-attendance-status]');
  inlineStatus(status);
  try { const query = attendancePeriodQuery(form); attendanceStatsView.page = attendanceStatsView.historyPage = 1; await showAttendanceStats(query); }
  catch (error) { if (error.status === 401) throw error; inlineStatus(status, error.message, 'error'); }
}
function attendanceStatsInput(target) {
  if (target.id === 'attendance-stats-query') { attendanceStatsView.search = target.value; attendanceStatsView.page = 1; renderAttendanceStatsList(); }
}
async function attendanceStatsChange(target) {
  if (target.id === 'attendance-stats-sort') { attendanceStatsView.sort = target.value; attendanceStatsView.page = 1; renderAttendanceStatsList(); }
  if (target.id === 'attendance-stats-active') { attendanceStatsView.active = target.checked; attendanceStatsView.page = 1; renderAttendanceStatsList(); }
  const form = target.closest?.('[data-attendance-period]');
  if (form && target.name === 'mode' && attendancePeriodChange(form)) await attendanceStatsPeriod(form);
}
