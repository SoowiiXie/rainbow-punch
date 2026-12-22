'use strict';

// 可重用的本人船次。頁面載入 /boats.js 後，畫面上的 [data-my-boats] 會自動顯示；動態產生的內容改呼叫 window.rpBoats.mount(元素)。
// 選項：date 優先顯示的日期；days 往後查詢的天數（首頁可用 7）；history 是否提供過去船次。資料一律由 /api/me/boats 依登入者取得，元件不接受指定隊員。
window.rpBoats = (() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const add = (date, days) => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
  const dateLabel = date => Number(date.slice(5, 7)) + '/' + Number(date.slice(8)) + '（' + '日一二三四五六'[new Date(date).getUTCDay()] + '）';
  const today = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  const sides = { '': '未設定', L: '左槳', R: '右槳', both: '均可', 'L>R': '左>右', 'R>L': '左<右' };
  const role = value => value === 'coach' ? '教練' : value === 'helm' ? '舵手' : (value[0] === 'L' ? '左槳' : '右槳') + '第 ' + value.slice(1) + ' 排';
  const kg = value => value == null ? '體重未填' : value + ' kg';

  async function load(from, to) {
    const response = await fetch('/api/me/boats?from=' + from + '&to=' + to, { credentials: 'same-origin', cache: 'no-store' });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(body.error ?? '船次暫時無法載入，請稍後再試。'), { status: response.status });
    return body.boats;
  }

  function seat(boat, side, row) {
    const person = boat.seats.find(item => item.side === side && item.row === row);
    if (!person) return '<td class="boat-seat" data-empty>空位</td>';
    return `<td class="boat-seat"${person.mine ? ' data-mine' : ''}><strong>${esc(person.name)}</strong>${person.mine ? '<span class="boat-me">你的座位</span>' : ''}<small>${kg(person.weight)}<br>${sides[person.preference] ?? '未設定'}${person.other ? ' · 他船' : ''}</small></td>`;
  }

  function detail(boat) {
    const place = `${esc(boat.venue)} <a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(boat.venue)}" target="_blank" rel="noopener noreferrer">地圖</a>`;
    const head = `<h2>${esc(boat.name)}</h2><p class="boat-when"><strong>${dateLabel(boat.date)} ${boat.starts}–${boat.ends}</strong><br>${place}</p>`;
    if (boat.status === 'cancelled') return head + '<p class="boat-cancelled"><strong>練習已取消</strong>，這艘船的安排不再有效。</p>';
    const { left, right, difference, total, missing, helmMissing } = boat.weights;
    return `${head}<p class="boat-mine">你的位置：<strong>${boat.roles.map(role).join('、')}</strong></p>
${boat.kind || boat.training ? `<p>${[boat.kind, boat.training].filter(Boolean).map(esc).join(' · ')}</p>` : ''}
<dl class="boat-staff"><div${boat.roles.includes('coach') ? ' data-mine' : ''}><dt>教練</dt><dd>${esc(boat.coach || '未安排')}</dd></div><div${boat.roles.includes('helm') ? ' data-mine' : ''}><dt>舵手</dt><dd>${boat.helm ? esc(boat.helm) + ` <small>${kg(boat.helm_weight)}</small>` : '未安排'}</dd></div></dl>
<table class="boat-table"><thead><tr><th scope="col">左槳</th><th scope="col">排</th><th scope="col">右槳</th></tr></thead><tbody>${Array.from({ length: boat.rows }, (_, index) => `<tr>${seat(boat, 'L', index + 1)}<th scope="row">${index + 1}</th>${seat(boat, 'R', index + 1)}</tr>`).join('')}</tbody></table>
<dl class="boat-weights"><div><dt>左側</dt><dd>${left} kg</dd></div><div><dt>右側</dt><dd>${right} kg</dd></div><div><dt>左右差</dt><dd>${difference > 0 ? '+' : ''}${difference} kg</dd></div><div><dt>${missing || helmMissing ? '已知合計' : '合計'}</dt><dd>${total} kg</dd></div></dl>
<p><small>${missing ? missing + ' 人沒有體重，未列入計算。' : ''}體重為公布時的資料，只供同船隊員配重與安全使用，請勿外傳。</small></p>`;
  }

  function mount(root, { date = null, days = 100, history = true } = {}) {
    const wanted = /^\d{4}-\d{2}-\d{2}$/.test(date ?? '') && !Number.isNaN(Date.parse(date)) ? date : null;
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
        root.innerHTML = `<section class="admin-card"><p>${signIn ? '請先登入，再查看自己的船次。' : esc(failure.status ? failure.message : '目前無法連線，請稍後再試。')}</p><div class="admin-actions">${signIn ? `<a class="button dark" href="/home?next=${encodeURIComponent(location.pathname + location.search)}">登入或註冊</a>` : '<button type="button" data-boats-reload>重新載入</button>'}</div></section>`;
        return;
      }
      const missing = wanted && !boats.some(boat => boat.date === wanted);
      const tabs = boats.length > 1 ? `<div class="boat-tabs" role="group" aria-label="選擇船次">${boats.map((boat, index) => `<button type="button" class="subtle" data-boats-open="${index}" aria-pressed="${index === selected}"><strong>${dateLabel(boat.date)} ${boat.starts}</strong><span>${esc(boat.name)}${boat.status === 'cancelled' ? '（已取消）' : ''}</span></button>`).join('')}</div>` : '';
      root.innerHTML = `${missing ? `<p>${dateLabel(wanted)} 沒有你的已公布船次。</p>` : ''}${tabs}
${boats.length ? `<article class="admin-card my-boat" aria-live="polite">${detail(boats[selected])}</article>` : `<section class="admin-card"><p>${past ? '最近 100 天沒有你的船次紀錄。' : (days < 30 ? '接下來 ' + days + ' 天' : '目前') + '沒有你的已公布船次，公布後會通知你。'}</p></section>`}
${history ? `<div class="admin-actions"><button type="button" class="subtle" data-boats-past>${past ? '回到接下來的船次' : '查看過去的船次'}</button></div>` : ''}`;
    }

    root.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button || !root.contains(button)) return;
      if (button.dataset.boatsOpen !== undefined) {
        selected = Number(button.dataset.boatsOpen);
        render();
        root.querySelector(`[data-boats-open="${selected}"]`)?.focus({ preventScroll: true });
      } else if (button.dataset.boatsPast !== undefined) { past = !past; boats = null; button.disabled = true; void refresh(); }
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
