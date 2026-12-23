'use strict';

// 可重用的個人月曆。頁面載入 /calendar.js 後，畫面上的 [data-calendar] 會自動顯示；動態產生的內容改呼叫 window.rpCalendar.mount(元素)。
// 選項：date 起始日期。資料一律由 /api/me/calendar 依登入者取得，元件不接受指定隊員。
window.rpCalendar = (() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const add = (date, days) => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
  const weekday = date => new Date(date).getUTCDay();
  const dateLabel = i18nDate;
  const local = iso => new Date(Date.parse(iso) + 8 * 3600000).toISOString();
  const timeLabel = i18nMoment;
  const taipeiToday = () => local(new Date().toISOString()).slice(0, 10);
  const responses = { yes: t('common.going'), maybe: t('common.maybe'), no: t('common.not_going'), none: t('common.no_answer') };
  const kinds = { boat: t('calendar.boat'), activity: t('common.activity'), race: t('common.race') };
  const closed = { cancelled: t('common.practice_cancelled'), season_closed: t('common.season_ended'), closed: t('common.answers_closed_right_now'), expired: t('common.closed_contact_staff_if_need_change') };

  async function api(path, payload) {
    const response = await fetch('/api' + path, { credentials: 'same-origin', cache: 'no-store',
      ...(payload ? { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) } : {}) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(i18nError(body, t('common.didnt_work_try_again_later'))), { status: response.status });
    return body;
  }

  // 事件的顏色代號與文字；short 供手機的窄格子使用。
  function look(entry) {
    const cancelled = entry.status === 'cancelled';
    if (entry.source !== 'practice') return { tone: entry.source, short: cancelled ? t('calendar.cancelled_short') : { boat: t('calendar.boat_short'), activity: t('calendar.activity_short'), race: t('calendar.race_short') }[entry.source], text: kinds[entry.source] + (cancelled ? t('common.cancelled_2') : ''), cancelled };
    const response = entry.intention.response ?? 'none';
    return { tone: response, short: cancelled ? t('calendar.cancelled_short') : { yes: t('calendar.going_short'), maybe: t('calendar.maybe_short'), no: t('calendar.not_going_short'), none: t('calendar.no_answer_short') }[response], text: t('calendar.practice_2') + (cancelled ? t('common.cancelled') : responses[response]), cancelled };
  }
  const when = entry => {
    if (entry.timePending) return t('common.time_announced');
    const last = entry.endDate !== entry.date ? ' – ' + dateLabel(entry.endDate) : '';
    if (entry.allDay) return last ? dateLabel(entry.date) + last : entry.source === 'practice' ? '' : t('calendar.time_not_set');
    return (last ? dateLabel(entry.date) + ' ' : '') + entry.startsAt + (last ? last + (entry.endsAt ? ' ' + entry.endsAt : '') : entry.endsAt ? '–' + entry.endsAt : '');
  };

  function mount(root, { date } = {}) {
    const today = taipeiToday();
    let selected = /^\d{4}-\d{2}-\d{2}$/.test(date ?? '') && !Number.isNaN(Date.parse(date)) ? date : today;
    let month = selected.slice(0, 7);
    let data = null;
    let draft = null; // 尚未儲存的意願：{ key, response, note }
    let notice = null;
    let request = 0;
    let loadedAt = 0;

    const gridStart = () => add(month + '-01', -weekday(month + '-01'));
    const nextMonth = step => { const value = new Date(month + '-01'); value.setUTCMonth(value.getUTCMonth() + step); return value.toISOString().slice(0, 7); };
    const gridEnd = () => { const last = add(nextMonth(1) + '-01', -1); return add(last, 6 - weekday(last)); };
    const on = day => (data?.entries ?? []).filter(entry => entry.date <= day && entry.endDate >= day);

    async function load() {
      const ticket = ++request;
      try {
        const next = await api('/me/calendar?from=' + gridStart() + '&to=' + gridEnd());
        if (ticket !== request) return; // 已切到其他月份
        data = next;
        loadedAt = Date.now();
      } catch (error) {
        if (ticket !== request) return;
        if ([401, 403].includes(error.status)) {
          root.innerHTML = `<section class="admin-card"><p>${error.status === 401 ? t('calendar.log_in_see_calendar') : esc(error.message)}</p><div class="admin-actions"><a class="button dark" href="${error.status === 401 ? '/home?next=' + encodeURIComponent(location.pathname + location.search) : '/home'}">${error.status === 401 ? t('common.log_in_sign_up_2') : t('common.go_member_home')}</a></div></section>`;
          return;
        }
        notice = { tone: 'error', text: t('calendar.couldnt_load_calendar_try_again_later') };
      }
      render();
    }

    function cell(day) {
      const entries = on(day);
      const label = dateLabel(day) + (day === today ? punct.comma + t('calendar.today') : '') + punct.comma + (entries.length ? entries.map(entry => look(entry).text + (entry.source === 'practice' ? '' : punct.comma + entry.title)).join(punct.semicolon) : t('calendar.nothing_planned'));
      const chips = entries.slice(0, 3).map(entry => { const { tone, short, cancelled } = look(entry); return `<span class="calendar-chip" data-tone="${tone}"${cancelled ? ' data-cancelled' : ''}><span class="calendar-short">${short}</span><span class="calendar-long">${entry.source === 'practice' ? t('calendar.practice_short', { short }) : esc(entry.title)}</span></span>`; }).join('');
      return `<button type="button" class="calendar-day" data-calendar-day="${day}" aria-pressed="${day === selected}" aria-label="${esc(label)}"${day === today ? ' data-today' : ''}${day.startsWith(month) ? '' : ' data-outside'}><span class="calendar-number">${Number(day.slice(8))}</span>${chips}${entries.length > 3 ? `<span class="calendar-more">+${entries.length - 3}</span>` : ''}</button>`;
    }

    function practiceDetail(entry) {
      const { intention } = entry;
      const editable = entry.canEdit && data.member.active;
      const current = draft?.key === entry.key ? draft : intention;
      const changed = current !== intention && (current.response !== intention.response || current.note !== intention.note);
      const period = intention.state === 'open' ? (intention.opens_at ? t('calendar.opened_opens_at_closes_closes_at', { opens_at: timeLabel(intention.opens_at), closes_at: timeLabel(intention.closes_at) }) : t('common.closes_closes_at', { closes_at: timeLabel(intention.closes_at) })) + (intention.extended ? t('common.extended_for_by_staff') : '')
        : intention.state === 'not_open' ? t('calendar.opens_opens_at_closes_closes_at', { opens_at: timeLabel(intention.opens_at), closes_at: timeLabel(intention.closes_at) }) : closed[intention.state] + (intention.state === 'expired' ? punct.open + timeLabel(intention.closes_at) + punct.close : '');
      return `<p>${t('calendar.my_answer')}<span class="training-chip" data-response="${intention.response ?? 'none'}">${responses[intention.response ?? 'none']}</span>${intention.by_staff ? ' <span class="admin-tag">' + t('common.entered_by_staff') + '</span>' : ''}</p>
${intention.notes ? `<p class="notice-body">${esc(intention.notes)}</p>` : ''}<p><small>${period}</small></p>
${editable ? `<div class="training-choices" role="group" aria-label="${t('calendar.change_my_answer')}">${['yes', 'maybe', 'no'].map(value => `<button type="button" data-calendar-response="${value}" data-response="${value}" aria-pressed="${current.response === value}">${responses[value]}</button>`).join('')}</div>
${current.response ? `<label class="training-note">${t('common.time_limits_notes_optional')}<input data-calendar-note maxlength="200" value="${esc(current.note)}" placeholder="${t('common.e_g_only_until_10_00')}" autocomplete="off"></label>` : ''}
<div class="admin-actions"><button type="button" data-calendar-save ${changed ? '' : 'disabled'}>${t('calendar.save_answer')}</button>${intention.response ? '<button type="button" class="subtle" data-calendar-clear>' + t('common.clear_my_answer') + '</button>' : ''}</div>`
        : (intention.note ? `<p>${t('common.note_note', { note: esc(intention.note) })}</p>` : '') + (!data.member.linked ? '<p>' + t('common.link_member_record_first') + '</p>' : data.member.active || intention.state !== 'open' ? '' : '<p>' + t('calendar.member_status_currently_inactive_so_cant') + '</p>')}`;
    }

    function detail(entry) {
      const { tone, text, cancelled } = look(entry);
      const place = entry.location ? `<br>${esc(entry.location)} <a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(entry.location)}" target="_blank" rel="noopener noreferrer">${t('common.map')}</a>` : '';
      return `<article class="calendar-entry" data-tone="${tone}" data-calendar-entry="${esc(entry.key)}"><h3>${esc(entry.title)}${entry.source === 'practice' ? '' : ` <span class="calendar-chip" data-tone="${tone}">${kinds[entry.source]}</span>`}</h3>
${cancelled ? '<p><strong>' + t('common.cancelled') + '</strong></p>' : ''}<p>${when(entry)}${place}</p>
${entry.source === 'practice' ? practiceDetail(entry) : `<div class="admin-actions"><a class="button subtle" href="${esc(entry.detailUrl)}">${entry.source === 'boat' ? t('calendar.view_seats_crew') : entry.canEdit ? t('calendar.view_details_change_registration') : t('calendar.view_details')}</a></div>`}${calendarLinks(entry.export)}</article>`;
    }

    function render() {
      const days = [];
      for (let day = gridStart(); day <= gridEnd(); day = add(day, 1)) days.push(day);
      const entries = on(selected);
      root.innerHTML = `<section class="admin-card calendar"><div class="calendar-head"><button type="button" class="subtle" data-calendar-step="-1" aria-label="${t('calendar.previous_month')}">‹</button><h2 aria-live="polite">${i18nMonth(month)}</h2>
<button type="button" class="subtle" data-calendar-step="1" aria-label="${t('calendar.next_month')}">›</button><button type="button" class="subtle" data-calendar-today>${t('calendar.today')}</button></div>
<div class="calendar-grid">${i18nWeekdays().map(name => `<span class="calendar-weekday" aria-hidden="true">${name}</span>`).join('')}${days.map(cell).join('')}</div>
<p class="calendar-legend"><span>${t('calendar.practice_3')}</span>${Object.entries(responses).map(([key, name]) => `<span class="calendar-chip" data-tone="${key}">${name}</span>`).join('')}<span>${t('calendar.other')}</span>${['boat', 'activity', 'race'].map(key => `<span class="calendar-chip" data-tone="${key}">${kinds[key]}</span>`).join('')}</p>
${data?.incomplete ? '<p>' + t('calendar.some_items_couldnt_loaded_refresh_later') + '</p>' : ''}</section>
<section class="admin-card calendar-panel" aria-live="polite"><h2>${dateLabel(selected)}${selected === today ? ' ' + t('calendar.today') : ''}</h2>${notice ? `<div data-inline-status data-tone="${notice.tone}" role="status">${esc(notice.text)}</div>` : ''}
${!data ? '<p>' + t('common.loading') + '</p>' : entries.length ? entries.map(detail).join('') : '<p>' + t('calendar.nothing_planned_on_day') + '</p>'}</section>`;
    }

    // 有未儲存的意願時先確認，避免換日期或月份就消失。
    function leave() {
      if (draft && !confirm(t('calendar.answer_isnt_saved_yet_discard_change'))) return false;
      draft = null;
      notice = null;
      return true;
    }
    async function save(entry, change) {
      root.querySelectorAll('.calendar-panel button').forEach(button => { button.disabled = true; });
      try {
        await api('/me/training/intentions', { items: [{ day_id: entry.intention.day_id, version: entry.intention.version, ...change }] });
        notice = { tone: 'success', text: change.response ? t('calendar.answer_saved') : t('calendar.cleared_back_no_answer') };
        draft = null;
        root.dispatchEvent(new CustomEvent('rp:intention', { bubbles: true })); // 供首頁更新摘要
      } catch (error) {
        notice = { tone: 'error', text: error.status ? error.message : t('calendar.cant_connect_so_isnt_saved_yet') };
        if (error.status === 409) draft = null; // 狀態已變更，重新載入最新內容
        if (!error.status) { render(); return; }
      }
      await load();
    }

    root.addEventListener('input', event => {
      if (!event.target.matches('[data-calendar-note]') || !draftFor(event.target)) return;
      draft.note = event.target.value;
      root.querySelector('[data-calendar-save]').disabled = false;
    });
    const entryOf = element => data.entries.find(entry => entry.key === element.closest('[data-calendar-entry]')?.dataset.calendarEntry);
    function draftFor(element) {
      const entry = entryOf(element);
      if (entry && draft?.key !== entry.key) draft = { key: entry.key, response: entry.intention.response, note: entry.intention.note };
      return entry;
    }
    root.addEventListener('click', async event => {
      const button = event.target.closest('button');
      if (!button || !root.contains(button)) return;
      const { calendarDay, calendarStep, calendarToday, calendarResponse, calendarSave, calendarClear } = button.dataset;
      if (calendarStep || calendarToday !== undefined) {
        if (!leave()) return;
        month = calendarStep ? nextMonth(Number(calendarStep)) : today.slice(0, 7);
        selected = month === today.slice(0, 7) ? today : month + '-01';
        data = data && { ...data, entries: [] };
        render();
        root.querySelector(calendarStep ? `[data-calendar-step="${calendarStep}"]` : '[data-calendar-today]').focus({ preventScroll: true });
        await load();
      } else if (calendarDay) {
        if (calendarDay === selected || !leave()) return;
        selected = calendarDay;
        const moved = !calendarDay.startsWith(month);
        if (moved) month = calendarDay.slice(0, 7);
        render();
        root.querySelector(`[data-calendar-day="${calendarDay}"]`)?.focus({ preventScroll: true });
        if (moved) await load();
      } else if (calendarResponse && draftFor(button)) {
        draft.response = calendarResponse;
        notice = null;
        render();
        root.querySelector(`[data-calendar-response="${calendarResponse}"]`)?.focus({ preventScroll: true });
      } else if (calendarSave !== undefined && draftFor(button)) await save(entryOf(button), { response: draft.response, note: draft.note });
      else if (calendarClear !== undefined && confirm(t('calendar.clear_answer_for_day'))) await save(entryOf(button), { response: null });
    });
    // 從活動頁或其他視窗回來時取得最新內容；編輯中不打斷。
    document.addEventListener('visibilitychange', () => { if (!document.hidden && root.isConnected && data && !draft && Date.now() - loadedAt > 30000) void load(); });
    return load();
  }

  for (const element of document.querySelectorAll('[data-calendar]')) void mount(element, { date: new URL(location.href).searchParams.get('date') });
  return { mount };
})();
