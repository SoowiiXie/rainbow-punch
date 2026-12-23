// 站內通知：記錄曾經發生的業務事件，有歷史與已讀狀態。待辦提醒（未繳款、缺件）仍由 selfReminders() 即時計算，不存這裡。
const notificationPageSize = 20;

// 各模組共用。請在業務資料「確定寫入成功之後」呼叫；通知失敗只記錄，不影響原本的操作。
// 會同時：寫入站內通知、更新已開啟的頁面、推播到已啟用的裝置（推播只有固定的中性文字，不含以下任何內容）。
// 收件人：members 為隊員主檔 id（沒有帳號或帳號停用者略過），或 accounts 為帳號 id（見 recipients.js）。
// key 為事件識別，同一帳號相同 key 只會通知一次。url 只接受 shared/return-path.js 列出的站內頁面。
// title、body 不得放證號、聯絡方式、附件、LINE user ID 或繳費明細。回傳實際新增的筆數。
async function notify(env, { members, accounts, type, title, body = '', url = null, key }) {
  try {
    const target = url === null ? null : safeReturnPath(url);
    if (url !== null && !target) console.error('Notification url not allowed', type);
    const { results } = await sql(env.DB, 'INSERT INTO notifications (account_id,type,title,body,target_url,event_key,created_at) ' +
      'SELECT a.id,?,?,?,?,?,? FROM accounts a WHERE a.active=1 AND ' + (members ? 'a.member_id' : 'a.id') + ' IN (SELECT value FROM json_each(?)) ' +
      'ON CONFLICT(account_id,event_key) DO NOTHING RETURNING account_id',
      type, title.slice(0, 120), body.slice(0, 300), target, key, timestamp(), JSON.stringify(members ?? accounts)).all();
    if (results.length) await background(env, realtimePublish(env, results.map(row => row.account_id), 'notifications.changed', { push: true }));
    return results.length;
  } catch (error) {
    console.error('Notification failed', type, error?.name, error?.message);
    return 0;
  }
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
  const member = account.member_id && await sql(env.DB, 'SELECT nickname,name FROM dispatch_members WHERE id=?', account.member_id).first();
  return json({ signed_in: true, viewer: viewerOf(account), name: member?.nickname || member?.name || account.username, unread: await unreadCount(env.DB, account.id), realtime: Boolean(env.REALTIME),
    // 這次登入的代號，前端用來判斷是否需要重新確認裝置訂閱；不能用來登入。
    session: account.token_hash.slice(0, 16) });
}

// 接收者一律取自登入帳號；別人的通知與不存在的通知結果相同。
async function notificationApi(request, env, url, method, account) {
  const db = env.DB;
  if (url.pathname === '/api/notifications') {
    requireValue(method === 'GET', 405, msg('common.action_isnt_available_here'));
    const before = url.searchParams.get('before');
    requireValue(before === null || /^[1-9]\d{0,14}$/.test(before), 400, msg('notifications.invalid_page_number'));
    const { results } = await sql(db, 'SELECT id,type,title,body,target_url,created_at,read_at FROM notifications WHERE account_id=? AND (? IS NULL OR id<?) ORDER BY id DESC LIMIT ?',
      account.id, before && Number(before), before && Number(before), notificationPageSize + 1).all();
    const items = results.slice(0, notificationPageSize);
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
