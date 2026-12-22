const socialTypes = { line: 'line_contact_id', instagram: 'instagram_account' };
const contactLabels = { line_contact_id: 'LINE ID', instagram_account: 'Instagram 帳號' };
// 提供給排船等一般幹部功能的主檔欄位；不含社群帳號與已停用的舊欄位。
const dispatchMemberColumns = 'id,name,nickname,weight,preference,active,notes,version,serial_no,updated_at';

// 只回傳呼叫端有送的欄位，未送的不變更。
// 舊格式 social_type／social_account 只更新對應的那一種；整組留空視為不變更，避免清掉另一種。
function memberContacts(body) {
  const contacts = {};
  const type = String(body.social_type ?? '').trim().toLowerCase();
  const legacy = shortText(body.social_account, '社群帳號');
  requireValue(!type || Object.hasOwn(socialTypes, type), 400, '社群帳號類型只能選 Line 或 Instagram。');
  requireValue(Boolean(type) === Boolean(legacy), 400, '社群帳號類型與帳號要一起填，或一起留空。');
  if (type) contacts[socialTypes[type]] = legacy;
  for (const [key, label] of Object.entries(contactLabels)) {
    if (Object.hasOwn(body, key)) contacts[key] = shortText(body[key], label) || null;
  }
  if (contacts.instagram_account) contacts.instagram_account = contacts.instagram_account.replace(/^@/, '') || null;
  return contacts;
}

function memberData(body) {
  const name = shortText(body.name, '姓名');
  const nickname = shortText(body.nickname, '暱稱');
  requireValue(name || nickname, 400, '姓名與暱稱至少填一項。');
  return { name, nickname, weight: decimalWeight(body.weight, nickname || name), preference: preferenceOf(body.preference, nickname || name),
    active: body.active === false || body.active === 0 ? 0 : 1, notes: shortText(body.notes, '賽務備註', 1200) };
}

// 身分證字號（第二碼 1、2）、新式居留證（8、9）、舊式居留證（A–D）。
// 只檢查格式、不驗檢查碼；錯誤訊息不得帶出輸入內容。
function nationalIdOf(value) {
  if (value === undefined || value === null || value === '') return null;
  requireValue(typeof value === 'string' && value.length <= 40, 400, '身分證字號／居留證號碼格式有誤。');
  const id = value.normalize('NFKC').replace(/[\s-]/g, '').toUpperCase();
  if (!id) return null;
  requireValue(/^[A-Z][1289A-D]\d{8}$/.test(id), 400, '身分證字號／居留證號碼格式有誤，應為 10 碼。');
  return id;
}
const maskNationalId = value => value ? value.slice(0, 2) + '•••••' + value.slice(-3) : value;
