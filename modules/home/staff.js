// 幹部共用首頁：所有幹部登入後都能進入；只列出自己有權限的功能。「今天要處理」只有件數，由伺服器依權限決定給哪些。
const staffTodayItems = {
  attendance: ['training', ({ count }) => t('home.today_attendance', { count }), ({ date }) => t('home.today_from_date', { date: dateText(date) })],
  boats: ['dispatch', ({ count }) => t('home.today_boats', { count }), ({ date }) => t('home.today_next_date', { date: dateText(date) })],
  fees: ['fees', ({ count }) => t('home.today_fees', { count }), () => t('home.today_fees_note')],
};
function staffTodayList(items) {
  const waiting = items.filter(item => item.count);
  return waiting.length ? waiting.map(item => { const [tab, title, note] = staffTodayItems[item.key]; return `<a class="home-todo" data-admin-tab="${tab}" href="${adminHref(tab)}"><strong>${title(item)}</strong><small>${note(item)}</small></a>`; }).join('') : '<p>' + t('home.today_nothing') + '</p>';
}
async function loadStaffToday() {
  const target = document.querySelector('[data-staff-today]');
  if (!target) return;
  let html;
  try { html = staffTodayList((await api('/admin/today')).items); }
  catch (error) { if (error.status === 401) throw error; html = '<p>' + t('home.unavailable_right_now') + '</p>'; }
  if (target.isConnected) target.innerHTML = html;
}
// 跑馬燈：龍舟拖著布條划過水面，一則一面布條。內容由全體幹部共同填寫（summary.js 的 staffMarquee()）；沒有內容就不顯示。
const tickerBoat = '<svg class="ticker-boat" viewBox="-3 -1 113 55" aria-hidden="true" focusable="false"><path fill="#8b5cf6" d="m31 8 6-1-3 5z"/><path fill="#38b6e8" d="m32 14 6 0-4 4.5z"/><path fill="#2fbf8a" d="m31.5 20 6 1-4.5 4z"/><path fill="#f4476b" d="M50 33c.5-6-1-10-5-11.5-3-.8-5 1-5 3.5 0 3 1 6 1.5 8z"/><circle cx="43.5" cy="17.5" r="4" fill="#d9a066"/><path fill="#0d1c2e" d="M39 16.5a4.6 4.6 0 0 1 9-.3z"/><path fill="#ff8a3d" d="M63 33c.5-6-1-10-5-11.5-3-.8-5 1-5 3.5 0 3 1 6 1.5 8z"/><circle cx="56.5" cy="17.5" r="4" fill="#f0bd8f"/><path fill="#0d1c2e" d="M52 16.5a4.6 4.6 0 0 1 9-.3z"/><path fill="#ffc42e" d="M76 33c.5-6-1-10-5-11.5-3-.8-5 1-5 3.5 0 3 1 6 1.5 8z"/><circle cx="69.5" cy="17.5" r="4" fill="#b97a4b"/><path fill="#0d1c2e" d="M65 16.5a4.6 4.6 0 0 1 9-.3z"/><path fill="#2fbf8a" d="M89 33c.5-6-1-10-5-11.5-3-.8-5 1-5 3.5 0 3 1 6 1.5 8z"/><circle cx="82.5" cy="17.5" r="4" fill="#f0bd8f"/><path fill="#0d1c2e" d="M78 16.5a4.6 4.6 0 0 1 9-.3z"/><path fill="#d92f3c" d="M20 29c-1-3.5-3-4.5-6-4.5H7.5c-2.5 0-3.7-1.5-3.5-3.5L2.5 19C0 17 .3 13 3.5 11.8L12 10c2.5-3.5 6-5 11-4 7 1.5 9.5 7 9.5 14 0 7 3 11 10 11h45c8 0 13-3 15-11 4 9-1 21-14 21H44C30 41 23 37.5 20 29z"/><path fill="#7d1420" d="M3.5 18.5 14 17.5c1 2-.5 3.5-3 3.5H4.5c-1 0-1.5-1.5-1-2.5z"/><path fill="#fff" d="m4.5 18.4 2.5-.2-1 2.3zM8.5 18l2.5-.2-1 2.3z"/><circle cx="4.7" cy="14.3" r=".9" fill="#7d1420"/><path fill="none" stroke="#ffda25" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M27 32.5c3 3.5 8 5 15 5h47c6 0 10-2 12.5-5.5M24 6c1-3.5 4-5.5 8.5-5M19.5 6c0-3 2-5 5-5.5"/><path fill="none" stroke="#ffda25" stroke-width="1.2" stroke-linecap="round" d="M2 13.5c-3 0-4 2-3.5 5"/><circle cx="18.5" cy="12" r="3" fill="#fff"/><circle cx="17.6" cy="12.3" r="1.4" fill="#0d1c2e"/><path fill="none" stroke="#7d1420" stroke-width="1.2" stroke-linecap="round" d="m14.5 8.5 5.5-.8"/><g fill="#e8c79a" stroke="#e8c79a" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path class="ticker-paddle" d="M41 25l-3 17m-1.2-1 2.5.5-1.2 7-3-.5z"/><path class="ticker-paddle" d="M54 25l-3 17m-1.2-1 2.5.5-1.2 7-3-.5z"/><path class="ticker-paddle" d="M67 25l-3 17m-1.2-1 2.5.5-1.2 7-3-.5z"/><path class="ticker-paddle" d="M80 25l-3 17m-1.2-1 2.5.5-1.2 7-3-.5z"/></g></svg>';
const tickerSpeed = 55; // 每秒移動的像素，約每秒三個字
function renderStaffTicker(holder, items) {
  holder.innerHTML = items.length ? `<div class="staff-ticker" role="group" aria-label="${t('home.marquee')}"><div class="ticker-track"><div class="ticker-train">${tickerBoat}<ul>${items.map(item => `<li><span>${esc(item)}</span></li>`).join('')}</ul></div></div><button type="button" class="ticker-pause" aria-label="${t('home.marquee_pause')}" aria-pressed="false"></button></div>` : '';
  if (items.length) moveStaffTicker(holder.firstElementChild);
}
function moveStaffTicker(ticker) {
  // 手機設定「減少動態效果」：不移動，全部直接列出（site.css 的 [data-still]）。
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { ticker.dataset.still = ''; return; }
  const [track, train, button] = ['.ticker-track', '.ticker-train', '.ticker-pause'].map(name => ticker.querySelector(name));
  let run, held = false, hovering = false;
  const update = () => {
    const paused = held || hovering;
    if (paused) run?.pause(); else run?.play();
    ticker.toggleAttribute('data-paused', paused);
    button.setAttribute('aria-pressed', String(held));
  };
  // 從右邊進、左邊出；一開始船就在畫面裡，不用等。寬度改變時從同一個位置接著走。
  new ResizeObserver(() => {
    const room = track.clientWidth, distance = room + train.offsetWidth;
    if (!room) return;
    const progress = run?.effect.getComputedTiming().progress ?? room * 0.75 / distance;
    run?.cancel();
    const duration = distance / tickerSpeed * 1000;
    run = train.animate([{ transform: `translateX(${room}px)` }, { transform: `translateX(${room - distance}px)` }], { duration, iterations: Infinity });
    run.currentTime = progress * duration;
    update();
  }).observe(track);
  ticker.addEventListener('click', () => { held = !held; update(); });
  ticker.addEventListener('pointerenter', event => { hovering = event.pointerType === 'mouse'; update(); });
  ticker.addEventListener('pointerleave', () => { hovering = false; update(); });
}
async function loadStaffTicker() {
  const target = document.querySelector('[data-staff-ticker]');
  let marquee;
  try { marquee = await api('/admin/marquee'); }
  catch (error) { if (error.status === 401) throw error; return; }
  if (!target.isConnected) return;
  target.innerHTML = `<div data-ticker-strip></div><details class="ticker-edit"><summary>${t('home.marquee_edit')}</summary><form class="admin-card" data-form="marquee"><label>${t('home.marquee')}<textarea name="text" rows="4" maxlength="500">${esc(marquee.items.join('\n'))}</textarea></label><p><small>${t('home.marquee_hint')}</small></p><button>${t('common.save_changes')}</button></form></details>`;
  const [strip, edit] = target.children;
  renderStaffTicker(strip, marquee.items);
  // 大家都能改：每次展開先取最新內容，避免用舊的蓋掉別人剛寫的。
  edit.addEventListener('toggle', async () => {
    if (!edit.open) return;
    const { text } = edit.querySelector('form').elements;
    const before = text.value;
    const latest = await api('/admin/marquee').catch(() => null);
    if (!latest || text.value !== before || latest.items.join('\n') === before) return;
    text.value = latest.items.join('\n');
    renderStaffTicker(strip, latest.items);
  });
}
async function staffTickerSubmit(form, data, id, feedback) {
  const { items } = await api('/admin/marquee', 'PUT', { text: data.text });
  form.elements.text.value = items.join('\n');
  renderStaffTicker(document.querySelector('[data-ticker-strip]'), items);
  message(t('common.saved'), false, feedback);
}
async function showStaffHome() {
  const { account } = session;
  const tabs = adminTabs(account).filter(([key]) => key !== 'home');
  const permissions = account.role === 'super' ? t('home.all_management_features') : account.permissions.map(code => permissionLabels[code]).join(punct.list) || t('common.not_assigned');
  const tracked = account.role === 'super' || ['training', 'dispatch', 'finance'].some(code => account.permissions.includes(code));
  document.querySelector('#panel').innerHTML = `<div data-staff-ticker></div>${tracked ? `<section class="admin-card staff-today"><h2>${t('home.today_title')}</h2><div data-staff-today role="status"><p>${t('common.loading')}</p></div></section>` : ''}<section class="admin-card"><h2>${t('common.staff_home')}</h2>
<p><strong>${esc(accountTitle(account))}</strong>${punct.open}${roleName(account.role)}${punct.close}</p><p>${t('home.permissions_permissions', { permissions: esc(permissions) })}${account.raceOfficer ? punct.semicolon + t('home.also_assigned_race') : ''}</p>
${account.role === 'super' || account.permissions.length || account.raceOfficer ? '' : '<p>' + t('home.can_use_staff_console_but_no') + '</p>'}
<div class="admin-actions staff-tabs">${tabs.map(([key, title]) => `<a class="button subtle" data-admin-tab="${key}" href="${adminHref(key)}">${title}</a>`).join('')}</div></section>
<section class="admin-card"><h2>${t('home.quick_links')}</h2><div class="admin-actions"><a class="button subtle" href="/official">${t('common.public_home_page')}</a><a class="button subtle" href="/dispatch">${t('common.my_boats')}</a><a class="button subtle" href="/river">${t('common.river_cams')}</a><a class="button subtle" href="/home">${t('home.my_member_home')}</a><a class="button subtle" href="/connect">${t('connect.title')}</a></div></section>`;
  await Promise.all([loadStaffTicker(), loadStaffToday()]);
}
