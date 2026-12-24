// LINE Bot 私訊：我的練習、我的活動、我的出席、我的行事曆。只整理文字，資料與判斷都來自各模組的既有函式。
// 「我的排船」在 server.js 的 lineBoats()。身分檢查一律經過 lineSelf()，群組不會執行到查詢。
const lineListLimit = 6;
const lineCalendarDays = 14;

// 摘要卡片：標題、幾行文字與前往網站的按鈕。lines 可放字串，或 { text, note } 表示下方附小字。
function lineCard(title, subtitle, lines, buttons) {
  const small = (text, extra = {}) => ({ type: 'text', text, size: 'xs', color: '#666666', wrap: true, ...extra });
  return [{ type: 'flex', altText: title + '：' + subtitle, contents: { type: 'bubble', size: 'mega',
    header: { type: 'box', layout: 'vertical', contents: [{ type: 'text', text: title, weight: 'bold', size: 'lg' }, small(subtitle)] },
    ...(lines.length ? { body: { type: 'box', layout: 'vertical', spacing: 'md', contents: lines.map(line => typeof line === 'string' ? small(line)
      : { type: 'box', layout: 'vertical', contents: [{ type: 'text', text: line.text, size: 'sm', weight: 'bold', wrap: true }, small(line.note)] }) } } : {}),
    footer: { type: 'box', layout: 'vertical', spacing: 'sm', contents: buttons.map(([label, path], index) =>
      ({ type: 'button', style: index ? 'secondary' : 'primary', height: 'sm', action: { type: 'uri', label, uri: lineSite(path) } })) } } }];
}
const lineMore = items => items.length > lineListLimit ? ['另有 ' + (items.length - lineListLimit) + ' 項，請到網站查看。'] : [];

const linePractices = (env, event) => lineSelf(env, event, '我的練習', '/training', async account => {
  const now = timestamp();
  const today = taipeiToday(now);
  const [next, days] = await Promise.all([nextPractice(env.DB, account.member_id, now), memberTrainingDays(env.DB, account.member_id, today, dateAdd(today, boatRangeLimit), now)]);
  const unfilled = days.filter(day => day.state === 'open' && !day.response).length;
  const answer = day => day.status === 'cancelled' ? '練習已取消' : { yes: '參加', no: '不參加', maybe: '尚未確定' }[day.response] ?? (day.state === 'open' ? '未填寫' : '未填寫（目前不能填寫）');
  const subtitle = next.state === 'published' ? '下一次 ' + dateLabel(next.date) + ' ' + next.starts + '–' + next.ends : next.state === 'pending' ? '下一次 ' + dateLabel(next.date) + '，時間待公布' : '目前沒有確定參加的練習';
  return lineCard('我的練習', subtitle, [...(unfilled ? ['還有 ' + unfilled + ' 日可以填寫意願。'] : []),
    ...days.slice(0, lineListLimit).map(day => ({ text: dateLabel(day.practice_date) + '　' + answer(day), note: day.venue || '地點待公布' })), ...lineMore(days)],
  [['查看與填寫意願', '/training'], ['我的船次', '/dispatch']]);
});

const lineActivities = (env, event) => lineSelf(env, event, '我的活動', '/activities', async account => {
  const now = timestamp();
  const upcoming = (await memberActivities(env.DB, account.member_id, now)).filter(item => !item.ended)
    .sort((a, b) => (a.list_date ?? '9999').localeCompare(b.list_date ?? '9999'));
  const joined = upcoming.filter(item => item.my_status === 'joined');
  const open = upcoming.filter(item => item.state === 'open' && !item.my_status);
  const when = item => item.collect ? '採買・' + momentLabel(item.registration_closes_at) + ' 截止' : !item.start_date ? '日期待公布' : dateLabel(item.start_date) + (item.start_time ? ' ' + item.start_time : '') + (item.end_date && item.end_date !== item.start_date ? '–' + dateLabel(item.end_date) : '');
  return lineCard('我的活動', joined.length ? '已報名 ' + joined.length + ' 項' : '目前沒有已報名的活動', [
    ...joined.slice(0, lineListLimit).map(item => ({ text: item.title, note: (item.state === 'cancelled' ? '已取消・' : '') + (item.kind === 'race' ? '賽事・' : '') + when(item) + (item.venue ? '・' + item.venue : '') })), ...lineMore(joined),
    ...(open.length ? ['報名中、還沒回覆：' + open.slice(0, 3).map(item => item.title).join('、') + (open.length > 3 ? ' 等 ' + open.length + ' 項' : '')] : [])],
  [['查看活動與報名', '/activities']]);
});

const lineAttendanceSummary = (env, event) => lineSelf(env, event, '我的出席', '/attendance', async account => {
  const summary = await memberSeasonAttendance(env.DB, account.member_id);
  const buttons = [['查看完整紀錄', '/attendance']];
  if (!summary) return lineCard('我的出席', '目前還沒有開始新的一季', [], buttons);
  const rate = ({ percent, count, days }) => (percent === null ? '—' : percent + '%') + '（' + count + '／' + days + ' 日）';
  return lineCard('我的出席', summary.season.name, [{ text: '本季出席率　' + rate(summary.live), note: '已出席 ' + summary.live.present + ' 日＋會到 ' + summary.live.planned + ' 日；教練登記未到或請假會扣掉' }, { text: '只看已完成的練習　' + rate(summary.season_rate), note: '實際出席 ÷ 已確認的練習日' },
    '未到 ' + summary.no_show + ' 日・請假 ' + summary.excused + ' 日・臨時出席 ' + summary.extra + ' 日' + (summary.days.pending ? '・尚未確認 ' + summary.days.pending + ' 日' : ''), '暫定算法，只供訓練參考。'], buttons);
});

const lineCalendar = (env, event) => lineSelf(env, event, '我的行事曆', '/calendar', async account => {
  const today = taipeiToday(timestamp());
  const { entries, incomplete } = await calendarEntries(env.DB, account.member_id, today, dateAdd(today, lineCalendarDays));
  // 不參加的練習不是行程；未填寫的留著提醒。
  const shown = entries.filter(entry => entry.intention?.response !== 'no');
  const note = entry => [entry.status === 'cancelled' ? '已取消' : entry.source === 'practice' ? { yes: '參加', maybe: '尚未確定' }[entry.intention.response] ?? '意願未填寫' : { boat: '船次', activity: '活動', race: '賽事' }[entry.source],
    entry.timePending ? '時間待公布' : null, entry.location].filter(Boolean).join('・');
  return lineCard('我的行事曆', '未來 ' + lineCalendarDays + ' 天' + (shown.length ? '有 ' + shown.length + ' 項' : '沒有事項'), [...shown.slice(0, lineListLimit).map(entry => ({ text: dateLabel(entry.date) + (entry.startsAt ? ' ' + entry.startsAt : '') + '　' + entry.title, note: note(entry) })),
    ...lineMore(shown), ...(incomplete ? ['部分資料暫時無法取得，請稍後再試。'] : [])], [['開啟月曆', '/calendar']]);
});
