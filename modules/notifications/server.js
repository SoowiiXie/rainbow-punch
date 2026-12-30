// 站內通知：記錄曾經發生的業務事件，有歷史與已讀狀態。待辦提醒（未繳款、缺件）仍由 selfReminders() 即時計算，不存這裡。
const notificationPageSize = 20;

// 各模組共用。請在業務資料「確定寫入成功之後」呼叫；通知失敗只記錄，不影響原本的操作。
// 會同時：寫入站內通知、更新已開啟的頁面、推播到已啟用的裝置（推播只有固定的中性文字，不含以下任何內容）。
// 收件人：members 為隊員主檔 id（沒有帳號或帳號停用者略過），或 accounts 為帳號 id（見 recipients.js）。
// key 為事件識別，同一帳號相同 key 只會通知一次。url 只接受 shared/return-path.js 列出的站內頁面。
// title、body 不得放證號、聯絡方式、附件、LINE user ID 或繳費明細。回傳實際新增的筆數。
const notify = (env, item) => notifyMany(env, [item]);

// 同一次操作有多則不同內容時一起寫入（例如一次公布多艘船），查詢與推播次數不隨則數增加。
async function notifyMany(env, items) {
  if (!items.length) return 0;
  try {
    const written = await env.DB.batch(items.map(item => notificationInsert(env.DB, item)));
    const accounts = written.flatMap(({ results }) => results.map(row => row.account_id));
    if (accounts.length) await background(env, realtimePublish(env, accounts, 'notifications.changed', { push: true }));
    return accounts.length;
  } catch (error) {
    console.error('Notification failed', items[0].type, error?.name, error?.message);
    return 0;
  }
}

// at 只有意見信箱使用：存較粗的時間，避免從通知對回送出的人。
function notificationInsert(db, { members, accounts, type, title, body = '', url = null, key, at = timestamp() }) {
  const target = url === null ? null : safeReturnPath(url);
  if (url !== null && !target) console.error('Notification url not allowed', type);
  return sql(db, 'INSERT INTO notifications (account_id,type,title,body,target_url,event_key,created_at) ' +
    'SELECT a.id,?,?,?,?,?,? FROM accounts a WHERE a.active=1 AND ' + (members ? 'a.member_id' : 'a.id') + ' IN (SELECT value FROM json_each(?)) ' +
    'ON CONFLICT(account_id,event_key) DO NOTHING RETURNING account_id',
    type, title.slice(0, 120), body.slice(0, 300), target, key, at, JSON.stringify(members ?? accounts));
}

// 管理操作的 notify 欄位：未帶即通知，幹部可取消勾選（例如測試時）。
const notifyWanted = body => {
  requireValue(body.notify === undefined || typeof body.notify === 'boolean', 400, msg('notifications.specify_whether_notify'));
  return body.notify !== false;
};

const unreadCount = async (db, accountId) => (await sql(db, 'SELECT count(*) AS n FROM notifications WHERE account_id=? AND read_at IS NULL', accountId).first()).n;

// 每頁載入時查詢；未登入回 200 而不是錯誤，也不查資料。
async function notificationCountApi(request, env) {
  const account = await getSession(env.DB, request);
  if (!account || account.must_change) return json({ signed_in: false });
  const { name, picture } = await accountHeader(env.DB, account);
  return json({ signed_in: true, viewer: viewerOf(account), name, ...(picture ? { picture } : {}), unread: await unreadCount(env.DB, account.id), realtime: Boolean(env.REALTIME),
    ...(await matchViewer(env, account) ? { match: true } : {}), // 只有開放的人才多這一欄，見 modules/match/README.md
    // 這次登入的代號，前端用來判斷是否需要重新確認裝置訂閱；不能用來登入。
    session: account.token_hash.slice(0, 16) }, 200, await renewedSession(env.DB, request, account));
}

// 接收者一律取自登入帳號；別人的通知與不存在的通知結果相同。
async function notificationApi(request, env, url, method, account, website = false) {
  const db = env.DB;
  if (url.pathname === '/api/notifications') {
    requireValue(method === 'GET', 405, msg('common.action_isnt_available_here'));
    const before = url.searchParams.get('before');
    requireValue(before === null || /^[1-9]\d{0,14}$/.test(before), 400, msg('notifications.invalid_page_number'));
    const { results } = await sql(db, 'SELECT id,type,title,body,target_url,created_at,read_at FROM notifications WHERE account_id=? AND (? IS NULL OR id<?) ORDER BY id DESC LIMIT ?',
      account.id, before && Number(before), before && Number(before), notificationPageSize + 1).all();
    const items = results.slice(0, notificationPageSize);
    // 站內且有功能權限時才展開中性通知；舊通知也適用。資料庫、推播與 MCP 不變。
    if (website && items.some(item => item.type === matchNoticeType) && await matchViewer(env, account)) {
      const language = requestLanguage(request);
      for (const item of items) if (item.type === matchNoticeType) {
        item.title = msg('match.notification_title').in(language);
        item.body = msg('match.open_pairs').in(language);
        item.target_url = '/match?tab=pairs';
      }
    }
    return json({ items, next: results.length > items.length ? items.at(-1).id : null, unread: await unreadCount(db, account.id) });
  }
  requireValue(url.pathname === '/api/notifications/read', 404, msg('common.feature_wasnt_found'));
  requireValue(method === 'POST', 405, msg('common.action_isnt_available_here'));
  const body = await bodyOf(request);
  // { id } 標記單筆；{ through } 標記到這一筆為止，避免把畫面上還沒出現的新通知一起標為已讀。
  const [key] = Object.keys(body);
  requireValue(Object.keys(body).length === 1 && ['id', 'through'].includes(key) && Number.isSafeInteger(body[key]) && body[key] > 0, 400, msg('notifications.choose_notifications_mark_as_read'));
  const { meta } = await sql(db, 'UPDATE notifications SET read_at=? WHERE account_id=? AND read_at IS NULL AND id' + (key === 'id' ? '=?' : '<=?'), timestamp(), account.id, body[key]).run();
  if (meta.changes) await background(env, realtimePublish(env, [account.id], 'notifications.changed'));
  return json({ ok: true, unread: await unreadCount(db, account.id) });
}
