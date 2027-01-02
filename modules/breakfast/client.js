'use strict';

// /breakfast 的畫面與動畫，以及幹部編輯名單。名單由 /api/breakfast 讀取，讀不到時用 places.js 的預設；公休與抽籤在 places.js；結果與重抽次數只留在這個分頁，不送出、不儲存。
(() => {
  const root = document.querySelector('#breakfast-app');
  const rowing = 1700; // 划三下，與 breakfast.css 的 .55s × 3 對應
  const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = value => String(value).replace(/[&<>"']/g, character => escapes[character]);
  let places = breakfastPlaces;
  let place = null;
  let redraws = 0;
  let pier = '';
  const pierLabels = () => ({ sanjiaodu: t('common.venue_sanjiaodu'), bailing: t('common.venue_bailing'), dajia: t('common.venue_dajia') });
  const pierSelect = () => `<label class="breakfast-pier">${t('breakfast.pier')}<select data-pier><option value="">${t('breakfast.all_piers')}</option>${breakfastPiers.map(key => `<option value="${key}" ${key === pier ? 'selected' : ''}>${pierLabels()[key]}</option>`).join('')}</select></label>`;

  const wave = (y, bottom) => `M-1400 ${y}${'q25-14 50 0t50 0'.repeat(32)}V${bottom}H-1400z`;
  const drops = [[-16, -30], [-4, -44], [8, -34], [18, -20], [-26, -14]];
  const splash = x => `<g transform="translate(${x} 214)">${drops.map(([dx, dy], index) => `<circle class="breakfast-drop drop-${index}" cx="${dx / 3}" cy="0" r="${index % 2 ? 5 : 7}"/>`).join('')}</g>`;
  // 豆漿碗當船、筷子當槳、荷包蛋當太陽。
  const scene = `<svg class="breakfast-scene" viewBox="0 0 400 240" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
<g class="breakfast-egg"><path d="M262 84c-8-26 14-44 36-40 16-16 46-8 50 14 22 8 22 38 2 46-6 20-34 24-48 12-20 6-38-8-40-32z" fill="#fff"/><circle cx="307" cy="80" r="21" fill="#ffb81f"/><path d="M296 73q5-8 13-8" fill="none" stroke="#fff3c4" stroke-width="5" stroke-linecap="round"/></g>
<path d="M-1400 172-900 120l300 50 260-54 280 52L40 138l70 28 80-44 90 46 60-26 300 40 260-58 300 50 400-40v100H-1400z" fill="#f2b56b"/>
<path class="breakfast-wave slow" d="${wave(192, 236)}" fill="#5bb4d6"/>
<g class="breakfast-boat">
<g class="breakfast-stick left"><path d="M150 152 84 226M158 156l-60 76" stroke="#9c3524" stroke-width="7" stroke-linecap="round"/></g>
<g class="breakfast-stick right"><path d="m250 152 66 74M242 156l60 76" stroke="#9c3524" stroke-width="7" stroke-linecap="round"/></g>
<path d="M176 158 150 78q-2-14 10-16 10-2 15 9l27 84zM206 158 188 92q-1-13 9-14 10-1 14 10l18 70z" fill="#d98a2b" stroke="#a86012" stroke-width="4" stroke-linejoin="round"/><path d="m163 78 22 70M200 95l15 56" stroke="#f3b65c" stroke-width="5" stroke-linecap="round"/>
<path d="M118 158h164q-4 74-58 82h-48q-54-8-58-82z" fill="#fff"/><path d="M122 178q78 22 156 0M126 192q74 21 148 0" fill="none" stroke="#1f5fae" stroke-width="5"/>
<ellipse cx="200" cy="158" rx="82" ry="15" fill="#fff"/><ellipse cx="200" cy="159" rx="72" ry="10" fill="#fbe9c3"/><path d="m178 158 20-1m14 4 16-2" stroke="#4f9a4a" stroke-width="4" stroke-linecap="round"/></g>
<path class="breakfast-wave" d="${wave(214, 262)}" fill="#1b7ba9"/>${splash(92)}${splash(308)}</svg>`;

  function panel() {
    const count = openBreakfasts(breakfastDate(), places, pier).length;
    if (!place && !count) return `${pierSelect()}<div class="page-head"><img src="/brand/page-breakfast.svg" alt="" width="72" height="72"><h1>${t('breakfast.question')}</h1></div><p>${t('breakfast.none_open')}</p>`;
    if (!place) return `${pierSelect()}<div class="page-head"><img src="/brand/page-breakfast.svg" alt="" width="72" height="72"><h1>${t('breakfast.question')}</h1></div><p>${t('breakfast.open_today', { count })}</p><button type="button" class="breakfast-draw" data-draw>${t('breakfast.draw')}</button>`;
    return `${pierSelect()}<div class="breakfast-slip"><p>${t('breakfast.result')}</p><h1 tabindex="-1" lang="zh-Hant-TW">${esc(place.name)}</h1><p lang="zh-Hant-TW">${esc(place.address)}</p>${place.opensAt ? `<p class="breakfast-late">${t('breakfast.opens_after', { time: place.opensAt })}</p>` : ''}${place.note ? `<p lang="zh-Hant-TW">${esc(place.note)}</p>` : ''}${redraws ? `<p class="breakfast-count">${t('breakfast.redraws', { count: redraws })}</p>` : ''}</div>
<div class="breakfast-actions"><a class="breakfast-draw" href="${esc(place.map)}" target="_blank" rel="noopener noreferrer">${t('breakfast.open_map')}</a><button type="button" data-share>${t('breakfast.share')}</button><button type="button" data-copy>${t('breakfast.copy')}</button>${count ? `<button type="button" data-draw>${t('breakfast.draw_again')}</button>` : ''}</div>`;
  }

  root.innerHTML = `${scene}<div class="breakfast-panel" data-panel></div><p class="breakfast-toast" role="status" data-status></p><p class="breakfast-hours">${t('breakfast.check_hours')}</p><div data-edit></div>`;
  const box = root.querySelector('[data-panel]');
  const status = root.querySelector('[data-status]');
  box.innerHTML = panel();

  const wait = time => new Promise(resolve => setTimeout(resolve, time));
  // 划船時店名愈換愈慢，只是動畫；結果在開始前就抽好了。
  async function row(names) {
    root.classList.add('rowing');
    box.innerHTML = `<p>${t('breakfast.rowing')}</p><p class="breakfast-spin" aria-hidden="true" lang="zh-Hant-TW"></p>`;
    const spin = box.querySelector('.breakfast-spin');
    const end = performance.now() + rowing;
    for (let index = 0, step = 70; performance.now() + step < end; index++, step *= 1.13) {
      spin.textContent = names[index % names.length];
      await wait(step);
    }
    await wait(Math.max(0, end - performance.now()));
    root.classList.remove('rowing');
  }

  async function draw() {
    if (root.classList.contains('rowing')) return;
    const date = breakfastDate();
    const next = drawBreakfast(date, place, places, pier);
    if (!next) return;
    if (place) redraws++;
    status.textContent = '';
    scrollTo(0, 0);
    if (!matchMedia('(prefers-reduced-motion:reduce)').matches) await row(openBreakfasts(date, places, pier).map(({ name }) => name).sort(() => Math.random() - 0.5));
    place = next;
    box.innerHTML = panel();
    box.querySelector('h1').focus({ preventScroll: true }); // 讀屏會唸出店名
  }

  const message = () => [t('breakfast.share_place', { name: place.name }), `📍 ${place.address} ${place.map}`,
    redraws ? t('breakfast.share_redraws', { count: redraws }) : t('breakfast.share_from')].join('\n');

  async function share() {
    const text = message();
    if (navigator.share) {
      try { return await navigator.share({ text }); } catch (error) { if (error.name === 'AbortError') return; } // 自己關掉分享選單
    }
    open('https://line.me/R/share?text=' + encodeURIComponent(text), '_blank', 'noopener');
  }
  async function copy() {
    try { await navigator.clipboard.writeText(message()); status.textContent = t('breakfast.copied'); } catch { status.textContent = t('breakfast.copy_failed'); }
  }

  // ---- 幹部編輯名單 ----
  const weekday = day => new Intl.DateTimeFormat(document.documentElement.lang || 'zh-TW', { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 11, 27 + day)));
  let editing = null; // null 沒在編輯；'' 新增；其他是正在修改的店名
  async function api(method = 'GET', body) {
    const response = await fetch('/api/breakfast', { method, credentials: 'same-origin', cache: 'no-store', ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(i18nError(data, t('common.cant_connect_try_again_later')));
    return data;
  }
  function form() {
    const item = places.find(({ name }) => name === editing) ?? { name: '', address: '', map: '', opensAt: null, closedDays: [], note: '', piers: [] };
    const field = (name, label, value, extra = '') => `<label>${label}<input name="${name}" value="${esc(value)}" ${extra}></label>`;
    return `<form><h2>${editing ? t('breakfast.edit_place', { name: esc(editing) }) : t('breakfast.add')}</h2>
${field('name', t('breakfast.name'), item.name, 'required maxlength="24"')}${field('address', t('breakfast.address'), item.address, 'required maxlength="40"')}
${field('map', t('breakfast.map'), item.map, 'required')}<small>${t('breakfast.map_help')}</small>
<fieldset class="breakfast-pier-options"><legend>${t('breakfast.piers')}</legend>${breakfastPiers.map(key => `<label><input type="checkbox" name="piers" value="${key}" ${item.piers?.includes(key) ? 'checked' : ''}>${pierLabels()[key]}</label>`).join('')}</fieldset>
<fieldset><legend>${t('breakfast.closed')}</legend>${[1, 2, 3, 4, 5, 6, 0].map(day => `<label><input type="checkbox" name="closed" value="${day}" ${item.closedDays.includes(day) ? 'checked' : ''}>${weekday(day)}</label>`).join('')}</fieldset>
${field('opensAt', t('breakfast.opens_at'), item.opensAt?.padStart(5, '0') ?? '', 'type="time"')}${field('note', t('breakfast.note'), item.note, 'maxlength="60"')}
<p class="breakfast-edit-error" role="alert" data-edit-error></p>
<div class="breakfast-edit-actions"><button>${editing ? t('breakfast.save') : t('breakfast.add')}</button><button type="button" data-cancel-edit>${t('common.cancel')}</button></div></form>`;
  }
  // 表單在原地打開：新增在清單最上面，修改就在那一間的位置。結果訊息也寫在剛改的那一間旁邊，畫面不跳走。
  function editor(message = '', at = -1, open = true) {
    const said = message ? `<p class="breakfast-edit-said" role="status" tabindex="-1" data-edit-said>${esc(message)}</p>` : '';
    root.querySelector('[data-edit]').innerHTML = `<details class="breakfast-edit" ${open ? 'open' : ''}><summary>${t('breakfast.edit')}</summary>
${editing === '' ? form() : `<button type="button" data-add-place>${t('breakfast.add')}</button>`}${at < 0 ? said : ''}
<ul>${places.map((shop, index) => `${editing === shop.name ? `<li>${form()}</li>` : `<li><span lang="zh-Hant-TW"><strong>${esc(shop.name)}</strong><small>${esc(shop.address)}</small><small>${(shop.piers ?? []).map(key => pierLabels()[key]).join(" / ") || t('breakfast.unassigned')}</small>${shop.closedDays.length ? `<small>${t('breakfast.closed_on', { days: [...shop.closedDays].sort((a, b) => (a || 7) - (b || 7)).map(weekday) })}</small>` : ''}</span><button type="button" data-edit-place="${index}">${t('common.edit')}</button><button type="button" class="danger" data-remove-place="${index}">${t('breakfast.delete')}</button></li>`}${at === index ? `<li>${said}</li>` : ''}`).join('')}</ul></details>`;
  }
  const show = element => { element?.focus({ preventScroll: true }); element?.scrollIntoView({ block: 'center' }); };
  function edit(name) {
    editing = name;
    editor();
    root.querySelector('.breakfast-edit form').scrollIntoView({ block: 'start' });
    root.querySelector('.breakfast-edit form input').focus({ preventScroll: true });
  }
  function apply(data, message = '', at = -1) {
    places = data.places;
    editing = null;
    if (!root.classList.contains('rowing')) box.innerHTML = panel();
    if (!data.can_edit) return;
    editor(message, at, Boolean(message));
    if (message) show(root.querySelector('[data-edit-said]'));
  }
  root.addEventListener('submit', async event => {
    event.preventDefault();
    const button = event.target.querySelector('.breakfast-edit-actions button');
    const error = event.target.querySelector('[data-edit-error]');
    const data = new FormData(event.target);
    button.disabled = true;
    error.textContent = '';
    try {
      const saved = await api('PUT', { ...(editing ? { original: editing } : {}), ...Object.fromEntries(['name', 'address', 'map', 'opensAt', 'note'].map(key => [key, data.get(key)])), closedDays: data.getAll('closed').map(Number), piers: data.getAll('piers') });
      const at = editing ? places.findIndex(({ name }) => name === editing) : saved.places.length - 1;
      apply(saved, t('breakfast.saved', { name: data.get('name') }), at);
    } catch (failure) { error.textContent = failure.message; }
    button.disabled = false;
  });
  async function remove(index) {
    const { name } = places[index];
    if (!confirm(t('breakfast.remove_confirm', { name }))) return;
    try { apply(await api('DELETE', { name }), t('breakfast.removed', { name }), index - 1); } catch (failure) { editing = null; editor(failure.message, index); const said = root.querySelector('[data-edit-said]'); said.classList.add('wrong'); show(said); }
  }
  (async () => { try { apply(await api()); } catch { /* 讀不到就用預設名單，照樣能抽 */ } })();

  root.addEventListener('change', ({ target }) => {
    if (!target.matches?.('[data-pier]')) return;
    pier = target.value;
    place = null;
    status.textContent = '';
    box.innerHTML = panel();
    box.querySelector('[data-pier]').focus({ preventScroll: true });
  });
  root.addEventListener('click', ({ target }) => {
    const change = target.closest('[data-edit-place]'), gone = target.closest('[data-remove-place]');
    if (change) return edit(places[change.dataset.editPlace].name);
    if (target.closest('[data-add-place]')) return edit('');
    if (gone) return void remove(Number(gone.dataset.removePlace));
    if (target.closest('[data-cancel-edit]')) {
      const index = places.findIndex(({ name }) => name === editing);
      editing = null;
      editor();
      return show(root.querySelector(index < 0 ? '[data-add-place]' : `[data-edit-place="${index}"]`));
    }
    if (target.closest('[data-draw]')) draw();
    else if (target.closest('[data-share]')) share();
    else if (target.closest('[data-copy]')) copy();
  });
})();
