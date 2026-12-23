'use strict';

(() => {
  const root = document.querySelector('#activities-app');
  if (!root) return;
  const flash = document.querySelector('[data-activity-flash]');
  const id = new URL(location.href).searchParams.get('id');
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const dateLabel = date => Number(date.slice(5, 7)) + '/' + Number(date.slice(8)) + '（' + '日一二三四五六'[new Date(date).getUTCDay()] + '）';
  const timeLabel = iso => { const local = new Date(Date.parse(iso) + 8 * 3600000).toISOString(); return dateLabel(local.slice(0, 10)) + ' ' + local.slice(11, 16); };
  let page = null;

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

  const { when, cover, tags, card, money } = window.rpActivityCards;

  function renderList() {
    const past = item => item.start_date && (item.end_date ?? item.start_date) < page.today;
    const upcoming = page.activities.filter(item => !past(item)).sort((a, b) => (a.start_date ?? '9999').localeCompare(b.start_date ?? '9999'));
    const ended = page.activities.filter(past);
    const list = items => `<ul class="activity-list">${items.map(card).join('')}</ul>`;
    root.innerHTML = `${upcoming.length ? list(upcoming) : '<section class="admin-card"><p>目前沒有活動。</p></section>'}
${ended.length ? `<details class="member-optional"><summary>已結束的活動（${ended.length}）</summary>${list(ended)}</details>` : ''}`;
  }

  // 收費方案：只有一個時直接顯示金額，多個時必須自己選。金額一律由伺服器提供。
  function feeSection(item) {
    const joined = item.my_status === 'joined';
    if (joined && item.my_fee) return `<p>費用：${item.my_fee.name ? esc(item.my_fee.name) + ' ' : ''}<strong>${money(item.my_fee.amount)}</strong>${item.my_fee.amount && item.state !== 'cancelled' ? `，已列入<a href="/fees">我的繳費</a>。` : '。'}</p>`;
    if (!item.fee) return '';
    if (item.fee.mode === 'free') return '<p>費用：<strong>免費</strong></p>';
    if (item.fee.mode === 'pending') return `<p>費用：<strong>待定</strong>。可以先報名，幹部確認金額後才會列入繳費。</p>`;
    if (joined) return '<p>費用：幹部尚未將你的報名列入收費。</p>';
    const [first, ...others] = item.fee.options;
    if (!others.length) return `<p>費用：${esc(first.name)} <strong>${money(first.amount)}</strong></p>`;
    return `<fieldset class="activity-fees"><legend>收費方案（報名時請選一項）</legend>${item.fee.options.map(option => `<label class="check"><input type="radio" name="activity-fee" value="${esc(option.id)}" ${item.can_join ? '' : 'disabled'}><span>${esc(option.name)}</span><strong>${money(option.amount)}</strong></label>`).join('')}</fieldset>`;
  }

  function registration(item) {
    if (!page.can_register) return '<p>這個帳號尚未連結隊員資料，不能報名。</p>';
    if (item.state === 'cancelled') return `<p><strong>活動已取消。</strong>${item.my_status === 'joined' ? '你原本已報名，不需要另外處理。' : ''}</p>`;
    const missing = item.race?.missing ?? [];
    const later = item.race?.later ?? [];
    const current = { joined: '<p><strong>✓ 你已報名。</strong></p>', declined: '<p>你目前選擇<strong>不參加</strong>。</p>' }[item.my_status] ?? (item.state === 'open' ? '<p>你還沒有回覆。</p>' : '');
    const race = item.race && item.my_status !== 'joined' ? `<h3>賽務資料</h3><ul class="activity-checks">${item.race.ready.map(label => `<li>✓ ${esc(label)}</li>`).join('')}${missing.map(label => `<li><strong>缺 ${esc(label)}</strong></li>`).join('')}${later.map(label => `<li>待補 ${esc(label)}（可先報名，之後再補）</li>`).join('')}</ul>
<p><small>已帶入你在「我的資料」填過的內容，不用重填。參賽組別由賽務安排。</small></p>${missing.length && item.can_join ? `<p>補齊後即可報名。</p><div class="admin-actions"><a class="button dark" href="/race-entry?activity=${item.id}">前往補齊資料</a></div>` : ''}` : '';
    const photo = item.my_status === 'joined' && later.length ? `<p>還沒有${later.map(esc).join('、')}，請記得補上。</p><div class="admin-actions"><a class="button subtle" href="/race-entry">前往補傳</a></div>` : '';
    const buttons = [item.can_join && !missing.length && `<button type="button" data-activity="joined">${item.my_status === 'declined' ? '重新報名' : '報名參加'}</button>`,
      item.can_decline && `<button type="button" class="subtle" data-activity="declined">${item.my_status === 'joined' ? '取消報名' : '不參加'}</button>`].filter(Boolean).join('');
    const limits = [item.state === 'not_open' && timeLabel(item.registration_opens_at) + ' 開放報名', timeLabel(item.registration_closes_at) + ' 報名截止',
      item.modification_closes_at !== item.registration_closes_at && timeLabel(item.modification_closes_at) + ' 前可取消或重新報名'].filter(Boolean).join(' · ');
    return `${current}${feeSection(item)}${photo}${race}${buttons ? `<div class="admin-actions">${buttons}</div>` : item.state === 'closed' ? '<p>已超過可變更的時間，如需變更請聯絡幹部。</p>' : ''}<p><small>${limits}</small></p>${calendarLinks(item.export)}`;
  }

  function renderDetail() {
    const item = page.activity;
    root.innerHTML = `<article class="admin-card activity-detail">${cover(item)}<h2>${esc(item.title)}</h2>${tags(item)}
<p><strong>${when(item)}</strong>${item.venue ? '<br>' + esc(item.venue) : ''}</p>${item.description ? `<p class="notice-body">${esc(item.description)}</p>` : ''}</article>
<section class="admin-card"><h2>我的報名</h2>${registration(item)}</section><p><a href="/activities">← 全部活動</a></p>`;
  }

  root.addEventListener('click', async event => {
    const button = event.target.closest('button[data-activity]');
    if (!button) return;
    const { activity: next } = button.dataset;
    const item = page.activity;
    const options = next === 'joined' && item.fee?.mode === 'priced' ? item.fee.options : [];
    const chosen = options.length > 1 ? options.find(option => option.id === root.querySelector('[name="activity-fee"]:checked')?.value) : options[0];
    if (options.length && !chosen) { say('請先選擇收費方案。', 'warning'); root.querySelector('[name="activity-fee"]').focus(); return; }
    const text = next === 'joined' ? '確定報名「' + item.title + '」？送出後即完成報名' + (chosen ? '，並列入應繳 ' + money(chosen.amount) + '（' + chosen.name + '）' : '') + '。' : item.my_status === 'joined' ? '確定取消報名「' + item.title + '」？' + (item.kind === 'race' ? '重新報名時，參賽組別須由賽務重新安排。' : '') + (item.my_fee?.amount ? '還沒繳的費用會取消；已登記繳款的會保留紀錄並交由財務處理，不會自動退款。' : '') : '確定不參加「' + item.title + '」？';
    if (!confirm(text)) return;
    root.querySelectorAll('button').forEach(other => { other.disabled = true; });
    try {
      Object.assign(page, await api('/me/activities/' + item.id + '/registration', { status: next, version: item.my_version, ...(chosen ? { fee_option_id: chosen.id, fee_amount: chosen.amount } : {}) }));
      say(next === 'joined' ? '✓ 報名完成。' : '✓ 已更新為不參加。');
    } catch (error) {
      say(error.status ? error.message : '無法連線，尚未送出，請稍後再試。', 'error');
      if (error.status) page = await api('/activities/' + item.id).catch(() => page);
    }
    renderDetail();
    flash.scrollIntoView({ block: 'nearest' });
  });

  (async () => {
    try {
      page = await api('/activities' + (id ? '/' + encodeURIComponent(id) : ''));
      if (id) renderDetail(); else renderList();
    } catch (error) {
      const signIn = error.status === 401;
      root.innerHTML = `<section class="admin-card"><p>${signIn ? '請先登入，再查看隊內活動。' : error.status ? esc(error.message) : '暫時無法載入，請重新整理。'}</p>
<div class="admin-actions"><a class="button dark" href="${signIn ? '/home?next=' + encodeURIComponent(location.pathname + location.search) : id ? '/activities' : '/home'}">${signIn ? '登入或註冊' : id ? '全部活動' : '前往隊員首頁'}</a></div></section>`;
    }
  })();
})();
