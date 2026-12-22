// 基礎角色、隊員身分與本人資料存取。後台功能一律只給幹部；member 只能碰自己的資料。
const staffRoles = ['super', 'admin'];
const isStaff = account => staffRoles.includes(account?.role);

function requireStaff(account) {
  requireValue(isStaff(account), 403, '此功能僅限幹部使用。');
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
