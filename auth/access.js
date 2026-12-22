// 基礎角色、隊員身分與本人資料存取。後台功能一律只給幹部；member 只能碰自己的資料。
const staffRoles = ['super', 'admin'];
const isStaff = account => staffRoles.includes(account?.role);

function requireStaff(account) {
  requireValue(isStaff(account), 403, '此功能僅限幹部使用。');
}

// 功能權限：代碼存 account_roles，定義只在這裡。職稱（accounts.position）僅供顯示，不參與判斷。
// marketing 尚無功能，未開放指派；見 docs/permissions.md。
const permissionNames = { dispatch: '排船管理', training: '訓練管理', race: '賽務管理', activity: '活動管理', finance: '財務管理', administration: '行政管理', member_management: '隊員管理' };
const permissionCodes = Object.keys(permissionNames);
// 每次請求都重新讀取，撤銷後既有 session 立即失效。
const accountRoleCodes = id => '(SELECT json_group_array(role_code) FROM account_roles WHERE account_id=' + id + ') AS role_codes';
const accountAccessFields = 'a.*,' + accountRoleCodes('a.id') + ',EXISTS (SELECT 1 FROM race_officers WHERE account_id=a.id) AS race_officer';

function permissionsOf(account) {
  if (account?.role === 'super') return permissionCodes;
  if (account?.role !== 'admin') return [];
  const codes = JSON.parse(account.role_codes ?? '[]');
  return permissionCodes.filter(code => codes.includes(code));
}

const can = (account, ...codes) => permissionsOf(account).some(code => codes.includes(code));

// 具備任一項即可。
function requirePermission(account, ...codes) {
  requireValue(can(account, ...codes), 403, '需要「' + codes.map(code => permissionNames[code]).join('」或「') + '」權限，請聯絡超級管理員。');
}

// 目前帳號對應的隊員主鍵；一律取自 session 帳號，不接受前端傳入。
function requireMemberId(account) {
  requireValue(account?.member_id, 403, '此帳號尚未對應隊員資料。');
  return account.member_id;
}

// 本人資料判斷：只比對本人，幹部代查須另走各功能既有的權限檢查。
function requireOwnMember(account, memberId) {
  requireValue(requireMemberId(account) === memberId, 403, '只能存取自己的資料。');
}

async function currentMember(db, account) {
  const member = await sql(db, 'SELECT id,serial_no,name,nickname,active FROM dispatch_members WHERE id=?', requireMemberId(account)).first();
  requireValue(member, 404, '找不到隊員資料。');
  return member;
}
