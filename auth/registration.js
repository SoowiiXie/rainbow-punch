// 首次註冊：LINE 身分由 callback 在後端驗證後暫存，瀏覽器只持有隨機 Cookie token。
// 前端送來的 LINE ID、角色或隊員識別碼一律拒絕；認領目標取自認領連結，不取自表單。
const registerCookie = '__Host-rp_register';
const registerLifetime = 30 * 60 * 1000;
const registerCookieHeader = (value, maxAge) => registerCookie + '=' + value + '; Max-Age=' + maxAge + '; Path=/; Secure; HttpOnly; SameSite=Lax';

async function beginRegistration(env, request, identity, next, invitation, ...cookies) {
  const db = env.DB;
  const token = claimToken(request);
  const claim = token && await openClaim(db, 'token_hash', await digest(token));
  // 帶著失效的認領連結時停下來說明，不可默默建立另一份主檔。
  if (token && !claim) return lineRedirect('/claim', ...cookies, claimCookieHeader('', 0));
  // 從補件連結進來、但該隊員還沒有帳號：直接註冊會多出一份主檔，先請本人索取認領連結。
  const raceLink = !claim && await raceLinkOf(db, request);
  if (raceLink && !await sql(db, 'SELECT 1 FROM accounts WHERE member_id=?', raceLink.member_id).first()) {
    return lineRedirect('/home?line=need_claim', ...cookies, raceLinkCookieHeader('', 0));
  }
  // 個資告知尚未確認，或沒有有效的註冊連結與認領連結：不暫存 LINE 身分，也不建立任何資料。連結保留，開放後可再使用。
  const invite = claim ? null : await openInvite(db, invitation);
  if (!registrationAllowed(env, claim || invite)) return lineRedirect('/home?line=registration_closed', ...cookies);
  const pending = random(32);
  const now = Date.now();
  await db.batch([
    sql(db, 'DELETE FROM line_registrations WHERE expires_at<=? OR line_sub=?', now, identity.sub),
    sql(db, 'INSERT INTO line_registrations (token_hash,line_sub,line_name,line_picture,claim_id,invite_id,expires_at) VALUES (?,?,?,?,?,?,?)',
      await digest(pending), identity.sub, identity.name || null, identity.picture, claim?.id ?? null, invite?.id ?? null, now + registerLifetime),
  ]);
  // 註冊連結留在 Cookie：表單逾時要重新驗證 LINE 時，不必再點一次連結。
  return lineRedirect('/register' + (next && next !== '/home' ? '?next=' + encodeURIComponent(next) : ''), ...cookies, claimCookieHeader('', 0), ...(invite ? [inviteCookieHeader(invitation, inviteLifetime)] : []), registerCookieHeader(pending, registerLifetime / 1000));
}

async function pendingRegistration(db, request) {
  const token = request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-rp_register=([a-f0-9]{64})(?:;|$)/)?.[1];
  if (!token) return null;
  return sql(db, 'SELECT * FROM line_registrations WHERE token_hash=? AND expires_at>?', await digest(token), Date.now()).first();
}

// 註冊必填；認領既有主檔時，主檔已有的內容可以留空沿用。LINE ID（2026/12/23 隊長確認）、證號、地址、照片與緊急聯絡人選填。
const registerRequired = { contact: msg('common.phone'), name: msg('members.legal_name'), nationality: msg('common.nationality'), sex: msg('common.sex'), birthday: msg('common.date_birth') };
async function claimedFields(db, memberId) {
  const row = await sql(db, 'SELECT m.line_contact_id,m.name,p.contact,p.nationality,p.sex,p.birthday FROM dispatch_members m LEFT JOIN member_profiles p ON p.member_id=m.id WHERE m.id=?', memberId).first();
  return ['line_contact_id', ...Object.keys(registerRequired)].filter(key => row[key]);
}

async function registrationApi(request, env, method) {
  const db = env.DB;
  const pending = await pendingRegistration(db, request);
  const claim = pending?.claim_id ? await openClaim(db, 'id', pending.claim_id) : null;
  const invited = claim ?? (pending?.invite_id ? await openInviteById(db, pending.invite_id) : null); // 填寫期間連結被停用就不能完成
  if (method === 'GET') {
    // 等待期間告知內容或限制有變動時，已暫存的身分也不能繼續。
    if (!pending || !registrationAllowed(env, invited) && !(pending.claim_id && !claim)) return json({ pending: null, invited_only: !registrationAllowed(env, null) });
    return json({ privacy: privacyApproved(env) ? privacyNotice() : null, pending: { name: pending.line_name, picture: pending.line_picture }, claim_invalid: Boolean(pending.claim_id && !claim),
      claim: claim && { serial_no: claim.serial_no, nickname: claim.nickname, weight: claim.weight, preference: claim.preference, member_version: claim.member_version, on_file: await claimedFields(db, claim.member_id) } });
  }
  requireValue(method === 'POST', 405, msg('common.action_isnt_available_here'));
  const body = await bodyOf(request);
  requireValue(pending, 401, msg('auth.line_verification_expired_registration_already_d'));
  requireValue(!pending.claim_id || claim, 409, msg('auth.claim_link_no_longer_valid_ask'));
  requireValue(registrationAllowed(env, invited), 403, msg('auth.registration_not_open'));
  const { username: rawUsername, password, member_version, privacy_version, ...personal } = body;
  requireValue(Object.keys(personal).every(key => selfMemberKeys.includes(key) || selfProfileKeys.includes(key)), 400, msg('auth.registration_includes_fields_cant_set'));
  for (const key of ['nickname', 'weight', 'preference']) requireValue(Object.hasOwn(personal, key), 400, msg('auth.enter_nickname_approximate_weight_paddling_side'));
  // 沒填的必填欄位一次列出；認領時留空代表沿用主檔。
  for (const key of Object.keys(registerRequired)) if (typeof personal[key] === 'string' && !personal[key].trim()) delete personal[key];
  const onFile = claim ? await claimedFields(db, claim.member_id) : [];
  const lacking = Object.keys(registerRequired).filter(key => !Object.hasOwn(personal, key) && !onFile.includes(key)).map(key => registerRequired[key]);
  requireValue(!lacking.length, 400, msg('auth.registration_missing_fields', { fields: lacking }));
  const { member, profile } = selfValues(personal, claim?.nickname);
  if (claim) {
    requireValue(member_version === claim.member_version, 409, msg('auth.member_record_has_been_updated_refresh'));
    // 認領時未填的選填欄位保留既有資料。
    for (const values of [member, profile]) for (const key of Object.keys(values)) if (values[key] === null || values[key] === '') delete values[key];
    if (Object.hasOwn(personal, 'preference')) member.preference = personal.preference;
  }
  requirePrivacyVersion(privacy_version);
  const username = usernameOf(rawUsername);
  validatePassword(password);
  // 以同一次 LINE 驗證為單位限流；不用 IP，避免隊員大會同一網路多人註冊時被擋。
  await rateLimit(db, [['register:' + pending.token_hash, 20]]);
  const conflict = async () => {
    requireValue(!await sql(db, 'SELECT 1 FROM account_line_logins WHERE line_sub=?', pending.line_sub).first(), 409, msg('auth.line_account_already_registered_just_log'));
    requireValue(!await sql(db, 'SELECT 1 FROM accounts WHERE username=?', username).first(), 409, msg('auth.username_taken_choose_another'));
  };
  await conflict();

  const accountId = crypto.randomUUID();
  const memberId = claim?.member_id ?? crypto.randomUUID();
  const now = timestamp();
  const hash = await passwordHash(password);
  const created = 'EXISTS (SELECT 1 FROM accounts WHERE id=?)';
  const columns = Object.keys(member);
  const profileKeys = Object.keys(profile).filter(key => profile[key] !== null);
  // 單一 D1 交易：第一筆以暫存身分（及認領資格）為條件，其後各筆都以前面已成立為條件；
  // 唯一鍵衝突會讓整批回復，不留下孤立的帳號、主檔或已消耗的認領連結。
  const writes = claim ? [
    sql(db, 'UPDATE dispatch_members SET ' + columns.map(key => key + '=?').join(',') + ',updated_at=?,version=version+1 WHERE id=? AND version=? ' +
      'AND EXISTS (SELECT 1 FROM line_registrations WHERE token_hash=? AND claim_id=?) AND EXISTS (SELECT 1 FROM member_claim_links c WHERE c.id=? AND ' + claimOpen + ')',
      ...Object.values(member), now, memberId, claim.member_version, pending.token_hash, claim.id, claim.id, now),
  ] : [
    sql(db, 'INSERT INTO dispatch_members (id,name,nickname,weight,preference,active,notes,line_contact_id,instagram_account,updated_at,serial_no) ' +
      "SELECT ?,?,?,?,?,1,'',?,?,?,(SELECT COALESCE(MAX(serial_no),0)+1 FROM dispatch_members) " +
      'WHERE EXISTS (SELECT 1 FROM line_registrations p WHERE p.token_hash=? AND p.claim_id IS NULL AND (?=1 OR EXISTS (SELECT 1 FROM registration_links l WHERE l.id=p.invite_id AND ' + inviteOpen + ')))',
      memberId, member.name ?? '', member.nickname, member.weight, member.preference, member.line_contact_id ?? null, member.instagram_account ?? null, now, pending.token_hash, Number(registrationAllowed(env, null)), now),
  ];
  writes.push(
    sql(db, "INSERT INTO accounts (id,username,position,role,member_id,active,password_hash,must_change,created_at,updated_at) SELECT ?,?,'隊員','member',?,1,?,0,?,? WHERE changes()=1",
      accountId, username, memberId, hash, now, now),
    sql(db, 'INSERT INTO account_line_logins (account_id,line_sub,line_name,line_picture,linked_at) SELECT ?,line_sub,line_name,line_picture,? FROM line_registrations WHERE token_hash=? AND ' + created,
      accountId, now, pending.token_hash, accountId),
  );
  if (profileKeys.length) writes.push(profileUpsert(db, memberId, Object.fromEntries(profileKeys.map(key => [key, profile[key]])), now, created, [accountId]));
  writes.push(privacyWrite(db, accountId, requestLanguage(request), now, created, [accountId]));
  if (claim) writes.push(sql(db, 'UPDATE member_claim_links SET used_at=?,account_id=? WHERE id=? AND ' + created, now, accountId, claim.id, accountId));
  writes.push(
    sql(db, 'DELETE FROM line_registrations WHERE token_hash=? AND ' + created, pending.token_hash, accountId),
    auditAfterWrite(db, { username }, [claim ? 'member.claimed' : 'member.registered'], memberId),
  );
  let results;
  try { results = await db.batch(writes); }
  catch (error) { await conflict(); throw error; }
  if (results[1].meta.changes !== 1) {
    await conflict();
    throw new RequestError(409, msg('auth.data_has_changed_registration_already_done'));
  }
  // 只有超管能給權限，所以通知超管；連結直接打開這個人的帳號。通知失敗不影響註冊。
  await superAccounts(db).then(accounts => notify(env, { accounts, type: 'member.registered', title: '有人註冊了', body: (member.nickname ?? claim?.nickname ?? username) + '。要當幹部的話，點這裡加權限。',
    url: '/central?admin=accounts&account=' + accountId, key: 'member.registered:' + accountId })).catch(error => console.error('Registration notice failed', error?.name));
  const response = await issueSession(db, await sql(db, 'SELECT * FROM accounts WHERE id=?', accountId).first());
  for (const cookie of [registerCookieHeader('', 0), inviteCookieHeader('', 0)]) response.headers.append('Set-Cookie', cookie);
  return response;
}
