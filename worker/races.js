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

const raceFieldTypes = ['text', 'textarea', 'number', 'date', 'select', 'checkbox'];
const raceFieldColumns = 'id,race_id,label,field_type,required,options,sort_order,version,created_at,updated_at';

function validatedRaceField(body) {
  const label = requiredText(body.label, 80, '欄位名稱');
  requireValue(raceFieldTypes.includes(body.field_type), 400, '請選擇有效欄位類型。');
  requireValue(body.required === undefined || typeof body.required === 'boolean' || [0, 1].includes(body.required),
    400, '必填設定有誤。');
  let options = null;
  if (body.field_type === 'select') {
    const raw = Array.isArray(body.options) ? body.options
      : typeof body.options === 'string' ? body.options.split(/\r?\n/) : [];
    const cleaned = raw.map(value => typeof value === 'string' ? value.trim() : '');
    requireValue(cleaned.length >= 1 && cleaned.length <= 50 && cleaned.every(value => value && value.length <= 80),
      400, '下拉選單須有 1–50 個選項，每項最多 80 字。');
    requireValue(new Set(cleaned.map(value => value.toLowerCase())).size === cleaned.length, 400, '下拉選項不可重複。');
    options = JSON.stringify(cleaned);
  } else {
    const raw = body.options;
    requireValue(raw === undefined || raw === null || raw === '' || (Array.isArray(raw) && raw.length === 0),
      400, '只有下拉選單可設定選項。');
  }
  let sortOrder = null;
  if (body.sort_order !== undefined && body.sort_order !== null && body.sort_order !== '') {
    sortOrder = Number(body.sort_order);
    requireValue(Number.isInteger(sortOrder) && sortOrder >= 0 && sortOrder <= 9999, 400, '排序須為 0–9999 的整數。');
  }
  return [label, body.field_type, body.required ? 1 : 0, options, sortOrder];
}

function raceFieldView(row) {
  return { ...row, required: Boolean(row.required), options: row.options ? JSON.parse(row.options) : [] };
}

async function draftRace(db, id) {
  const race = await sql(db, "SELECT " + raceFields + " FROM race_events WHERE id=? AND status='draft'", id).first();
  requireValue(race, 404, '找不到賽事草稿。');
  return race;
}

async function raceFieldApi(request, db, method, raceId, fieldId, account) {
  await draftRace(db, raceId);
  if (!fieldId && method === 'GET') {
    const rows = await sql(db, 'SELECT ' + raceFieldColumns +
      ' FROM race_fields WHERE race_id=? ORDER BY sort_order, created_at, id', raceId).all();
    return json({ fields: rows.results.map(raceFieldView) });
  }
  if (!fieldId && method === 'POST') {
    const values = validatedRaceField(await bodyOf(request));
    const duplicate = await sql(db, 'SELECT id FROM race_fields WHERE race_id=? AND lower(trim(label))=lower(?)',
      raceId, values[0]).first();
    requireValue(!duplicate, 400, '同一賽事已有相同名稱的欄位。');
    if (values[4] === null) {
      const last = await sql(db, 'SELECT COALESCE(MAX(sort_order), -10) AS value FROM race_fields WHERE race_id=?', raceId).first();
      values[4] = Math.min(9999, Number(last.value) + 10);
    }
    const newId = crypto.randomUUID();
    const now = timestamp();
    await commitChange(db, sql(db,
      'INSERT INTO race_fields (id,race_id,label,field_type,required,options,sort_order,created_at,updated_at) ' +
      "SELECT ?,?,?,?,?,?,?,?,? WHERE " + actorGuard + " AND EXISTS (SELECT 1 FROM race_events WHERE id=? AND status='draft')",
      newId, raceId, ...values, now, now, ...actorBindings(account), raceId),
      account, ['race_field.created'], raceId);
    return json({ id: newId, version: 1 }, 201);
  }
  if (fieldId && ['PATCH', 'DELETE'].includes(method)) {
    const body = await bodyOf(request);
    const prior = await sql(db, 'SELECT ' + raceFieldColumns + ' FROM race_fields WHERE id=? AND race_id=?',
      fieldId, raceId).first();
    requireValue(prior, 404, '找不到賽事欄位。');
    requireValue(body.version === prior.version, 409, '賽事欄位已修改，請重新整理後重試。');
    if (method === 'DELETE') {
      await commitChange(db, sql(db,
        'DELETE FROM race_fields WHERE id=? AND race_id=? AND version=? AND ' + actorGuard,
        fieldId, raceId, prior.version, ...actorBindings(account)),
        account, ['race_field.deleted'], raceId);
      return json({ ok: true });
    }
    const merged = { ...prior, required: Boolean(prior.required),
      options: prior.options ? JSON.parse(prior.options) : [], ...body };
    const values = validatedRaceField(merged);
    if (values[4] === null) values[4] = prior.sort_order;
    const duplicate = await sql(db,
      'SELECT id FROM race_fields WHERE race_id=? AND id<>? AND lower(trim(label))=lower(?)',
      raceId, fieldId, values[0]).first();
    requireValue(!duplicate, 400, '同一賽事已有相同名稱的欄位。');
    await commitChange(db, sql(db,
      'UPDATE race_fields SET label=?,field_type=?,required=?,options=?,sort_order=?,updated_at=?,version=version+1 ' +
      'WHERE id=? AND race_id=? AND version=? AND ' + actorGuard,
      ...values, timestamp(), fieldId, raceId, prior.version, ...actorBindings(account)),
      account, ['race_field.updated'], raceId);
    return json({ ok: true, version: prior.version + 1 });
  }
  throw new RequestError(405, '此操作不適用。');
}

const raceInterestStatuses = ['interested', 'not_interested', 'undecided'];
const raceProcessingStatuses = ['pending', 'confirmed', 'rejected'];
const raceEntryColumns = 'e.id,e.race_id,e.member_id,e.interest_status,e.processing_status,' +
  'e.responded_at,e.confirmed_at,e.version,e.created_at,e.updated_at,m.name AS member_name,m.nickname AS member_nickname,m.active AS member_active';

async function raceEntryApi(request, db, method, raceId, entryId, account) {
  await draftRace(db, raceId);
  if (!entryId && method === 'GET') {
    const rows = await sql(db, 'SELECT ' + raceEntryColumns +
      ' FROM race_entries e JOIN dispatch_members m ON m.id=e.member_id WHERE e.race_id=?' +
      ' ORDER BY m.active DESC, m.nickname, m.name, e.id', raceId).all();
    const members = await sql(db,
      'SELECT id,name,nickname,active FROM dispatch_members ORDER BY active DESC, nickname, name, id').all();
    return json({ entries: rows.results.map(row => ({ ...row, member_active: Boolean(row.member_active) })),
      members: members.results.map(row => ({ ...row, active: Boolean(row.active) })) });
  }
  if (!entryId && method === 'POST') {
    const body = await bodyOf(request);
    requireValue(typeof body.member_id === 'string' && body.member_id.trim(), 400, '請選擇隊員。');
    requireValue(raceInterestStatuses.includes(body.interest_status), 400, '請選擇有效意願狀態。');
    const member = await sql(db, 'SELECT id FROM dispatch_members WHERE id=?', body.member_id).first();
    requireValue(member, 400, '找不到這位隊員。');
    const prior = await sql(db, 'SELECT id,version FROM race_entries WHERE race_id=? AND member_id=?',
      raceId, body.member_id).first();
    const now = timestamp();
    if (prior) {
      await commitChange(db, sql(db,
        'UPDATE race_entries SET interest_status=?,responded_at=?,updated_at=?,version=version+1 ' +
        'WHERE id=? AND race_id=? AND version=? AND ' + actorGuard +
        " AND EXISTS (SELECT 1 FROM race_events WHERE id=? AND status='draft')",
        body.interest_status, now, now, prior.id, raceId, prior.version, ...actorBindings(account), raceId),
        account, ['race_entry.updated'], raceId);
      return json({ id: prior.id, version: prior.version + 1, created: false });
    }
    const newId = crypto.randomUUID();
    await commitChange(db, sql(db,
      'INSERT INTO race_entries (id,race_id,member_id,interest_status,responded_at,created_at,updated_at) ' +
      'SELECT ?,?,?,?,?,?,? WHERE ' + actorGuard +
      " AND EXISTS (SELECT 1 FROM race_events WHERE id=? AND status='draft')" +
      ' AND EXISTS (SELECT 1 FROM dispatch_members WHERE id=?)',
      newId, raceId, body.member_id, body.interest_status, now, now, now,
      ...actorBindings(account), raceId, body.member_id),
      account, ['race_entry.created'], raceId);
    return json({ id: newId, version: 1, created: true }, 201);
  }
  if (entryId && method === 'PATCH') {
    const body = await bodyOf(request);
    requireValue(raceProcessingStatuses.includes(body.processing_status), 400, '請選擇有效處理狀態。');
    const prior = await sql(db, 'SELECT id,version,processing_status FROM race_entries WHERE id=? AND race_id=?',
      entryId, raceId).first();
    requireValue(prior, 404, '找不到意願紀錄。');
    requireValue(body.version === prior.version, 409, '意願紀錄已修改，請重新整理後重試。');
    const now = timestamp();
    await commitChange(db, sql(db,
      'UPDATE race_entries SET processing_status=?,confirmed_at=?,updated_at=?,version=version+1 ' +
      'WHERE id=? AND race_id=? AND version=? AND ' + actorGuard,
      body.processing_status, body.processing_status === 'confirmed' ? now : null, now,
      entryId, raceId, prior.version, ...actorBindings(account)),
      account, ['race_entry.processed'], raceId);
    return json({ ok: true, version: prior.version + 1 });
  }
  throw new RequestError(405, '此操作不適用。');
}


async function raceApi(request, db, method, id, account, child) {
  requireValue(account.role === 'super', 403, '僅超級管理員可管理賽事草稿。');
  if (child?.type === 'fields') return raceFieldApi(request, db, method, id, child.id, account);
  if (child?.type === 'entries') return raceEntryApi(request, db, method, id, child.id, account);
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

// Stage 4: permanent member profiles, registered once by staff.
// Members do not get accounts; LINE Login is a later, separate evaluation.
function optionalProfileText(value, max, label) {
  if (value === undefined || value === null || value === '') return null;
  requireValue(typeof value === 'string' && value.trim().length <= max, 400, label + '最多 ' + max + ' 字。');
  return value.trim() || null;
}

function validatedMemberProfile(body) {
  const contact = optionalProfileText(body.contact, 200, '主要聯絡方式');
  const emergency = optionalProfileText(body.emergency_contact, 200, '緊急聯絡人');
  let birthday = null;
  if (body.birthday !== undefined && body.birthday !== null && body.birthday !== '') {
    requireValue(typeof body.birthday === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.birthday) &&
      Number.isFinite(Date.parse(body.birthday)) &&
      new Date(body.birthday + 'T00:00:00Z').toISOString().slice(0, 10) === body.birthday,
      400, '生日格式有誤。');
    requireValue(body.birthday <= new Date().toISOString().slice(0, 10), 400, '生日不可為未來日期。');
    birthday = body.birthday;
  }
  const noticeVersion = optionalProfileText(body.notice_version, 40, '告知版本');
  let noticeConfirmedAt = null;
  if (body.notice_confirmed_at !== undefined && body.notice_confirmed_at !== null && body.notice_confirmed_at !== '') {
    requireValue(typeof body.notice_confirmed_at === 'string' &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:?\d{2})?$/.test(body.notice_confirmed_at) &&
      Number.isFinite(Date.parse(body.notice_confirmed_at)), 400, '告知確認時間格式有誤。');
    noticeConfirmedAt = new Date(body.notice_confirmed_at).toISOString();
  }
  return [contact, emergency, birthday, noticeVersion, noticeConfirmedAt];
}

async function memberProfileApi(request, db, method, memberId, account) {
  requireValue(account.role === 'super', 403, '僅超級管理員可管理隊員資料。');
  if (!memberId && method === 'GET') {
    const rows = await sql(db,
      'SELECT m.id AS member_id,m.name,m.nickname,m.active,' +
      'p.contact,p.emergency_contact,p.birthday,p.notice_version,p.notice_confirmed_at,' +
      'p.version,p.created_at,p.updated_at ' +
      'FROM dispatch_members m LEFT JOIN member_profiles p ON p.member_id=m.id ' +
      'ORDER BY m.active DESC, m.nickname, m.name, m.id').all();
    return json({ members: rows.results.map(row => ({ ...row, active: Boolean(row.active),
      has_profile: row.version !== null, version: row.version ?? 0 })) });
  }
  if (memberId && method === 'PUT') {
    const body = await bodyOf(request);
    const values = validatedMemberProfile(body);
    const member = await sql(db, 'SELECT id FROM dispatch_members WHERE id=?', memberId).first();
    requireValue(member, 404, '找不到這位隊員。');
    const prior = await sql(db, 'SELECT version FROM member_profiles WHERE member_id=?', memberId).first();
    const now = timestamp();
    if (!prior) {
      requireValue(body.version === undefined || body.version === 0, 409, '隊員資料已修改，請重新整理後重試。');
      await commitChange(db, sql(db,
        'INSERT INTO member_profiles (member_id,contact,emergency_contact,birthday,notice_version,notice_confirmed_at,created_at,updated_at) ' +
        'SELECT ?,?,?,?,?,?,?,? WHERE ' + actorGuard +
        ' AND EXISTS (SELECT 1 FROM dispatch_members WHERE id=?)',
        memberId, ...values, now, now, ...actorBindings(account), memberId),
        account, ['member_profile.updated'], memberId);
      return json({ member_id: memberId, version: 1, created: true }, 201);
    }
    requireValue(body.version === prior.version, 409, '隊員資料已修改，請重新整理後重試。');
    await commitChange(db, sql(db,
      'UPDATE member_profiles SET contact=?,emergency_contact=?,birthday=?,notice_version=?,notice_confirmed_at=?,updated_at=?,version=version+1 ' +
      'WHERE member_id=? AND version=? AND ' + actorGuard,
      ...values, now, memberId, prior.version, ...actorBindings(account)),
      account, ['member_profile.updated'], memberId);
    return json({ member_id: memberId, version: prior.version + 1, created: false });
  }
  throw new RequestError(405, '此操作不適用。');
}
