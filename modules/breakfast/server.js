// 早餐名單的讀取與編輯。整份存在 site_settings 的 breakfast.places（不需要資料表）；還沒改過時用 places.js 的預設名單。
// 登入的人都能讀；新增、修改、刪除限幹部。店名不可重複，也用來指定要改哪一間。
const breakfastKey = 'breakfast.places';
const breakfastRow = db => sql(db, 'SELECT value FROM site_settings WHERE key=?', breakfastKey).first();
const breakfastList = async db => { const row = await breakfastRow(db); return row ? JSON.parse(row.value).map(breakfastWithPiers) : breakfastPlaces; };

function breakfastInput(body) {
  const name = requiredText(body.name, 24, msg('breakfast.name'));
  const address = requiredText(body.address, 40, msg('breakfast.address'));
  // Google 地圖分享出來常是「店名＋換行＋網址」，只取網址。
  const link = String(body.map ?? '').match(/https:\/\/\S+/)?.[0];
  requireValue(link && URL.canParse(link), 400, msg('breakfast.map_invalid'));
  const time = shortText(body.opensAt, msg('breakfast.opens_at'), 5).padStart(5, '0');
  requireValue(time === '00000' || timeOk(time), 400, msg('breakfast.opens_at_invalid'));
  const days = body.closedDays ?? [];
  requireValue(Array.isArray(days) && days.every(day => Number.isInteger(day) && day >= 0 && day <= 6) && new Set(days).size < 7, 400, msg('breakfast.closed_invalid'));
  const piers = body.piers ?? [];
  requireValue(Array.isArray(piers) && piers.every(pier => breakfastPiers.includes(pier)), 400, msg('breakfast.piers_invalid'));
  const place = { name, address, map: new URL(link).href, opensAt: time === '00000' ? null : time.replace(/^0/, ''), closedDays: [...new Set(days)].sort(), note: shortText(body.note, msg('breakfast.note'), 60), piers: breakfastPiers.filter(pier => piers.includes(pier)) };
  // LINE 按鈕的網址上限 1,000 字元，超過會整張卡片送不出去。
  requireValue(lineBreakfastShare(place).length <= 1000 && place.map.length <= 1000, 400, msg('breakfast.too_long'));
  return place;
}

async function breakfastApi(request, db, method, account) {
  if (method !== 'GET') {
    requireStaff(account);
    requireValue(['PUT', 'DELETE'].includes(method), 405, msg('common.action_isnt_available_here'));
    const body = await bodyOf(request);
    const prior = await breakfastRow(db);
    const places = [...(prior ? JSON.parse(prior.value).map(breakfastWithPiers) : breakfastPlaces)];
    // PUT 帶 original 為修改那一間，沒帶為新增。
    const adding = method === 'PUT' && !body.original;
    const index = places.findIndex(({ name }) => name === (method === 'PUT' ? body.original : body.name));
    requireValue(adding || index >= 0, 404, msg('breakfast.not_found'));
    const target = adding ? null : places[index].name;
    let saved = null;
    if (method === 'DELETE') places.splice(index, 1);
    else {
      saved = breakfastInput({ ...body, piers: body.piers === undefined ? (adding ? [] : places[index].piers) : body.piers });
      requireValue(!places.some((place, at) => (adding || at !== index) && normalizeName(place.name) === normalizeName(saved.name)), 409, msg('breakfast.duplicate'));
      if (adding) places.push(saved); else places[index] = saved;
    }
    // 名單在讀取後被別人改過就不寫入，避免互相蓋掉。
    await commitChange(db, sql(db, "INSERT INTO site_settings(key,value) SELECT ?,? WHERE " + actorGuard + " AND COALESCE((SELECT value FROM site_settings WHERE key=?),'')=? ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      breakfastKey, JSON.stringify(places), ...actorBindings(account), breakfastKey, prior?.value ?? ''), account, [saved ? 'breakfast.saved' : 'breakfast.removed'], saved?.name ?? target);
  }
  return json({ places: await breakfastList(db), can_edit: isStaff(account) });
}
