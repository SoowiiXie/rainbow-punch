'use strict';

// 隊員首頁畫面。資料與規則都在別處，改版面、文字與順序只需要改這個檔案與 shared/site.css 的「隊員首頁」段落：
//   個人摘要、提醒、活動、公告 → GET /api/me/home（modules/home/summary.js）
//   天氣 → riverDayForecast()（modules/river/forecast.js），地點由摘要提供
//   船次、月曆、出席率 → window.rpBoats、rpCalendar、rpAttendance 元件，各自取資料、處理空狀態
// 登入、註冊與返回頁由 modules/members/client.js 處理，登入後呼叫 window.rpHome.mount(元素)。
window.rpHome = (() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const dateLabel = date => Number(date.slice(5, 7)) + '/' + Number(date.slice(8)) + '（' + '日一二三四五六'[new Date(date).getUTCDay()] + '）';
  const theme = document.body.dataset.theme === 'campaign' ? '?theme=campaign' : '';
  const noticeLimit = 4;
  const scopes = { member: '隊內', staff: '幹部', public: '公開' };

  async function load() {
    const response = await fetch('/api/me/home' + theme, { credentials: 'same-origin', cache: 'no-store' });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(body.error ?? '暫時無法載入，請重新整理。'), { status: response.status });
    return body;
  }

  // ---- 個人摘要 ----
  function nextText(next) {
    if (!next) return '<p class="home-next">下一次練習暫時無法載入。</p>';
    const line = {
      published: () => `<strong>${dateLabel(next.date)} ${next.starts}–${next.ends}</strong><span>${esc(next.venue)}・${esc(next.boat)}</span><a href="/dispatch?date=${next.date}">查看座位</a>`,
      pending: () => `<strong>${dateLabel(next.date)}</strong><span>${next.venue ? esc(next.venue) + '・' : ''}時間待公布</span>`,
      unfilled: () => `<span>還沒有確定參加的練習，有 ${next.count} 日可以填寫意願</span><a href="/training">填寫意願</a>`,
      none: () => '<span>目前沒有安排中的練習</span>',
    }[next.state]();
    return `<p class="home-next"><span class="home-label">下一次練習</span>${line}</p><p class="home-weather"><span data-home-weather></span><a href="/river${theme}">河道監控</a></p>`;
  }
  // 沿用河道監控的氣象來源；沒有對應地點或預報時只留河道監控入口。同一次練習不重複查詢。
  let forecast = null;
  async function weather(root, next) {
    const target = root.querySelector('[data-home-weather]');
    const place = next?.forecast_place;
    if (!target || !place) return;
    const key = [place.latitude, place.longitude, next.date, next.starts, next.ends].join();
    if (forecast?.key !== key) forecast = { key, result: riverDayForecast(place, next.date, next.starts, next.ends) };
    target.textContent = '正在載入天氣…';
    try {
      const day = await forecast.result;
      target.innerHTML = day ? `<strong>${day.icon} ${esc(day.description)} ${day.temperature}</strong>${day.rain === null ? '' : `・降雨 ${day.rain}%`}${day.gust === null ? '' : `・陣風 ${day.gust} km/h`}<small>${esc(place.name)}${next.starts ? '練習時段' : '全天'}預報，實際下水以現場及隊伍判斷為準。資料：<a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a></small>` : '';
    } catch {
      forecast = null;
      target.textContent = '天氣預報暫時無法取得';
    }
  }
  const stat = (url, label, value, note) => `<a class="home-stat" href="${url}"><span>${label}</span><strong>${value}</strong><small>${note}</small></a>`;
  function hero({ member, account, next_practice: next, pending_races: races, fees }) {
    const name = member?.nickname ?? account.username;
    return `<section class="home-hero" aria-label="個人摘要"><p class="home-eyebrow"><span class="home-stripes" aria-hidden="true"></span>MEMBER AREA</p><h2>嗨，${esc(name)}</h2>
${member ? `${member.active ? '' : '<p class="home-inactive">你的隊員狀態目前是停用。仍可查看及更新自己的資料；如需參加練習或賽事，請聯絡幹部。</p>'}${nextText(next)}
<div class="home-stats">${stat('/activities', '待確認賽事', races ?? '—', races === null ? '暫時無法載入' : races ? '報名中，還沒回覆' : '沒有待回覆的賽事')}${stat('/fees', '未繳費用', fees ? 'NT$ ' + fees.total.toLocaleString('en-US') : '—', fees ? (fees.count ? fees.count + ' 筆待繳' : '沒有待繳款項') : '暫時無法載入')}</div>`
      : `<p>這個帳號還沒有連結隊員資料，所以沒有個人練習、繳費與賽事。請由超級管理員到「帳號與權限」連結${account.staff ? '；幹部後台功能不受影響' : ''}。</p>`}</section>`;
  }

  const reminders = ({ reminders: list, incomplete }) => `<h2>待辦提醒</h2>${list.map(({ title, items, action }) => `<div class="member-reminder"><h3>${esc(title)}</h3>
<ul>${items.map(item => `<li>${esc(item)}</li>`).join('')}</ul><a class="button dark" href="${esc(action.url)}">${esc(action.label)}</a></div>`).join('')}
${incomplete ? '<p>部分提醒暫時無法載入，請稍後重新整理。</p>' : list.length ? '' : '<p>目前沒有待辦事項。</p>'}`;

  // ---- 活動與公告 ----
  const head = (title, link = '') => `<div class="home-head"><h2>${title}</h2>${link}</div>`;
  function activities(data) {
    if (!data) return head('近期活動') + '<p>活動暫時無法載入，請稍後重新整理。</p>';
    const { items, total } = data;
    return head('近期活動', `<a href="/activities">查看全部${total > items.length ? '（' + total + '）' : ''}</a>`) + (items.length ? `<ul class="home-activities" tabindex="0" aria-label="近期活動，可左右滑動">${items.map(window.rpActivityCards.card).join('')}</ul>
${items.length > 2 ? '<div class="home-slide"><button type="button" class="subtle" data-home-slide="-1" aria-label="上一組活動">‹</button><button type="button" class="subtle" data-home-slide="1" aria-label="下一組活動">›</button></div>' : ''}` : '<p>目前沒有活動。</p>');
  }
  function notice(item, index) {
    const summary = item.body.replace(/\s+/g, ' ');
    return `<details class="home-notice"${index >= noticeLimit ? ' hidden' : ''}><summary><small>${esc([...(item.pinned ? ['置頂'] : []), item.category, item.publish_date, scopes[item.viewer_scope] ?? '公開'].join(' · '))}</small><strong>${esc(item.title)}</strong><span>${esc(summary.length > 42 ? summary.slice(0, 42) + '…' : summary)}</span></summary>
<p class="notice-body">${esc(item.body)}</p>${item.link_url ? `<a class="button dark" href="${esc(item.link_url)}" target="_blank" rel="noopener noreferrer">${esc(item.link_label)}</a>` : ''}</details>`;
  }
  function notices(list) {
    if (!list) return head('隊內公告') + '<p>公告暫時無法載入，請稍後重新整理。</p>';
    return head('隊內公告') + (list.length ? list.map(notice).join('') + (list.length > noticeLimit ? `<button type="button" class="subtle" data-home-notices>查看全部公告（${list.length}）</button>` : '') : '<p>目前沒有公告。</p>');
  }

  const features = member => `<h2>所有功能</h2><div class="admin-actions">${[...(member ? [['/training', '練習意願'], ['/activities', '活動'], ['/dispatch', '我的船次'], ['/calendar', '行事曆'], ['/attendance', '我的出席'], ['/fees', '我的繳費'], ['/race-entry', '我的賽事與補件']] : [['/activities', '活動']]), ['/members', member ? '個人資料與帳號' : '帳號設定'], ['/river', '河道監控與天氣']]
    .map(([url, label]) => `<a class="button subtle" href="${url}${theme}">${label}</a>`).join('')}</div>`;

  async function mount(root) {
    const data = await load();
    const { member } = data;
    root.closest('main')?.classList.add('home-ready');
    // 手機依 data-order 由上而下；桌面分成左右兩欄。
    const card = (name, content) => `<section class="admin-card home-${name}">${content}</section>`;
    root.innerHTML = `<div data-home-hero>${hero(data)}</div><div class="home-columns"><div class="home-main">${card('activity', activities(data.activities))}
${member ? card('boats', head('本週船次', '<a href="/dispatch">全部船次</a>') + '<div data-home-boats></div>') + `<div class="home-calendar">${head('個人行事曆', '<a href="/calendar">單獨開啟</a>')}<div data-home-calendar></div></div>` : ''}</div>
<div class="home-side">${member ? card('reminders', reminders(data)) : ''}${card('notices', notices(data.notices))}${member ? card('attendance', head('本季出席率') + '<div data-home-attendance></div>') : ''}${card('features', features(member))}</div></div>`;
    if (!member) return;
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
