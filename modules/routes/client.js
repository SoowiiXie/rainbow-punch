'use strict';

// /routes 的畫面：列表、上傳預覽、單條路線與重播。解析與計算在 track.js；API 見同目錄 README.md。
(() => {
  const root = document.querySelector('#routes-app');
  const tileHost = 'https://wmts.nlsc.gov.tw/wmts/EMAP/default/GoogleMapsCompatible/';
  const [mapWidth, mapHeight] = [400, 440];
  const replaySeconds = 18;
  const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, character => escapes[character]);
  const km = (metres, digits = 2) => (metres / 1000).toFixed(digits);
  const two = value => String(value).padStart(2, '0');
  const clock = seconds => { const all = Math.round(seconds); const hours = Math.floor(all / 3600); return (hours ? hours + ':' + two(Math.floor(all / 60) % 60) : Math.floor(all / 60)) + ':' + two(all % 60); };
  const taiwan = time => new Date(time + 8 * 3600000).toISOString();
  const uploadedAt = route => i18nMoment(route.uploaded_at).replace(/（.）/, ''); // 繁體中文不列星期：12/25 21:48
  const startAt = route => taiwan(Date.parse(route.started_at)).slice(11, 16);
  const speed = (metres, seconds) => seconds ? (metres / seconds * 3.6).toFixed(1) : '0.0';

  async function call(path, method = 'GET', body) {
    let response;
    let data = {};
    try {
      response = await fetch(path, { method, credentials: 'same-origin', cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body) });
      data = await response.json();
    } catch { /* 連不上，用下面的通用訊息 */ }
    if (response?.status === 401) location.assign('/home?next=' + encodeURIComponent(location.pathname + location.search));
    if (!response?.ok) throw Object.assign(new Error(i18nError(data, t('common.cant_connect_try_again_later'))), { status: response?.status, code: data.code, existing: data.existing });
    return data;
  }

  // ---- 地圖：圖磚與路線都放在同一個 SVG。圖磚載不到時移除，底色上仍看得到路線 ----
  const line = (points, place) => points.map(point => place(point).map(value => value.toFixed(1)).join()).join(' ');
  function map(points, faded = null) {
    const { tiles, place } = rpTrack.fit(points, mapWidth, mapHeight);
    const best = faded ? null : rpTrack.fastest(points);
    const path = line(points, place);
    const dot = (point, name) => { const [x, y] = place(point); return `<circle class="${name}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6"/>`; };
    return { place, markup: `<figure class="routes-map"><svg viewBox="0 0 ${mapWidth} ${mapHeight}" role="img" aria-label="${t('routes.map_label')}">
<g data-tiles>${tiles.map(({ zoom, row, column, x, y, size }) => `<image href="${tileHost}${zoom}/${row}/${column}" x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${(size + 0.6).toFixed(2)}" height="${(size + 0.6).toFixed(2)}"/>`).join('')}</g>
${faded ? `<polyline class="routes-cut" points="${line(faded, place)}"/>` : ''}<polyline class="routes-edge" points="${path}"/><polyline class="routes-line" points="${path}"/>
${best ? `<polyline class="routes-best" points="${line(points.slice(best.start, best.end + 1), place)}"/>` : ''}<polyline class="routes-trail" points="${path}" data-trail/>
${dot(points.at(-1), 'routes-end')}${dot(points[0], 'routes-start')}<path class="routes-boat" d="M-15 0Q-9-6 5-6 12-5 17 0 12 5 5 6-9 6-15 0z" data-boat visibility="hidden"/></svg>
<figcaption><span class="routes-key start">${t('routes.start')}</span><span class="routes-key end">${t('routes.end')}</span>${best ? `<span class="routes-key best">${t('routes.best_500')}</span>` : ''}<small data-no-tiles hidden>${t('routes.map_failed')}</small><small><a href="https://maps.nlsc.gov.tw/" target="_blank" rel="noopener noreferrer">${t('routes.map_source')}</a></small></figcaption></figure>` };
  }
  root.addEventListener('error', ({ target }) => { // 圖片的 error 不會冒泡，用 capture
    if (!target.closest?.('[data-tiles]')) return;
    const tiles = target.closest('[data-tiles]');
    target.remove();
    if (!tiles.childElementCount) tiles.closest('figure').querySelector('[data-no-tiles]').hidden = false;
  }, true);

  const back = (href, text) => `<p class="page-back"><a href="${href}">${text}</a></p>`;
  const fail = (error, href = '/home', text = t('common.back_member_home')) => { root.innerHTML = `${back(href, text)}<h1>${t('routes.title')}</h1><section class="admin-card"><p role="alert">${esc(error.message)}</p></section>`; };

  // ---- 列表 ----
  const uploadBox = () => `<div class="routes-upload"><label class="button dark">${t('routes.upload')}<input type="file" data-file></label><p>${t('routes.everyone_sees')}</p><details><summary>${t('routes.how_export')}</summary><p>${t('routes.how_export_text')}</p></details><p class="routes-error" role="alert" data-upload-error></p></div>`;
  async function list() {
    const { season, total, own, routes } = await call('/api/routes');
    // 上面是自己的，下面是全隊的；沒有進行中賽季時只有累計。沒有連結隊員的帳號只看得到全隊。
    const figures = (items, name) => `<dl${name ? ` class="${name}"` : ''}>${items.map(([label, metres]) => `<div><dt>${label}</dt><dd><strong>${km(metres, 1)}</strong> ${t('routes.km_unit')}</dd></div>`).join('')}</dl>`;
    const mine = own ? [...(season ? [[t('routes.my_season'), own.season_m]] : []), [t('routes.my_all_time'), own.total_m]] : [];
    const team = [...(season ? [[t('routes.team_season'), season.distance_m]] : []), [t('routes.team_all_time'), total.distance_m]];
    const days = new Map();
    for (const route of routes) days.set(route.date, [...days.get(route.date) ?? [], route]);
    // 同一艘船同一天有兩趟時，加上開始時間區分。
    const again = route => days.get(route.date).filter(item => item.label === route.label).length > 1 && route.started_at;
    const row = route => `<a class="routes-row" href="/routes?id=${encodeURIComponent(route.id)}"><strong>${esc(route.label)}${again(route) ? ` ${startAt(route)}` : ''}</strong><span>${t('routes.km', { km: km(route.distance_m) })}</span><small>${clock(route.duration_s)}${route.best_500_s ? punct.pipe + t('routes.best_500_time', { time: clock(route.best_500_s) }) : ''}</small></a>`;
    // 以路線筆數分頁；同日多趟仍保留日期與開始時間。
    const pageSize = 10;
    const pages = Math.max(1, Math.ceil(routes.length / pageSize));
    function routePage(requested = 1) {
      const page = Math.min(pages, Math.max(1, requested));
      const pageDays = new Map();
      for (const route of routes.slice((page - 1) * pageSize, page * pageSize)) pageDays.set(route.date, [...pageDays.get(route.date) ?? [], route]);
      return [...pageDays].map(([date, items]) => `<section class="routes-day"><h3>${i18nDate(date)}</h3>${items.map(row).join('')}</section>`).join('') + (pages > 1 ? `<div class="admin-actions member-page-controls"><button type="button" class="subtle" data-route-page="${page - 1}" ${page === 1 ? 'disabled' : ''}>${t('common.previous')}</button><span role="status">${t('common.page_page_pages', { page, pages })}</span><button type="button" class="subtle" data-route-page="${page + 1}" ${page === pages ? 'disabled' : ''}>${t('common.next')}</button></div>` : '');
    }
    root.innerHTML = `${back('/home', t('common.back_member_home'))}<div class="page-head"><img src="/brand/page-routes.svg" alt="" width="72" height="72"><h1>${t('routes.title')}</h1></div>
<section class="routes-season"><svg viewBox="0 0 400 120" preserveAspectRatio="none" aria-hidden="true"><path d="M-10 96C70 96 60 40 140 44s70 62 140 50 60-70 140-66"/></svg>${own ? figures(mine) + (own.total_m ? '' : `<small>${t('routes.own_hint')}</small>`) : ''}${figures(team, own ? 'routes-team' : '')}<small>${t('routes.season_note')}</small></section>
${uploadBox()}
${routes.length ? `<section data-route-history><h2 tabindex="-1">${t('routes.history')}${punct.open}${routes.length}${punct.close}</h2><div data-route-list>${routePage()}</div></section>` : `<p class="routes-none">${t('routes.none')}</p>`}`;
    root.addEventListener('click', event => {
      const paging = event.target.closest('[data-route-page]');
      if (!paging) return;
      const section = paging.closest('[data-route-history]');
      section.querySelector('[data-route-list]').innerHTML = routePage(Number(paging.dataset.routePage));
      section.querySelector('h2').focus({ preventScroll: true });
      section.scrollIntoView({ block: 'start' });
    });
  }

  // ---- 上傳：選檔 → 修剪與預覽 → 送出。送出前都留在這支手機 ----
  let draft = null;
  const reasons = { format: t('routes.error_format'), no_gps: t('routes.error_no_gps'), no_time: t('routes.error_no_time'), size: t('routes.error_size'), short: t('routes.error_short') };
  async function choose(input) {
    const file = input.files[0];
    if (!file) return;
    const status = root.querySelector('[data-upload-error]');
    status.textContent = '';
    try {
      if (file.size > 40000000) throw new Error('size');
      const points = rpTrack.parse(await file.text());
      const range = rpTrack.trimRide(points);
      if (rpTrack.cumulative(points.slice(range[0], range[1] + 1)).at(-1) < 100) throw new Error('short');
      draft = { points, range, auto: range, label: '', picked: false, boats: [], date: '' };
      preview();
    } catch (error) { status.textContent = reasons[error.message] ?? t('routes.error_format'); }
    input.value = ''; // 同一個檔案可以再選一次
  }
  const selected = () => draft.points.slice(draft.range[0], draft.range[1] + 1);
  const timeAt = index => taiwan(draft.points[index][2]).slice(11, 16);
  const minutes = (from, to) => Math.round((draft.points[to][2] - draft.points[from][2]) / 60000);

  function preview() {
    const last = draft.points.length - 1;
    const cut = minutes(0, draft.auto[0]) + minutes(draft.auto[1], last);
    root.innerHTML = `${back('/routes', t('routes.back'))}<h1>${t('routes.check')}</h1>
${cut ? `<p class="routes-notice">${t('routes.auto_trimmed', { minutes: cut })}</p>` : ''}<div data-map></div>
<section class="routes-trim"><h2>${t('routes.trim')}</h2><p>${t('routes.trim_note')}</p><p class="routes-walk">${t('routes.trim_walk')}</p><label>${t('routes.start')} <output data-time="0"></output><input type="range" min="0" max="${last}" value="${draft.range[0]}" data-trim="0"></label><label>${t('routes.end')} <output data-time="1"></output><input type="range" min="0" max="${last}" value="${draft.range[1]}" data-trim="1"></label></section>
<dl class="routes-stats" data-stats></dl>
<form class="routes-form"><div><b>${t('routes.date')}</b><span data-date></span></div><div class="routes-choice" data-choice></div><button class="button dark" data-send disabled>${t('routes.send')}</button><p>${t('routes.everyone_sees')}</p><p class="routes-error" role="alert" data-send-error></p></form><dialog class="routes-replace" aria-labelledby="routes-replace-text"><p id="routes-replace-text"></p><div><button type="button" class="button dark" value="yes">${t('routes.replace')}</button><button type="button" class="subtle" value="no">${t('common.cancel')}</button></div></dialog>`;
    draw();
    scrollTo(0, 0);
  }
  function numbers() {
    const points = selected();
    const metres = rpTrack.cumulative(rpTrack.compact(points)).at(-1);
    const seconds = (points.at(-1)[2] - points[0][2]) / 1000;
    root.querySelector('[data-stats]').innerHTML = stats({ distance_m: metres, duration_s: seconds });
    draft.range.forEach((index, side) => { root.querySelector(`[data-time="${side}"]`).textContent = timeAt(index); });
    const date = taiwan(points[0][2]).slice(0, 10);
    if (date !== draft.date) { draft.date = date; root.querySelector('[data-date]').textContent = i18nDate(date); loadBoats(date); } else pickBoat();
  }
  function draw() {
    const every = Math.ceil(draft.points.length / 1000);
    root.querySelector('[data-map]').innerHTML = map(rpTrack.compact(selected()), draft.points.filter((_, index) => index % every === 0)).markup;
    numbers();
  }
  // 船名：列出當天已公布的船；「其他」或當天沒有船時才自己填。
  async function loadBoats(date) {
    const button = root.querySelector('[data-send]');
    button.disabled = true;
    const { boats } = await call('/api/routes/boats?date=' + date).catch(() => ({ boats: [] })); // 查不到就自己填
    if (draft.date !== date || !button.isConnected) return;
    Object.assign(draft, { boats, picked: false });
    root.querySelector('[data-choice]').innerHTML = `${boats.length ? `<label>${t('routes.boat')}<select name="boat_id">${boats.map(boat => `<option value="${esc(boat.id)}">${esc(boat.name)} ${esc(boat.starts)}–${esc(boat.ends)}</option>`).join('')}<option value="">${t('routes.other_boat')}</option></select></label>` : ''}<label data-other>${boats.length ? t('routes.other_name') : t('routes.boat')}<input name="label" maxlength="20" required autocomplete="off" value="${esc(draft.label)}"></label>`;
    pickBoat();
    button.disabled = false;
  }
  // 自己選過就不再改；還沒選時，修剪後重新找重疊最久的。
  function pickBoat() {
    const select = root.querySelector('[name=boat_id]');
    if (!select) return;
    const points = selected();
    if (!draft.picked) select.value = rpTrack.pickBoat(draft.boats, draft.date, points[0][2], points.at(-1)[2])?.id ?? '';
    const other = root.querySelector('[data-other]');
    other.hidden = other.querySelector('input').disabled = select.value !== '';
  }
  // 同一趟已經有人傳過：問要不要取代。取消時檔案與修剪都還在。
  function confirmReplace({ uploader, distance_m: metres, duration_s: seconds }) {
    const box = root.querySelector('.routes-replace');
    const facts = { distance: t('routes.km', { km: km(metres) }), time: clock(seconds) };
    box.querySelector('p').textContent = uploader ? t('routes.replace_question', { name: uploader, ...facts }) : t('routes.replace_question_unknown', facts);
    box.returnValue = '';
    box.onclick = ({ target }) => { if (target.value) box.close(target.value); };
    box.showModal();
    return new Promise(resolve => box.addEventListener('close', () => resolve(box.returnValue === 'yes'), { once: true }));
  }
  async function send(form) {
    const status = root.querySelector('[data-send-error]');
    const button = root.querySelector('[data-send]');
    const points = selected();
    const body = { date: draft.date, ...(form.elements.boat_id?.value ? { boat_id: form.elements.boat_id.value } : { label: form.elements.label.value.trim() }), started_at: new Date(points[0][2]).toISOString(), points: rpTrack.compact(points) };
    status.textContent = '';
    button.disabled = true;
    try {
      const route = await rpTrack.submit(replace => call('/api/routes', 'POST', { ...body, ...replace }), confirmReplace);
      if (route) return location.assign('/routes?id=' + encodeURIComponent(route.id));
    } catch (error) {
      status.textContent = error.message;
      if (error.code === 'routes.boat_not_available') return loadBoats(draft.date); // 船次剛改過，重新列出
    }
    button.disabled = false;
  }

  // ---- 單條路線 ----
  const stats = ({ distance_m: metres, duration_s: seconds, ...route }) => [[t('routes.distance'), t('routes.km', { km: km(metres) })], [t('routes.time'), clock(seconds)], [t('routes.average'), t('routes.kmh', { speed: speed(metres, seconds) })],
    ...('best_500_s' in route ? [[t('routes.best_500'), route.best_500_s ? clock(route.best_500_s) : t('routes.under_500')]] : [])].map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join('');
  async function detail(id) {
    const [route, session] = await Promise.all([call('/api/routes/' + encodeURIComponent(id)), call('/api/session').catch(() => ({}))]);
    const canDelete = route.mine || session.account?.permissions?.includes('training');
    const { markup, place } = map(route.points);
    root.innerHTML = `${back('/routes', t('routes.back'))}<h1>${esc(route.label)}</h1><p class="routes-when">${i18nDate(route.date)}${route.started_at ? ' ' + startAt(route) : ''}</p>${markup}
<div class="routes-replay"><button type="button" class="button dark" data-play>${t('routes.replay')}</button><input type="range" min="0" max="1000" value="0" aria-label="${t('routes.replay_position')}" data-seek><output data-now></output></div>
<dl class="routes-stats">${stats(route)}</dl><p class="routes-by">${route.uploader ? t('routes.uploaded_by', { name: esc(route.uploader), time: uploadedAt(route) }) : t('routes.uploaded_at', { time: uploadedAt(route) })}</p>
${canDelete ? `<div class="routes-delete"><button type="button" class="subtle" data-delete>${t('routes.delete')}</button><div data-confirm hidden><p>${t('routes.delete_confirm')}</p><button type="button" class="button routes-danger" data-delete-yes>${t('routes.delete')}</button><button type="button" class="subtle" data-delete-no>${t('common.cancel')}</button></div><p class="routes-error" role="alert" data-delete-error></p></div>` : ''}`;
    replay(route.points, place);
    root.addEventListener('click', async ({ target }) => {
      const box = root.querySelector('[data-confirm]');
      if (target.closest('[data-delete]')) { box.hidden = false; target.hidden = true; box.querySelector('[data-delete-no]').focus(); }
      if (target.closest('[data-delete-no]')) { box.hidden = true; const button = root.querySelector('[data-delete]'); button.hidden = false; button.focus(); }
      if (target.closest('[data-delete-yes]')) {
        target.disabled = true;
        try { await call('/api/routes/' + encodeURIComponent(id), 'DELETE'); location.replace('/routes'); } catch (error) { root.querySelector('[data-delete-error]').textContent = error.message; target.disabled = false; }
      }
    });
  }

  // 重播：整趟縮成約 18 秒。設定「減少動態效果」的人不自動移動，用拉桿自己看。
  function replay(points, place) {
    const [button, seek, now, boat, trail] = ['play', 'seek', 'now', 'boat', 'trail'].map(name => root.querySelector(`[data-${name}]`));
    const spots = points.map(place);
    const sums = rpTrack.cumulative(points);
    const drawn = spots.reduce((list, spot, index) => { list.push(index ? list[index - 1] + Math.hypot(spot[0] - spots[index - 1][0], spot[1] - spots[index - 1][1]) : 0); return list; }, []);
    const total = points.at(-1)[2];
    let frame = 0;
    let done = 0;
    const text = playing => { button.textContent = playing ? t('routes.pause') : t('routes.replay'); };
    function show(part) {
      done = part;
      const seconds = part * total;
      let index = 1;
      for (let low = 1, high = points.length - 1; low <= high;) { const middle = (low + high) >> 1; if (points[middle][2] >= seconds) { index = middle; high = middle - 1; } else low = middle + 1; }
      const share = (seconds - points[index - 1][2]) / (points[index][2] - points[index - 1][2]);
      const between = list => list[index - 1] + (list[index] - list[index - 1]) * share;
      const [x, y] = [0, 1].map(axis => spots[index - 1][axis] + (spots[index][axis] - spots[index - 1][axis]) * share);
      const [from, to] = [Math.max(0, index - 8), Math.min(points.length - 1, index + 8)];
      if (Math.hypot(spots[to][0] - spots[from][0], spots[to][1] - spots[from][1]) > 1) boat.dataset.angle = Math.atan2(spots[to][1] - spots[from][1], spots[to][0] - spots[from][0]) * 180 / Math.PI;
      boat.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${Number(boat.dataset.angle ?? 0).toFixed(1)})`);
      boat.setAttribute('visibility', 'visible');
      trail.setAttribute('stroke-dasharray', `${between(drawn).toFixed(1)} ${(drawn.at(-1) + 1).toFixed(1)}`);
      root.querySelector('.routes-map').classList.add('replaying');
      seek.value = Math.round(part * 1000);
      seek.setAttribute('aria-valuetext', clock(seconds));
      now.textContent = [clock(seconds), t('routes.km', { km: km(between(sums)) }), t('routes.kmh', { speed: speed(sums[to] - sums[from], points[to][2] - points[from][2]) })].join(punct.pipe);
    }
    function stop() { cancelAnimationFrame(frame); frame = 0; text(false); }
    function play() {
      if (frame) return stop();
      const start = done >= 1 ? 0 : done;
      let began;
      const step = time => {
        began ??= time;
        const part = Math.min(1, start + (time - began) / 1000 / replaySeconds);
        show(part);
        if (part < 1) frame = requestAnimationFrame(step); else stop();
      };
      text(true);
      frame = requestAnimationFrame(step);
    }
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) button.hidden = true;
    button.addEventListener('click', play);
    seek.addEventListener('input', () => { if (frame) stop(); show(seek.value / 1000); });
  }

  root.addEventListener('change', ({ target }) => {
    if (target.matches('[data-file]')) choose(target);
    if (target.name === 'boat_id') { draft.picked = true; pickBoat(); if (!target.value) root.querySelector('[name=label]').focus(); }
    if (target.matches('[data-trim]')) draw(); // 放開拉桿才重新置中並載入圖磚
  });
  root.addEventListener('input', ({ target }) => {
    if (target.name === 'label') draft.label = target.value;
    if (!target.matches('[data-trim]')) return;
    const side = Number(target.dataset.trim);
    const other = draft.range[1 - side];
    const gap = 10;
    draft.range = [...draft.range];
    draft.range[side] = side ? Math.max(Number(target.value), other + gap) : Math.min(Number(target.value), other - gap);
    target.value = draft.range[side];
    numbers();
  });
  root.addEventListener('submit', event => { event.preventDefault(); if (event.target.matches('.routes-form')) send(event.target); });

  const id = new URL(location.href).searchParams.get('id');
  (id ? detail(id) : list()).catch(error => id ? fail(error, '/routes', t('routes.back')) : fail(error));
})();
