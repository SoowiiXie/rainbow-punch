// 基礎角色、隊員身分與本人資料存取。後台功能一律只給幹部；member 只能碰自己的資料。
const staffRoles = ['super', 'admin'];
const isStaff = account => staffRoles.includes(account?.role);

function requireStaff(account) {
  requireValue(isStaff(account), 403, msg('auth.feature_for_staff_only'));
}

// 功能權限：代碼存 account_roles，定義只在這裡。職稱（accounts.position）僅供顯示，不參與判斷。
// marketing 尚無功能，未開放指派；見 docs/permissions.md。
const permissionNames = { dispatch: msg('common.lineup_management'), training: msg('common.training_management'), race: msg('common.race_management'), activity: msg('common.activity_management'), finance: msg('common.finance_management'), administration: msg('common.administration'), member_management: msg('common.member_management') };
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
  requireValue(can(account, ...codes), 403, codes.length === 1 ? msg('auth.need_name_permission_contact_super_admin', { name: permissionNames[codes[0]] }) : msg('auth.need_first_second_permission_contact_super', { first: permissionNames[codes[0]], second: permissionNames[codes[1]] }));
}

// 目前帳號對應的隊員主鍵；一律取自 session 帳號，不接受前端傳入。
function requireMemberId(account) {
  requireValue(account?.member_id, 403, msg('auth.account_isnt_linked_member_record_yet'));
  return account.member_id;
}

// 本人資料判斷：只比對本人，幹部代查須另走各功能既有的權限檢查。
function requireOwnMember(account, memberId) {
  requireValue(requireMemberId(account) === memberId, 403, msg('auth.can_only_access_own_details'));
}

async function currentMember(db, account) {
  const member = await sql(db, 'SELECT id,serial_no,name,nickname,active FROM dispatch_members WHERE id=?', requireMemberId(account)).first();
  requireValue(member, 404, msg('common.member_record_not_found'));
  return member;
}
