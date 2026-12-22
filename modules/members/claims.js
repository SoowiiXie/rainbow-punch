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
  requireValue(account.role === 'super', 403, '僅超級管理員可管理認領連結。');
  const member = await sql(db, 'SELECT m.id,a.id AS account_id FROM dispatch_members m LEFT JOIN accounts a ON a.member_id=m.id WHERE m.id=?', memberId).first();
  requireValue(member, 404, '找不到這位隊員。');
  const actor = actorBindings(account);
  if (method === 'POST') {
    const body = await bodyOf(request);
    const days = body.days === undefined ? 7 : body.days;
    requireValue(Number.isInteger(days) && days >= 1 && days <= 30, 400, '有效天數須為 1–30 的整數。');
    requireValue(!member.account_id, 409, '這位隊員已有登入帳號，不能再認領。');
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
    requireValue(results[1].meta.changes === 1, 409, '資料已變更，請重新整理後重試。');
    return json({ id, expires_at: expiresAt, url: new URL(request.url).origin + '/claim/' + token }, 201);
  }
  if (method === 'DELETE') {
    await bodyOf(request);
    await commitChange(db, sql(db, 'UPDATE member_claim_links SET revoked_at=? WHERE member_id=? AND revoked_at IS NULL AND used_at IS NULL AND ' + actorGuard,
      timestamp(), memberId, ...actor), account, ['member_claim.revoked'], memberId, '目前沒有可撤銷的認領連結。');
    return json({ ok: true });
  }
  throw new RequestError(405, '此操作不適用。');
}

// /claim/<token>：驗證後把 token 換成短效 Cookie 並移出網址列；開啟或被預覽都不會消耗認領資格。
async function claimPage(request, env, url) {
  const db = env.DB;
  const respond = (content, status = 200) => new Response(shell('認領隊員資料｜彩虹重擊 Rainbow Punch', content, '/members', 'official'), { status, headers: {
    ...privateHeaders, 'Content-Type': 'text/html; charset=utf-8', 'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; base-uri 'none'; form-action 'self'; object-src 'none'" } });
  const invalid = () => respond(`<main id="main" class="section wrap"><section class="admin-card auth-card"><h1>認領連結無效</h1>
<p>連結可能已過期、已使用或已撤銷。請重新開啟幹部傳給你的連結；若仍無法使用，請聯絡幹部重新產生。</p></section></main>`, 404);
  requireValue(request.method === 'GET', 405, '此操作不適用。');
  if (url.pathname !== '/claim') {
    const token = url.pathname.slice('/claim/'.length);
    if (!/^[A-Za-z0-9_-]{43}$/.test(token) || !await openClaim(db, 'token_hash', await digest(token))) return invalid();
    return new Response(null, { status: 303, headers: { ...privateHeaders, Location: '/claim', 'Referrer-Policy': 'no-referrer',
      'Set-Cookie': claimCookieHeader(token, 3600) } });
  }
  const token = claimToken(request);
  const claim = token && await openClaim(db, 'token_hash', await digest(token));
  if (!claim) return invalid();
  return respond(`<main id="main" class="section wrap"><section class="admin-card auth-card"><p class="kicker">認領隊員資料</p>
<h1>#${formatSerial(claim.serial_no)} ${escapeHtml(claim.nickname || '隊員')}</h1>
<p>請確認這是你的隊員資料。用自己的 LINE 驗證並設定帳號密碼後，就會連結到這份資料，原有的繳費、賽事與排船紀錄都會保留。</p>
<p>如果不是你，請不要繼續，並通知幹部。</p>
<div class="admin-actions"><a class="button line-button" href="/line/login?from=members">這是我，使用 LINE 繼續</a></div></section></main>`);
}
