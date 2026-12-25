// 全隊共用的註冊連結 /join/<token>：超級管理員產生，貼到群組後可重複使用。資料庫只存雜湊，連結只在產生時顯示一次。
// 個人用的認領連結是另一種，見 modules/members/claims.js。
const inviteCookie = '__Host-rp_invite';
const inviteLifetime = 24 * 60 * 60; // 秒；填到一半離開，一天內回來不用再點連結。每次使用都會重新檢查連結
const inviteOpen = 'l.revoked_at IS NULL AND l.expires_at>?';
const inviteCookieHeader = (value, maxAge) => inviteCookie + '=' + value + '; Max-Age=' + maxAge + '; Path=/; Secure; HttpOnly; SameSite=Lax';
// 十六進位：會放進 LINE 授權的 state，那裡只能用英數字。
const inviteToken = request => request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-rp_invite=([a-f0-9]{40})(?:;|$)/)?.[1] ?? null;

const openInviteById = (db, id) => sql(db, 'SELECT l.id FROM registration_links l WHERE l.id=? AND ' + inviteOpen, id, timestamp()).first();
const openInvite = async (db, token) => token ? sql(db, 'SELECT l.id FROM registration_links l WHERE l.token_hash=? AND ' + inviteOpen, await digest(token), timestamp()).first() : null;

async function registrationLinkApi(request, env, method, account) {
  const db = env.DB;
  requireValue(account.role === 'super', 403, msg('auth.only_super_admins_registration_link'));
  const actor = actorBindings(account);
  if (method === 'GET') {
    const link = await sql(db, 'SELECT l.expires_at,l.created_at FROM registration_links l WHERE ' + inviteOpen, timestamp()).first();
    return json({ link });
  }
  if (method === 'POST') {
    const { days = 30 } = await bodyOf(request);
    requireValue(Number.isInteger(days) && days >= 1 && days <= 30, 400, msg('common.valid_days_must_whole_number_from'));
    const token = random(20);
    const now = timestamp();
    const expiresAt = new Date(Date.now() + days * 86400000).toISOString();
    // 換新時，同批停用原本的連結。
    const results = await db.batch([
      sql(db, 'UPDATE registration_links SET revoked_at=? WHERE revoked_at IS NULL AND ' + actorGuard, now, ...actor),
      sql(db, 'INSERT INTO registration_links (id,token_hash,expires_at,created_by,created_at) SELECT ?,?,?,?,? WHERE ' + actorGuard, crypto.randomUUID(), await digest(token), expiresAt, account.username, now, ...actor),
      auditAfterWrite(db, account, ['registration_link.created'], 'registration_link'),
    ]);
    requireValue(results[1].meta.changes === 1, 409, msg('common.data_has_changed_refresh_try_again'));
    return json({ url: new URL(request.url).origin + '/join/' + token, link: { expires_at: expiresAt, created_at: now } }, 201);
  }
  if (method === 'DELETE') {
    await bodyOf(request);
    await commitChange(db, sql(db, 'UPDATE registration_links SET revoked_at=? WHERE revoked_at IS NULL AND ' + actorGuard, timestamp(), ...actor),
      account, ['registration_link.revoked'], 'registration_link', msg('auth.no_registration_link'));
    return json({ ok: true });
  }
  throw new RequestError(405, msg('common.action_isnt_available_here'));
}

// 開啟連結：已登入直接回首頁，其他人看到 LINE 按鈕。網址不轉走，貼到群組時 LINE 才抓得到預覽；開啟或預覽都不會消耗連結。
async function joinPage(request, env, url) {
  requireValue(request.method === 'GET', 405, msg('common.action_isnt_available_here'));
  const db = env.DB;
  const t = translator(requestLanguage(request));
  const token = url.pathname.match(/^\/join\/([a-f0-9]{40})$/)?.[1];
  const valid = Boolean(await openInvite(db, token));
  if (valid && await getSession(db, request)) return lineRedirect('/home', inviteCookieHeader('', 0));
  const retry = url.searchParams.has('retry');
  const content = valid ? `<p class="kicker">${t('auth.join_kicker')}</p><h1>${t('auth.join_title')}</h1>${retry ? `<p role="alert"><strong>${t('auth.line_login_wasnt_finished_try_once')}</strong></p>` : ''}
<p>${t('auth.join_text')}</p><div class="admin-actions"><a class="button line-button" href="/line/login?next=/home${retry ? '&amp;retry=1' : ''}">${t('members.log_in_sign_up_with_line')}</a></div><p><small>${t('auth.join_existing')}</small></p>`
    : `<h1>${t('auth.join_invalid_title')}</h1><p>${t('auth.join_invalid_text')}</p>`;
  const headers = new Headers({ ...privateHeaders, 'Content-Type': 'text/html; charset=utf-8', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex',
    'Content-Security-Policy': "default-src 'self'; base-uri 'none'; form-action 'self'; object-src 'none'; frame-ancestors 'none'" });
  if (valid) headers.append('Set-Cookie', inviteCookieHeader(token, inviteLifetime));
  return new Response(shell(t(valid ? 'auth.join_title' : 'auth.join_invalid_title') + '｜彩虹重擊 Rainbow Punch', `<main id="main" class="section wrap"><section class="admin-card auth-card">${content}</section></main>`,
    valid ? url.pathname : '/join', valid ? '<script src="/join.js" defer></script>' : '', 'guest', t), { status: valid ? 200 : 404, headers });
}
