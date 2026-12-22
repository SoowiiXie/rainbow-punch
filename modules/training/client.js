'use strict';

(() => {
  const root = document.querySelector('#training-app');
  if (!root) return;
  const flash = document.querySelector('[data-training-flash]');
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const labels = { yes: '參加', maybe: '尚未確定', no: '不參加', none: '未填寫' };
  const reasons = { cancelled: '練習已取消', season_closed: '賽季已結束', closed: '目前關閉填寫', expired: '已截止，如需變更請聯絡幹部' };
  const dateLabel = date => Number(date.slice(5, 7)) + '/' + Number(date.slice(8)) + '（' + '日一二三四五六'[new Date(date).getUTCDay()] + '）';
  const timeLabel = iso => { const local = new Date(Date.parse(iso) + 8 * 3600000).toISOString(); return dateLabel(local.slice(0, 10)) + ' ' + local.slice(11, 16); };
  let data = null;
  // 尚未送出的修改：練習日 id → { response, note }；response 為 null 代表清除、回到未填寫。
  let drafts = new Map();
  let picking = false;
  let picked = new Set();
  let attendance = null;

  async function api(path, payload) {
    const response = await fetch('/api' + path, { credentials: 'same-origin', cache: 'no-store',
      ...(payload ? { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) } : {}) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(body.error ?? '操作失敗，請稍後再試。'), { status: response.status });
    return body;
  }
  function say(text = '', tone = 'success') {
    flash.dataset.inlineStatus = '';
    flash.dataset.tone = tone;
    flash.textContent = text;
  }

  const dayOf = id => data.days.find(day => day.id === id);
  const current = day => drafts.get(day.id) ?? { response: day.response, note: day.note };
  // 改回原本內容就不算修改。
  function draft(day, change) {
    const next = { ...current(day), ...change };
    if (next.response === null) next.note = '';
    if (next.response === day.response && next.note === day.note) drafts.delete(day.id); else drafts.set(day.id, next);
  }
  const chip = response => `<span class="training-chip" data-response="${response ?? 'none'}">${labels[response ?? 'none']}</span>`;
  const choices = (action, response) => ['yes', 'maybe', 'no'].map(value =>
    `<button type="button" data-training="${action}" data-value="${value}" data-response="${value}"${action === 'set' ? ` aria-pressed="${response === value}"` : ''}>${labels[value]}</button>`).join('');

  function dayCard(day) {
    const { response, note } = current(day);
    const editable = day.state === 'open' && data.member.active;
    const changed = drafts.has(day.id);
    return `<article class="training-day" data-day="${esc(day.id)}" data-response="${response ?? 'none'}">
<div class="training-day-head">${picking && editable ? `<label class="training-pick"><input type="checkbox" data-training-pick ${picked.has(day.id) ? 'checked' : ''}><span class="sr-only">選取 </span><strong>${dateLabel(day.practice_date)}</strong></label>` : `<strong>${dateLabel(day.practice_date)}</strong>`}${chip(response)}${changed ? '<span class="admin-tag">尚未送出</span>' : ''}</div>
<p><small>${[day.venue && esc(day.venue), day.state === 'open' ? timeLabel(day.closes_at) + ' 截止' + (day.extended ? '（幹部已為你延長）' : '')
    : day.state === 'not_open' ? timeLabel(day.opens_at) + ' 開放填寫' : reasons[day.state], day.by_staff && !changed && '由幹部代填'].filter(Boolean).join(' · ')}</small></p>
${day.notes ? `<p><small>${esc(day.notes)}</small></p>` : ''}
${editable ? `<div class="training-choices" role="group" aria-label="${dateLabel(day.practice_date)}意願">${choices('set', response)}</div>
${response ? `<label class="training-note">時間限制或備註（選填）<input data-training-note maxlength="200" value="${esc(note)}" placeholder="例如：只能 10 點前" autocomplete="off"></label>
<button type="button" class="subtle training-clear" data-training="clear">清除，改回未填寫</button>` : ''}` : note ? `<p>備註：${esc(note)}</p>` : ''}</article>`;
  }

  function barText() {
    const counts = {};
    for (const { response } of drafts.values()) counts[response ?? 'none'] = (counts[response ?? 'none'] ?? 0) + 1;
    return '將送出 ' + drafts.size + ' 日：' + Object.entries(counts).map(([key, count]) => (key === 'none' ? '清除' : labels[key]) + ' ' + count).join('、');
  }
  const bar = () => `<div><strong data-bar-text>${barText()}</strong></div><div class="admin-actions"><button type="button" data-training="submit">確認送出</button><button type="button" class="subtle" data-training="discard">放棄修改</button></div>`;
  function renderBar() {
    const target = root.querySelector('.training-bar');
    target.hidden = !drafts.size;
    target.innerHTML = drafts.size ? bar() : '';
  }

  function render() {
    const { member, today, days } = data;
    const upcoming = days.filter(day => day.practice_date >= today);
    const past = days.filter(day => day.practice_date < today);
    const open = member.active ? upcoming.filter(day => day.state === 'open') : [];
    const months = [...new Set(upcoming.map(day => day.practice_date.slice(0, 7)))];
    const unfilled = open.filter(day => !current(day).response).length;
    root.innerHTML = `<section class="admin-card"><h2>#${String(member.serial_no).padStart(3, '0')} ${esc(member.nickname)}</h2>
${member.active ? `<p>${open.length ? '目前可填 ' + open.length + ' 日' + (unfilled ? '，其中 <strong>' + unfilled + ' 日未填寫</strong>。' : '，都填好了。') : '目前沒有開放填寫的練習日。'}</p>`
      : '<p><strong>你的隊員狀態目前是停用，</strong>只能查看，不能填寫練習意願。如需參加練習請聯絡幹部。</p>'}
<p><small>填「參加」代表當天任何時段都可以，有限制請寫在備註。實際船次由教練安排後公布。其他隊員看不到你的填寫內容。</small></p>
${open.length > 1 ? `<div class="admin-actions"><button type="button" class="subtle" data-training="pick-mode" aria-pressed="${picking}">${picking ? '結束批次填寫' : '批次填寫'}</button></div>
${picking ? `<div class="training-batch"><p>勾選日期後，一次設定意願（已選 <span data-picked>${picked.size}</span> 日）：</p><div class="admin-actions"><button type="button" class="subtle" data-training="pick-empty">選取未填寫</button><button type="button" class="subtle" data-training="pick-all">全選</button><button type="button" class="subtle" data-training="pick-none">清除選取</button></div>
<div class="training-choices" role="group" aria-label="所選日期的意願">${choices('batch')}</div></div>` : ''}` : ''}</section>
${months.map(month => `<section class="admin-card"><h2>${Number(month.slice(0, 4))} 年 ${Number(month.slice(5))} 月</h2>${upcoming.filter(day => day.practice_date.startsWith(month)).map(dayCard).join('')}</section>`).join('')}
${past.length ? `<section class="admin-card"><details><summary>已過去的練習日（${past.length}）</summary>${past.map(dayCard).join('')}</details></section>` : ''}
<div class="training-bar" role="status" aria-live="polite" ${drafts.size ? '' : 'hidden'}>${drafts.size ? bar() : ''}</div>`;
  }

  // 本人出席：完成前只顯示尚未確認；沒有安排的日期不等於缺席。
  function attendanceText(day) {
    if (day.cancelled) return ['none', '練習已取消'];
    if (!day.confirmed) return ['none', '尚未確認'];
    if (!day.status) return ['none', '未安排'];
    return { present: ['yes', day.expected ? '已出席' : '臨時出席'], no_show: ['no', '未到'], excused: ['maybe', '請假'], not_expected: ['none', '不需出席'] }[day.status];
  }
  function renderAttendance() {
    const target = document.querySelector('#training-attendance');
    if (!target || !attendance) return;
    target.innerHTML = `<section class="admin-card"><details${location.hash === '#attendance' ? ' open' : ''}><summary>我的出席紀錄（${attendance.length} 日）</summary>
<p><small>由幹部在練習後確認。「尚未確認」不算出席也不算缺席；內容有誤請聯絡幹部更正。</small></p>
${attendance.length ? `<ul class="admin-list">${attendance.map(day => { const [tone, text] = attendanceText(day); return `<li><strong>${dateLabel(day.practice_date)}</strong> <span class="training-chip" data-response="${tone}">${text}</span>${day.corrected ? ' <span class="admin-tag">已更正</span>' : ''}<p><small>${[day.season_name, day.venue].filter(Boolean).map(esc).join(' · ')}</small></p></li>`; }).join('')}</ul>` : '<p>還沒有已舉行的練習日。</p>'}</details></section>`;
  }

  async function submit() {
    const items = [...drafts].map(([id, { response, note }]) => ({ day_id: id, response, note, version: dayOf(id).version }));
    try {
      data = await api('/me/training/intentions', { items });
      drafts = new Map();
      picked = new Set();
      picking = false;
      say('✓ 已儲存 ' + items.length + ' 日的意願。');
    } catch (error) {
      if (error.status !== 409) throw error;
      // 狀態已變更：重新載入並保留仍可送出的修改，請本人確認後再送。
      data = await api('/me/training');
      const kept = drafts;
      drafts = new Map();
      for (const [id, value] of kept) if (dayOf(id)?.state === 'open') draft(dayOf(id), value);
      say(error.message.replace(/請重新整理.*$/, '') + '已載入最新狀態，請確認後再送出。', 'error');
    }
    render();
    flash.scrollIntoView({ block: 'nearest' });
  }

  function signedOut(error) {
    root.innerHTML = `<section class="admin-card"><p>${error.status === 401 ? '請先登入，再填寫自己的練習意願。' : esc(error.message)}</p>
<div class="admin-actions"><a class="button dark" href="${error.status === 401 ? '/home?next=/training' : '/home'}">${error.status === 401 ? '登入或註冊' : '前往隊員首頁'}</a></div></section>`;
  }

  root.addEventListener('input', event => {
    if (!event.target.matches('[data-training-note]')) return;
    const card = event.target.closest('[data-day]');
    draft(dayOf(card.dataset.day), { note: event.target.value });
    renderBar();
  });
  root.addEventListener('change', event => {
    if (!event.target.matches('[data-training-pick]')) return;
    const { day } = event.target.closest('[data-day]').dataset;
    if (event.target.checked) picked.add(day); else picked.delete(day);
    root.querySelector('[data-picked]').textContent = picked.size;
  });
  root.addEventListener('click', async event => {
    const button = event.target.closest('button[data-training]');
    if (!button) return;
    const { training: action, value } = button.dataset;
    const day = button.closest('[data-day]')?.dataset.day;
    const open = data.days.filter(item => item.state === 'open');
    if (action === 'submit') {
      button.disabled = true;
      try { await submit(); }
      catch (error) {
        if ([401, 403].includes(error.status)) signedOut(error);
        else { say(error.status ? error.message : '無法連線，內容尚未儲存，請稍後再試。', 'error'); button.disabled = false; }
      }
      return;
    }
    say();
    if (action === 'set') draft(dayOf(day), { response: value });
    if (action === 'clear') draft(dayOf(day), { response: null });
    if (action === 'discard') drafts = new Map();
    if (action === 'pick-mode') { picking = !picking; picked = new Set(); }
    if (action === 'pick-empty') picked = new Set(open.filter(item => !current(item).response).map(item => item.id));
    if (action === 'pick-all') picked = new Set(open.map(item => item.id));
    if (action === 'pick-none') picked = new Set();
    if (action === 'batch') {
      if (!picked.size) { say('請先勾選日期。', 'warning'); return; }
      for (const id of picked) draft(dayOf(id), { response: value });
    }
    render();
    const focus = day ? root.querySelector(`[data-day="${CSS.escape(day)}"] [data-value="${value}"]`) : root.querySelector(`button[data-training="${action}"]${value ? `[data-value="${value}"]` : ''}`);
    focus?.focus({ preventScroll: true });
  });
  window.addEventListener('beforeunload', event => { if (drafts.size) event.preventDefault(); });

  (async () => {
    try {
      data = await api('/me/training');
      render();
      // 出席紀錄讀取失敗不影響填寫意願。
      api('/me/training/attendance').then(result => { attendance = result.days; renderAttendance(); }).catch(() => {});
    }
    catch (error) {
      if (error.status) signedOut(error);
      else root.innerHTML = '<section class="admin-card"><p>暫時無法載入，請重新整理。</p></section>';
    }
  })();
})();
