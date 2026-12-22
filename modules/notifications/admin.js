// 自動通知設定（超管）：停用、測試、正式啟用。實際規則在 modules/notifications/schedule.js。
const scheduleLabels = { off: '停用', test: '測試：只通知我自己', on: '正式啟用：通知符合資格的隊員' };
const scheduleTypes = { 'practice.opening': '練習意願開放', 'practice.closing': '練習意願即將截止', 'activity.opening': '活動／賽事開放報名', 'activity.closing': '活動／賽事即將截止' };

async function showSchedule(updated) {
  const panel = document.querySelector('#panel');
  const state = updated ?? await api('/admin/schedule');
  if (!panel.isConnected || session.tab !== 'schedule') return;
  const { mode, since, version, last_run: run } = state;
  const sent = run?.sent;
  panel.innerHTML = `<section class="admin-card"><h2>自動通知</h2>
<p>每 ${state.every_minutes} 分鐘檢查一次：練習意願與活動報名到達預設開放時間時通知，截止前 ${state.reminder_hours} 小時提醒還沒回覆的人。</p>
<form class="admin-form" data-form="schedule" data-version="${version}"><label>模式<select name="mode">${Object.entries(scheduleLabels).map(([key, label]) => `<option value="${key}" ${key === mode ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
<p><small>「測試」不會通知其他人，內容會寫出正式啟用時的人數。切換模式後，只處理之後才到期的事件，不補發過去的通知。個別練習日或活動若取消勾選「通知隊員」，不論哪個模式都不會自動通知。</small></p>
<div><button>儲存設定</button></div></form></section>
<section class="admin-card"><h2>執行狀況</h2>${mode === 'off' ? '<p>目前停用，不會檢查任何事件。</p>' : `<p>目前模式從 ${momentText(since)} 開始。</p>`}
${run ? `<p>最近一次紀錄：${momentText(run.checked_at)}（沒有事件時約每小時記一次）</p><p>最近一次發送：${sent ? momentText(sent.at) + '，' + sent.items.map(item => esc(scheduleTypes[item.type] ?? item.type) + ' ' + item.count + ' 則').join('、') : '還沒有發送過'}</p>${run.failed ? `<p class="dispatch-warning">${momentText(run.failed.at)} 有 ${run.failed.sources} 個來源讀取失敗，下一次會再試。</p>` : ''}` : '<p>還沒有執行紀錄。啟用後約 15 分鐘內會出現。</p>'}</section>`;
}

async function scheduleAdminSubmit(form, data) {
  if (data.mode === 'on' && !confirm('正式啟用後，會自動通知符合資格的隊員（站內通知與已啟用的推播）。確定？')) return;
  await showSchedule(await api('/admin/schedule', 'PUT', { mode: data.mode, version: Number(form.dataset.version) }));
  message('自動通知已設為「' + scheduleLabels[data.mode].split('：')[0] + '」。');
}
