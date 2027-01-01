// 自動通知設定（超管）：停用、測試、正式啟用。實際規則在 modules/notifications/schedule.js。
const scheduleLabels = { off: t('common.inactive_2'), test: t('notifications.test_only_notify_me'), on: t('notifications.on_notify_eligible_members') };
const scheduleTypes = { 'practice.opening': t('notifications.practice_answers_opening'), 'practice.closing': t('notifications.practice_answers_closing_soon'), 'activity.opening': t('notifications.activity_race_registration_opening'), 'activity.closing': t('notifications.activity_race_registration_closing_soon') };

function scheduleSentSummary(sent) {
  if (!sent) return '';
  const items = sent.items.map(item => {
    const summary = item.summary;
    const type = summary?.purchase ? (item.type === 'activity.opening' ? t('notifications.schedule_purchase_opening') : t('notifications.schedule_purchase_closing')) : scheduleTypes[item.type] ?? item.type;
    const names = summary?.name ? '<strong>' + esc(summary.name) + '</strong>' : '';
    const dates = summary?.practice_dates?.length ? '<span class="admin-fold-meta">' + summary.practice_dates.map(date => esc(dateText(date))).join(punct.list) + '</span>' : '';
    const count = item.test_expected !== undefined ? t('notifications.schedule_test_count', { count: item.count, expected: item.test_expected }) : t('notifications.schedule_count', { count: item.count });
    return `<li>${names}${dates}<div${names ? ' class="admin-fold-meta"' : ''}>${esc(type)}${punct.pipe}${count}</div></li>`;
  }).join('');
  return `<ul class="admin-list schedule-sent-list">${items}</ul>${sent.items.some(item => !item.summary?.name) ? '<small>' + t('notifications.schedule_legacy_summary') + '</small>' : ''}`;
}

function scheduleRunTimes(run) {
  return `<dl class="schedule-run-times"><dt>${t('notifications.last_record')}</dt><dd>${momentText(run.checked_at)}<small>${t('notifications.schedule_heartbeat_hint')}</small></dd><dt>${t('notifications.last_sent')}</dt><dd>${run.sent ? momentText(run.sent.at) : t('notifications.nothing_sent_yet')}</dd></dl>`;
}

async function showSchedule(updated) {
  const panel = document.querySelector('#panel');
  const state = updated ?? await api('/admin/schedule');
  if (!panel.isConnected || session.tab !== 'schedule') return;
  const { mode, since, version, last_run: run } = state;
  const sent = run?.sent;
  panel.innerHTML = `<section class="admin-card">
<div class="section-head"><h2>${t('notifications.status')}</h2><span class="admin-tag" ${mode === 'on' ? 'data-tone="success"' : mode === 'test' ? 'data-tone="warning"' : ''}>${scheduleLabels[mode]}</span></div>
${mode === 'off' ? '<p>' + t('notifications.off_right_now_so_nothing_being') + '</p>' : `<p>${t('notifications.current_mode_started_since', { since: momentText(since) })}</p>`}
${run ? `<div class="schedule-run">${scheduleRunTimes(run)}${scheduleSentSummary(sent)}</div>${run.failed ? `<p class="dispatch-warning">${t('notifications.at_sources_source_couldnt_read_will', { at: momentText(run.failed.at), sources: run.failed.sources })}</p>` : ''}` : '<p>' + t('notifications.no_runs_recorded_yet_first_appears') + '</p>'}</section>
<section class="admin-card">
<form class="admin-form" data-form="schedule" data-version="${version}"><label>${t('notifications.mode')}<select name="mode">${Object.entries(scheduleLabels).map(([key, label]) => `<option value="${key}" ${key === mode ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
<small>${t('notifications.test_notifies_no_one_else_message')}</small>
<div class="admin-actions"><button>${t('common.save_settings')}</button></div></form>
<p class="schedule-rule"><small>${t('notifications.checks_every_every_minutes_minute_notifies_when', { every_minutes: state.every_minutes, reminder_hours: state.reminder_hours })}</small></p></section>`;
}

async function scheduleAdminSubmit(form, data) {
  if (data.mode === 'on' && !confirm(t('notifications.once_on_eligible_members_notified_automatically'))) return;
  await showSchedule(await api('/admin/schedule', 'PUT', { mode: data.mode, version: Number(form.dataset.version) }));
  message({ off: t('notifications.automatic_notifications_off'), test: t('notifications.automatic_notifications_in_test_mode'), on: t('notifications.automatic_notifications_on') }[data.mode]);
}
