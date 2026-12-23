// 免費方案每次請求最多 50 個 D1 查詢（db.batch() 整批算一個），超過時整個請求失敗，已寫入的卻不會還原。
// 逐筆處理的批次改用 meteredDb() 計數，剩餘額度不夠下一筆時停止，未處理的以 unprocessed 回報，由呼叫端再送一次。
const queryBudget = 44; // 保留給登入驗證與收尾
function meteredDb(db) {
  if (db.hasRoom) return db;
  let used = 0;
  const count = run => (...args) => { used++; return run(...args); };
  const wrap = raw => ({ raw, bind: (...values) => wrap(raw.bind(...values)), run: count(() => raw.run()), all: count(() => raw.all()), first: count(column => column === undefined ? raw.first() : raw.first(column)) });
  return { prepare: query => wrap(db.prepare(query)), batch: count(list => db.batch(list.map(item => item.raw ?? item))), hasRoom: cost => used + cost <= queryBudget };
}
const unprocessed = index => ({ index, status: 429, unprocessed: true, error: msg('common.batch_not_processed_send_again') });
