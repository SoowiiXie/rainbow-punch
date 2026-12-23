// 賽事名單的唯一寫入入口：後台單筆與批次、移除、站主 MCP、測試賽事、活動管理都呼叫這裡，不要在別處直接寫 race_entries。
// 已連結活動的賽事改寫報名狀態，再由報名狀態推導名單；未連結的賽事維持原本行為，只增減名單，不產生報名與異動紀錄。
// add、remove 為隊員 id；feeOptionId 為新加入者的收費方案，只有一個方案時可省略；entryId 只供固定識別碼的測試資料。condition 為同一交易要再確認的條件。
// 新加入者的賽務資料必須齊全，寫入當下再確認一次；sample 只供「範例賽事」的合成隊員略過。
async function saveRaceRoster(env, race, { add = [], remove = [], entryId, feeOptionId, sample = false }, account, { condition = '1', bindings = [] } = {}) {
  const db = env.DB;
  const now = timestamp();
  let added;
  let removed;
  if (race.activity_id) {
    const activity = await activityRow(db, race.activity_id);
    requireValue(activity.status !== 'cancelled', 409, msg('common.activity_was_cancelled_list_kept_for'));
    const changes = await saveRegistrations(db, account, activity, [...add.map(member_id => ({ member_id, status: 'joined', entry_id: entryId, fee_option_id: feeOptionId })), ...remove.map(member_id => ({ member_id, status: 'declined' }))],
      { source: account === siteMcpActor ? 'mcp' : 'staff', condition, bindings, sample });
    [added, removed] = ['joined', 'declined'].map(status => changes.filter(item => item.status === status).map(item => item.member_id));
    await notifyRegistrationChanged(env, activity, changes.filter(item => item.status === 'declined'), now);
  } else {
    if (!add.length && !remove.length) return { added: [], removed: [] };
    if (!sample) await requireRaceReady(db, add);
    // 剛好在這時被連結到活動就不寫入，避免名單與報名不同步。
    const guard = "EXISTS (SELECT 1 FROM race_events WHERE id=? AND status='draft' AND activity_id IS NULL) AND " + (sample ? '1' : 'NOT EXISTS (SELECT 1 FROM json_each(?) WHERE value NOT IN ' + raceReadyMembers + ')') + ' AND ' + condition + ' AND ' + actorGuard;
    const guardBindings = [race.id, ...(sample ? [] : [JSON.stringify(add)]), ...bindings, ...actorBindings(account)];
    const audited = action => sql(db, 'INSERT INTO audit_log(actor,occurred_at,action,target) SELECT ?,?,?,? WHERE changes()>0', account.username, now, action, race.id);
    const results = await db.batch([
      sql(db, "DELETE FROM race_entries WHERE race_id=? AND member_id IN (SELECT value FROM json_each(?)) AND " + guard, race.id, JSON.stringify(remove), ...guardBindings),
      audited('race_entry.removed'),
      sql(db, "INSERT INTO race_entries (id,race_id,member_id,interest_status,responded_at,created_at,updated_at) SELECT json_extract(value,'$[0]'),?,json_extract(value,'$[1]'),'interested',?,?,? FROM json_each(?) WHERE " + guard + ' ON CONFLICT(race_id,member_id) DO NOTHING',
        race.id, now, now, now, JSON.stringify(add.map(member => [entryId ?? crypto.randomUUID(), member])), ...guardBindings),
      audited('race_entry.created'),
      // 移出的人若已沒有其他待送件賽事，依本人選擇清除賽務資料。
      ...(remove.length ? [markRaceDataClear(db, now, 'SELECT value FROM json_each(?)', [JSON.stringify(remove)], 'NOT EXISTS (SELECT 1 FROM race_entries WHERE race_id=? AND member_id=member_profiles.member_id)', [race.id])] : []),
    ]);
    requireValue(results[0].meta.changes === remove.length && results[2].meta.changes === add.length, 409, msg('races.list_was_updated_somewhere_else_refresh'));
    [added, removed] = [add, remove];
  }
  if (removed.length) await settleRaceData(env);
  if (added.length) await notify(env, { members: added, type: 'race.enrolled', title: '你已被加入賽事名單',
    body: '「' + race.name + '」。請確認自己的賽事資料是否齊全。', url: '/race-entry', key: 'race.enrolled:' + race.id + ':' + now });
  return { added, removed };
}
