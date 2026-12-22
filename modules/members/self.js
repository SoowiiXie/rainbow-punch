// 本人資料：隊員識別一律取自 session 帳號的 member_id，不接受前端指定。
const selfMemberKeys = ['nickname', 'weight', 'preference', 'line_contact_id', 'instagram_account', 'name'];
const selfProfileKeys = ['contact', 'birthday', 'emergency_contact_name', 'emergency_contact_phone', 'national_id'];

// 只處理有送出的欄位；回傳各資料表要寫入的值。
function selfValues(body) {
  const has = key => Object.hasOwn(body, key);
  const member = memberContacts(body);
  if (has('nickname')) member.nickname = requiredText(body.nickname, 100, '暱稱');
  if (has('weight')) {
    member.weight = decimalWeight(body.weight, '你');
    requireValue(member.weight !== null, 400, '請填寫大約體重，日後可隨時修改。');
  }
  if (has('preference')) {
    requireValue(typeof body.preference === 'string', 400, '請選擇槳側偏好，還不確定可選「尚未確定」。');
    member.preference = preferenceOf(body.preference, '你');
  }
  if (has('name')) member.name = shortText(body.name, '真實姓名');
  const [contact, emergency_contact_name, emergency_contact_phone, birthday] = validatedMemberProfile({ ...body, notes: undefined });
  const all = { contact, birthday, emergency_contact_name, emergency_contact_phone, national_id: nationalIdOf(body.national_id) };
  return { member, profile: Object.fromEntries(selfProfileKeys.filter(has).map(key => [key, all[key]])) };
}

// 只寫入指定欄位；備註等其他欄位不動。condition 決定是否成立。
function profileUpsert(db, memberId, values, now, condition, bindings) {
  const keys = Object.keys(values);
  return sql(db, 'INSERT INTO member_profiles (member_id,' + keys.map(key => key + ',').join('') + 'created_at,updated_at) SELECT ?,' + '?,'.repeat(keys.length) + '?,? WHERE ' + condition +
    ' ON CONFLICT(member_id) DO UPDATE SET ' + keys.map(key => key + '=excluded.' + key + ',').join('') + 'updated_at=excluded.updated_at,version=member_profiles.version+1',
    memberId, ...Object.values(values), now, now, ...bindings);
}

async function selfView(db, account) {
  const row = account.member_id && await sql(db, 'SELECT m.serial_no,m.nickname,m.name,m.weight,m.preference,m.active,m.line_contact_id,m.instagram_account,' +
    'm.version AS member_version,m.updated_at AS member_updated_at,p.contact,p.birthday,p.emergency_contact_name,p.emergency_contact_phone,p.national_id,' +
    'COALESCE(p.version,0) AS profile_version,p.updated_at AS profile_updated_at FROM dispatch_members m LEFT JOIN member_profiles p ON p.member_id=m.id WHERE m.id=?', account.member_id).first();
  const photo = row && await sql(db, "SELECT id,filename,content_type,size,created_at FROM member_race_attachments WHERE member_id=? AND status='active'", account.member_id).first();
  return { account: { username: account.username, role: account.role }, member: row ? { ...row, active: Boolean(row.active), photo: photo ?? null } : null };
}

// 本人更新的唯一入口：網站與 LINE Bot 共用驗證、版本檢查與稽核。source 只用來在稽核標示來源。
async function writeSelf(db, account, body, source) {
  const memberId = requireMemberId(account);
  const { member_version, profile_version, ...changes } = body;
  requireValue(Object.keys(changes).every(key => selfMemberKeys.includes(key) || selfProfileKeys.includes(key)), 400, '包含不可自行修改的欄位。');
  const { member, profile } = selfValues(changes);
  const columns = Object.keys(member);
  requireValue(columns.length || Object.keys(profile).length, 400, '沒有要變更的資料。');
  requireValue(Number.isInteger(member_version) && Number.isInteger(profile_version), 400, '缺少資料版本，請重新整理。');
  const now = timestamp();
  const guard = 'EXISTS (SELECT 1 FROM dispatch_members WHERE id=? AND version=?) AND COALESCE((SELECT version FROM member_profiles WHERE member_id=?),0)=? ' +
    'AND EXISTS (SELECT 1 FROM accounts WHERE id=? AND member_id=?) AND ' + actorGuard;
  const bindings = [memberId, member_version, memberId, profile_version, account.id, memberId, ...actorBindings(account)];
  const writes = [];
  if (columns.length) writes.push(sql(db, 'UPDATE dispatch_members SET ' + columns.map(key => key + '=?').join(',') + ',updated_at=?,version=version+1 WHERE id=? AND ' + guard,
    ...Object.values(member), now, memberId, ...bindings));
  if (Object.keys(profile).length) writes.push(columns.length
    ? profileUpsert(db, memberId, profile, now, 'changes()=1', [])
    : profileUpsert(db, memberId, profile, now, guard, bindings));
  // 稽核只記欄位名稱，不記內容。
  writes.push(sql(db, "INSERT INTO audit_log(actor,occurred_at,action,target,detail) SELECT ?,?,'member.self_updated',?,? WHERE changes()=1",
    account.username, now, memberId, JSON.stringify({ fields: Object.keys(changes), ...(source ? { source } : {}) })));
  const results = await db.batch(writes);
  requireValue(results[0].meta.changes === 1, 409, '資料已在其他地方更新，請重新整理後再修改。');
  return selfView(db, account);
}

async function selfApi(request, env, path, method, account) {
  const db = env.DB;
  if (path === '/api/me/home') {
    requireValue(method === 'GET', 405, '此操作不適用。');
    return json(await homeSummary(env, account, new URL(request.url).searchParams.get('theme')));
  }
  if (path === '/api/me') {
    if (method === 'GET') return json(await selfView(db, account));
    requireValue(method === 'PATCH', 405, '此操作不適用。');
    return json(await writeSelf(db, account, await bodyOf(request)));
  }
  if (path === '/api/me/reminders' || path === '/api/me/races') {
    requireValue(method === 'GET', 405, '此操作不適用。');
    return path === '/api/me/races' ? ownRacesApi(request, db, account) : json(await selfReminders(db, account));
  }
  const match = path.match(/^\/api\/me\/photo(?:\/([a-f0-9-]{36}))?$/);
  requireValue(match, 404, '找不到此功能。');
  const memberId = requireMemberId(account);
  if (!match[1]) {
    requireValue(method === 'POST', 405, '此操作不適用。');
    requireAttachmentBucket(env);
    await rateLimit(db, [['member-photo:' + account.id, 30]]);
    await storeRaceAttachment(env, db, memberId, { member_id: memberId }, await validatedAttachmentUpload(request), account.username);
    return json(await selfView(db, account), 201);
  }
  const attachment = await raceAttachmentRow(db, match[1]);
  // 他人照片與不存在的照片回應相同。
  requireValue(attachment && attachment.member_id === memberId, 404, '找不到參賽個人照片。');
  if (method === 'GET') return downloadRaceAttachment(env, attachment, new URL(request.url).searchParams.get('inline') === '1');
  requireValue(method === 'DELETE', 405, '此操作不適用。');
  requireSameOrigin(request);
  await deleteRaceAttachment(env, db, attachment, account.username, memberId);
  return json(await selfView(db, account));
}
