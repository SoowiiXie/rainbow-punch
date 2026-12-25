const socialTypes = { line: 'line_contact_id', instagram: 'instagram_account' };
const contactLabels = { line_contact_id: 'LINE ID', instagram_account: msg('members.instagram_account') };
// 提供給排船等一般幹部功能的主檔欄位；不含社群帳號與已停用的舊欄位。
const dispatchMemberColumns = 'id,name,nickname,weight,preference,active,notes,version,serial_no,updated_at';

// 只回傳呼叫端有送的欄位，未送的不變更。
// 舊格式 social_type／social_account 只更新對應的那一種；整組留空視為不變更，避免清掉另一種。
function memberContacts(body) {
  const contacts = {};
  const type = String(body.social_type ?? '').trim().toLowerCase();
  const legacy = shortText(body.social_account, msg('members.social_account'));
  requireValue(!type || Object.hasOwn(socialTypes, type), 400, msg('members.social_account_type_must_line_instagram'));
  requireValue(Boolean(type) === Boolean(legacy), 400, msg('members.fill_in_both_social_account_type'));
  if (type) contacts[socialTypes[type]] = legacy;
  for (const [key, label] of Object.entries(contactLabels)) {
    if (Object.hasOwn(body, key)) contacts[key] = shortText(body[key], label) || null;
  }
  if (contacts.instagram_account) contacts.instagram_account = contacts.instagram_account.replace(/^@/, '') || null;
  return contacts;
}

// 暱稱只能用中文、英文字母、數字與中間的空格，且至少一個中文或英文字，教練點名時才打得出來（阿水 2026/12/25）。
// 所有會寫入暱稱的地方都用這個檢查；和原本相同時不檢查，既有暱稱不受影響。
const nicknamePattern = /^(?=.*[A-Za-z\p{Unified_Ideograph}])[A-Za-z0-9\p{Unified_Ideograph} ]+$/u;
function nicknameOf(value, prior) {
  requireValue(!value || value === prior || nicknamePattern.test(value), 400, msg('members.nickname_rule'));
  return value;
}

function memberData(body) {
  const name = shortText(body.name, msg('common.full_name'));
  const nickname = shortText(body.nickname, msg('members.nickname'));
  requireValue(name || nickname, 400, msg('members.enter_at_least_name_nickname'));
  return { name, nickname, weight: decimalWeight(body.weight, nickname || name), preference: preferenceOf(body.preference, nickname || name),
    active: body.active === false || body.active === 0 ? 0 : 1, notes: shortText(body.notes, msg('members.race_notes'), 1200) };
}

// 身分證字號（第二碼 1、2）、新式居留證（8、9）、舊式居留證（A–D）。
// 只檢查格式、不驗檢查碼；錯誤訊息不得帶出輸入內容。
function nationalIdOf(value) {
  if (value === undefined || value === null || value === '') return null;
  requireValue(typeof value === 'string' && value.length <= 40, 400, msg('members.invalid_national_id_arc_number'));
  const id = value.normalize('NFKC').replace(/[\s-]/g, '').toUpperCase();
  if (!id) return null;
  requireValue(/^[A-Z][1289A-D]\d{8}$/.test(id), 400, msg('members.invalid_national_id_arc_number_should'));
  return id;
}
const maskNationalId = value => value ? value.slice(0, 2) + '•••••' + value.slice(-3) : value;
