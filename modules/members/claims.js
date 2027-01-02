function base64UrlToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// 既有主檔的一次性認領連結：超級管理員產生，專屬一位隊員。
// token 只在產生時顯示一次，資料庫只存雜湊；註冊完成的同一批次才標記使用。
const claimCookie = '__Host-rp_claim';
const claimOpen = 'c.revoked_at IS NULL AND c.used_at IS NULL AND c.expires_at>? ' +
  'AND NOT EXISTS (SELECT 1 FROM accounts WHERE member_id=c.member_id)';

async function openClaim(db, column, value) {
  return sql(db, 'SELECT c.id,c.member_id,m.serial_no,m.nickname,m.weight,m.preference,m.version AS member_version ' +
    'FROM member_claim_links c JOIN dispatch_members m ON m.id=c.member_id WHERE c.' + column + '=? AND ' + claimOpen,
    value, timestamp()).first();
}

function claimToken(request) {
  return request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-rp_claim=([A-Za-z0-9_-]{1,64})(?:;|$)/)?.[1] ?? null;
}
const claimCookieHeader = (value, maxAge) => claimCookie + '=' + value + '; Max-Age=' + maxAge + '; Path=/; Secure; HttpOnly; SameSite=Lax';

async function memberClaimApi(request, db, method, memberId, account) {
  requireValue(account.role === 'super', 403, msg('members.only_super_admins_can_manage_claim'));
  const member = await sql(db, 'SELECT m.id,a.id AS account_id FROM dispatch_members m LEFT JOIN accounts a ON a.member_id=m.id WHERE m.id=?', memberId).first();
  requireValue(member, 404, msg('common.member_not_found'));
  const actor = actorBindings(account);
  if (method === 'POST') {
    const body = await bodyOf(request);
    const days = body.days === undefined ? 7 : body.days;
    requireValue(Number.isInteger(days) && days >= 1 && days <= 30, 400, msg('common.valid_days_must_whole_number_from'));
    requireValue(!member.account_id, 409, msg('members.member_already_has_login_account_so'));
    const token = base64UrlToken();
    const now = timestamp();
    const id = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + days * 86400000).toISOString();
    // 重新產生時，同批撤銷先前未使用的連結。
    const results = await db.batch([
      sql(db, 'UPDATE member_claim_links SET revoked_at=? WHERE member_id=? AND revoked_at IS NULL AND used_at IS NULL AND ' + actorGuard, now, memberId, ...actor),
      sql(db, 'INSERT INTO member_claim_links (id,token_hash,member_id,expires_at,created_by,created_at) SELECT ?,?,?,?,?,? WHERE ' + actorGuard +
        ' AND NOT EXISTS (SELECT 1 FROM accounts WHERE member_id=?)', id, await digest(token), memberId, expiresAt, account.username, now, ...actor, memberId),
      auditAfterWrite(db, account, ['member_claim.created'], memberId),
    ]);
    requireValue(results[1].meta.changes === 1, 409, msg('common.data_has_changed_refresh_try_again'));
    return json({ id, expires_at: expiresAt, url: new URL(request.url).origin + '/claim/' + token }, 201);
  }
  if (method === 'DELETE') {
    await bodyOf(request);
    await commitChange(db, sql(db, 'UPDATE member_claim_links SET revoked_at=? WHERE member_id=? AND revoked_at IS NULL AND used_at IS NULL AND ' + actorGuard,
      timestamp(), memberId, ...actor), account, ['member_claim.revoked'], memberId, msg('members.theres_no_claim_link_revoke'));
    return json({ ok: true });
  }
  throw new RequestError(405, msg('common.action_isnt_available_here'));
}

// /claim/<token>：驗證後把 token 換成短效 Cookie 並移出網址列；開啟或被預覽都不會消耗認領資格。
async function claimPage(request, env, url) {
  const db = env.DB;
  const t = pageTranslator(request);
  const respond = (content, status = 200) => new Response(shell(msg('members.claim_member_record'), content, '/claim', '', 'guest', t), { status, headers: {
    ...privateHeaders, 'Content-Type': 'text/html; charset=utf-8', 'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; base-uri 'none'; form-action 'self'; object-src 'none'; frame-ancestors 'none'" } });
  const invalid = () => respond(`<main id="main" class="section wrap"><section class="admin-card auth-card"><h1>${t('members.claim_link_isnt_valid')}</h1>
<p>${t('members.link_may_have_expired_been_used')}</p></section></main>`, 404);
  requireValue(request.method === 'GET', 405, msg('common.action_isnt_available_here'));
  if (url.pathname !== '/claim') {
    const token = url.pathname.slice('/claim/'.length);
    if (!/^[A-Za-z0-9_-]{43}$/.test(token) || !await openClaim(db, 'token_hash', await digest(token))) return invalid();
    return new Response(null, { status: 303, headers: { ...privateHeaders, Location: '/claim', 'Referrer-Policy': 'no-referrer',
      'Set-Cookie': claimCookieHeader(token, 3600) } });
  }
  const token = claimToken(request);
  const claim = token && await openClaim(db, 'token_hash', await digest(token));
  if (!claim) return invalid();
  return respond(`<main id="main" class="section wrap"><section class="admin-card auth-card"><p class="kicker">${t('members.claim_member_record')}</p>
<h1>#${formatSerial(claim.serial_no)} ${escapeHtml(claim.nickname || t('common.member'))}</h1>
<p>${t('members.check_record_verify_with_own_line')}</p>
<p>${t('members.if_isnt_stop_here_tell_staff')}</p>
<div class="admin-actions"><a class="button line-button" href="/line/login?next=/home">${t('members.me_continue_with_line')}</a></div></section></main>`);
}
