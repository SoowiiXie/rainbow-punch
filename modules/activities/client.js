'use strict';

(() => {
  const root = document.querySelector('#activities-app');
  if (!root) return;
  const flash = document.querySelector('[data-activity-flash]');
  const id = new URL(location.href).searchParams.get('id');
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const dateLabel = i18nDate;
  const timeLabel = i18nMoment;
  let page = null;

  async function api(path, payload) {
    const response = await fetch('/api' + path, { credentials: 'same-origin', cache: 'no-store',
      ...(payload ? { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) } : {}) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(i18nError(body, t('common.didnt_work_try_again_later'))), { status: response.status });
    return body;
  }
  function say(text = '', tone = 'success') {
    flash.dataset.inlineStatus = '';
    flash.dataset.tone = tone;
    flash.textContent = text;
  }

  const { when, cover, tags, card, money } = window.rpActivityCards;
  const shown = window.rpTranslation;

  const activityPageSize = 10;
  const activityGroups = items => {
    const groups = { active: [], waiting: [], closed: [], ended: [], cancelled: [] };
    for (const item of items) {
      const key = item.state === 'cancelled' ? 'cancelled'
        : item.state === 'open' || item.can_join || item.can_decline ? 'active'
        : item.ended ? 'ended' : item.state === 'not_open' ? 'waiting' : 'closed';
      groups[key].push(item);
    }
    const date = item => item.list_date ?? '';
    const ascending = (a, b) => (date(a) || '9999').localeCompare(date(b) || '9999');
    groups.active.sort(ascending);
    groups.waiting.sort(ascending);
    groups.closed.sort(ascending);
    groups.ended.sort((a, b) => date(b).localeCompare(date(a)));
    groups.cancelled.sort((a, b) => date(b).localeCompare(date(a)));
    return groups;
  };

  function activityGroupPage(key, rows, offset = 1) {
    // 仍可報名／修改及尚未開放的活動全部保留；歷史與截止清單各自分頁。
    const size = key === 'active' || key === 'waiting' ? Math.max(rows.length, 1) : activityPageSize;
    const pages = Math.max(1, Math.ceil(rows.length / size));
    const current = Math.max(1, Math.min(offset, pages));
    return `<ul class="activity-list">${rows.slice((current - 1) * size, current * size).map(card).join('')}</ul>${pages > 1 ? `<div class="admin-actions member-page-controls"><button type="button" class="subtle" data-activity-page="${current - 1}" ${current === 1 ? 'disabled' : ''}>${t('common.previous')}</button><span role="status">${t('common.page_page_pages', { page: current, pages })}</span><button type="button" class="subtle" data-activity-page="${current + 1}" ${current === pages ? 'disabled' : ''}>${t('common.next')}</button></div>` : ''}`;
  }

  function renderList() {
    const groups = activityGroups(page.activities);
    const labels = {
      active: t('activities.member_group_active', { count: groups.active.length }),
      waiting: t('activities.member_group_waiting', { count: groups.waiting.length }),
      closed: t('activities.member_group_closed', { count: groups.closed.length }),
      ended: t('activities.past_activities_count', { count: groups.ended.length }),
      cancelled: t('activities.admin_group_cancelled', { count: groups.cancelled.length })
    };
    root.innerHTML = page.activities.length ? Object.entries(groups).filter(([, rows]) => rows.length).map(([key, rows]) =>
      `<details class="admin-card member-optional activity-group" data-activity-group="${key}"${key === 'active' ? ' open' : ''}><summary>${labels[key]}</summary><div data-activity-group-content>${activityGroupPage(key, rows)}</div></details>`).join('')
      : '<section class="admin-card"><p>' + t('common.no_activities_right_now') + '</p></section>';
  }

  // 收費方案：只有一個時直接顯示金額，多個時必須自己選。金額一律由伺服器提供。
  function feeSection(item) {
    const joined = item.my_status === 'joined';
    if (joined && item.my_fee) return `<p>${t('activities.fee_name_amount', { name: esc(item.my_fee.name ?? ''), amount: money(item.my_fee.amount) })}${item.my_fee.amount && item.state !== 'cancelled' ? '　' + t('activities.added_linkmy_payments', { link: '<a href="/fees">' }) : ''}</p>`;
    if (!item.fee) return '';
    if (item.fee.mode === 'free') return '<p>' + t('activities.fee_free') + '</p>';
    if (item.fee.mode === 'pending') return `<p>${t('activities.fee_decided_can_register_now_its')}</p>`;
    if (joined) return '<p>' + t('activities.fee_staff_havent_added_charge_for') + '</p>';
    const [first, ...others] = item.fee.options;
    if (!others.length) return `<p>${t('activities.fee_name_amount', { name: esc(first.name), amount: money(first.amount) })}</p>`;
    return `<fieldset class="activity-fees"><legend>${t('activities.fee_options_choose_one_when_registering')}</legend>${item.fee.options.map(option => `<label class="check"><input type="radio" name="activity-fee" value="${esc(option.id)}" ${item.can_join ? '' : 'disabled'}><span>${esc(option.name)}</span><strong>${money(option.amount)}</strong></label>`).join('')}</fieldset>`;
  }

  // 報名前核對用：本人在「我的資料」填過的內容，只在需要時向 /api/me 取得。證號、地址與照片只標示已提供。
  let profile = null;
  async function loadProfile(item) {
    if (item.race && item.my_status !== 'joined' && !profile) profile = await api('/me').then(({ member }) => member).catch(() => null);
  }
  const ownValue = id => profile && ({ name: profile.name, nationality: profile.nationality && nationalityName(profile.nationality, i18nLanguage()), sex: { male: t('common.male'), female: t('common.female') }[profile.sex],
    contact: profile.contact, emergency_name: profile.emergency_contact_name, emergency_phone: profile.emergency_contact_phone, birthday: profile.birthday }[id] || null);

  // 送出前就把結果寫在按鈕上面，按一次即送出；多方案時隨選擇更新。
  const chosenFee = item => {
    const options = item.fee?.mode === 'priced' ? item.fee.options : [];
    return options.length > 1 ? options.find(option => option.id === root.querySelector('[name="activity-fee"]:checked')?.value) : options[0];
  };
  const effect = item => {
    const chosen = chosenFee(item);
    return chosen ? t('activities.sending_registers_adds_amount', { amount: money(chosen.amount), name: esc(chosen.name) }) : t('activities.sending_registers');
  };

  function registration(item) {
    if (!page.can_register) return '<p>' + t('activities.account_isnt_linked_member_record_so') + '</p>';
    if (item.state === 'cancelled') return `<p><strong>${t('activities.activity_was_cancelled')}</strong>${item.my_status === 'joined' ? t('activities.were_registered_dont_need_do_anything') : ''}</p>`;
    const missing = item.race?.missing ?? [];
    const current = { joined: '<p><strong>' + t('activities.registered') + '</strong></p>', declined: '<p>' + t('activities.chosen_not_going') + '</p>' }[item.my_status] ?? (item.state === 'open' ? '<p>' + t('activities.havent_answered_yet') + '</p>' : '');
    const race = item.race && item.my_status !== 'joined' ? `<h3>${t('common.race_details')}</h3><dl class="activity-data">${item.race.ready.map(({ id, label }) => `<div><dt>${esc(label)}</dt><dd>${esc(ownValue(id) ?? t('activities.provided'))}</dd></div>`).join('')}${missing.map(label => `<div data-missing><dt>${esc(label)}</dt><dd>${t('activities.not_provided_yet')}</dd></div>`).join('')}</dl>
<p><small>${t('activities.details_from_my_profile_already_filled')}</small> ${missing.length ? '' : `<a href="/race-entry?activity=${item.id}">${t('activities.edit_details')}</a>`}</p>${missing.length && item.can_join ? `<p>${t('activities.once_complete_can_register')}</p><div class="admin-actions"><a class="button dark" href="/race-entry?activity=${item.id}">${t('activities.complete_my_details')}</a></div>` : ''}` : '';
    const photo = item.race?.submitted ? '<p>' + t('common.submitted_to_organiser') + '</p>' : item.my_status === 'joined' && missing.length ? `<p>${t('activities.still_missing_later_remember_add', { later: missing.map(esc).join(punct.list) })}</p><div class="admin-actions"><a class="button subtle" href="/race-entry">${t('activities.add_now')}</a></div>` : '';
    const buttons = [item.can_join && !missing.length && `<button type="button" data-activity="joined">${t('activities.confirm_submit')}</button>`,
      item.can_decline && `<button type="button" class="subtle" data-activity="declined">${item.my_status === 'joined' ? t('activities.cancel_registration') : t('common.not_going')}</button>`].filter(Boolean).join('');
    const limits = [item.state === 'not_open' && t('activities.registration_opens_registration_opens_at', { registration_opens_at: timeLabel(item.registration_opens_at) }), t('activities.registration_closes_registration_closes_at', { registration_closes_at: timeLabel(item.registration_closes_at) }),
      item.modification_closes_at !== item.registration_closes_at && t('activities.can_cancel_register_again_until_modification_clo', { modification_closes_at: timeLabel(item.modification_closes_at) })].filter(Boolean).join(' · ');
    return `${current}${feeSection(item)}${photo}${race}${item.can_join && !missing.length ? `<p data-activity-effect>${effect(item)}</p>` : ''}${buttons ? `<div class="admin-actions">${buttons}</div>` : item.state === 'closed' ? '<p>' + t('activities.its_too_late_change_contact_staff') + '</p>' : ''}<p><small>${limits}</small></p>${calendarLinks(item.export)}`;
  }

  // ---- 採買 ----
  // 選擇畫面在 order-form.js；draft 是還沒送出的選擇，價格或品項變動後重新載入時保留。
  let picker = null;
  let editing = false;
  let draft = null;
  const picking = item => page.can_register && item.state !== 'cancelled' && (item.can_join || editing && item.can_decline);
  function order(item) {
    if (!page.can_register) return `<h2>${t('activities.order_my')}</h2><p>${t('activities.account_isnt_linked_member_record_so')}</p>`;
    const mine = item.my_order.length ? globalThis.rpOrderForm.table(item.my_order) : '';
    if (item.state === 'cancelled') return `<h2>${t('activities.order_my')}</h2><p><strong>${t('activities.order_was_cancelled')}</strong></p>${mine}`;
    const until = timeLabel(item.modification_closes_at ?? item.registration_closes_at);
    if (picking(item)) {
      const repriced = editing && item.my_order.some(line => item.fee.items.some(entry => entry.id === line.item_id && entry.amount !== line.unit_price));
      return `<h2>${t('activities.order_pick_items')}</h2><p>${t('activities.order_pick_hint')}</p>${repriced ? `<p class="order-note">${t('activities.order_prices_changed', { before: money(item.my_fee?.amount ?? 0) })}</p>` : ''}<div data-order-form></div>${editing ? `<div class="admin-actions"><button type="button" class="subtle" data-order="keep">${t('activities.order_keep')}</button></div>` : ''}<p><small>${editing ? t('activities.order_editable_until', { at: until }) : t('activities.order_closes_at', { at: timeLabel(item.registration_closes_at) })}</small></p>`;
    }
    if (item.my_status !== 'joined') return `<h2>${t('activities.order_my')}</h2><p>${item.state === 'not_open' ? t('activities.order_opens_at', { at: timeLabel(item.registration_opens_at) }) : t('activities.order_has_closed')}</p>`;
    return `<h2>${t('activities.order_my')}</h2>${mine}${item.can_decline ? `<div class="admin-actions"><button type="button" data-order="edit">${t('activities.order_edit')}</button><button type="button" class="subtle" data-order="declined">${t('activities.order_cancel')}</button></div><p><small>${t('activities.order_editable_until', { at: until })}</small></p>` : `<p>${t('activities.order_contact_staff')}</p>`}`;
  }
  function mountOrder(item) {
    const target = root.querySelector('[data-order-form]');
    picker = target && globalThis.rpOrderForm.mount(target, { items: item.fee?.items ?? [], saved: item.my_order, start: draft ?? item.my_order, note: t('activities.order_submit_note'), submit: `<button type="button" class="order-submit" data-order="joined">${t('activities.confirm_submit')}</button>` });
  }
  async function orderClick(button) {
    const item = page.activity;
    const action = button.dataset.order;
    if (action === 'edit' || action === 'keep') {
      editing = action === 'edit'; draft = null; say(); renderDetail();
      root.querySelector('[data-order-form] button,[data-order]')?.focus();
      return;
    }
    const joining = action === 'joined';
    const wasEditing = editing;
    if (joining && !picker.lines().length) { say(t('activities.order_choose_at_least_one'), 'warning'); flash.scrollIntoView({ block: 'nearest' }); return; }
    if (!joining && !confirm(t('activities.order_cancel_title', { title: shown.title(item) }) + (item.my_fee?.amount ? t('activities.unpaid_fees_cancelled_if_already_reported') : ''))) return;
    draft = joining ? picker.lines() : null;
    let owed = null;
    root.querySelectorAll('button').forEach(other => { other.disabled = true; });
    try {
      const result = await api('/me/activities/' + item.id + '/registration', { status: action, version: item.my_version, ...(joining ? picker.payload() : {}) });
      page.activity = result.activity; draft = null; editing = false;
      if (joining) owed = result.owed;
      say(!joining ? t('activities.order_cancelled') : wasEditing ? t('activities.order_updated') : t('activities.order_done'));
    } catch (error) {
      say(error.status ? error.message : t('activities.cant_connect_so_nothing_was_sent'), 'error');
      if (error.status) page = await api('/activities/' + item.id).catch(() => page);
      if (page.activity.my_status !== 'joined') editing = false;
    }
    renderDetail(owed);
    flash.scrollIntoView({ block: 'nearest' });
  }

  function renderDetail(owed = null) {
    const item = page.activity;
    root.innerHTML = `${owed?.total ? `<div class="sheet-owed"><p>${t('calendar.still_owe_please_pay', { amount: money(owed.total) })}</p><a class="button subtle" href="/fees">${t('fees.go_payments')}</a></div>` : ''}<article class="admin-card activity-detail">${item.collect && !item.cover_url ? '' : cover(item)}<h2>${esc(shown.title(item))}</h2>${tags(item)}
<p><strong>${when(item)}</strong>${item.venue ? '<br>' + esc(practiceVenueLabel(item.venue)) : ''}</p>${shown.body(item, 'description') ? `<p class="notice-body">${esc(shown.body(item, 'description'))}</p>` : ''}${shown.note(item, 'description')}</article>
<section class="admin-card">${item.collect ? order(item) : `<h2>${t('activities.my_registration')}</h2>${registration(item)}`}</section><p><a href="/activities">${t('activities.all_activities')}</a></p>`;
    if (item.collect) mountOrder(item);
  }

  root.addEventListener('change', event => {
    if (event.target.name === 'activity-fee') root.querySelector('[data-activity-effect]').innerHTML = effect(page.activity);
  });
  root.addEventListener('click', async event => {
    if (calendarExportClick(event)) return;
    const paging = event.target.closest('button[data-activity-page]');
    if (paging) {
      const group = paging.closest('[data-activity-group]');
      const key = group.dataset.activityGroup;
      group.querySelector('[data-activity-group-content]').innerHTML = activityGroupPage(key, activityGroups(page.activities)[key], Number(paging.dataset.activityPage));
      group.querySelector('summary').focus({ preventScroll: true });
      group.scrollIntoView({ block: 'start' });
      return;
    }
    const ordering = event.target.closest('button[data-order]');
    if (ordering) return orderClick(ordering);
    const button = event.target.closest('button[data-activity]');
    if (!button) return;
    const { activity: next } = button.dataset;
    const item = page.activity;
    const options = next === 'joined' && item.fee?.mode === 'priced' ? item.fee.options : [];
    const chosen = options.length ? chosenFee(item) : undefined;
    if (options.length && !chosen) { say(t('activities.choose_fee_option_first'), 'warning'); root.querySelector('[name="activity-fee"]').focus(); return; }
    // 取消報名會影響名單與費用，仍要再確認一次；報名與回覆不參加都可以再改，不多問。
    if (next === 'declined' && item.my_status === 'joined' && !confirm(t('activities.cancel_registration_for_title', { title: shown.title(item) }) + (item.kind === 'race' ? t('activities.if_register_again_race_staff_will') + t('activities.cancel_may_clear_race_data') : '') + (item.my_fee?.amount ? t('activities.unpaid_fees_cancelled_if_already_reported') : ''))) return;
    let owed = null;
    root.querySelectorAll('button').forEach(other => { other.disabled = true; });
    try {
      const result = await api('/me/activities/' + item.id + '/registration', { status: next, version: item.my_version, ...(chosen ? { fee_option_id: chosen.id, fee_amount: chosen.amount } : {}) });
      page.activity = result.activity;
      if (next === 'joined') owed = result.owed; else await loadProfile(page.activity);
      say(next === 'joined' ? t('activities.registered_2') : t('activities.updated_not_going'));
    } catch (error) {
      say(error.status ? error.message : t('activities.cant_connect_so_nothing_was_sent'), 'error');
      if (error.status) page = await api('/activities/' + item.id).catch(() => page);
    }
    renderDetail(owed);
    flash.scrollIntoView({ block: 'nearest' });
  });

  (async () => {
    try {
      page = await api('/activities' + (id ? '/' + encodeURIComponent(id) : ''));
      if (id) { await loadProfile(page.activity); renderDetail(); } else renderList();
    } catch (error) {
      const signIn = error.status === 401;
      root.innerHTML = `<section class="admin-card"><p>${signIn ? t('activities.log_in_see_team_activities') : error.status ? esc(error.message) : t('common.couldnt_load_refresh')}</p>
<div class="admin-actions"><a class="button dark" href="${signIn ? '/home?next=' + encodeURIComponent(location.pathname + location.search) : id ? '/activities' : '/home'}">${signIn ? t('common.log_in_sign_up_2') : id ? t('activities.all_activities_2') : t('common.go_member_home')}</a></div></section>`;
    }
  })();
})();
