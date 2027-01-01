async function activitiesAdminSubmit(form, data, id) {
  if (form.dataset.form === 'activity-fees') {
    if (!data.mode) { message(t('common.choose_how_charge'), true); return; }
    const options = data.mode === 'priced' ? [...form.querySelectorAll('[data-fee-option]')].map(row => ({ id: row.dataset.id || undefined, name: row.querySelector('[data-fee-name]').value, amount: row.querySelector('[data-fee-amount]').value === '' ? null : Number(row.querySelector('[data-fee-amount]').value) })) : undefined;
    await showActivity(null, await api('/admin/activities/' + activityState.detail.activity.id + '/fees', 'PUT', { mode: data.mode, options, version: Number(form.dataset.version) }));
    message(t('activities.fee_settings_saved'));
    return;
  }
  if (form.dataset.form === 'activity-items') {
    await showActivity(null, await api('/admin/activities/' + activityState.detail.activity.id + '/fees', 'PUT', { items: readOrderItems(form), version: Number(form.dataset.version) }));
    message(t('activities.order_items_saved'));
    return;
  }
  if (form.dataset.form === 'activity-charges') {
    const { activity: item } = activityState.detail;
    const members = new FormData(form).getAll('member_ids');
    const option = item.fee.options.find(entry => entry.id === data.fee_option_id);
    if (!members.length) { message(t('activities.tick_members_charge'), true); return; }
    if (!confirm(t('activities.create_charge_amount_name_for_each', { count: members.length, amount: activityMoney(option.amount), name: option.name }))) return;
    await showActivity(null, await api('/admin/activities/' + item.id + '/charges', 'POST', { member_ids: members, fee_option_id: option.id, version: item.fee.version }));
    message(t('activities.created_count_charge', { count: members.length }));
    return;
  }
  const { notify, auto_notify: automatic, race_id: raceId, translate, ...fields } = data;
  // 採買是一般活動的一種，只有截止時間。
  if (fields.kind === 'order' || activityState.detail?.activity.collect && id) {
    for (const key of ['start_date', 'start_time', 'end_date', 'end_time', 'venue']) delete fields[key];
    if (fields.kind) Object.assign(fields, { kind: 'general', collect: 'order' });
  }
  const payload = { ...fields, ...(fields.kind === 'race' && raceId ? { race_id: raceId } : {}), ...(id ? { version: Number(form.dataset.version), notify: Boolean(notify), ...(form.elements.auto_notify ? { auto_notify: Boolean(automatic) } : {}) } : {}) };
  if (payload.race_id && !confirm(t('activities.once_linked_existing_race_cant_undone'))) return;
  await showActivity(null, await api('/admin/activities' + (id ? '/' + id : ''), id ? 'PATCH' : 'POST', payload));
  if (!id) globalThis.scrollTo?.(0, 0); // 草稿建好後從最上面看起，「發布」就在那裡
  message((id ? t('activities.activity_updated') : t('activities.draft_created_check_then_press_publish')) + (translate ? t('translation.translating_now') : ''));
  if (translate) void generateTranslations('activity', activityState.detail.activity.id);
}

async function activitiesAdminClick(action, id, button) {
  const { activity: item, members } = activityState.detail ?? {};
  const path = '/admin/activities/' + item?.id;
  switch (action) {
    case 'activity-fee-add': button.closest('form').querySelector('[data-activity-fee-list]').insertAdjacentHTML('beforeend', activityFeeRow()); break;
    case 'activity-fee-remove': button.closest('[data-fee-option]').remove(); break;
    case 'activity-roster-page': activityState.rosterPage = Number(button.dataset.page); filterActivityRosterPage(); break;
    case 'activity-open': Object.assign(activityState, { query: '', filter: 'joined', order: null, rosterPage: 1 }); await showActivity(id); document.querySelector('#panel')?.scrollIntoView({ block: 'start' }); break; // 從長清單點進來時，回到這個活動的最上面。
    case 'activity-back': resetActivityView(); await showActivities(); break;
    case 'activity-status': {
      const notify = Boolean(button.closest('section').querySelector('input[name="notify"]')?.checked);
      const audience = item.status === 'draft' ? t('activities.all_registered_members') : t('activities.members_who_registered_for');
      const text = { draft: item.collect ? t('activities.order_publish_note') : t('activities.everyone_on_team_will_see_once'), published: item.collect ? t('activities.order_cancel_note') : t('activities.once_cancelled_no_one_can_register'), cancelled: t('activities.after_restoring_registration_follows_original_de') }[item.status];
      if (!confirm((text + (notify ? t('activities.will_notify_audience', { audience }) : t('common.no_notification_will_sent'))) + t('activities.continue'))) break;
      await showActivity(null, await api(path + '/status', 'POST', { status: id, version: item.version, notify }));
      message(id === 'cancelled' ? t('activities.activity_was_cancelled') : t('activities.activity_published'));
      break;
    }
    case 'activity-delete':
      if (!confirm(t('activities.delete_draft') + (item.race_id ? t('activities.race_itself_stays_under_races') : ''))) break;
      await api(path, 'DELETE', { version: item.version });
      resetActivityView();
      await showActivities();
      message(t('activities.draft_deleted'));
      break;
    case 'activity-cover-delete':
      if (!confirm(t('activities.remove_cover_2'))) break;
      await showActivity(null, await api(path + '/cover', 'DELETE'));
      message(t('activities.cover_removed'));
      break;
    case 'order-item-add': button.closest('form').querySelector('[data-order-items]').insertAdjacentHTML('beforeend', orderItemRow()); button.closest('form').querySelector('[data-order-edit]:last-child input').focus(); break;
    case 'order-item-remove': button.closest('[data-order-edit]').remove(); break;
    case 'order-size-add': addOrderSizes(button.closest('[data-order-edit]')); break;
    case 'order-size-remove': button.closest('li').remove(); break;
    case 'order-everyone':
      Object.assign(activityState, { filter: 'joined', query: '', order: null, rosterPage: 1 });
      document.querySelector('#activity-filter').value = 'joined';
      document.querySelector('#activity-query').value = '';
      renderActivityMembers();
      document.querySelector('#activity-list').scrollIntoView({ block: 'start' });
      break;
    case 'order-open':
    case 'order-close':
      activityState.order = action === 'order-open' ? id : null;
      renderActivityMembers();
      document.querySelector('[data-order-member]')?.scrollIntoView({ block: 'start' });
      break;
    case 'order-save': {
      if (!orderPicker.lines().length) { message(t('activities.order_choose_at_least_one'), true); break; }
      const saved = await api(path + '/registrations', 'PUT', { member_id: id, status: 'joined', version: members.find(entry => entry.member_id === id).version, ...orderPicker.payload() });
      activityState.order = null;
      await showActivity(null, saved);
      message(t('activities.order_list_updated'));
      break;
    }
    case 'order-decline': {
      const member = members.find(entry => entry.member_id === id);
      if (!confirm(t('activities.order_cancel_for_them', { name: member.nickname || member.name }) + (member.fee_amount ? t('activities.unpaid_charges_cancelled_reported_payments_left') : ''))) break;
      await showActivity(null, await api(path + '/registrations', 'PUT', { member_id: id, status: 'declined', version: member.version }));
      message(t('activities.order_list_updated'));
      break;
    }
    case 'activity-join':
    case 'activity-decline': {
      const member = members.find(entry => entry.member_id === id);
      const joining = action === 'activity-join';
      const picker = document.querySelector('#activity-join-fee');
      if (joining && picker && !picker.value) { message(t('activities.choose_fee_option_above_list_first'), true); picker.focus(); break; }
      const option = joining && item.fee?.mode === 'priced' ? item.fee.options.find(entry => entry.id === picker?.value) ?? item.fee.options[0] : null;
      if (!confirm((joining ? t('activities.register_name_they_will_notified', { name: member.nickname || member.name }) : t('activities.cancel_names_registration_they_will_notified', { name: member.nickname || member.name })) + (option ? t('activities.charge_amount_name_will_created', { amount: activityMoney(option.amount), name: option.name }) : !joining && member.fee_amount ? t('activities.unpaid_charges_cancelled_reported_payments_left') : '') + (!joining && item.race_id ? t('activities.member_will_also_removed_from_race') : ''))) break;
      await showActivity(null, await api(path + '/registrations', 'PUT', { member_id: id, status: joining ? 'joined' : 'declined', version: member.version, ...(option ? { fee_option_id: option.id } : {}) }));
      message(t('activities.registration_list_updated'));
      break;
    }
  }
}
