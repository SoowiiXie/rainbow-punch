// 賽務確認「已向主辦單位完成送件」：以個別隊員為單位，可批次。下載 CSV 不算送件。
// 確認後若該隊員沒有其他待送件的賽事，會依本人選擇清除賽務資料，因此畫面要先提醒保存送件檔案。
// PUT /api/admin/races/:id/submissions { submitted, entries: [{ id, version }] }
async function raceSubmissionApi(request, env, method, raceId, account) {
  const db = env.DB;
  const race = await requireRaceAccess(db, raceId, account);
  requireValue(method === 'PUT', 405, msg('common.action_isnt_available_here'));
  const { submitted, entries } = await bodyOf(request);
  requireValue(typeof submitted === 'boolean' && Array.isArray(entries) && entries.length && entries.length <= 500 &&
    entries.every(item => typeof item?.id === 'string' && Number.isInteger(item.version)) && new Set(entries.map(item => item.id)).size === entries.length, 400, msg('races.choose_entries_to_mark'));
  requireValue(!race.activity_id || (await activityRow(db, race.activity_id)).status !== 'cancelled', 409, msg('common.activity_was_cancelled_list_kept_for'));
  const now = timestamp();
  const listed = JSON.stringify(entries.map(({ id, version }) => ({ id, version })));
  const [from, to] = submitted ? ['pending', 'confirmed'] : ['confirmed', 'pending'];
  const results = await db.batch([
    // 任何一筆被改過、已移出或狀態不符，整批都不寫入。
    sql(db, 'UPDATE race_entries SET processing_status=?,confirmed_at=?,updated_at=?,version=version+1 WHERE race_id=? AND id IN (SELECT json_extract(value,\'$.id\') FROM json_each(?)) ' +
      "AND NOT EXISTS (SELECT 1 FROM json_each(?) q LEFT JOIN race_entries o ON o.id=json_extract(q.value,'$.id') AND o.race_id=? WHERE o.id IS NULL OR o.version<>json_extract(q.value,'$.version') OR o.processing_status<>?) " +
      "AND EXISTS (SELECT 1 FROM race_events r WHERE r.id=? AND r.status='draft' AND NOT EXISTS (SELECT 1 FROM activities a WHERE a.id=r.activity_id AND a.status='cancelled')) AND " + actorGuard,
      to, submitted ? now : null, now, raceId, listed, listed, raceId, from, raceId, ...actorBindings(account)),
    auditDetail(db, account, submitted ? 'race.submitted' : 'race.submission_cleared', raceId, { entries: entries.map(item => item.id) }, entries.length),
    ...(submitted ? [markRaceDataClear(db, now, "SELECT member_id FROM race_entries WHERE race_id=? AND confirmed_at=? AND processing_status='confirmed'", [raceId, now], 'changes()=1')] : []),
  ]);
  requireValue(results[0].meta.changes === entries.length, 409, msg('races.list_was_updated_somewhere_else_refresh'));
  const clearing = results[2]?.meta.changes ?? 0;
  if (clearing) await settleRaceData(env);
  return json({ ok: true, changed: entries.length, clearing });
}
