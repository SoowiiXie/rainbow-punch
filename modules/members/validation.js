const socialTypes = { line: 'line', Line: 'line', LINE: 'line', instagram: 'instagram', Instagram: 'instagram' };

function socialData(body) {
  const rawType = body.social_type === undefined || body.social_type === null ? '' : String(body.social_type).trim();
  const socialType = rawType ? socialTypes[rawType] : null;
  requireValue(!rawType || socialType, 400, '社群帳號類型只能選 Line 或 Instagram。');
  const socialAccount = shortText(body.social_account, '社群帳號') || null;
  requireValue(Boolean(socialType) === Boolean(socialAccount), 400, '社群帳號類型與帳號要一起填，或一起留空。');
  return { socialType, socialAccount };
}

function memberData(body) {
  const name = shortText(body.name, '姓名');
  const nickname = shortText(body.nickname, '暱稱');
  requireValue(name || nickname, 400, '姓名與暱稱至少填一項。');
  return { name, nickname, weight: decimalWeight(body.weight, nickname || name), preference: preferenceOf(body.preference, nickname || name),
    active: body.active === false || body.active === 0 ? 0 : 1, notes: shortText(body.notes, '賽務備註', 1200),
    ...socialData(body) };
}

