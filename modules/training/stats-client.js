'use strict';

// 可重用的本人出席統計。頁面載入 /attendance.js 後，[data-my-attendance] 會自動顯示；動態產生的內容改呼叫 window.rpAttendance.mount(元素, { compact: true })。
// compact 只顯示進行中賽季的賽季出席率與連結，供隊員首頁使用。資料一律依登入者取得，元件不接受指定隊員。
window.rpAttendance = (() => {
  async function load(query = '') {
    const response = await fetch('/api/me/training/stats' + (query ? '?' + query : ''), { credentials: 'same-origin', cache: 'no-store' });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(body.error ?? '出席統計暫時無法載入，請稍後再試。'), { status: response.status });
    return body;
  }

  function compactMarkup({ seasons, period, days, stats }) {
    const season = seasons.find(item => item.id === period?.season_ids[0]);
    if (!stats) return '<div class="attendance-compact"><p>目前沒有進行中的賽季。</p><a href="/attendance">查看出席紀錄</a></div>';
    return `<div class="attendance-compact"><h3>${attendanceEsc(season.name)}・賽季出席率</h3><strong>${attendancePercent(stats.season_rate)}</strong><p>${stats.season_rate.days ? `出席 ${stats.present} 日／已確認的練習 ${days.held} 日` : '還沒有已確認的練習日'}${days.pending ? `<br>另有 ${days.pending} 日尚未確認` : ''}</p><p><small>暫定口徑，只供訓練參考。</small></p><a href="/attendance">查看完整紀錄與算法</a></div>`;
  }

  function markup(data) {
    const { stats, days, history } = data;
    return `<section class="admin-card">${attendancePeriodForm(data)}<div data-attendance-status role="status"></div></section>
${stats ? `<section class="admin-card" aria-live="polite">${attendanceStatCards(data)}${days.pending ? `<p><small>有 ${days.pending} 日練習還沒由幹部確認，確認後數字會改變。</small></p>` : ''}${attendanceBasis()}</section>
<section class="admin-card"><h2>歷史紀錄</h2><p><small>由幹部在練習後確認。「尚未確認」不算出席也不算缺席；內容有誤請聯絡幹部更正。</small></p>${attendanceHistory(history)}</section>`
      : `<section class="admin-card"><p>${data.seasons.length ? '目前沒有進行中的賽季，請在上方選擇其他賽季或日期。' : '還沒有任何賽季，賽季開始後會顯示你的出席統計。'}</p>${attendanceBasis()}</section>`}`;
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
        const text = error.status ? error.message : '無法連線，請稍後再試。';
        if (status && ![401, 403].includes(error.status)) { status.dataset.inlineStatus = ''; status.dataset.tone = 'error'; status.textContent = text; return; }
        const signIn = error.status === 401;
        root.innerHTML = compact ? `<p>${attendanceEsc(text)}</p>` : `<section class="admin-card"><p>${signIn ? '請先登入，再查看自己的出席統計。' : attendanceEsc(text)}</p><div class="admin-actions"><a class="button dark" href="${signIn ? '/home?next=/attendance' : '/home'}">${signIn ? '登入或註冊' : '前往隊員首頁'}</a></div></section>`;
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
