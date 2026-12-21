function practiceData(body) {
  const date = shortText(body.date, '日期');
  const venue = requiredText(body.venue, 100, '地點');
  const starts = shortText(body.starts, '開始時間');
  const ends = shortText(body.ends, '結束時間');
  requireValue(dateOk(date), 400, '請確認練習日期與年份。');
  requireValue(timeOk(starts) && timeOk(ends) && starts < ends, 400, '請填入同一天的開始、結束時間，結束須晚於開始。');
  return { date, venue, venueKey: normalizeName(venue), starts, ends, notes: shortText(body.notes, '場次備註', 1200) };
}

