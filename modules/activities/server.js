// 活動：隊員查看與報名、幹部管理、封面。報名寫入在 registrations.js。
const activityCoverUrl = activity => activity.cover_key ? '/api/activities/' + activity.id + '/cover?v=' + activity.cover_key.slice(-12, -4) : null;

// 給登入者看的內容；不含其他人的報名、人數與內部識別。
function activityView(activity, mine, now) {
  const { id, kind, category, title, description, venue, start_date, start_time, end_date, end_time, registration_opens_at, registration_closes_at } = activity;
  return { id, kind, category, title, description, venue, start_date, start_time, end_date, end_time, registration_opens_at, registration_closes_at, fee: activityFeeView(activity), my_fee: mine?.status === 'joined' && mine.fee_amount !== null ? { name: mine.fee_option_name, amount: mine.fee_amount } : null,
    modification_closes_at: activity.modification_closes_at ?? registration_closes_at, cover_url: activityCoverUrl(activity),
    my_status: mine?.status ?? null, my_version: mine?.version ?? 0, ...activityWindow(activity, mine?.status ?? null, now) };
}

// 已發布與已取消的活動；memberId 可為 null（沒有連結主檔的帳號只能看）。
async function memberActivities(db, memberId, now = timestamp()) {
  const { results } = await sql(db, 'SELECT ' + activityColumns + ',g.status AS my_status,g.version AS my_version,g.fee_option_name AS my_fee_name,g.fee_amount AS my_fee_amount' + activityFrom +
    "LEFT JOIN activity_registrations g ON g.activity_id=a.id AND g.member_id=? WHERE a.status<>'draft' ORDER BY a.start_date IS NULL,a.start_date DESC,a.created_at DESC LIMIT 200", memberId).all();
  return results.map(row => activityView(row, row.my_status && { status: row.my_status, version: row.my_version, fee_option_name: row.my_fee_name, fee_amount: row.my_fee_amount }, now));
}

async function memberActivityDetail(db, id, memberId) {
  const activity = await activityRow(db, id);
  requireValue(activity.status !== 'draft', 404, '找不到活動。');
  const mine = memberId && await sql(db, 'SELECT status,version,fee_option_name,fee_amount FROM activity_registrations WHERE activity_id=? AND member_id=?', id, memberId).first();
  const now = timestamp();
  const view = { ...activityView(activity, mine, now), export: mine?.status === 'joined' && activity.start_date ? calendarExport(activityEvent(activity, now), taipeiToday(now)) : null };
  if (!activity.race_id || !memberId) return view;
  // 賽事另附本人資料是否齊全：只有欄位名稱，不含內容。missing 會擋住報名；later 可報名後再補。
  const { fields, photo } = await memberRaceFields(db, memberId);
  const missing = ownMissing(fields, true);
  const ready = fields.filter(field => field.profile_source && !field.missing && (nationalIdRequested || field.field_id !== 'national_id')).map(field => field.label);
  return { ...view, race: { ready: [...ready, ...(photo ? ['參賽照片'] : [])], missing, later: photo ? [] : ['參賽照片'] } };
}

async function activityCover(env, activity) {
  requireValue(activity.cover_key, 404, '這個活動沒有封面。');
  const object = await requireAttachmentBucket(env).get(activity.cover_key);
  requireValue(object, 404, '找不到封面圖片。');
  return new Response(object.body, { headers: { ...privateHeaders, 'Content-Type': activity.cover_type, 'Content-Length': String(activity.cover_size), 'Content-Security-Policy': 'sandbox',
    'Cache-Control': 'private, max-age=86400' } });
}

// /api/activities（登入即可看）與 /api/me/activities（本人報名）
async function activityApi(request, env, path, method, account) {
  const db = env.DB;
  const memberId = account.member_id ?? null;
  if (path === '/api/activities') {
    requireValue(method === 'GET', 405, '此操作不適用。');
    return json({ today: taipeiToday(timestamp()), can_register: Boolean(memberId), activities: await memberActivities(db, memberId) });
  }
  const match = path.match(/^\/api\/(me\/)?activities\/([a-f0-9-]{36})(?:\/(cover|registration))?$/);
  requireValue(match && Boolean(match[1]) === (match[3] === 'registration'), 404, '找不到此功能。');
  const [, own, id, sub] = match;
  if (own) {
    requireValue(method === 'PUT', 405, '此操作不適用。');
    await registerSelf(db, account, id, await bodyOf(request));
    return json({ activity: await memberActivityDetail(db, id, memberId) });
  }
  requireValue(method === 'GET', 405, '此操作不適用。');
  if (sub === 'cover') {
    const activity = await activityRow(db, id);
    if (activity.status === 'draft') await requireActivityAccess(db, account, activity);
    return activityCover(env, activity);
  }
  return json({ today: taipeiToday(timestamp()), can_register: Boolean(memberId), activity: await memberActivityDetail(db, id, memberId) });
}

// ---- 幹部管理 ----
// 一般活動需要 activity；賽事需要 race，或被指派為該場賽務。兩者互不包含。
async function requireActivityAccess(db, account, activity) {
  if (activity.kind === 'general') return requirePermission(account, 'activity');
  if (!can(account, 'race')) requireValue(isStaff(account) && await sql(db, 'SELECT 1 FROM race_officers WHERE race_id=? AND account_id=?', activity.race_id, account.id).first(), 403, '需要「賽務管理」權限，或被指派為這場賽事的賽務。');
}
const canManageActivities = account => can(account, 'activity', 'race') || account.role === 'admin' && Boolean(account.race_officer);

async function activityData(db, body, prior) {
  const optionalDate = (value, label) => value ? requiredDate(value, label) : null;
  const optionalTime = (value, label) => { requireValue(!value || typeof value === 'string' && timeOk(value), 400, '請確認' + label + '。'); return value || null; };
  const optionalMoment = (value, label) => value ? taipeiMoment(value, label) : null;
  const data = { title: requiredText(body.title, 120, '活動名稱'), category_id: body.category_id || null, description: shortText(body.description, '活動說明', 3000), venue: shortText(body.venue, '地點', 200),
    start_date: optionalDate(body.start_date, '開始日期'), start_time: optionalTime(body.start_time, '開始時間'), end_date: optionalDate(body.end_date, '結束日期'), end_time: optionalTime(body.end_time, '結束時間'),
    registration_opens_at: optionalMoment(body.registration_opens_at, '報名開放時間'), registration_closes_at: optionalMoment(body.registration_closes_at, '報名截止時間'), modification_closes_at: optionalMoment(body.modification_closes_at, '修改期限') };
  const last = data.end_date ?? data.start_date;
  requireValue(data.start_date || !data.start_time && !data.end_date, 400, '請先填寫開始日期。');
  requireValue(!data.end_date || data.end_date >= data.start_date, 400, '結束日期不可早於開始日期。');
  requireValue(!data.end_time || data.start_time && (last > data.start_date || data.end_time > data.start_time), 400, '結束時間須晚於開始時間。');
  requireValue(!data.registration_opens_at || !data.registration_closes_at || data.registration_opens_at < data.registration_closes_at, 400, '報名開放時間須早於截止時間。');
  for (const [key, label] of [['registration_closes_at', '報名截止時間'], ['modification_closes_at', '修改期限']]) {
    requireValue(!data[key] || !last || data[key] <= taipeiTime(last, '23:59'), 400, label + '不可晚於活動結束當天。');
  }
  requireValue(!data.modification_closes_at || data.registration_closes_at, 400, '請先填寫報名截止時間。');
  requireValue(prior?.status !== 'published' || data.registration_closes_at, 400, '已發布的活動須有報名截止時間。');
  if (data.category_id && data.category_id !== prior?.category_id) {
    requireValue(await sql(db, 'SELECT 1 FROM activity_categories WHERE id=? AND active=1', data.category_id).first(), 400, '請選擇啟用中的分類。');
  }
  return data;
}

// 新增活動。賽事可同時建立新的賽事，或連結既有賽事：原名單成為「已參加」，保留編號、組別、賽務指派與照片，來源記為 link，不通知也不視為新報名。
async function createActivity(db, body, account) {
  requireValue(['general', 'race'].includes(body.kind), 400, '請選擇活動類型。');
  requirePermission(account, body.kind === 'race' ? 'race' : 'activity');
  const data = await activityData(db, body);
  const now = timestamp();
  const id = crypto.randomUUID();
  const columns = Object.keys(data);
  const existing = body.kind === 'race' && body.race_id ? await draftRace(db, body.race_id) : null;
  requireValue(!existing?.activity_id, 409, '這場賽事已經連結活動。');
  const raceId = existing?.id ?? crypto.randomUUID();
  const writes = [
    sql(db, 'INSERT INTO activities (id,kind,' + columns.join(',') + ',created_at,updated_at) SELECT ?,?,' + '?,'.repeat(columns.length) + '?,? WHERE ' + (existing ? 'EXISTS (SELECT 1 FROM race_events WHERE id=? AND activity_id IS NULL) AND ' : '') + actorGuard,
      id, body.kind, ...Object.values(data), now, now, ...(existing ? [existing.id] : []), ...actorBindings(account)),
    auditAfterWrite(db, account, ['activity.created', ...(existing ? ['activity.race_linked'] : [])], id),
  ];
  const created = 'EXISTS (SELECT 1 FROM activities WHERE id=?)';
  if (body.kind === 'race') writes.push(existing
    ? sql(db, 'UPDATE race_events SET activity_id=?,name=?,updated_at=?,version=version+1 WHERE id=? AND activity_id IS NULL AND ' + created, id, data.title, now, raceId, id)
    : sql(db, 'INSERT INTO race_events (id,name,groups_json,activity_id,created_at,updated_at) SELECT ?,?,?,?,?,? WHERE ' + created, raceId, data.title, JSON.stringify(defaultRaceGroups), id, now, now, id));
  if (existing) writes.push(
    sql(db, "INSERT INTO activity_registrations (activity_id,member_id,status,responded_at,updated_at) SELECT r.activity_id,e.member_id,'joined',COALESCE(e.responded_at,e.created_at),? FROM race_entries e JOIN race_events r ON r.id=e.race_id WHERE r.activity_id=?", now, id),
    sql(db, "INSERT INTO activity_registration_changes (activity_id,member_id,registration_version,previous_status,next_status,source,changed_at,actor_account_id) SELECT activity_id,member_id,version,NULL,status,'link',?,? FROM activity_registrations WHERE activity_id=?", now, account.id, id));
  const results = await db.batch(writes);
  requireValue(results[0].meta.changes === 1, 409, '賽事已被連結或帳號狀態已變更，請重新整理。');
  return id;
}

async function updateActivity(env, activity, body, account) {
  const db = env.DB;
  requireValue(activity.status !== 'cancelled', 409, '活動已取消；要修改請先恢復舉行。');
  requireValue(body.kind === undefined || body.kind === activity.kind, 400, '活動類型建立後不能變更。');
  const data = await activityData(db, body, activity);
  const now = timestamp();
  // 自動通知：表單有獨立的勾選；沒帶時，改了報名時間又選擇不通知即關閉。改過報名時間或重新開啟時，只通知之後才到期的事件。
  requireValue(body.auto_notify === undefined || typeof body.auto_notify === 'boolean', 400, '請指定是否自動通知。');
  const timed = ['registration_opens_at', 'registration_closes_at'].some(key => data[key] !== activity[key]);
  const automatic = body.auto_notify ?? (Boolean(activity.auto_notify_from) && (!timed || notifyWanted(body)));
  data.auto_notify_from = activity.status !== 'published' ? activity.auto_notify_from : !automatic ? null : timed || !activity.auto_notify_from ? now : activity.auto_notify_from;
  const columns = Object.keys(data);
  await commitChange(db, sql(db, 'UPDATE activities SET ' + columns.map(key => key + '=?,').join('') + 'updated_at=?,version=version+1 WHERE id=? AND version=? AND status=? AND ' + actorGuard,
    ...Object.values(data), now, activity.id, body.version ?? 0, activity.status, ...actorBindings(account)), account, ['activity.updated'], activity.id, undefined,
    [...(activity.race_id && data.title !== activity.race_name ? [sql(db, 'UPDATE race_events SET name=?,updated_at=?,version=version+1 WHERE activity_id=? AND EXISTS (SELECT 1 FROM activities WHERE id=? AND version=? AND title=?)', data.title, now, activity.id, activity.id, (body.version ?? 0) + 1, data.title)] : []), feeNameSync(db, 'activity', activity.id)]);
  const moved = ['start_date', 'start_time', 'end_date', 'end_time', 'venue'].some(key => data[key] !== activity[key]);
  if (activity.status === 'published' && moved && notifyWanted(body)) await notify(env, { members: await joinedMembers(db, activity.id), type: 'activity.changed', title: '活動時間或地點異動',
    body: '「' + data.title + '」' + activityWhen(data) + '。', url: '/activities?id=' + activity.id, key: 'activity.changed:' + activity.id + ':' + activity.version });
}
const joinedMembers = async (db, id) => (await sql(db, "SELECT member_id FROM activity_registrations WHERE activity_id=? AND status='joined'", id).all()).results.map(row => row.member_id);
const activityWhen = ({ start_date, start_time, venue }) => (start_date ? ' ' + dateLabel(start_date) + (start_time ?? '') : ' 日期待公布') + (venue ? '，' + venue : '');

async function changeActivityStatus(env, activity, body, account) {
  const db = env.DB;
  const wanted = notifyWanted(body);
  requireValue({ draft: ['published'], published: ['cancelled'], cancelled: ['published'] }[activity.status].includes(body.status), 409, '活動狀態已變更，請重新整理。');
  requireValue(activity.registration_closes_at, 400, '發布前請先設定報名截止時間。');
  const now = timestamp();
  const cancelled = body.status === 'cancelled';
  await commitChange(db, sql(db, 'UPDATE activities SET status=?,cancelled_at=?,auto_notify_from=?,updated_at=?,version=version+1 WHERE id=? AND version=? AND ' + actorGuard, body.status, cancelled ? now : null, wanted && !cancelled ? now : null, now, activity.id, body.version ?? 0, ...actorBindings(account)),
    account, [cancelled ? 'activity.cancelled' : activity.status === 'draft' ? 'activity.published' : 'activity.restored'], activity.id, undefined,
    // 整場取消時未繳的應收一併取消，已登記的保留並標記待財務處理；恢復舉行時依原報名方案恢復。
    activityFeeSync(db, activity.id, { reason: 'activity_status', account, now }));
  if (!wanted) return;
  const common = { url: '/activities?id=' + activity.id, key: 'activity.' + body.status + ':' + activity.id + ':' + activity.version };
  const where = '「' + activity.title + '」' + activityWhen(activity) + '。';
  if (activity.status !== 'draft') await notify(env, { ...common, members: await joinedMembers(db, activity.id), type: cancelled ? 'activity.cancelled' : 'activity.restored', title: cancelled ? '活動取消' : '活動恢復舉行', body: where });
  else {
    const { state } = activityWindow({ ...activity, status: 'published' }, null, now);
    if (state !== 'closed') await notify(env, { ...common, accounts: await activeMemberAccounts(db), type: 'activity.published', title: state === 'open' ? '新活動開放報名' : '新活動即將開放報名',
      body: where + (state === 'open' ? momentLabel(activity.registration_closes_at) + ' 報名截止。' : momentLabel(activity.registration_opens_at) + ' 開始報名。') });
  }
}

async function deleteActivity(env, activity, body, account) {
  const db = env.DB;
  const removable = "EXISTS (SELECT 1 FROM activities a WHERE a.id=? AND a.version=? AND a.status='draft' AND NOT EXISTS (SELECT 1 FROM activity_registrations g WHERE g.activity_id=a.id)) AND " + actorGuard;
  const bindings = [activity.id, body.version ?? 0, ...actorBindings(account)];
  // 連同建立的賽事會保留為未連結賽事。
  const results = await db.batch([
    sql(db, 'UPDATE race_events SET activity_id=NULL,version=version+1 WHERE activity_id=? AND ' + removable, activity.id, ...bindings),
    ...feeRuleRemoval(db, 'activity', activity.id, activityFeeOf(activity)?.fee_id ?? '', removable, bindings),
    sql(db, 'DELETE FROM activities WHERE id=? AND ' + removable, activity.id, ...bindings),
    auditAfterWrite(db, account, ['activity.deleted'], activity.title),
  ]);
  requireValue(results.at(-2).meta.changes === 1, 409, '只能刪除沒有任何報名紀錄的草稿；其他活動請改為取消，以保留紀錄。');
  if (activity.cover_key) await deleteCoverObject(env, activity.cover_key);
}

const deleteCoverObject = async (env, key) => { try { await env.ATTACHMENTS?.delete(key); } catch (error) { console.error('Activity cover cleanup failed', error?.name); } };
const activityCoverTypes = { 'image/jpeg': raceAttachmentTypes['image/jpeg'], 'image/png': raceAttachmentTypes['image/png'] };
async function changeActivityCover(request, env, method, activity, account) {
  const db = env.DB;
  let cover = [null, null, null];
  if (method === 'POST') {
    const bucket = requireAttachmentBucket(env);
    const { bytes, contentType, extension } = await validatedAttachmentUpload(request, { label: '封面圖片', types: activityCoverTypes });
    cover = ['activity-covers/' + crypto.randomUUID() + '.' + extension, contentType, bytes.length];
    await bucket.put(cover[0], bytes, { httpMetadata: { contentType } });
  } else requireSameOrigin(request);
  try {
    await commitChange(db, sql(db, 'UPDATE activities SET cover_key=?,cover_type=?,cover_size=?,updated_at=?,version=version+1 WHERE id=? AND version=? AND ' + actorGuard, ...cover, timestamp(), activity.id, activity.version, ...actorBindings(account)),
      account, ['activity.cover_updated'], activity.id);
  } catch (error) { if (cover[0]) await deleteCoverObject(env, cover[0]); throw error; }
  if (activity.cover_key) await deleteCoverObject(env, activity.cover_key);
}

// 管理用報名名單：只有編號與暱稱，賽務資料一律在賽事管理查看。
async function activityRoster(db, activity, account) {
  const { results } = await sql(db, 'SELECT m.id AS member_id,m.serial_no,m.name,m.nickname,m.active,EXISTS (SELECT 1 FROM accounts o WHERE o.member_id=m.id) AS registered,g.status,g.version,g.updated_at,g.fee_option_name,g.fee_amount,' +
    '(g.updated_by_account_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM accounts u WHERE u.id=g.updated_by_account_id AND u.member_id=m.id)) AS by_staff ' +
    'FROM dispatch_members m LEFT JOIN activity_registrations g ON g.member_id=m.id AND g.activity_id=? WHERE m.active=1 OR g.member_id IS NOT NULL ORDER BY m.active DESC,m.serial_no', activity.id).all();
  return results.map(row => dispatchMemberView({ ...row, version: row.version ?? 0, active: Boolean(row.active), registered: Boolean(row.registered), by_staff: Boolean(row.by_staff) }, account));
}

async function staffRegistration(env, activity, body, account) {
  const db = env.DB;
  requireValue(typeof body.member_id === 'string' && ['joined', 'declined'].includes(body.status) && Number.isInteger(body.version), 400, '請選擇隊員與報名狀態。');
  requireValue(activity.status !== 'cancelled', 409, '活動已取消，名單保留供查詢，不能再增減。');
  const member = await sql(db, 'SELECT m.active,g.status,COALESCE(g.version,0) AS version FROM dispatch_members m LEFT JOIN activity_registrations g ON g.member_id=m.id AND g.activity_id=? WHERE m.id=?', activity.id, body.member_id).first();
  requireValue(member, 404, '找不到隊員資料。');
  requireValue(body.version === member.version, 409, '這位隊員的報名已更新，請重新整理後再修改。');
  requireValue(member.active || body.status === 'declined', 403, '停用的隊員不能加入新的活動。');
  if (activity.race_id) return saveRaceRoster(env, await draftRace(db, activity.race_id), { [body.status === 'joined' ? 'add' : 'remove']: [body.member_id], feeOptionId: body.fee_option_id }, account);
  const changes = await saveRegistrations(db, account, activity, [{ member_id: body.member_id, status: body.status, fee_option_id: body.fee_option_id }], { source: 'staff' });
  await notifyRegistrationChanged(env, activity, changes, timestamp());
}

const activityAdminView = activity => ({ ...activity, fee_json: undefined, fee: activityFeeView(activity), cover_key: undefined, cover_url: activityCoverUrl(activity) });
async function activityAdminDetail(db, id, account) {
  const activity = await activityRow(db, id);
  return { activity: activityAdminView(activity), categories: await categoryList(db, 'activity_categories'), members: await activityRoster(db, activity, account) };
}

// /api/admin/activities*
async function activityAdminApi(request, env, path, method, account) {
  const db = env.DB;
  requireValue(canManageActivities(account), 403, '需要「活動管理」或「賽務管理」權限，請聯絡超級管理員。');
  const category = path.match(/^\/api\/admin\/activities\/categories(?:\/([a-f0-9-]{36}))?$/);
  if (category) {
    if (method !== 'GET') requirePermission(account, 'activity');
    return categoryApi(db, method, category[1], method === 'GET' ? undefined : await bodyOf(request), account, { table: 'activity_categories', event: 'activity_category' });
  }
  const match = path.match(/^\/api\/admin\/activities(?:\/([a-f0-9-]{36})(?:\/(status|cover|registrations|fees|charges))?)?$/);
  requireValue(match, 404, '找不到此功能。');
  const [, id, sub] = match;
  if (!id) {
    if (method === 'POST') return json(await activityAdminDetail(db, await createActivity(db, await bodyOf(request), account), account), 201);
    requireValue(method === 'GET', 405, '此操作不適用。');
    const race = can(account, 'race');
    const { results } = await sql(db, 'SELECT ' + activityColumns + ",(SELECT count(*) FROM activity_registrations g WHERE g.activity_id=a.id AND g.status='joined') AS joined_count" + activityFrom +
      "WHERE (a.kind='general' AND ?) OR (a.kind='race' AND (? OR EXISTS (SELECT 1 FROM race_officers o WHERE o.race_id=r.id AND o.account_id=?))) ORDER BY a.status='cancelled',a.start_date IS NULL,a.start_date DESC,a.created_at DESC",
      Number(can(account, 'activity')), Number(race), account.id).all();
    const unlinked = race ? (await sql(db, "SELECT id,name FROM race_events WHERE status='draft' AND activity_id IS NULL ORDER BY updated_at DESC").all()).results : [];
    return json({ activities: results.map(activityAdminView), categories: await categoryList(db, 'activity_categories'), unlinked_races: unlinked });
  }
  const activity = await activityRow(db, id);
  await requireActivityAccess(db, account, activity);
  if (!sub && method === 'GET') return json(await activityAdminDetail(db, id, account));
  requireValue({ undefined: ['PATCH', 'DELETE'], status: ['POST'], cover: ['POST', 'DELETE'], registrations: ['PUT'], fees: ['PUT'], charges: ['POST'] }[sub].includes(method), 405, '此操作不適用。');
  if (sub === 'cover') await changeActivityCover(request, env, method, activity, account);
  else {
    const body = await bodyOf(request);
    if (sub === 'status') await changeActivityStatus(env, activity, body, account);
    else if (sub === 'registrations') await staffRegistration(env, activity, body, account);
    else if (sub === 'fees') await saveActivityFees(db, activity, body, account);
    else if (sub === 'charges') await chargeRegistrations(db, activity, body, account);
    else if (method === 'PATCH') await updateActivity(env, activity, body, account);
    else { await deleteActivity(env, activity, body, account); return json({ ok: true }); }
  }
  return json(await activityAdminDetail(db, id, account));
}
