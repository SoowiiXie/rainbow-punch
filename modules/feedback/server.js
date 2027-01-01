// 意見信箱。匿名要真的匿名：送出的這條路不得寫入帳號、隊員編號或時刻，也不得寫操作紀錄、頻率限制，或把任何身分、內容印到記錄檔。
// 規則與查過的地方見同目錄 README.md，修改前先看。
const feedbackLimit = 2000;
const feedbackPageSize = 30;

// POST /api/feedback { text, anonymous }
async function feedbackApi(request, env, method, account) {
  requireValue(method === 'POST', 405, msg('common.action_isnt_available_here'));
  const { text, anonymous } = await bodyOf(request);
  requireValue(typeof text === 'string' && typeof anonymous === 'boolean', 400, msg('common.invalid_data_format'));
  const body = text.replace(/\r\n?/g, '\n').trim();
  requireValue(body, 400, msg('feedback.write_something'));
  requireValue([...body].length <= feedbackLimit, 400, msg('feedback.too_long', { limit: feedbackLimit }));
  const db = env.DB;
  const nickname = anonymous ? null : (await accountHeader(db, account)).name;
  await sql(db, 'INSERT INTO feedback (id,body,nickname,feedback_date) VALUES (?,?,?,?)', crypto.randomUUID(), body, nickname, taipeiToday(timestamp())).run();
  // 通知只說有新意見，和這一則沒有任何關聯：識別另外隨機產生，存下的時間只到整點。送出的人若也有權限照樣收到，否則會看出是誰。
  await notify(env, { accounts: await permissionAccounts(db, 'feedback'), type: 'feedback.received', title: '收到一則新意見', url: '/central?admin=feedback', key: 'feedback:' + crypto.randomUUID(), at: timestamp().slice(0, 13) + ':00:00.000Z' });
  return json({ ok: true }, 201);
}

// GET /api/admin/feedback?status=open|all&page=1、PATCH /api/admin/feedback/:id { handled }；需要 feedback 權限。
async function feedbackAdminApi(request, db, url, method, account) {
  requirePermission(account, 'feedback');
  const id = url.pathname.match(/^\/api\/admin\/feedback\/([a-f0-9-]{36})$/)?.[1];
  requireValue(id || url.pathname === '/api/admin/feedback', 404, msg('feedback.not_found'));
  requireValue(method === (id ? 'PATCH' : 'GET'), 405, msg('common.action_isnt_available_here'));
  if (id) {
    const { handled } = await bodyOf(request);
    requireValue(typeof handled === 'boolean', 400, msg('common.invalid_data_format'));
    const { meta } = await sql(db, 'UPDATE feedback SET handled=? WHERE id=? AND ' + actorGuard, Number(handled), id, ...actorBindings(account)).run();
    requireValue(meta.changes === 1, 404, msg('feedback.not_found'));
    return json({ ok: true });
  }
  const open = Number(url.searchParams.get('status') !== 'all');
  const page = Math.max(1, Number.parseInt(url.searchParams.get('page'), 10) || 1);
  const pageSize = url.searchParams.get('page_size') === '10' ? 10 : feedbackPageSize;
  const [items, counts] = await db.batch([
    sql(db, 'SELECT id,body,nickname,feedback_date AS date,handled FROM feedback WHERE ?=0 OR handled=0 ORDER BY feedback_date DESC,id LIMIT ? OFFSET ?', open, pageSize, (page - 1) * pageSize),
    sql(db, 'SELECT count(*) AS total,COALESCE(sum(handled=0),0) AS open FROM feedback'),
  ]);
  const [{ total, open: waiting }] = counts.results;
  return json({ items: items.results.map(item => ({ ...item, handled: Boolean(item.handled) })), open: waiting, total, page, pages: Math.max(1, Math.ceil((open ? waiting : total) / pageSize)) });
}
