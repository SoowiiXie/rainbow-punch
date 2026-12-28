// 場次改日期或時段時，已排入的船次一起移動，因此也要檢查重疊。
async function savePractice(db, body, account) {
  const { date, venue, venueKey, starts, ends, notes } = practiceData(body);
  const values = [date, venue, venueKey, starts, ends, notes];
  const id = body.id || crypto.randomUUID();
  const actor = actorBindings(account);
  let write;
  if (body.id) {
    const boats = (await sql(db, 'SELECT * FROM dispatch_boats WHERE practice_id=?', id).all()).results;
    const clash = [JSON.stringify(boats.flatMap(row => boatOccupants(parseBoat(row), { date, starts, ends }))), JSON.stringify(boats.map(row => row.id))];
    await requireNoClash(db, clash);
    // 讀取後若有人在此場次增改船次，版本總和會不同。
    write = sql(db, 'UPDATE OR IGNORE dispatch_practices SET date=?,venue=?,venue_key=?,starts=?,ends=?,notes=?,version=version+1 WHERE id=? AND version=? ' +
      "AND (SELECT count(*)||':'||coalesce(sum(version),0) FROM dispatch_boats WHERE practice_id=?)=? AND NOT EXISTS (" + draftClashSql + ') AND ' + actorGuard,
      ...values, id, body.version ?? 0, id, boats.length + ':' + boats.reduce((sum, row) => sum + row.version, 0), ...clash, ...actor);
  } else write = sql(db, 'INSERT OR IGNORE INTO dispatch_practices(id,date,venue,venue_key,starts,ends,notes) SELECT ?,?,?,?,?,?,? WHERE ' + actorGuard, id, ...values, ...actor);
  await commitChange(db, write, account, ['dispatch.practice'], id, msg('dispatch.session_with_same_date_place_time'));
  return id;
}

const matchingPractice = (db, p) => sql(db, 'SELECT * FROM dispatch_practices WHERE date=? AND venue_key=? AND starts=? AND ends=?', p.date, p.venueKey, p.starts, p.ends).first();

async function requireNoClash(db, bindings) {
  const { results } = await sql(db, draftClashSql + ' LIMIT 4', ...bindings).all();
  requireValue(!results.length, 409, msg('dispatch.clashes_one_person_cant_in_two', { clashes: [...results.slice(0, 3).map(clashText), ...(results.length > 3 ? ['…'] : [])] }));
}

// 重新匯入既有船次時，同名者沿用幹部先前在這艘船確認過的對應。
function keepLinks(body, prior) {
  const links = new Map(prior.seats.filter(seat => seat.memberId).map(seat => [seat.nameKey, seat.memberId]));
  const staff = key => body[key + 'Id'] || (body[key] && prior[key] && normalizeName(body[key]) === normalizeName(prior[key]) ? prior[key + 'Id'] : null);
  return { ...body, coachId: staff('coach'), helmId: staff('helm'), seats: Array.isArray(body.seats) ? body.seats.map(seat => seat && typeof seat.name === 'string' && !seat.memberId ? { ...seat, memberId: links.get(normalizeName(seat.name)) } : seat) : body.seats };
}

async function saveBoat(db, body, account, members, importing = false) {
  const p = !body.practiceId && body.practice ? practiceData(body.practice) : null;
  const existingPractice = p ? await matchingPractice(db, p) : await sql(db, 'SELECT * FROM dispatch_practices WHERE id=?', body.practiceId ?? '').first();
  requireValue(existingPractice || p, 400, msg('dispatch.choose_practice_session'));
  const practiceId = existingPractice?.id ?? crypto.randomUUID();
  const nameKey = normalizeName(requiredText(body.name, 100, msg('dispatch.boat_name')));
  const match = await sql(db, 'SELECT * FROM dispatch_boats WHERE practice_id=? AND name_key=?', practiceId, nameKey).first();
  const originalId = body.id || (body.update === true ? match?.id : null);
  if (importing && match && !body.id && body.update !== true) throw new RequestError(409, msg('dispatch.name_key_already_exists_at_same_time', { name_key: match.name_key }));
  const priorRow = originalId ? match?.id === originalId ? match : await sql(db, 'SELECT * FROM dispatch_boats WHERE id=?', originalId).first() : null;
  const prior = priorRow && parseBoat(priorRow);
  const { details, seats, warnings, unlinked } = boatData(importing && prior ? keepLinks(body, prior) : body, members, new Set(prior ? boatMemberIds({ boat: prior }) : []));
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
  const clash = [JSON.stringify(boatOccupants({ seats, ...details }, existingPractice ?? p)), JSON.stringify([id])];
  await requireNoClash(db, clash);
  const conditional = actorGuard + ' AND EXISTS (SELECT 1 FROM dispatch_practices WHERE id=? AND version=?) AND NOT EXISTS (' + draftClashSql + ')';
  const conditions = [...actor, practiceId, existingPractice?.version ?? 1, ...clash];
  const write = originalId
    ? sql(db, 'UPDATE OR IGNORE dispatch_boats SET practice_id=?,name_key=?,details=?,seats=?,version=version+1 WHERE id=? AND version=? AND ' + conditional,
      practiceId, nameKey, notes, seating, id, version, ...conditions)
    : sql(db, 'INSERT OR IGNORE INTO dispatch_boats(id,practice_id,name_key,details,seats) SELECT ?,?,?,?,? WHERE ' + conditional,
      id, practiceId, nameKey, notes, seating, ...conditions);
  const results = await db.batch([...batch, write, auditAfterWrite(db, account, [importing ? 'dispatch.import' : 'dispatch.boat'], id)]);
  requireValue(results[batch.length].meta.changes === 1, 409, msg('dispatch.boat_with_name_already_exists_in'));
  return { id, practiceId, warnings, unlinked, weights: weightSummary(seats, details.helmWeight) };
}

// 排船板：一次儲存多艘既有船次，全部成功或全部不變，跨船移動不會只存到其中一艘。船名與場次在這裡不變。
async function saveBoats(db, items, account, members) {
  requireValue(Array.isArray(items) && items.length >= 1 && items.length <= 20 && items.every(item => typeof item?.id === 'string' && Number.isInteger(item.version)) &&
    new Set(items.map(item => item.id)).size === items.length, 400, msg('dispatch.choose_boats_save'));
  const ids = JSON.stringify(items.map(item => item.id));
  const { results } = await sql(db, 'SELECT b.*,p.date,p.starts,p.ends,p.version AS practice_version FROM dispatch_boats b JOIN dispatch_practices p ON p.id=b.practice_id WHERE b.id IN (SELECT value FROM json_each(?))', ids).all();
  const rows = new Map(results.map(row => [row.id, row]));
  for (const item of items) {
    const row = rows.get(item.id);
    requireValue(row, 404, msg('dispatch.boat_has_been_deleted_reload'));
    requireValue(row.version === item.version, 409, msg('dispatch.someone_else_changed_name_reload_latest', { name: JSON.parse(row.details).name }));
  }
  const keep = new Set(results.flatMap(row => boatMemberIds({ boat: parseBoat(row) })));
  const saved = items.map(item => {
    const row = rows.get(item.id);
    const prior = parseBoat(row);
    const { details, seats, warnings, unlinked } = boatData({ ...prior, ...item, name: prior.name }, members, keep);
    return { row, details, seats, warnings, unlinked, occupants: boatOccupants({ seats, ...details }, row) };
  });
  for (const [index, left] of saved.entries()) for (const right of saved.slice(index + 1)) {
    const person = boatClash(left.occupants, right.occupants);
    requireValue(!person, 409, person && msg('dispatch.name_in_both_name2_name3', { name: person.name, name2: left.details.name, name3: right.details.name }));
  }
  const clash = [JSON.stringify(saved.flatMap(item => item.occupants)), ids];
  await requireNoClash(db, clash);
  const payload = JSON.stringify(saved.map(({ row, details, seats }) => ({ id: row.id, version: row.version, practice_id: row.practice_id, practice_version: row.practice_version, details: JSON.stringify(details), seats: JSON.stringify(seats) })));
  const written = await db.batch([
    sql(db, "UPDATE dispatch_boats SET details=json_extract(e.value,'$.details'),seats=json_extract(e.value,'$.seats'),version=dispatch_boats.version+1 FROM json_each(?) e WHERE dispatch_boats.id=json_extract(e.value,'$.id') " +
      'AND ' + boatVersionsMatch + ' AND NOT EXISTS (' + draftClashSql + ') AND ' + actorGuard, payload, payload, ...clash, ...actorBindings(account)),
    boatsAudit(db, account, 'dispatch.boat', ids, items.length),
  ]);
  requireValue(written[0].meta.changes === items.length, 409, msg('dispatch.someone_just_changed_boat_session_reload'));
  return saved.map(({ row, details, seats, warnings, unlinked }) => ({ id: row.id, version: row.version + 1, warnings, unlinked, weights: weightSummary(seats, details.helmWeight) }));
}

// 多艘船寫入時，全部船次與場次都還是讀取時的版本才成立。
const boatVersionsMatch = `NOT EXISTS (SELECT 1 FROM json_each(?) e2 LEFT JOIN dispatch_boats c ON c.id=json_extract(e2.value,'$.id') AND c.version=json_extract(e2.value,'$.version')
  LEFT JOIN dispatch_practices cp ON cp.id=c.practice_id AND cp.id=json_extract(e2.value,'$.practice_id') AND cp.version=json_extract(e2.value,'$.practice_version') WHERE cp.id IS NULL)`;
const boatsAudit = (db, account, action, ids, expected) => sql(db, 'INSERT INTO audit_log(actor,occurred_at,action,target) SELECT ?,?,?,value FROM json_each(?) WHERE changes()=?',
  account.username, timestamp(), action, ids, expected);

// 草稿與快照的業務內容是否相同；不含版本、配重等推導值。舊快照缺少的欄位視為空值。
function publicationContent({ boat, practice }) {
  const list = (item, keys) => keys.map(key => item[key] ?? '');
  return JSON.stringify([list(practice, ['date', 'venue', 'starts', 'ends', 'notes']), list(boat, ['name', 'rows', 'kind', 'training', 'coach', 'coachId', 'gatherAt', 'warmupAt', 'warmup', 'helm', 'helmId', 'helmWeight', 'helmPreference', 'notes']),
    boat.seats.map(seat => [...list(seat, ['side', 'row', 'name', 'memberId', 'weight', 'preference', 'notes']), Boolean(seat.other)]).sort()]);
}

// 公布與取消公布。每筆獨立檢查並回報錯誤；通過檢查的船次在同一交易一起公布，跨船調整不會只更新其中一艘。
// 內容與目前公布相同時不產生新快照也不通知。visible 省略為 true；false 只保存快照，同船隊員也看不到（保留給既有 MCP 呼叫）。
async function publishBoats(env, items, account) {
  const db = env.DB;
  requireValue(Array.isArray(items) && items.length >= 1 && items.length <= 40 && items.every(item => item && typeof item === 'object'), 400, msg('dispatch.can_publish_1_40_boats_at'));
  requireValue(new Set(items.map(item => item.id)).size === items.length, 400, msg('dispatch.same_boat_cant_appear_twice_in'));
  const results = items.map((item, index) => ({ index, id: item.id }));
  const { results: found } = await sql(db, `SELECT b.*,p.date,p.venue,p.starts,p.ends,p.notes AS practice_notes,p.version AS practice_version,pub.visible AS public_visible,pub.data AS public_data,
    EXISTS (SELECT 1 FROM practice_days d WHERE d.practice_date=p.date AND d.status='cancelled') AS cancelled
    FROM dispatch_boats b JOIN dispatch_practices p ON p.id=b.practice_id LEFT JOIN dispatch_publications pub ON pub.id=b.snapshot_id WHERE b.id IN (SELECT value FROM json_each(?))`, JSON.stringify(items.map(item => item.id ?? ''))).all();
  const rows = new Map(found.map(row => [row.id, row]));
  const changes = [];
  const attempt = async (index, run) => {
    try { return await run(); }
    catch (error) {
      if (!(error instanceof RequestError)) throw error;
      Object.assign(results[index], { status: error.status, error: error.text });
      return null;
    }
  };
  let group = [];
  const removals = [];
  for (const [index, item] of items.entries()) await attempt(index, async () => {
    const row = rows.get(item.id);
    requireValue(row, 404, msg('dispatch.boat_not_found'));
    const label = '「' + JSON.parse(row.details).name + '」';
    requireValue(item.version === row.version && item.practiceVersion === row.practice_version, 409, msg('dispatch.label_draft_session_has_changed_refresh', { label }));
    const wanted = notifyWanted(item);
    const before = row.public_visible ? readPublication(row.public_data) : null;
    if (item.unpublish === true) {
      removals.push({ index, row, before: wanted ? before : null });
      return;
    }
    requireValue(item.visible === undefined || typeof item.visible === 'boolean', 400, msg('dispatch.invalid_publish_setting'));
    const visible = item.visible !== false;
    requireValue(!visible || !row.cancelled, 409, msg('dispatch.label_days_practice_cancelled_so_cant', { label }));
    const after = { boat: parseBoat(row), practice: { id: row.practice_id, date: row.date, venue: row.venue, starts: row.starts, ends: row.ends, notes: row.practice_notes } };
    const same = row.snapshot_id && Boolean(row.public_visible) === visible && publicationContent(readPublication(row.public_data)) === publicationContent(after);
    group.push({ index, row, label, before, after, visible, wanted, same, occupants: visible ? boatOccupants(after.boat, after.practice).map(person => ({ ...person, owner: row.id })) : [] });
  });
  // 取消公布每筆獨立成立，但同一次送出，查詢次數不隨船數增加。
  if (removals.length) {
    const written = await db.batch(removals.flatMap(({ row }) => [
      sql(db, 'UPDATE dispatch_boats SET snapshot_id=NULL,version=version+1 WHERE id=? AND version=? AND snapshot_id IS NOT NULL AND ' + actorGuard, row.id, row.version, ...actorBindings(account)),
      auditAfterWrite(db, account, ['dispatch.unpublish'], row.id)]));
    for (const [position, { index, before }] of removals.entries()) {
      if (written[position * 2].meta.changes !== 1) Object.assign(results[index], { status: 409, error: msg('common.data_has_changed_refresh_try_again') });
      else if (before) changes.push({ before, after: null });
    }
  }
  // 有人還在其他已公布的重疊船次時不能公布，否則他會同時看到兩艘。剔除有問題的船後重新檢查，直到穩定。
  for (let checked = false; !checked && group.length;) {
    checked = true;
    const { results: clashes } = await sql(db, publishedClashSql, JSON.stringify(group.flatMap(item => item.occupants)), JSON.stringify(group.map(item => item.row.id))).all();
    for (const item of group) {
      const other = group.find(right => right !== item && boatClash(item.occupants, right.occupants));
      const clash = clashes.find(row => row.owner === item.row.id);
      const message = other ? msg('dispatch.label_other_share_someone_at_overlapping', { label: item.label, other: other.after.boat.name }) : clash && msg('dispatch.clash_boat_still_published_publish_both', { clash: clashText(clash) });
      if (message) { Object.assign(results[item.index], { status: 409, error: message }); item.rejected = true; }
    }
    if (group.some(item => item.rejected)) { group = group.filter(item => !item.rejected); checked = false; }
  }
  for (const item of group) if (item.same) Object.assign(results[item.index], { snapshotId: item.row.snapshot_id, unchanged: true });
  const fresh = group.filter(item => !item.same).map(item => ({ ...item, snapshotId: crypto.randomUUID() }));
  if (fresh.length) {
    const ids = JSON.stringify(fresh.map(item => item.row.id));
    const payload = JSON.stringify(fresh.map(({ row, snapshotId, visible, after }) => ({ id: row.id, version: row.version, practice_id: row.practice_id, practice_version: row.practice_version, snapshot: snapshotId, visible: Number(visible), data: JSON.stringify(after) })));
    const written = await db.batch([
      sql(db, "UPDATE dispatch_boats SET snapshot_id=json_extract(e.value,'$.snapshot'),version=dispatch_boats.version+1 FROM json_each(?) e WHERE dispatch_boats.id=json_extract(e.value,'$.id') " +
        'AND ' + boatVersionsMatch + ' AND NOT EXISTS (' + publishedClashSql + ') AND ' + actorGuard, payload, payload, JSON.stringify(fresh.flatMap(item => item.occupants)), JSON.stringify(group.map(item => item.row.id)), ...actorBindings(account)),
      sql(db, "INSERT INTO dispatch_publications(id,boat_id,created_at,visible,data) SELECT json_extract(value,'$.snapshot'),json_extract(value,'$.id'),?,json_extract(value,'$.visible'),json_extract(value,'$.data') FROM json_each(?) WHERE changes()=?", timestamp(), payload, fresh.length),
      boatsAudit(db, account, 'dispatch.publish', ids, fresh.length),
    ]);
    const done = written[0].meta.changes === fresh.length;
    for (const item of fresh) {
      Object.assign(results[item.index], done ? { snapshotId: item.snapshotId } : { status: 409, error: msg('dispatch.label_session_has_changed_refresh_before', { label: item.label }) });
      if (done && item.wanted && (item.before || item.visible)) changes.push({ before: item.before, after: item.visible ? item.after : null });
    }
  }
  if (changes.length) await notifyBoatChanges(env, changes);
  return results;
}

function dispatchQueries(db) {
  return [
    sql(db, 'SELECT ' + dispatchMemberColumns + ' FROM dispatch_members ORDER BY active DESC, nickname, name'),
    sql(db, 'SELECT * FROM dispatch_practices ORDER BY date DESC, starts DESC'),
    sql(db, 'SELECT b.*, p.visible AS public_visible, p.data AS public_data FROM dispatch_boats b LEFT JOIN dispatch_publications p ON p.id=b.snapshot_id ORDER BY name_key'),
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

// 真實姓名屬賽務資料：只有排船權限時，有暱稱的隊員不回傳姓名（伺服器端仍以姓名比對匯入資料）。
function dispatchMemberView(member, account) {
  return can(account, 'member_management', 'race') || !member.nickname ? member : { ...member, name: '' };
}

// 後台船次：changed 為草稿或場次與目前公布的內容不同；links 為尚未對應且主檔有同名者的建議，只供幹部確認。
function adminBoatRows(boats, practices, members) {
  const days = new Map(practices.map(practice => [practice.id, practice]));
  return boats.map(row => {
    const boat = parseBoat(row);
    const people = [...boat.seats.map(seat => [seat.side + seat.row, seat.name, seat.memberId]), ['coach', boat.coach, boat.coachId], ['helm', boat.helm, boat.helmId]];
    return { ...boat, visible: Boolean(row.public_visible), changed: Boolean(row.snapshot_id) && publicationContent(JSON.parse(row.public_data)) !== publicationContent({ boat, practice: days.get(boat.practiceId) }),
      links: people.filter(([, name, id]) => name && !id).map(([slot, name]) => ({ slot, name, candidates: linkCandidates(name, members) })).filter(item => item.candidates.length) };
  });
}

async function dispatchState(db, env, account) {
  const [members, practices, boats, cancelled] = await db.batch([...dispatchQueries(db), sql(db, "SELECT practice_date FROM practice_days WHERE status='cancelled'")]);
  const sources = await sheetSources(db);
  const googleConfigured = Boolean(env.GOOGLE_SHEETS_SERVICE_ACCOUNT);
  const dates = new Set(cancelled.results.map(row => row.practice_date));
  return { members: members.results.map(member => dispatchMemberView(member, account)),
    practices: practices.results.map(practice => ({ ...practice, cancelled: dates.has(practice.date) })), boats: adminBoatRows(boats.results, practices.results, members.results),
    googleConfigured, googleReady: Boolean(sources.length && googleConfigured),
    sheetSources: sources.map(({ key, label }) => ({ key, label: label || msg('dispatch.default_spreadsheet') })),
    sheet: account.role === 'super' ? sources.find(({ key }) => key === sheetDefaultKey) ?? null : null,
    sheetSettings: account.role === 'super' ? sources : undefined };
}

// 排船板的隊員名單：沿用 training 的 practiceCandidates()；當日沒有練習日時意願一律視為未填寫。
async function dispatchCandidates(db, date, account) {
  requireValue(dateOk(date ?? ''), 400, msg('dispatch.invalid_date'));
  const day = await sql(db, 'SELECT id,status,venue FROM practice_days WHERE practice_date=?', date).first();
  const tagged = await memberTagMap(db);
  return { date, day: day ?? null, tags: tagged.tags, members: (await practiceCandidates(db, day?.id ?? '')).map(({ registered, exception_expires_at, version, ...member }) => ({ ...dispatchMemberView(member, account), tags: tagged.members.get(member.member_id) ?? [] })) };
}

async function dispatchApi(request, env, url, account) {
  const db = env.DB;
  const action = url.pathname.substring('/api/admin/dispatch/'.length);
  if (request.method === 'GET') {
    requirePermission(account, 'dispatch');
    if (action === 'state') return json(await dispatchState(db, env, account));
    if (action === 'candidates') return json(await dispatchCandidates(db, url.searchParams.get('date'), account));
    if (action === 'export') {
      const results = await db.batch([...dispatchQueries(db), publicationQuery(db)]);
      const { members, ...rows } = dispatchExportRows(...results.map(result => result.results));
      return json({ schema: 1, members: members.map(member => dispatchMemberView(member, account)), ...rows });
    }
    throw new RequestError(404, msg('dispatch.lineup_feature_wasnt_found'));
  }
  requireValue(request.method === 'POST', 405, msg('common.action_isnt_available_here'));
  return dispatchWrite(env, action, await bodyOf(request, 350000), account);
}

// 新增隊員全體幹部都可以（阿水 2026/12/28）：偶爾來、不想註冊的人也要能排船、報活動與收費。
// 修改既有主檔屬 member_management；只有排船權限時，僅能改排船所需的三個欄位。
const newMemberKeys = ['name', 'nickname', 'weight', 'preference', 'line_contact_id', 'instagram_account'];
const dispatchMemberKeys = ['nickname', 'weight', 'preference'];
async function memberWrite(db, body, account) {
  if (can(account, 'member_management')) {
    requireValue(!body.notes || can(account, 'race'), 403, msg('dispatch.race_notes_need_race_management_permission'));
    const { notes, ...member } = body;
    return saveMember(db, can(account, 'race') ? body : member, account);
  }
  if (!body.id) {
    requireStaff(account);
    requireValue(Object.keys(body).every(key => newMemberKeys.includes(key)), 403, msg('dispatch.new_member_basic_only'));
    return saveMember(db, { ...body, active: true }, account);
  }
  requirePermission(account, 'member_management', 'dispatch');
  requireValue(Object.keys(body).every(key => ['id', 'version', ...dispatchMemberKeys].includes(key)), 403, msg('dispatch.lineup_managers_can_only_change_existing'));
  const prior = await sql(db, 'SELECT name,nickname,weight,preference,active FROM dispatch_members WHERE id=?', body.id).first();
  requireValue(prior, 404, msg('dispatch.member_not_found'));
  return saveMember(db, { ...prior, ...body }, account);
}

// 草稿或任何發布快照（含歷史）提到的隊員不能刪除，以免紀錄失去對應。六個綁定都是隊員 id。
const mentions = (details, seats) => `json_extract(${details[0]},'${details[1]}.coachId')=? OR json_extract(${details[0]},'${details[1]}.helmId')=? OR EXISTS (SELECT 1 FROM ${seats} s WHERE json_extract(s.value,'$.memberId')=?)`;
const memberUnassigned = `NOT EXISTS (SELECT 1 FROM dispatch_boats b WHERE ${mentions(['b.details', '$'], 'json_each(b.seats)')})
  AND NOT EXISTS (SELECT 1 FROM dispatch_publications p WHERE ${mentions(['p.data', '$.boat'], "json_each(p.data,'$.boat.seats')")})`;

async function dispatchWrite(env, action, body, account) {
  const db = env.DB;
  if (action === 'member') return json({ id: await memberWrite(db, body, account) });
  requirePermission(account, action === 'members/import' || action === 'delete' && body.type === 'member' ? 'member_management' : 'dispatch');
  if (['sheet', 'sheet/test'].includes(action)) requireValue(account.role === 'super', 403, msg('dispatch.only_super_admins_can_change_settings'));
  if (action === 'sheet') {
    const source = validatedSheetSource(body);
    const key = await sheetStorageKey(db, body.key, source);
    await commitChange(db, sql(db, 'INSERT INTO site_settings(key,value) SELECT ?,? WHERE ' + actorGuard +
      ' ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, JSON.stringify(source), ...actorBindings(account)), account, ['dispatch.sheet'], key);
    return json({ ok: true, key });
  }
  if (action === 'sheet/test') {
    const { matrices } = await readDispatchSheet(db, env, null, validatedSheetSource(body));
    return json({ sheets: [...new Set(matrices.map(matrix => matrix.title))], rows: matrices.reduce((sum, matrix) => sum + matrix.cells.length, 0) });
  }
  if (action === 'sheet/read') return json(await readDispatchSheet(db, env, body.key));
  if (action === 'practice') return json({ id: await savePractice(db, body, account) });
  if (action === 'delete') {
    const tables = { member: 'dispatch_members', practice: 'dispatch_practices', boat: 'dispatch_boats' };
    const table = Object.hasOwn(tables, body.type) && tables[body.type];
    requireValue(table && typeof body.id === 'string', 400, msg('dispatch.specify_valid_item'));
    const conditional = body.type === 'boat' ? ' AND snapshot_id IS NULL' : body.type === 'practice'
      ? ' AND NOT EXISTS (SELECT 1 FROM dispatch_boats WHERE practice_id=?)'
      : ' AND NOT EXISTS (SELECT 1 FROM accounts WHERE member_id=?) AND NOT EXISTS (SELECT 1 FROM practice_intentions WHERE member_id=?) AND NOT EXISTS (SELECT 1 FROM activity_registrations WHERE member_id=?) AND NOT EXISTS (SELECT 1 FROM practice_attendance WHERE member_id=?) AND NOT EXISTS (SELECT 1 FROM fee_entry_changes WHERE member_id=?) AND ' + memberUnassigned;
    const extra = { boat: [], practice: [body.id], member: Array(11).fill(body.id) }[body.type];
    await commitChange(db, sql(db, 'DELETE FROM ' + table + ' WHERE id=? AND version=? AND ' + actorGuard + conditional,
      body.id, body.version ?? 0, ...actorBindings(account), ...extra), account, ['dispatch.delete'], body.id,
      body.type === 'member' ? msg('dispatch.members_with_login_account_with_practice')
        : msg('dispatch.unpublish_remove_sessions_boats_first_if'));
    return json({ ok: true });
  }
  if (action === 'boat' || action === 'boats' || action === 'import' || action === 'members/import') {
    const metered = meteredDb(db);
    const members = (await sql(metered, 'SELECT ' + dispatchMemberColumns + ' FROM dispatch_members').all()).results;
    if (action === 'boat') return json(await saveBoat(db, body, account, members));
    if (action === 'boats') return json({ results: await saveBoats(db, body.items, account, members) });
    requireValue(Array.isArray(body.items) && body.items.length >= 1 && body.items.length <= 80, 400, msg('dispatch.can_save_1_80_entries_at'));
    const results = [];
    for (const [index, item] of body.items.entries()) {
      // 每艘船最多 6 個查詢、每位隊員 3 個。
      if (!metered.hasRoom(action === 'import' ? 6 : 3)) { results.push(unprocessed(index)); continue; }
      try {
        requireValue(item && typeof item === 'object', 400, msg('dispatch.invalid_data_format'));
        if (action === 'import') {
          if (isMcpActor(account) && item.update === true) {
            requireValue(item.id && Number.isInteger(item.version), 409, msg('dispatch.updating_by_import_needs_boats_id'));
          }
          results.push({ index, ...await saveBoat(metered, item, account, members, true) });
        }
        else {
          const data = item.id ? null : memberData(item);
          const aliases = data ? memberAliases(data) : [];
          const matches = members.filter(member => memberAliases(member).some(alias => aliases.includes(alias)));
          if (!item.id && (matches.length > 1 || (isMcpActor(account) && matches.length))) {
            results.push({ index, status: 409, error: msg('dispatch.matching_record_already_exists_specify_its'),
              candidates: matches.map(({ id, name, nickname, version, active }) => ({ id, name, nickname, version, active })) });
            continue;
          }
          requireValue(item.id || matches.length === 0 || item.update === true, 409, msg('dispatch.matching_member_already_exists_tick_update'));
          const prior = item.id ? members.find(member => member.id === item.id) : matches[0];
          requireValue(!item.id || prior, 404, msg('dispatch.specified_member_record_wasnt_found'));
          // 貼上名單更新既有隊員時，空白儲存格代表沒有要改，不清空原本的資料。
          const given = prior && !item.id ? Object.fromEntries(Object.entries(item).filter(([, value]) => value !== undefined && value !== '')) : item;
          const next = { ...prior, ...given, id: prior?.id, version: item.version ?? prior?.version };
          if (given.notes === undefined) delete next.notes;
          const id = await memberWrite(metered, next, account);
          if (prior) Object.assign(prior, memberData(next), { version: prior.version + 1 });
          else members.push({ ...data, id, version: 1 });
          results.push({ index, id });
        }
      } catch (error) {
        if (!(error instanceof RequestError)) throw error;
        results.push({ index, status: error.status, error: error.text });
      }
    }
    return json({ results });
  }
  if (action === 'publish') return json({ results: await publishBoats(env, Array.isArray(body.items) ? body.items : [body], account) });
  throw new RequestError(404, msg('dispatch.lineup_feature_wasnt_found'));
}

