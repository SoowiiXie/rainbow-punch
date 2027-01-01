// 活動：隊員查看與報名、幹部管理、封面。報名寫入在 registrations.js。
const activityCoverUrl = activity => activity.cover_key ? '/api/activities/' + activity.id + '/cover?v=' + activity.cover_key.slice(-12, -4) : null;

// 給登入者看的內容；不含其他人的報名、人數與內部識別。
function activityView(activity, mine, now) {
  const { id, kind, collect, category, title, description, venue, start_date, start_time, end_date, end_time, registration_opens_at, registration_closes_at } = activity;
  const last = activity.end_date ?? start_date;
  const closes = [registration_closes_at, activity.modification_closes_at].filter(Boolean).sort().at(-1);
  return { id, kind, collect, category, title, description, venue, start_date, start_time, end_date, end_time, registration_opens_at, registration_closes_at, fee: activityFeeView(activity), // 報名時記下的金額只有收費中才算數；改成免費或待定時應收已清掉。
    my_fee: activityFeeOf(activity)?.mode === 'priced' && mine?.status === 'joined' && mine.fee_amount !== null ? { name: mine.fee_option_name, amount: mine.fee_amount } : null,
    modification_closes_at: activity.modification_closes_at ?? registration_closes_at, cover_url: activityCoverUrl(activity),
    // 採買沒有活動日期：以截止時間排序，過了就算結束。
    list_date: start_date ?? (collect && registration_closes_at ? taipeiToday(registration_closes_at) : null), ended: collect ? Boolean(closes && closes <= now) : Boolean(last && last < taipeiToday(now)),
    my_status: mine?.status ?? null, my_version: mine?.version ?? 0, ...activityWindow(activity, mine?.status ?? null, now) };
}

// 已發布與已取消的活動；memberId 可為 null（沒有連結主檔的帳號只能看）。
async function memberActivities(db, memberId, now = timestamp()) {
  const { results } = await sql(db, 'SELECT ' + activityColumns + ',g.status AS my_status,g.version AS my_version,g.fee_option_name AS my_fee_name,g.fee_amount AS my_fee_amount' + activityFrom +
    "LEFT JOIN activity_registrations g ON g.activity_id=a.id AND g.member_id=? WHERE a.status<>'draft' ORDER BY a.start_date IS NULL,a.start_date DESC,a.created_at DESC LIMIT 200", memberId).all();
  return results.map(row => activityView(row, row.my_status && { status: row.my_status, version: row.my_version, fee_option_name: row.my_fee_name, fee_amount: row.my_fee_amount }, now));
}

async function memberActivityDetail(db, id, memberId, t) {
  const activity = await activityRow(db, id);
  requireValue(activity.status !== 'draft', 404, msg('activities.activity_not_found'));
  const mine = memberId && await sql(db, 'SELECT status,version,fee_option_name,fee_amount FROM activity_registrations WHERE activity_id=? AND member_id=?', id, memberId).first();
  const now = timestamp();
  const view = { ...activityView(activity, mine, now), export: mine?.status === 'joined' && activity.start_date ? calendarExport(activityEvent(activity, now), taipeiToday(now), t) : null };
  if (activity.collect) return { ...view, my_order: mine?.status === 'joined' ? (await orderLines(db, id, [memberId])).get(memberId) ?? [] : [] };
  if (!activity.race_id || !memberId) return view;
  // 賽事另附本人資料是否齊全：只有欄位名稱，不含內容。missing 會擋住報名。
  return { ...view, race: await memberRaceState(db, memberId, activity.race_id) };
}

// 詳情附上目前語言的譯文。
const translatedActivity = async (db, id, memberId, t) => (await withTranslations(db, 'activity', [await memberActivityDetail(db, id, memberId, t)], t.language.code))[0];

async function activityCover(env, activity) {
  requireValue(activity.cover_key, 404, msg('activities.activity_has_no_cover'));
  const object = await requireAttachmentBucket(env).get(activity.cover_key);
  requireValue(object, 404, msg('activities.cover_image_not_found'));
  return new Response(object.body, { headers: { ...privateHeaders, 'Content-Type': activity.cover_type, 'Content-Length': String(activity.cover_size), 'Content-Security-Policy': 'sandbox',
    'Cache-Control': 'private, max-age=86400' } });
}

// /api/activities（登入即可看）與 /api/me/activities（本人報名）
async function activityApi(request, env, path, method, account) {
  const db = env.DB;
  const memberId = account.member_id ?? null;
  const t = translator(requestLanguage(request));
  if (path === '/api/activities') {
    requireValue(method === 'GET', 405, msg('common.action_isnt_available_here'));
    return json({ today: taipeiToday(timestamp()), can_register: Boolean(memberId), activities: await withTranslations(db, 'activity', await memberActivities(db, memberId), t.language.code) });
  }
  const match = path.match(/^\/api\/(me\/)?activities\/([a-f0-9-]{36})(?:\/(cover|registration))?$/);
  requireValue(match && Boolean(match[1]) === (match[3] === 'registration'), 404, msg('common.feature_wasnt_found'));
  const [, own, id, sub] = match;
  if (own) {
    requireValue(method === 'PUT', 405, msg('common.action_isnt_available_here'));
    await registerSelf(db, account, id, await bodyOf(request));
    await settleRaceData(env);
    // owed：財務算好的本人未繳合計，只供提醒，不影響報名。
    return json({ activity: await translatedActivity(db, id, memberId, t), owed: await feeSummary(db, memberId).catch(() => null) });
  }
  requireValue(method === 'GET', 405, msg('common.action_isnt_available_here'));
  if (sub === 'cover') {
    const activity = await activityRow(db, id);
    if (activity.status === 'draft') await requireActivityAccess(db, account, activity);
    return activityCover(env, activity);
  }
  return json({ today: taipeiToday(timestamp()), can_register: Boolean(memberId), activity: await translatedActivity(db, id, memberId, t) });
}

// ---- 幹部管理 ----
// 一般活動需要 activity；賽事需要 race，或被指派為該場賽務。兩者互不包含。
async function requireActivityAccess(db, account, activity) {
  if (activity.kind === 'general') return requirePermission(account, 'activity');
  if (!can(account, 'race')) requireValue(isStaff(account) && await sql(db, 'SELECT 1 FROM race_officers WHERE race_id=? AND account_id=?', activity.race_id, account.id).first(), 403, msg('activities.need_race_management_permission_assigned_race'));
}
const canManageActivities = account => can(account, 'activity', 'race') || account.role === 'admin' && Boolean(account.race_officer);

async function activityData(db, body, prior, collect = prior?.collect) {
  // 採買與繳費只有截止時間，不填活動日期、時間與地點。
  requireValue(!collect || !['start_date', 'start_time', 'end_date', 'end_time', 'venue'].some(key => body[key]), 400, msg('activities.order_has_no_date'));
  const optionalDate = (value, label) => value ? requiredDate(value, label) : null;
  const optionalTime = (value, label) => { requireValue(!value || typeof value === 'string' && timeOk(value), 400, msg('common.check_label', { label })); return value || null; };
  const optionalMoment = (value, label) => value ? taipeiMoment(value, label) : null;
  const data = { title: requiredText(body.title, 120, msg('activities.activity_name')), category_id: body.category_id || null, description: shortText(body.description, msg('activities.activity_description'), 3000), venue: shortText(body.venue, msg('common.location'), 200),
    start_date: optionalDate(body.start_date, msg('common.start_date')), start_time: optionalTime(body.start_time, msg('common.start_time')), end_date: optionalDate(body.end_date, msg('common.end_date')), end_time: optionalTime(body.end_time, msg('common.end_time')),
    registration_opens_at: optionalMoment(body.registration_opens_at, msg('activities.registration_opens')), registration_closes_at: optionalMoment(body.registration_closes_at, msg('activities.registration_closes')), modification_closes_at: optionalMoment(body.modification_closes_at, msg('activities.change_deadline')) };
  const last = data.end_date ?? data.start_date;
  requireValue(data.start_date || !data.start_time && !data.end_date, 400, msg('activities.enter_start_date_first'));
  requireValue(!data.end_date || data.end_date >= data.start_date, 400, msg('common.end_date_cant_before_start_date'));
  requireValue(!data.end_time || data.start_time && (last > data.start_date || data.end_time > data.start_time), 400, msg('activities.end_time_must_after_start_time'));
  requireValue(!data.registration_opens_at || !data.registration_closes_at || data.registration_opens_at < data.registration_closes_at, 400, msg('activities.registration_must_open_before_closes'));
  for (const [key, label] of [['registration_closes_at', msg('activities.registration_closes')], ['modification_closes_at', msg('activities.change_deadline')]]) {
    requireValue(!data[key] || !last || data[key] <= taipeiTime(last, '23:59'), 400, msg('activities.label_cant_later_than_day_activity', { label }));
  }
  requireValue(!data.modification_closes_at || data.registration_closes_at, 400, msg('activities.enter_when_registration_closes_first'));
  requireValue(prior?.status !== 'published' || data.registration_closes_at, 400, msg('activities.published_activities_need_registration_closing_t'));
  if (data.category_id && data.category_id !== prior?.category_id) {
    requireValue(await sql(db, 'SELECT 1 FROM activity_categories WHERE id=? AND active=1', data.category_id).first(), 400, msg('activities.choose_active_category'));
  }
  return data;
}

// 新增活動。賽事可同時建立新的賽事，或連結既有賽事：原名單成為「已參加」，保留編號、組別、賽務指派與照片，來源記為 link，不通知也不視為新報名。
async function createActivity(env, body, account) {
  const db = env.DB;
  requireValue(['general', 'race'].includes(body.kind) && [undefined, null, 'order'].includes(body.collect) && (!body.collect || body.kind === 'general'), 400, msg('activities.choose_activity_type'));
  requirePermission(account, body.kind === 'race' ? 'race' : 'activity');
  const data = { ...await activityData(db, body, undefined, body.collect), collect: body.collect ?? null };
  const now = timestamp();
  const id = crypto.randomUUID();
  const columns = Object.keys(data);
  const existing = body.kind === 'race' && body.race_id ? await draftRace(db, body.race_id) : null;
  requireValue(!existing?.activity_id, 409, msg('activities.race_already_linked_activity'));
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
  requireValue(results[0].meta.changes === 1, 409, msg('activities.race_already_linked_account_status_changed'));
  const translation_status = await autoTranslateContent(env, account, 'activity', id, { title: data.title, body: data.description }, body.translate);
  return { id, translation_status };
}

async function updateActivity(env, activity, body, account) {
  const db = env.DB;
  requireValue(activity.status !== 'cancelled', 409, msg('activities.activity_cancelled_restore_before_editing'));
  requireValue((body.kind === undefined || body.kind === activity.kind) && (body.collect === undefined || body.collect === activity.collect), 400, msg('activities.activity_type_cant_changed_after_its'));
  const data = await activityData(db, body, activity);
  const now = timestamp();
  // 自動通知：表單有獨立的勾選；沒帶時，改了報名時間又選擇不通知即關閉。改過報名時間或重新開啟時，只通知之後才到期的事件。
  requireValue(body.auto_notify === undefined || typeof body.auto_notify === 'boolean', 400, msg('common.specify_whether_notify_automatically'));
  const timed = ['registration_opens_at', 'registration_closes_at'].some(key => data[key] !== activity[key]);
  const automatic = body.auto_notify ?? (Boolean(activity.auto_notify_from) && (!timed || notifyWanted(body)));
  data.auto_notify_from = activity.status !== 'published' ? activity.auto_notify_from : !automatic ? null : timed || !activity.auto_notify_from ? now : activity.auto_notify_from;
  const columns = Object.keys(data);
  await commitChange(db, sql(db, 'UPDATE activities SET ' + columns.map(key => key + '=?,').join('') + 'updated_at=?,version=version+1 WHERE id=? AND version=? AND status=? AND ' + actorGuard,
    ...Object.values(data), now, activity.id, body.version ?? 0, activity.status, ...actorBindings(account)), account, ['activity.updated'], activity.id, undefined,
    [...(activity.race_id && data.title !== activity.race_name ? [sql(db, 'UPDATE race_events SET name=?,updated_at=?,version=version+1 WHERE activity_id=? AND EXISTS (SELECT 1 FROM activities WHERE id=? AND version=? AND title=?)', data.title, now, activity.id, activity.id, (body.version ?? 0) + 1, data.title)] : []), feeNameSync(db, 'activity', activity.id)]);
  const translation_status = await autoTranslateContent(env, account, 'activity', activity.id, { title: data.title, body: data.description }, body.translate, data.title !== activity.title || data.description !== activity.description);
  const moved = ['start_date', 'start_time', 'end_date', 'end_time', 'venue'].some(key => data[key] !== activity[key]);
  if (activity.status === 'published' && moved && notifyWanted(body)) await notify(env, { members: await joinedMembers(db, activity.id), type: 'activity.changed', title: '活動時間或地點異動',
    body: '「' + data.title + '」' + activityWhen(data) + '。', url: '/activities?id=' + activity.id, key: 'activity.changed:' + activity.id + ':' + activity.version });
  return translation_status;
}
const joinedMembers = async (db, id) => (await sql(db, "SELECT member_id FROM activity_registrations WHERE activity_id=? AND status='joined'", id).all()).results.map(row => row.member_id);
const activityWhen = ({ collect, start_date, start_time, venue }) => collect ? '' : (start_date ? ' ' + dateLabel(start_date) + (start_time ?? '') : ' 日期待公布') + (venue ? '，' + venue : '');

async function changeActivityStatus(env, activity, body, account) {
  const db = env.DB;
  const wanted = notifyWanted(body);
  requireValue({ draft: ['published'], published: ['cancelled'], cancelled: ['published'] }[activity.status].includes(body.status), 409, msg('activities.activity_status_has_changed_refresh'));
  requireValue(activity.registration_closes_at, 400, msg('activities.set_when_registration_closes_before_publishing'));
  requireValue(!activity.collect || activityFeeOf(activity)?.items.length, 400, msg('activities.order_add_items_first'));
  const now = timestamp();
  const cancelled = body.status === 'cancelled';
  await commitChange(db, sql(db, 'UPDATE activities SET status=?,cancelled_at=?,auto_notify_from=?,updated_at=?,version=version+1 WHERE id=? AND version=? AND ' + actorGuard, body.status, cancelled ? now : null, wanted && !cancelled ? now : null, now, activity.id, body.version ?? 0, ...actorBindings(account)),
    account, [cancelled ? 'activity.cancelled' : activity.status === 'draft' ? 'activity.published' : 'activity.restored'], activity.id, undefined,
    // 整場取消時未繳的應收一併取消，已登記的保留並標記待財務處理；恢復舉行時依原報名方案恢復。
    [...activityFeeSync(db, activity.id, { reason: 'activity_status', account, now }),
      ...(cancelled && activity.race_id ? [markRaceDataClear(db, now, 'SELECT member_id FROM race_entries WHERE race_id=?', [activity.race_id], "EXISTS (SELECT 1 FROM activities WHERE id=? AND status='cancelled' AND cancelled_at=?)", [activity.id, now])] : [])]);
  if (cancelled && activity.race_id) await settleRaceData(env);
  if (!wanted) return;
  const common = { url: '/activities?id=' + activity.id, key: 'activity.' + body.status + ':' + activity.id + ':' + activity.version };
  const where = '「' + activity.title + '」' + activityWhen(activity) + '。';
  if (activity.status !== 'draft') await notify(env, { ...common, members: await joinedMembers(db, activity.id), type: cancelled ? 'activity.cancelled' : 'activity.restored', title: activity.collect ? cancelled ? '採買取消' : '採買恢復登記' : cancelled ? '活動取消' : '活動恢復舉行', body: where });
  else {
    const { state } = activityWindow({ ...activity, status: 'published' }, null, now);
    if (state !== 'closed') await notify(env, { ...common, accounts: await activeMemberAccounts(db), type: 'activity.published', title: activity.collect ? state === 'open' ? '採買開放登記' : '採買即將開放登記' : state === 'open' ? '新活動開放報名' : '新活動即將開放報名',
      body: where + (state === 'open' ? momentLabel(activity.registration_closes_at) + (activity.collect ? ' 登記截止。' : ' 報名截止。') : momentLabel(activity.registration_opens_at) + (activity.collect ? ' 開始登記。' : ' 開始報名。')) });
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
  requireValue(results.at(-2).meta.changes === 1, 409, msg('activities.only_drafts_without_any_registrations_can'));
  if (activity.cover_key) await deleteCoverObject(env, activity.cover_key);
}

const deleteCoverObject = async (env, key) => { try { await env.ATTACHMENTS?.delete(key); } catch (error) { console.error('Activity cover cleanup failed', error?.name); } };
const activityCoverTypes = { 'image/jpeg': raceAttachmentTypes['image/jpeg'], 'image/png': raceAttachmentTypes['image/png'] };
async function changeActivityCover(request, env, method, activity, account) {
  const db = env.DB;
  let cover = [null, null, null];
  if (method === 'POST') {
    const bucket = requireAttachmentBucket(env);
    const { bytes, contentType, extension } = await validatedAttachmentUpload(request, { label: msg('activities.cover_image'), types: activityCoverTypes });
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
  const charged = activityFeeOf(activity)?.mode === 'priced';
  return results.map(row => dispatchMemberView({ ...row, ...(charged ? {} : { fee_option_name: null, fee_amount: null }), version: row.version ?? 0, active: Boolean(row.active), registered: Boolean(row.registered), by_staff: Boolean(row.by_staff) }, account));
}

async function staffRegistration(env, activity, body, account) {
  const db = env.DB;
  requireValue(typeof body.member_id === 'string' && ['joined', 'declined'].includes(body.status) && Number.isInteger(body.version), 400, msg('activities.choose_member_registration_status'));
  requireValue(activity.status !== 'cancelled', 409, msg('common.activity_was_cancelled_list_kept_for'));
  const member = await sql(db, 'SELECT m.active,g.status,COALESCE(g.version,0) AS version FROM dispatch_members m LEFT JOIN activity_registrations g ON g.member_id=m.id AND g.activity_id=? WHERE m.id=?', activity.id, body.member_id).first();
  requireValue(member, 404, msg('common.member_record_not_found'));
  requireValue(body.version === member.version, 409, msg('activities.members_registration_was_updated_refresh_before'));
  requireValue(member.active || body.status === 'declined', 403, msg('activities.inactive_members_cant_join_new_activities'));
  if (activity.race_id) return saveRaceRoster(env, await draftRace(db, activity.race_id), { [body.status === 'joined' ? 'add' : 'remove']: [body.member_id], feeOptionId: body.fee_option_id }, account);
  const changes = await saveRegistrations(db, account, activity, [{ member_id: body.member_id, status: body.status, fee_option_id: body.fee_option_id, lines: body.lines, fee_amount: body.fee_amount }], { source: 'staff' });
  await notifyRegistrationChanged(env, activity, changes, timestamp());
}

const activityAdminView = activity => ({ ...activity, fee_json: undefined, fee: activityFeeView(activity), cover_key: undefined, cover_url: activityCoverUrl(activity) });
async function activityAdminDetail(db, id, account) {
  const activity = await activityRow(db, id);
  const members = await activityRoster(db, activity, account);
  const detail = { activity: activityAdminView(activity), categories: await categoryList(db, 'activity_categories'), members };
  if (!activity.collect) return detail;
  // 採買：統計、每個人的明細，以及這筆是否已登記繳費（不含方式、末五碼與證明）。
  const report = await orderReport(db, activity);
  return { ...detail, orders: report.summary, members: members.map(member => ({ ...member, lines: report.lines.get(member.member_id) ?? [], paid: Boolean(report.entries.get(member.member_id)?.paid) })) };
}

// /api/admin/activities*
async function activityAdminApi(request, env, path, method, account) {
  const db = env.DB;
  requireValue(canManageActivities(account), 403, msg('activities.need_activity_management_race_management_permiss'));
  const category = path.match(/^\/api\/admin\/activities\/categories(?:\/([a-f0-9-]{36}))?$/);
  if (category) {
    if (method !== 'GET') requirePermission(account, 'activity');
    return categoryApi(db, method, category[1], method === 'GET' ? undefined : await bodyOf(request), account, { table: 'activity_categories', event: 'activity_category' });
  }
  const match = path.match(/^\/api\/admin\/activities(?:\/([a-f0-9-]{36})(?:\/(status|cover|registrations|fees|charges|orders))?)?$/);
  requireValue(match, 404, msg('common.feature_wasnt_found'));
  const [, id, sub] = match;
  if (!id) {
    if (method === 'POST') {
      const { id, translation_status } = await createActivity(env, await bodyOf(request), account);
      return json({ ...await activityAdminDetail(db, id, account), translation_status }, 201);
    }
    requireValue(method === 'GET', 405, msg('common.action_isnt_available_here'));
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
  requireValue({ undefined: ['PATCH', 'DELETE'], status: ['POST'], cover: ['POST', 'DELETE'], registrations: ['PUT'], fees: ['PUT'], charges: ['POST'], orders: ['GET'] }[sub].includes(method), 405, msg('common.action_isnt_available_here'));
  if (sub === 'orders') {
    requireValue(activity.collect, 404, msg('common.feature_wasnt_found'));
    return orderCsv(db, activity, (await activityAdminDetail(db, id, account)).members, account);
  }
  let translation_status;
  if (sub === 'cover') await changeActivityCover(request, env, method, activity, account);
  else {
    const body = await bodyOf(request);
    if (sub === 'status') await changeActivityStatus(env, activity, body, account);
    else if (sub === 'registrations') await staffRegistration(env, activity, body, account);
    else if (sub === 'fees') await saveActivityFees(db, activity, body, account);
    else if (sub === 'charges') await chargeRegistrations(db, activity, body, account);
    else if (method === 'PATCH') translation_status = await updateActivity(env, activity, body, account);
    else { await deleteActivity(env, activity, body, account); return json({ ok: true }); }
  }
  return json({ ...await activityAdminDetail(db, id, account), ...(translation_status ? { translation_status } : {}) });
}
