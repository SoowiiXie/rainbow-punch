function practiceData(body) {
  const date = shortText(body.date, msg('common.date'));
  const venue = requiredText(body.venue, 100, msg('common.location'));
  const starts = shortText(body.starts, msg('common.start_time'));
  const ends = shortText(body.ends, msg('common.end_time'));
  requireValue(dateOk(date), 400, msg('dispatch.check_practice_date_year'));
  requireValue(timeOk(starts) && timeOk(ends) && starts < ends, 400, msg('dispatch.enter_start_end_time_on_same'));
  return { date, venue, venueKey: normalizeName(venue), starts, ends, notes: shortText(body.notes, msg('dispatch.session_notes'), 1200) };
}

