// Deadlines are minute-precision Taiwan wall-clock values (YYYY-MM-DDTHH:mm).
// Drafts may leave deadlines unset until an external organizer announces them.
const raceFields = 'id,name,interest_deadline,supplement_deadline,official_deadline,status,submitted_at,submission_note,version,created_at,updated_at';
const raceDeadlineFields = [
  ['interest_deadline', '隊內報名截止'],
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
    '截止時間須依報名、補件、官方送件的順序設定。');
  return [name, ...deadlines];
}

const raceFieldTypes = ['text', 'textarea', 'number', 'date', 'select', 'checkbox'];
const raceFieldColumns = 'id,race_id,label,field_type,required,options,sort_order,profile_source,version,created_at,updated_at';
// emergency_contact is the legacy combined source (name + phone joined);
// new fields should use emergency_name / emergency_phone separately.
const raceProfileSources = ['name','nickname','contact','emergency_contact','emergency_name',
  'emergency_phone','birthday','weight','preference'];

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
  const source = body.profile_source === undefined || body.profile_source === null || body.profile_source === ''
    ? null : body.profile_source;
  requireValue(source === null || raceProfileSources.includes(source), 400, '永久資料帶入來源有誤。');
  return [label, body.field_type, body.required ? 1 : 0, options, sortOrder, source];
}

function raceFieldView(row) {
  return { ...row, required: Boolean(row.required), options: row.options ? JSON.parse(row.options) : [] };
}

async function draftRace(db, id) {
  const race = await sql(db, "SELECT " + raceFields + " FROM race_events WHERE id=? AND status='draft'", id).first();
  requireValue(race, 404, '找不到賽事草稿。');
  return race;
}

// Stage 7: super admins run every race; a general admin (race officer) only
// races they are assigned to in race_officers. Assignment itself, field
// definitions and permanent profiles stay super-only.
async function requireRaceAccess(db, raceId, account) {
  const race = await draftRace(db, raceId);
  if (account.role !== 'super') {
    requireValue(await sql(db,
      'SELECT 1 FROM race_officers WHERE race_id=? AND account_id=?', raceId, account.id).first(),
      403, '你未被指派這場賽事。');
  }
  return race;
}

async function raceOfficersOf(db, raceIds) {
  if (!raceIds.length) return new Map();
  const rows = await sql(db,
    'SELECT o.race_id,o.account_id,a.username,a.position FROM race_officers o ' +
    'JOIN accounts a ON a.id=o.account_id WHERE o.race_id IN (' +
    raceIds.map(() => '?').join(',') + ') ORDER BY a.username', ...raceIds).all();
  const byRace = new Map(raceIds.map(id => [id, []]));
  for (const row of rows.results) byRace.get(row.race_id)?.push(
    { account_id: row.account_id, username: row.username, position: row.position });
  return byRace;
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
      'INSERT INTO race_fields (id,race_id,label,field_type,required,options,sort_order,profile_source,created_at,updated_at) ' +
      "SELECT ?,?,?,?,?,?,?,?,?,? WHERE " + actorGuard + " AND EXISTS (SELECT 1 FROM race_events WHERE id=? AND status='draft')",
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
      'UPDATE race_fields SET label=?,field_type=?,required=?,options=?,sort_order=?,profile_source=?,updated_at=?,version=version+1 ' +
      'WHERE id=? AND race_id=? AND version=? AND ' + actorGuard,
      ...values, timestamp(), fieldId, raceId, prior.version, ...actorBindings(account)),
      account, ['race_field.updated'], raceId);
    return json({ ok: true, version: prior.version + 1 });
  }
  throw new RequestError(405, '此操作不適用。');
}

const raceInterestStatuses = ['interested', 'not_interested', 'undecided'];
const raceProcessingStatuses = ['pending', 'confirmed', 'rejected'];
// Staff enroll members (stage 3 revised 2026-12-19): no member interest form,
// so members cannot over- or under-register by mistake. interest_status is
// kept for compatibility and set to 'interested' on enrollment.
const raceEntryColumns = 'e.id,e.race_id,e.member_id,e.interest_status,e.processing_status,' +
  'e.responded_at,e.confirmed_at,e.version,e.created_at,e.updated_at,m.name AS member_name,' +
  'm.nickname AS member_nickname,m.active AS member_active,m.weight AS member_weight,' +
  'm.preference AS member_preference,p.contact AS profile_contact,' +
  'p.emergency_contact AS profile_emergency_contact,' +
  'p.emergency_contact_name AS profile_emergency_name,' +
  'p.emergency_contact_phone AS profile_emergency_phone,p.birthday AS profile_birthday,' +
  'p.updated_at AS profile_updated_at';

function profileSourceValue(entry, source) {
  // Legacy combined source: name and phone joined, falling back to the
  // pre-split text when neither split column was filled in.
  const emergencyCombined = [entry.profile_emergency_name, entry.profile_emergency_phone]
    .filter(value => value !== null && value !== undefined && value !== '').join(' ')
    || entry.profile_emergency_contact;
  const value = { name: entry.member_name, nickname: entry.member_nickname,
    contact: entry.profile_contact, emergency_contact: emergencyCombined,
    emergency_name: entry.profile_emergency_name,
    emergency_phone: entry.profile_emergency_phone,
    birthday: entry.profile_birthday, weight: entry.member_weight,
    preference: entry.member_preference }[source];
  return value === null || value === undefined || value === '' ? null : String(value);
}

function validatedFieldValue(field, raw) {
  if (raw === undefined || raw === null || raw === '' || raw === false) return null;
  const label = field.label;
  if (field.field_type === 'checkbox') {
    requireValue(raw === true || raw === '1' || raw === 'true' || raw === 'on', 400, label + '勾選值有誤。');
    return '1';
  }
  requireValue(typeof raw === 'string' || typeof raw === 'number', 400, label + '格式有誤。');
  const value = String(raw).trim();
  if (!value) return null;
  if (field.field_type === 'number') {
    requireValue(Number.isFinite(Number(value)), 400, label + '須為數字。');
  } else if (field.field_type === 'date') {
    requireValue(/^\d{4}-\d{2}-\d{2}$/.test(value) &&
      new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value, 400, label + '日期格式有誤。');
  } else if (field.field_type === 'select') {
    const options = field.options ? JSON.parse(field.options) : [];
    requireValue(options.includes(value), 400, label + '請選擇有效選項。');
  }
  requireValue(value.length <= (field.field_type === 'textarea' ? 5000 : 1000), 400, label + '內容過長。');
  return value;
}

async function raceFieldsOf(db, raceId) {
  const rows = await sql(db, 'SELECT ' + raceFieldColumns +
    ' FROM race_fields WHERE race_id=? ORDER BY sort_order, created_at, id', raceId).all();
  // Race-level notes were removed 2026-12-20; hide legacy note fields.
  return rows.results.filter(field => !(field.label === '備註' && !field.profile_source));
}

// Missing = required field with neither a supplement value nor a carried-in
// permanent-profile value. Computed on read, never stored.
function entryFieldState(entry, fields, values) {
  const byField = new Map(values.map(row => [row.field_id, row]));
  const states = fields.map(field => {
    const stored = byField.get(field.id);
    const carried = field.profile_source ? profileSourceValue(entry, field.profile_source) : null;
    return { field_id: field.id, label: field.label, field_type: field.field_type,
      required: Boolean(field.required), options: field.options ? JSON.parse(field.options) : [],
      profile_source: field.profile_source,
      value: stored?.value ?? carried, source: stored ? 'supplement' : carried ? 'profile' : null,
      checked_at: stored?.checked_at ?? null, version: stored?.version ?? 0,
      missing: Boolean(field.required) && !stored && !carried };
  });
  return { fields: states, missing: states.filter(state => state.missing).map(state => state.label) };
}

async function upsertFieldValues(db, entry, fields, input, checked, account, raceId) {
  const byId = new Map(fields.map(field => [field.id, field]));
  const writes = [];
  const now = timestamp();
  for (const [fieldId, raw] of Object.entries(input)) {
    const field = byId.get(fieldId);
    requireValue(field, 400, '欄位不存在。');
    const value = validatedFieldValue(field, raw);
    const carried = field.profile_source ? profileSourceValue(entry, field.profile_source) : null;
    if (value === null || value === carried) {
      writes.push(sql(db, 'DELETE FROM race_field_values WHERE entry_id=? AND field_id=?', entry.id, fieldId));
    } else {
      writes.push(sql(db,
        'INSERT INTO race_field_values (id,entry_id,field_id,value,checked_at,created_at,updated_at) ' +
        'VALUES (?,?,?,?,?,?,?) ON CONFLICT(entry_id,field_id) DO UPDATE SET value=excluded.value,' +
        'checked_at=excluded.checked_at,updated_at=excluded.updated_at,version=race_field_values.version+1',
        crypto.randomUUID(), entry.id, fieldId, value, checked ? now : null, now, now));
    }
  }
  requireValue(writes.length, 400, '沒有要儲存的補件值。');
  // Audit records the action only, never supplement values.
  await db.batch([...writes, auditAfterWrite(db, account, ['race_field_value.updated'], raceId)]);
}

async function raceEntryApi(request, db, method, raceId, entryId, account, sub) {
  await draftRace(db, raceId);
  if (!entryId && method === 'GET') {
    const fields = await raceFieldsOf(db, raceId);
    const rows = await sql(db, 'SELECT ' + raceEntryColumns +
      ' FROM race_entries e JOIN dispatch_members m ON m.id=e.member_id ' +
      'LEFT JOIN member_profiles p ON p.member_id=e.member_id WHERE e.race_id=?' +
      ' ORDER BY m.active DESC, m.nickname, m.name, e.id', raceId).all();
    const values = await sql(db,
      'SELECT v.entry_id,v.field_id,v.value,v.checked_at,v.version FROM race_field_values v ' +
      'JOIN race_entries e ON e.id=v.entry_id WHERE e.race_id=?', raceId).all();
    const attachments = await sql(db,
      'SELECT a.id,a.entry_id,e.member_id,a.field_id,a.filename,a.content_type,a.size,a.uploaded_by,a.created_at ' +
      'FROM race_attachments a JOIN race_entries e ON e.id=a.entry_id ' +
      "WHERE a.status='active' ORDER BY a.created_at, a.id").all();
    const members = await sql(db,
      'SELECT id,serial_no,name,nickname,active FROM dispatch_members ORDER BY active DESC, nickname, name, id').all();
    const enrolled = new Set(rows.results.map(row => row.member_id));
    return json({
      entries: rows.results.map(row => ({ ...row, member_active: Boolean(row.member_active),
        profile: { contact: row.profile_contact,
          emergency_contact_name: row.profile_emergency_name,
          emergency_contact_phone: row.profile_emergency_phone,
          birthday: row.profile_birthday, updated_at: row.profile_updated_at },
        attachments: attachments.results.filter(item => item.member_id === row.member_id),
        ...entryFieldState(row, fields, values.results.filter(value => value.entry_id === row.id)) })),
      members: members.results.map(row => ({ ...row, active: Boolean(row.active),
        enrolled: enrolled.has(row.id) })),
      fields: fields.map(raceFieldView) });
  }
  if (!entryId && method === 'POST') {
    const body = await bodyOf(request);
    // Bulk checkbox sync from the roster, or single enrollment.
    const ids = Array.isArray(body.member_ids) ? body.member_ids
      : typeof body.member_id === 'string' && body.member_id.trim() ? [body.member_id] : null;
    requireValue(ids && ids.every(id => typeof id === 'string' && id.trim()), 400, '請勾選隊員。');
    const unique = [...new Set(ids)];
    for (const memberId of unique) {
      requireValue(await sql(db, 'SELECT id FROM dispatch_members WHERE id=?', memberId).first(),
        400, '找不到這位隊員。');
    }
    const current = await sql(db, 'SELECT id,member_id FROM race_entries WHERE race_id=?', raceId).all();
    const currentIds = new Set(current.results.map(row => row.member_id));
    const now = timestamp();
    const writes = [];
    const actions = [];
    for (const memberId of unique) {
      if (!currentIds.has(memberId)) {
        writes.push(sql(db,
          'INSERT INTO race_entries (id,race_id,member_id,interest_status,responded_at,created_at,updated_at) ' +
          "VALUES (?,?,?,'interested',?,?,?)", crypto.randomUUID(), raceId, memberId, now, now, now));
        actions.push('race_entry.created');
      }
    }
    if (Array.isArray(body.member_ids)) {
      for (const row of current.results) {
        if (!unique.includes(row.member_id)) {
          writes.push(sql(db, 'DELETE FROM race_entries WHERE id=? AND race_id=?', row.id, raceId));
          actions.push('race_entry.removed');
        }
      }
    }
    if (writes.length) {
      await db.batch([...writes, auditAfterWrite(db, account, [...new Set(actions)], raceId)]);
    }
    return json({ ok: true, enrolled: unique.length, changed: writes.length },
      writes.length && !Array.isArray(body.member_ids) ? 201 : 200);
  }
  if (entryId && sub === 'values' && method === 'PUT') {
    const body = await bodyOf(request);
    requireValue(body.values && typeof body.values === 'object' && !Array.isArray(body.values),
      400, '補件值格式有誤。');
    const entry = await sql(db, 'SELECT ' + raceEntryColumns + ' FROM race_entries e ' +
      'JOIN dispatch_members m ON m.id=e.member_id LEFT JOIN member_profiles p ON p.member_id=e.member_id ' +
      'WHERE e.id=? AND e.race_id=?', entryId, raceId).first();
    requireValue(entry, 404, '找不到報名紀錄。');
    await upsertFieldValues(db, entry, await raceFieldsOf(db, raceId), body.values,
      Boolean(body.checked), account, raceId);
    return json({ ok: true });
  }
  if (entryId && method === 'PATCH') {
    const body = await bodyOf(request);
    requireValue(raceProcessingStatuses.includes(body.processing_status), 400, '請選擇有效處理狀態。');
    const prior = await sql(db, 'SELECT id,version,processing_status FROM race_entries WHERE id=? AND race_id=?',
      entryId, raceId).first();
    requireValue(prior, 404, '找不到報名紀錄。');
    requireValue(body.version === prior.version, 409, '報名紀錄已修改，請重新整理後重試。');
    const now = timestamp();
    await commitChange(db, sql(db,
      'UPDATE race_entries SET processing_status=?,confirmed_at=?,updated_at=?,version=version+1 ' +
      'WHERE id=? AND race_id=? AND version=? AND ' + actorGuard,
      body.processing_status, body.processing_status === 'confirmed' ? now : null, now,
      entryId, raceId, prior.version, ...actorBindings(account)),
      account, ['race_entry.processed'], raceId);
    return json({ ok: true, version: prior.version + 1 });
  }
  if (entryId && method === 'DELETE') {
    const body = await bodyOf(request);
    const prior = await sql(db, 'SELECT id,version FROM race_entries WHERE id=? AND race_id=?',
      entryId, raceId).first();
    requireValue(prior, 404, '找不到報名紀錄。');
    requireValue(body.version === prior.version, 409, '報名紀錄已修改，請重新整理後重試。');
    await commitChange(db, sql(db,
      'DELETE FROM race_entries WHERE id=? AND race_id=? AND version=? AND ' + actorGuard,
      entryId, raceId, prior.version, ...actorBindings(account)),
      account, ['race_entry.removed'], raceId);
    return json({ ok: true });
  }
  throw new RequestError(405, '此操作不適用。');
}


// One-click synthetic demo data so staff can try the flow before real races
// or members exist. Fixed ids make seeding idempotent; the demo member is
// inactive and labelled as test data so it does not pollute dispatch.
// Public dispatch only shows published boat snapshots, never the roster.
const raceDemoIds = {
  race: '00000000-0000-4000-8000-000000000d01',
  member: 'demo-test-member',
  entry: '00000000-0000-4000-8000-000000000d02',
};
const raceDemoFields = [
  ['00000000-0000-4000-8000-000000000d11', '姓名', 'text', 1, null, 10, 'name'],
  ['00000000-0000-4000-8000-000000000d12', '聯絡電話', 'text', 1, null, 20, 'contact'],
  ['00000000-0000-4000-8000-000000000d16', '緊急聯絡人', 'text', 1, null, 22, 'emergency_name'],
  ['00000000-0000-4000-8000-000000000d17', '緊急聯絡人電話', 'text', 1, null, 24, 'emergency_phone'],
  ['00000000-0000-4000-8000-000000000d13', '生日', 'date', 1, null, 30, 'birthday'],
  ['00000000-0000-4000-8000-000000000d14', '參賽組別', 'select', 1,
    JSON.stringify(['公開組', '混合組', '女子組']), 40, null],
];

async function raceSeedDemoApi(request, db, method, account) {
  requireValue(account.role === 'super', 403, '僅超級管理員可建立測試資料。');
  requireValue(method === 'POST', 405, '此操作不適用。');
  await bodyOf(request);
  if (account !== siteMcpActor) {
    requireValue(await sql(db,
      'SELECT id FROM accounts WHERE id=? AND active=1 AND must_change=0 AND auth_version=?',
      account.id, account.auth_version).first(), 403, '帳號狀態已變更，請重新登入。');
  }
  const now = timestamp();
  const [race, member, profile, entry, fields] = await Promise.all([
    sql(db, 'SELECT id FROM race_events WHERE id=?', raceDemoIds.race).first(),
    sql(db, 'SELECT id FROM dispatch_members WHERE id=?', raceDemoIds.member).first(),
    sql(db, 'SELECT contact,emergency_contact_name,emergency_contact_phone,birthday,notes FROM member_profiles WHERE member_id=?', raceDemoIds.member).first(),
    sql(db, 'SELECT id FROM race_entries WHERE race_id=? AND member_id=?',
      raceDemoIds.race, raceDemoIds.member).first(),
    sql(db, 'SELECT ' + raceFieldColumns + ' FROM race_fields WHERE race_id=?', raceDemoIds.race).all(),
  ]);
  const existingFields = new Map(fields.results.map(field => [field.label, field]));
  const created = { race: !race, member: !member, profile: !profile, entry: !entry, fields: [] };
  const writes = [];
  if (!race) writes.push(sql(db,
    "INSERT INTO race_events (id,name,status,created_at,updated_at) VALUES (?,'範例賽事（測試）','draft',?,?)",
    raceDemoIds.race, now, now));
  if (!member) writes.push(sql(db,
    'INSERT INTO dispatch_members (id,name,nickname,weight,preference,active,notes,serial_no) ' +
    "VALUES (?,?,?,?,?,0,'',(SELECT COALESCE(MAX(serial_no),0)+1 FROM dispatch_members))",
    raceDemoIds.member, '測試隊員', '測試', null, ''));
  if (!profile) {
    writes.push(sql(db,
      'INSERT INTO member_profiles (member_id,contact,emergency_contact_name,emergency_contact_phone,birthday,notes,created_at,updated_at) ' +
      'VALUES (?,?,?,?,?,?,?,?)', raceDemoIds.member, 'demo-contact-000',
      '測試緊急聯絡人（合成資料）', 'demo-emergency-phone-000', '2000-01-01',
      '測試資料（合成，可刪除）；僅供賽事報名實測，不參與排船。', now, now));
  } else if (!profile.contact || !profile.emergency_contact_name ||
      !profile.emergency_contact_phone || !profile.birthday || !profile.notes) {
    // Fill blanks so carried-in fields work; never overwrite staff edits.
    writes.push(sql(db,
      "UPDATE member_profiles SET contact=CASE WHEN contact IS NULL OR contact='' THEN ? ELSE contact END," +
      "emergency_contact_name=CASE WHEN emergency_contact_name IS NULL OR emergency_contact_name='' THEN ? ELSE emergency_contact_name END," +
      "emergency_contact_phone=CASE WHEN emergency_contact_phone IS NULL OR emergency_contact_phone='' THEN ? ELSE emergency_contact_phone END," +
      "birthday=CASE WHEN birthday IS NULL OR birthday='' THEN ? ELSE birthday END," +
      "notes=CASE WHEN notes IS NULL OR notes='' THEN ? ELSE notes END," +
      'updated_at=?,version=version+1 WHERE member_id=?',
      'demo-contact-000', '測試緊急聯絡人（合成資料）', 'demo-emergency-phone-000', '2000-01-01',
      '測試資料（合成，可刪除）；僅供賽事報名實測，不參與排船。', now, raceDemoIds.member));
  }
  const fieldIds = {};
  for (const [id, label, type, required, options, sortOrder, source] of raceDemoFields) {
    const existing = existingFields.get(label);
    fieldIds[label] = existing?.id ?? id;
    if (!existing) {
      created.fields.push(label);
      writes.push(sql(db,
        'INSERT INTO race_fields (id,race_id,label,field_type,required,options,sort_order,profile_source,created_at,updated_at) ' +
        'VALUES (?,?,?,?,?,?,?,?,?,?)',
        id, raceDemoIds.race, label, type, required, options, sortOrder, source, now, now));
    } else if (existing.field_type !== type || Boolean(existing.required) !== Boolean(required) ||
        (existing.options ?? null) !== options || (existing.profile_source ?? null) !== source) {
      writes.push(sql(db,
        'UPDATE race_fields SET field_type=?,required=?,options=?,profile_source=?,updated_at=?,version=version+1 WHERE id=?',
        type, required, options, source, now, existing.id));
    }
  }
  if (!entry) writes.push(sql(db,
    "INSERT INTO race_entries (id,race_id,member_id,interest_status,responded_at,created_at,updated_at) " +
    "VALUES (?,?,?,'interested',?,?,?)",
    raceDemoIds.entry, raceDemoIds.race, raceDemoIds.member, now, now, now));
  if (writes.length) {
    await db.batch([...writes, audit(db, account.username, 'race_demo.seeded', raceDemoIds.race)]);
  }
  const anyCreated = created.race || created.member || created.profile || created.entry || created.fields.length > 0;
  return json({ ok: true, race_id: raceDemoIds.race, member_id: raceDemoIds.member,
    entry_id: entry?.id ?? raceDemoIds.entry, field_ids: fieldIds, created,
    changed: writes.length > 0 }, anyCreated ? 201 : 200);
}


// Super-only assignment sync: account_ids is the full officer set for a race.
async function raceOfficerApi(request, db, method, raceId, account) {
  requireValue(account.role === 'super', 403, '僅超級管理員可指派賽務。');
  await draftRace(db, raceId);
  if (method === 'GET') {
    const officers = await raceOfficersOf(db, [raceId]);
    const accounts = await sql(db,
      "SELECT id,username,position FROM accounts WHERE role='admin' AND active=1 ORDER BY username").all();
    return json({ officers: officers.get(raceId), accounts: accounts.results });
  }
  requireValue(method === 'PUT', 405, '此操作不適用。');
  const body = await bodyOf(request);
  requireValue(Array.isArray(body.account_ids) &&
    body.account_ids.every(id => typeof id === 'string' && id.trim()), 400, '請選擇賽務帳號。');
  const unique = [...new Set(body.account_ids)];
  for (const accountId of unique) {
    requireValue(await sql(db,
      "SELECT id FROM accounts WHERE id=? AND role='admin' AND active=1", accountId).first(),
      400, '賽務須為啟用中的一般管理員帳號。');
  }
  const current = await sql(db, 'SELECT account_id FROM race_officers WHERE race_id=?', raceId).all();
  const currentIds = new Set(current.results.map(row => row.account_id));
  const now = timestamp();
  const writes = [];
  for (const accountId of unique) {
    if (!currentIds.has(accountId)) writes.push(sql(db,
      'INSERT INTO race_officers (race_id,account_id,assigned_by,created_at) VALUES (?,?,?,?)',
      raceId, accountId, account.username, now));
  }
  for (const accountId of currentIds) {
    if (!unique.includes(accountId)) writes.push(sql(db,
      'DELETE FROM race_officers WHERE race_id=? AND account_id=?', raceId, accountId));
  }
  if (writes.length) {
    await db.batch([...writes, auditAfterWrite(db, account, ['race_officers.updated'], raceId)]);
  }
  const officers = await raceOfficersOf(db, [raceId]);
  return json({ ok: true, officers: officers.get(raceId), changed: writes.length });
}

function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  // Formula-injection guard: spreadsheet apps execute cells starting with
  // = + - @ (after optional whitespace/tab/CR); prefix an apostrophe.
  if (/^[\s\t\r]*[=+\-@]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}

// Export confirmed, complete entries as CSV in field sort order. Values come
// from supplement answers or carried-in permanent profile data. The audit
// detail records row/field counts only, never exported values.
async function raceExportApi(request, db, method, raceId, account) {
  requireValue(method === 'GET', 405, '此操作不適用。');
  const race = await requireRaceAccess(db, raceId, account);
  const includePending = new URL(request.url).searchParams.get('include_pending') === '1';
  const fields = await raceFieldsOf(db, raceId);
  requireValue(fields.length, 400, '尚未設定賽事欄位，無法匯出。');
  const statuses = includePending ? ['confirmed', 'pending'] : ['confirmed'];
  const rows = await sql(db, 'SELECT ' + raceEntryColumns +
    ' FROM race_entries e JOIN dispatch_members m ON m.id=e.member_id ' +
    'LEFT JOIN member_profiles p ON p.member_id=e.member_id WHERE e.race_id=? AND e.processing_status IN (' +
    statuses.map(() => '?').join(',') + ') ORDER BY m.active DESC, m.nickname, m.name, e.id',
    raceId, ...statuses).all();
  const values = await sql(db,
    'SELECT v.entry_id,v.field_id,v.value,v.checked_at,v.version FROM race_field_values v ' +
    'JOIN race_entries e ON e.id=v.entry_id WHERE e.race_id=?', raceId).all();
  const complete = rows.results
    .map(row => entryFieldState(row, fields, values.results.filter(value => value.entry_id === row.id)))
    .filter(state => !state.missing.length);
  const lines = [fields.map(field => csvCell(field.label)).join(',')];
  for (const state of complete) {
    lines.push(state.fields.map(field =>
      csvCell(field.field_type === 'checkbox' ? (field.value === '1' ? '是' : '') : field.value)).join(','));
  }
  await sql(db,
    'INSERT INTO audit_log(actor,occurred_at,action,target,detail) VALUES (?,?,?,?,?)',
    account.username, timestamp(), 'race_export.created', raceId,
    JSON.stringify({ rows: complete.length, fields: fields.length, include_pending: includePending })).run();
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', dateStyle: 'short' })
    .format(new Date()).replaceAll('-', '');
  const filename = race.name.replace(/[\\/:*?"<>|]/g, '_') + '-' + date + '.csv';
  return new Response('\uFEFF' + lines.join('\r\n') + '\r\n', { headers: {
    ...privateHeaders, 'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(filename) } });
}

// Mark submission with a proof note/link text; attachments are stage 8.
async function raceSubmissionApi(request, db, method, raceId, account) {
  requireValue(method === 'PUT', 405, '此操作不適用。');
  const race = await requireRaceAccess(db, raceId, account);
  const body = await bodyOf(request);
  requireValue(typeof body.submitted === 'boolean', 400, '送件狀態有誤。');
  requireValue(body.version === race.version, 409, '賽事已修改，請重新整理後重試。');
  const note = optionalProfileText(body.submission_note, 1000, '送件備註');
  const submittedAt = body.submitted ? (race.submitted_at ?? timestamp()) : null;
  await commitChange(db, sql(db,
    "UPDATE race_events SET submitted_at=?,submission_note=?,updated_at=?,version=version+1 " +
    "WHERE id=? AND version=? AND status='draft' AND " + actorGuard,
    submittedAt, body.submitted ? note : null, timestamp(), raceId, race.version,
    ...actorBindings(account)),
    account, [body.submitted ? 'race.submitted' : 'race.submission_cleared'], raceId);
  return json({ ok: true, submitted_at: submittedAt,
    submission_note: body.submitted ? note : null, version: race.version + 1 });
}

// Stage 8: supplement attachments in a private R2 bucket (binding
// ATTACHMENTS). The bucket is not provisioned yet, so every attachment
// operation checks env.ATTACHMENTS first and returns 503 with setup
// instructions instead of failing obscurely; wrangler.jsonc deliberately
// has no r2_buckets entry until the bucket exists. D1 stores only the
// object key and metadata; object keys contain no filename or member name,
// and audit detail records attachment id/size/type only, never the filename
// (filenames often contain member names).
const raceAttachmentMaxSize = 5 * 1024 * 1024;
const raceAttachmentTypes = {
  'image/jpeg': { extension: 'jpg', magic: [0xFF, 0xD8, 0xFF] },
  'image/png': { extension: 'png', magic: [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A] },
  'application/pdf': { extension: 'pdf', magic: [0x25, 0x50, 0x44, 0x46, 0x2D] }, // %PDF-
};
const raceAttachmentColumns = 'a.id,a.entry_id,a.field_id,a.object_key,a.filename,a.content_type,' +
  'a.size,a.status,a.uploaded_by,a.created_at,a.updated_at,a.deleted_at,e.race_id,e.member_id';

function requireAttachmentBucket(env) {
  requireValue(env?.ATTACHMENTS && typeof env.ATTACHMENTS.put === 'function' &&
    typeof env.ATTACHMENTS.get === 'function' && typeof env.ATTACHMENTS.delete === 'function',
    503, '參賽個人照片儲存尚未開通：請先建立私人 R2 bucket 並綁定 ATTACHMENTS 後重新部署（見上線清單）。');
  return env.ATTACHMENTS;
}


function attachmentAudit(db, actor, action, raceId, attachment) {
  return sql(db, 'INSERT INTO audit_log(actor,occurred_at,action,target,detail) VALUES (?,?,?,?,?)',
    actor, timestamp(), action, raceId, JSON.stringify({ attachment_id: attachment.id,
      size: attachment.size, content_type: attachment.content_type }));
}

function attachmentView(row) {
  const { object_key, race_id, member_id, ...view } = row;
  return view;
}

async function validatedAttachmentUpload(request) {
  requireSameOrigin(request);
  requireValue(request.headers.get('Content-Type')?.split(';')[0] === 'multipart/form-data',
    415, '需要 multipart 上傳。');
  let form;
  try { form = await request.formData(); } catch { throw new RequestError(400, '上傳格式有誤。'); }
  const file = form.get('file');
  requireValue(file && typeof file.arrayBuffer === 'function' && typeof file.size === 'number',
    400, '請選擇參賽個人照片檔案。');
  const type = raceAttachmentTypes[file.type];
  requireValue(type, 400, '參賽個人照片只接受 JPG、PNG 或 PDF。');
  requireValue(file.size >= 1 && file.size <= raceAttachmentMaxSize, 413, '參賽個人照片大小須在 5MB 以內。');
  const bytes = new Uint8Array(await file.arrayBuffer());
  requireValue(bytes.length === file.size && bytes.length <= raceAttachmentMaxSize,
    413, '參賽個人照片大小須在 5MB 以內。');
  requireValue(type.magic.every((byte, index) => bytes[index] === byte),
    400, '參賽個人照片內容與檔案類型不符。');
  // Uploads are always the member's race photo; no field assignment.
  const fieldId = null;
  const rawName = typeof file.name === 'string' ? file.name.split(/[\\/]/).pop() : '';
  const filename = rawName.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 200) ||
    'attachment.' + type.extension;
  return { bytes, filename, contentType: file.type, extension: type.extension,
    fieldId: fieldId || null };
}

async function storeRaceAttachment(env, db, raceId, entry, upload, actor) {
  const bucket = requireAttachmentBucket(env);
  if (upload.fieldId) {
    requireValue(await sql(db, 'SELECT id FROM race_fields WHERE id=? AND race_id=?',
      upload.fieldId, raceId).first(), 400, '欄位不存在。');
  }
  const id = crypto.randomUUID();
  const objectKey = 'race-attachments/' + raceId + '/' + entry.id + '/' + id + '.' + upload.extension;
  const now = timestamp();
  const attachment = { id, entry_id: entry.id, field_id: upload.fieldId, object_key: objectKey,
    filename: upload.filename, content_type: upload.contentType, size: upload.bytes.length,
    status: 'active', uploaded_by: actor, created_at: now, updated_at: now, deleted_at: null };
  // One current photo per member across all races: a new upload replaces
  // any existing active photo; no per-race photo history is kept.
  const replaced = (await sql(db, 'SELECT ' + raceAttachmentColumns +
    ' FROM race_attachments a JOIN race_entries e ON e.id=a.entry_id ' +
    "WHERE e.member_id=? AND a.status='active'", entry.member_id).all()).results;
  await bucket.put(objectKey, upload.bytes, { httpMetadata: { contentType: upload.contentType } });
  try {
    await db.batch([
      sql(db, 'INSERT INTO race_attachments (id,entry_id,field_id,object_key,filename,content_type,' +
        'size,status,uploaded_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        id, entry.id, upload.fieldId, objectKey, upload.filename, upload.contentType,
        upload.bytes.length, 'active', actor, now, now),
      attachmentAudit(db, actor, 'race_attachment.uploaded', raceId, attachment),
      ...replaced.flatMap(old => [
        sql(db, "UPDATE race_attachments SET status='deleted',deleted_at=?,updated_at=? " +
          "WHERE id=? AND status='active'", now, now, old.id),
        attachmentAudit(db, actor, 'race_attachment.deleted', raceId, old),
      ]),
    ]);
  } catch (error) {
    // Do not leave an unreferenced object behind if the metadata write fails.
    try { await bucket.delete(objectKey); } catch { /* orphan cleanup is in the launch checklist */ }
    throw error;
  }
  for (const old of replaced) {
    try { await bucket.delete(old.object_key); } catch { /* orphan cleanup is in the launch checklist */ }
  }
  return attachment;
}

async function raceAttachmentRow(db, attachmentId) {
  return sql(db, 'SELECT ' + raceAttachmentColumns + ' FROM race_attachments a ' +
    'JOIN race_entries e ON e.id=a.entry_id WHERE a.id=?', attachmentId).first();
}

async function downloadRaceAttachment(env, attachment, inline = false) {
  const bucket = requireAttachmentBucket(env);
  requireValue(attachment.status === 'active', 404, '找不到參賽個人照片。');
  const object = await bucket.get(attachment.object_key);
  requireValue(object, 404, '找不到參賽個人照片檔案。');
  return new Response(object.body, { headers: { ...privateHeaders,
    'Content-Type': attachment.content_type, 'Content-Length': String(attachment.size),
    'Content-Security-Policy': 'sandbox',
    // Inline only for images so thumbnails and click-to-view render in the
    // browser; PDFs and plain downloads keep attachment disposition.
    'Content-Disposition': (inline && attachment.content_type.startsWith('image/')
      ? 'inline' : 'attachment') + "; filename*=UTF-8''" + encodeURIComponent(attachment.filename) } });
}

// Soft-delete first so access is revoked immediately, then remove the R2
// object. If object removal fails the row stays deleted (undownloadable)
// and the orphan is reported for manual cleanup.
async function deleteRaceAttachment(env, db, attachment, actor) {
  const bucket = requireAttachmentBucket(env);
  requireValue(attachment.status === 'active', 404, '找不到參賽個人照片。');
  const now = timestamp();
  const results = await db.batch([
    sql(db, "UPDATE race_attachments SET status='deleted',deleted_at=?,updated_at=? " +
      "WHERE id=? AND status='active'", now, now, attachment.id),
    attachmentAudit(db, actor, 'race_attachment.deleted', attachment.race_id, attachment),
  ]);
  requireValue(results[0].meta.changes === 1, 409, '參賽個人照片已刪除。');
  let objectDeleted = true;
  try { await bucket.delete(attachment.object_key); } catch { objectDeleted = false; }
  return { ok: true, object_deleted: objectDeleted };
}

// Admin attachment API: assigned officers and super admins, same gate as
// entries/links. List/upload are per entry; download/delete per attachment.
async function raceAttachmentApi(request, env, method, raceId, account, child) {
  const db = env.DB;
  await requireRaceAccess(db, raceId, account);
  if (child.type === 'entries') {
    const entry = await sql(db, 'SELECT id,member_id FROM race_entries WHERE id=? AND race_id=?',
      child.id, raceId).first();
    requireValue(entry, 404, '找不到報名紀錄。');
    if (method === 'GET') {
      const rows = await sql(db, 'SELECT ' + raceAttachmentColumns + ' FROM race_attachments a ' +
        'JOIN race_entries e ON e.id=a.entry_id ' +
        "WHERE a.entry_id=? AND a.status='active' ORDER BY a.created_at, a.id", entry.id).all();
      return json({ attachments: rows.results.map(attachmentView),
        storage_ready: Boolean(env?.ATTACHMENTS) });
    }
    requireValue(method === 'POST', 405, '此操作不適用。');
    requireAttachmentBucket(env);
    const upload = await validatedAttachmentUpload(request);
    const attachment = await storeRaceAttachment(env, db, raceId, entry, upload, account.username);
    return json({ attachment: attachmentView(attachment) }, 201);
  }
  const attachment = await raceAttachmentRow(db, child.id);
  requireValue(attachment && attachment.race_id === raceId, 404, '找不到參賽個人照片。');
  if (method === 'GET') return downloadRaceAttachment(env, attachment,
    new URL(request.url).searchParams.get('inline') === '1');
  if (method === 'DELETE') {
    requireSameOrigin(request);
    return json(await deleteRaceAttachment(env, db, attachment, account.username));
  }
  throw new RequestError(405, '此操作不適用。');
}

async function purgeAttachmentObjects(env, attachments) {
  if (!attachments.length) return 0;
  const bucket = requireAttachmentBucket(env);
  for (const attachment of attachments) await bucket.delete(attachment.object_key);
  return attachments.length;
}

// Retention cleanup (super only, explicit confirm): clear every supplement
// value and attachment of one race. Entries, fields and permanent profiles
// stay. Audit detail records counts only.
async function racePurgeSupplementsApi(request, env, method, raceId, account) {
  const db = env.DB;
  requireValue(account.role === 'super', 403, '僅超級管理員可清除補件資料。');
  requireValue(method === 'POST', 405, '此操作不適用。');
  await draftRace(db, raceId);
  const body = await bodyOf(request);
  requireValue(body.confirm === true, 400, '清除補件資料須二次確認（confirm: true）。');
  const attachments = (await sql(db, 'SELECT a.id,a.object_key,a.size,a.content_type ' +
    'FROM race_attachments a JOIN race_entries e ON e.id=a.entry_id WHERE e.race_id=?', raceId).all()).results;
  const values = await sql(db, 'SELECT COUNT(*) AS n FROM race_field_values v ' +
    'JOIN race_entries e ON e.id=v.entry_id WHERE e.race_id=?', raceId).first();
  await purgeAttachmentObjects(env, attachments);
  await db.batch([
    sql(db, 'DELETE FROM race_field_values WHERE entry_id IN ' +
      '(SELECT id FROM race_entries WHERE race_id=?)', raceId),
    sql(db, 'DELETE FROM race_attachments WHERE entry_id IN ' +
      '(SELECT id FROM race_entries WHERE race_id=?)', raceId),
    sql(db, 'INSERT INTO audit_log(actor,occurred_at,action,target,detail) VALUES (?,?,?,?,?)',
      account.username, timestamp(), 'race_supplements.purged', raceId,
      JSON.stringify({ values: values.n, attachments: attachments.length })),
  ]);
  return json({ ok: true, purged: { values: values.n, attachments: attachments.length } });
}

// Departed-member cleanup (super only, explicit confirm): remove the
// permanent race profile, every supplement value and attachment, and all
// supplement links. The roster row and entry processing status stay so
// dispatch and historical entry counts are untouched.
async function memberRaceDataPurgeApi(request, env, method, memberId, account) {
  const db = env.DB;
  requireValue(account.role === 'super', 403, '僅超級管理員可清除隊員賽務資料。');
  requireValue(method === 'POST', 405, '此操作不適用。');
  const body = await bodyOf(request);
  requireValue(body.confirm === true, 400, '清除隊員賽務資料須二次確認（confirm: true）。');
  requireValue(await sql(db, 'SELECT id FROM dispatch_members WHERE id=?', memberId).first(),
    404, '找不到這位隊員。');
  const attachments = (await sql(db, 'SELECT a.id,a.object_key,a.size,a.content_type ' +
    'FROM race_attachments a JOIN race_entries e ON e.id=a.entry_id WHERE e.member_id=?', memberId).all()).results;
  const counts = await sql(db,
    'SELECT (SELECT COUNT(*) FROM member_profiles WHERE member_id=?) AS profiles,' +
    '(SELECT COUNT(*) FROM race_field_values v JOIN race_entries e ON e.id=v.entry_id ' +
    ' WHERE e.member_id=?) AS supplement_values,' +
    '(SELECT COUNT(*) FROM race_links WHERE member_id=?) AS links',
    memberId, memberId, memberId).first();
  await purgeAttachmentObjects(env, attachments);
  await db.batch([
    sql(db, 'DELETE FROM race_attachments WHERE entry_id IN ' +
      '(SELECT id FROM race_entries WHERE member_id=?)', memberId),
    sql(db, 'DELETE FROM race_field_values WHERE entry_id IN ' +
      '(SELECT id FROM race_entries WHERE member_id=?)', memberId),
    sql(db, 'DELETE FROM race_links WHERE member_id=?', memberId),
    sql(db, 'DELETE FROM member_profiles WHERE member_id=?', memberId),
    sql(db, 'INSERT INTO audit_log(actor,occurred_at,action,target,detail) VALUES (?,?,?,?,?)',
      account.username, timestamp(), 'member_race_data.purged', memberId,
      JSON.stringify({ profiles: counts.profiles, values: counts.supplement_values,
        attachments: attachments.length, links: counts.links })),
  ]);
  return json({ ok: true, purged: { profiles: counts.profiles, values: counts.supplement_values,
    attachments: attachments.length, links: counts.links } });
}


async function raceApi(request, env, method, id, account, child) {
  const db = env.DB;
  if (child?.type === 'officers') return raceOfficerApi(request, db, method, id, account);
  if (child?.type === 'export') return raceExportApi(request, db, method, id, account);
  if (child?.type === 'submission') return raceSubmissionApi(request, db, method, id, account);
  if (child?.type === 'fields') {
    // Officers may read field definitions of assigned races; editing stays super-only.
    if (method === 'GET') await requireRaceAccess(db, id, account);
    else requireValue(account.role === 'super', 403, '僅超級管理員可修改賽事欄位。');
    return raceFieldApi(request, db, method, id, child.id, account);
  }
  if (child?.type === 'attachments' || child?.sub === 'attachments') {
    return raceAttachmentApi(request, env, method, id, account, child);
  }
  if (child?.type === 'purge-supplements') {
    return racePurgeSupplementsApi(request, env, method, id, account);
  }
  if (child?.type === 'entries' || child?.type === 'links') {
    await requireRaceAccess(db, id, account);
    return child.type === 'entries'
      ? raceEntryApi(request, db, method, id, child.id, account, child.sub)
      : raceLinkApi(request, db, method, id, child.id, account);
  }
  const parseGroups = raw => {
    if (raw === undefined) return null;
    const cleaned = (typeof raw === 'string' ? raw.split(/\r?\n/) : [])
      .map(value => value.trim()).filter(Boolean);
    requireValue(cleaned.length >= 1 && cleaned.length <= 50 &&
      cleaned.every(value => value.length <= 80), 400, '船別須有 1–50 個，每項最多 80 字。');
    requireValue(new Set(cleaned).size === cleaned.length, 400, '船別不可重複。');
    return cleaned;
  };
  if (!id && method === 'GET') {
    const rows = account.role === 'super'
      ? await sql(db, "SELECT " + raceFields + " FROM race_events WHERE status='draft' ORDER BY updated_at DESC, id").all()
      : await sql(db, "SELECT " + raceFields.split(',').map(column => 'r.' + column).join(',') +
          " FROM race_events r JOIN race_officers o ON o.race_id=r.id " +
          "WHERE r.status='draft' AND o.account_id=? ORDER BY r.updated_at DESC, r.id", account.id).all();
    const officers = await raceOfficersOf(db, rows.results.map(race => race.id));
    const groupRows = rows.results.length ? (await sql(db,
      "SELECT race_id,options FROM race_fields WHERE label='參賽組別' AND race_id IN (" +
      rows.results.map(() => '?').join(',') + ')', ...rows.results.map(race => race.id)).all()).results : [];
    const groups = new Map(groupRows.map(row => [row.race_id,
      row.options ? JSON.parse(row.options) : []]));
    const result = { races: rows.results.map(race => ({ ...race,
      officers: officers.get(race.id), groups: groups.get(race.id) ?? [] })) };
    if (account.role === 'super') {
      const accounts = await sql(db,
        "SELECT id,username,position FROM accounts WHERE role='admin' AND active=1 ORDER BY username").all();
      result.accounts = accounts.results;
    }
    return json(result);
  }
  requireValue(account.role === 'super', 403, '僅超級管理員可管理賽事草稿。');
  if (!id && method === 'POST') {
    const body = await bodyOf(request);
    const values = validatedRace(body);
    const groups = parseGroups(body.groups);
    const newId = crypto.randomUUID();
    const now = timestamp();
    await commitChange(db, sql(db,
      'INSERT INTO race_events (id,name,interest_deadline,supplement_deadline,official_deadline,created_at,updated_at) SELECT ?,?,?,?,?,?,? WHERE ' + actorGuard,
      newId, ...values, now, now, ...actorBindings(account)), account, ['race.created'], newId);
    // Fixed standard fields for every race; no field-definition UI.
    await db.batch(raceDemoFields.map(([, label, type, required, options, sortOrder, source]) =>
      sql(db, 'INSERT INTO race_fields (id,race_id,label,field_type,required,options,sort_order,profile_source,created_at,updated_at) ' +
        'VALUES (?,?,?,?,?,?,?,?,?,?)', crypto.randomUUID(), newId, label, type, required,
        label === '參賽組別' && groups ? JSON.stringify(groups) : options,
        sortOrder, source, now, now)));
    return json({ id: newId, version: 1 }, 201);
  }
  if (id && method === 'PATCH') {
    const body = await bodyOf(request);
    const prior = await sql(db, "SELECT " + raceFields + " FROM race_events WHERE id=? AND status='draft'", id).first();
    requireValue(prior, 404, '找不到賽事草稿。');
    requireValue(body.version === prior.version, 409, '賽事草稿已修改，請重新整理後重試。');
    const values = validatedRace({ ...prior, ...body });
    const groups = parseGroups(body.groups);
    await commitChange(db, sql(db,
      "UPDATE race_events SET name=?,interest_deadline=?,supplement_deadline=?,official_deadline=?,updated_at=?,version=version+1 WHERE id=? AND version=? AND status='draft' AND " + actorGuard,
      ...values, timestamp(), id, prior.version, ...actorBindings(account)), account, ['race.updated'], id);
    if (groups) {
      await sql(db, "UPDATE race_fields SET options=?,updated_at=?,version=version+1 " +
        "WHERE race_id=? AND label='參賽組別'", JSON.stringify(groups), timestamp(), id).run();
    }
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
  const contact = optionalProfileText(body.contact, 200, '聯絡電話');
  const emergencyName = optionalProfileText(body.emergency_contact_name, 100, '緊急聯絡人');
  const emergencyPhone = optionalProfileText(body.emergency_contact_phone, 40, '緊急聯絡人電話');
  let birthday = null;
  if (body.birthday !== undefined && body.birthday !== null && body.birthday !== '') {
    requireValue(typeof body.birthday === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.birthday) &&
      Number.isFinite(Date.parse(body.birthday)) &&
      new Date(body.birthday + 'T00:00:00Z').toISOString().slice(0, 10) === body.birthday,
      400, '生日格式有誤。');
    requireValue(body.birthday <= new Date().toISOString().slice(0, 10), 400, '生日不可為未來日期。');
    birthday = body.birthday;
  }
  const notes = optionalProfileText(body.notes, 1200, '賽務備註');
  return [contact, emergencyName, emergencyPhone, birthday, notes];
}

// Attachments belong to race data: super admins see a member's attachments
// across all races from the member profile editor. Download/delete reuse
// the per-race attachment endpoint (super admins pass requireRaceAccess for
// every race), so this only lists metadata with the race name.
async function memberAttachmentsApi(request, db, method, memberId, account) {
  requireValue(account.role === 'super', 403, '僅超級管理員可查看隊員參賽個人照片。');
  requireValue(method === 'GET', 405, '此操作不適用。');
  requireValue(await sql(db, 'SELECT id FROM dispatch_members WHERE id=?', memberId).first(),
    404, '找不到這位隊員。');
  const rows = await sql(db,
    'SELECT a.id,a.entry_id,a.field_id,a.filename,a.content_type,a.size,a.uploaded_by,' +
    'a.created_at,e.race_id,r.name AS race_name,f.label AS field_label ' +
    'FROM race_attachments a JOIN race_entries e ON e.id=a.entry_id ' +
    'JOIN race_events r ON r.id=e.race_id LEFT JOIN race_fields f ON f.id=a.field_id ' +
    "WHERE e.member_id=? AND a.status='active' ORDER BY r.name, a.created_at, a.id", memberId).all();
  return json({ attachments: rows.results });
}

async function memberRacesApi(request, db, method, memberId, account) {
  requireValue(account.role === 'super', 403, '僅超級管理員可查看隊員賽事資料。');
  requireValue(method === 'GET', 405, '此操作不適用。');
  const entries = await sql(db, 'SELECT ' + raceEntryColumns + ',r.name AS race_name ' +
    'FROM race_entries e JOIN race_events r ON r.id=e.race_id ' +
    'JOIN dispatch_members m ON m.id=e.member_id LEFT JOIN member_profiles p ON p.member_id=e.member_id ' +
    'WHERE e.member_id=? ORDER BY r.created_at, r.id', memberId).all();
  const races = [];
  for (const entry of entries.results) {
    const fields = await raceFieldsOf(db, entry.race_id);
    const values = await sql(db,
      'SELECT field_id,value,checked_at,version FROM race_field_values WHERE entry_id=?', entry.id).all();
    const attachments = await sql(db,
      "SELECT id FROM race_attachments WHERE entry_id=? AND status='active'", entry.id).all();
    races.push({ race_id: entry.race_id, race_name: entry.race_name, entry_id: entry.id,
      processing_status: entry.processing_status, has_photo: attachments.results.length > 0,
      profile_updated_at: entry.profile_updated_at,
      ...entryFieldState(entry, fields, values.results) });
  }
  return json({ races });
}

async function memberProfileApi(request, db, method, memberId, account) {
  requireValue(account.role === 'super', 403, '僅超級管理員可管理隊員資料。');
  if (!memberId && method === 'GET') {
    const rows = await sql(db,
      'SELECT m.id AS member_id,m.serial_no,m.name,m.nickname,m.weight,m.preference,m.active,m.social_type,m.social_account,' +
      'm.updated_at AS member_updated_at,m.version AS member_version,' +
      'p.contact,p.emergency_contact_name,p.emergency_contact_phone,p.birthday,p.notes,' +
      'p.version,p.created_at,p.updated_at ' +
      'FROM dispatch_members m LEFT JOIN member_profiles p ON p.member_id=m.id ' +
      'ORDER BY m.active DESC, m.nickname, m.name, m.id').all();
    // Latest image attachment per member for the admin list thumbnail.
    // This endpoint is super-only, so the ids never reach other APIs;
    // the image itself still goes through the per-race inline endpoint.
    const images = await sql(db,
      'SELECT e.member_id,a.id,e.race_id FROM race_attachments a ' +
      'JOIN race_entries e ON e.id=a.entry_id ' +
      "WHERE a.status='active' AND a.content_type LIKE 'image/%' " +
      'ORDER BY a.created_at DESC, a.id DESC').all();
    const latestImage = new Map();
    for (const image of images.results) {
      if (!latestImage.has(image.member_id)) latestImage.set(image.member_id, image);
    }
    return json({ members: rows.results.map(row => ({ ...row, active: Boolean(row.active),
      has_profile: row.version !== null, version: row.version ?? 0,
      latest_image_attachment_id: latestImage.get(row.member_id)?.id ?? null,
      latest_image_race_id: latestImage.get(row.member_id)?.race_id ?? null })) });
  }
  if (memberId && method === 'PUT') {
    const body = await bodyOf(request);
    const values = validatedMemberProfile(body);
    const member = await sql(db, 'SELECT id,name,nickname,version FROM dispatch_members WHERE id=?', memberId).first();
    requireValue(member, 404, '找不到這位隊員。');
    // 姓名屬賽務資料，在此編輯；變更時須帶 member_version，與 profile
    // version 一起守衛，兩筆寫入同批完成，任一版本衝突都不寫入。
    let nameChange = null;
    if (body.name !== undefined) {
      requireValue(typeof body.name === 'string' && body.name.trim().length <= 100, 400, '姓名最多 100 字。');
      const name = body.name.trim();
      requireValue(name || member.nickname, 400, '姓名與暱稱至少填一項。');
      if (name !== member.name) {
        requireValue(body.member_version === member.version, 409, '隊員一般資料已修改，請重新整理後重試。');
        nameChange = name;
      }
    }
    const prior = await sql(db, 'SELECT version FROM member_profiles WHERE member_id=?', memberId).first();
    const now = timestamp();
    const actor = actorBindings(account);
    if (!prior) requireValue(body.version === undefined || body.version === 0, 409, '隊員資料已修改，請重新整理後重試。');
    else requireValue(body.version === prior.version, 409, '隊員資料已修改，請重新整理後重試。');
    const profileWrite = prior
      ? sql(db,
        'UPDATE member_profiles SET contact=?,emergency_contact_name=?,emergency_contact_phone=?,birthday=?,notes=?,updated_at=?,version=version+1 ' +
        'WHERE member_id=? AND version=? AND ' + actorGuard +
        (nameChange === null ? '' : ' AND EXISTS (SELECT 1 FROM dispatch_members WHERE id=? AND version=? AND name=?)'),
        ...values, now, memberId, prior.version, ...actor,
        ...(nameChange === null ? [] : [memberId, member.version + 1, nameChange]))
      : sql(db,
        'INSERT INTO member_profiles (member_id,contact,emergency_contact_name,emergency_contact_phone,birthday,notes,created_at,updated_at) ' +
        'SELECT ?,?,?,?,?,?,?,? WHERE ' + actorGuard +
        (nameChange === null
          ? ' AND EXISTS (SELECT 1 FROM dispatch_members WHERE id=?)'
          : ' AND EXISTS (SELECT 1 FROM dispatch_members WHERE id=? AND version=? AND name=?)' +
            ' AND NOT EXISTS (SELECT 1 FROM member_profiles WHERE member_id=?)'),
        memberId, ...values, now, now, ...actor, memberId,
        ...(nameChange === null ? [] : [member.version + 1, nameChange, memberId]));
    if (nameChange === null) {
      await commitChange(db, profileWrite, account, ['member_profile.updated'], memberId);
    } else {
      const nameWrite = sql(db,
        'UPDATE dispatch_members SET name=?,version=version+1 WHERE id=? AND version=? AND ' + actorGuard +
        (prior
          ? ' AND EXISTS (SELECT 1 FROM member_profiles WHERE member_id=? AND version=?)'
          : ' AND NOT EXISTS (SELECT 1 FROM member_profiles WHERE member_id=?)'),
        nameChange, memberId, member.version, ...actor, memberId, ...(prior ? [prior.version] : []));
      const results = await db.batch([nameWrite, profileWrite,
        auditAfterWrite(db, account, ['member_profile.updated', 'dispatch.member'], memberId)]);
      requireValue(results[0].meta.changes === 1 && results[1].meta.changes === 1,
        409, '隊員資料已修改，請重新整理後重試。');
    }
    return json({ member_id: memberId, version: (prior?.version ?? 0) + 1, created: !prior,
      member_version: member.version + (nameChange === null ? 0 : 1) }, prior ? 200 : 201);
  }
  throw new RequestError(405, '此操作不適用。');
}

// Stage 5: one-member-one-race expiring links. Members have no accounts;
// staff send the link through an already-confirmed channel. Only SHA-256
// hashes of the token and of the exchanged session are stored, and neither
// plaintext ever enters the audit log.
const raceLinkCookie = '__Host-rp_race';
const raceLinkSessionLifetime = 2 * 60 * 60 * 1000;

function base64UrlToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function raceLinkApi(request, db, method, raceId, linkId, account) {
  await draftRace(db, raceId);
  if (!linkId && method === 'GET') {
    const rows = await sql(db,
      'SELECT l.id,l.race_id,l.member_id,l.expires_at,l.revoked_at,l.created_by,l.created_at,l.last_used_at,' +
      'm.name AS member_name,m.nickname AS member_nickname ' +
      'FROM race_links l JOIN dispatch_members m ON m.id=l.member_id WHERE l.race_id=? ' +
      'ORDER BY l.created_at DESC, l.id', raceId).all();
    const now = timestamp();
    return json({ links: rows.results.map(row => ({ ...row,
      status: row.revoked_at ? 'revoked' : row.expires_at <= now ? 'expired' : 'active' })) });
  }
  if (!linkId && method === 'POST') {
    const body = await bodyOf(request);
    requireValue(typeof body.member_id === 'string' && body.member_id.trim(), 400, '請選擇隊員。');
    const days = body.days === undefined || body.days === null || body.days === '' ? 7 : Number(body.days);
    requireValue(Number.isInteger(days) && days >= 1 && days <= 30, 400, '有效天數須為 1–30 的整數。');
    const member = await sql(db, 'SELECT id FROM dispatch_members WHERE id=?', body.member_id).first();
    requireValue(member, 400, '找不到這位隊員。');
    const token = base64UrlToken();
    const newId = crypto.randomUUID();
    const now = timestamp();
    const expiresAt = new Date(Date.now() + days * 86400000).toISOString();
    // Reissuing replaces any still-active link for the same member and race.
    const results = await db.batch([
      sql(db, 'UPDATE race_links SET revoked_at=? WHERE race_id=? AND member_id=? AND revoked_at IS NULL AND ' + actorGuard,
        now, raceId, body.member_id, ...actorBindings(account)),
      sql(db, 'INSERT INTO race_links (id,token_hash,race_id,member_id,expires_at,created_by,created_at) ' +
        'SELECT ?,?,?,?,?,?,? WHERE ' + actorGuard +
        " AND EXISTS (SELECT 1 FROM race_events WHERE id=? AND status='draft')" +
        ' AND EXISTS (SELECT 1 FROM dispatch_members WHERE id=?)',
        newId, await digest(token), raceId, body.member_id, expiresAt, account.username, now,
        ...actorBindings(account), raceId, body.member_id),
      auditAfterWrite(db, account, ['race_link.created'], raceId),
    ]);
    requireValue(results[1].meta.changes === 1, 409, '資料已變更，請重新整理後重試。');
    return json({ id: newId, member_id: body.member_id, expires_at: expiresAt,
      url: new URL(request.url).origin + '/race-entry/' + token }, 201);
  }
  if (linkId && method === 'DELETE') {
    await bodyOf(request);
    const prior = await sql(db, 'SELECT id,revoked_at FROM race_links WHERE id=? AND race_id=?', linkId, raceId).first();
    requireValue(prior, 404, '找不到限時連結。');
    requireValue(!prior.revoked_at, 409, '這條連結已經撤銷。');
    await commitChange(db, sql(db,
      'UPDATE race_links SET revoked_at=?,session_hash=NULL,session_expires_at=NULL ' +
      'WHERE id=? AND race_id=? AND revoked_at IS NULL AND ' + actorGuard,
      timestamp(), linkId, raceId, ...actorBindings(account)),
      account, ['race_link.revoked'], raceId);
    return json({ ok: true });
  }
  throw new RequestError(405, '此操作不適用。');
}

function raceEntryHtml(title, content, status = 200, headers = {}) {
  return new Response(shell(title + '｜彩虹重擊 Rainbow Punch', content, '/race-entry', 'official',
    '<script src="/race-entry.js" defer></script>'), { status, headers: {
    ...privateHeaders, 'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': "default-src 'self'; base-uri 'none'; form-action 'self'; object-src 'none'",
    'Referrer-Policy': 'no-referrer', ...headers } });
}

// One identical response for unknown, expired and revoked links/sessions,
// so the page never reveals which case occurred or whose link it was.
function raceEntryInvalid(status = 404) {
  return raceEntryHtml('連結無效', `<main id="main" class="section wrap">
<section class="admin-card"><h1>連結無效或已過期</h1>
<p>請重新開啟賽務傳給你的專屬連結；若仍無法開啟，請聯絡賽務重新發送。</p></section></main>`, status);
}

async function activeRaceLink(db, column, hash) {
  const link = await sql(db,
    'SELECT l.id,l.race_id,l.member_id,l.expires_at,l.revoked_at,l.session_expires_at,' +
    'r.name AS race_name,r.supplement_deadline,m.name AS member_name,m.nickname AS member_nickname,' +
    'm.weight AS member_weight,m.preference AS member_preference,' +
    'p.contact AS profile_contact,p.emergency_contact AS profile_emergency_contact,' +
    'p.emergency_contact_name AS profile_emergency_name,' +
    'p.emergency_contact_phone AS profile_emergency_phone,p.birthday AS profile_birthday ' +
    'FROM race_links l JOIN race_events r ON r.id=l.race_id ' +
    'JOIN dispatch_members m ON m.id=l.member_id ' +
    'LEFT JOIN member_profiles p ON p.member_id=l.member_id WHERE l.' + column + '=?', hash).first();
  if (!link || link.revoked_at || link.expires_at <= timestamp()) return null;
  return link;
}

async function raceEntrySession(db, request) {
  const token = request.headers.get('Cookie')
    ?.match(/(?:^|;\s*)__Host-rp_race=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
  if (!token) return null;
  const link = await activeRaceLink(db, 'session_hash', await digest(token));
  if (!link || !link.session_expires_at || link.session_expires_at <= timestamp()) return null;
  return link;
}

// Member attachment routes under the supplement link session. The session
// alone decides whose entry this is; attachment ids of other members are
// indistinguishable from unknown ids.
async function raceEntryAttachments(request, env, url) {
  const db = env.DB;
  const wantsJson = request.headers.get('Accept')?.includes('application/json');
  const link = await raceEntrySession(db, request);
  if (!link) return raceEntryInvalid();
  const entry = await sql(db, 'SELECT ' + raceEntryColumns + ' FROM race_entries e ' +
    'JOIN dispatch_members m ON m.id=e.member_id LEFT JOIN member_profiles p ON p.member_id=e.member_id ' +
    'WHERE e.race_id=? AND e.member_id=?', link.race_id, link.member_id).first();
  if (!entry) return raceEntryInvalid();
  try {
    if (url.pathname === '/race-entry/attachments') {
      requireValue(request.method === 'POST', 405, '此操作不適用。');
      requireSameOrigin(request);
      await rateLimit(db, [['race-attachment-ip:' +
        (request.headers.get('CF-Connecting-IP') ?? 'unknown'), 30]]);
      requireAttachmentBucket(env);
      const upload = await validatedAttachmentUpload(request);
      const attachment = await storeRaceAttachment(env, db, link.race_id, entry, upload, '隊員連結');
      const check = await sql(db, 'SELECT m.name,p.contact FROM dispatch_members m ' +
        'LEFT JOIN member_profiles p ON p.member_id=m.id WHERE m.id=?', link.member_id).first();
      if (('name' in profileInput && profileInput.name.trim() && check?.name !== profileInput.name.trim()) ||
          ('contact' in profileInput && (check?.contact ?? '') !== profileInput.contact.trim())) {
        return raceEntryHtml('賽事補件', `<main id="main" class="section wrap">
<section class="admin-card"><h1>補件未存入</h1><p>送出值：${escapeHtml(profileInput.name ?? '')}／${escapeHtml(profileInput.contact ?? '')}；資料庫值：${escapeHtml(check?.name ?? '')}／${escapeHtml(check?.contact ?? '')}</p>
<p><a href="/race-entry">回到補件頁</a></p></section></main>`, 500);
      }
      await sql(db, 'UPDATE race_links SET last_used_at=? WHERE id=?', timestamp(), link.id).run();
      if (wantsJson) return json({ ok: true, attachment: attachmentView(attachment) }, 201);
      return new Response(null, { status: 303, headers: { ...privateHeaders,
        Location: '/race-entry?saved=1', 'Referrer-Policy': 'no-referrer' } });
    }
    const match = url.pathname.match(/^\/race-entry\/attachments\/([a-f0-9-]{36})(\/delete)?$/);
    requireValue(match, 404, '找不到參賽個人照片。');
    const attachment = await raceAttachmentRow(db, match[1]);
    requireValue(attachment && attachment.member_id === link.member_id, 404, '找不到參賽個人照片。');
    if (!match[2] && request.method === 'GET') return downloadRaceAttachment(env, attachment,
      url.searchParams.get('inline') === '1');
    requireValue(match[2] && request.method === 'POST', 405, '此操作不適用。');
    requireSameOrigin(request);
    await deleteRaceAttachment(env, db, attachment, '隊員連結');
    return new Response(null, { status: 303, headers: { ...privateHeaders,
      Location: '/race-entry?saved=1', 'Referrer-Policy': 'no-referrer' } });
  } catch (error) {
    if (error instanceof RequestError) {
      if (wantsJson) return json({ error: error.message }, error.status);
      if (error.status === 404) return raceEntryInvalid();
      return raceEntryHtml('參賽個人照片', `<main id="main" class="section wrap">
<section class="admin-card"><h1>參賽個人照片操作未完成</h1><p>${escapeHtml(error.message)}</p>
<p><a href="/race-entry">回到補件頁</a></p></section></main>`, error.status);
    }
    throw error;
  }
}


async function raceEntryPage(request, env, url) {
  const db = env.DB;
  if (url.pathname === '/race-entry/attachments' ||
      url.pathname.startsWith('/race-entry/attachments/')) {
    return raceEntryAttachments(request, env, url);
  }
  const token = url.pathname === '/race-entry' ? null : url.pathname.slice('/race-entry/'.length);
  if (token !== null) {
    // Exchange the link token for a short HttpOnly session, then redirect so
    // the token leaves the address bar, history and referrer.
    if (request.method !== 'GET' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return raceEntryInvalid();
    try {
      await rateLimit(db, [['race-link-ip:' + (request.headers.get('CF-Connecting-IP') ?? 'unknown'), 60]]);
    } catch (error) {
      if (error instanceof RequestError && error.status === 429) return raceEntryInvalid(429);
      throw error;
    }
    const link = await activeRaceLink(db, 'token_hash', await digest(token));
    if (!link) return raceEntryInvalid();
    const session = base64UrlToken();
    const sessionExpires = Math.min(Date.parse(link.expires_at), Date.now() + raceLinkSessionLifetime);
    const updated = await sql(db,
      'UPDATE race_links SET session_hash=?,session_expires_at=?,last_used_at=? ' +
      'WHERE id=? AND revoked_at IS NULL AND expires_at>?',
      await digest(session), new Date(sessionExpires).toISOString(), timestamp(), link.id, timestamp()).run();
    if (!updated.meta.changes) return raceEntryInvalid();
    const maxAge = Math.max(1, Math.floor((sessionExpires - Date.now()) / 1000));
    return new Response(null, { status: 303, headers: { ...privateHeaders, Location: '/race-entry',
      'Referrer-Policy': 'no-referrer',
      'Set-Cookie': raceLinkCookie + '=' + session + '; Max-Age=' + maxAge +
        '; Path=/; Secure; HttpOnly; SameSite=Lax' } });
  }
  const link = await raceEntrySession(db, request);
  if (!link) return raceEntryInvalid();
  // Staff enroll members; the link only lets the member fill missing fields.
  const entry = await sql(db, 'SELECT ' + raceEntryColumns + ' FROM race_entries e ' +
    'JOIN dispatch_members m ON m.id=e.member_id LEFT JOIN member_profiles p ON p.member_id=e.member_id ' +
    'WHERE e.race_id=? AND e.member_id=?', link.race_id, link.member_id).first();
  const memberName = link.member_nickname
    ? link.member_nickname + '（' + link.member_name + '）' : link.member_name;
  if (!entry) {
    return raceEntryHtml('賽事補件', `<main id="main" class="section wrap">
<section class="admin-card"><h1>${escapeHtml(link.race_name)}</h1>
<p>隊員：<strong>${escapeHtml(memberName)}</strong></p>
<p>你目前不在這場賽事的報名名單中，如有疑問請聯絡賽務。</p></section></main>`);
  }
  const fields = await raceFieldsOf(db, link.race_id);
  if (request.method === 'POST') {
    try {
      requireSameOrigin(request);
      requireValue(request.headers.get('Content-Type')?.split(';')[0] === 'application/x-www-form-urlencoded',
        415, '需要表單請求。');
      const raw = await request.text();
      requireValue(raw.length <= 20000, 413, '內容過長。');
      const form = new URLSearchParams(raw);
      // The session alone decides whose entry this is; any member_id in the
      // submitted form is ignored, so one member cannot write for another.
      const input = {};
      for (const field of fields) {
        const key = 'field_' + field.id;
        if (form.has(key)) input[field.id] = form.get(key);
        else if (field.field_type === 'checkbox' && form.has('present_' + field.id)) input[field.id] = '';
      }
      if (!Object.keys(input).length) {
        return new Response(null, { status: 303, headers: { ...privateHeaders,
          Location: '/race-entry', 'Referrer-Policy': 'no-referrer' } });
      }
      const profileInput = {};
      const valueInput = {};
      for (const field of fields) {
        if (!(field.id in input)) continue;
        if (field.profile_source) profileInput[field.profile_source] = input[field.id];
        else valueInput[field.id] = input[field.id];
      }
      if (Object.keys(profileInput).length) {
        const now = timestamp();
        const writes = [];
        if ('name' in profileInput && profileInput.name.trim()) {
          writes.push(sql(db, 'UPDATE dispatch_members SET name=?,updated_at=? WHERE id=?',
            profileInput.name.trim(), now, link.member_id));
        }
        const cols = { contact: 'contact', emergency_name: 'emergency_contact_name',
          emergency_phone: 'emergency_contact_phone', birthday: 'birthday' };
        const sets = [];
        const binds = [];
        for (const [source, col] of Object.entries(cols)) {
          if (source in profileInput) { sets.push(col + '=?'); binds.push(profileInput[source].trim() || null); }
        }
        if (sets.length) {
          writes.push(sql(db, 'INSERT INTO member_profiles (member_id,' +
            sets.map(x => x.split('=')[0]).join(',') + ',created_at,updated_at) VALUES (?,' +
            sets.map(() => '?').join(',') + ',?,?) ON CONFLICT(member_id) DO UPDATE SET ' +
            sets.map(x => x.split('=')[0] + '=excluded.' + x.split('=')[0]).join(',') + ',updated_at=excluded.updated_at,version=member_profiles.version+1',
            link.member_id, ...binds, now, now));
        }
        if (writes.length) await db.batch(writes);
      }
      if (Object.keys(valueInput).length) {
        await upsertFieldValues(db, entry, fields, valueInput, false, { username: '隊員連結' }, link.race_id);
      }
      const check = await sql(db, 'SELECT m.name,p.contact FROM dispatch_members m ' +
        'LEFT JOIN member_profiles p ON p.member_id=m.id WHERE m.id=?', link.member_id).first();
      if (('name' in profileInput && profileInput.name.trim() && check?.name !== profileInput.name.trim()) ||
          ('contact' in profileInput && (check?.contact ?? '') !== profileInput.contact.trim())) {
        return raceEntryHtml('賽事補件', `<main id="main" class="section wrap">
<section class="admin-card"><h1>補件未存入</h1><p>送出值：${escapeHtml(profileInput.name ?? '')}／${escapeHtml(profileInput.contact ?? '')}；資料庫值：${escapeHtml(check?.name ?? '')}／${escapeHtml(check?.contact ?? '')}</p>
<p><a href="/race-entry">回到補件頁</a></p></section></main>`, 500);
      }
      await sql(db, 'UPDATE race_links SET last_used_at=? WHERE id=?', timestamp(), link.id).run();
      return new Response(null, { status: 303, headers: { ...privateHeaders,
        Location: '/race-entry?saved=1', 'Referrer-Policy': 'no-referrer' } });
    } catch (error) {
      if (error instanceof RequestError) {
        return raceEntryHtml('賽事補件', `<main id="main" class="section wrap">
<section class="admin-card"><h1>補件未送出</h1><p>${escapeHtml(error.message)}</p>
<p><a href="/race-entry">回到補件頁</a></p></section></main>`, error.status);
      }
      return raceEntryHtml('賽事補件', `<main id="main" class="section wrap">
<section class="admin-card"><h1>補件未送出</h1><p>儲存失敗：${escapeHtml(String(error?.message ?? error))}</p>
<p><a href="/race-entry">回到補件頁</a></p></section></main>`, 500);
    }
  }
  if (request.method !== 'GET') {
    return raceEntryHtml('賽事補件', `<main id="main" class="section wrap">
<section class="admin-card"><h1>補件未送出</h1><p>此操作不適用。</p>
<p><a href="/race-entry">回到補件頁</a></p></section></main>`, 405);
  }
  const values = await sql(db,
    'SELECT field_id,value,checked_at,version FROM race_field_values WHERE entry_id=?', entry.id).all();
  const state = entryFieldState(link, fields, values.results);
  const attachments = (await sql(db,
    'SELECT a.id,a.field_id,a.filename,a.content_type,a.size,a.created_at FROM race_attachments a ' +
    'JOIN race_entries e ON e.id=a.entry_id ' +
    "WHERE e.member_id=? AND a.status='active' ORDER BY a.created_at, a.id", link.member_id).all()).results;
  const inputFor = field => {
    const name = 'field_' + field.id;
    const value = field.value ?? '';
    if (field.field_type === 'textarea') {
      return '<textarea name="' + name + '" rows="4" maxlength="5000">' + escapeHtml(value) + '</textarea>';
    }
    if (field.field_type === 'select') {
      return '<select name="' + name + '"><option value="">請選擇</option>' + field.options.map(option =>
        '<option value="' + escapeHtml(option) + '"' + (option === value ? ' selected' : '') + '>' +
        escapeHtml(option) + '</option>').join('') + '</select>';
    }
    if (field.field_type === 'checkbox') {
      return '<input type="hidden" name="present_' + field.id + '" value="1">' +
        '<input type="checkbox" name="' + name + '" value="1"' + (value === '1' ? ' checked' : '') + '>';
    }
    const type = field.field_type === 'number' ? 'number' : field.field_type === 'date' ? 'date' : 'text';
    return '<input type="' + type + '" name="' + name + '" maxlength="1000" value="' + escapeHtml(value) + '">';
  };
  const editable = state.fields.filter(field => field.profile_source);
  const carried = state.fields.filter(field => field.source === 'profile');
  return raceEntryHtml('賽事補件', `<main id="main" class="section wrap">
<section class="admin-card"><p class="kicker">賽事補件</p>
<h1>${escapeHtml(link.race_name)}</h1>
<p>隊員：<strong>${escapeHtml(memberName)}</strong></p>
${link.supplement_deadline ? '<p>隊內補件截止：' + escapeHtml(link.supplement_deadline.replace('T', ' ')) + '</p>' : ''}
${url.searchParams.get('saved') === '1' ? '<p role="status">補件已儲存，謝謝你。</p>' : ''}
<p>${state.missing.length ? '尚缺：' + escapeHtml(state.missing.join('、')) : '必填欄位已齊全。'}</p>
${state.fields.filter(field => !field.profile_source).map(field =>
  '<p>' + escapeHtml(field.label) + '：' + escapeHtml(field.value ?? '尚未由幹部選定') + '</p>').join('')}
${carried.length ? '<p>以下資料由永久資料帶入，如有錯誤可直接修改後送出，會同步更新賽務資料：' + escapeHtml(carried.map(field => field.label).join('、')) + '</p>' : ''}
<small>個資告知（占位，正式版待 12/21 會議確認）：本表單資料僅供本場賽事報名使用，將提供給主辦方辦理報名；如需更正或刪除，請聯絡賽務。</small>
<h2>參賽個人照片</h2>
<p>要換照片直接選新檔案，選完自動上傳並取代舊照片，不用按下方送出。</p>
<ul class="admin-list" data-race-attachment-list>${attachments.map(item => '<li><strong>' +
  escapeHtml(item.filename) + '</strong><p>' + escapeHtml(item.content_type) + ' · ' +
  Math.max(1, Math.round(item.size / 1024)) + ' KB' +
  '</p>' +
  (item.content_type.startsWith('image/')
    ? '<a href="/race-entry/attachments/' + item.id + '?inline=1" target="_blank" rel="noopener">' +
      '<img class="attachment-thumb" src="/race-entry/attachments/' + item.id + '?inline=1" alt="' +
      escapeHtml(item.filename) + ' 預覽" loading="lazy"></a>' : '') +
  '<div class="admin-actions"><a class="button subtle" href="/race-entry/attachments/' + item.id +
  '" download>下載</a><form method="post" action="/race-entry/attachments/' + item.id +
  '/delete"><button class="danger">刪除參賽個人照片</button></form></div></li>').join('')}</ul>
${attachments.length ? '' : '<p data-race-attachment-empty>還沒有上傳參賽個人照片。</p>'}
${env.ATTACHMENTS ? `<form class="admin-form" method="post" action="/race-entry/attachments" enctype="multipart/form-data" data-race-attachment-form>
<label>${attachments.length ? '更換參賽個人照片（選新檔案取代目前照片）' : '上傳參賽個人照片'}（JPG、PNG 或 PDF，5MB 以內，選完自動上傳）<input type="file" name="file" accept="image/jpeg,image/png,application/pdf" required></label>
</form>
<div data-inline-status data-race-attachment-status role="status" aria-live="polite"></div>`
  : '<p>參賽個人照片儲存尚未開通，請先聯絡賽務以其他管道繳交。</p>'}
${editable.length ? `<form class="admin-form" method="post" action="/race-entry">
${editable.map(field => '<label>' + escapeHtml(field.label) + (field.required ? '（必填）' : '（選填）') +
  inputFor(field) + '</label>').join('')}
<div class="admin-actions"><button>送出欄位補件</button></div></form>` : '<p>目前沒有需要你填寫的欄位。</p>'}
</section></main>`);
}
