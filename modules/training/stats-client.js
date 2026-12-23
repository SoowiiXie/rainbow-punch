'use strict';

// 可重用的本人出席統計。頁面載入 /attendance.js 後，[data-my-attendance] 會自動顯示；動態產生的內容改呼叫 window.rpAttendance.mount(元素, { compact: true })。
// compact 只顯示進行中賽季的賽季出席率與連結，供隊員首頁使用。資料一律依登入者取得，元件不接受指定隊員。
window.rpAttendance = (() => {
  async function load(query = '') {
    const response = await fetch('/api/me/training/stats' + (query ? '?' + query : ''), { credentials: 'same-origin', cache: 'no-store' });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(i18nError(body, t('training.attendance_statistics_arent_available_right_now'))), { status: response.status });
    return body;
  }

  function compactMarkup({ seasons, period, days, stats, linked }) {
    const season = seasons.find(item => item.id === period?.season_ids[0]);
    if (!linked) return '<div class="attendance-compact"><strong>—</strong><p>' + t('common.link_member_record_first') + '</p><a href="/attendance">' + t('training.view_attendance') + '</a></div>';
    if (!stats) return '<div class="attendance-compact"><p>' + t('training.no_season_running_right_now') + '</p><a href="/attendance">' + t('training.view_attendance') + '</a></div>';
    return `<div class="attendance-compact"><h3>${t('training.attendance_esc_season_attendance', { attendance_esc: attendanceEsc(season.name) })}</h3><strong>${attendancePercent(stats.season_rate)}</strong><p>${stats.season_rate.days ? `${t('training.came_present_held_confirmed_day', { present: stats.present, held: days.held })}` : t('training.no_confirmed_practice_days_yet')}${days.pending ? `<br>${t('training.pending_more_not_confirmed_yet', { pending: days.pending })}` : ''}</p><p><small>${t('training.provisional_calculation_for_training_reference_o')}</small></p><a href="/attendance">${t('training.see_full_record_how_its_calculated')}</a></div>`;
  }

  function markup(data) {
    const { stats, days, history } = data;
    return `<section class="admin-card">${attendancePeriodForm(data)}<div data-attendance-status role="status"></div></section>
${stats ? `<section class="admin-card" aria-live="polite">${attendanceStatCards(data)}${days.pending ? `<p><small>${t('training.pending_practice_day_hasnt_been_confirmed', { pending: days.pending })}</small></p>` : ''}${attendanceBasis()}</section>
<section class="admin-card"><h2>${t('training.history')}</h2><p><small>${t('training.staff_confirm_attendance_after_practice_not')}</small></p>${attendanceHistory(history)}</section>`
      : `<section class="admin-card"><p>${!data.linked ? t('common.link_member_record_first') : data.seasons.length ? t('training.no_season_running_choose_another_season') : t('training.there_no_seasons_yet_attendance_will')}</p>${attendanceBasis()}</section>`}`;
  }

  function mount(root, { compact = false } = {}) {
    let query = '';
    let request = 0;
    async function refresh(next = query) {
      const ticket = ++request;
      try {
        const data = await load(next);
        if (ticket !== request) return;
        query = next;
        root.innerHTML = compact ? compactMarkup(data) : markup(data);
      } catch (error) {
        if (ticket !== request) return;
        const status = root.querySelector('[data-attendance-status]');
        const text = error.status ? error.message : t('common.cant_connect_try_again_later');
        if (status && ![401, 403].includes(error.status)) { status.dataset.inlineStatus = ''; status.dataset.tone = 'error'; status.textContent = text; return; }
        const signIn = error.status === 401;
        root.innerHTML = compact ? `<p>${attendanceEsc(text)}</p>` : `<section class="admin-card"><p>${signIn ? t('training.log_in_see_attendance') : attendanceEsc(text)}</p><div class="admin-actions"><a class="button dark" href="${signIn ? '/home?next=/attendance' : '/home'}">${signIn ? t('common.log_in_sign_up_2') : t('common.go_member_home')}</a></div></section>`;
      }
    }
    function submit(form) {
      try { void refresh(attendancePeriodQuery(form)); }
      catch (error) { const status = root.querySelector('[data-attendance-status]'); status.dataset.inlineStatus = ''; status.dataset.tone = 'warning'; status.textContent = error.message; }
    }
    root.addEventListener('change', event => {
      const form = event.target.closest('[data-attendance-period]');
      if (form && event.target.name === 'mode' && attendancePeriodChange(form)) submit(form);
    });
    root.addEventListener('submit', event => { if (event.target.matches('[data-attendance-period]')) { event.preventDefault(); submit(event.target); } });
    return refresh();
  }

  for (const element of document.querySelectorAll('[data-my-attendance]')) void mount(element, { compact: element.dataset.myAttendance === 'compact' });
  return { mount };
})();
