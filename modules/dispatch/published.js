// 已公布船次的讀取：本人船次、行事曆來源、出席應到名單，以及公布異動的通知對象。
// 有效的公布 = dispatch_boats.snapshot_id 指向的快照且 visible=1；草稿、已取消公布與舊快照都不算。
// 是否為同船一律比對快照中的隊員 id（槳手、舵手、教練），不使用姓名或暱稱。
const effectivePublication = 'dispatch_boats b JOIN dispatch_publications p ON p.id=b.snapshot_id AND p.visible=1';
const publicationDate = publishedField('practice.date');
const publicationHasMember = `(${publishedField('boat.coachId')}=? OR ${publishedField('boat.helmId')}=? OR EXISTS (SELECT 1 FROM json_each(p.data,'$.boat.seats') s WHERE json_extract(s.value,'$.memberId')=?))`;
const boatRangeLimit = 100;

// 某人在這艘船的位置：'coach'、'helm' 或座位代號（L1、R3）。
const boatRoles = ({ boat }, memberId) => [...(boat.coachId === memberId ? ['coach'] : []), ...(boat.helmId === memberId ? ['helm'] : []),
  ...boat.seats.filter(seat => seat.memberId === memberId).map(seat => seat.side + seat.row)];
const boatMemberIds = ({ boat }) => [...new Set([boat.coachId, boat.helmId, ...boat.seats.map(seat => seat.memberId)].filter(Boolean))];

// 練習以日期對應：該日練習已取消，當天的船次就不是有效安排。快照與草稿都保留，恢復練習後即恢復。
async function memberPublications(db, memberId, from, to) {
  const { results } = await sql(db, `SELECT p.data,EXISTS (SELECT 1 FROM practice_days d WHERE d.practice_date=${publicationDate} AND d.status='cancelled') AS cancelled
    FROM ${effectivePublication} WHERE ${publicationDate} BETWEEN ? AND ? AND ${publicationHasMember}
    ORDER BY ${publicationDate},${publishedField('practice.starts')},b.name_key,b.id`, from, to, memberId, memberId, memberId).all();
  return results.map(row => ({ ...readPublication(row.data), cancelled: Boolean(row.cancelled) }));
}

// 隊員可看的欄位。體重與配重取自快照；不含隊員 id、場次與船次備註、座位備註。取消的練習只留時段與船名。
function memberBoatView(publication, memberId) {
  const { boat, practice, cancelled } = publication;
  const summary = { id: boat.id, date: practice.date, starts: practice.starts, ends: practice.ends, venue: practice.venue, name: boat.name,
    status: cancelled ? 'cancelled' : 'published', roles: boatRoles(publication, memberId) };
  if (cancelled) return summary;
  return { ...summary, kind: boat.kind, training: boat.training, rows: boat.rows, gather_at: boat.gatherAt || null, warmup_at: boat.warmupAt || null, warmup: boat.warmup || null, coach: boat.coach, helm: boat.helm, helm_weight: boat.helmWeight, helm_preference: boat.helmPreference,
    seats: boat.seats.map(({ side, row, name, weight, preference, other, memberId: id }) => ({ side, row, name, weight: weight ?? null, preference: preference ?? '', other: Boolean(other), mine: id === memberId })),
    weights: boat.weights };
}

// GET /api/me/boats?from=&to=：本人所在的已公布船次，預設今天起。
async function memberBoatApi(env, url, method, account) {
  requireValue(method === 'GET', 405, msg('common.action_isnt_available_here'));
  const memberId = account.member_id;
  const today = taipeiToday(timestamp());
  const from = url.searchParams.has('from') ? requiredDate(url.searchParams.get('from'), msg('common.start_date')) : today;
  const to = url.searchParams.has('to') ? requiredDate(url.searchParams.get('to'), msg('common.end_date')) : dateAdd(from, boatRangeLimit);
  requireValue(from <= to && to <= dateAdd(from, boatRangeLimit), 400, msg('common.date_range_too_long_shorten'));
  // 沒有連結隊員主檔就沒有本人船次；不可拿空的編號去比對，否則會對到尚未對應隊員的座位。
  if (!memberId) return json({ today, linked: false, boats: [] });
  return json({ today, linked: true, boats: (await memberPublications(env.DB, memberId, from, to)).map(item => memberBoatView(item, memberId)) });
}

// 行事曆來源：每艘船一筆。
async function memberBoatEvents(db, memberId, from, to) {
  return (await memberPublications(db, memberId, from, to)).map(({ boat, practice, cancelled }) => ({ key: 'boat:' + boat.id, source: 'boat', date: practice.date, endDate: practice.date,
    startsAt: practice.starts, endsAt: practice.ends, allDay: false, timePending: false, title: boat.name, location: practice.venue,
    status: cancelled ? 'cancelled' : 'published', canEdit: false, detailUrl: '/dispatch?date=' + practice.date }));
}

// 7-5 出席使用：指定練習日已公布且有效的船次與隊員 id。member_ids 已去重；教練與舵手以 role 區分，是否列入應到由出席模組決定。
// 只有姓名、尚未對應的人不在 member_ids，另以 unlinked 提供名稱供幹部核對。呼叫端須先驗權（training 或 dispatch）。
async function practiceBoatRoster(db, date) {
  const [rows, day] = await db.batch([
    sql(db, `SELECT p.id,p.data FROM ${effectivePublication} WHERE ${publicationDate}=? ORDER BY ${publishedField('practice.starts')},b.name_key`, date),
    sql(db, 'SELECT id,status FROM practice_days WHERE practice_date=?', date),
  ]);
  const cancelled = day.results[0]?.status === 'cancelled';
  const boats = cancelled ? [] : rows.results.map(row => {
    const { boat, practice } = readPublication(row.data);
    const people = [{ role: 'coach', name: boat.coach, member_id: boat.coachId ?? null }, { role: 'helm', name: boat.helm, member_id: boat.helmId ?? null },
      ...boat.seats.map(seat => ({ role: 'paddler', name: seat.name, member_id: seat.memberId ?? null }))].filter(person => person.name || person.member_id);
    return { boat_id: boat.id, snapshot_id: row.id, name: boat.name, starts: practice.starts, ends: practice.ends, venue: practice.venue,
      members: people.filter(person => person.member_id).map(({ role, member_id }) => ({ role, member_id })), unlinked: people.filter(person => !person.member_id).map(({ role, name }) => ({ role, name })) };
  });
  return { date, practice_day_id: day.results[0]?.id ?? null, cancelled, boats, member_ids: [...new Set(boats.flatMap(boat => boat.members.map(member => member.member_id)))] };
}

// 指定日期已公布船次的全部隊員 id；練習取消時由 training 通知使用。
async function publishedBoatMembers(db, dates) {
  const { results } = await sql(db, `SELECT p.data FROM ${effectivePublication} WHERE ${publicationDate} IN (SELECT value FROM json_each(?))`, JSON.stringify(dates)).all();
  return [...new Set(results.flatMap(row => boatMemberIds(JSON.parse(row.data))))];
}

const publicationLabel = ({ boat, practice }) => dateLabel(practice.date) + ' ' + practice.starts + '–' + practice.ends + ' ' + practice.venue + '「' + boat.name + '」';
// 對某人有意義的內容：時段、地點、集合與暖身時間、船名、教練、舵手與自己的位置；教練與舵手另看整船座位。其他人換位不打擾。
const publicationSignature = (publication, memberId) => {
  const { boat, practice } = publication;
  const roles = boatRoles(publication, memberId);
  const leads = roles.includes('coach') || roles.includes('helm');
  return JSON.stringify([practice.date, practice.starts, practice.ends, practice.venue, boat.name, boat.coach, boat.helm, boat.gatherAt ?? '', boat.warmupAt ?? '', roles, leads ? boat.seats.map(seat => seat.side + seat.row + seat.name).sort() : null]);
};

// changes：[{ before, after }]，為公布前後的有效快照（沒有則為 null）。同一次操作每人最多一則；過去的日期與已取消的練習不通知。
async function notifyBoatChanges(env, changes) {
  const today = taipeiToday(timestamp());
  const dates = [...new Set(changes.flatMap(change => [change.before, change.after]).filter(Boolean).map(item => item.practice.date))];
  const cancelled = new Set((await sql(env.DB, "SELECT practice_date FROM practice_days WHERE status='cancelled' AND practice_date IN (SELECT value FROM json_each(?))", JSON.stringify(dates)).all()).results.map(row => row.practice_date));
  const relevant = item => item && item.practice.date >= today && !cancelled.has(item.practice.date) ? item : null;
  const people = new Map();
  const add = (id, changed, text, date) => {
    const entry = people.get(id) ?? { changed: false, lines: [], date };
    people.set(id, { changed: entry.changed || changed, lines: [...entry.lines, text], date: entry.date < date ? entry.date : date });
  };
  for (const change of changes) {
    const before = relevant(change.before);
    const after = relevant(change.after);
    for (const id of new Set([before, after].filter(Boolean).flatMap(boatMemberIds))) {
      const was = before && boatRoles(before, id).length;
      if (!after || !boatRoles(after, id).length) add(id, true, publicationLabel(before) + (change.after ? '已沒有安排你的位置。' : '已取消公布。'), before.practice.date);
      else if (!was) add(id, false, publicationLabel(after) + '已公布，請查看座位。', after.practice.date);
      else if (publicationSignature(before, id) !== publicationSignature(after, id)) add(id, true, publicationLabel(after) + '已更新，請查看最新安排。', after.practice.date);
    }
  }
  const groups = new Map();
  for (const [id, { changed, lines, date }] of people) {
    const message = JSON.stringify([changed, lines.sort().slice(0, 3).join('\n'), date]);
    groups.set(message, [...(groups.get(message) ?? []), id]);
  }
  const operation = crypto.randomUUID();
  await notifyMany(env, [...groups].map(([message, members]) => {
    const [changed, body, date] = JSON.parse(message);
    return { members, type: changed ? 'dispatch.changed' : 'dispatch.published', title: changed ? '船次異動' : '船次已公布', body, url: '/dispatch?date=' + date, key: 'dispatch:' + operation };
  }));
}
