'use strict';

// 可重用的本人出席統計。頁面載入 /attendance.js 後，[data-my-attendance] 會自動顯示；動態產生的內容改呼叫 window.rpAttendance.mount(元素, { compact: true })。
// compact 只顯示即時出席率（live-rate.js）與連結，供隊員首頁使用。資料一律依登入者取得，元件不接受指定隊員。
window.rpAttendance = (() => {
  const basis = [t('training.live_basis_done'), t('training.live_basis_ahead'), t('training.live_basis_skip'), t('training.live_basis_reference')];
  async function load(query = '') {
    const response = await fetch('/api/me/training/stats' + (query ? '?' + query : ''), { credentials: 'same-origin', cache: 'no-store' }).catch(() => { throw new Error(t('common.cant_connect_try_again_later')); });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(i18nError(body, t('training.attendance_statistics_arent_available_right_now'))), { status: response.status });
    return body;
  }

  // 整張小卡可點，算法與正式紀錄都在 /attendance。
  const compactMarkup = ({ linked }) => linked ? `<a class="attendance-compact" href="/attendance"><h2 class="sr-only">${t('home.seasons_attendance')}</h2>${rpLiveRate.markup()}</a>` : `<p>${t('common.link_member_record_first')}</p>`;

  const historyPageSize = 10;
  function historyPage(history, requested = 1) {
    const pages = Math.max(1, Math.ceil(history.length / historyPageSize));
    const page = Math.min(pages, Math.max(1, requested));
    return attendanceHistory(history.slice((page - 1) * historyPageSize, page * historyPageSize)) + (pages > 1 ? `<div class="admin-actions member-page-controls"><button type="button" class="subtle" data-history-page="${page - 1}" ${page === 1 ? 'disabled' : ''}>${t('common.previous')}</button><span role="status">${t('common.page_page_pages', { page, pages })}</span><button type="button" class="subtle" data-history-page="${page + 1}" ${page === pages ? 'disabled' : ''}>${t('common.next')}</button></div>` : '');
  }

  // 上方是所選期間的即時出席率；下方是已完成的正式紀錄，只列天數，避免同一頁出現兩種百分比。
  function markup(data) {
    const { stats, days, history } = data;
    return `<section class="admin-card live-card">${attendancePeriodForm(data)}<div data-attendance-status role="status"></div>
${stats ? `${rpLiveRate.markup()}<details class="attendance-basis"><summary>${t('training.live_how')}</summary><ul>${basis.map(text => `<li>${text}</li>`).join('')}</ul></details></section>
<section class="admin-card"><h2>${t('training.official_records')}</h2><p><small>${t('training.official_records_note')}</small></p>${attendanceStatCards(data, { rates: false })}${days.pending ? `<p><small>${t('training.pending_practice_day_hasnt_been_confirmed', { pending: days.pending })}</small></p>` : ''}</section>
<section class="admin-card" data-attendance-history><h2 tabindex="-1">${t('training.history')}${punct.open}${history.length}${punct.close}</h2><p><small>${t('training.staff_confirm_attendance_after_practice_not')}</small></p><div data-history-list>${historyPage(history)}</div></section>`
      : `<p>${!data.linked ? t('common.link_member_record_first') : data.seasons.length ? t('training.no_season_running_choose_another_season') : t('training.there_no_seasons_yet_attendance_will')}</p></section>`}`;
  }

  function mount(root, { compact = false } = {}) {
    let query = '';
    let history = [];
    let request = 0;
    let current = ''; // 進行中的賽季；選到其他期間時標題不能寫「本季」
    async function refresh(next = query) {
      const ticket = ++request;
      const mark = rpLiveRate.mark();
      try {
        const data = await load(next);
        if (ticket !== request) return;
        query = next;
        history = data.history ?? [];
        if (data.is_default) current = data.period?.season_ids.join() ?? '';
        const season = !data.period?.from && data.period?.season_ids.join() === current;
        rpLiveRate.seed(data.live, mark, season ? undefined : t('training.live_other_period'));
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
    root.addEventListener('click', event => {
      const paging = event.target.closest('[data-history-page]');
      if (!paging) return;
      const section = paging.closest('[data-attendance-history]');
      section.querySelector('[data-history-list]').innerHTML = historyPage(history, Number(paging.dataset.historyPage));
      section.querySelector('h2').focus({ preventScroll: true });
      section.scrollIntoView({ block: 'start' });
    });
    root.addEventListener('submit', event => { if (event.target.matches('[data-attendance-period]')) { event.preventDefault(); submit(event.target); } });
    return refresh();
  }

  for (const element of document.querySelectorAll('[data-my-attendance]')) void mount(element, { compact: element.dataset.myAttendance === 'compact' });
  return { mount };
})();
