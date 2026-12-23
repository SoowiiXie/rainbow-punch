async function activitiesAdminSubmit(form, data, id) {
  if (form.dataset.form === 'activity-fees') {
    if (!data.mode) { message('請選擇收費方式。', true); return; }
    const options = data.mode === 'priced' ? [...form.querySelectorAll('[data-fee-option]')].map(row => ({ id: row.dataset.id || undefined, name: row.querySelector('[data-fee-name]').value, amount: row.querySelector('[data-fee-amount]').value === '' ? null : Number(row.querySelector('[data-fee-amount]').value) })) : undefined;
    await showActivity(null, await api('/admin/activities/' + activityState.detail.activity.id + '/fees', 'PUT', { mode: data.mode, options, version: Number(form.dataset.version) }));
    message('收費方式已儲存。');
    return;
  }
  if (form.dataset.form === 'activity-charges') {
    const { activity: item } = activityState.detail;
    const members = new FormData(form).getAll('member_ids');
    const option = item.fee.options.find(entry => entry.id === data.fee_option_id);
    if (!members.length) { message('請勾選要計費的隊員。', true); return; }
    if (!confirm('為 ' + members.length + ' 位隊員各建立應收 ' + activityMoney(option.amount) + '（' + option.name + '）？')) return;
    await showActivity(null, await api('/admin/activities/' + item.id + '/charges', 'POST', { member_ids: members, fee_option_id: option.id, version: item.fee.version }));
    message('已建立 ' + members.length + ' 筆應收。');
    return;
  }
  const { notify, auto_notify: automatic, race_id: raceId, ...fields } = data;
  const payload = { ...fields, ...(fields.kind === 'race' && raceId ? { race_id: raceId } : {}), ...(id ? { version: Number(form.dataset.version), notify: Boolean(notify), ...(form.elements.auto_notify ? { auto_notify: Boolean(automatic) } : {}) } : {}) };
  if (payload.race_id && !confirm('連結既有賽事後不能解除，原名單會成為已報名。確定建立？')) return;
  await showActivity(null, await api('/admin/activities' + (id ? '/' + id : ''), id ? 'PATCH' : 'POST', payload));
  message(id ? '活動已更新。' : '草稿已建立，確認內容後請按「發布」。');
}

async function activitiesAdminClick(action, id, button) {
  const { activity: item, members } = activityState.detail ?? {};
  const path = '/admin/activities/' + item?.id;
  switch (action) {
    case 'activity-fee-add': button.closest('form').querySelector('[data-activity-fee-list]').insertAdjacentHTML('beforeend', activityFeeRow()); break;
    case 'activity-fee-remove': button.closest('[data-fee-option]').remove(); break;
    case 'activity-open': Object.assign(activityState, { query: '', filter: 'joined' }); await showActivity(id); break;
    case 'activity-back': resetActivityView(); await showActivities(); break;
    case 'activity-status': {
      const notify = Boolean(button.closest('section').querySelector('input[name="notify"]')?.checked);
      const audience = item.status === 'draft' ? '全體已註冊隊員' : '已報名的隊員';
      const text = { draft: '發布後全體隊員都看得到。', published: '取消後不能再報名或修改名單，紀錄會保留。', cancelled: '恢復後可依原期限報名。' }[item.status];
      if (!confirm(text + (notify ? '會通知' + audience + '。' : '不會發送通知。') + '確定？')) break;
      await showActivity(null, await api(path + '/status', 'POST', { status: id, version: item.version, notify }));
      message(id === 'cancelled' ? '活動已取消。' : '活動已發布。');
      break;
    }
    case 'activity-delete':
      if (!confirm('確定刪除這個草稿？' + (item.race_id ? '賽事本身會保留在賽事管理。' : ''))) break;
      await api(path, 'DELETE', { version: item.version });
      resetActivityView();
      await showActivities();
      message('草稿已刪除。');
      break;
    case 'activity-cover-delete':
      if (!confirm('確定移除封面？')) break;
      await showActivity(null, await api(path + '/cover', 'DELETE'));
      message('封面已移除。');
      break;
    case 'activity-join':
    case 'activity-decline': {
      const member = members.find(entry => entry.member_id === id);
      const joining = action === 'activity-join';
      const picker = document.querySelector('#activity-join-fee');
      if (joining && picker && !picker.value) { message('請先在名單上方選擇收費方案。', true); picker.focus(); break; }
      const option = joining && item.fee?.mode === 'priced' ? item.fee.options.find(entry => entry.id === picker?.value) ?? item.fee.options[0] : null;
      if (!confirm((joining ? '代為報名「' : '取消報名「') + (member.nickname || member.name) + '」？會通知本人。' + (option ? '會建立應收 ' + activityMoney(option.amount) + '（' + option.name + '）。' : !joining && member.fee_amount ? '未繳的費用會取消，已登記的保留給財務處理。' : '') + (!joining && item.race_id ? '這位隊員也會移出賽事名單。' : ''))) break;
      await showActivity(null, await api(path + '/registrations', 'PUT', { member_id: id, status: joining ? 'joined' : 'declined', version: member.version, ...(option ? { fee_option_id: option.id } : {}) }));
      message('報名名單已更新。');
      break;
    }
  }
}
