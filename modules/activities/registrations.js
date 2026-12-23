// 報名狀態的唯一寫入入口。一般活動與已連結的賽事都經過這裡；賽事名單 race_entries 由報名狀態推導，在同一交易內更新。
const activityColumns = 'a.*,c.name AS category,r.id AS race_id,r.name AS race_name,' + activityFeeColumn;
const activityFrom = ' FROM activities a LEFT JOIN activity_categories c ON c.id=a.category_id LEFT JOIN race_events r ON r.activity_id=a.id ';

async function activityRow(db, id) {
  const activity = await sql(db, 'SELECT ' + activityColumns + activityFrom + 'WHERE a.id=?', id).first();
  requireValue(activity, 404, msg('activities.activity_not_found'));
  return activity;
}

// 本人目前能做什麼。mine 為本人的報名狀態（joined／declined／null）。
// 首次回覆看報名截止；已回覆過的人在修改期限內可以取消或重新參加。修改期限未另設時與報名截止相同。
function activityWindow(activity, mine, now) {
  const closes = activity.registration_closes_at;
  const opened = activity.status === 'published' && (!activity.registration_opens_at || activity.registration_opens_at <= now);
  const registering = opened && closes > now;
  const modifiable = opened && (activity.modification_closes_at ?? closes) > now;
  const state = activity.status !== 'published' ? activity.status : !opened ? 'not_open' : registering ? 'open' : 'closed';
  return { state, can_join: mine !== 'joined' && (registering || Boolean(mine) && modifiable), can_decline: mine !== 'declined' && (mine === 'joined' ? modifiable : registering) };
}

// wanted：[{ member_id, status, entry_id?, fee_option_id? }]。狀態沒變的略過，回傳實際變更。整批一起成功或失敗：
// 1. 活動版本與每人的報名版本都沒被別人改過才寫入；2. 每個變化寫一列異動紀錄；3. 賽事名單依寫入後的報名狀態增減；4. 應收依報名狀態與當下方案更新。
// source：member 本人、staff 幹部、mcp 站主。condition 為呼叫端額外要在同一交易確認的條件。
async function saveRegistrations(db, account, activity, wanted, { source, condition = '1', bindings = [], sample = false }) {
  const now = timestamp();
  const prior = new Map((await sql(db, 'SELECT member_id,status,version,fee_option_id,fee_option_name,fee_amount FROM activity_registrations WHERE activity_id=? AND member_id IN (SELECT value FROM json_each(?))',
    activity.id, JSON.stringify(wanted.map(item => item.member_id))).all()).results.map(row => [row.member_id, row]));
  const changes = wanted.filter(item => prior.get(item.member_id)?.status !== item.status).map(item => {
    const before = prior.get(item.member_id);
    // 參加時保存當下的方案與金額；取消時把原本的方案留在異動紀錄。
    const option = item.status === 'joined' ? activityFeeChoice(activity, item.fee_option_id) : { id: before?.fee_option_id, name: before?.fee_option_name, amount: before?.fee_amount };
    return { member_id: item.member_id, status: item.status, previous: before?.status ?? null, version: before?.version ?? 0, entry_id: item.entry_id ?? crypto.randomUUID(),
      fee_option_id: option?.id ?? null, fee_option_name: option?.name ?? null, fee_amount: option?.amount ?? null };
  });
  if (!changes.length) return [];
  // 賽事報名：資料不齊就不成立，也不會產生應收；下方寫入條件再確認一次，避免同時清除或修改資料。
  const joining = activity.race_id && !sample ? changes.filter(item => item.status === 'joined').map(item => item.member_id) : [];
  await requireRaceReady(db, joining, { self: source === 'member' });
  const payload = JSON.stringify(changes);
  const field = name => "json_extract(e.value,'$." + name + "')";
  const actor = [account.username, now];
  const writes = [
    sql(db, 'INSERT INTO activity_registrations (activity_id,member_id,status,fee_option_id,fee_option_name,fee_amount,responded_at,updated_at,updated_by_account_id) SELECT ?,' + ['member_id', 'status', 'fee_option_id', 'fee_option_name', 'fee_amount'].map(field).join(',') + ',?,?,? FROM json_each(?) e ' +
      'WHERE EXISTS (SELECT 1 FROM activities WHERE id=? AND version=?) AND COALESCE((SELECT version FROM fee_activities WHERE activity_id=?),0)=? AND NOT EXISTS (SELECT 1 FROM json_each(?) q LEFT JOIN dispatch_members m ON m.id=json_extract(q.value,\'$.member_id\') ' +
      "LEFT JOIN activity_registrations v ON v.activity_id=? AND v.member_id=m.id WHERE m.id IS NULL OR COALESCE(v.version,0)<>json_extract(q.value,'$.version')) AND " + (joining.length ? 'NOT EXISTS (SELECT 1 FROM json_each(?) WHERE value NOT IN ' + raceReadyMembers + ') AND ' : '') + condition + ' AND ' + actorGuard +
      ' ON CONFLICT(activity_id,member_id) DO UPDATE SET status=excluded.status,fee_option_id=excluded.fee_option_id,fee_option_name=excluded.fee_option_name,fee_amount=excluded.fee_amount,updated_at=excluded.updated_at,updated_by_account_id=excluded.updated_by_account_id,version=activity_registrations.version+1',
      activity.id, now, now, account.id, payload, activity.id, activity.version, activity.id, activityFeeOf(activity)?.version ?? 0, payload, activity.id, ...(joining.length ? [JSON.stringify(joining)] : []), ...bindings, ...actorBindings(account)),
    sql(db, 'INSERT INTO activity_registration_changes (activity_id,member_id,registration_version,previous_status,next_status,fee_option_name,fee_amount,group_name,source,changed_at,actor_account_id) ' +
      'SELECT ?,' + field('member_id') + ',' + field('version') + '+1,' + field('previous') + ',' + ['status', 'fee_option_name', 'fee_amount'].map(field).join(',') + ',(SELECT n.group_name FROM race_entries n WHERE n.race_id=? AND n.member_id=' + field('member_id') + '),?,?,? FROM json_each(?) e WHERE changes()=?',
      activity.id, activity.race_id, source, now, account.id, payload, changes.length),
    sql(db, "INSERT INTO audit_log(actor,occurred_at,action,target,detail) SELECT ?,?,'activity.registration_updated',?,? WHERE changes()=?", ...actor, activity.id,
      JSON.stringify({ source, changes: changes.map(({ member_id, previous, status }) => ({ member_id, before: previous, after: status })) }), changes.length),
  ];
  if (activity.race_id) {
    // 以報名狀態為準推導名單，不看前面語句的結果：沒有寫入時狀態與名單本來就一致，這兩句不會有作用。
    const joined = "SELECT g.member_id FROM activity_registrations g WHERE g.activity_id=? AND g.status='joined'";
    writes.push(
      sql(db, "DELETE FROM race_entries WHERE race_id=? AND member_id IN (SELECT json_extract(value,'$.member_id') FROM json_each(?)) AND member_id NOT IN (" + joined + ')', activity.race_id, payload, activity.id),
      sql(db, "INSERT INTO audit_log(actor,occurred_at,action,target) SELECT ?,?,'race_entry.removed',? WHERE changes()>0", ...actor, activity.race_id),
      sql(db, "INSERT INTO race_entries (id,race_id,member_id,interest_status,responded_at,created_at,updated_at) SELECT " + field('entry_id') + ',?,' + field('member_id') + ",'interested',?,?,? FROM json_each(?) e WHERE " + field('member_id') + ' IN (' + joined + ') ON CONFLICT(race_id,member_id) DO NOTHING',
        activity.race_id, now, now, now, payload, activity.id),
      sql(db, "INSERT INTO audit_log(actor,occurred_at,action,target) SELECT ?,?,'race_entry.created',? WHERE changes()>0", ...actor, activity.race_id),
      // 取消報名（不含原本就沒報名、只回覆不參加的人）後若已沒有其他待送件賽事，依本人選擇標記清除賽務資料；呼叫端完成後以 settleRaceData() 執行。
      markRaceDataClear(db, now, "SELECT member_id FROM activity_registration_changes WHERE activity_id=? AND changed_at=? AND previous_status='joined' AND next_status='declined'", [activity.id, now]));
  }
  writes.push(...activityFeeSync(db, activity.id, { reason: 'registration', account, now }));
  const results = await db.batch(writes);
  requireValue(results[0].meta.changes === changes.length, 409, msg('activities.registration_was_updated_somewhere_else_nothing'));
  return changes.map(({ member_id, status }) => ({ member_id, status }));
}

// 本人參加、不參加、取消或重新參加。version 為畫面上看到的報名版本，未回覆為 0。
// 收費活動另帶所選方案 fee_option_id 與畫面上看到的金額 fee_amount，金額已變更時拒絕，避免以沒看過的價格成立應收。
async function registerSelf(db, account, activityId, body) {
  const memberId = requireMemberId(account);
  requireValue(Object.keys(body).every(key => ['status', 'version', 'fee_option_id', 'fee_amount'].includes(key)) && ['joined', 'declined'].includes(body.status) && Number.isInteger(body.version), 400, msg('activities.choose_going_not_going'));
  const activity = await activityRow(db, activityId);
  requireValue(activity.status !== 'draft', 404, msg('activities.activity_not_found'));
  const mine = await sql(db, 'SELECT status,version,fee_option_id FROM activity_registrations WHERE activity_id=? AND member_id=?', activityId, memberId).first();
  if (mine?.status === body.status) { // 重複送出相同選擇，不產生新的異動。
    requireValue(body.status !== 'joined' || !body.fee_option_id || body.fee_option_id === mine.fee_option_id, 409, msg('activities.already_registered_change_fee_option_cancel'));
    return;
  }
  requireValue(body.version === (mine?.version ?? 0), 409, msg('activities.registration_was_updated_somewhere_else_refresh'));
  const window = activityWindow(activity, mine?.status ?? null, timestamp());
  const joining = body.status === 'joined';
  requireValue(joining ? window.can_join : window.can_decline, 409, { cancelled: msg('activities.activity_was_cancelled'), not_open: msg('activities.registration_isnt_open_yet'), closed: mine ? msg('activities.deadline_for_changes_has_passed_contact') : msg('activities.registration_has_closed') }[window.state] ?? msg('activities.deadline_for_changes_has_passed_contact'));
  if (joining) {
    requireValue((await currentMember(db, account)).active, 403, msg('activities.member_status_currently_inactive_so_cant'));
  }
  if (joining) {
    const fee = activityFeeOf(activity);
    requireValue(fee?.mode !== 'priced' || body.fee_option_id, fee?.options.length > 1 && body.fee_amount === undefined ? 400 : 409, msg('activities.choose_fee_option_before_registering_if'));
    requireValue((activityFeeChoice(activity, body.fee_option_id)?.amount ?? null) === (body.fee_amount ?? null), 409, msg('activities.fee_has_just_changed_refresh_check'));
  }
  await saveRegistrations(db, account, activity, [{ member_id: memberId, status: body.status, fee_option_id: body.fee_option_id }], { source: 'member',
    condition: 'EXISTS (SELECT 1 FROM accounts o JOIN dispatch_members m ON m.id=o.member_id WHERE o.id=? AND o.member_id=?' + (joining ? ' AND m.active=1)' : ')'), bindings: [account.id, memberId] });
}

// 幹部變更他人報名後，通知本人；加入賽事名單另有 race.enrolled。
const notifyRegistrationChanged = (env, activity, changes, now) => Promise.all(['joined', 'declined'].map(status => {
  const members = changes.filter(item => item.status === status).map(item => item.member_id);
  return members.length ? notify(env, { members, type: 'activity.registration_changed', title: status === 'joined' ? '幹部已為你報名活動' : '幹部已取消你的活動報名', body: '「' + activity.title + '」。',
    url: '/activities?id=' + activity.id, key: 'activity.registration_changed:' + activity.id + ':' + status + ':' + now }) : 0;
}));
