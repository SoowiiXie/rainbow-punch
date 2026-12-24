// 出席統計的共用畫面片段：本人頁與後台都載入。用 function 宣告，兩支腳本同時載入也不會重複宣告。
function attendanceEsc(value) { return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]); }
function attendancePercent(rate) { return rate.percent === null ? '—' : rate.percent + '%'; }
function attendanceDateText(date) { return i18nDate(date); }

// 選擇期間：單一賽季直接套用；多個賽季與自訂日期按「查看」。
function attendancePeriodForm({ seasons, period }) {
  const many = (period?.season_ids.length ?? 0) > 1;
  const mode = !period ? '' : period.from ? 'range' : many ? 'many' : period.season_ids[0];
  const pick = (value, text) => `<option value="${attendanceEsc(value)}" ${mode === value ? 'selected' : ''}>${attendanceEsc(text)}</option>`;
  return `<form class="admin-form attendance-period" data-attendance-period><label>${t('training.period')}<select name="mode">${period ? '' : pick('', t('common.select'))}${seasons.map(season => pick(season.id, season.name)).join('')}${seasons.length > 1 ? pick('many', t('training.combine_seasons')) : ''}${pick('range', t('training.custom_dates'))}</select></label>
<fieldset data-attendance-mode="many" ${mode === 'many' ? '' : 'hidden'}><legend>${t('training.seasons_combine')}</legend>${seasons.map(season => `<label class="check"><input type="checkbox" name="season" value="${attendanceEsc(season.id)}" ${period?.season_ids.includes(season.id) ? 'checked' : ''}>${attendanceEsc(season.name)}</label>`).join('')}</fieldset>
<div class="form-grid" data-attendance-mode="range" ${mode === 'range' ? '' : 'hidden'}><label>${t('common.start_date')}<input type="date" name="from" value="${attendanceEsc(period?.from)}"></label><label>${t('common.end_date')}<input type="date" name="to" value="${attendanceEsc(period?.to)}"></label></div>
<div class="admin-actions" data-attendance-apply ${['many', 'range'].includes(mode) ? '' : 'hidden'}><button>${t('training.view')}</button></div></form>`;
}

// 表單 → 查詢字串；內容不完整時丟出說明。
function attendancePeriodQuery(form) {
  const data = new FormData(form);
  const mode = data.get('mode');
  const query = new URLSearchParams();
  if (mode === 'range') {
    if (!data.get('from') || !data.get('to')) throw new Error(t('training.enter_start_end_date'));
    query.set('from', data.get('from'));
    query.set('to', data.get('to'));
  } else if (mode === 'many') {
    for (const id of data.getAll('season')) query.append('season', id);
    if (![...query].length) throw new Error(t('training.tick_at_least_one_season'));
  } else if (mode) query.set('season', mode);
  return query.toString();
}
// 切換期間類型；回傳 true 代表選了單一賽季，可直接查詢。
function attendancePeriodChange(form) {
  const mode = form.elements.mode.value;
  for (const element of form.querySelectorAll('[data-attendance-mode]')) element.hidden = element.dataset.attendanceMode !== mode;
  form.querySelector('[data-attendance-apply]').hidden = !['many', 'range'].includes(mode);
  return Boolean(mode) && !['many', 'range'].includes(mode);
}

// rates 為 false 時只列天數，不列百分比。
function attendanceStatCards({ stats, days }, { rates = true } = {}) {
  const { season_rate: season, expected_rate: expected } = stats;
  const card = (title, rate, detail, empty) => `<div class="attendance-rate"><h3>${title}</h3><strong>${attendancePercent(rate)}</strong><p>${rate.days ? detail : empty}</p></div>`;
  return `${rates ? `<div class="attendance-rates">${card(t('training.season_attendance'), season, `${t('training.came_count_days_confirmed_day', { count: season.count, days: season.days })}`, t('training.no_confirmed_practice_in_period_yet'))}${card(t('training.expected_attendance'), expected, `${t('training.came_count_days_expected_day', { count: expected.count, days: expected.days })}`, t('training.no_expected_days_in_period'))}</div>` : ''}
<dl class="attendance-counts">${[[t('training.present'), t('training.present_day', { present: stats.present }) + (stats.extra ? t('training.incl_extra_walk_in', { extra: stats.extra }) : '')], [t('training.expected'), t('training.expected_day', { expected: stats.expected })], [t('training.expected_no_show'), t('training.no_show_day', { no_show: stats.no_show })], [t('training.excused'), t('training.excused_day', { excused: stats.excused })], [t('training.practices_not_confirmed_yet'), t('training.pending_day', { pending: days.pending })]].map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
}

function attendanceBasis() {
  return `<details class="attendance-basis"><summary>${t('training.how_its_calculated_provisional')}</summary><ul><li>${t('training.season_attendance_days_attended_practice_days')}</li><li>${t('training.expected_attendance_expected_days_attended_expec')}</li>
<li>${t('training.each_day_counts_once_even_with')}</li><li>${t('training.hasnt_been_decided_when_new_members')}</li></ul></details>`;
}

function attendanceHistory(history) {
  const look = day => {
    if (day.cancelled) return ['none', t('common.practice_cancelled')];
    if (!day.confirmed) return ['none', t('training.not_confirmed')];
    if (!day.status) return ['none', t('common.not_assigned_2')];
    return { present: ['yes', day.expected ? t('training.present') : t('training.walk_in')], no_show: ['no', t('training.no_show')], excused: ['maybe', t('training.excused')], not_expected: ['none', t('training.not_expected')] }[day.status];
  };
  return history.length ? `<ul class="admin-list attendance-history">${history.map(day => { const [tone, text] = look(day); return `<li><strong>${attendanceDateText(day.practice_date)}</strong> <span class="training-chip" data-response="${tone}">${text}</span>${day.corrected ? ' <span class="admin-tag">' + t('training.corrected_2') + '</span>' : ''}<p><small>${[day.practice_date.slice(0, 4), day.season_name, day.venue].filter(Boolean).map(attendanceEsc).join(' · ')}</small></p></li>`; }).join('')}</ul>` : '<p>' + t('training.no_practices_have_been_held_in') + '</p>';
}
