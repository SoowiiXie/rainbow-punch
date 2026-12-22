// Stage 5: one-member-one-race expiring links. Members have no accounts;
// staff send the link through an already-confirmed channel. Only SHA-256
// hashes of the token and of the exchanged session are stored, and neither
// plaintext ever enters the audit log.
const raceLinkCookie = '__Host-rp_race';
const raceLinkSessionLifetime = 2 * 60 * 60 * 1000;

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
    requireValue(typeof body.member_id === 'string' && body.member_id.trim(), 400, '請選擇隊員。');
    const days = body.days === undefined || body.days === null || body.days === '' ? 7 : Number(body.days);
    requireValue(Number.isInteger(days) && days >= 1 && days <= 30, 400, '有效天數須為 1–30 的整數。');
    const member = await sql(db, 'SELECT id FROM dispatch_members WHERE id=?', body.member_id).first();
    requireValue(member, 400, '找不到這位隊員。');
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
    requireValue(results[1].meta.changes === 1, 409, '資料已變更，請重新整理後重試。');
    return json({ id: newId, member_id: body.member_id, expires_at: expiresAt,
      url: new URL(request.url).origin + '/race-entry/' + token }, 201);
  }
  if (linkId && method === 'DELETE') {
    await bodyOf(request);
    const prior = await sql(db, 'SELECT id,revoked_at FROM race_links WHERE id=? AND race_id=?', linkId, raceId).first();
    requireValue(prior, 404, '找不到限時連結。');
    requireValue(!prior.revoked_at, 409, '這條連結已經撤銷。');
    await commitChange(db, sql(db,
      'UPDATE race_links SET revoked_at=?,session_hash=NULL,session_expires_at=NULL ' +
      'WHERE id=? AND race_id=? AND revoked_at IS NULL AND ' + actorGuard,
      timestamp(), linkId, raceId, ...actorBindings(account)),
      account, ['race_link.revoked'], raceId);
    return json({ ok: true });
  }
  throw new RequestError(405, '此操作不適用。');
}

function raceEntryHtml(title, content, status = 200, headers = {}) {
  return new Response(shell(title + '｜彩虹重擊 Rainbow Punch', content, '/race-entry', 'official',
    '<script src="/race-entry.js" defer></script>'), { status, headers: {
    ...privateHeaders, 'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': "default-src 'self'; base-uri 'none'; form-action 'self'; object-src 'none'",
    'Referrer-Policy': 'no-referrer', ...headers } });
}

// One identical response for unknown, expired and revoked links/sessions,
// so the page never reveals which case occurred or whose link it was.
function raceEntryInvalid(status = 404) {
  return raceEntryHtml('連結無效', `<main id="main" class="section wrap">
<section class="admin-card"><h1>連結無效或已過期</h1>
<p>請重新開啟賽務傳給你的專屬連結；若仍無法開啟，請聯絡賽務重新發送。</p></section></main>`, status);
}

async function activeRaceLink(db, column, hash) {
  const link = await sql(db,
    'SELECT l.id,l.race_id,l.member_id,l.expires_at,l.revoked_at,l.session_expires_at,l.session_hash,' +
    'r.name AS race_name,r.groups_json,m.name AS member_name,m.nickname AS member_nickname,' +
    'm.weight AS member_weight,m.preference AS member_preference,' +
    'p.contact AS profile_contact,p.emergency_contact AS profile_emergency_contact,' +
    'p.emergency_contact_name AS profile_emergency_name,' +
    'p.emergency_contact_phone AS profile_emergency_phone,p.birthday AS profile_birthday ' +
    'FROM race_links l JOIN race_events r ON r.id=l.race_id ' +
    'JOIN dispatch_members m ON m.id=l.member_id ' +
    'LEFT JOIN member_profiles p ON p.member_id=l.member_id WHERE l.' + column + '=?', hash).first();
  if (!link || link.revoked_at || link.expires_at <= timestamp()) return null;
  return link;
}

async function raceEntrySession(db, request) {
  const token = request.headers.get('Cookie')
    ?.match(/(?:^|;\s*)__Host-rp_race=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
  if (!token) return null;
  const link = await activeRaceLink(db, 'session_hash', await digest(token));
  if (!link || !link.session_expires_at || link.session_expires_at <= timestamp()) return null;
  return link;
}

// Member attachment routes under the supplement link session. The session
// alone decides whose entry this is; attachment ids of other members are
// indistinguishable from unknown ids.
async function raceEntryAttachments(request, env, url) {
  const db = env.DB;
  const wantsJson = request.headers.get('Accept')?.includes('application/json');
  const link = await raceEntrySession(db, request);
  if (!link) return raceEntryInvalid();
  const entry = await sql(db, 'SELECT ' + raceEntryColumns + ' FROM race_entries e ' +
    'JOIN dispatch_members m ON m.id=e.member_id LEFT JOIN member_profiles p ON p.member_id=e.member_id ' +
    'WHERE e.race_id=? AND e.member_id=?', link.race_id, link.member_id).first();
  if (!entry) return raceEntryInvalid();
  try {
    if (url.pathname === '/race-entry/attachments') {
      requireValue(request.method === 'POST', 405, '此操作不適用。');
      requireSameOrigin(request);
      await rateLimit(db, [['race-attachment-ip:' +
        (request.headers.get('CF-Connecting-IP') ?? 'unknown'), 30]]);
      requireAttachmentBucket(env);
      const upload = await validatedAttachmentUpload(request);
      const attachment = await storeRaceAttachment(env, db, link.race_id, entry, upload, '隊員連結');
      await sql(db, 'UPDATE race_links SET last_used_at=? WHERE id=?', timestamp(), link.id).run();
      if (wantsJson) return json({ ok: true, attachment: attachmentView(attachment) }, 201);
      return new Response(null, { status: 303, headers: { ...privateHeaders,
        Location: '/race-entry?saved=1', 'Referrer-Policy': 'no-referrer' } });
    }
    const match = url.pathname.match(/^\/race-entry\/attachments\/([a-f0-9-]{36})(\/delete)?$/);
    requireValue(match, 404, '找不到參賽個人照片。');
    const attachment = await raceAttachmentRow(db, match[1]);
    requireValue(attachment && attachment.member_id === link.member_id, 404, '找不到參賽個人照片。');
    if (!match[2] && request.method === 'GET') return downloadRaceAttachment(env, attachment,
      url.searchParams.get('inline') === '1');
    requireValue(match[2] && request.method === 'POST', 405, '此操作不適用。');
    requireSameOrigin(request);
    await deleteRaceAttachment(env, db, attachment, '隊員連結', link.race_id);
    return new Response(null, { status: 303, headers: { ...privateHeaders,
      Location: '/race-entry?saved=1', 'Referrer-Policy': 'no-referrer' } });
  } catch (error) {
    if (error instanceof RequestError) {
      if (wantsJson) return json({ error: error.message }, error.status);
      if (error.status === 404) return raceEntryInvalid();
      return raceEntryHtml('參賽個人照片', `<main id="main" class="section wrap">
<section class="admin-card"><h1>參賽個人照片操作未完成</h1><p>${escapeHtml(error.message)}</p>
<p><a href="/race-entry">回到補件頁</a></p></section></main>`, error.status);
    }
    throw error;
  }
}


// R2: a supplement link edits only the fixed personal fields, regardless
// of legacy per-race field definitions. All values live in the member master.
const supplementProfileFields = [
  ['name', '姓名', 'text', 100],
  // 補件連結未經登入，證號只能填寫或更換，不回顯。
  ['national_id', '身分證字號／居留證號碼', 'text', 20],
  ['contact', '聯絡電話', 'text', 200],
  ['emergency_name', '緊急聯絡人', 'text', 100],
  ['emergency_phone', '緊急聯絡人電話', 'text', 40],
  ['birthday', '生日', 'date', 10],
];

async function saveSupplementProfile(db, link, entry, form) {
  const allowed = new Set(['member_id', 'member_version', 'profile_version',
    ...supplementProfileFields.map(([source]) => 'profile_' + source)]);
  for (const key of form.keys()) {
    requireValue(allowed.has(key) && form.getAll(key).length === 1,
      400, '僅能修改個人賽務資料，參賽組別由幹部設定。');
  }
  if (!supplementProfileFields.some(([source]) => form.has('profile_' + source))) return false;
  const memberVersion = form.get('member_version');
  const profileVersion = form.get('profile_version');
  requireValue(memberVersion === String(entry.member_version) &&
    profileVersion === String(entry.profile_version), 409, '資料已變更，請重新開啟補件頁後再儲存。');
  const value = source => form.has('profile_' + source)
    ? form.get('profile_' + source) : profileSourceValue(entry, source);
  const name = String(value('name') ?? '').trim();
  requireValue(name.length <= 100 && (name || entry.member_nickname), 400, '姓名最多 100 字，姓名與暱稱至少填一項。');
  const [contact, emergencyName, emergencyPhone, birthday] = validatedMemberProfile({
    contact: value('contact'), emergency_contact_name: value('emergency_name'),
    emergency_contact_phone: value('emergency_phone'), birthday: value('birthday')
  });
  const nationalId = nationalIdOf(form.get('profile_national_id')); // 留空＝不變更
  const now = timestamp();
  // Guard the entire batch by the active session, enrollment and versions
  // at write time. D1 batch is transactional; changes() gates each write
  // and audit, preventing a partial profile/name update on a stale form.
  const results = await db.batch([
    sql(db, 'UPDATE race_links SET last_used_at=? WHERE id=? AND session_hash=? AND revoked_at IS NULL ' +
      'AND expires_at>? AND session_expires_at>? ' +
      'AND EXISTS (SELECT 1 FROM race_entries WHERE id=? AND race_id=? AND member_id=?) ' +
      'AND EXISTS (SELECT 1 FROM dispatch_members WHERE id=? AND version=?) ' +
      'AND COALESCE((SELECT version FROM member_profiles WHERE member_id=?),0)=?',
      now, link.id, link.session_hash, now, now, entry.id, link.race_id, link.member_id,
      link.member_id, entry.member_version, link.member_id, entry.profile_version),
    sql(db, 'UPDATE dispatch_members SET name=?,updated_at=?,version=version+1 WHERE id=? AND changes()=1',
      name, now, link.member_id),
    sql(db, 'INSERT INTO member_profiles (member_id,contact,emergency_contact_name,emergency_contact_phone,birthday,national_id,created_at,updated_at) ' +
      'SELECT ?,?,?,?,?,?,?,? WHERE changes()=1 ON CONFLICT(member_id) DO UPDATE SET ' +
      'contact=excluded.contact,emergency_contact_name=excluded.emergency_contact_name,' +
      'emergency_contact_phone=excluded.emergency_contact_phone,birthday=excluded.birthday,' +
      'national_id=COALESCE(excluded.national_id,member_profiles.national_id),' +
      'updated_at=excluded.updated_at,version=member_profiles.version+1',
      link.member_id, contact, emergencyName, emergencyPhone, birthday, nationalId, now, now),
    auditAfterWrite(db, { username: '隊員連結' }, ['member_profile.updated'], link.member_id),
  ]);
  requireValue(results[0].meta.changes === 1 && results[1].meta.changes === 1 && results[2].meta.changes === 1,
    409, '資料已變更，請重新開啟補件頁後再儲存。');
  return true;
}

async function raceEntryPage(request, env, url) {
  const db = env.DB;
  if (url.pathname === '/race-entry/attachments' ||
      url.pathname.startsWith('/race-entry/attachments/')) {
    return raceEntryAttachments(request, env, url);
  }
  const token = url.pathname === '/race-entry' ? null : url.pathname.slice('/race-entry/'.length);
  if (token !== null) {
    // Exchange the link token for a short HttpOnly session, then redirect so
    // the token leaves the address bar, history and referrer.
    if (request.method !== 'GET' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return raceEntryInvalid();
    try {
      await rateLimit(db, [['race-link-ip:' + (request.headers.get('CF-Connecting-IP') ?? 'unknown'), 60]]);
    } catch (error) {
      if (error instanceof RequestError && error.status === 429) return raceEntryInvalid(429);
      throw error;
    }
    const link = await activeRaceLink(db, 'token_hash', await digest(token));
    if (!link) return raceEntryInvalid();
    const session = base64UrlToken();
    const sessionExpires = Math.min(Date.parse(link.expires_at), Date.now() + raceLinkSessionLifetime);
    const updated = await sql(db,
      'UPDATE race_links SET session_hash=?,session_expires_at=?,last_used_at=? ' +
      'WHERE id=? AND revoked_at IS NULL AND expires_at>?',
      await digest(session), new Date(sessionExpires).toISOString(), timestamp(), link.id, timestamp()).run();
    if (!updated.meta.changes) return raceEntryInvalid();
    const maxAge = Math.max(1, Math.floor((sessionExpires - Date.now()) / 1000));
    return new Response(null, { status: 303, headers: { ...privateHeaders, Location: '/race-entry',
      'Referrer-Policy': 'no-referrer',
      'Set-Cookie': raceLinkCookie + '=' + session + '; Max-Age=' + maxAge +
        '; Path=/; Secure; HttpOnly; SameSite=Lax' } });
  }
  const link = await raceEntrySession(db, request);
  if (!link) return raceEntryInvalid();
  // Staff enroll members; the link only lets the member fill missing fields.
  const entry = await sql(db, 'SELECT ' + raceEntryColumns + ' FROM race_entries e ' +
    'JOIN dispatch_members m ON m.id=e.member_id LEFT JOIN member_profiles p ON p.member_id=e.member_id ' +
    'WHERE e.race_id=? AND e.member_id=?', link.race_id, link.member_id).first();
  const memberName = link.member_nickname
    ? link.member_nickname + '（' + link.member_name + '）' : link.member_name;
  if (!entry) {
    return raceEntryHtml('賽事補件', `<main id="main" class="section wrap">
<section class="admin-card"><h1>${escapeHtml(link.race_name)}</h1>
<p>隊員：<strong>${escapeHtml(memberName)}</strong></p>
<p>你目前不在這場賽事的報名名單中，如有疑問請聯絡賽務。</p></section></main>`);
  }
  if (request.method === 'POST') {
    try {
      requireSameOrigin(request);
      requireValue(request.headers.get('Content-Type')?.split(';')[0] === 'application/x-www-form-urlencoded',
        415, '需要表單請求。');
      const raw = await request.text();
      requireValue(raw.length <= 20000, 413, '內容過長。');
      const form = new URLSearchParams(raw);
      const saved = await saveSupplementProfile(db, link, entry, form);
      if (!saved) return new Response(null, { status: 303, headers: { ...privateHeaders,
        Location: '/race-entry', 'Referrer-Policy': 'no-referrer' } });
      return new Response(null, { status: 303, headers: { ...privateHeaders,
        Location: '/race-entry?saved=1', 'Referrer-Policy': 'no-referrer' } });
    } catch (error) {
      if (error instanceof RequestError) {
        return raceEntryHtml('賽事補件', `<main id="main" class="section wrap">
<section class="admin-card"><h1>補件未送出</h1><p>${escapeHtml(error.message)}</p>
<p><a href="/race-entry">回到補件頁</a></p></section></main>`, error.status);
      }
      return raceEntryHtml('賽事補件', `<main id="main" class="section wrap">
<section class="admin-card"><h1>補件未送出</h1><p>儲存失敗：${escapeHtml(String(error?.message ?? error))}</p>
<p><a href="/race-entry">回到補件頁</a></p></section></main>`, 500);
    }
  }
  if (request.method !== 'GET') {
    return raceEntryHtml('賽事補件', `<main id="main" class="section wrap">
<section class="admin-card"><h1>補件未送出</h1><p>此操作不適用。</p>
<p><a href="/race-entry">回到補件頁</a></p></section></main>`, 405);
  }
  const state = entryFieldState(entry, link);
  const attachments = (await sql(db,
    'SELECT a.id,a.filename,a.content_type,a.size,a.created_at FROM member_race_attachments a ' +
    "WHERE a.member_id=? AND a.status='active'", link.member_id).all()).results;
  const editable = supplementProfileFields.map(([source, label, type, max]) =>
    ({ source, label, type, max, value: source === 'national_id' ? '' : profileSourceValue(entry, source) ?? '' }));
  const carried = editable.filter(field => field.value);
  return raceEntryHtml('賽事補件', `<main id="main" class="section wrap">
<section class="admin-card"><p class="kicker">賽事補件</p>
<h1>${escapeHtml(link.race_name)}</h1>
<p>隊員：<strong>${escapeHtml(memberName)}</strong></p>
${url.searchParams.get('saved') === '1' ? '<p role="status"><strong>✓ 補件成功，資料已儲存。</strong></p>' : ''}
<p>${state.missing.length ? '尚缺：' + escapeHtml(state.missing.join('、')) : '必填欄位已齊全。'}</p>
${state.fields.filter(field => !field.profile_source && ['參賽組別','組別'].includes(field.label)).map(field =>
  '<p>' + escapeHtml(field.label) + '：' + escapeHtml(field.value ?? '尚未由幹部選定') + '</p>').join('')}
${carried.length ? '<p>以下資料由永久資料帶入，如有錯誤可直接修改後送出，會同步更新賽務資料：' + escapeHtml(carried.map(field => field.label).join('、')) + '</p>' : ''}
<small>個資告知（占位，正式版待 12/21 會議確認）：本表單資料僅供本場賽事報名使用，將提供給主辦方辦理報名；如需更正或刪除，請聯絡賽務。</small>
<h2>參賽個人照片</h2>
<p>要換照片直接選新檔案，選完自動上傳並取代舊照片，不用按下方送出。</p>
<ul class="admin-list" data-race-attachment-list>${attachments.map(item => '<li><strong>' +
  escapeHtml(item.filename) + '</strong><p>' + escapeHtml(item.content_type) + ' · ' +
  Math.max(1, Math.round(item.size / 1024)) + ' KB' +
  '</p>' +
  (item.content_type.startsWith('image/')
    ? '<a href="/race-entry/attachments/' + item.id + '?inline=1" target="_blank" rel="noopener">' +
      '<img class="attachment-thumb" src="/race-entry/attachments/' + item.id + '?inline=1" alt="' +
      escapeHtml(item.filename) + ' 預覽" loading="lazy"></a>' : '') +
  '<div class="admin-actions"><a class="button subtle" href="/race-entry/attachments/' + item.id +
  '" download>下載</a><form method="post" action="/race-entry/attachments/' + item.id +
  '/delete"><button class="danger">刪除參賽個人照片</button></form></div></li>').join('')}</ul>
${attachments.length ? '' : '<div data-race-attachment-empty><div class="attachment-placeholder">尚無照片</div><p>還沒有上傳參賽個人照片。</p></div>'}
${env.ATTACHMENTS ? '' : '<p>參賽個人照片儲存尚未開通，請先聯絡賽務以其他管道繳交。</p>'}
<form class="admin-form" method="post" action="/race-entry/attachments" enctype="multipart/form-data" data-race-attachment-form>
<label>${attachments.length ? '更換參賽個人照片（選新檔案取代目前照片）' : '上傳參賽個人照片'}（JPG、PNG 或 PDF，5MB 以內，選完自動上傳）<input type="file" name="file" accept="image/jpeg,image/png,application/pdf" required></label>
</form>
<div data-inline-status data-race-attachment-status role="status" aria-live="polite"></div>
<form class="admin-form" method="post" action="/race-entry">
<input type="hidden" name="member_version" value="${entry.member_version}">
<input type="hidden" name="profile_version" value="${entry.profile_version}">
${editable.map(field => '<label>' + escapeHtml(field.label) +
  '<input type="' + field.type + '" name="profile_' + field.source + '" maxlength="' + field.max +
  '" value="' + escapeHtml(field.value) + '"' + (field.source === 'national_id'
    ? ' autocomplete="off" placeholder="' + (entry.profile_national_id ? '已填寫，留空不變更' : '尚未填寫') + '"' : '') + '></label>').join('')}
<div class="admin-actions"><button>送出欄位補件</button></div></form>
</section></main>`);
}
