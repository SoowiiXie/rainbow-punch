async function saveMember(db, body, account) {
  const member = memberData(body);
  const prior = body.id ? await sql(db, 'SELECT name,nickname FROM dispatch_members WHERE id=?', body.id).first() : null;
  nicknameOf(member.nickname, prior?.nickname);
  // 姓名屬賽務資料：既有隊員只能在賽務資料編輯改名，一般資料與匯入不得繞過待送件保護。
  if (prior) requireValue(member.name === prior.name, 409, msg('members.edit_name_notes_under_race_details'));
  // 備註屬賽務資料，存 member_profiles；dispatch_members.notes 保留欄位但不再使用。
  const values = [member.name, member.nickname, member.weight, member.preference, member.active, ''];
  const id = body.id || crypto.randomUUID();
  const actor = actorBindings(account);
  // 社群帳號只更新呼叫端有送的欄位；批次匯入與 MCP 未送則保留原值。
  const contacts = memberContacts(body);
  const contactKeys = Object.keys(contacts);
  const now = timestamp();
  const priorProfile = Object.hasOwn(body, 'notes')
    ? await sql(db, 'SELECT version FROM member_profiles WHERE member_id=?', id).first() : null;
  const writeNotes = Object.hasOwn(body, 'notes') && (member.notes || priorProfile);
  // 主檔與備註同批寫入並互相守衛版本：任一邊版本衝突，兩邊都不寫。
  const profileGuard = !writeNotes ? '' : priorProfile
    ? ' AND EXISTS (SELECT 1 FROM member_profiles WHERE member_id=? AND version=?)'
    : ' AND NOT EXISTS (SELECT 1 FROM member_profiles WHERE member_id=?)';
  const profileGuardBindings = !writeNotes ? [] : priorProfile ? [id, priorProfile.version] : [id];
  const write = body.id
    ? sql(db, 'UPDATE dispatch_members SET name=?,nickname=?,weight=?,preference=?,active=?,notes=?,updated_at=?' +
        contactKeys.map(key => ',' + key + '=?').join('') +
        ',version=version+1 WHERE id=? AND version=? AND ' + actorGuard + profileGuard,
        ...values, now, ...Object.values(contacts), id, body.version ?? 0, ...actor, ...profileGuardBindings)
    : sql(db, 'INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,updated_at' +
      contactKeys.map(key => ',' + key).join('') + ',serial_no) SELECT ?,?,?,?,?,?,?,?' + ',?'.repeat(contactKeys.length) +
      ',(SELECT COALESCE(MAX(serial_no),0)+1 FROM dispatch_members) WHERE ' + actorGuard + profileGuard,
      id, ...values, now, ...Object.values(contacts), ...actor, ...profileGuardBindings);
  const notesWrite = writeNotes ? sql(db,
    'INSERT INTO member_profiles (member_id,notes,created_at,updated_at) SELECT ?,?,?,? WHERE ' + actorGuard +
    (body.id ? ' AND EXISTS (SELECT 1 FROM dispatch_members WHERE id=? AND version=? AND name=? AND nickname=?)'
      : ' AND EXISTS (SELECT 1 FROM dispatch_members WHERE id=?)') +
    ' ON CONFLICT(member_id) DO UPDATE SET notes=excluded.notes,updated_at=excluded.updated_at,version=version+1' +
    (priorProfile ? ' WHERE member_profiles.version=?' : ''),
    id, member.notes || null, now, now, ...actor,
    ...(body.id ? [id, (body.version ?? 0) + 1, member.name, member.nickname] : [id]),
    ...(priorProfile ? [priorProfile.version] : [])) : null;
  const results = await db.batch([write,
    ...(notesWrite ? [notesWrite] : []),
    auditAfterWrite(db, account, writeNotes ? ['dispatch.member', 'member_profile.updated'] : ['dispatch.member'], id)]);
  requireValue(results[0].meta.changes === 1 && (!notesWrite || results[1].meta.changes === 1),
    409, msg('common.data_has_changed_refresh_try_again'));
  return id;
}
