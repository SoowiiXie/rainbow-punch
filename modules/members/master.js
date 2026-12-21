async function saveMember(db, body, account) {
  const member = memberData(body);
  // 備註屬賽務資料，存 member_profiles；dispatch_members.notes 保留欄位但不再使用。
  const values = [member.name, member.nickname, member.weight, member.preference, member.active, ''];
  const id = body.id || crypto.randomUUID();
  const actor = actorBindings(account);
  // Social account is only overwritten when the caller sends it, so batch
  // import / MCP updates that omit it keep the stored value.
  const hasSocial = Object.hasOwn(body, 'social_type') || Object.hasOwn(body, 'social_account');
  const now = timestamp();
  const write = body.id
    ? sql(db, 'UPDATE dispatch_members SET name=?,nickname=?,weight=?,preference=?,active=?,notes=?,updated_at=?' +
        (hasSocial ? ',social_type=?,social_account=?' : '') +
        ',version=version+1 WHERE id=? AND version=? AND ' + actorGuard,
        ...values, now, ...(hasSocial ? [member.socialType, member.socialAccount] : []),
        id, body.version ?? 0, ...actor)
    : sql(db, 'INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,social_type,social_account,updated_at,serial_no) ' +
      'SELECT ?,?,?,?,?,?,?,?,?,?,(SELECT COALESCE(MAX(serial_no),0)+1 FROM dispatch_members) WHERE ' + actorGuard,
      id, ...values, member.socialType, member.socialAccount, now, ...actor);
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

