'use strict';

// 可重用的本人船次。頁面載入 /boats.js 後，畫面上的 [data-my-boats] 會自動顯示；動態產生的內容改呼叫 window.rpBoats.mount(元素)。
// 選項：date 優先顯示的日期；days 往後查詢的天數（首頁可用 7）；history 是否提供過去船次。資料一律由 /api/me/boats 依登入者取得，元件不接受指定隊員。
window.rpBoats = (() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const add = (date, days) => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
  const dateLabel = i18nDate;
  const today = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  const sides = { '': t('common.not_set'), L: t('common.left'), R: t('common.right'), both: t('common.either'), 'L>R': t('common.left_right'), 'R>L': t('common.right_left') };
  const role = value => value === 'coach' ? t('common.coach') : value === 'helm' ? t('common.steerer') : value[0] === 'L' ? t('dispatch.left_row_row', { row: value.slice(1) }) : t('dispatch.right_row_row', { row: value.slice(1) });
  const kg = value => value == null ? t('dispatch.no_weight') : value + ' kg';

  let linked = true; // 帳號是否已連結隊員主檔；所有元件都是同一個登入者
  async function load(from, to) {
    const response = await fetch('/api/me/boats?from=' + from + '&to=' + to, { credentials: 'same-origin', cache: 'no-store' });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(i18nError(body, t('dispatch.couldnt_load_boats_try_again_later'))), { status: response.status });
    linked = body.linked !== false;
    return body.boats;
  }

  function seat(boat, side, row) {
    const person = boat.seats.find(item => item.side === side && item.row === row);
    if (!person) return '<td class="boat-seat" data-empty>' + t('dispatch.empty') + '</td>';
    return `<td class="boat-seat"${person.mine ? ' data-mine' : ''}${person.other ? ' data-other' : ''}><strong>${esc(person.name)}</strong> <span class="boat-kg">${kg(person.weight)}</span><small>${person.mine ? '<b>' + t('dispatch.seat') + '</b> · ' : ''}${sides[person.preference] ?? t('common.not_set')}${person.other ? ` <span class="seat-other">${t('dispatch.other_boat')}</span>` : ''}</small></td>`;
  }

  function detail(boat, compact = false) {
    const place = `${esc(practiceVenueLabel(boat.venue))} <a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(boat.venue)}" target="_blank" rel="noopener noreferrer">${t('common.map')}</a>`;
    const head = `<h2>${esc(boat.name)}</h2><p class="boat-when"><strong>${dateLabel(boat.date)} ${boat.starts}–${boat.ends}</strong><br>${place}</p>`;
    if (boat.status === 'cancelled') return head + '<p class="boat-cancelled">' + t('dispatch.practice_cancelled_boats_lineup_no_longer') + '</p>';
    const { left, right, difference, total, missing, helmMissing } = boat.weights;
    return `${head}<p class="boat-mine">${t('dispatch.position_roles', { roles: boat.roles.map(role).join(punct.list) })}</p>
${boat.kind || boat.training ? `<p>${[boat.kind, boat.training].filter(Boolean).map(esc).join(' · ')}</p>` : ''}
<dl class="boat-staff">${boat.gather_at ? `<div><dt>${t('dispatch.gather')}</dt><dd>${esc(boat.gather_at)}</dd></div>` : ''}${boat.warmup_at || boat.warmup ? `<div><dt>${t('dispatch.warm_up')}</dt><dd>${esc(boat.warmup_at ?? '')}${boat.warmup ? ` <small>${esc(boat.warmup)}</small>` : ''}</dd></div>` : ''}<div${boat.roles.includes('coach') ? ' data-mine' : ''}><dt>${t('common.coach')}</dt><dd>${esc(boat.coach || t('common.not_assigned_2'))}</dd></div><div${boat.roles.includes('helm') ? ' data-mine' : ''}><dt>${t('common.steerer')}</dt><dd>${boat.helm ? esc(boat.helm) + ` <small>${kg(boat.helm_weight)}</small>` : t('common.not_assigned_2')}</dd></div></dl>
${compact ? `<details class="member-optional home-boat-seats"><summary>${t('home.view_seats')}</summary>` : ''}<div class="boat-plan"><i aria-hidden="true"></i><i aria-hidden="true"></i><table class="boat-table"><thead><tr><th scope="col">${t('common.left')}</th><th scope="col">${t('dispatch.row')}</th><th scope="col">${t('common.right')}</th></tr></thead><tbody>${Array.from({ length: boat.rows }, (_, index) => `<tr>${seat(boat, 'L', index + 1)}<th scope="row">${index + 1}</th>${seat(boat, 'R', index + 1)}</tr>`).join('')}</tbody></table></div>
${boat.seats.some(item => item.other) ? `<p class="boat-legend"><span class="seat-other">${t('dispatch.other_boat')}</span> ${t('dispatch.other_boat_legend')}</p>` : ''}
<dl class="boat-weights"><div><dt>${t('dispatch.left_side')}</dt><dd>${left} kg</dd></div><div><dt>${t('dispatch.right_side')}</dt><dd>${right} kg</dd></div><div><dt>${t('dispatch.difference')}</dt><dd>${Math.abs(difference)} kg</dd><dd class="boat-hint">${difference ? (difference > 0 ? t('dispatch.left_heavier') : t('dispatch.right_heavier')) : t('dispatch.balanced')}</dd></div><div><dt>${missing || helmMissing ? t('dispatch.known_total') : t('dispatch.total_2')}</dt><dd>${total} kg</dd>${boat.helm && !helmMissing ? '<dd class="boat-hint">' + t('dispatch.with_steerer') + '</dd>' : ''}</div></dl>
<p><small>${missing ? t('dispatch.missing_person_has_no_weight_arent_2', { missing }) : ''}${t('dispatch.weights_from_when_lineup_was_published')}</small></p>${compact ? '</details>' : ''}`;
  }

  function mount(root, { date = null, days = 100, history = true, compact = false } = {}) {
    let wanted = /^\d{4}-\d{2}-\d{2}$/.test(date ?? '') && !Number.isNaN(Date.parse(date)) ? date : null;
    let past = Boolean(wanted && wanted < today());
    let boats = null;
    let selected = 0;
    let failure = null;
    let request = 0;

    async function refresh() {
      const ticket = ++request;
      failure = null;
      try {
        const now = today();
        const next = past ? (await load(wanted && wanted < add(now, -100) ? wanted : add(now, -100), wanted && wanted < add(now, -100) ? add(wanted, 100) : add(now, -1))).reverse() : await load(now, add(now, Math.min(days, 100)));
        if (ticket !== request) return;
        const keep = boats?.[selected]?.id;
        boats = next;
        const index = keep ? boats.findIndex(boat => boat.id === keep) : wanted ? boats.findIndex(boat => boat.date === wanted) : boats.findIndex(boat => boat.status !== 'cancelled');
        selected = Math.max(0, index);
      } catch (error) {
        if (ticket !== request) return;
        failure = error;
      }
      render();
    }

    function render() {
      if (failure) {
        const signIn = failure.status === 401;
        root.innerHTML = `<section class="admin-card"><p>${signIn ? t('dispatch.log_in_see_boats') : esc(failure.status ? failure.message : t('dispatch.cant_connect_right_now_try_again'))}</p><div class="admin-actions">${signIn ? `<a class="button dark" href="/home?next=${encodeURIComponent(location.pathname + location.search)}">${t('common.log_in_sign_up_2')}</a>` : '<button type="button" data-boats-reload>' + t('dispatch.reload') + '</button>'}</div></section>`;
        return;
      }
      const missing = wanted && !boats.some(boat => boat.date === wanted);
      const periods = history ? `<div class="boat-period" role="group" aria-label="${t('dispatch.choose_boat')}"><button type="button" class="subtle" data-boats-period="upcoming" aria-pressed="${!past}">${t('dispatch.back_upcoming_boats')}</button><button type="button" class="subtle" data-boats-period="past" aria-pressed="${past}">${t('dispatch.see_past_boats')}</button></div>` : '';
      const selector = boats.length > 1 && history ? `<label class="boat-picker">${t('dispatch.choose_boat')}<select data-boats-select>${boats.map((boat, index) => `<option value="${index}"${index === selected ? ' selected' : ''}>${esc(dateLabel(boat.date))} ${esc(boat.starts)} · ${esc(boat.name)}${boat.status === 'cancelled' ? t('common.cancelled_2') : ''}</option>`).join('')}</select></label>` : '';
      const tabs = boats.length > 1 && !history ? `<div class="boat-tabs" role="group" aria-label="${t('dispatch.choose_boat')}">${boats.map((boat, index) => `<button type="button" class="subtle" data-boats-open="${index}" aria-pressed="${index === selected}"><strong>${dateLabel(boat.date)} ${boat.starts}</strong><span>${esc(boat.name)}${boat.status === 'cancelled' ? t('common.cancelled_2') : ''}</span></button>`).join('')}</div>` : '';
      root.innerHTML = `${periods}${selector}${missing ? `<p>${t('dispatch.no_published_boats_for_on_wanted', { wanted: dateLabel(wanted) })}</p>` : ''}${tabs}
${boats.length ? `<article class="admin-card my-boat" aria-live="polite">${detail(boats[selected], compact)}</article>` : `<section class="admin-card"><p>${past ? t('dispatch.no_boats_for_in_last_100') : days < 30 ? t('dispatch.no_published_boats_for_in_next', { days }) : t('dispatch.no_published_boats_for_right_now')}</p>${linked ? '' : '<p>' + t('common.link_member_record_first') + '</p>'}</section>`}`;
    }

    root.addEventListener('change', event => {
      if (!event.target.matches('[data-boats-select]')) return;
      selected = Number(event.target.value);
      render();
      root.querySelector('[data-boats-select]')?.focus({ preventScroll: true });
    });
    root.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button || !root.contains(button)) return;
      if (button.dataset.boatsOpen !== undefined) {
        selected = Number(button.dataset.boatsOpen);
        render();
        root.querySelector(`[data-boats-open="${selected}"]`)?.focus({ preventScroll: true });
      } else if (button.dataset.boatsPeriod !== undefined) {
        const nextPast = button.dataset.boatsPeriod === 'past';
        if (nextPast === past) return;
        past = nextPast; wanted = null; boats = null; button.disabled = true;
        void refresh().then(() => root.querySelector('[data-boats-period][aria-pressed="true"]')?.focus({ preventScroll: true }));
      }
      else if (button.dataset.boatsReload !== undefined) void refresh();
    });
    // 從其他視窗回來時取得最新公布內容。
    let loadedAt = Date.now();
    document.addEventListener('visibilitychange', () => { if (!document.hidden && root.isConnected && boats && Date.now() - loadedAt > 30000) { loadedAt = Date.now(); void refresh(); } });
    return refresh();
  }

  for (const element of document.querySelectorAll('[data-my-boats]')) void mount(element, { date: new URL(location.href).searchParams.get('date') });
  return { mount };
})();
