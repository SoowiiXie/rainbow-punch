// 加入外部行事曆：由使用者主動按，單次匯出，不同步。
// 標題固定中性，不帶活動名稱、隊名、名單、體重與站內連結；只帶日期、時間與地點，避免出現在手機鎖定畫面或共用行事曆。
const calendarNeutralTitles = { practice: msg('calendar.practice'), boat: msg('calendar.practice'), activity: msg('common.activity'), race: msg('common.activity') };
const compactDate = date => date.replaceAll('-', '');

// 換算成要匯出的內容。時段未知一律用全天並註明，不自行編造；只有開始時間時不補結束時間。
function calendarContent(entry, t) {
  const last = entry.endDate ?? entry.date;
  // 跨日但沒有結束時間：無法用時段表示，改為全天並在說明寫開始時間。
  const timed = !entry.allDay && Boolean(entry.startsAt) && (last === entry.date || Boolean(entry.endsAt));
  const stamp = (date, time) => compactDate(date) + 'T' + time.replace(':', '') + '00';
  return { title: t(calendarNeutralTitles[entry.source]) + (entry.timePending ? t('calendar.time_announced') : ''), location: entry.location ?? '', timed,
    starts: timed ? stamp(entry.date, entry.startsAt) : compactDate(entry.date),
    ends: timed ? entry.endsAt && stamp(last, entry.endsAt) : compactDate(dateAdd(last, 1)), // 全天事件的結束日不含當天
    details: [entry.timePending && t('calendar.time_announced_2'), !timed && entry.startsAt && t('calendar.starts_at_time', { time: entry.startsAt }), timed && !entry.endsAt && t('calendar.end_time_not_set'), t('calendar.added_once_later_changes_wont_update')].filter(Boolean).join(t.language.wide ? '' : ' ') };
}

// 可匯出時回傳連結；已取消、已結束與本人不參加的練習不提供。
function calendarExport(entry, today, t) {
  if (entry.status === 'cancelled' || (entry.endDate ?? entry.date) < today || entry.intention?.response === 'no') return null;
  const { title, location, starts, ends, details } = calendarContent(entry, t);
  const query = new URLSearchParams({ action: 'TEMPLATE', text: title, dates: starts + '/' + (ends || starts), ctz: 'Asia/Taipei', details, ...(location ? { location } : {}) });
  return { google: 'https://calendar.google.com/calendar/render?' + query, ics: '/api/me/calendar/event.ics?' + new URLSearchParams({ key: entry.key, date: entry.date }) };
}

const icsText = value => value.replace(/[\\;,]/g, '\\$&').replace(/\r\n|\r|\n/g, '\\n').replace(/[\u0000-\u001F\u007F]/g, '');
// 每行最多 75 個位元組，續行以空白開頭；中文字不從中間切開。
function icsFold(line) {
  let folded = '';
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 75) { folded += '\r\n '; size = 1; }
    folded += char;
    size += bytes;
  }
  return folded;
}

// UID 由來源與資料編號組成，同一事項重複下載時不變，多數行事曆會更新原事件而不是新增一筆。
function calendarFile(entry, now, t) {
  const { title, location, timed, starts, ends, details } = calendarContent(entry, t);
  const time = timed ? ';TZID=Asia/Taipei:' : ';VALUE=DATE:';
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Calendar Export//ZH-TW', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    ...(timed ? ['BEGIN:VTIMEZONE', 'TZID:Asia/Taipei', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0800', 'TZOFFSETTO:+0800', 'TZNAME:CST', 'END:STANDARD', 'END:VTIMEZONE'] : []),
    'BEGIN:VEVENT', 'UID:' + entry.key.replace(':', '-') + '@calendar.invalid', 'DTSTAMP:' + now.replace(/[-:]/g, '').replace(/\.\d+/, ''), 'DTSTART' + time + starts, ...(ends ? ['DTEND' + time + ends] : []),
    'SUMMARY:' + icsText(title), ...(location ? ['LOCATION:' + icsText(location)] : []), 'DESCRIPTION:' + icsText(details), 'END:VEVENT', 'END:VCALENDAR'].map(icsFold).join('\r\n') + '\r\n';
}
