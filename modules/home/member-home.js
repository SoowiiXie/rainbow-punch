'use strict';

// 隊員首頁畫面。資料與規則都在別處，改版面、文字與順序只需要改這個檔案與 shared/site.css 的「隊員首頁」段落：
//   個人摘要、提醒、活動、公告 → GET /api/me/home（modules/home/summary.js）
//   天氣 → riverDayForecast()（modules/river/forecast.js），地點由摘要提供
//   船次、月曆、出席率 → window.rpBoats、rpCalendar、rpAttendance 元件，各自取資料、處理空狀態
// 登入、註冊與返回頁由 modules/members/client.js 處理，登入後呼叫 window.rpHome.mount(元素)。
window.rpHome = (() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const dateLabel = i18nDate;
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
      published: () => `<strong>${dateLabel(next.date)} ${next.starts}–${next.ends}</strong>${next.gather_at ? `<span class="home-gather">${t('home.gather_at_time', { time: esc(next.gather_at) })}</span>` : ''}<span>${esc(next.venue)}・${esc(next.boat)}</span><a href="/dispatch?date=${next.date}">${t('home.view_seats')}</a>`,
      pending: () => `<strong>${dateLabel(next.date)}</strong><span>${next.venue ? esc(next.venue) + '・' : ''}${t('common.time_announced')}</span>`,
      unfilled: () => `<span>${t('home.havent_confirmed_any_practice_yet_count', { count: next.count })}</span><a href="/training">${t('home.answer_now')}</a>`,
      none: () => '<span>' + t('home.no_practices_planned_right_now') + '</span>',
    }[next.state]();
    return `<p class="home-next"><span class="home-label">${t('home.next_practice')}</span>${line}</p><div class="home-weather"><div data-home-weather></div><a class="home-live" href="/river" aria-label="${t('home.live_view') + punct.open + t('common.river_cams') + punct.close}">${icons.live}${t('home.live_view')}</a></div>`;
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
      // 氣象授權要求在顯示處附來源連結，不能拿掉；陣風、授權條款與「以現場判斷為準」的說明都在河道監控頁。
      target.innerHTML = day ? `<strong>${day.icon} ${esc(day.description)} ${day.temperature}</strong><small>${day.rain === null ? '' : t('home.rain_rain', { rain: day.rain }) + ' · '}<a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a></small>` : '';
    } catch {
      forecast = null;
      target.textContent = t('home.weather_forecast_isnt_available_right_now');
    }
  }
  const icon = paths => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
  const icons = { races: icon('<path d="M5 21V4m0 1c4.5-2.6 8 2.2 14 0v9c-6 2.2-9.5-2.6-14 0"/>'), live: icon('<rect x="3" y="6.5" width="12.5" height="11" rx="2"/><path d="m15.5 11 5.5-3v8l-5.5-3"/>'), fees: icon('<path d="M4 7.5V18a2 2 0 0 0 2 2h13a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1H6a2 2 0 0 1 0-4h11v4"/><path d="M20 12h-4a2 2 0 0 0 0 4h4"/>') };
  const stat = (url, mark, label, value, note) => `<a class="home-stat" href="${url}"><span>${mark}${label}</span><strong>${value}</strong><small>${note}</small></a>`;
  function hero({ member, account, next_practice: next, pending_races: races, fees }) {
    const name = member?.nickname ?? account.username;
    return `<section class="home-hero" aria-label="${t('home.my_summary')}"><p class="home-eyebrow"><span class="home-stripes" aria-hidden="true"></span>MEMBER AREA</p><h2>${t('home.hi_name', { name: esc(name) })}</h2>
${member ? `${member.active ? '' : '<p class="home-inactive">' + t('home.member_status_currently_inactive_can_still') + '</p>'}${nextText(next)}
<div class="home-stats">${stat('/activities', icons.races, t('home.races_answer'), races ?? '—', races === null ? t('home.unavailable_right_now') : races ? t('home.open_not_answered') : t('home.nothing_waiting_for'))}${stat('/fees', icons.fees, t('home.unpaid'), fees ? 'NT$ ' + fees.total.toLocaleString('en-US') : '—', fees ? (fees.count ? t('home.count_item_pay', { count: fees.count }) : t('home.nothing_pay')) : t('home.unavailable_right_now'))}</div>`
      : `<p>${t('home.account_isnt_linked_member_record_yet')}${account.staff ? t('common.staff_console_still_works') : ''}</p>`}</section>`;
  }

  // 待辦提醒：每種一行，點進去處理。未繳費用已在上方小卡，不重複列；小卡讀取失敗時才列。沒有待辦就不佔位置。
  const reminders = ({ reminders: list, incomplete, fees }) => list.filter(({ key }) => key !== 'fees' || !fees).map(({ title, items, action }) => `<a class="home-todo" href="${esc(action.url)}"><strong>${esc(title)}</strong><small>${esc(items[0])}</small></a>`).join('') +
    (incomplete ? '<p>' + t('home.some_reminders_couldnt_loaded_refresh_later') + '</p>' : '');

  // ---- 活動與繳費：要參加或要繳的做成圖卡；公告只要知道，另列在下面 ----
  const head = (title, link = '') => `<div class="home-head"><h2>${title}</h2>${link}</div>`;
  const cardLimit = 8;
  // 伺服器已把還沒回覆的活動排在前面；幹部指定的應繳款項（例如隊費）排最前。
  const dueCard = item => `<li><a class="news-card" data-kind="due" href="/fees?fee=${item.id}"><strong>${esc(item.name)}</strong><span class="news-amount">NT$ ${item.due.toLocaleString('en-US')}</span><span class="news-action" data-state="open">${t('fees.go_payments')}</span></a></li>`;
  function activityCard(item, member) {
    const { title } = window.rpTranslation;
    const order = item.collect && item.state !== 'cancelled' && (item.my_status === 'joined' ? ['✓ ' + t('activities.order_signed_up'), 'joined'] : { open: [member ? t('activities.order_sign_up') : t('calendar.view_details'), 'open'], not_open: [t('activities.order_not_open_yet'), 'done'], closed: [t('activities.order_closed'), 'done'] }[item.state]);
    const [label, state] = order ? order : item.state === 'cancelled' ? [t('common.cancelled'), 'done'] : item.my_status === 'joined' ? ['✓ ' + t('common.registered'), 'joined'] : item.my_status === 'declined' ? [t('common.not_going'), 'done']
      : { open: member ? [t('home.sign_me_up'), 'open'] : [t('calendar.view_details'), 'open'], not_open: [t('activities.not_open_yet'), 'done'], closed: [t('activities.closed'), 'done'] }[item.state];
    return `<li><a class="news-card" data-kind="${item.collect ?? item.kind}" href="/activities?id=${item.id}">${item.cover_url ? `<img src="${esc(item.cover_url)}" alt="" loading="lazy">` : ''}<strong>${esc(title(item))}</strong><small>${window.rpActivityCards.when(item)}</small><span class="news-action" data-state="${state}">${label}</span></a></li>`;
  }
  const noticeMeta = item => esc([...(item.pinned ? [t('common.pinned')] : []), item.category, item.publish_date, scopes[item.viewer_scope] ?? t('home.public')].join(' · '));
  const noticeBody = item => `<p class="notice-body">${esc(window.rpTranslation.body(item, 'body'))}</p>${window.rpTranslation.note(item, 'body')}${item.link_url ? `<a class="button dark" href="${esc(item.link_url)}" target="_blank" rel="noopener noreferrer">${esc(item.link_label)}</a>` : ''}`;
  // 目前的公告一律逐則列出、不能收合，避免漏看；一則一行，點開是小視窗。
  const noticeRow = (item, index) => `<li><button type="button" class="home-notice-row" data-home-notice="${index}" aria-haspopup="dialog">${item.pinned ? `<span class="home-notice-pin">${t('common.pinned')}</span>` : ''}<strong>${esc(window.rpTranslation.title(item))}</strong><small>${dateLabel(item.publish_date)}</small></button></li>`;
  const notice = item => `<details class="home-notice"><summary><small>${noticeMeta(item)}</small><strong>${esc(window.rpTranslation.title(item))}</strong></summary>
${noticeBody(item)}</details>`;
  function events({ activities, dues, member }) {
    const cards = [...(dues ?? []).map(dueCard), ...(activities?.items ?? []).map(item => activityCard(item, member))].slice(0, cardLimit);
    const pages = Math.ceil(cards.length / 2);
    const link = activities ? `<a href="/activities">${t('home.all_activities_total', { total: activities.total })}</a>` : '';
    return head(t('home.activities_payments'), link) + (cards.length ? `<ul class="home-news" tabindex="0" aria-label="${t('home.activities_payments_swipe_left_right')}">${cards.join('')}</ul>
${pages > 1 ? `<div class="home-dots" aria-hidden="true">${Array.from({ length: pages }, (_, index) => `<i${index ? '' : ' data-on'}></i>`).join('')}</div>
<div class="home-slide"><button type="button" class="subtle" data-home-slide="-1" aria-label="${t('home.previous_items')}">‹</button><button type="button" class="subtle" data-home-slide="1" aria-label="${t('home.more_items')}">›</button></div>` : ''}` : activities ? '<p>' + t('home.no_activities_payments_right_now') + '</p>' : '') +
      (activities ? '' : '<p>' + t('home.couldnt_load_activities_refresh_later') + '</p>');
  }
  function notices({ notices: list, past_notices: past }) {
    return head(t('common.team_notice')) + (!list ? '<p>' + t('home.couldnt_load_notices_refresh_later') + '</p>' : list.length ? `<ul class="home-notice-rows">${list.map(noticeRow).join('')}</ul>` : '<p>' + t('home.no_notices_right_now') + '</p>') +
      (past?.length ? `<details class="home-notice-list"><summary>${t('home.past_notices_count', { count: past.length })}</summary>${past.map(item => notice({ ...item, pinned: 0 })).join('')}</details>` : '');
  }

  const features = member => `<h2>${t('home.all_features')}</h2><div class="admin-actions">${[['/training', t('common.practice_availability')], ['/activities', t('common.activity')], ['/dispatch', t('common.my_boats')], ['/calendar', t('common.calendar')], ['/attendance', t('common.my_attendance')], ['/fees', t('common.my_payments')], ['/race-entry', t('home.my_races_missing_info')], ['/members', member ? t('home.profile_account') : t('common.account_settings')], ['/river', t('home.river_cams_weather')]]
    .map(([url, label]) => `<a class="button subtle" href="${url}">${label}</a>`).join('')}</div>`;

  let shownNotices = [];
  function openNotice(dialog, item) {
    dialog.innerHTML = `<div class="sheet-head"><h2>${esc(window.rpTranslation.title(item))}</h2><button type="button" class="sheet-close" data-sheet-close aria-label="${t('common.close')}">✕</button></div><p><small>${noticeMeta(item)}</small></p>${noticeBody(item)}`;
    dialog.showModal();
  }

  async function mount(root) {
    const data = await load();
    const { member } = data;
    // 沒有連結隊員主檔的帳號也顯示同樣的區塊，由各元件顯示空狀態；本人資料與寫入仍由伺服器限制。
    root.closest('main')?.classList.add('home-ready');
    // 手機依 data-order 由上而下；桌面分成左右兩欄。
    const card = (name, content) => `<section class="admin-card home-${name}">${content}</section>`;
    root.innerHTML = `<div data-home-hero>${hero(data)}</div><div class="home-columns"><div class="home-main">${card('news', events(data))}
${card('notices', notices(data))}
${card('boats', head(t('home.weeks_boats'), '<a href="/dispatch">' + t('home.all_boats') + '</a>') + '<div data-home-boats></div>') + '<div class="home-calendar">' + head(t('home.my_calendar'), '<a href="/calendar">' + t('home.open_full_page') + '</a>') + '<div data-home-calendar></div></div>'}</div>
<div class="home-side">${card('reminders', member ? reminders(data) : `<h2>${t('common.practice_availability')}</h2><p>${t('common.link_member_record_first')}</p><a class="button dark" href="/training">${t('home.view_practice_days')}</a>`)}${card('attendance', '<div data-home-attendance></div>')}${card('features', features(member))}</div></div><dialog class="sheet" data-home-dialog></dialog>`;
    shownNotices = data.notices ?? [];
    // 從通知點進來：直接打開那則公告；已下架或看不到的就停在首頁。
    const wanted = new URLSearchParams(globalThis.location?.search).get('notice');
    const linked = wanted && shownNotices.find(item => item.id === wanted);
    if (linked) openNotice(root.querySelector('[data-home-dialog]'), linked);
    void weather(root, data.next_practice);
    // 元件各自載入，單一元件失敗不影響其他區塊。
    void window.rpBoats?.mount(root.querySelector('[data-home-boats]'), { days: 7, history: false });
    void window.rpCalendar?.mount(root.querySelector('[data-home-calendar]'));
    void window.rpAttendance?.mount(root.querySelector('[data-home-attendance]'), { compact: true });
    // 練習意願待辦：直接在首頁用月曆的小視窗逐日填；月曆還沒載入時照常前往練習意願頁。掛在 root，才會早於全站的換頁提示。
    root.addEventListener('click', event => {
      const calendar = event.target.closest('.home-todo[href="/training"]') && root.querySelector('[data-home-calendar]');
      if (calendar?.querySelector('[data-calendar-dialog]')) { event.preventDefault(); calendar.dispatchEvent(new CustomEvent('rp:answer')); }
    });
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
    const list = slide?.closest('.admin-card').querySelector('.home-news');
    if (list) list.scrollBy({ left: Number(slide.dataset.homeSlide) * list.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    const dialog = document.querySelector('[data-home-dialog]');
    const opened = event.target.closest('[data-home-notice]');
    if (opened) openNotice(dialog, shownNotices[Number(opened.dataset.homeNotice)]);
    if (dialog && (event.target === dialog || event.target.closest('[data-home-dialog] [data-sheet-close]'))) dialog.close();
  });
  // 圓點只表示目前在第幾組，不是按鈕；scroll 不會冒泡，所以用 capture。
  document.addEventListener('scroll', event => {
    if (!event.target.matches?.('.home-news')) return;
    const dots = [...event.target.parentElement.querySelectorAll('.home-dots i')];
    const { scrollLeft, scrollWidth, clientWidth } = event.target;
    const current = Math.round(scrollLeft / Math.max(1, scrollWidth - clientWidth) * (dots.length - 1));
    dots.forEach((dot, index) => dot.toggleAttribute('data-on', index === current));
  }, true);
  return { mount };
})();
