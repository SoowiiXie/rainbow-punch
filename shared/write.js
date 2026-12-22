function auditAfterWrite(db, account, actions, target) {
  const placeholders = actions.map(() => '(?)').join(',');
  return sql(db, 'INSERT INTO audit_log(actor,occurred_at,action,target) SELECT ?,?,column1,? FROM (VALUES ' + placeholders + ') WHERE changes() = 1', account.username, timestamp(), target, ...actions);
}

// extra 為同一交易的連帶更新，須自行帶條件，確認主要寫入已成立。
async function commitChange(db, write, account, actions, target, message = '資料已變更，請重新整理後重試。', extra = []) {
  const results = await db.batch([write, auditAfterWrite(db, account, actions, target), ...extra]);
  requireValue(results[0].meta.changes === 1, 409, message);
}

