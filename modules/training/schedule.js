// 賽季與練習日的日期計算；台灣日期與時間工具在 shared/time.js。

// 已依行政院人事行政總處「政府行政機關辦公日曆表」核對的年度，值為該年補行上班的週六日。
// 2025 年下半年起改為補假不補班，115（2026）、116（2027）年都沒有補班日。新年度核對後加一行；沒列出的年度介面會標示「尚未核對」。
const trainingMakeupWorkdays = { 2026: [], 2027: [] };
const trainingRangeLimit = 400; // 單一賽季天數的技術上限，避免誤填年份產生大量日期。

// 截止與限時開放最晚到練習日當天結束，過去的日期因此不會再開放自助填寫。
const trainingDayEnd = date => taipeiTime(date, '23:59');

// 只接受兩種規則：練習日前 N 天，或練習日之前最近的星期幾。
function trainingRule(value) {
  const { mode, days, weekday, time } = value && typeof value === 'object' ? value : {};
  requireValue(typeof time === 'string' && timeOk(time), 400, msg('training.enter_closing_time'));
  if (mode === 'days_before') {
    requireValue(Number.isInteger(days) && days >= 0 && days <= 60, 400, msg('training.closing_day_must_0_60_days'));
    return { mode, days, time };
  }
  requireValue(mode === 'weekly' && Number.isInteger(weekday) && weekday >= 0 && weekday <= 6, 400, msg('training.choose_closing_rule'));
  return { mode, weekday, time };
}

// 每週規則取「練習日之前（不含當天）最近的那個星期幾」：週六日練習搭配週三截止即為同一週的週三；
// 加開在週一、週二的練習則是前一週的週三，不會出現截止晚於練習的日期。
function trainingDeadline(rule, date) {
  const back = rule.mode === 'days_before' ? rule.days : (weekdayOf(date) - rule.weekday + 7) % 7 || 7;
  return taipeiTime(dateAdd(date, -back), rule.time);
}

// 依星期幾產生期間內的日期；排除補班日與手動排除的日期，再加入手動指定的日期。
function trainingCandidates(season, { weekdays = [6, 0], skip = [], add = [] }) {
  requireValue(Array.isArray(weekdays) && weekdays.every(day => Number.isInteger(day) && day >= 0 && day <= 6), 400, msg('training.choose_weekday'));
  requireValue([skip, add].every(list => Array.isArray(list) && list.length <= trainingRangeLimit), 400, msg('training.invalid_date_list'));
  for (const date of [...skip, ...add]) requiredDate(date, msg('training.date_list'));
  requireValue(add.every(date => date >= season.start_date && date <= season.end_date), 400, msg('training.dates_must_fall_within_season'));
  const dates = new Set(add);
  for (let date = season.start_date; date <= season.end_date; date = dateAdd(date, 1)) {
    const makeup = trainingMakeupWorkdays[date.slice(0, 4)]?.includes(date);
    if (weekdays.includes(weekdayOf(date)) && !makeup && !skip.includes(date)) dates.add(date);
  }
  return [...dates].sort();
}

// 賽季期間內尚未核對補班日的年度。
function trainingUncheckedYears(season) {
  const years = [];
  for (let year = Number(season.start_date.slice(0, 4)); year <= Number(season.end_date.slice(0, 4)); year++) if (!trainingMakeupWorkdays[year]) years.push(year);
  return years;
}

// 目前能不能自行填寫，以及不能的原因。day 需含 season_status；expires 為本人的限時開放期限。
// trainingOpenSql 是寫入時在同一交易內再確認的相同規則，兩者須一起修改。
function trainingDayState(day, now, expires = null) {
  if (day.status === 'cancelled') return 'cancelled';
  if (day.season_status !== 'active') return 'season_closed';
  if (expires && expires > now) return 'open';
  if (day.registration_mode === 'closed') return 'closed';
  if (day.opens_at && day.opens_at > now) return 'not_open';
  return day.closes_at > now ? 'open' : 'expired';
}
const trainingOpenSql = "(s.status='active' AND d.status='scheduled' AND ((d.registration_mode='auto' AND (d.opens_at IS NULL OR d.opens_at<=?) AND d.closes_at>?) OR " +
  'EXISTS (SELECT 1 FROM practice_intention_exceptions x WHERE x.practice_day_id=d.id AND x.member_id=? AND x.expires_at>?)))';
const trainingOpenBindings = (memberId, now) => [now, now, memberId, now];
