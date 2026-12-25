'use strict';

// /breakfast 的畫面與動畫。名單、公休與抽籤在 places.js；結果與重抽次數只留在這個分頁，不送出、不儲存。
(() => {
  const root = document.querySelector('#breakfast-app');
  const rowing = 1700; // 划三下，與 breakfast.css 的 .55s × 3 對應
  const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = value => String(value).replace(/[&<>"']/g, character => escapes[character]);
  let place = null;
  let redraws = 0;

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
<path class="breakfast-wave" d="${wave(214, 262)}" fill="#1d7fae"/>${splash(92)}${splash(308)}</svg>`;

  function panel() {
    if (!place) return `<h1>${t('breakfast.question')}</h1><p>${t('breakfast.open_today', { count: openBreakfasts(breakfastDate()).length })}</p><button type="button" class="breakfast-draw" data-draw>${t('breakfast.draw')}</button>`;
    return `<div class="breakfast-slip"><p>${t('breakfast.result')}</p><h1 tabindex="-1" lang="zh-Hant-TW">${esc(place.name)}</h1><p lang="zh-Hant-TW">${esc(place.address)}</p>${place.opensAt ? `<p class="breakfast-late">${t('breakfast.opens_after', { time: place.opensAt })}</p>` : ''}${place.note ? `<p lang="zh-Hant-TW">${esc(place.note)}</p>` : ''}${redraws ? `<p class="breakfast-count">${t('breakfast.redraws', { count: redraws })}</p>` : ''}</div>
<div class="breakfast-actions"><a class="breakfast-draw" href="${esc(place.map)}" target="_blank" rel="noopener noreferrer">${t('breakfast.open_map')}</a><button type="button" data-share>${t('breakfast.share')}</button><button type="button" data-copy>${t('breakfast.copy')}</button><button type="button" data-draw>${t('breakfast.draw_again')}</button></div>`;
  }

  root.innerHTML = `${scene}<div class="breakfast-panel" data-panel></div><p class="breakfast-toast" role="status" data-status></p><p class="breakfast-hours">${t('breakfast.check_hours')}</p>`;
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
    const next = drawBreakfast(date, place);
    if (!next) return;
    if (place) redraws++;
    status.textContent = '';
    scrollTo(0, 0);
    if (!matchMedia('(prefers-reduced-motion:reduce)').matches) await row(openBreakfasts(date).map(({ name }) => name).sort(() => Math.random() - 0.5));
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

  root.addEventListener('click', ({ target }) => {
    if (target.closest('[data-draw]')) draw();
    else if (target.closest('[data-share]')) share();
    else if (target.closest('[data-copy]')) copy();
  });
})();
