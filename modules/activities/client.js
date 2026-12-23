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

  function renderList() {
    const past = item => item.start_date && (item.end_date ?? item.start_date) < page.today;
    const upcoming = page.activities.filter(item => !past(item)).sort((a, b) => (a.start_date ?? '9999').localeCompare(b.start_date ?? '9999'));
    const ended = page.activities.filter(past);
    const list = items => `<ul class="activity-list">${items.map(card).join('')}</ul>`;
    root.innerHTML = `${upcoming.length ? list(upcoming) : '<section class="admin-card"><p>' + t('common.no_activities_right_now') + '</p></section>'}
${ended.length ? `<details class="member-optional"><summary>${t('activities.past_activities_count', { count: ended.length })}</summary>${list(ended)}</details>` : ''}`;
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

  function registration(item) {
    if (!page.can_register) return '<p>' + t('activities.account_isnt_linked_member_record_so') + '</p>';
    if (item.state === 'cancelled') return `<p><strong>${t('activities.activity_was_cancelled')}</strong>${item.my_status === 'joined' ? t('activities.were_registered_dont_need_do_anything') : ''}</p>`;
    const missing = item.race?.missing ?? [];
    const current = { joined: '<p><strong>' + t('activities.registered') + '</strong></p>', declined: '<p>' + t('activities.chosen_not_going') + '</p>' }[item.my_status] ?? (item.state === 'open' ? '<p>' + t('activities.havent_answered_yet') + '</p>' : '');
    const race = item.race && item.my_status !== 'joined' ? `<h3>${t('common.race_details')}</h3><ul class="activity-checks">${item.race.ready.map(label => `<li>✓ ${esc(label)}</li>`).join('')}${missing.map(label => `<li><strong>${t('activities.missing_label', { label: esc(label) })}</strong></li>`).join('')}</ul>
<p><small>${t('activities.details_from_my_profile_already_filled')}</small></p>${missing.length && item.can_join ? `<p>${t('activities.once_complete_can_register')}</p><div class="admin-actions"><a class="button dark" href="/race-entry?activity=${item.id}">${t('activities.complete_my_details')}</a></div>` : ''}` : '';
    const photo = item.race?.submitted ? '<p>' + t('common.submitted_to_organiser') + '</p>' : item.my_status === 'joined' && missing.length ? `<p>${t('activities.still_missing_later_remember_add', { later: missing.map(esc).join(punct.list) })}</p><div class="admin-actions"><a class="button subtle" href="/race-entry">${t('activities.add_now')}</a></div>` : '';
    const buttons = [item.can_join && !missing.length && `<button type="button" data-activity="joined">${item.my_status === 'declined' ? t('activities.register_again') : t('activities.register')}</button>`,
      item.can_decline && `<button type="button" class="subtle" data-activity="declined">${item.my_status === 'joined' ? t('activities.cancel_registration') : t('common.not_going')}</button>`].filter(Boolean).join('');
    const limits = [item.state === 'not_open' && t('activities.registration_opens_registration_opens_at', { registration_opens_at: timeLabel(item.registration_opens_at) }), t('activities.registration_closes_registration_closes_at', { registration_closes_at: timeLabel(item.registration_closes_at) }),
      item.modification_closes_at !== item.registration_closes_at && t('activities.can_cancel_register_again_until_modification_clo', { modification_closes_at: timeLabel(item.modification_closes_at) })].filter(Boolean).join(' · ');
    return `${current}${feeSection(item)}${photo}${race}${buttons ? `<div class="admin-actions">${buttons}</div>` : item.state === 'closed' ? '<p>' + t('activities.its_too_late_change_contact_staff') + '</p>' : ''}<p><small>${limits}</small></p>${calendarLinks(item.export)}`;
  }

  function renderDetail() {
    const item = page.activity;
    root.innerHTML = `<article class="admin-card activity-detail">${cover(item)}<h2>${esc(shown.title(item))}</h2>${tags(item)}
<p><strong>${when(item)}</strong>${item.venue ? '<br>' + esc(item.venue) : ''}</p>${shown.body(item, 'description') ? `<p class="notice-body">${esc(shown.body(item, 'description'))}</p>` : ''}${shown.note(item, 'description')}</article>
<section class="admin-card"><h2>${t('activities.my_registration')}</h2>${registration(item)}</section><p><a href="/activities">${t('activities.all_activities')}</a></p>`;
  }

  root.addEventListener('click', async event => {
    const button = event.target.closest('button[data-activity]');
    if (!button) return;
    const { activity: next } = button.dataset;
    const item = page.activity;
    const options = next === 'joined' && item.fee?.mode === 'priced' ? item.fee.options : [];
    const chosen = options.length > 1 ? options.find(option => option.id === root.querySelector('[name="activity-fee"]:checked')?.value) : options[0];
    if (options.length && !chosen) { say(t('activities.choose_fee_option_first'), 'warning'); root.querySelector('[name="activity-fee"]').focus(); return; }
    const text = next === 'joined' ? (chosen ? t('activities.register_for_title_completes_registration_adds', { title: shown.title(item), amount: money(chosen.amount), name: chosen.name }) : t('activities.register_for_title_completes_registration', { title: shown.title(item) })) : item.my_status === 'joined' ? t('activities.cancel_registration_for_title', { title: shown.title(item) }) + (item.kind === 'race' ? t('activities.if_register_again_race_staff_will') + t('activities.cancel_may_clear_race_data') : '') + (item.my_fee?.amount ? t('activities.unpaid_fees_cancelled_if_already_reported') : '') : t('activities.answer_not_going_for_title', { title: shown.title(item) });
    if (!confirm(text)) return;
    root.querySelectorAll('button').forEach(other => { other.disabled = true; });
    try {
      Object.assign(page, await api('/me/activities/' + item.id + '/registration', { status: next, version: item.my_version, ...(chosen ? { fee_option_id: chosen.id, fee_amount: chosen.amount } : {}) }));
      say(next === 'joined' ? t('activities.registered_2') : t('activities.updated_not_going'));
    } catch (error) {
      say(error.status ? error.message : t('activities.cant_connect_so_nothing_was_sent'), 'error');
      if (error.status) page = await api('/activities/' + item.id).catch(() => page);
    }
    renderDetail();
    flash.scrollIntoView({ block: 'nearest' });
  });

  (async () => {
    try {
      page = await api('/activities' + (id ? '/' + encodeURIComponent(id) : ''));
      if (id) renderDetail(); else renderList();
    } catch (error) {
      const signIn = error.status === 401;
      root.innerHTML = `<section class="admin-card"><p>${signIn ? t('activities.log_in_see_team_activities') : error.status ? esc(error.message) : t('common.couldnt_load_refresh')}</p>
<div class="admin-actions"><a class="button dark" href="${signIn ? '/home?next=' + encodeURIComponent(location.pathname + location.search) : id ? '/activities' : '/home'}">${signIn ? t('common.log_in_sign_up_2') : id ? t('activities.all_activities_2') : t('common.go_member_home')}</a></div></section>`;
    }
  })();
})();
