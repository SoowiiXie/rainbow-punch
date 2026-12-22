'use strict';

// 可重用的個人月曆。頁面載入 /calendar.js 後，畫面上的 [data-calendar] 會自動顯示；動態產生的內容改呼叫 window.rpCalendar.mount(元素)。
// 選項：date 起始日期。資料一律由 /api/me/calendar 依登入者取得，元件不接受指定隊員。
window.rpCalendar = (() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const weekdays = '日一二三四五六';
  const add = (date, days) => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
  const weekday = date => new Date(date).getUTCDay();
  const dateLabel = date => Number(date.slice(5, 7)) + '/' + Number(date.slice(8)) + '（' + weekdays[weekday(date)] + '）';
  const local = iso => new Date(Date.parse(iso) + 8 * 3600000).toISOString();
  const timeLabel = iso => dateLabel(local(iso).slice(0, 10)) + ' ' + local(iso).slice(11, 16);
  const taipeiToday = () => local(new Date().toISOString()).slice(0, 10);
  const responses = { yes: '參加', maybe: '尚未確定', no: '不參加', none: '未填寫' };
  const kinds = { boat: '船次', activity: '活動', race: '賽事' };
  const closed = { cancelled: '練習已取消', season_closed: '賽季已結束', closed: '目前關閉填寫', expired: '已截止，如需變更請聯絡幹部' };

  async function api(path, payload) {
    const response = await fetch('/api' + path, { credentials: 'same-origin', cache: 'no-store',
      ...(payload ? { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) } : {}) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(body.error ?? '操作失敗，請稍後再試。'), { status: response.status });
    return body;
  }

  // 事件的顏色代號與文字；short 供手機的窄格子使用。
  function look(entry) {
    const cancelled = entry.status === 'cancelled';
    if (entry.source !== 'practice') return { tone: entry.source, short: cancelled ? '取消' : kinds[entry.source], text: kinds[entry.source] + (cancelled ? '（已取消）' : ''), cancelled };
    const response = entry.intention.response ?? 'none';
    return { tone: response, short: cancelled ? '取消' : { yes: '參加', maybe: '未定', no: '不參加', none: '未填' }[response], text: '練習：' + (cancelled ? '已取消' : responses[response]), cancelled };
  }
  const when = entry => {
    if (entry.timePending) return '時間待公布';
    const last = entry.endDate !== entry.date ? ' – ' + dateLabel(entry.endDate) : '';
    if (entry.allDay) return last ? dateLabel(entry.date) + last : entry.source === 'practice' ? '' : '時間未定';
    return (last ? dateLabel(entry.date) + ' ' : '') + entry.startsAt + (last ? last + (entry.endsAt ? ' ' + entry.endsAt : '') : entry.endsAt ? '–' + entry.endsAt : '');
  };

  function mount(root, { date } = {}) {
    const today = taipeiToday();
    let selected = /^\d{4}-\d{2}-\d{2}$/.test(date ?? '') && !Number.isNaN(Date.parse(date)) ? date : today;
    let month = selected.slice(0, 7);
    let data = null;
    let draft = null; // 尚未儲存的意願：{ key, response, note }
    let notice = null;
    let request = 0;
    let loadedAt = 0;

    const gridStart = () => add(month + '-01', -weekday(month + '-01'));
    const nextMonth = step => { const value = new Date(month + '-01'); value.setUTCMonth(value.getUTCMonth() + step); return value.toISOString().slice(0, 7); };
    const gridEnd = () => { const last = add(nextMonth(1) + '-01', -1); return add(last, 6 - weekday(last)); };
    const on = day => (data?.entries ?? []).filter(entry => entry.date <= day && entry.endDate >= day);

    async function load() {
      const ticket = ++request;
      try {
        const next = await api('/me/calendar?from=' + gridStart() + '&to=' + gridEnd());
        if (ticket !== request) return; // 已切到其他月份
        data = next;
        loadedAt = Date.now();
      } catch (error) {
        if (ticket !== request) return;
        if ([401, 403].includes(error.status)) {
          root.innerHTML = `<section class="admin-card"><p>${error.status === 401 ? '請先登入，再查看自己的行事曆。' : esc(error.message)}</p><div class="admin-actions"><a class="button dark" href="${error.status === 401 ? '/home?next=' + encodeURIComponent(location.pathname + location.search) : '/home'}">${error.status === 401 ? '登入或註冊' : '前往隊員首頁'}</a></div></section>`;
          return;
        }
        notice = { tone: 'error', text: '行事曆暫時無法載入，請稍後再試。' };
      }
      render();
    }

    function cell(day) {
      const entries = on(day);
      const label = dateLabel(day) + (day === today ? '，今天' : '') + '，' + (entries.length ? entries.map(entry => look(entry).text + (entry.source === 'practice' ? '' : '，' + entry.title)).join('；') : '沒有事項');
      const chips = entries.slice(0, 3).map(entry => { const { tone, short, cancelled } = look(entry); return `<span class="calendar-chip" data-tone="${tone}"${cancelled ? ' data-cancelled' : ''}><span class="calendar-short">${short}</span><span class="calendar-long">${entry.source === 'practice' ? '練習・' + short : esc(entry.title)}</span></span>`; }).join('');
      return `<button type="button" class="calendar-day" data-calendar-day="${day}" aria-pressed="${day === selected}" aria-label="${esc(label)}"${day === today ? ' data-today' : ''}${day.startsWith(month) ? '' : ' data-outside'}><span class="calendar-number">${Number(day.slice(8))}</span>${chips}${entries.length > 3 ? `<span class="calendar-more">+${entries.length - 3}</span>` : ''}</button>`;
    }

    function practiceDetail(entry) {
      const { intention } = entry;
      const editable = entry.canEdit && data.member.active;
      const current = draft?.key === entry.key ? draft : intention;
      const changed = current !== intention && (current.response !== intention.response || current.note !== intention.note);
      const period = intention.state === 'open' ? (intention.opens_at ? timeLabel(intention.opens_at) + ' 開放 · ' : '') + timeLabel(intention.closes_at) + ' 截止' + (intention.extended ? '（幹部已為你延長）' : '')
        : intention.state === 'not_open' ? timeLabel(intention.opens_at) + ' 開放填寫' + '，' + timeLabel(intention.closes_at) + ' 截止' : closed[intention.state] + (intention.state === 'expired' ? '（' + timeLabel(intention.closes_at) + '）' : '');
      return `<p>我的意願：<span class="training-chip" data-response="${intention.response ?? 'none'}">${responses[intention.response ?? 'none']}</span>${intention.by_staff ? ' <span class="admin-tag">幹部代填</span>' : ''}</p>
${intention.notes ? `<p class="notice-body">${esc(intention.notes)}</p>` : ''}<p><small>${period}</small></p>
${editable ? `<div class="training-choices" role="group" aria-label="修改意願">${['yes', 'maybe', 'no'].map(value => `<button type="button" data-calendar-response="${value}" data-response="${value}" aria-pressed="${current.response === value}">${responses[value]}</button>`).join('')}</div>
${current.response ? `<label class="training-note">時間限制或備註（選填）<input data-calendar-note maxlength="200" value="${esc(current.note)}" placeholder="例如：只能 10 點前" autocomplete="off"></label>` : ''}
<div class="admin-actions"><button type="button" data-calendar-save ${changed ? '' : 'disabled'}>儲存意願</button>${intention.response ? '<button type="button" class="subtle" data-calendar-clear>清除，改回未填寫</button>' : ''}</div>`
        : (intention.note ? `<p>備註：${esc(intention.note)}</p>` : '') + (data.member.active || intention.state !== 'open' ? '' : '<p>你的隊員狀態目前是停用，不能填寫。</p>')}`;
    }

    function detail(entry) {
      const { tone, text, cancelled } = look(entry);
      const place = entry.location ? `<br>${esc(entry.location)} <a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(entry.location)}" target="_blank" rel="noopener noreferrer">地圖</a>` : '';
      return `<article class="calendar-entry" data-tone="${tone}" data-calendar-entry="${esc(entry.key)}"><h3>${esc(entry.title)}${entry.source === 'practice' ? '' : ` <span class="calendar-chip" data-tone="${tone}">${kinds[entry.source]}</span>`}</h3>
${cancelled ? '<p><strong>已取消</strong></p>' : ''}<p>${when(entry)}${place}</p>
${entry.source === 'practice' ? practiceDetail(entry) : `<div class="admin-actions"><a class="button subtle" href="${esc(entry.detailUrl)}">${entry.source === 'boat' ? '查看座位與同船名單' : entry.canEdit ? '查看詳情或修改報名' : '查看詳情'}</a></div>`}${calendarLinks(entry.export)}</article>`;
    }

    function render() {
      const days = [];
      for (let day = gridStart(); day <= gridEnd(); day = add(day, 1)) days.push(day);
      const entries = on(selected);
      root.innerHTML = `<section class="admin-card calendar"><div class="calendar-head"><button type="button" class="subtle" data-calendar-step="-1" aria-label="上個月">‹</button><h2 aria-live="polite">${Number(month.slice(0, 4))} 年 ${Number(month.slice(5))} 月</h2>
<button type="button" class="subtle" data-calendar-step="1" aria-label="下個月">›</button><button type="button" class="subtle" data-calendar-today>今天</button></div>
<div class="calendar-grid">${[...weekdays].map(name => `<span class="calendar-weekday" aria-hidden="true">${name}</span>`).join('')}${days.map(cell).join('')}</div>
<p class="calendar-legend"><span>練習意願：</span>${Object.entries(responses).map(([key, name]) => `<span class="calendar-chip" data-tone="${key}">${name}</span>`).join('')}<span>其他：</span>${['boat', 'activity', 'race'].map(key => `<span class="calendar-chip" data-tone="${key}">${kinds[key]}</span>`).join('')}</p>
${data?.incomplete ? '<p>部分事項暫時無法載入，請稍後重新整理。</p>' : ''}</section>
<section class="admin-card calendar-panel" aria-live="polite"><h2>${dateLabel(selected)}${selected === today ? ' 今天' : ''}</h2>${notice ? `<div data-inline-status data-tone="${notice.tone}" role="status">${esc(notice.text)}</div>` : ''}
${!data ? '<p>正在載入…</p>' : entries.length ? entries.map(detail).join('') : '<p>這天沒有事項。</p>'}</section>`;
    }

    // 有未儲存的意願時先確認，避免換日期或月份就消失。
    function leave() {
      if (draft && !confirm('意願尚未儲存，要放棄修改嗎？')) return false;
      draft = null;
      notice = null;
      return true;
    }
    async function save(entry, change) {
      root.querySelectorAll('.calendar-panel button').forEach(button => { button.disabled = true; });
      try {
        await api('/me/training/intentions', { items: [{ day_id: entry.intention.day_id, version: entry.intention.version, ...change }] });
        notice = { tone: 'success', text: change.response ? '✓ 意願已儲存。' : '✓ 已清除，回到未填寫。' };
        draft = null;
        root.dispatchEvent(new CustomEvent('rp:intention', { bubbles: true })); // 供首頁更新摘要
      } catch (error) {
        notice = { tone: 'error', text: error.status ? error.message : '無法連線，尚未儲存，請稍後再試。' };
        if (error.status === 409) draft = null; // 狀態已變更，重新載入最新內容
        if (!error.status) { render(); return; }
      }
      await load();
    }

    root.addEventListener('input', event => {
      if (!event.target.matches('[data-calendar-note]') || !draftFor(event.target)) return;
      draft.note = event.target.value;
      root.querySelector('[data-calendar-save]').disabled = false;
    });
    const entryOf = element => data.entries.find(entry => entry.key === element.closest('[data-calendar-entry]')?.dataset.calendarEntry);
    function draftFor(element) {
      const entry = entryOf(element);
      if (entry && draft?.key !== entry.key) draft = { key: entry.key, response: entry.intention.response, note: entry.intention.note };
      return entry;
    }
    root.addEventListener('click', async event => {
      const button = event.target.closest('button');
      if (!button || !root.contains(button)) return;
      const { calendarDay, calendarStep, calendarToday, calendarResponse, calendarSave, calendarClear } = button.dataset;
      if (calendarStep || calendarToday !== undefined) {
        if (!leave()) return;
        month = calendarStep ? nextMonth(Number(calendarStep)) : today.slice(0, 7);
        selected = month === today.slice(0, 7) ? today : month + '-01';
        data = data && { ...data, entries: [] };
        render();
        root.querySelector(calendarStep ? `[data-calendar-step="${calendarStep}"]` : '[data-calendar-today]').focus({ preventScroll: true });
        await load();
      } else if (calendarDay) {
        if (calendarDay === selected || !leave()) return;
        selected = calendarDay;
        const moved = !calendarDay.startsWith(month);
        if (moved) month = calendarDay.slice(0, 7);
        render();
        root.querySelector(`[data-calendar-day="${calendarDay}"]`)?.focus({ preventScroll: true });
        if (moved) await load();
      } else if (calendarResponse && draftFor(button)) {
        draft.response = calendarResponse;
        notice = null;
        render();
        root.querySelector(`[data-calendar-response="${calendarResponse}"]`)?.focus({ preventScroll: true });
      } else if (calendarSave !== undefined && draftFor(button)) await save(entryOf(button), { response: draft.response, note: draft.note });
      else if (calendarClear !== undefined && confirm('確定清除這天的意願，改回未填寫？')) await save(entryOf(button), { response: null });
    });
    // 從活動頁或其他視窗回來時取得最新內容；編輯中不打斷。
    document.addEventListener('visibilitychange', () => { if (!document.hidden && root.isConnected && data && !draft && Date.now() - loadedAt > 30000) void load(); });
    return load();
  }

  for (const element of document.querySelectorAll('[data-calendar]')) void mount(element, { date: new URL(location.href).searchParams.get('date') });
  return { mount };
})();
