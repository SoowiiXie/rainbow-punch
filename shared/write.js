function auditAfterWrite(db, account, actions, target) {
  const placeholders = actions.map(() => '(?)').join(',');
  return sql(db, 'INSERT INTO audit_log(actor,occurred_at,action,target) SELECT ?,?,column1,? FROM (VALUES ' + placeholders + ') WHERE changes() = 1', account.username, timestamp(), target, ...actions);
}

// extra 為同一交易的連帶更新，須自行帶條件，確認主要寫入已成立。
async function commitChange(db, write, account, actions, target, message = msg('common.data_has_changed_refresh_try_again'), extra = []) {
  const results = await db.batch([write, auditAfterWrite(db, account, actions, target), ...extra]);
  requireValue(results[0].meta.changes === 1, 409, message);
}

// 寫入一筆附明細的稽核；只在前一句剛好影響 expected 列時成立。
const auditDetail = (db, account, action, target, detail, expected = 1) => sql(db, 'INSERT INTO audit_log(actor,occurred_at,action,target,detail) SELECT ?,?,?,?,? WHERE changes()=?',
  account.username, timestamp(), action, target, JSON.stringify(detail), expected);
