// Deadlines are minute-precision Taiwan wall-clock values (YYYY-MM-DDTHH:mm).
// Drafts may leave deadlines unset until an external organizer announces them.
const raceFields = 'id,name,interest_deadline,supplement_deadline,official_deadline,status,version,created_at,updated_at';
const raceDeadlineFields = [
  ['interest_deadline', '隊內意願截止'],
  ['supplement_deadline', '隊內補件截止'],
  ['official_deadline', '官方送件截止'],
];

function raceDeadline(value, label) {
  if (value === undefined || value === null || value === '') return null;
  requireValue(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value), 400, label + '格式有誤。');
  const millis = Date.parse(value + '+08:00');
  requireValue(Number.isFinite(millis) && new Date(millis + 8 * 3600000).toISOString().slice(0, 16) === value,
    400, label + '日期或時間有誤。');
  return value;
}

function validatedRace(body) {
  const name = requiredText(body.name, 120, '賽事名稱');
  const deadlines = raceDeadlineFields.map(([key, label]) => raceDeadline(body[key], label));
  const known = deadlines.filter(value => value !== null);
  requireValue(known.every((value, index) => index === 0 || known[index - 1] <= value), 400,
    '截止時間須依意願、補件、官方送件的順序設定。');
  return [name, ...deadlines];
}

async function raceApi(request, db, method, id, account) {
  requireValue(account.role === 'super', 403, '僅超級管理員可管理賽事草稿。');
  if (!id && method === 'GET') {
    const rows = await sql(db, "SELECT " + raceFields + " FROM race_events WHERE status='draft' ORDER BY updated_at DESC, id").all();
    return json({ races: rows.results });
  }
  if (!id && method === 'POST') {
    const values = validatedRace(await bodyOf(request));
    const newId = crypto.randomUUID();
    const now = timestamp();
    await commitChange(db, sql(db,
      'INSERT INTO race_events (id,name,interest_deadline,supplement_deadline,official_deadline,created_at,updated_at) SELECT ?,?,?,?,?,?,? WHERE ' + actorGuard,
      newId, ...values, now, now, ...actorBindings(account)), account, ['race.created'], newId);
    return json({ id: newId, version: 1 }, 201);
  }
  if (id && method === 'PATCH') {
    const body = await bodyOf(request);
    const prior = await sql(db, "SELECT " + raceFields + " FROM race_events WHERE id=? AND status='draft'", id).first();
    requireValue(prior, 404, '找不到賽事草稿。');
    requireValue(body.version === prior.version, 409, '賽事草稿已修改，請重新整理後重試。');
    const values = validatedRace({ ...prior, ...body });
    await commitChange(db, sql(db,
      "UPDATE race_events SET name=?,interest_deadline=?,supplement_deadline=?,official_deadline=?,updated_at=?,version=version+1 WHERE id=? AND version=? AND status='draft' AND " + actorGuard,
      ...values, timestamp(), id, prior.version, ...actorBindings(account)), account, ['race.updated'], id);
    return json({ ok: true, version: prior.version + 1 });
  }
  throw new RequestError(405, '此操作不適用。');
}
