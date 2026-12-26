// 賽務資料的保留選擇與清除。規則見同目錄 README.md。
// 流程：觸發的操作在自己的交易內標記「待清除」→ runRaceDataClears() 再確認沒有待送件賽事後清空資料、把附件排入刪除 → flushRaceFiles() 刪除 R2 物件。
// 任何一步中斷都由排程（每 15 分鐘）接手；附件沒有真的刪掉以前，race_file_deletions 會一直留著那一列。
const raceRetentions = ['keep', 'files', 'all'];
const raceClearScopes = ['files', 'all'];
const raceDataFields = ['nationality', 'sex', 'birthday', 'national_id', 'address']; // 證件姓名在 dispatch_members.name，另外清

// 依本人選擇標記待清除，與「送件完成、取消報名、取消活動」放在同一交易的最後。members 為隊員 id 子查詢，condition 確認前面的異動真的成立。
const markRaceDataClear = (db, now, members, bindings, condition = '1', conditionBindings = []) => sql(db,
  "UPDATE member_profiles SET race_data_clear_scope=race_data_retention,race_data_clear_due_at=? WHERE race_data_retention IN ('files','all') AND member_id IN (" + members + ') AND NOT ' + hasPendingRace('member_profiles.member_id') + ' AND ' + condition,
  now, ...bindings, ...conditionBindings);

// 執行已標記的清除。整批用固定數量的語句，不隨人數增加。memberId 只處理一位；actor 為稽核上的操作者。
async function runRaceDataClears(env, { memberId = null, actor = 'race-data-clear' } = {}) {
  const db = env.DB;
  const mine = '(? IS NULL OR member_id=?)';
  const waiting = await sql(db, 'SELECT EXISTS (SELECT 1 FROM member_profiles WHERE race_data_clear_due_at IS NOT NULL AND ' + mine + ') AS members,EXISTS (SELECT 1 FROM race_file_deletions) AS files', memberId, memberId).first();
  if (!waiting.members && !waiting.files) return; // 平常每次排程只有這一個查詢
  if (waiting.members) {
    const now = timestamp();
    const cleared = '(SELECT member_id FROM member_profiles WHERE race_data_cleared_at=? AND race_data_clear_due_at IS NULL AND ' + mine + ')';
    const bindings = [now, memberId, memberId];
    const legacy = 'race_attachments WHERE entry_id IN (SELECT id FROM race_entries WHERE member_id IN ' + cleared + ')';
    await db.batch([
      // 標記之後又報名了：這次不清，等那一場送件或取消時重新標記。
      sql(db, 'UPDATE member_profiles SET race_data_clear_due_at=NULL WHERE race_data_clear_due_at IS NOT NULL AND ' + mine + ' AND ' + hasPendingRace('member_profiles.member_id'), memberId, memberId),
      sql(db, 'UPDATE member_profiles SET ' + raceDataFields.map(key => key + "=CASE race_data_clear_scope WHEN 'all' THEN NULL ELSE " + key + ' END,').join('') +
        'race_data_cleared_at=?,race_data_clear_due_at=NULL,updated_at=?,version=version+1 WHERE race_data_clear_due_at IS NOT NULL AND ' + mine, now, now, memberId, memberId),
      sql(db, "UPDATE dispatch_members SET name='',updated_at=?,version=version+1 WHERE name<>'' AND nickname<>'' AND id IN (SELECT member_id FROM member_profiles WHERE race_data_clear_scope='all' AND member_id IN " + cleared + ')', now, ...bindings),
      // 舊欄位複本一併清掉：0017 拆分前的合併緊急聯絡人、0029 前的社群帳號，內容停在移轉當下，留著會與清除宣稱衝突。
      sql(db, 'UPDATE member_profiles SET emergency_contact=NULL WHERE emergency_contact IS NOT NULL AND member_id IN ' + cleared, ...bindings),
      sql(db, 'UPDATE dispatch_members SET social_type=NULL,social_account=NULL WHERE (social_type IS NOT NULL OR social_account IS NOT NULL) AND id IN ' + cleared, ...bindings),
      // 連同以前刪除、但不確定物件是否真的刪掉的舊檔一起排入；重複刪除沒有副作用。
      sql(db, 'INSERT INTO race_file_deletions (object_key,member_id,requested_at) SELECT object_key,member_id,? FROM member_race_attachments WHERE member_id IN ' + cleared + ' ON CONFLICT DO NOTHING', now, ...bindings),
      sql(db, 'INSERT INTO race_file_deletions (object_key,member_id,requested_at) SELECT object_key,(SELECT member_id FROM race_entries e WHERE e.id=entry_id),? FROM ' + legacy + ' ON CONFLICT DO NOTHING', now, ...bindings),
      sql(db, "UPDATE member_race_attachments SET status='deleted',filename='deleted',deleted_at=COALESCE(deleted_at,?),updated_at=? WHERE member_id IN " + cleared, now, now, ...bindings),
      sql(db, "UPDATE race_attachments SET status='deleted',filename='deleted',deleted_at=COALESCE(deleted_at,?),updated_at=? WHERE id IN (SELECT id FROM " + legacy + ')', now, now, ...bindings),
      sql(db, "INSERT INTO audit_log(actor,occurred_at,action,target,detail) SELECT ?,?,'member_race_data.purged',member_id,json_object('scope',race_data_clear_scope) FROM member_profiles WHERE member_id IN " + cleared, actor, now, ...bindings),
    ]);
  }
  await flushRaceFiles(env);
}

// 刪除排入的 R2 物件。失敗時保留紀錄並累計次數，回傳是否全部刪除。仍有有效附件使用同一物件時不刪。
const raceFileBatch = 500; // R2 一次最多可刪 1,000 個
async function flushRaceFiles(env) {
  const db = env.DB;
  const keys = (await sql(db, "SELECT object_key FROM race_file_deletions d WHERE NOT EXISTS (SELECT 1 FROM member_race_attachments a WHERE a.object_key=d.object_key AND a.status='active') ORDER BY attempts,requested_at LIMIT ?", raceFileBatch).all()).results.map(row => row.object_key);
  if (!keys.length) return true;
  const listed = 'object_key IN (SELECT value FROM json_each(?))';
  try { await requireAttachmentBucket(env).delete(keys.length === 1 ? keys[0] : keys); }
  catch (error) {
    console.error('Race file deletion failed', keys.length, error?.name); // 不記錄物件名稱
    await sql(db, 'UPDATE race_file_deletions SET attempts=attempts+1,last_failed_at=? WHERE ' + listed, timestamp(), JSON.stringify(keys)).run();
    return false;
  }
  await sql(db, 'DELETE FROM race_file_deletions WHERE ' + listed, JSON.stringify(keys)).run();
  return true;
}

// 業務操作完成後順手執行；失敗不影響已完成的操作，由排程重試。
async function settleRaceData(env) {
  try { await runRaceDataClears(env); } catch (error) { console.error('Race data clear deferred', error?.name, error?.message); }
}

async function raceDataView(db, memberId) {
  const [row, pending, files] = await Promise.all([
    sql(db, 'SELECT race_data_retention AS retention,race_data_clear_due_at AS due_at,race_data_cleared_at AS cleared_at FROM member_profiles WHERE member_id=?', memberId).first(),
    pendingRaces(db, memberId), sql(db, 'SELECT count(*) AS n FROM race_file_deletions WHERE member_id=?', memberId).first()]);
  return { retention: row?.retention ?? null, clearing: Boolean(row?.due_at), cleared_at: row?.cleared_at ?? null, pending: pending.map(({ name, activity_id }) => ({ name, activity_id })), files_left: files.n };
}

// PUT /api/me/race-data 選擇保留方式；POST /api/me/race-data/clear 立即清除。隊員一律取自 session。
async function raceDataApi(request, env, method, account, clear) {
  const db = env.DB;
  const memberId = requireMemberId(account);
  requireValue(method === (clear ? 'POST' : 'PUT'), 405, msg('common.action_isnt_available_here'));
  const body = await bodyOf(request);
  const { profile_version } = body;
  const choice = clear ? body.scope : body.retention;
  requireValue((clear ? raceClearScopes : raceRetentions).includes(choice), 400, msg('members.choose_how_race_data_kept'));
  requireValue(Number.isInteger(profile_version), 400, msg('members.data_version_missing_refresh'));
  if (clear) await requireNoPendingRace(db, memberId);
  const now = timestamp();
  const values = clear ? { race_data_clear_scope: choice, race_data_clear_due_at: now } : { race_data_retention: choice, race_data_clear_due_at: null };
  const keys = Object.keys(values);
  const [written] = await db.batch([
    sql(db, 'INSERT INTO member_profiles (member_id,' + keys.join(',') + ',created_at,updated_at) SELECT ?,?,?,?,? WHERE COALESCE((SELECT version FROM member_profiles WHERE member_id=?),0)=? ' +
      'AND EXISTS (SELECT 1 FROM accounts WHERE id=? AND member_id=?) AND ' + actorGuard + (clear ? ' AND NOT ' + hasPendingRace('?') : '') +
      ' ON CONFLICT(member_id) DO UPDATE SET ' + keys.map(key => key + '=excluded.' + key + ',').join('') + 'version=member_profiles.version+1',
      memberId, ...Object.values(values), now, now, memberId, profile_version, account.id, memberId, ...actorBindings(account), ...(clear ? [memberId] : [])),
    auditDetail(db, account, clear ? 'member_race_data.clear_requested' : 'member_race_data.retention_updated', memberId, { choice }),
  ]);
  if (clear && written.meta.changes !== 1) await requireNoPendingRace(db, memberId);
  requireValue(written.meta.changes === 1, 409, msg('members.details_were_updated_somewhere_else_refresh'));
  if (clear) {
    await runRaceDataClears(env, { memberId, actor: account.username });
    // 標記後、執行前剛好又報名：沒有清除，照實說明。
    await requireNoPendingRace(db, memberId);
  }
  return json(await selfView(db, account));
}
