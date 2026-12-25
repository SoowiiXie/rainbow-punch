async function saveMember(db, body, account) {
  const member = memberData(body);
  const prior = body.id && !nicknamePattern.test(member.nickname) ? await sql(db, 'SELECT nickname FROM dispatch_members WHERE id=?', body.id).first() : null;
  nicknameOf(member.nickname, prior?.nickname);
  // 備註屬賽務資料，存 member_profiles；dispatch_members.notes 保留欄位但不再使用。
  const values = [member.name, member.nickname, member.weight, member.preference, member.active, ''];
  const id = body.id || crypto.randomUUID();
  const actor = actorBindings(account);
  // 社群帳號只更新呼叫端有送的欄位；批次匯入與 MCP 未送則保留原值。
  const contacts = memberContacts(body);
  const contactKeys = Object.keys(contacts);
  const now = timestamp();
  const write = body.id
    ? sql(db, 'UPDATE dispatch_members SET name=?,nickname=?,weight=?,preference=?,active=?,notes=?,updated_at=?' +
        contactKeys.map(key => ',' + key + '=?').join('') +
        ',version=version+1 WHERE id=? AND version=? AND ' + actorGuard,
        ...values, now, ...Object.values(contacts), id, body.version ?? 0, ...actor)
    : sql(db, 'INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,updated_at' +
      contactKeys.map(key => ',' + key).join('') + ',serial_no) SELECT ?,?,?,?,?,?,?,?' + ',?'.repeat(contactKeys.length) +
      ',(SELECT COALESCE(MAX(serial_no),0)+1 FROM dispatch_members) WHERE ' + actorGuard,
      id, ...values, now, ...Object.values(contacts), ...actor);
  await commitChange(db, write, account, ['dispatch.member'], id);
  const priorProfile = Object.hasOwn(body, 'notes')
    ? await sql(db, 'SELECT member_id FROM member_profiles WHERE member_id=?', id).first() : null;
  if (Object.hasOwn(body, 'notes') && (member.notes || priorProfile)) {
    const now = timestamp();
    await commitChange(db, sql(db,
      'INSERT INTO member_profiles (member_id,notes,created_at,updated_at) SELECT ?,?,?,? WHERE ' + actorGuard +
      ' ON CONFLICT(member_id) DO UPDATE SET notes=excluded.notes,updated_at=excluded.updated_at,version=version+1',
      id, member.notes || null, now, now, ...actor), account, ['member_profile.updated'], id);
  }
  return id;
}
