// 出席統計的共用畫面片段：本人頁與後台都載入。用 function 宣告，兩支腳本同時載入也不會重複宣告。
function attendanceEsc(value) { return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]); }
function attendancePercent(rate) { return rate.percent === null ? '—' : rate.percent + '%'; }
function attendanceDateText(date) { return Number(date.slice(5, 7)) + '/' + Number(date.slice(8)) + '（' + '日一二三四五六'[new Date(date).getUTCDay()] + '）'; }

// 選擇期間：單一賽季直接套用；多個賽季與自訂日期按「查看」。
function attendancePeriodForm({ seasons, period }) {
  const many = (period?.season_ids.length ?? 0) > 1;
  const mode = !period ? '' : period.from ? 'range' : many ? 'many' : period.season_ids[0];
  const pick = (value, text) => `<option value="${attendanceEsc(value)}" ${mode === value ? 'selected' : ''}>${attendanceEsc(text)}</option>`;
  return `<form class="admin-form attendance-period" data-attendance-period><label>統計期間<select name="mode">${period ? '' : pick('', '請選擇')}${seasons.map(season => pick(season.id, season.name)).join('')}${seasons.length > 1 ? pick('many', '合併多個賽季…') : ''}${pick('range', '自訂日期…')}</select></label>
<fieldset data-attendance-mode="many" ${mode === 'many' ? '' : 'hidden'}><legend>要合併的賽季</legend>${seasons.map(season => `<label class="check"><input type="checkbox" name="season" value="${attendanceEsc(season.id)}" ${period?.season_ids.includes(season.id) ? 'checked' : ''}>${attendanceEsc(season.name)}</label>`).join('')}</fieldset>
<div class="form-grid" data-attendance-mode="range" ${mode === 'range' ? '' : 'hidden'}><label>開始日期<input type="date" name="from" value="${attendanceEsc(period?.from)}"></label><label>結束日期<input type="date" name="to" value="${attendanceEsc(period?.to)}"></label></div>
<div class="admin-actions" data-attendance-apply ${['many', 'range'].includes(mode) ? '' : 'hidden'}><button>查看</button></div></form>`;
}

// 表單 → 查詢字串；內容不完整時丟出說明。
function attendancePeriodQuery(form) {
  const data = new FormData(form);
  const mode = data.get('mode');
  const query = new URLSearchParams();
  if (mode === 'range') {
    if (!data.get('from') || !data.get('to')) throw new Error('請填寫開始與結束日期。');
    query.set('from', data.get('from'));
    query.set('to', data.get('to'));
  } else if (mode === 'many') {
    for (const id of data.getAll('season')) query.append('season', id);
    if (![...query].length) throw new Error('請勾選賽季。');
  } else if (mode) query.set('season', mode);
  return query.toString();
}
// 切換期間類型；回傳 true 代表選了單一賽季，可直接查詢。
function attendancePeriodChange(form) {
  const mode = form.elements.mode.value;
  for (const element of form.querySelectorAll('[data-attendance-mode]')) element.hidden = element.dataset.attendanceMode !== mode;
  form.querySelector('[data-attendance-apply]').hidden = !['many', 'range'].includes(mode);
  return Boolean(mode) && !['many', 'range'].includes(mode);
}

function attendanceStatCards({ stats, days }) {
  const { season_rate: season, expected_rate: expected } = stats;
  const card = (title, rate, detail, empty) => `<div class="attendance-rate"><h3>${title}</h3><strong>${attendancePercent(rate)}</strong><p>${rate.days ? detail : empty}</p></div>`;
  return `<div class="attendance-rates">${card('賽季出席率', season, `出席 ${season.count} 日／已確認的練習 ${season.days} 日`, '期間內還沒有已確認的練習日')}${card('應到出席率', expected, `應到且出席 ${expected.count} 日／應到 ${expected.days} 日`, '期間內沒有應到的日子')}</div>
<dl class="attendance-counts">${[['已出席', stats.present + ' 日' + (stats.extra ? '（含臨時 ' + stats.extra + '）' : '')], ['應出席', stats.expected + ' 日'], ['應到未到', stats.no_show + ' 日'], ['請假', stats.excused + ' 日'], ['尚未確認的練習', days.pending + ' 日']].map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
}

function attendanceBasis() {
  return `<details class="attendance-basis"><summary>怎麼算（暫定口徑）</summary><ul><li><strong>賽季出席率</strong>：實際出席日數 ÷ 期間內已完成出席確認的練習日數。臨時參加也算出席。</li><li><strong>應到出席率</strong>：應到而且有出席的日數 ÷ 應到日數。臨時參加不計；請假目前仍算在應到日數內。</li>
<li>同一天只算一次，不因二刷增加。已取消、未來與尚未確認的練習都不計算。沒有可計算的日子時顯示「—」。</li><li>新隊員從何時起算、請假是否扣除都還沒有正式決定，目前加入前的練習日也算在賽季出席率內，新隊員的數字會偏低。這些數字只供訓練參考，不代表參賽資格。</li></ul></details>`;
}

function attendanceHistory(history) {
  const look = day => {
    if (day.cancelled) return ['none', '練習已取消'];
    if (!day.confirmed) return ['none', '尚未確認'];
    if (!day.status) return ['none', '未安排'];
    return { present: ['yes', day.expected ? '已出席' : '臨時出席'], no_show: ['no', '未到'], excused: ['maybe', '請假'], not_expected: ['none', '不需出席'] }[day.status];
  };
  return history.length ? `<ul class="admin-list attendance-history">${history.map(day => { const [tone, text] = look(day); return `<li><strong>${attendanceDateText(day.practice_date)}</strong> <span class="training-chip" data-response="${tone}">${text}</span>${day.corrected ? ' <span class="admin-tag">已更正</span>' : ''}<p><small>${[day.practice_date.slice(0, 4), day.season_name, day.venue].filter(Boolean).map(attendanceEsc).join(' · ')}</small></p></li>`; }).join('')}</ul>` : '<p>期間內還沒有已舉行的練習日。</p>';
}
