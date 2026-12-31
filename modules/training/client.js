'use strict';

(() => {
  const root = document.querySelector('#training-app');
  if (!root) return;
  const flash = document.querySelector('[data-training-flash]');
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const labels = { yes: t('common.going'), maybe: t('common.maybe'), no: t('common.not_going'), none: t('common.no_answer') };
  const reasons = { cancelled: t('common.practice_cancelled'), season_closed: t('common.season_ended'), closed: t('common.answers_closed_right_now'), expired: t('common.closed_contact_staff_if_need_change') };
  const dateLabel = i18nDate;
  const timeLabel = i18nMoment;
  let data = null;
  // 尚未送出的修改：練習日 id → { response, note }；response 為 null 代表清除、回到未填寫。
  let drafts = new Map();
  let picking = false;
  let picked = new Set();
  // 展開備註的練習日。平常收合；第一次填的那天自動展開，方便接著寫備註。
  const opened = new Set();

  async function api(path, payload) {
    const response = await fetch('/api' + path, { credentials: 'same-origin', cache: 'no-store',
      ...(payload ? { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) } : {}) }).catch(() => { throw new Error(t('common.cant_connect_try_again_later')); });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(i18nError(body, t('common.didnt_work_try_again_later'))), { status: response.status });
    return body;
  }
  function say(text = '', tone = 'success') {
    flash.dataset.inlineStatus = '';
    flash.dataset.tone = tone;
    flash.textContent = text;
  }

  const dayOf = id => data.days.find(day => day.id === id);
  const current = day => drafts.get(day.id) ?? { response: day.response, note: day.note };
  // 改回原本內容就不算修改。
  function draft(day, change) {
    const next = { ...current(day), ...change };
    if (next.response === null) next.note = '';
    if (next.response === day.response && next.note === day.note) drafts.delete(day.id); else drafts.set(day.id, next);
  }
  // 練習費由伺服器計算；只反映已送出的意願。
  const feeText = fee => `<p>${t('training.season_practice_fee_answered_going_for', { link: '<a href="/fees">', season: esc(fee.season), days: fee.days, amount: fee.amount.toLocaleString('en-US'), daily_rate: fee.daily_rate, season_cap: fee.season_cap.toLocaleString('en-US') })}</p>`;
  const chip = response => `<span class="training-chip" data-response="${response ?? 'none'}">${labels[response ?? 'none']}</span>`;
  const choices = (action, response) => ['yes', 'maybe', 'no'].map(value =>
    `<button type="button" data-training="${action}" data-value="${value}" data-response="${value}"${action === 'set' ? ` aria-pressed="${response === value}"` : ''}>${labels[value]}</button>`).join('');

  function dayCard(day) {
    const { response, note } = current(day);
    const editable = day.state === 'open' && data.member.active;
    const changed = drafts.has(day.id);
    return `<article class="training-day" data-day="${esc(day.id)}" data-response="${response ?? 'none'}">
<div class="training-day-head">${picking && editable ? `<label class="training-pick"><input type="checkbox" data-training-pick ${picked.has(day.id) ? 'checked' : ''}><span class="sr-only">${t('training.select')} </span><strong>${dateLabel(day.practice_date)}</strong></label>` : `<strong>${dateLabel(day.practice_date)}</strong>`}${day.state === 'cancelled' ? `<span class="training-chip" data-response="none">${t('common.cancelled')}</span>` : chip(response)}${changed ? '<span class="admin-tag">' + t('training.not_sent_yet') + '</span>' : ''}</div>
<p><small>${[day.venue && esc(practiceVenueLabel(day.venue)), day.state === 'open' ? t('common.closes_closes_at', { closes_at: timeLabel(day.closes_at) }) + (day.extended ? t('common.extended_for_by_staff') : '')
    : day.state === 'not_open' ? t('training.opens_opens_at_2', { opens_at: timeLabel(day.opens_at) }) : reasons[day.state], day.by_staff && !changed && t('training.entered_by_staff')].filter(Boolean).join(' · ')}</small></p>
${day.notes ? `<p><small>${esc(day.notes)}</small></p>` : ''}
${editable ? `<div class="training-choices" role="group" aria-label="${t('training.answers_for_practice_date', { practice_date: dateLabel(day.practice_date) })}">${choices('set', response)}</div>
${response ? `<details class="training-more"${opened.has(day.id) ? ' open' : ''}><summary>${noteText(note)}</summary><label class="training-note">${t('common.time_limits_notes_optional')}<input data-training-note maxlength="200" value="${esc(note)}" placeholder="${t('common.e_g_only_until_10_00')}" autocomplete="off"></label>
<button type="button" class="subtle training-clear" data-training="clear">${t('common.clear_my_answer')}</button></details>` : ''}` : note ? `<p>${t('common.note_note', { note: esc(note) })}</p>` : ''}</article>`;
  }

  const noteText = note => note ? t('common.note_note', { note: esc(note) }) : t('training.add_note_or_clear');

  function barText() {
    const counts = {};
    for (const { response } of drafts.values()) counts[response ?? 'none'] = (counts[response ?? 'none'] ?? 0) + 1;
    return t('training.about_send_size_day', { size: drafts.size }) + Object.entries(counts).map(([key, count]) => (key === 'none' ? t('training.clear') : labels[key]) + ' ' + count).join(punct.list);
  }
  const bar = () => `<div><strong data-bar-text>${barText()}</strong></div><div class="admin-actions"><button type="button" data-training="submit">${t('training.send')}</button><button type="button" class="subtle" data-training="discard">${t('training.discard_changes')}</button></div>`;
  function renderBar() {
    const target = root.querySelector('.training-bar');
    target.hidden = !drafts.size;
    target.innerHTML = drafts.size ? bar() : '';
  }

  function render() {
    // 重新繪製草稿時保留群組狀態；依已送出的意願分組，避免填一日就移到另一組。
    const groupOpen = new Map([...root.querySelectorAll('[data-training-group]')].map(group => [group.dataset.trainingGroup, group.open]));
    const { member, today, days } = data;
    const upcoming = days.filter(day => day.practice_date >= today);
    const past = days.filter(day => day.practice_date < today);
    const open = member.active ? upcoming.filter(day => day.state === 'open') : [];
    const pending = open.filter(day => !day.response);
    const answered = open.filter(day => day.response);
    const waiting = upcoming.filter(day => day.state === 'not_open');
    const readonly = member.active ? [] : upcoming.filter(day => day.state === 'open');
    const closed = upcoming.filter(day => day.state !== 'not_open' && day.state !== 'open');
    const group = (key, label, rows, initiallyOpen = false) => {
      if (!rows.length) return '';
      const months = [...new Set(rows.map(day => day.practice_date.slice(0, 7)))];
      const expanded = (groupOpen.get(key) ?? initiallyOpen) || (picking && (key === 'pending' || key === 'answered')) || rows.some(day => drafts.has(day.id));
      return `<details class="admin-card member-optional training-group" data-training-group="${key}"${expanded ? ' open' : ''}><summary>${label}</summary>${months.map(month => `<h3 class="training-month">${i18nMonth(month)}</h3>${rows.filter(day => day.practice_date.startsWith(month)).map(dayCard).join('')}`).join('')}</details>`;
    };
    const unfilled = open.filter(day => !current(day).response).length;
    root.innerHTML = `<section class="admin-card"><h2>${member.linked ? '#' + String(member.serial_no).padStart(3, '0') + ' ' : ''}${esc(member.nickname)}</h2>
${member.active ? `<p>${open.length ? (unfilled ? t('training.can_answer_count_day_unfilled_still', { count: open.length, unfilled }) : t('training.can_answer_count_day_all_done', { count: open.length })) : t('training.no_practice_days_open_for_answers')}</p>`
      : '<p>' + (member.linked ? t('training.member_status_currently_inactive_can_view') : t('common.link_member_record_first')) + '</p>'}
${member.linked ? rpLiveRate.markup() : ''}${(data.fees ?? []).map(feeText).join('')}
<p><small>${t('training.going_means_free_at_any_time')}</small></p>
${open.length > 1 ? `<div class="admin-actions"><button type="button" class="subtle" data-training="pick-mode" aria-pressed="${picking}">${picking ? t('training.finish_answering_in_bulk') : t('training.answer_several_days')}</button></div>
${picking ? `<div class="training-batch"><p>${t('training.tick_days_then_set_one_answer', { picked: '<span data-picked>' + picked.size + '</span>' })}</p><div class="admin-actions"><button type="button" class="subtle" data-training="pick-empty">${t('training.select_unanswered')}</button><button type="button" class="subtle" data-training="pick-all">${t('training.select_all')}</button><button type="button" class="subtle" data-training="pick-none">${t('training.clear_selection')}</button></div>
<div class="training-choices" role="group" aria-label="${t('training.answer_for_selected_days')}">${choices('batch')}</div></div>` : ''}` : ''}</section>
${group('pending', t('training.member_pending_group', { count: pending.length }), pending, true)}
${group('answered', t('training.member_answered_group', { count: answered.length }), answered)}
${group('waiting', t('training.member_waiting_group', { count: waiting.length }), waiting)}
${group('readonly', t('training.member_readonly_group', { count: readonly.length }), readonly)}
${group('closed', t('training.member_closed_group', { count: closed.length }), closed)}
${group('past', t('training.past_practice_days_count', { count: past.length }), past)}
<div class="training-bar" role="status" aria-live="polite" ${drafts.size ? '' : 'hidden'}>${drafts.size ? bar() : ''}</div>`;
  }

  async function submit() {
    const items = [...drafts].map(([id, { response, note }]) => ({ day_id: id, response, note, version: dayOf(id).version }));
    try {
      data = await api('/me/training/intentions', { items });
      drafts = new Map();
      opened.clear();
      picked = new Set();
      picking = false;
      say(t('training.saved_answers_for_count_day', { count: items.length }));
      rpLiveRate.update(data.attendance); // 送出成功才更新出席率
    } catch (error) {
      if (error.status !== 409) throw error;
      // 狀態已變更：重新載入並保留仍可送出的修改，請本人確認後再送。
      data = await api('/me/training');
      const kept = drafts;
      drafts = new Map();
      for (const [id, value] of kept) if (data.member.active && dayOf(id)?.state === 'open') draft(dayOf(id), value);
      picked = new Set([...picked].filter(id => data.member.active && dayOf(id)?.state === 'open'));
      say(t('training.message_latest_status_now_loaded_check', { message: error.message }), 'error');
    }
    render();
    flash.scrollIntoView({ block: 'nearest' });
  }

  function signedOut(error) {
    root.innerHTML = `<section class="admin-card"><p>${error.status === 401 ? t('training.log_in_answer_for_practice') : esc(error.message)}</p>
<div class="admin-actions"><a class="button dark" href="${error.status === 401 ? '/home?next=/training' : '/home'}">${error.status === 401 ? t('common.log_in_sign_up_2') : t('common.go_member_home')}</a></div></section>`;
  }

  root.addEventListener('input', event => {
    if (!event.target.matches('[data-training-note]')) return;
    const card = event.target.closest('[data-day]');
    draft(dayOf(card.dataset.day), { note: event.target.value });
    card.querySelector('.training-more>summary').innerHTML = noteText(event.target.value.trim());
    renderBar();
  });
  // toggle 不冒泡，用 capture 收。
  root.addEventListener('toggle', event => {
    if (!event.target.matches('.training-more')) return;
    const { day } = event.target.closest('[data-day]').dataset;
    if (event.target.open) opened.add(day); else opened.delete(day);
  }, true);
  root.addEventListener('change', event => {
    if (!event.target.matches('[data-training-pick]')) return;
    const { day } = event.target.closest('[data-day]').dataset;
    if (event.target.checked) picked.add(day); else picked.delete(day);
    root.querySelector('[data-picked]').textContent = picked.size;
  });
  root.addEventListener('click', async event => {
    const button = event.target.closest('button[data-training]');
    if (!button) return;
    const { training: action, value } = button.dataset;
    const day = button.closest('[data-day]')?.dataset.day;
    const open = data.days.filter(item => data.member.active && item.practice_date >= data.today && item.state === 'open');
    if (action === 'submit') {
      button.disabled = true;
      try { await submit(); }
      catch (error) {
        if ([401, 403].includes(error.status)) signedOut(error);
        else { say(error.status ? error.message : t('training.cant_connect_so_nothing_was_saved'), 'error'); button.disabled = false; }
      }
      return;
    }
    say();
    if (action === 'set') { if (!current(dayOf(day)).response) opened.add(day); draft(dayOf(day), { response: value }); }
    if (action === 'clear') draft(dayOf(day), { response: null });
    if (action === 'discard') { drafts = new Map(); opened.clear(); }
    if (action === 'pick-mode') { picking = !picking; picked = new Set(); }
    if (action === 'pick-empty') picked = new Set(open.filter(item => !current(item).response).map(item => item.id));
    if (action === 'pick-all') picked = new Set(open.map(item => item.id));
    if (action === 'pick-none') picked = new Set();
    if (action === 'batch') {
      if (!picked.size) { say(t('training.tick_some_days_first'), 'warning'); return; }
      for (const id of picked) draft(dayOf(id), { response: value });
    }
    render();
    const focus = day ? root.querySelector(`[data-day="${CSS.escape(day)}"] [data-value="${value ?? 'yes'}"]`) : root.querySelector(`button[data-training="${action}"]${value ? `[data-value="${value}"]` : ''}`);
    focus?.focus({ preventScroll: true });
  });
  window.addEventListener('beforeunload', event => { if (drafts.size) event.preventDefault(); });

  (async () => {
    try { data = await api('/me/training'); rpLiveRate.seed(data.attendance); render(); }
    catch (error) {
      if (error.status) signedOut(error);
      else root.innerHTML = '<section class="admin-card"><p>' + t('common.couldnt_load_refresh') + '</p></section>';
    }
  })();
})();
