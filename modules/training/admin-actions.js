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
      message(id ? '賽季設定已儲存；已建立的練習日沒有變動。' : '草稿已建立，請接著加入練習日期。');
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
      message('已建立 ' + dates.length + ' 個練習日。' + (trainingState.season.season.status === 'draft' ? '確認後請按「啟用並開放填寫」。' : ''));
      break;
    }
    case 'training-change': {
      const items = trainingState.season.days.filter(day => trainingState.picked.has(day.id)).map(day => ({ id: day.id, version: day.version }));
      const change = { rule: { deadline: 'rule' }, deadline: { deadline: data.moment }, 'opens-now': { opens: 'now', mode: 'auto' }, opens: { opens: data.moment, mode: 'auto' }, close: { mode: 'closed' }, auto: { mode: 'auto' },
        cancel: { status: 'cancelled' }, restore: { status: 'scheduled' }, venue: { venue: data.text }, notes: { notes: data.text }, 'remind-on': { auto_notify: true }, 'remind-off': { auto_notify: false } }[data.kind];
      const { changes, skipped } = await api(trainingSeasonPath('/days'), 'PATCH', { items, change, preview: true });
      const skip = skipped.length ? '\n\n略過 ' + skipped.length + ' 日：' + skipped.map(day => dateText(day.date) + trainingSkips[day.reason]).join('、') : '';
      if (!changes.length) { message('沒有可變更的日期。' + skip.trim(), true, statusIn(form)); break; }
      const timing = ['rule', 'deadline'].includes(data.kind);
      const done = changes.filter(day => day.finalized);
      const affects = done.length && ['cancel', 'restore'].includes(data.kind);
      if (!confirm((affects ? '注意：' + done.map(day => dateText(day.date)).join('、') + '已完成出席紀錄，' + (data.kind === 'cancel' ? '取消後不再列入出席統計（紀錄會保留）。' : '恢復後會重新列入出席統計。') + '\n\n' : '') + '「' + trainingChanges[data.kind] + '」將變更 ' + changes.length + ' 日：\n' + changes.map(day => dateText(day.date) + (timing ? ' ' + momentText(day.before) + ' → ' + momentText(day.after) : '') + (day.state === 'expired' ? '（變更後為已截止）' : '')).join('\n') + skip + (data.notify && !data.kind.startsWith('remind') ? '\n\n會通知相關隊員。' : ''))) break;
      const result = await api(trainingSeasonPath('/days'), 'PATCH', { items, change, notify: Boolean(data.notify), ...(affects ? { confirm_finalized: true } : {}) });
      trainingState.season = result;
      trainingState.picked = new Set();
      renderTrainingSeason();
      message('已變更 ' + result.changed + ' 日。');
      break;
    }
    case 'training-intention': {
      const member = trainingState.day.members.find(item => item.member_id === id);
      const detail = await api('/admin/training/days/' + trainingState.day.day.id + '/intentions', 'PUT', { member_id: id, response: data.response || null, note: data.note, version: member.version });
      trainingState.editing = null;
      await showTrainingDay(null, detail);
      message('已代填「' + (member.nickname || member.name) + '」的意願。');
      break;
    }
    case 'training-exception':
      trainingState.editing = null;
      await showTrainingDay(null, await api('/admin/training/days/' + trainingState.day.day.id + '/exceptions', 'PUT', { member_id: id, expires_at: data.expires_at }));
      message('已限時開放，並通知本人。');
      break;
  }
}

async function trainingAdminClick(action, id, button) {
  const { season } = trainingState.season ?? {};
  switch (action) {
    case 'training-open': Object.assign(trainingState, { plan: null, picked: new Set() }); await showTrainingSeason(id); break;
    case 'training-back': resetTrainingView(); await showTraining(); break;
    case 'training-status': {
      const notify = Boolean(button.closest('section').querySelector('input[name="notify"]')?.checked);
      const text = id === 'closed' ? '結束後隊員不能再填寫，紀錄會保留。確定結束？' : '啟用後，全體啟用中的隊員都能看到並填寫這個賽季的練習日。' + (notify ? '會發送站內通知給全體已註冊隊員。' : '不會發送通知。') + '確定？';
      if (!confirm(text)) break;
      trainingState.season = await api(trainingSeasonPath('/status'), 'POST', { status: id, version: season.version, notify });
      renderTrainingSeason();
      message(id === 'closed' ? '賽季已結束。' : '賽季已啟用。');
      break;
    }
    case 'training-season-delete':
      if (!confirm('確定刪除「' + season.name + '」？')) break;
      await api(trainingSeasonPath(), 'DELETE', { version: season.version });
      resetTrainingView();
      await showTraining();
      message('賽季已刪除。');
      break;
    case 'training-pick':
      trainingState.picked = new Set(id === 'future' ? trainingState.season.days.filter(day => day.practice_date >= trainingState.season.today).map(day => day.id) : []);
      for (const box of document.querySelectorAll('[data-training-row]')) box.checked = trainingState.picked.has(box.dataset.trainingRow);
      document.querySelector('[data-training-picked]').textContent = trainingState.picked.size;
      break;
    case 'training-day': Object.assign(trainingState, { filter: 'all', query: '', editing: null }); await showTrainingDay(id); break;
    case 'training-day-back': trainingState.day = null; await showTraining(); break;
    case 'training-day-delete':
      if (!confirm('確定刪除這個練習日？')) break;
      await api('/admin/training/days/' + trainingState.day.day.id, 'DELETE', { version: trainingState.day.day.version });
      trainingState.day = null;
      await showTraining();
      message('練習日已刪除。');
      break;
    case 'training-edit': trainingState.editing = id; renderTrainingMembers(); break;
    case 'training-exception-revoke':
      trainingState.editing = null;
      await showTrainingDay(null, await api('/admin/training/days/' + trainingState.day.day.id + '/exceptions', 'DELETE', { member_id: id }));
      message('已撤銷個別開放。');
      break;
  }
}
