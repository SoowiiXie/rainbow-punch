'use strict';

// 可重用的個人月曆。頁面載入 /calendar.js 後，畫面上的 [data-calendar] 會自動顯示；動態產生的內容改呼叫 window.rpCalendar.mount(元素)。
// 點日期跳出小視窗，按一次就送出意願。選項：date 起始日期，載入後直接打開那一天。資料一律由 /api/me/calendar 依登入者取得，元件不接受指定隊員。
window.rpCalendar = (() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const add = (date, days) => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
  const weekday = date => new Date(date).getUTCDay();
  const dateLabel = i18nDate;
  const local = iso => new Date(Date.parse(iso) + 8 * 3600000).toISOString();
  const timeLabel = i18nMoment;
  const taipeiToday = () => local(new Date().toISOString()).slice(0, 10);
  const responses = { yes: t('common.going'), maybe: t('common.maybe'), no: t('common.not_going'), none: t('common.no_answer') };
  const attended = { present: t('training.present'), no_show: t('calendar.missed_short'), excused: t('calendar.excused_short') };
  const pin = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 21c4.5-4.6 7-8 7-11a7 7 0 0 0-14 0c0 3 2.5 6.4 7 11Z"/><circle cx="12" cy="10" r="2.5"/></svg>';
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
    // 已過去的練習日看出席結果；還沒確認出席、也沒填過意願時只寫「練習」，不再顯示「未填」。
    const result = !cancelled && { present: ['yes', t('calendar.attended_short')], no_show: ['no', t('calendar.missed_short')], excused: ['maybe', t('calendar.excused_short')] }[entry.attendance];
    if (result) return { tone: result[0], short: result[1], text: t('calendar.practice_2') + attended[entry.attendance], cancelled };
    const response = entry.intention.response ?? 'none';
    if (!cancelled && response === 'none' && entry.date < taipeiToday()) return { tone: 'none', short: t('calendar.practice'), text: t('calendar.practice'), cancelled };
    return { tone: response, short: cancelled ? t('calendar.cancelled_short') : { yes: t('calendar.going_short'), maybe: t('calendar.maybe_short'), no: t('calendar.not_going_short'), none: t('calendar.no_answer_short') }[response], text: t('calendar.practice_2') + (cancelled ? t('common.cancelled') : responses[response]), cancelled };
  }
  const when = entry => {
    if (entry.timePending) return entry.date < taipeiToday() ? '' : t('common.time_announced'); // 已過去的練習不再寫「時間待公布」
    const last = entry.endDate !== entry.date ? ' – ' + dateLabel(entry.endDate) : '';
    if (entry.allDay) return last ? dateLabel(entry.date) + last : entry.source === 'practice' ? '' : t('calendar.time_not_set');
    return (last ? dateLabel(entry.date) + ' ' : '') + entry.startsAt + (last ? last + (entry.endsAt ? ' ' + entry.endsAt : '') : entry.endsAt ? '–' + entry.endsAt : '');
  };

  function mount(root, { date } = {}) {
    const today = taipeiToday();
    let selected = /^\d{4}-\d{2}-\d{2}$/.test(date ?? '') && !Number.isNaN(Date.parse(date)) ? date : today;
    let month = selected.slice(0, 7);
    let data = null;
    let draft = null; // 尚未儲存的備註：{ key, note }
    let view = null;
    let dialog = null;
    let openFirst = selected === date; // 網址指定日期時，載入後直接打開那一天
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
          view = dialog = null;
          root.innerHTML = `<section class="admin-card"><p>${error.status === 401 ? t('calendar.log_in_see_calendar') : esc(error.message)}</p><div class="admin-actions"><a class="button dark" href="${error.status === 401 ? '/home?next=' + encodeURIComponent(location.pathname + location.search) : '/home'}">${error.status === 401 ? t('common.log_in_sign_up_2') : t('common.go_member_home')}</a></div></section>`;
          return;
        }
        notice = { tone: 'error', text: t('calendar.couldnt_load_calendar_try_again_later') };
      }
      render();
      if (openFirst && data) { openFirst = false; open(selected); }
    }

    // 月曆與小視窗分開更新，重畫月曆不會關掉視窗。
    function frame() {
      root.innerHTML = '<div data-calendar-view></div><dialog class="sheet" data-calendar-dialog aria-labelledby="calendar-sheet-title"></dialog>';
      [view, dialog] = root.children;
      dialog.addEventListener('cancel', event => { if (!leave()) event.preventDefault(); });
      dialog.addEventListener('close', () => { draft = null; notice = null; root.querySelector(`[data-calendar-day="${selected}"]`)?.focus({ preventScroll: true }); });
    }
    function open(day) {
      selected = day;
      notice = null;
      rpLiveRate.ensure();
      renderSheet();
      dialog.showModal();
    }

    function cell(day) {
      const entries = on(day);
      const label = dateLabel(day) + (day === today ? punct.comma + t('calendar.today') : '') + punct.comma + (entries.length ? entries.map(entry => look(entry).text + (entry.source === 'practice' ? '' : punct.comma + entry.title)).join(punct.semicolon) : t('calendar.nothing_planned'));
      const outside = !day.startsWith(month);
      const chips = (outside ? [] : entries).slice(0, 3).map(entry => { const { tone, short, cancelled } = look(entry); return `<span class="calendar-chip" data-tone="${tone}"${cancelled ? ' data-cancelled' : ''}><span class="calendar-short">${short}</span><span class="calendar-long">${entry.source === 'practice' ? t('calendar.practice_short', { short }) : esc(entry.title)}</span></span>`; }).join('');
      return `<button type="button" class="calendar-day" data-calendar-day="${day}" aria-haspopup="dialog" aria-label="${esc(label)}"${day === today ? ' data-today' : ''}${outside ? ' data-outside' : ''}><span class="calendar-number">${Number(day.slice(8))}</span>${chips}${!outside && entries.length > 3 ? `<span class="calendar-more">+${entries.length - 3}</span>` : ''}</button>`;
    }

    function practiceDetail(entry) {
      const { intention } = entry;
      const editable = entry.canEdit && data.member.active;
      const note = draft?.key === entry.key ? draft.note : intention.note;
      const period = intention.state === 'open' ? (intention.opens_at ? t('calendar.opened_opens_at_closes_closes_at', { opens_at: timeLabel(intention.opens_at), closes_at: timeLabel(intention.closes_at) }) : t('common.closes_closes_at', { closes_at: timeLabel(intention.closes_at) })) + (intention.extended ? t('common.extended_for_by_staff') : '')
        : intention.state === 'not_open' ? t('calendar.opens_opens_at_closes_closes_at', { opens_at: timeLabel(intention.opens_at), closes_at: timeLabel(intention.closes_at) }) : closed[intention.state] + (intention.state === 'expired' ? punct.open + timeLabel(intention.closes_at) + punct.close : '');
      return `${attended[entry.attendance] ? `<p>${t('calendar.attendance_record')}<span class="training-chip" data-response="${look(entry).tone}">${attended[entry.attendance]}</span></p>` : ''}${!editable || !intention.response ? `<p>${t('calendar.my_answer')}<span class="training-chip" data-response="${intention.response ?? 'none'}">${responses[intention.response ?? 'none']}</span>${intention.by_staff ? ' <span class="admin-tag">' + t('common.entered_by_staff') + '</span>' : ''}</p>` : intention.by_staff ? '<p><span class="admin-tag">' + t('common.entered_by_staff') + '</span></p>' : ''}
${intention.notes ? `<p class="notice-body">${esc(intention.notes)}</p>` : ''}<p><small>${period}</small></p>
${editable ? `<div class="training-choices" role="group" aria-label="${t('calendar.change_my_answer')}"${intention.response ? '' : ' data-empty'}>${['yes', 'maybe', 'no'].map(value => `<button type="button" data-calendar-response="${value}" data-response="${value}" aria-pressed="${intention.response === value}">${responses[value]}</button>`).join('')}</div>
${intention.response ? `<details class="calendar-note"${note ? ' open' : ''}><summary>${t('common.time_limits_notes_optional')}</summary><div class="training-note"><input data-calendar-note maxlength="200" value="${esc(note)}" placeholder="${t('common.e_g_only_until_10_00')}" aria-label="${t('common.time_limits_notes_optional')}" autocomplete="off"><button type="button" data-calendar-save ${note === intention.note ? 'disabled' : ''}>${t('calendar.save_note')}</button></div></details>
<button type="button" class="calendar-clear" data-calendar-clear>${t('common.clear_my_answer')}</button>` : ''}`
        : (intention.note ? `<p>${t('common.note_note', { note: esc(intention.note) })}</p>` : '') + (!data.member.linked ? '<p>' + t('common.link_member_record_first') + '</p>' : data.member.active || intention.state !== 'open' ? '' : '<p>' + t('calendar.member_status_currently_inactive_so_cant') + '</p>')}`;
    }

    function detail(entry) {
      const { tone, text, cancelled } = look(entry);
      const map = entry.location ? `<a class="button subtle calendar-map" href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(entry.location)}" target="_blank" rel="noopener noreferrer">${pin}${t('common.map')}</a>` : '';
      const schedule = [when(entry), entry.location && esc(practiceVenueLabel(entry.location))].filter(Boolean).join(' · ');
      return `<article class="calendar-entry" data-tone="${tone}" data-calendar-entry="${esc(entry.key)}"><h3>${esc(entry.title)}${entry.source === 'practice' ? '' : ` <span class="calendar-kind">${kinds[entry.source]}</span>`}</h3>
${cancelled ? '<p><strong>' + t('common.cancelled') + '</strong></p>' : ''}${schedule ? `<p>${schedule}</p>` : ''}
${entry.source === 'practice' ? practiceDetail(entry) : ''}<div class="calendar-links">${entry.source === 'practice' ? '' : `<a class="button dark calendar-detail-link" href="${esc(entry.detailUrl)}">${entry.source === 'boat' ? t('calendar.view_seats_crew') : entry.canEdit ? t('calendar.view_details_change_registration') : t('calendar.view_details')}</a>`}${calendarLinks(entry.export)}${map}</div></article>`;
    }

    function render() {
      const days = [];
      for (let day = gridStart(); day <= gridEnd(); day = add(day, 1)) days.push(day);
      if (!view) frame();
      view.innerHTML = `<section class="admin-card calendar"><div class="calendar-head"><button type="button" class="subtle" data-calendar-step="-1" aria-label="${t('calendar.previous_month')}">‹</button><h2 aria-live="polite"><span class="sr-only">${i18nMonth(month)}</span><b aria-hidden="true">${month.slice(5)}</b><span class="calendar-month" aria-hidden="true"><span>${i18nMonthName(month)}</span><span>${month.slice(0, 4)}</span></span></h2>
<button type="button" class="subtle" data-calendar-step="1" aria-label="${t('calendar.next_month')}">›</button><button type="button" class="subtle" data-calendar-today>${t('calendar.today')}</button></div>
<div class="calendar-grid">${i18nWeekdays().map(name => `<span class="calendar-weekday" aria-hidden="true">${name}</span>`).join('')}${days.map(cell).join('')}</div>
<div class="calendar-legend"><div><span>${t('calendar.practice_3')}</span>${Object.entries(responses).map(([key, name]) => `<span class="calendar-chip" data-tone="${key}">${name}</span>`).join('')}</div><div><span>${t('calendar.other')}</span>${['boat', 'activity', 'race'].map(key => `<span class="calendar-chip" data-tone="${key}">${kinds[key]}</span>`).join('')}</div></div>
${!data && notice ? `<div data-inline-status data-tone="${notice.tone}" role="status">${esc(notice.text)}</div>` : ''}${data?.incomplete ? '<p>' + t('calendar.some_items_couldnt_loaded_refresh_later') + '</p>' : ''}</section>`;
      if (dialog.open) renderSheet();
    }

    // 點日期後的小視窗。欠款提醒只在本人送出意願後出現，不影響已送出的內容。
    function renderSheet() {
      const entries = on(selected);
      const owed = notice?.owed?.total ? `<div class="sheet-owed"><p>${t('calendar.still_owe_please_pay', { amount: 'NT$ ' + notice.owed.total.toLocaleString('en-US') })}</p><a class="button subtle" href="/fees">${t('fees.go_payments')}</a></div>` : '';
      const next = !notice?.filled ? '' : notice.next ? `<button type="button" class="sheet-next" data-calendar-next="${notice.next}">${t('calendar.next_unanswered_date', { date: dateLabel(notice.next) })}</button>` : `<p class="sheet-done">${t('calendar.all_answered')}</p>`;
      dialog.innerHTML = `<div class="sheet-head"><h2 id="calendar-sheet-title">${dateLabel(selected)}${selected === today ? ' ' + t('calendar.today') : ''}</h2><button type="button" class="sheet-close" data-calendar-close aria-label="${t('common.close')}">✕</button></div>
${data?.member.active && entries.some(entry => entry.source === 'practice' && entry.canEdit) ? rpLiveRate.markup() : ''}<div role="status">${notice ? `<div data-inline-status data-tone="${notice.tone}">${esc(notice.text)}</div>${owed}${next}` : ''}</div>
${!data ? '<p>' + t('common.loading') + '</p>' : entries.length ? entries.map(detail).join('') : '<p>' + t('calendar.nothing_planned_on_day') + '</p>'}`;
    }

    const unanswered = days => days?.find(day => day.state === 'open' && !day.response);
    // 換到某一天的小視窗，跨月時先載入該月。
    async function goTo(day) {
      draft = null;
      notice = null;
      selected = day;
      if (!day.startsWith(month)) { month = day.slice(0, 7); await load(); }
      if (dialog.open) { renderSheet(); dialog.scrollTo({ top: 0 }); } else open(day);
    }
    // 首頁的待辦按下後，從第一個還沒填的練習日開始逐日填。
    root.addEventListener('rp:answer', async () => {
      const first = await api('/me/training').then(({ days }) => unanswered(days)).catch(() => null);
      if (first) await goTo(first.practice_date); else location.href = '/training';
    });
    // 有未儲存的備註時先確認，避免關閉視窗就消失。
    function leave() {
      if (draft && !confirm(t('calendar.answer_isnt_saved_yet_discard_change'))) return false;
      draft = null;
      notice = null;
      return true;
    }
    async function save(entry, change) {
      dialog.querySelectorAll('button').forEach(button => { button.disabled = true; });
      try {
        const { owed, days, attendance } = await api('/me/training/intentions', { items: [{ day_id: entry.intention.day_id, version: entry.intention.version, ...change }] });
        notice = { tone: 'success', text: change.response ? t('calendar.answer_saved') : t('calendar.cleared_back_no_answer'), owed: change.response ? owed : null, filled: Boolean(change.response), next: unanswered(days)?.practice_date };
        draft = null;
        rpLiveRate.update(attendance); // 存檔成功才更新出席率
        root.dispatchEvent(new CustomEvent('rp:intention', { bubbles: true })); // 供首頁更新摘要
      } catch (error) {
        notice = { tone: 'error', text: error.status ? error.message : t('calendar.cant_connect_so_isnt_saved_yet') };
        if (error.status === 409) draft = null; // 狀態已變更，重新載入最新內容
        if (!error.status) { renderSheet(); return; }
      }
      await load();
    }

    const entryOf = element => data.entries.find(entry => entry.key === element.closest('[data-calendar-entry]')?.dataset.calendarEntry);
    root.addEventListener('input', event => {
      const entry = event.target.matches('[data-calendar-note]') && entryOf(event.target);
      if (!entry) return;
      const changed = event.target.value !== entry.intention.note;
      draft = changed ? { key: entry.key, note: event.target.value } : null;
      dialog.querySelector('[data-calendar-save]').disabled = !changed;
    });
    // 按下就送出；已打好的備註一起存。
    async function answer(entry, response) {
      const note = draft?.key === entry.key ? draft.note : entry.intention.note;
      if (response === entry.intention.response && note === entry.intention.note) return;
      await save(entry, { response, note });
      dialog?.querySelector(`[data-calendar-response="${response}"]`)?.focus({ preventScroll: true });
      dialog?.scrollTo({ top: 0 });
    }
    // 換月份：按鈕與左右滑共用。位移小於頁面邊距，不會讓畫面變寬。
    function turn(next) {
      const from = next > month ? 14 : -14;
      const moved = next !== month;
      month = next;
      selected = month === today.slice(0, 7) ? today : month + '-01';
      data = data && { ...data, entries: [] };
      render();
      if (moved && !matchMedia('(prefers-reduced-motion: reduce)').matches) view.animate?.([{ opacity: 0.35, transform: `translateX(${from}px)` }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'ease-out' });
      return load();
    }
    // 在月曆上往左滑是下個月、往右滑是上個月。明顯橫向才算，不影響上下捲動與點日期；螢幕最邊緣留給手機的返回手勢。
    let swipe = null;
    root.addEventListener('touchstart', event => {
      const [{ clientX: x, clientY: y }] = event.touches;
      swipe = event.touches.length === 1 && !dialog?.open && event.target.closest('.calendar-head,.calendar-grid') && x > 20 && x < innerWidth - 20 ? { x, y } : null;
    }, { passive: true });
    root.addEventListener('touchcancel', () => { swipe = null; });
    root.addEventListener('touchend', event => {
      if (!swipe || event.touches.length) return;
      const x = event.changedTouches[0].clientX - swipe.x, y = event.changedTouches[0].clientY - swipe.y;
      swipe = null;
      if (Math.abs(x) >= 48 && Math.abs(x) > Math.abs(y) * 2) void turn(nextMonth(x < 0 ? 1 : -1));
    });
    root.addEventListener('click', async event => {
      if (calendarExportClick(event)) return;
      if (event.target === dialog) { if (leave()) dialog.close(); return; } // 點視窗外面
      const button = event.target.closest('button');
      if (!button || !root.contains(button)) return;
      const { calendarDay, calendarStep, calendarToday, calendarResponse, calendarSave, calendarClear, calendarClose, calendarNext } = button.dataset;
      if (calendarStep || calendarToday !== undefined) {
        const loading = turn(calendarStep ? nextMonth(Number(calendarStep)) : today.slice(0, 7));
        root.querySelector(calendarStep ? `[data-calendar-step="${calendarStep}"]` : '[data-calendar-today]').focus({ preventScroll: true });
        await loading;
      } else if (calendarDay) {
        open(calendarDay);
        if (!calendarDay.startsWith(month)) { month = calendarDay.slice(0, 7); await load(); }
      } else if (calendarNext) { if (leave()) await goTo(calendarNext); }
      else if (calendarClose !== undefined) { if (leave()) dialog.close(); }
      else if (calendarResponse) await answer(entryOf(button), calendarResponse);
      else if (calendarSave !== undefined) await answer(entryOf(button), entryOf(button).intention.response);
      else if (calendarClear !== undefined && confirm(t('calendar.clear_answer_for_day'))) await save(entryOf(button), { response: null });
    });
    // 從活動頁或其他視窗回來時取得最新內容；編輯中不打斷。
    document.addEventListener('visibilitychange', () => { if (!document.hidden && root.isConnected && data && view && !draft && Date.now() - loadedAt > 30000) void load(); });
    return load();
  }

  for (const element of document.querySelectorAll('[data-calendar]')) void mount(element, { date: new URL(location.href).searchParams.get('date') });
  return { mount };
})();
