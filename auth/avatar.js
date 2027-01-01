// 右上角本人選用的照片只給本人；幹部隊員清單獨立顯示 LINE 登入頭像，不使用此選擇。
// 選擇存在 accounts.avatar；照片不另外複製，每次都看原本的照片還在不在：
//   race    選手證照片。沒上傳、是 PDF、自己刪除或賽後自動清除時，改用 LINE 照片。
//   line    LINE 照片（預設）。沒綁定、LINE 沒放照片或不是 LINE 圖床網址時，顯示第一個字。
//   initial 暱稱第一個字。
// 網址失效或載入失敗由 shared/navigation.js 顯示第一個字。
const avatarChoices = ['line', 'race', 'initial'];

// 一個查詢取得頁首需要的暱稱與照片，每頁載入都會用到。
async function accountHeader(db, account) {
  const row = await sql(db, "SELECT a.avatar,m.nickname,m.name,l.line_picture,(SELECT r.id FROM member_race_attachments r WHERE r.member_id=a.member_id AND r.kind='athlete' AND r.status='active' AND r.content_type LIKE 'image/%') AS race_photo " +
    'FROM accounts a LEFT JOIN dispatch_members m ON m.id=a.member_id LEFT JOIN account_line_logins l ON l.account_id=a.id WHERE a.id=?', account.id).first();
  const line = lineAvatarUrl(row?.line_picture);
  const race = row?.race_photo ? '/api/me/photo/' + row.race_photo + '?inline=1' : null;
  const choice = row?.avatar ?? 'line';
  return { name: row?.nickname || row?.name || account.username, choice, line: Boolean(line), race: Boolean(race), picture: choice === 'initial' ? null : choice === 'race' ? race ?? line : line };
}

// GET／PUT /api/me/avatar { choice }。沒有的照片不能新選；原本選的照片後來消失時保留選擇，重新上傳就會恢復。
async function avatarApi(request, env, method, account) {
  const db = env.DB;
  if (method === 'PUT') {
    const { choice } = await bodyOf(request);
    requireValue(avatarChoices.includes(choice), 400, msg('common.invalid_data_format'));
    const current = await accountHeader(db, account);
    requireValue(choice === 'initial' || choice === current.choice || current[choice], 409, msg('auth.avatar_photo_missing'));
    await sql(db, 'UPDATE accounts SET avatar=? WHERE id=?', choice, account.id).run();
  } else requireValue(method === 'GET', 405, msg('common.action_isnt_available_here'));
  const { name, ...view } = await accountHeader(db, account);
  return json(view);
}
