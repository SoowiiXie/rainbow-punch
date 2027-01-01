const trainingDateList = text => text.split(/[\s,，、]+/).filter(Boolean);
const trainingSeasonPath = (suffix = '') => '/admin/training/seasons/' + trainingState.season.season.id + suffix;

async function trainingAdminSubmit(form, data, id) {
  const values = name => new FormData(form).getAll(name);
  switch (form.dataset.form) {
    case 'training-season': {
      const payload = { name: data.name, start_date: data.start_date, end_date: data.end_date, default_open_at: data.default_open_at || null, notes: data.notes,
        deadline_rule: data.mode === 'weekly' ? { mode: 'weekly', weekday: Number(data.weekday), time: data.time } : { mode: 'days_before', days: Number(data.days), time: data.time } };
      trainingState.season = id ? await api(trainingSeasonPath(), 'PATCH', { ...payload, version: Number(form.dataset.version) }) : await api('/admin/training/seasons', 'POST', payload);
      trainingState.plan = null;
      renderTrainingSeason();
      message(id ? t('training.season_settings_saved_existing_practice_days') : t('training.season_created_next_add_practice_dates'));
      break;
    }
    case 'training-plan':
      trainingState.plan = await api(trainingSeasonPath('/preview'), 'POST', { weekdays: values('weekdays').map(Number), add: trainingDateList(data.add), skip: trainingDateList(data.skip) });
      renderTrainingSeason();
      document.querySelector('form[data-form="training-create"]')?.scrollIntoView({ block: 'start' });
      break;
    case 'training-create': {
      const dates = values('dates');
      trainingState.season = await api(trainingSeasonPath('/days'), 'POST', { version: trainingState.plan.version, dates, venue: data.venue, notify: Boolean(data.notify) });
      trainingState.plan = null;
      renderTrainingSeason();
      message(t('training.created_count_practice_day', { count: dates.length }));
      break;
    }
    case 'training-change': {
      const items = trainingState.season.days.filter(day => trainingState.picked.has(day.id)).map(day => ({ id: day.id, version: day.version }));
      const change = { rule: { deadline: 'rule' }, deadline: { deadline: data.moment }, 'opens-now': { opens: 'now', mode: 'auto' }, opens: { opens: data.moment, mode: 'auto' }, close: { mode: 'closed' }, auto: { mode: 'auto' },
        cancel: { status: 'cancelled' }, restore: { status: 'scheduled' }, venue: { venue: data.venue }, notes: { notes: data.text }, 'remind-on': { auto_notify: true }, 'remind-off': { auto_notify: false } }[data.kind];
      const { changes, skipped } = await api(trainingSeasonPath('/days'), 'PATCH', { items, change, preview: true });
      const skip = skipped.length ? '\n\n' + t('training.skipped_count_day_skipped', { count: skipped.length, skipped: skipped.map(day => dateText(day.date) + trainingSkips[day.reason]).join(punct.list) }) : '';
      if (!changes.length) { message(t('training.no_dates_can_changed_trim', { trim: skip.trim() }), true, statusIn(form)); break; }
      const timing = ['rule', 'deadline'].includes(data.kind);
      const done = changes.filter(day => day.finalized);
      const affects = done.length && ['cancel', 'restore'].includes(data.kind);
      if (!confirm((affects ? (data.kind === 'cancel' ? t('training.note_attendance_for_dates_final_after', { dates: done.map(day => dateText(day.date)) }) : t('training.note_attendance_for_dates_final_after_2', { dates: done.map(day => dateText(day.date)) })) + '\n\n' : '') + t('training.training_changes_will_change_count_day_changessk', { training_changes: trainingChanges[data.kind], count: changes.length, changes: changes.map(day => dateText(day.date) + (timing ? ' ' + momentText(day.before) + ' → ' + momentText(day.after) : '') + (day.state === 'expired' ? t('training.will_closed_after_change') : '')).join('\n'), skip }) + (data.notify && !data.kind.startsWith('remind') ? '\n\n' + t('training.members_concerned_will_notified') : ''))) break;
      const result = await api(trainingSeasonPath('/days'), 'PATCH', { items, change, notify: Boolean(data.notify), ...(affects ? { confirm_finalized: true } : {}) });
      trainingState.season = result;
      trainingState.picked = new Set();
      renderTrainingSeason();
      message(t('training.changed_changed_day', { changed: result.changed }));
      break;
    }
    case 'training-intention': {
      const member = trainingState.day.members.find(item => item.member_id === id);
      const detail = await api('/admin/training/days/' + trainingState.day.day.id + '/intentions', 'PUT', { member_id: id, response: data.response || null, note: data.note, version: member.version });
      trainingState.editing = null;
      await showTrainingDay(null, detail);
      message(t('training.entered_answer_for_nickname', { nickname: member.nickname || member.name }));
      break;
    }
    case 'training-exception':
      trainingState.editing = null;
      await showTrainingDay(null, await api('/admin/training/days/' + trainingState.day.day.id + '/exceptions', 'PUT', { member_id: id, expires_at: data.expires_at }));
      message(t('training.extended_member_was_notified'));
      break;
  }
}

async function trainingAdminClick(action, id, button) {
  const { season } = trainingState.season ?? {};
  switch (action) {
    case 'training-open': Object.assign(trainingState, { plan: null, picked: new Set(), dayPages: {} }); await showTrainingSeason(id); break;
    case 'training-back': resetTrainingView(); trainingState.list = true; await showTraining(); break;
    case 'training-status': {
      const notify = Boolean(button.closest('section').querySelector('input[name="notify"]')?.checked);
      const text = id === 'closed' ? t('training.once_ended_members_cant_answer_any') : t('training.once_active_every_active_member_can') + (notify ? t('training.all_registered_members_will_get_in') : t('common.no_notification_will_sent')) + t('training.activate_now');
      if (!confirm(text)) break;
      trainingState.season = await api(trainingSeasonPath('/status'), 'POST', { status: id, version: season.version, notify });
      renderTrainingSeason();
      message(id === 'closed' ? t('training.season_ended') : t('training.season_now_active'));
      break;
    }
    case 'training-season-delete':
      if (!confirm(t('training.delete_name', { name: season.name }))) break;
      await api(trainingSeasonPath(), 'DELETE', { version: season.version });
      resetTrainingView();
      await showTraining();
      message(t('training.season_deleted'));
      break;
    case 'training-pick':
      trainingState.picked = new Set(id === 'future' ? trainingState.season.days.filter(day => day.practice_date >= trainingState.season.today).map(day => day.id) : []);
      for (const box of document.querySelectorAll('[data-training-row]')) box.checked = trainingState.picked.has(box.dataset.trainingRow);
      updateTrainingPicked();
      break;
    case 'training-day-page':
      trainingState.dayPages[button.dataset.group] = Number(button.dataset.page);
      adminFoldState.set('training:days:' + button.dataset.group, true);
      renderTrainingDayGroups();
      break;
    case 'training-member-page':
      trainingState.memberPage = Number(button.dataset.page);
      trainingState.editing = null;
      renderTrainingMembers();
      break;
    case 'training-day': Object.assign(trainingState, { filter: 'all', query: '', editing: null, memberPage: 1 }); await showTrainingDay(id); break;
    case 'training-day-back': trainingState.day = null; await showTraining(); break;
    case 'training-day-delete':
      if (!confirm(t('training.delete_practice_day_2'))) break;
      await api('/admin/training/days/' + trainingState.day.day.id, 'DELETE', { version: trainingState.day.day.version });
      trainingState.day = null;
      await showTraining();
      message(t('training.practice_day_deleted'));
      break;
    case 'training-edit': trainingState.editing = trainingState.editing === id ? null : id; renderTrainingMembers(); break;
    case 'training-exception-revoke':
      trainingState.editing = null;
      await showTrainingDay(null, await api('/admin/training/days/' + trainingState.day.day.id + '/exceptions', 'DELETE', { member_id: id }));
      message(t('training.extension_withdrawn'));
      break;
  }
}
