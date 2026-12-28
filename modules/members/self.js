// 本人資料：隊員識別一律取自 session 帳號的 member_id，不接受前端指定。
const selfMemberKeys = ['nickname', 'weight', 'preference', 'line_contact_id', 'instagram_account', 'name'];
const selfProfileKeys = ['contact', 'birthday', 'emergency_contact_name', 'emergency_contact_phone', 'nationality', 'sex', 'national_id', 'address'];

// 只處理有送出的欄位；回傳各資料表要寫入的值。nickname 為目前的暱稱，沒改就不檢查。
function selfValues(body, nickname) {
  const has = key => Object.hasOwn(body, key);
  const member = memberContacts(body);
  if (has('nickname')) member.nickname = nicknameOf(requiredText(body.nickname, 100, msg('members.nickname')), nickname);
  if (has('weight')) {
    member.weight = decimalWeight(body.weight, msg('members.you'));
    requireValue(member.weight !== null, 400, msg('members.enter_approximate_weight_can_change_any'));
  }
  if (has('preference')) {
    requireValue(typeof body.preference === 'string', 400, msg('members.choose_paddling_side_if_not_sure'));
    member.preference = preferenceOf(body.preference, msg('members.you'));
  }
  if (has('name')) member.name = shortText(body.name, msg('members.legal_name'));
  // 註冊必填的聯絡電話之後也不能清成空白；既有隊員沒填過的，不送就不檢查。LINE ID 選填，可以留空。
  const all = validatedMemberProfile({ ...body, notes: undefined });
  requireValue(!has('contact') || all.contact, 400, msg('members.phone_required'));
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
    'm.version AS member_version,m.updated_at AS member_updated_at,p.contact,p.birthday,p.emergency_contact_name,p.emergency_contact_phone,p.nationality,p.sex,p.national_id,p.address,' +
    'COALESCE(p.version,0) AS profile_version,p.updated_at AS profile_updated_at FROM dispatch_members m LEFT JOIN member_profiles p ON p.member_id=m.id WHERE m.id=?', account.member_id).first();
  if (!row) return { account: { username: account.username, role: account.role }, member: null };
  const [{ results: files }, raceData] = await Promise.all([sql(db, "SELECT id,kind,filename,content_type,size,created_at FROM member_race_attachments WHERE member_id=? AND status='active'", account.member_id).all(), raceDataView(db, account.member_id)]);
  const file = kind => files.find(item => item.kind === kind) ?? null;
  return { account: { username: account.username, role: account.role },
    member: { ...row, active: Boolean(row.active), photo: file('athlete'), id_front: file('id_front'), id_back: file('id_back'), race_data: raceData } };
}

// 本人更新的唯一入口：驗證、版本檢查與稽核。
async function writeSelf(db, account, body) {
  const memberId = requireMemberId(account);
  const { member_version, profile_version, ...changes } = body;
  requireValue(Object.keys(changes).every(key => selfMemberKeys.includes(key) || selfProfileKeys.includes(key)), 400, msg('members.some_these_fields_cant_changed_by'));
  const current = await sql(db, 'SELECT m.name,m.nickname,p.* FROM dispatch_members m LEFT JOIN member_profiles p ON p.member_id=m.id WHERE m.id=?', memberId).first();
  const { member, profile } = selfValues(changes, current?.nickname);
  requireValue(member.name !== '' || !current?.name, 400, msg('members.name_required'));
  const columns = Object.keys(member);
  requireValue(columns.length || Object.keys(profile).length, 400, msg('members.theres_nothing_change'));
  requireValue(Number.isInteger(member_version) && Number.isInteger(profile_version), 400, msg('members.data_version_missing_refresh'));
  const now = timestamp();
  // 待送件的賽事還需要的欄位可以更正，但不能改成空白；寫入當下再確認一次。
  const blanks = raceBlanks(current, { ...member, ...profile }).length > 0;
  if (blanks) await requireNoPendingRace(db, memberId);
  const guard = (blanks ? 'NOT ' + hasPendingRace('?') + ' AND ' : '') + 'EXISTS (SELECT 1 FROM dispatch_members WHERE id=? AND version=?) AND COALESCE((SELECT version FROM member_profiles WHERE member_id=?),0)=? ' +
    'AND EXISTS (SELECT 1 FROM accounts WHERE id=? AND member_id=?) AND ' + actorGuard;
  const bindings = [...(blanks ? [memberId] : []), memberId, member_version, memberId, profile_version, account.id, memberId, ...actorBindings(account)];
  const writes = [];
  if (columns.length) writes.push(sql(db, 'UPDATE dispatch_members SET ' + columns.map(key => key + '=?').join(',') + ',updated_at=?,version=version+1 WHERE id=? AND ' + guard,
    ...Object.values(member), now, memberId, ...bindings));
  if (Object.keys(profile).length) writes.push(columns.length
    ? profileUpsert(db, memberId, profile, now, 'changes()=1', [])
    : profileUpsert(db, memberId, profile, now, guard, bindings));
  // 稽核只記欄位名稱，不記內容。
  writes.push(sql(db, "INSERT INTO audit_log(actor,occurred_at,action,target,detail) SELECT ?,?,'member.self_updated',?,? WHERE changes()=1",
    account.username, now, memberId, JSON.stringify({ fields: Object.keys(changes) })));
  const results = await db.batch(writes);
  if (blanks && results[0].meta.changes !== 1) await requireNoPendingRace(db, memberId);
  requireValue(results[0].meta.changes === 1, 409, msg('members.details_were_updated_somewhere_else_refresh'));
  return selfView(db, account);
}

async function selfApi(request, env, path, method, account) {
  const db = env.DB;
  if (path === '/api/me/home') {
    requireValue(method === 'GET', 405, msg('common.action_isnt_available_here'));
    return json(await homeSummary(env, account, requestLanguage(request)));
  }
  if (path === '/api/me') {
    if (method === 'GET') return json(await selfView(db, account));
    requireValue(method === 'PATCH', 405, msg('common.action_isnt_available_here'));
    return json(await writeSelf(db, account, await bodyOf(request)));
  }
  if (path === '/api/me/reminders' || path === '/api/me/races') {
    requireValue(method === 'GET', 405, msg('common.action_isnt_available_here'));
    return path === '/api/me/races' ? ownRacesApi(request, db, account) : json(await selfReminders(db, account));
  }
  if (path === '/api/me/race-data' || path === '/api/me/race-data/clear') return raceDataApi(request, env, method, account, path.endsWith('/clear'));
  // 選手證照片與證件正反面共用；?kind= 指定種類，預設選手證照片。
  const match = path.match(/^\/api\/me\/photo(?:\/([a-f0-9-]{36}))?$/);
  requireValue(match, 404, msg('common.feature_wasnt_found'));
  const memberId = requireMemberId(account);
  if (!match[1]) {
    requireValue(method === 'POST', 405, msg('common.action_isnt_available_here'));
    const kind = new URL(request.url).searchParams.get('kind') ?? 'athlete';
    requireValue(raceFileKinds.includes(kind), 400, msg('members.choose_file_kind'));
    requireAttachmentBucket(env);
    await rateLimit(db, [['member-photo:' + account.id, 30]]);
    await storeRaceAttachment(env, db, memberId, { member_id: memberId }, await validatedAttachmentUpload(request, { label: raceFileLabels[kind] }), account.username, kind);
    return json(await selfView(db, account), 201);
  }
  const attachment = await raceAttachmentRow(db, match[1]);
  // 他人照片與不存在的照片回應相同。
  requireValue(attachment && attachment.member_id === memberId, 404, msg('common.race_photo_not_found'));
  if (method === 'GET') return downloadRaceAttachment(env, attachment, new URL(request.url).searchParams.get('inline') === '1');
  requireValue(method === 'DELETE', 405, msg('common.action_isnt_available_here'));
  requireSameOrigin(request);
  await deleteRaceAttachment(env, db, attachment, account.username, memberId);
  return json(await selfView(db, account));
}
