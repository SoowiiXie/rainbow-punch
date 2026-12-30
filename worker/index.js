async function api(request, env, url) {
  const db = env.DB;
  const path = url.pathname;
  const method = request.method;
  if (path === '/api/notices' && method === 'GET') return json({ notices: await withTranslations(db, 'notice', await visibleNotices(db, await getSession(db, request)), requestLanguage(request)) });
  if (path === '/api/river' && method === 'GET') return json({ cameras: await cameraList(env, true) });
  if (path === '/api/river/cards' && method === 'GET') return json({
    html: riverCameraContent(await cameraList(env, true), url.origin, translator(requestLanguage(request))),
  });
  if (method === 'POST' && path === '/api/session') return login(db, request, await bodyOf(request));
  if (method === 'POST' && path === '/api/setup') return setup(db, env, request, await bodyOf(request));
  if (method === 'GET' && path === '/api/line-login') return lineLoginStatus(request, env);
  if (path === '/api/password-reset') return passwordResetApi(request, env, method);
  if (path === '/api/notifications/count' && method === 'GET') return notificationCountApi(request, env);
  if (path === '/api/register') return registrationApi(request, env, method);
  const account = await getSession(db, request);
  requireValue(account, 401, msg('common.log_in_first'));
  if (path === '/api/session' && method === 'GET') return json({ account: accountView(account) }, 200, await renewedSession(db, request, account));
  if (path === '/api/logout' && method === 'POST') {
    await bodyOf(request);
    await sql(db, 'DELETE FROM sessions WHERE token_hash = ?', account.token_hash).run();
    await pushRemoveSession(db, account);
    await background(env, realtimeRecheck(env, account.id));
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) });
  }
  if (path === '/api/password' && method === 'POST') return changePassword(env, account, await bodyOf(request));
  requireValue(!account.must_change, 403, msg('common.change_initial_password_first'));
  if (/^\/api\/(?:me\/)?activities(?:\/|$)/.test(path)) return activityApi(request, env, path, method, account);
  const notice = method === 'GET' && path.match(/^\/api\/me\/notices(?:\/([a-f0-9-]{36}))?$/);
  if (notice) return memberNoticeApi(db, account, notice[1], requestLanguage(request));
  if (path === '/api/me/boats') return memberBoatApi(env, url, method, account);
  if (path === '/api/me/calendar' || path.startsWith('/api/me/calendar/')) return calendarApi(request, env, url, method, account);
  if (path === '/api/me/training' || path.startsWith('/api/me/training/')) return trainingSelfApi(request, env, url, method, account);
  if (path === '/api/me/privacy') return privacyApi(request, env, method, account);
  if (path === '/api/me/avatar') return avatarApi(request, env, method, account);
  if (path === '/api/me' || path.startsWith('/api/me/')) return selfApi(request, env, path, method, account);
  if (path === '/api/fees') return memberFeeApi(request, env, url, method, account);
  if (path === '/api/notifications' || path.startsWith('/api/notifications/')) return notificationApi(request, env, url, method, account, true);
  if (path === '/api/push' || path.startsWith('/api/push/')) return pushApi(request, env, path, method, account);
  if (path === '/api/synastry') return synastryApi(request, env, method, account);
  if (path === '/api/match' || path.startsWith('/api/match/')) return matchApi(request, env, path, method, account);
  if (path === '/api/friendly-shops') return friendlyShopApi(request, db, method, account);
  if (path === '/api/breakfast') return breakfastApi(request, db, method, account);
  if (path === '/api/feedback') return feedbackApi(request, env, method, account);
  if (path === '/api/routes' || path.startsWith('/api/routes/')) return rowRouteApi(request, env, path, method, account);
  // 以下（含自行解除 LINE 綁定）僅限幹部；各功能另以 requirePermission() 檢查功能權限。隊員本人 API 須放在此行之前並檢查本人身分。
  requireStaff(account);
  if (path === '/api/line-login/unlink' && method === 'POST') {
    await bodyOf(request);
    return lineLoginUnlink(db, account);
  }
  if (path === '/api/ai-connections' || path.startsWith('/api/ai-connections/')) return aiConnectionApi(request, env, url, method, account);
  if (path.startsWith('/api/admin/translations/')) return translationApi(request, env, path, method, account);
  if (path === '/api/admin/feedback' || path.startsWith('/api/admin/feedback/')) return feedbackAdminApi(request, db, url, method, account);
  if (path === '/api/admin/registration-link') return registrationLinkApi(request, env, method, account);
  if (path === '/api/admin/schedule') return scheduleApi(request, db, method, account);
  const memberTag = path.match(/^\/api\/admin\/member-tags(?:\/([a-f0-9-]{36})(\/members)?)?$/);
  if (memberTag) return memberTagApi(request, db, method, memberTag[1], memberTag[2], account);
  const profilePurge = path.match(/^\/api\/admin\/member-profiles\/([^/]+)\/purge$/);
  if (profilePurge) {
    requireValue(account.role === 'super', 403, msg('common.only_super_admins_can_manage_member'));
    throw new RequestError(405, msg('common.clearing_race_details_disabled_deactivate_member'));
  }
  const profileLine = path.match(/^\/api\/admin\/member-profiles\/([^/]+)\/line-binding$/);
  if (profileLine) return memberLineUnbindApi(db, method, decodeURIComponent(profileLine[1]), account);
  const profileClaim = path.match(/^\/api\/admin\/member-profiles\/([^/]+)\/claim$/);
  if (profileClaim) return memberClaimApi(request, db, method, decodeURIComponent(profileClaim[1]), account);
  const profileAttachments = path.match(/^\/api\/admin\/member-profiles\/([^/]+)\/attachments(?:\/([a-f0-9-]{36}))?$/);
  if (profileAttachments) return memberAttachmentsApi(request, env, method,
    decodeURIComponent(profileAttachments[1]), account, profileAttachments[2]);
  const profileRaces = path.match(/^\/api\/admin\/member-profiles\/([^/]+)\/races$/);
  if (profileRaces) return memberRacesApi(request, db, method,
    decodeURIComponent(profileRaces[1]), account);
  const profiles = path.match(/^\/api\/admin\/member-profiles(?:\/([^/]+))?$/);
  if (profiles) return memberProfileApi(request, db, method,
    profiles[1] ? decodeURIComponent(profiles[1]) : null, account);
  const feeFinance = path.match(/^\/api\/admin\/fees\/([a-f0-9-]{36})\/entries\/([^/]+)\/payment$/);
  if(feeFinance) return feeFinanceApi(request,env,account,method,feeFinance[1],decodeURIComponent(feeFinance[2]));
  const feeProof = path.match(/^\/api\/admin\/fees\/([a-f0-9-]{36})\/entries\/([^/]+)\/proof$/);
  if(feeProof) return feeProofApi(request,env,account,method,feeProof[1],decodeURIComponent(feeProof[2]));
  const feeExport = path.match(/^\/api\/admin\/fees\/([a-f0-9-]{36})\/export$/);
  if(feeExport) return feeCsvExport(env,account,method,feeExport[1]);
  const fees = path.match(/^\/api\/admin\/fees(?:\/(settings|methods|seasons|status|[a-f0-9-]{36})(?:\/([^/]+)(?:\/([^/]+))?)?)?$/);
  if (fees) return feeManageApi(request,env,method,account,fees[1],fees[2],fees[3] ? decodeURIComponent(fees[3]) : null);
  if (path === '/api/admin/races/seed-demo') return raceSeedDemoApi(request, env, method, account);
  const races = path.match(/^\/api\/admin\/races(?:\/([a-f0-9-]{36})(?:\/(fields|entries|links|officers|export|submission|submissions|attachments|purge-supplements)(?:\/([a-f0-9-]{36})(?:\/(values|attachments))?)?)?)?$/);
  if (races) return raceApi(request, env, method, races[1], account,
    races[2] ? { type: races[2], id: races[3] ?? null, sub: races[4] ?? null } : undefined);
  if (path === '/api/admin/river') return manageRiver(request, env, account);
  if (path === '/api/admin/export' && method === 'GET') return exportBusiness(env, account);
  if (path.startsWith("/api/admin/dispatch/")) return dispatchApi(request, env, url, account);
  if (path === '/api/admin/activities' || path.startsWith('/api/admin/activities/')) return activityAdminApi(request, env, path, method, account);
  if (path.startsWith('/api/admin/training/')) return trainingAdminApi(request, env, path, method, account);
  const response = await manage(request, env, path, method, account);
  const changed = method !== 'GET' && path.match(/^\/api\/admin\/accounts\/([a-f0-9-]{36})(?:\/|$)/);
  if (changed) await background(env, realtimeRecheck(env, changed[1]));
  return response;
}


export default {
  // Cron Trigger（wrangler.jsonc）：共用排程通知（預設停用），以及中斷的賽務資料清除、R2 刪除與內容翻譯的重試、到期通知的每日清除、練習隔天中午自動完成出席。失敗會拋出，Cloudflare 的 Cron 記錄才看得到。
  async scheduled(event, bindings, ctx) {
    const env = ctx ? { ...bindings, waitUntil: promise => ctx.waitUntil(promise) } : bindings;
    const results = await Promise.allSettled([runScheduledNotices(env), runRaceDataClears(env), runTranslations(env), clearExpiredNotifications(env), autoFinalizeAttendance(env), flushMatchPhotos(env)]);
    for (const { reason } of results) if (reason) throw reason;
  },
  async fetch(request, bindings, ctx) {
    const env = ctx ? { ...bindings, waitUntil: promise => ctx.waitUntil(promise) } : bindings;
    try {
      const url = new URL(request.url);
      if (url.pathname === realtimePath) return await realtimeConnect(request, env, url);
      if (url.pathname === '/_sites/mcp') return new Response(null, { status: 404 });
      // 舊合成測試入口不對正式站開放；一般環境一律使用本人帳號 OAuth。
      if (url.pathname === '/mcp' && env.RP_CLOUDFLARE_HOSTED !== '1' && env.RP_MCP_OWNER_EMAIL) return await siteMcp(request, env);
      if (url.pathname === '/mcp') return await aiMcp(request, env, url);
      const oauth = await aiOauth(request, env, url);
      if (oauth) return oauth;
      if (url.pathname === '/language') return switchLanguage(request, url);
      if (url.pathname === '/theme') return switchTheme(request, url);
      if (url.pathname === lineWebhookPath) return await lineWebhook(request, env);
      if (url.pathname === lineLoginPath || url.pathname === lineLoginCallbackPath) return await lineLoginRoute(request, env, url);
      if (url.pathname === '/claim' || url.pathname.startsWith('/claim/')) return await claimPage(request, env, url);
      if (url.pathname === '/join' || url.pathname.startsWith('/join/')) return await joinPage(request, env, url);
      const raceLink = url.pathname.startsWith('/race-entry/') && raceLinkRedirect(request, url);
      if (raceLink) return raceLink;
      if (url.pathname.startsWith('/api/')) return localized(await api(request, env, url), requestLanguage(request));
      return await page(url, env, request);
    } catch (error) {
      if (error instanceof RequestError) return errorResponse(error.text, error.status, request);
      console.error(error.name, error.message);
      return errorResponse(msg('common.something_went_wrong_try_again_later'), 500, request);
    }
  },
};

