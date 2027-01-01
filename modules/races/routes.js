async function raceAttachmentApi(request, env, method, raceId, account, child) {
  const db = env.DB;
  await requireRaceAccess(db, raceId, account);
  if (child.type === 'entries') {
    const entry = await sql(db, 'SELECT id,member_id FROM race_entries WHERE id=? AND race_id=?',
      child.id, raceId).first();
    requireValue(entry, 404, msg('races.registration_not_found'));
    if (method === 'GET') {
      const rows = await sql(db, 'SELECT ' + raceAttachmentColumns + ' FROM member_race_attachments a ' +
        "WHERE a.member_id=? AND a.status='active'", entry.member_id).all();
      return json({ attachments: rows.results.filter(row => canSeeRaceItem(account, row.kind)).map(attachmentView),
        storage_ready: Boolean(env?.ATTACHMENTS) });
    }
    requireValue(method === 'POST', 405, msg('common.action_isnt_available_here'));
    requireAttachmentBucket(env);
    const upload = await validatedAttachmentUpload(request);
    const attachment = await storeRaceAttachment(env, db, raceId, entry, upload, account.username);
    return json({ attachment: attachmentView(attachment) }, 201);
  }
  const attachment = await raceAttachmentRow(db, child.id);
  requireValue(attachment && await sql(db,
    'SELECT 1 FROM race_entries WHERE race_id=? AND member_id=?', raceId, attachment.member_id).first(),
    404, msg('common.race_photo_not_found'));
  requireValue(canSeeRaceItem(account, attachment.kind), 404, msg('common.race_photo_not_found'));
  if (method === 'GET') return downloadRaceAttachment(env, attachment,
    new URL(request.url).searchParams.get('inline') === '1');
  if (method === 'DELETE') {
    requireSameOrigin(request);
    return json(await deleteRaceAttachment(env, db, attachment, account.username, raceId));
  }
  throw new RequestError(405, msg('common.action_isnt_available_here'));
}

async function raceApi(request, env, method, id, account, child) {
  const db = env.DB;
  if (child?.type === 'officers') return raceOfficerApi(request, db, method, id, account);
  if (child?.type === 'export') return raceExportApi(request, db, method, id, account);
  if (child?.type === 'submissions') return raceSubmissionApi(request, env, method, id, account);
  if (['submission','purge-supplements'].includes(child?.type)) {
    await requireRaceAccess(db, id, account);
    throw new RequestError(405, msg('races.old_feature_retired'));
  }
  if (child?.type === 'fields') {
    return raceFieldApi(request, db, method, id, child.id, account);
  }
  if (child?.type === 'attachments' || child?.sub === 'attachments') {
    return raceAttachmentApi(request, env, method, id, account, child);
  }
  if (child?.type === 'entries' || child?.type === 'links') {
    await requireRaceAccess(db, id, account);
    return child.type === 'entries'
      ? raceEntryApi(request, env, method, id, child.id, account, child.sub)
      : raceLinkApi(request, db, method, id, child.id, account);
  }
  if (!id && method === 'GET') {
    const rows = can(account, 'race')
      ? await sql(db, "SELECT " + raceFields + " FROM race_events WHERE status='draft' ORDER BY updated_at DESC, id").all()
      : await sql(db, "SELECT " + raceFields.split(',').map(column => 'r.' + column).join(',') +
          " FROM race_events r JOIN race_officers o ON o.race_id=r.id " +
          "WHERE r.status='draft' AND o.account_id=? ORDER BY r.updated_at DESC, r.id", account.id).all();
    const officers = await raceOfficersOf(db, rows.results.map(race => race.id));
    const linked = new Map((await sql(db, 'SELECT a.id,a.status,' + activityFeeColumn + ' FROM activities a WHERE a.id IN (SELECT value FROM json_each(?))', JSON.stringify(rows.results.map(race => race.activity_id).filter(Boolean))).all()).results.map(row => [row.id, row]));
    const result = { races: rows.results.map(({ groups_json, ...race }) => ({ ...race, activity_status: linked.get(race.activity_id)?.status ?? null, fee: linked.has(race.activity_id) ? activityFeeView(linked.get(race.activity_id)) : null,
      officers: officers.get(race.id), groups: readRaceGroups({groups_json}) })) };
    if (account.role === 'super') {
      const accounts = await sql(db,
        "SELECT id,username,position FROM accounts WHERE role='admin' AND active=1 ORDER BY username").all();
      result.accounts = accounts.results;
    }
    return json(result);
  }
  requirePermission(account, 'race');
  if (!id && method === 'POST') {
    const body = await bodyOf(request);
    requireValue(Object.keys(body).every(key => ['name','groups'].includes(key)),
      400, msg('races.races_only_have_name_divisions'));
    const name = requiredText(body.name, 120, msg('races.race_name'));
    const groups = raceGroups(body.groups) ?? defaultRaceGroups;
    const newId = crypto.randomUUID();
    const now = timestamp();
    await commitChange(db, sql(db,
      'INSERT INTO race_events (id,name,groups_json,created_at,updated_at) SELECT ?,?,?,?,? WHERE ' + actorGuard,
      newId, name, JSON.stringify(groups), now, now, ...actorBindings(account)), account, ['race.created'], newId);
    return json({ id:newId, version:1 }, 201);
  }
  if (id && method === 'PATCH') {
    const body = await bodyOf(request);
    requireValue(Object.keys(body).every(key => ['name','groups','version','translate'].includes(key)),
      400, msg('races.races_only_have_name_divisions'));
    const prior = await draftRace(db, id);
    requireValue(body.version === prior.version, 409, msg('races.race_draft_has_been_changed_refresh'));
    const name = requiredText(body.name ?? prior.name, 120, msg('races.race_name'));
    const groups = raceGroups(body.groups);
    const now = timestamp();
    // 已連結活動時，賽事名稱與活動名稱是同一個，兩邊一起改。
    const activitySource = prior.activity_id && name !== prior.name ? await sql(db, 'SELECT description FROM activities WHERE id=?', prior.activity_id).first() : null;
    const renamed = prior.activity_id && name !== prior.name ? [sql(db, 'UPDATE activities SET title=?,updated_at=?,version=version+1 WHERE id=? AND EXISTS (SELECT 1 FROM race_events WHERE activity_id=activities.id AND name=? AND version=?)',
      name, now, prior.activity_id, name, prior.version + 1), feeNameSync(db, 'activity', prior.activity_id)] : [];
    await commitChange(db, sql(db,
      "UPDATE race_events SET name=?,groups_json=?,updated_at=?,version=version+1 WHERE id=? AND version=? AND status='draft' AND " + actorGuard,
      name, groups ? JSON.stringify(groups) : prior.groups_json, now, id, prior.version, ...actorBindings(account)),
      account, ['race.updated'], id, undefined, renamed);
    const translation_status = activitySource ? await autoTranslateContent(env, account, 'activity', prior.activity_id, { title: name, body: activitySource.description }, body.translate) : undefined;
    return json({ ok:true, version:prior.version + 1, ...(translation_status ? { translation_status } : {}) });
  }
  throw new RequestError(405, msg('common.action_isnt_available_here'));
}

