// 幹部端的隊員賽務資料；隊員本人維護在 self.js。
function optionalProfileText(value, max, label) {
  if (value === undefined || value === null || value === '') return null;
  requireValue(typeof value === 'string' && value.trim().length <= max, 400, msg('members.label_can_up_max_characters', { label, max }));
  return value.trim() || null;
}

function validatedMemberProfile(body) {
  const contact = optionalProfileText(body.contact, 200, msg('common.phone'));
  const emergencyName = optionalProfileText(body.emergency_contact_name, 100, msg('common.emergency_contact'));
  const emergencyPhone = optionalProfileText(body.emergency_contact_phone, 40, msg('common.emergency_contact_phone'));
  let birthday = null;
  if (body.birthday !== undefined && body.birthday !== null && body.birthday !== '') {
    requireValue(typeof body.birthday === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.birthday) &&
      Number.isFinite(Date.parse(body.birthday)) &&
      new Date(body.birthday + 'T00:00:00Z').toISOString().slice(0, 10) === body.birthday,
      400, msg('members.invalid_date_birth'));
    requireValue(body.birthday <= new Date().toISOString().slice(0, 10), 400, msg('members.date_birth_cant_in_future'));
    birthday = body.birthday;
  }
  const notes = optionalProfileText(body.notes, 1200, msg('members.race_notes'));
  return { contact, emergency_contact_name: emergencyName, emergency_contact_phone: emergencyPhone, birthday, notes, ...raceIdentity(body) };
}

// 國籍、生理性別、居住地址、證號。證號以外不檢查格式；外籍證件的規則尚未定案。
const raceSexes = ['male', 'female'];
function raceIdentity(body) {
  const choice = (value, allowed, text) => { requireValue(!value || allowed.includes(value), 400, text); return value || null; };
  return { nationality: choice(body.nationality, nationalityCodes, msg('members.choose_nationality')), sex: choice(body.sex, raceSexes, msg('members.choose_sex')),
    address: optionalProfileText(body.address, 300, msg('common.address')), national_id: nationalIdOf(body.national_id) };
}

// 賽事還需要的必要欄位不能改成空白：回傳這次會被清空、而且目前有值的欄位。
const raceProfileFieldOf = { emergency_contact_name: 'emergency_name', emergency_contact_phone: 'emergency_phone' };
const raceBlanks = (current, next) => Object.keys(next).filter(key => (raceProfileFieldOf[key] ?? key) in raceDataColumns && raceNeeds(raceProfileFieldOf[key] ?? key) && current?.[key] && !next[key]);

// 全體幹部可查看賽務資料與照片（阿水 2026/12/26 決定）；修改、刪除仍需 race。
async function memberAttachmentsApi(request, env, method, memberId, account, attachmentId) {
  const db = env.DB;
  if (method === 'GET') requireStaff(account); else requirePermission(account, 'race');
  requireValue(await sql(db, 'SELECT id FROM dispatch_members WHERE id=?', memberId).first(),
    404, msg('common.member_not_found'));
  if (!attachmentId && method === 'GET') {
    const rows = await sql(db, 'SELECT ' + raceAttachmentColumns + ' FROM member_race_attachments a ' +
      "WHERE a.member_id=? AND a.status='active'", memberId).all();
    return json({ attachments: rows.results.map(attachmentView) });
  }
  requireValue(attachmentId, 405, msg('common.action_isnt_available_here'));
  const attachment = await raceAttachmentRow(db, attachmentId);
  requireValue(attachment && attachment.member_id === memberId, 404, msg('common.race_photo_not_found'));
  if (method === 'GET') return downloadRaceAttachment(env, attachment,
    new URL(request.url).searchParams.get('inline') === '1');
  if (method === 'DELETE') {
    requireSameOrigin(request);
    return json(await deleteRaceAttachment(env, db, attachment, account.username, memberId));
  }
  throw new RequestError(405, msg('common.action_isnt_available_here'));
}

async function memberRacesApi(request, db, method, memberId, account) {
  requirePermission(account, 'race');
  requireValue(method === 'GET', 405, msg('common.action_isnt_available_here'));
  const entries = await sql(db, 'SELECT ' + raceEntryColumns + ',r.name AS race_name,r.groups_json ' +
    'FROM race_entries e JOIN race_events r ON r.id=e.race_id ' +
    'JOIN dispatch_members m ON m.id=e.member_id LEFT JOIN member_profiles p ON p.member_id=e.member_id ' +
    'WHERE e.member_id=? ORDER BY r.created_at, r.id', memberId).all();
  const photo = await sql(db,
    "SELECT id FROM member_race_attachments WHERE member_id=? AND kind='athlete' AND status='active'", memberId).first();
  const races = [];
  for (const entry of entries.results) {
    races.push({ race_id:entry.race_id, race_name:entry.race_name, entry_id:entry.id,
      group_name:entry.group_name, has_photo:Boolean(photo), profile_updated_at:entry.profile_updated_at,
      ...maskedFieldState(entry, entry) });
  }
  return json({ races });
}

// 後台解除隊員的 LINE 綁定（誤綁處理）。僅超級管理員；不回傳也不經手 line_user_id。
async function memberLineUnbindApi(db, method, memberId, account) {
  requireValue(account.role === 'super', 403, msg('common.only_super_admins_can_manage_member'));
  requireValue(method === 'DELETE', 405, msg('common.action_isnt_available_here'));
  await commitChange(db, sql(db, 'DELETE FROM line_bindings WHERE member_id=? AND ' + actorGuard, memberId, ...actorBindings(account)),
    account, ['line_binding.removed'], memberId, msg('members.member_has_no_linked_line'));
  return json({ ok: true });
}

// 基本清單給所有有效幹部，只供查看：編號、姓名、暱稱、啟用狀態、全隊都看得到的體重與槳側，以及聯絡用的 LINE ID、Instagram（阿水 2026/12/28）。
// 賽務資料不隨清單下載，全體幹部都能開啟單一隊員查看（阿水 2026/12/26 決定）。
// 其他欄位依權限加上：排船為體重、槳側；隊員管理再加註冊狀態；賽務再加賽務資料。
// LINE 登入的頭像供幹部辨認隊員；登入帳號名稱、LINE 身分與認領連結仍僅超級管理員。
const memberListFields = {
  base: ['member_id', 'serial_no', 'name', 'nickname', 'active', 'weight', 'preference', 'line_contact_id', 'instagram_account', 'line_avatar'],
  dispatch: ['weight', 'preference', 'member_version', 'member_updated_at'],
  member_management: ['weight', 'preference', 'member_version', 'member_updated_at', 'registered'],
  race: ['weight', 'preference', 'member_version', 'member_updated_at', 'contact', 'emergency_contact_name', 'emergency_contact_phone', 'birthday', 'nationality', 'sex', 'has_national_id', 'has_address', 'notes', 'version', 'created_at', 'updated_at',
    'has_profile', 'latest_image_attachment_id', 'has_attachment'],
};
function memberListView(row, account) {
  if (account.role === 'super') return row;
  const fields = [...memberListFields.base, ...['dispatch', 'member_management', 'race'].filter(code => can(account, code)).flatMap(code => memberListFields[code])];
  return Object.fromEntries(fields.map(key => [key, row[key]]));
}

async function memberProfileApi(request, db, method, memberId, account) {
  if (method !== 'GET') requirePermission(account, 'race');
  else requireStaff(account);
  if (!memberId && method === 'GET') {
    const rows = await sql(db,
      'SELECT m.id AS member_id,m.serial_no,m.name,m.nickname,m.weight,m.preference,m.active,m.line_contact_id,m.instagram_account,' +
      'm.updated_at AS member_updated_at,m.version AS member_version,' +
      'p.contact,p.emergency_contact_name,p.emergency_contact_phone,p.birthday,p.nationality,p.sex,(p.national_id IS NOT NULL) AS has_national_id,(p.address IS NOT NULL) AS has_address,p.notes,' +
      'p.version,p.created_at,p.updated_at,' +
      'lb.bound_at AS line_bound_at,lb.display_name AS line_name,lb.picture_url AS line_picture,' +
      'a.username AS account_username,a.role AS account_role,a.active AS account_active,l.line_name AS account_line_name,l.line_picture AS line_avatar,' +
      '(l.account_id IS NOT NULL) AS account_line_bound,c.expires_at AS claim_expires_at ' +
      'FROM dispatch_members m LEFT JOIN member_profiles p ON p.member_id=m.id ' +
      'LEFT JOIN line_bindings lb ON lb.member_id=m.id ' +
      'LEFT JOIN accounts a ON a.member_id=m.id LEFT JOIN account_line_logins l ON l.account_id=a.id ' +
      'LEFT JOIN member_claim_links c ON c.member_id=m.id AND c.revoked_at IS NULL AND c.used_at IS NULL AND c.expires_at>? ' +
      'ORDER BY m.active DESC, m.nickname, m.name, m.id', timestamp()).all();
    // Latest image attachment per member for the admin list thumbnail.
    // The ids are only listed for race staff; the image itself goes through
    // the race-only member endpoint.
    // 只有 PDF 的隊員不可被佔位誤標成「無照片」，故一併回傳是否有附件。
    const attachments = await sql(db,
      'SELECT a.member_id,a.id,a.content_type FROM member_race_attachments a ' +
      "WHERE a.status='active' AND a.kind='athlete' " +
      'ORDER BY a.created_at DESC, a.id DESC').all();
    const latestImage = new Map();
    const withAttachment = new Set();
    for (const item of attachments.results) {
      withAttachment.add(item.member_id);
      if (item.content_type.startsWith('image/') && !latestImage.has(item.member_id)) latestImage.set(item.member_id, item);
    }
    return json({ members: rows.results.map(row => memberListView({ ...row, line_avatar: lineAvatarUrl(row.line_avatar), active: Boolean(row.active), registered: Boolean(row.account_username),
      has_national_id: Boolean(row.has_national_id), has_address: Boolean(row.has_address), account_line_bound: Boolean(row.account_line_bound),
      has_profile: row.version !== null, version: row.version ?? 0, line_bound: row.line_bound_at !== null,
      latest_image_attachment_id: latestImage.get(row.member_id)?.id ?? null,
      has_attachment: withAttachment.has(row.member_id) }, account)) });
  }
  // 清單只回報證號與地址有無；內容在開啟單一隊員的賽務資料時才讀取。
  if (memberId && method === 'GET') {
    const row = await sql(db, 'SELECT m.id AS member_id,p.national_id,p.address,p.contact,p.emergency_contact_name,p.emergency_contact_phone,p.birthday,p.nationality,p.sex,p.notes,p.updated_at FROM dispatch_members m LEFT JOIN member_profiles p ON p.member_id=m.id WHERE m.id=?', memberId).first();
    requireValue(row, 404, msg('common.member_not_found'));
    return json(row);
  }
  if (memberId && method === 'PUT') {
    const body = await bodyOf(request);
    const { notes, ...checked } = validatedMemberProfile(body);
    // 未送出的欄位不變更原內容；明確送空字串或 null 才清空。
    const values = Object.fromEntries(Object.entries({ ...checked, notes }).filter(([key]) => Object.hasOwn(body, key)));
    const keys = Object.keys(values);
    const member = await sql(db, 'SELECT id,name,nickname,version FROM dispatch_members WHERE id=?', memberId).first();
    requireValue(member, 404, msg('common.member_not_found'));
    // 姓名屬賽務資料，在此編輯；變更時須帶 member_version，與 profile
    // version 一起守衛，兩筆寫入同批完成，任一版本衝突都不寫入。
    let nameChange = null;
    if (body.name !== undefined) {
      requireValue(typeof body.name === 'string' && body.name.trim().length <= 100, 400, msg('members.names_can_up_100_characters'));
      const name = body.name.trim();
      requireValue(name || member.nickname, 400, msg('members.enter_at_least_name_nickname'));
      requireValue(name || !member.name, 400, msg('members.name_required')); // 財務對帳要用，可以更正、不能清空
      if (name !== member.name) {
        requireValue(body.member_version === member.version, 409, msg('members.members_basic_details_have_been_changed'));
        nameChange = name;
      }
    }
    const prior = await sql(db, 'SELECT * FROM member_profiles WHERE member_id=?', memberId).first();
    const blanks = raceBlanks({ ...prior, name: member.name }, { ...values, ...(nameChange === null ? {} : { name: nameChange }) }).length > 0;
    if (blanks) await requireNoPendingRace(db, memberId);
    const kept = blanks ? ' AND NOT ' + hasPendingRace('?') : '';
    const keptBindings = blanks ? [memberId] : [];
    const now = timestamp();
    const actor = actorBindings(account);
    if (!prior) requireValue(body.version === undefined || body.version === 0, 409, msg('members.member_record_has_been_changed_refresh'));
    else requireValue(body.version === prior.version, 409, msg('members.member_record_has_been_changed_refresh'));
    const profileWrite = prior
      ? sql(db,
        'UPDATE member_profiles SET ' + keys.map(key => key + '=?,').join('') + 'updated_at=?,version=version+1 ' +
        'WHERE member_id=? AND version=?' + kept + ' AND ' + actorGuard +
        (nameChange === null ? '' : ' AND EXISTS (SELECT 1 FROM dispatch_members WHERE id=? AND version=? AND name=?)'),
        ...Object.values(values), now, memberId, prior.version, ...keptBindings, ...actor,
        ...(nameChange === null ? [] : [memberId, member.version + 1, nameChange]))
      : sql(db,
        'INSERT INTO member_profiles (member_id' + (keys.length ? ',' + keys.join(',') : '') + ',created_at,updated_at) ' +
        'SELECT ?,' + '?,'.repeat(keys.length) + '?,? WHERE ' + actorGuard +
        (nameChange === null
          ? ' AND EXISTS (SELECT 1 FROM dispatch_members WHERE id=?)'
          : ' AND EXISTS (SELECT 1 FROM dispatch_members WHERE id=? AND version=? AND name=?)' +
            ' AND NOT EXISTS (SELECT 1 FROM member_profiles WHERE member_id=?)'),
        memberId, ...Object.values(values), now, now, ...actor, memberId,
        ...(nameChange === null ? [] : [member.version + 1, nameChange, memberId]));
    if (nameChange === null) {
      await commitChange(db, profileWrite, account, ['member_profile.updated'], memberId);
    } else {
      const nameWrite = sql(db,
        'UPDATE dispatch_members SET name=?,version=version+1 WHERE id=? AND version=?' + kept + ' AND ' + actorGuard +
        (prior
          ? ' AND EXISTS (SELECT 1 FROM member_profiles WHERE member_id=? AND version=?)'
          : ' AND NOT EXISTS (SELECT 1 FROM member_profiles WHERE member_id=?)'),
        nameChange, memberId, member.version, ...keptBindings, ...actor, memberId, ...(prior ? [prior.version] : []));
      const results = await db.batch([nameWrite, profileWrite,
        auditAfterWrite(db, account, ['member_profile.updated', 'dispatch.member'], memberId)]);
      requireValue(results[0].meta.changes === 1 && results[1].meta.changes === 1,
        409, msg('members.member_record_has_been_changed_refresh'));
    }
    return json({ member_id: memberId, version: (prior?.version ?? 0) + 1, created: !prior,
      member_version: member.version + (nameChange === null ? 0 : 1) }, prior ? 200 : 201);
  }
  throw new RequestError(405, msg('common.action_isnt_available_here'));
}

