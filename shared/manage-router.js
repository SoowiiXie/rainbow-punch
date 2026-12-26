async function manage(request, env, path, method, account) {
  const db = env.DB;
  const noticeCategories = path.match(/^\/api\/admin\/notices\/categories(?:\/([a-f0-9-]{36}))?$/);
  if (noticeCategories) return noticeCategoryApi(db, method, noticeCategories[1], method === 'GET' ? undefined : await bodyOf(request), account);
  const notices = path.match(/^\/api\/admin\/notices(?:\/([a-f0-9-]{36}))?$/);
  if (notices) return manageNotices(db, method, notices[1], account, method === 'GET' ? undefined : await bodyOf(request), env);
  if (path === '/api/admin/today' && method === 'GET') return json(await staffToday(db, account));
  if (path === '/api/admin/marquee') return staffMarquee(request, db, method, account);
  const links = path.match(/^\/api\/admin\/accounts\/([a-f0-9-]{36})\/(line|member)$/);
  if (links) return manageAccountLinks(request, db, method, links[1], links[2], account);
  const accounts = path.match(/^\/api\/admin\/accounts(?:\/([a-f0-9-]{36})(\/reset)?)?$/);
  if (accounts || path === '/api/admin/audit') {
    requireValue(account.role === 'super', 403, msg('common.only_super_admins_can_use'));
    if (accounts) return manageAccounts(db, method, accounts[1], accounts[2], account, method === 'GET' ? undefined : await bodyOf(request));
    return auditPageApi(request, db, method);
  }
  throw new RequestError(404, msg('common.feature_wasnt_found'));
}
