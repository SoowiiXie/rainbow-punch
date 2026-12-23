// 台灣日期與時間（伺服器共用）。日期為台灣日期 YYYY-MM-DD；確切時間一律存 UTC ISO 字串。台灣沒有日光節約時間。
const taipeiTime = (date, time) => new Date(date + 'T' + time + ':00+08:00').toISOString();
const taipeiToday = now => new Date(Date.parse(now) + 8 * 3600000).toISOString().slice(0, 10);
const dateAdd = (date, days) => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
const weekdayOf = date => new Date(date).getUTCDay();
const dateLabel = date => Number(date.slice(5, 7)) + '/' + Number(date.slice(8)) + '（' + '日一二三四五六'[weekdayOf(date)] + '）';
const momentLabel = iso => { const local = new Date(Date.parse(iso) + 8 * 3600000).toISOString(); return dateLabel(local.slice(0, 10)) + local.slice(11, 16); };

function requiredDate(value, label) {
  requireValue(typeof value === 'string' && dateOk(value), 400, msg('common.check_label', { label }));
  return value;
}

// 介面送出的台灣時間 YYYY-MM-DDTHH:mm（datetime-local）。
function taipeiMoment(value, label) {
  const [date, time, ...rest] = typeof value === 'string' ? value.split('T') : [];
  requireValue(!rest.length && time && dateOk(date) && timeOk(time), 400, msg('common.check_date_time_label', { label }));
  return taipeiTime(date, time);
}
