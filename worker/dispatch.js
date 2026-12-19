const preferences = ['', 'L', 'R', 'both', 'L>R', 'R>L'];
const locationOptions = ['三腳渡', '百齡碼頭', '大佳'];
const normalizeName = value => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const timeOk = time => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);
const dateOk = date => /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
const localDate = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', dateStyle: 'short' }).format(new Date());

function shortText(value, label, limit = 100) {
  if (value === undefined || value === null) return '';
  requireValue(typeof value === 'string' && value.length <= limit, 400, label + '格式不符或超過 ' + limit + ' 字。');
  return value.trim();
}

function decimalWeight(value, label) {
  if (value === '' || value == null) return null;
  requireValue((typeof value === 'string' || typeof value === 'number') && /^\d+(?:\.\d{1,3})?$/.test(String(value)) &&
    Number(value) > 0 && Number(value) <= 500, 400, label + '的體重須介於 0 與 500 公斤（不含 0，最多三位小數）。');
  return Number(value);
}

function preferenceOf(value, label) {
  requireValue(preferences.includes(value ?? ''), 400, label + '的槳側偏好無效。');
  return value ?? '';
}

function practiceData(body) {
  const date = shortText(body.date, '日期');
  const venue = requiredText(body.venue, 100, '地點');
  const starts = shortText(body.starts, '開始時間');
  const ends = shortText(body.ends, '結束時間');
  requireValue(dateOk(date), 400, '請確認練習日期與年份。');
  requireValue(timeOk(starts) && timeOk(ends) && starts < ends, 400, '請填入同一天的開始、結束時間，結束須晚於開始。');
  return { date, venue, venueKey: normalizeName(venue), starts, ends, notes: shortText(body.notes, '場次備註', 1200) };
}

const socialTypes = { line: 'line', Line: 'line', LINE: 'line', instagram: 'instagram', Instagram: 'instagram' };

function socialData(body) {
  const rawType = body.social_type === undefined || body.social_type === null ? '' : String(body.social_type).trim();
  const socialType = rawType ? socialTypes[rawType] : null;
  requireValue(!rawType || socialType, 400, '社群帳號類型只能選 Line 或 Instagram。');
  const socialAccount = shortText(body.social_account, '社群帳號') || null;
  requireValue(Boolean(socialType) === Boolean(socialAccount), 400, '社群帳號類型與帳號要一起填，或一起留空。');
  return { socialType, socialAccount };
}

function memberData(body) {
  const name = shortText(body.name, '姓名');
  const nickname = shortText(body.nickname, '暱稱');
  requireValue(name || nickname, 400, '姓名與暱稱至少填一項。');
  return { name, nickname, weight: decimalWeight(body.weight, nickname || name), preference: preferenceOf(body.preference, nickname || name),
    active: body.active === false || body.active === 0 ? 0 : 1, notes: shortText(body.notes, '賽務備註', 1200),
    ...socialData(body) };
}

function memberAliases(member) {
  return [member.name, member.nickname].filter(Boolean).map(normalizeName);
}

function boatData(body, members) {
  const name = requiredText(body.name, 100, '船次名稱');
  const rows = Number(body.rows);
  requireValue(Number.isInteger(rows) && rows >= 1 && rows <= 30, 400, '座位排數須為 1–30。');
  requireValue(Array.isArray(body.seats) && body.seats.length <= 60, 400, '座位資料格式或數量有誤。');
  const positions = new Set();
  const roster = new Set();
  const warnings = [];
  const seats = [];
  const memberMap = new Map(members.map(member => [member.id, member]));
  for (const input of body.seats) {
    requireValue(input && typeof input === 'object', 400, '座位資料格式有誤。');
    const row = Number(input.row);
    const side = input.side;
    const key = side + row;
    requireValue(['L', 'R'].includes(side) && Number.isInteger(row) && row >= 1 && row <= rows, 400, '有座位落在有效排數以外。');
    requireValue(!positions.has(key), 400, '重複座位 ' + key + '。');
    positions.add(key);
    const name = shortText(input.name, key + ' 姓名');
    const memberId = shortText(input.memberId, key + ' 隊員識別');
    const weight = decimalWeight(input.weight, key);
    const preference = preferenceOf(input.preference, key);
    const notes = shortText(input.notes, key + ' 備註', 300);
    if (!name) {
      requireValue(!memberId && weight === null && !preference && !input.other && !notes, 400, key + ' 有資料但缺少隊員名稱。');
      continue;
    }
    const matches = members.filter(member => memberAliases(member).includes(normalizeName(name)));
    requireValue(!memberId || memberMap.has(memberId), 400, key + ' 指定的隊員主檔不存在。');
    if (!memberId && matches.length > 1) warnings.push(key + '「' + name + '」有多個隊員主檔，請確認關聯。');
    const linked = memberId || (matches.length === 1 ? matches[0].id : '');
    const paddler = linked ? 'member:' + linked : 'name:' + normalizeName(name);
    requireValue(!roster.has(paddler), 400, '同一艘船重複安排「' + name + '」。');
    roster.add(paddler);
    if ((preference === 'L' && side === 'R') || (preference === 'R' && side === 'L') ||
      (preference === 'L>R' && side === 'R') || (preference === 'R>L' && side === 'L')) warnings.push(key + '「' + name + '」與槳側偏好不同。');
    seats.push({ side, row, name, nameKey: normalizeName(name), memberId: linked || null, paddler, weight, preference, other: input.other === true, notes });
  }
  return { details: { name, rows, kind: shortText(body.kind, '船型'), training: shortText(body.training, '訓練'),
    coach: shortText(body.coach, '教練'), warmup: shortText(body.warmup, '熱身'), helm: shortText(body.helm, '舵手'),
    helmWeight: decimalWeight(body.helmWeight, '舵手'), helmPreference: preferenceOf(body.helmPreference, '舵手'),
    notes: shortText(body.notes, '船次備註', 1200) }, seats, warnings };
}

async function setting(db, key) {
  return (await sql(db, 'SELECT value FROM site_settings WHERE key=?', key).first())?.value;
}

function withBoatWeights(boat) {
  return { ...boat, helmWeight:boat.helmWeight ?? null, helmPreference:boat.helmPreference ?? '',
    weights:weightSummary(boat.seats, boat.helmWeight) };
}

function parseBoat(row) {
  return withBoatWeights({ id: row.id, practiceId: row.practice_id, version: row.version, snapshotId: row.snapshot_id,
    ...JSON.parse(row.details), seats:JSON.parse(row.seats) });
}

function readPublication(data) {
  const snapshot = JSON.parse(data);
  return { ...snapshot, boat:withBoatWeights(snapshot.boat) };
}

async function saveMember(db, body, account) {
  const member = memberData(body);
  // 備註屬賽務資料，存 member_profiles；dispatch_members.notes 保留欄位但不再使用。
  const values = [member.name, member.nickname, member.weight, member.preference, member.active, ''];
  const id = body.id || crypto.randomUUID();
  const actor = actorBindings(account);
  // Social account is only overwritten when the caller sends it, so batch
  // import / MCP updates that omit it keep the stored value.
  const hasSocial = Object.hasOwn(body, 'social_type') || Object.hasOwn(body, 'social_account');
  const now = timestamp();
  const write = body.id
    ? sql(db, 'UPDATE dispatch_members SET name=?,nickname=?,weight=?,preference=?,active=?,notes=?,updated_at=?' +
        (hasSocial ? ',social_type=?,social_account=?' : '') +
        ',version=version+1 WHERE id=? AND version=? AND ' + actorGuard,
        ...values, now, ...(hasSocial ? [member.socialType, member.socialAccount] : []),
        id, body.version ?? 0, ...actor)
    : sql(db, 'INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,social_type,social_account,updated_at,serial_no) ' +
      'SELECT ?,?,?,?,?,?,?,?,?,?,(SELECT COALESCE(MAX(serial_no),0)+1 FROM dispatch_members) WHERE ' + actorGuard,
      id, ...values, member.socialType, member.socialAccount, now, ...actor);
  await commitChange(db, write, account, ['dispatch.member'], id);
  const priorProfile = Object.hasOwn(body, 'notes')
    ? await sql(db, 'SELECT member_id FROM member_profiles WHERE member_id=?', id).first() : null;
  if (Object.hasOwn(body, 'notes') && (member.notes || priorProfile)) {
    const now = timestamp();
    await commitChange(db, sql(db,
      'INSERT INTO member_profiles (member_id,notes,created_at,updated_at) SELECT ?,?,?,? WHERE ' + actorGuard +
      ' ON CONFLICT(member_id) DO UPDATE SET notes=excluded.notes,updated_at=excluded.updated_at,version=version+1',
      id, member.notes || null, now, now, ...actor), account, ['member_profile.updated'], id);
  }
  return id;
}

async function savePractice(db, body, account) {
  const { date, venue, venueKey, starts, ends, notes } = practiceData(body);
  const values = [date, venue, venueKey, starts, ends, notes];
  const id = body.id || crypto.randomUUID();
  const actor = actorBindings(account);
  const write = body.id
    ? sql(db, 'UPDATE OR IGNORE dispatch_practices SET date=?,venue=?,venue_key=?,starts=?,ends=?,notes=?,version=version+1 WHERE id=? AND version=? AND ' + actorGuard, ...values, id, body.version ?? 0, ...actor)
    : sql(db, 'INSERT OR IGNORE INTO dispatch_practices(id,date,venue,venue_key,starts,ends,notes) SELECT ?,?,?,?,?,?,? WHERE ' + actorGuard, id, ...values, ...actor);
  await commitChange(db, write, account, ['dispatch.practice'], id, '已有相同日期、地點與時段，或場次已變更。');
  return id;
}

const matchingPractice = (db, p) => sql(db, 'SELECT * FROM dispatch_practices WHERE date=? AND venue_key=? AND starts=? AND ends=?', p.date, p.venueKey, p.starts, p.ends).first();

async function saveBoat(db, body, account, members, importing = false) {
  const { details, seats, warnings } = boatData(body, members);
  const p = !body.practiceId && body.practice ? practiceData(body.practice) : null;
  const existingPractice = p ? await matchingPractice(db, p) : await sql(db, 'SELECT * FROM dispatch_practices WHERE id=?', body.practiceId ?? '').first();
  requireValue(existingPractice || p, 400, '請指定練習場次。');
  const practiceId = existingPractice?.id ?? crypto.randomUUID();
  const nameKey = normalizeName(details.name);
  const match = await sql(db, 'SELECT * FROM dispatch_boats WHERE practice_id=? AND name_key=?', practiceId, nameKey).first();
  const originalId = body.id || (body.update === true ? match?.id : null);
  if (importing && match && !body.id && body.update !== true) throw new RequestError(409, '已有同時段的「' + details.name + '」，請確認後勾選更新，或略過。');
  const version = body.id ? body.version ?? 0 : match?.version ?? 0;
  const id = originalId || crypto.randomUUID();
  const actor = actorBindings(account);
  const notes = JSON.stringify(details);
  const seating = JSON.stringify(seats);
  const batch = [];
  if (!existingPractice) {
    batch.push(sql(db, 'INSERT OR IGNORE INTO dispatch_practices(id,date,venue,venue_key,starts,ends,notes) SELECT ?,?,?,?,?,?,? WHERE ' + actorGuard,
      practiceId, p.date, p.venue, p.venueKey, p.starts, p.ends, p.notes, ...actor),
    auditAfterWrite(db, account, ['dispatch.practice'], practiceId));
  }
  const samePaddler = `(json_extract(occupied.value,'$.paddler')=json_extract(requested.value,'$.paddler')
      OR ((json_extract(occupied.value,'$.memberId') IS NULL OR json_extract(requested.value,'$.memberId') IS NULL)
       AND json_extract(occupied.value,'$.nameKey')=json_extract(requested.value,'$.nameKey')))`;
  const duplicateGuard = `NOT EXISTS (SELECT 1 FROM dispatch_boats other, json_each(other.seats) occupied
    JOIN json_each(?) requested ON ${samePaddler} WHERE other.practice_id=? AND other.id<>?)`;
  const conditional = actorGuard + ' AND EXISTS (SELECT 1 FROM dispatch_practices WHERE id=?) AND ' + duplicateGuard;
  const conditions = [...actor, practiceId, seating, practiceId, id];
  const write = originalId
    ? sql(db, 'UPDATE OR IGNORE dispatch_boats SET practice_id=?,name_key=?,details=?,seats=?,version=version+1 WHERE id=? AND version=? AND ' + conditional,
      practiceId, nameKey, notes, seating, id, version, ...conditions)
    : sql(db, 'INSERT OR IGNORE INTO dispatch_boats(id,practice_id,name_key,details,seats) SELECT ?,?,?,?,? WHERE ' + conditional,
      id, practiceId, nameKey, notes, seating, ...conditions);
  const results = await db.batch([...batch, write, auditAfterWrite(db, account, [importing ? 'dispatch.import' : 'dispatch.boat'], id)]);
  requireValue(results[batch.length].meta.changes === 1, 409, '船次重複、已被他人修改，或同場次已有同一槳手。請重新整理並檢查。');
  const selectedPractice = existingPractice ?? p;
  if (seats.length) {
    const overlap = await sql(db, `SELECT DISTINCT p.starts,p.ends FROM dispatch_practices p JOIN dispatch_boats b ON b.practice_id=p.id,
      json_each(b.seats) occupied JOIN json_each(?) requested ON ${samePaddler}
      WHERE p.id<>? AND p.date=? AND p.starts<? AND p.ends>?`, seating, practiceId, selectedPractice.date, selectedPractice.ends, selectedPractice.starts).all();
    if (overlap.results.length) warnings.push('部分槳手同時出現在其他重疊時段，請確認。');
  }
  return { id, practiceId, warnings, weights: weightSummary(seats, details.helmWeight) };
}

async function publishBoat(db, body, account) {
  const boat = await sql(db, 'SELECT * FROM dispatch_boats WHERE id=?', body.id ?? '').first();
  requireValue(boat, 404, '找不到船次。');
  const practice = await sql(db, 'SELECT * FROM dispatch_practices WHERE id=?', boat.practice_id).first();
  requireValue(body.version === boat.version && body.practiceVersion === practice.version, 409, '草稿或場次已修改，請重新整理再發布。');
  const actor = actorBindings(account);
  if (body.unpublish === true) {
    await commitChange(db, sql(db, 'UPDATE dispatch_boats SET snapshot_id=NULL,version=version+1 WHERE id=? AND version=? AND snapshot_id IS NOT NULL AND ' + actorGuard,
      boat.id, boat.version, ...actor), account, ['dispatch.unpublish'], boat.id);
    return { id: boat.id };
  }
  requireValue(typeof body.visible === 'boolean', 400, '請指定是否對一般訪客公開。');
  const snapshotId = crypto.randomUUID();
  const snapshot = { boat: parseBoat(boat), practice: { id: practice.id, date: practice.date, venue: practice.venue, starts: practice.starts, ends: practice.ends, notes: practice.notes } };
  const results = await db.batch([
    sql(db, 'UPDATE dispatch_boats SET snapshot_id=?,version=version+1 WHERE id=? AND version=? AND EXISTS (SELECT 1 FROM dispatch_practices WHERE id=? AND version=?) AND ' + actorGuard,
      snapshotId, boat.id, boat.version, practice.id, practice.version, ...actor),
    sql(db, 'INSERT INTO dispatch_publications(id,boat_id,created_at,visible,data) SELECT ?,?,?,?,? WHERE changes()=1',
      snapshotId, boat.id, timestamp(), Number(body.visible), JSON.stringify(snapshot)),
    auditAfterWrite(db, account, ['dispatch.publish'], boat.id),
  ]);
  requireValue(results[0].meta.changes === 1, 409, '船次或場次已修改，請重新整理再發布。');
  return { id: boat.id, snapshotId };
}

function dispatchQueries(db) {
  return [
    sql(db, 'SELECT * FROM dispatch_members ORDER BY active DESC, nickname, name'),
    sql(db, 'SELECT * FROM dispatch_practices ORDER BY date DESC, starts DESC'),
    sql(db, 'SELECT b.*, p.visible AS public_visible FROM dispatch_boats b LEFT JOIN dispatch_publications p ON p.id=b.snapshot_id ORDER BY name_key'),
  ];
}

function publicationQuery(db) {
  return sql(db, 'SELECT id,boat_id,created_at,visible,data FROM dispatch_publications ORDER BY created_at DESC');
}

function dispatchBoatRows(boats) {
  return boats.map(row => ({ ...parseBoat(row), visible: Boolean(row.public_visible) }));
}

function dispatchExportRows(members, practices, boats, history) {
  return { members, practices, boats: dispatchBoatRows(boats),
    publications: history.map(row => ({ ...row, data: readPublication(row.data) })) };
}

async function dispatchState(db, env, account) {
  const [members, practices, boats] = await db.batch(dispatchQueries(db));
  const namesPublic = await setting(db, 'dispatch.namesPublic') === '1';
  const sources = await sheetSources(db);
  const googleConfigured = Boolean(env.GOOGLE_SHEETS_SERVICE_ACCOUNT);
  return { members: members.results.map(({ social_type, social_account, ...member }) => member),
    practices: practices.results, boats: dispatchBoatRows(boats.results),
    namesPublic, googleConfigured, googleReady: Boolean(sources.length && googleConfigured),
    sheetSources: sources.map(({ key, label }) => ({ key, label: label || '預設試算表' })),
    sheet: account.role === 'super' ? sources.find(({ key }) => key === sheetDefaultKey) ?? null : null,
    sheetSettings: account.role === 'super' ? sources : undefined };
}

async function publicDispatch(db, url) {
  const namesPublic = await setting(db, 'dispatch.namesPublic') === '1';
  const date = url.searchParams.get('date');
  requireValue(!date || dateOk(date), 400, '日期格式有誤。');
  const dateExpr = "json_extract(p.data,'$.practice.date')";
  const rows = (await sql(db, `SELECT p.data FROM dispatch_boats b JOIN dispatch_publications p ON p.id=b.snapshot_id
    WHERE p.visible=1 AND (? IS NULL OR ${dateExpr}=?)
    ORDER BY CASE WHEN ${dateExpr} >= ? THEN 0 ELSE 1 END,
      CASE WHEN ${dateExpr} >= ? THEN ${dateExpr} END ASC, ${dateExpr} DESC,
      json_extract(p.data,'$.practice.starts') ASC LIMIT 60`, date, date, localDate(), localDate()).all()).results;
  const boats = rows.map(({ data }) => {
    const { boat, practice } = readPublication(data);
    return { id: boat.id, date: practice.date, venue: practice.venue, starts: practice.starts, ends: practice.ends,
      name: boat.name, kind: boat.kind, training: boat.training, rows: boat.rows,
      ...(namesPublic ? {
        seats: boat.seats.map(({ side, row, name, weight, preference, other }) =>
          ({ side, row, name, weight:weight ?? null, preference:preference ?? '', other:Boolean(other) })),
        coach:boat.coach, warmup:boat.warmup, helm:boat.helm,
        helmWeight:boat.helmWeight, helmPreference:boat.helmPreference, weights:boat.weights,
      } : {}) };
  });
  return { namesPublic, boats };
}

async function dispatchApi(request, env, url, account) {
  const db = env.DB;
  const action = url.pathname.substring('/api/admin/dispatch/'.length);
  if (request.method === 'GET') {
    if (action === 'state') return json(await dispatchState(db, env, account));
    if (action === 'export') {
      const results = await db.batch([...dispatchQueries(db), publicationQuery(db)]);
      const namesPublic = await setting(db, 'dispatch.namesPublic') === '1';
      return json({ schema: 1, namesPublic, ...dispatchExportRows(...results.map(result => result.results)) });
    }
    throw new RequestError(404, '找不到排船功能。');
  }
  requireValue(request.method === 'POST', 405, '此操作不適用。');
  return dispatchWrite(env, action, await bodyOf(request, 350000), account);
}

async function dispatchWrite(env, action, body, account) {
  const db = env.DB;
  if (['privacy', 'sheet', 'sheet/test'].includes(action)) requireValue(account.role === 'super', 403, '僅超級管理員可以修改設定。');
  if (action === 'privacy' || action === 'sheet') {
    const privacy = action === 'privacy';
    const source = privacy ? null : validatedSheetSource(body);
    const key = privacy ? 'dispatch.namesPublic' : await sheetStorageKey(db, body.key, source);
    if (privacy) requireValue(typeof body.namesPublic === 'boolean', 400, '請指定姓名及實際座位是否公開。');
    const value = privacy ? (body.namesPublic ? '1' : '0') : JSON.stringify(source);
    await commitChange(db, sql(db, 'INSERT INTO site_settings(key,value) SELECT ?,? WHERE ' + actorGuard +
      ' ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, value, ...actorBindings(account)), account, ['dispatch.' + action], key);
    return json({ ok: true, ...(privacy ? {} : { key }) });
  }
  if (action === 'sheet/test') {
    const { matrices } = await readDispatchSheet(db, env, null, validatedSheetSource(body));
    return json({ sheets: [...new Set(matrices.map(matrix => matrix.title))], rows: matrices.reduce((sum, matrix) => sum + matrix.cells.length, 0) });
  }
  if (action === 'sheet/read') return json(await readDispatchSheet(db, env, body.key));
  if (action === 'member') return json({ id: await saveMember(db, body, account) });
  if (action === 'practice') return json({ id: await savePractice(db, body, account) });
  if (action === 'delete') {
    const tables = { member: 'dispatch_members', practice: 'dispatch_practices', boat: 'dispatch_boats' };
    const table = Object.hasOwn(tables, body.type) && tables[body.type];
    requireValue(table && typeof body.id === 'string', 400, '請指定有效的資料。');
    const conditional = body.type === 'boat' ? ' AND snapshot_id IS NULL' : body.type === 'practice'
      ? ' AND NOT EXISTS (SELECT 1 FROM dispatch_boats WHERE practice_id=?)' : '';
    const extra = body.type === 'practice' ? [body.id] : [];
    await commitChange(db, sql(db, 'DELETE FROM ' + table + ' WHERE id=? AND version=? AND ' + actorGuard + conditional,
      body.id, body.version ?? 0, ...actorBindings(account), ...extra), account, ['dispatch.delete'], body.id,
      '須先取消船次發布或移除此場次的船次。若資料已變更，請重新整理。');
    return json({ ok: true });
  }
  if (action === 'boat' || action === 'import' || action === 'members/import') {
    const members = (await sql(db, 'SELECT * FROM dispatch_members').all()).results;
    if (action === 'boat') return json(await saveBoat(db, body, account, members));
    requireValue(Array.isArray(body.items) && body.items.length >= 1 && body.items.length <= 80, 400, '每批可儲存 1–80 筆。');
    const results = [];
    for (const [index, item] of body.items.entries()) {
      try {
        requireValue(item && typeof item === 'object', 400, '資料格式不符。');
        if (action === 'import') {
          if (account === siteMcpActor && item.update === true) {
            requireValue(item.id && Number.isInteger(item.version), 409, '更新匯入須指定船次 id 與 version。');
          }
          results.push({ index, ...await saveBoat(db, item, account, members, true) });
        }
        else {
          const data = item.id ? null : memberData(item);
          const aliases = data ? memberAliases(data) : [];
          const matches = members.filter(member => memberAliases(member).some(alias => aliases.includes(alias)));
          if (!item.id && (matches.length > 1 || (account === siteMcpActor && matches.length))) {
            results.push({ index, status: 409, error: '已有相符主檔，請指定 id 與 version。',
              candidates: matches.map(({ id, name, nickname, version, active }) => ({ id, name, nickname, version, active })) });
            continue;
          }
          requireValue(item.id || matches.length === 0 || item.update === true, 409, '已有對應隊員，請確認後勾選更新。');
          const prior = item.id ? members.find(member => member.id === item.id) : matches[0];
          requireValue(!item.id || prior, 404, '找不到指定主檔。');
          const next = { ...prior, ...item, id: prior?.id, version: item.version ?? prior?.version };
          if (item.notes === undefined) delete next.notes;
          const id = await saveMember(db, next, account);
          if (prior) Object.assign(prior, memberData(next), { version: prior.version + 1 });
          else members.push({ ...data, id, version: 1 });
          results.push({ index, id });
        }
      } catch (error) {
        if (!(error instanceof RequestError)) throw error;
        results.push({ index, status: error.status, error: error.message });
      }
    }
    return json({ results });
  }
  if (action === 'publish') {
    const items = Array.isArray(body.items) ? body.items : [body];
    requireValue(items.length >= 1 && items.length <= 40, 400, '每批可發布 1–40 艘船。');
    const results = [];
    for (const [index, item] of items.entries()) {
      try { results.push({ index, ...await publishBoat(db, item, account) }); }
      catch (error) {
        if (!(error instanceof RequestError)) throw error;
        results.push({ index, status: error.status, error: error.message });
      }
    }
    return json({ results });
  }
  throw new RequestError(404, '找不到排船功能。');
}

// Public member list. Station-master decision (2026-12-19): anyone may edit
// general data (nickname, weight, preference) from the front page; name and
// active/inactive stay staff-only, and race-registration data (name,
// contact, birthday, notes, ...) is never shown here. The social account
// is the one general field never displayed: the public form can write or
// clear it, but its stored value is never rendered or returned.
const publicMemberPageSize = 30;
const publicPreferenceLabels = { '': '未設定', L: '左槳', R: '右槳', both: '均可', 'L>R': '左>右', 'R>L': '左<右' };
const formatSerial = serial => String(serial).padStart(3, '0');

async function publicMembers(db, query, page) {
  const keyword = query.trim();
  const serialKeyword = /^#?\d+$/.test(keyword) ? String(Number(keyword.replace(/^#/, ''))) : keyword;
  const like = '%' + keyword.replace(/[\\%_]/g, char => '\\' + char) + '%';
  const where = "active=1 AND (?='' OR nickname LIKE ? ESCAPE '\\' OR CAST(serial_no AS TEXT)=?)";
  const total = (await sql(db, 'SELECT COUNT(*) AS count FROM dispatch_members WHERE ' + where,
    keyword, like, serialKeyword).first()).count;
  const pages = Math.max(1, Math.ceil(total / publicMemberPageSize));
  const current = Math.min(Math.max(1, page), pages);
  const rows = (await sql(db,
    'SELECT id,serial_no,nickname,weight,preference,version,updated_at FROM dispatch_members WHERE ' + where +
    ' ORDER BY serial_no LIMIT ? OFFSET ?',
    keyword, like, serialKeyword, publicMemberPageSize, (current - 1) * publicMemberPageSize).all()).results;
  return { rows, total, page: current, pages };
}

function publicMembersContent({ rows, total, page, pages }, query, theme, notice) {
  const link = target => escapeHtml(themedUrl('/members', theme,
    new URLSearchParams({ ...(query ? { q: query } : {}), page: String(target) }).toString()));
  const item = member => {
    const label = member.nickname || '隊員#' + formatSerial(member.serial_no);
    return `<li class="member-row"><strong class="member-name">#${formatSerial(member.serial_no)} ${escapeHtml(label)}</strong>
<span class="member-meta">${member.weight == null ? '體重未知' : escapeHtml(member.weight) + ' kg'}·${escapeHtml(publicPreferenceLabels[member.preference] ?? member.preference)}</span>
<details class="member-edit"><summary>編輯</summary>
<form class="admin-form" method="post" action="${escapeHtml(themedUrl('/members', theme))}">
<input type="hidden" name="id" value="${escapeHtml(member.id)}">
<input type="hidden" name="version" value="${member.version}">
<div class="form-grid"><label>暱稱<input name="nickname" maxlength="100" value="${escapeHtml(member.nickname)}"></label>
<label>常用體重（公斤）<input name="weight" inputmode="decimal" value="${escapeHtml(member.weight ?? '')}" placeholder="選填"></label>
<label>槳側偏好<select name="preference">${preferences.map(value =>
  `<option value="${escapeHtml(value)}"${member.preference === value ? ' selected' : ''}>${publicPreferenceLabels[value]}</option>`).join('')}</select></label>
<label>社群帳號類型<select name="social_type"><option value="">不變更</option><option value="line">Line</option><option value="instagram">Instagram</option></select></label>
<label>社群帳號<input name="social_account" maxlength="100" placeholder="不公開展示，留空不變更"></label></div>
<label class="check"><input type="checkbox" name="social_clear" value="1">清除社群帳號</label>
<p><small>社群帳號不會展示在隊員清單。一般資料最後更新：${member.updated_at ? escapeHtml(new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', dateStyle: 'short', timeStyle: 'medium' }).format(new Date(member.updated_at))) : '尚未更新'}</small></p>
<div class="admin-actions"><button>儲存一般資料</button></div></form></details></li>`;
  };
  return `<main id="main" class="section wrap"><p class="kicker">彩虹重擊龍舟隊</p><h1>隊員清單</h1>
${notice ? '<p role="status">' + escapeHtml(notice) + '</p>' : ''}
<section class="admin-card"><form class="admin-form" method="get" action="/members">
${theme === 'campaign' ? '<input type="hidden" name="theme" value="campaign">' : ''}
<label>搜尋暱稱或流水號<input type="search" name="q" value="${escapeHtml(query)}" placeholder="輸入暱稱或流水號"></label>
<div class="admin-actions"><button>搜尋</button>${query ? '<a href="' + escapeHtml(themedUrl('/members', theme)) + '">清除搜尋</a>' : ''}</div></form>
<p>共 ${total} 位隊員；第 ${page} / ${pages} 頁（每頁 ${publicMemberPageSize} 位）</p>
${rows.length ? '<ul class="admin-list member-list">' + rows.map(item).join('') + '</ul>' : '<p>沒有符合條件的隊員。</p>'}
<div class="admin-actions">${page > 1 ? '<a class="button subtle" href="' + link(page - 1) + '">上一頁</a>' : ''}
<span>第 ${page} / ${pages} 頁</span>
${page < pages ? '<a class="button subtle" href="' + link(page + 1) + '">下一頁</a>' : ''}</div></section></main>`;
}

async function publicMemberEdit(db, request, url) {
  const origin = request.headers.get('Origin');
  const secFetchSite = request.headers.get('Sec-Fetch-Site');
  requireValue(origin ? origin === url.origin
    : (!secFetchSite || secFetchSite === 'same-origin'), 403, '請從本站操作。');
  requireValue(request.headers.get('Content-Type')?.split(';')[0] === 'application/x-www-form-urlencoded',
    415, '需要表單請求。');
  await rateLimit(db, [['public-member-ip:' + (request.headers.get('CF-Connecting-IP') ?? 'unknown'), 30]]);
  const raw = await request.text();
  requireValue(raw.length <= 20000, 413, '內容過長。');
  const form = new URLSearchParams(raw);
  const id = form.get('id') ?? '';
  const prior = await sql(db,
    'SELECT id,name,active,version FROM dispatch_members WHERE id=?', id).first();
  requireValue(prior?.active, 404, '找不到這位隊員。');
  const version = Number(form.get('version'));
  requireValue(Number.isInteger(version) && version === prior.version,
    409, '資料已變更，請重新整理後重試。');
  // Only general fields are read from the form; name/active/notes in a
  // crafted submission are ignored (notes are race data). memberData reuses
  // the staff validation rules, with the stored name so a nickname may be
  // cleared when a name exists.
  const member = memberData({ name: prior.name, nickname: form.get('nickname') ?? '',
    weight: form.get('weight') ?? '', preference: form.get('preference') ?? '' });
  // Social account is write-only here: the stored value is never rendered
  // into the public page. Blank keeps it; the clear checkbox removes it.
  const socialClear = form.get('social_clear') === '1';
  const social = socialClear ? { socialType: null, socialAccount: null }
    : (form.get('social_account') ?? '').trim()
      ? socialData({ social_type: form.get('social_type') ?? '', social_account: form.get('social_account') })
      : null;
  const results = await db.batch([
    sql(db, 'UPDATE dispatch_members SET nickname=?,weight=?,preference=?,updated_at=?' +
      (social ? ',social_type=?,social_account=?' : '') + ',version=version+1 ' +
      'WHERE id=? AND version=? AND active=1',
      member.nickname, member.weight, member.preference, timestamp(),
      ...(social ? [social.socialType, social.socialAccount] : []), id, version),
    auditAfterWrite(db, { username: 'public' }, ['dispatch.member'], id),
  ]);
  requireValue(results[0].meta.changes === 1, 409, '資料已變更，請重新整理後重試。');
}

async function membersPage(request, env, url, theme) {
  const db = env.DB;
  let notice = url.searchParams.get('saved') === '1' ? '一般資料已儲存，謝謝你。' : '';
  let status = 200;
  if (request.method === 'POST') {
    try {
      await publicMemberEdit(db, request, url);
      return new Response(null, { status: 303, headers: { ...privateHeaders,
        Location: themedUrl('/members', theme, 'saved=1') } });
    } catch (error) {
      if (!(error instanceof RequestError)) throw error;
      status = error.status;
      notice = error.message;
    }
  } else {
    requireValue(request.method === 'GET', 405, '此操作不適用。');
  }
  const query = (url.searchParams.get('q') ?? '').slice(0, 100);
  const page = Math.max(1, Math.floor(Number(url.searchParams.get('page'))) || 1);
  const data = await publicMembers(db, query, page);
  return { content: publicMembersContent(data, query, theme, notice), status };
}
