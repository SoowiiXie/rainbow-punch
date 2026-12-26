// 隊員專屬、單場賽事的限時補件連結，以及登入後的本人賽事與補件。
// 連結只存 SHA-256 雜湊，明文不進稽核；session_hash 欄位為免登入時期保留，不再使用。
const raceLinkCookie = '__Host-rp_race';

function base64UrlToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function raceLinkApi(request, db, method, raceId, linkId, account) {
  await draftRace(db, raceId);
  if (!linkId && method === 'GET') {
    const rows = await sql(db,
      'SELECT l.id,l.race_id,l.member_id,l.expires_at,l.revoked_at,l.created_by,l.created_at,l.last_used_at,' +
      'm.name AS member_name,m.nickname AS member_nickname ' +
      'FROM race_links l JOIN dispatch_members m ON m.id=l.member_id WHERE l.race_id=? ' +
      'ORDER BY l.created_at DESC, l.id', raceId).all();
    const now = timestamp();
    return json({ links: rows.results.map(row => ({ ...row,
      status: row.revoked_at ? 'revoked' : row.expires_at <= now ? 'expired' : 'active' })) });
  }
  if (!linkId && method === 'POST') {
    const body = await bodyOf(request);
    requireValue(typeof body.member_id === 'string' && body.member_id.trim(), 400, msg('common.select_member'));
    const days = body.days === undefined || body.days === null || body.days === '' ? 7 : Number(body.days);
    requireValue(Number.isInteger(days) && days >= 1 && days <= 30, 400, msg('common.valid_days_must_whole_number_from'));
    const member = await sql(db, 'SELECT id,EXISTS (SELECT 1 FROM accounts WHERE member_id=dispatch_members.id) AS registered FROM dispatch_members WHERE id=?', body.member_id).first();
    requireValue(member, 400, msg('common.member_not_found'));
    const token = base64UrlToken();
    const newId = crypto.randomUUID();
    const now = timestamp();
    const expiresAt = new Date(Date.now() + days * 86400000).toISOString();
    // Reissuing replaces any still-active link for the same member and race.
    const results = await db.batch([
      sql(db, 'UPDATE race_links SET revoked_at=? WHERE race_id=? AND member_id=? AND revoked_at IS NULL AND ' + actorGuard,
        now, raceId, body.member_id, ...actorBindings(account)),
      sql(db, 'INSERT INTO race_links (id,token_hash,race_id,member_id,expires_at,created_by,created_at) ' +
        'SELECT ?,?,?,?,?,?,? WHERE ' + actorGuard +
        " AND EXISTS (SELECT 1 FROM race_events WHERE id=? AND status='draft')" +
        ' AND EXISTS (SELECT 1 FROM dispatch_members WHERE id=?)',
        newId, await digest(token), raceId, body.member_id, expiresAt, account.username, now,
        ...actorBindings(account), raceId, body.member_id),
      auditAfterWrite(db, account, ['race_link.created'], raceId),
    ]);
    requireValue(results[1].meta.changes === 1, 409, msg('common.data_has_changed_refresh_try_again'));
    return json({ id: newId, member_id: body.member_id, registered: Boolean(member.registered), expires_at: expiresAt,
      url: new URL(request.url).origin + '/race-entry/' + token }, 201);
  }
  if (linkId && method === 'DELETE') {
    await bodyOf(request);
    const prior = await sql(db, 'SELECT id,revoked_at FROM race_links WHERE id=? AND race_id=?', linkId, raceId).first();
    requireValue(prior, 404, msg('races.timed_link_not_found'));
    requireValue(!prior.revoked_at, 409, msg('races.link_has_already_been_revoked'));
    await commitChange(db, sql(db,
      'UPDATE race_links SET revoked_at=?,session_hash=NULL,session_expires_at=NULL ' +
      'WHERE id=? AND race_id=? AND revoked_at IS NULL AND ' + actorGuard,
      timestamp(), linkId, raceId, ...actorBindings(account)),
      account, ['race_link.revoked'], raceId);
    return json({ ok: true });
  }
  throw new RequestError(405, msg('common.action_isnt_available_here'));
}

// 本人被選入的賽事與尚缺項目；沿用名單的缺件計算，只回傳欄位名稱，不回傳內容。
// 本人的賽事缺件，與名單的缺件計算相同；組別由幹部設定，證號、地址與證件依 raceCollects。只回傳欄位名稱。
const ownMissing = (fields, files) => [...fields.filter(field => !field.value && field.profile_source && raceNeeds(field.field_id)).map(field => field.label), ...requiredRaceFiles.filter(kind => !files.includes(kind)).map(kind => raceFileLabels[kind])];
const memberRaceFiles = async (db, memberId) => (await sql(db, "SELECT kind FROM member_race_attachments WHERE member_id=? AND status='active'", memberId).all()).results.map(row => row.kind);
// 本人的資料齊全程度，供活動報名頁顯示；報名時另由 requireRaceReady() 把關。
// 活動回應只有欄位代號與名稱，不夾帶個資；報名頁要核對的內容由畫面另向本人的 /api/me 取得。
async function memberRaceState(db, memberId, raceId) {
  const [row, files, submitted] = await Promise.all([sql(db, 'SELECT ' + raceProfileColumns + ' FROM dispatch_members m LEFT JOIN member_profiles p ON p.member_id=m.id WHERE m.id=?', memberId).first(), memberRaceFiles(db, memberId),
    sql(db, "SELECT 1 FROM race_entries WHERE race_id=? AND member_id=? AND processing_status='confirmed'", raceId, memberId).first()]);
  const { fields } = entryFieldState(row, { groups_json: '[]' });
  return { submitted: Boolean(submitted), ready: [...fields.filter(field => field.profile_source && field.value && raceNeeds(field.field_id)).map(field => ({ id: field.field_id, label: field.label })), ...requiredRaceFiles.filter(kind => files.includes(kind)).map(kind => ({ id: kind, label: raceFileLabels[kind] }))], missing: submitted ? [] : ownMissing(fields, files) };
}

// 已送件的賽事不再檢查缺件：資料可能已依本人選擇清除。
// 已取消的活動不再列出，也不再提醒補件；名單仍保留在賽務後台。
async function ownRaces(db, memberId) {
  const { results } = await sql(db, 'SELECT ' + raceEntryColumns + ',r.name AS race_name,r.groups_json FROM race_entries e JOIN race_events r ON r.id=e.race_id ' +
    "JOIN dispatch_members m ON m.id=e.member_id LEFT JOIN member_profiles p ON p.member_id=e.member_id WHERE e.member_id=? AND r.status='draft' AND NOT EXISTS (SELECT 1 FROM activities a WHERE a.id=r.activity_id AND a.status='cancelled') ORDER BY r.created_at DESC,r.id", memberId).all();
  const files = results.length ? await memberRaceFiles(db, memberId) : [];
  return results.map(entry => ({ race_id: entry.race_id, race_name: entry.race_name, group_name: entry.group_name, submitted: raceSubmitted(entry), missing: raceSubmitted(entry) ? [] : ownMissing(entryFieldState(entry, entry).fields, files) }));
}

async function raceReminder(db, memberId) {
  const races = (await ownRaces(db, memberId)).filter(race => race.missing.length);
  return races.length ? { key: 'races', title: msg('races.race_details_complete_count_race', { count: races.length }),
    items: races.map(race => msg('races.race_missing_fields', { race: race.race_name, fields: race.missing })), action: { label: msg('races.add_details'), url: '/race-entry' } } : null;
}

// 舊補件連結只作為導引：先把 token 移出網址列存成短效 Cookie，登入後才比對。
// 連結本身不給任何資料，也不能取代登入。
const raceLinkCookieHeader = (value, maxAge) => raceLinkCookie + '=' + value + '; Max-Age=' + maxAge + '; Path=/; Secure; HttpOnly; SameSite=Lax';
function raceLinkRedirect(request, url) {
  const token = url.pathname.slice('/race-entry/'.length);
  if (request.method !== 'GET' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  return new Response(null, { status: 303, headers: { ...privateHeaders, Location: '/race-entry', 'Referrer-Policy': 'no-referrer', 'Set-Cookie': raceLinkCookieHeader(token, 3600) } });
}

async function raceLinkOf(db, request) {
  const token = request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-rp_race=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
  if (!token) return undefined;
  return sql(db, 'SELECT id,race_id,member_id FROM race_links WHERE token_hash=? AND revoked_at IS NULL AND expires_at>?', await digest(token), timestamp()).first();
}

// GET /api/me/races：一律依登入帳號的 member_id。帶著補件連結時另外回報是否為本人的有效連結。
async function ownRacesApi(request, db, account) {
  const memberId = requireMemberId(account);
  const races = await ownRaces(db, memberId);
  const link = await raceLinkOf(db, request);
  if (link === undefined) return json({ races, link: null });
  if (!link) return json({ races, link: { status: 'invalid' } }, 200, { 'Set-Cookie': raceLinkCookieHeader('', 0) });
  // 不透露連結屬於誰；保留 Cookie，改用正確帳號登入後即可使用。
  if (link.member_id !== memberId) return json({ races, link: { status: 'mismatch' } });
  await sql(db, 'UPDATE race_links SET last_used_at=? WHERE id=?', timestamp(), link.id).run();
  return json({ races, link: { status: 'ok', race_id: link.race_id } }, 200, { 'Set-Cookie': raceLinkCookieHeader('', 0) });
}
