'use strict';

// 隊員首頁畫面。資料與規則都在別處，改版面、文字與順序只需要改這個檔案與 shared/site.css 的「隊員首頁」段落：
//   個人摘要、提醒、活動、公告 → GET /api/me/home（modules/home/summary.js）
//   天氣 → riverDayForecast()（modules/river/forecast.js），地點由摘要提供
//   船次、月曆、出席率 → window.rpBoats、rpCalendar、rpAttendance 元件，各自取資料、處理空狀態
// 登入、註冊與返回頁由 modules/members/client.js 處理，登入後呼叫 window.rpHome.mount(元素)。
window.rpHome = (() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const dateLabel = i18nDate;
  const noticeLimit = 4;
  const scopes = { member: t('home.team'), staff: t('home.staff'), public: t('home.public') };

  async function load() {
    const response = await fetch('/api/me/home', { credentials: 'same-origin', cache: 'no-store' });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(i18nError(body, t('common.couldnt_load_refresh'))), { status: response.status });
    return body;
  }

  // ---- 個人摘要 ----
  function nextText(next) {
    if (!next) return '<p class="home-next">' + t('home.couldnt_load_next_practice') + '</p>';
    const line = {
      published: () => `<strong>${dateLabel(next.date)} ${next.starts}–${next.ends}</strong><span>${esc(next.venue)}・${esc(next.boat)}</span><a href="/dispatch?date=${next.date}">${t('home.view_seats')}</a>`,
      pending: () => `<strong>${dateLabel(next.date)}</strong><span>${next.venue ? esc(next.venue) + '・' : ''}${t('common.time_announced')}</span>`,
      unfilled: () => `<span>${t('home.havent_confirmed_any_practice_yet_count', { count: next.count })}</span><a href="/training">${t('home.answer_now')}</a>`,
      none: () => '<span>' + t('home.no_practices_planned_right_now') + '</span>',
    }[next.state]();
    return `<p class="home-next"><span class="home-label">${t('home.next_practice')}</span>${line}</p><p class="home-weather"><span data-home-weather></span><a href="/river">${t('common.river_cams')}</a></p>`;
  }
  // 沿用河道監控的氣象來源；沒有對應地點或預報時只留河道監控入口。同一次練習不重複查詢。
  let forecast = null;
  async function weather(root, next) {
    const target = root.querySelector('[data-home-weather]');
    const place = next?.forecast_place;
    if (!target || !place) return;
    const key = [place.latitude, place.longitude, next.date, next.starts, next.ends].join();
    if (forecast?.key !== key) forecast = { key, result: riverDayForecast(place, next.date, next.starts, next.ends) };
    target.textContent = t('home.loading_weather');
    try {
      const day = await forecast.result;
      target.innerHTML = day ? `<strong>${day.icon} ${esc(day.description)} ${day.temperature}</strong>${day.rain === null ? '' : `${t('home.rain_rain', { rain: day.rain })}`}${day.gust === null ? '' : `${t('home.gusts_gust_km_h', { gust: day.gust })}`}<small>${next.starts ? t('home.forecast_for_name_during_practice_whether', { name: esc(place.name) }) : t('home.all_day_forecast_for_name_whether', { name: esc(place.name) })}${t('home.data')}<a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a></small>` : '';
    } catch {
      forecast = null;
      target.textContent = t('home.weather_forecast_isnt_available_right_now');
    }
  }
  const stat = (url, label, value, note) => `<a class="home-stat" href="${url}"><span>${label}</span><strong>${value}</strong><small>${note}</small></a>`;
  function hero({ member, account, next_practice: next, pending_races: races, fees }) {
    const name = member?.nickname ?? account.username;
    return `<section class="home-hero" aria-label="${t('home.my_summary')}"><p class="home-eyebrow"><span class="home-stripes" aria-hidden="true"></span>MEMBER AREA</p><h2>${t('home.hi_name', { name: esc(name) })}</h2>
${member ? `${member.active ? '' : '<p class="home-inactive">' + t('home.member_status_currently_inactive_can_still') + '</p>'}${nextText(next)}
<div class="home-stats">${stat('/activities', t('home.races_answer'), races ?? '—', races === null ? t('home.unavailable_right_now') : races ? t('home.open_not_answered') : t('home.nothing_waiting_for'))}${stat('/fees', t('home.unpaid'), fees ? 'NT$ ' + fees.total.toLocaleString('en-US') : '—', fees ? (fees.count ? t('home.count_item_pay', { count: fees.count }) : t('home.nothing_pay')) : t('home.unavailable_right_now'))}</div>`
      : `<p>${t('home.account_isnt_linked_member_record_yet')}${account.staff ? t('common.staff_console_still_works') : ''}</p>`}</section>`;
  }

  const reminders = ({ reminders: list, incomplete }) => `<h2>${t('home.do')}</h2>${list.map(({ title, items, action }) => `<div class="member-reminder"><h3>${esc(title)}</h3>
<ul>${items.map(item => `<li>${esc(item)}</li>`).join('')}</ul><a class="button dark" href="${esc(action.url)}">${esc(action.label)}</a></div>`).join('')}
${incomplete ? '<p>' + t('home.some_reminders_couldnt_loaded_refresh_later') + '</p>' : list.length ? '' : '<p>' + t('home.all_caught_up') + '</p>'}`;

  // ---- 活動與公告 ----
  const head = (title, link = '') => `<div class="home-head"><h2>${title}</h2>${link}</div>`;
  function activities(data) {
    if (!data) return head(t('home.upcoming_activities')) + '<p>' + t('home.couldnt_load_activities_refresh_later') + '</p>';
    const { items, total } = data;
    return head(t('home.upcoming_activities'), `<a href="/activities">${total > items.length ? t('home.see_all_total', { total }) : t('home.see_all')}</a>`) + (items.length ? `<ul class="home-activities" tabindex="0" aria-label="${t('home.upcoming_activities_swipe_left_right')}">${items.map(window.rpActivityCards.card).join('')}</ul>
${items.length > 2 ? '<div class="home-slide"><button type="button" class="subtle" data-home-slide="-1" aria-label="' + t('home.previous_activities') + '">‹</button><button type="button" class="subtle" data-home-slide="1" aria-label="' + t('home.more_activities') + '">›</button></div>' : ''}` : '<p>' + t('common.no_activities_right_now') + '</p>');
  }
  function notice(item, index) {
    const { title, body, note } = window.rpTranslation;
    const text = body(item, 'body');
    const summary = text.replace(/\s+/g, ' ');
    return `<details class="home-notice"${index >= noticeLimit ? ' hidden' : ''}><summary><small>${esc([...(item.pinned ? [t('common.pinned')] : []), item.category, item.publish_date, scopes[item.viewer_scope] ?? t('home.public')].join(' · '))}</small><strong>${esc(title(item))}</strong><span>${esc(summary.length > 42 ? summary.slice(0, 42) + '…' : summary)}</span></summary>
<p class="notice-body">${esc(text)}</p>${note(item, 'body')}${item.link_url ? `<a class="button dark" href="${esc(item.link_url)}" target="_blank" rel="noopener noreferrer">${esc(item.link_label)}</a>` : ''}</details>`;
  }
  function notices(list, past) {
    if (!list) return head(t('common.team_notice')) + '<p>' + t('home.couldnt_load_notices_refresh_later') + '</p>';
    return head(t('common.team_notice')) + (list.length ? list.map(notice).join('') + (list.length > noticeLimit ? `<button type="button" class="subtle" data-home-notices>${t('home.see_all_notices_count', { count: list.length })}</button>` : '') : '<p>' + t('home.no_notices_right_now') + '</p>') +
      (past?.length ? `<details class="member-optional home-notice-history"><summary>${t('home.past_notices_count', { count: past.length })}</summary>${past.map(item => notice({ ...item, pinned: 0 }, 0)).join('')}</details>` : '');
  }

  const features = member => `<h2>${t('home.all_features')}</h2><div class="admin-actions">${[['/training', t('common.practice_availability')], ['/activities', t('common.activity')], ['/dispatch', t('common.my_boats')], ['/calendar', t('common.calendar')], ['/attendance', t('common.my_attendance')], ['/fees', t('common.my_payments')], ['/race-entry', t('home.my_races_missing_info')], ['/members', member ? t('home.profile_account') : t('common.account_settings')], ['/river', t('home.river_cams_weather')]]
    .map(([url, label]) => `<a class="button subtle" href="${url}">${label}</a>`).join('')}</div>`;

  async function mount(root) {
    const data = await load();
    const { member } = data;
    // 沒有連結隊員主檔的帳號也顯示同樣的區塊，由各元件顯示空狀態；本人資料與寫入仍由伺服器限制。
    root.closest('main')?.classList.add('home-ready');
    // 手機依 data-order 由上而下；桌面分成左右兩欄。
    const card = (name, content) => `<section class="admin-card home-${name}">${content}</section>`;
    root.innerHTML = `<div data-home-hero>${hero(data)}</div><div class="home-columns"><div class="home-main">${card('activity', activities(data.activities))}
${card('boats', head(t('home.weeks_boats'), '<a href="/dispatch">' + t('home.all_boats') + '</a>') + '<div data-home-boats></div>') + '<div class="home-calendar">' + head(t('home.my_calendar'), '<a href="/calendar">' + t('home.open_full_page') + '</a>') + '<div data-home-calendar></div></div>'}</div>
<div class="home-side">${card('reminders', member ? reminders(data) : `<h2>${t('common.practice_availability')}</h2><p>${t('common.link_member_record_first')}</p><a class="button dark" href="/training">${t('home.view_practice_days')}</a>`)}${card('notices', notices(data.notices, data.past_notices))}${card('attendance', head(t('home.seasons_attendance')) + '<div data-home-attendance></div>')}${card('features', features(member))}</div></div>`;
    void weather(root, data.next_practice);
    // 元件各自載入，單一元件失敗不影響其他區塊。
    void window.rpBoats?.mount(root.querySelector('[data-home-boats]'), { days: 7, history: false });
    void window.rpCalendar?.mount(root.querySelector('[data-home-calendar]'));
    void window.rpAttendance?.mount(root.querySelector('[data-home-attendance]'), { compact: true });
    // 在月曆改了意願後，下一次練習與提醒跟著更新。
    root.addEventListener('rp:intention', async () => {
      const next = await load().catch(() => null);
      if (!next?.member) return;
      root.querySelector('[data-home-hero]').innerHTML = hero(next);
      root.querySelector('.home-reminders').innerHTML = reminders(next);
      void weather(root, next.next_practice);
    });
  }

  document.addEventListener('click', event => {
    const slide = event.target.closest('[data-home-slide]');
    const list = slide?.closest('.home-activity').querySelector('.home-activities');
    if (list) list.scrollBy({ left: Number(slide.dataset.homeSlide) * list.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    const all = event.target.closest('[data-home-notices]');
    if (all) {
      const hidden = [...all.parentElement.querySelectorAll('.home-notice[hidden]')];
      for (const item of hidden) item.hidden = false;
      hidden[0]?.querySelector('summary').focus();
      all.remove();
    }
  });
  return { mount };
})();
