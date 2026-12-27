// 收件人輔助函式：回傳帳號 id 清單，交給 notify() 的 accounts。停用帳號一律不含，notify() 寫入時也會再排除。
// 指定隊員請直接用 notify() 的 members。以功能權限判斷，不要用職稱（accounts.position）。
const accountIds = async statement => (await statement.all()).results.map(row => row.id);

// 全體啟用中的隊員（隊員主檔與帳號都啟用；未註冊者沒有帳號，自然不含）。
const activeMemberAccounts = db => accountIds(sql(db, 'SELECT a.id FROM accounts a JOIN dispatch_members m ON m.id=a.member_id WHERE a.active=1 AND m.active=1'));

// 全體幹部（超級管理員與一般幹部）。
const staffAccounts = db => accountIds(sql(db, "SELECT id FROM accounts WHERE active=1 AND role IN ('super','admin')"));

// 超級管理員。
const superAccounts = db => accountIds(sql(db, "SELECT id FROM accounts WHERE active=1 AND role='super'"));

// 具備任一指定功能權限的幹部；超級管理員具備全部權限。代碼見 docs/permissions.md。
function permissionAccounts(db, ...codes) {
  if (!codes.length || !codes.every(code => permissionCodes.includes(code))) throw new TypeError('Unknown permission code');
  return accountIds(sql(db, "SELECT id FROM accounts a WHERE active=1 AND (role='super' OR (role='admin' AND EXISTS (SELECT 1 FROM account_roles r WHERE r.account_id=a.id AND r.role_code IN (SELECT value FROM json_each(?)))))", JSON.stringify(codes)));
}
