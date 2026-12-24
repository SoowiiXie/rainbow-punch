// 即時出席率的畫面：圓環、數字與組成。首頁小卡、月曆小視窗、練習意願頁與我的出席共用同一份狀態，任何一處存檔後全部一起變。
// 數字都由伺服器計算（stats.js 的 memberLiveAttendance），這裡只負責顯示與動畫，不自己算：{ present, planned, days, percent }；沒有進行中的賽季或未連結主檔時為 null。各頁腳本都會帶到，只建立一次。
globalThis.rpLiveRate = globalThis.rpLiveRate ?? (() => {
  const duration = 600, deltaTime = 2200;
  let data; // undefined 還沒取得；null 沒有進行中的賽季
  let title = t('home.seasons_attendance'); // 我的出席可選其他期間，標題跟著換
  let shown = null; // 畫面上目前的百分比，動畫中途會是中間值
  let delta = '';
  let changes = 0;
  let frame = 0;
  let deltaTimer = 0;
  let loading = null;

  const text = percent => percent === null ? '—' : percent.toFixed(1) + '%';
  const parts = () => data === undefined ? '' : !data ? t('training.no_season_running_right_now') : data.days ? t('training.live_parts', { present: data.present, planned: data.planned, days: data.days }) : t('training.live_nothing_yet');
  const visibleParts = () => parts().replace(/ (?=\d)|(?<=\d) /g, '\u00a0'); // 數字和單位不拆成兩行
  const spoken = () => data ? title + ' ' + text(data.percent) + punct.comma + parts() : parts();

  // 畫面內容取自目前狀態，所以動畫途中重畫（例如小視窗更新）也會接著跑。
  const markup = () => `<div class="live-rate" data-live-rate><svg viewBox="0 0 44 44" aria-hidden="true" focusable="false"><circle cx="22" cy="22" r="18"/><circle cx="22" cy="22" r="18" pathLength="100" stroke-dasharray="${shown ?? 0} 100" transform="rotate(-90 22 22)" data-live-ring${shown ? '' : ' data-empty'}/></svg>
<div><p class="live-title" aria-hidden="true">${title}</p><p class="live-value" aria-hidden="true"><strong data-live-number>${text(shown)}</strong><span data-live-delta${delta ? '' : ' hidden'}>${delta}</span></p><p class="live-parts" aria-hidden="true" data-live-parts>${visibleParts()}</p><span class="sr-only" aria-live="polite" data-live-spoken>${frame ? '' : spoken()}</span></div></div>`;

  function paint(done) {
    for (const root of document.querySelectorAll('[data-live-rate]')) {
      const part = name => root.querySelector(`[data-live-${name}]`);
      part('number').textContent = text(shown);
      part('ring').setAttribute('stroke-dasharray', (shown ?? 0) + ' 100');
      part('ring').toggleAttribute('data-empty', !shown);
      part('delta').textContent = delta;
      part('delta').hidden = !delta;
      part('parts').textContent = visibleParts();
      if (done && part('spoken').textContent !== spoken()) part('spoken').textContent = spoken(); // 讀屏只唸最後結果
    }
  }
  function stop() { cancelAnimationFrame(frame); frame = 0; }

  // 第一次載入或重新整理：直接顯示，不跑動畫。mark 是發出請求時的 rpLiveRate.mark()；期間已存過新的意願就略過較舊的結果。
  function seed(next, mark = changes, label = t('home.seasons_attendance')) {
    if (mark !== changes || next === undefined) return;
    stop();
    data = next;
    title = label;
    shown = data?.percent ?? null;
    paint(true);
  }
  // 意願存檔成功後呼叫。連續更新時從目前看到的數字接著跑，以最後一次結果為準。
  function update(next) {
    if (next === undefined) return;
    const known = data !== undefined;
    const before = data?.percent ?? null;
    changes++;
    stop();
    clearTimeout(deltaTimer);
    data = next;
    const from = shown, to = data?.percent ?? null;
    const difference = known && before !== null && to !== null ? Math.round((to - before) * 10) / 10 : 0;
    delta = difference ? (difference > 0 ? '＋' : '−') + Math.abs(difference).toFixed(1) + '%' : '';
    if (delta) deltaTimer = setTimeout(() => { delta = ''; paint(false); }, deltaTime);
    if (from === null || to === null || from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) { shown = to; paint(true); return; }
    let start = null;
    const step = now => {
      start ??= now;
      const progress = Math.min(1, (now - start) / duration);
      shown = progress === 1 ? to : from + (to - from) * (1 - (1 - progress) ** 3);
      frame = progress === 1 ? 0 : requestAnimationFrame(step);
      paint(progress === 1);
    };
    frame = requestAnimationFrame(step);
  }
  // 頁面沒有其他元件提供數字時（例如單獨的行事曆頁）才自己取一次；取不到就不顯示數字，不影響填意願。
  function ensure() {
    if (data !== undefined || loading) return;
    const mark = changes;
    loading = fetch('/api/me/training/stats', { credentials: 'same-origin', cache: 'no-store' }).then(response => response.ok ? response.json() : Promise.reject(new Error())).then(({ live }) => seed(live, mark)).catch(() => {}).finally(() => { loading = null; });
  }
  return { markup, seed, update, ensure, mark: () => changes };
})();
