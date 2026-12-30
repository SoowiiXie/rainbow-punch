// 友好店家沿用早餐的 site_settings 名單機制，不另建資料表。
const friendlyShopKey = 'friendlyshops.places';
const friendlyShopRow = db => sql(db, 'SELECT value FROM site_settings WHERE key=?', friendlyShopKey).first();
const friendlyShopFields = ['name', 'address', 'phone', 'description', 'offer', 'map', 'facebook', 'instagram'];
const friendlyShopDefaults = () => [{
  id: 'voila-viet', version: 1, name: 'VoiLa Viet 法菲利 歐越料理',
  address: '台北市萬華區大理街116巷3號1樓', phone: '02 2302 0207',
  description: String(msg('friendlyshops.voila_description')), offer: String(msg('friendlyshops.voila_offer')),
  map: '', facebook: 'https://www.facebook.com/share/p/1QxmbRzUCQ/', instagram: 'https://www.instagram.com/voilaviet/',
}];
const friendlyShopList = async db => { const row = await friendlyShopRow(db); return row ? JSON.parse(row.value) : friendlyShopDefaults(); };
const friendlyShopMap = shop => shop.map || 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(shop.name + ' ' + shop.address);
const friendlyShopLink = (value, label) => {
  const link = shortText(value, label, 1500);
  if (!link) return '';
  const url = URL.canParse(link) ? new URL(link) : null;
  requireValue(url && ['https:', 'http:'].includes(url.protocol), 400, msg('friendlyshops.link_invalid'));
  return url.href;
};
function friendlyShopInput(fields) {
  return {
    name: requiredText(fields.name, 100, msg('breakfast.name')),
    address: shortText(fields.address, msg('breakfast.address'), 200),
    phone: shortText(fields.phone, msg('common.phone'), 100),
    description: shortText(fields.description, msg('common.description'), 3000),
    offer: shortText(fields.offer, msg('friendlyshops.offer'), 3000),
    map: friendlyShopLink(fields.map, msg('friendlyshops.maps')),
    facebook: friendlyShopLink(fields.facebook, 'Facebook'), instagram: friendlyShopLink(fields.instagram, 'Instagram'),
  };
}
async function friendlyShopApi(request, db, method, account) {
  if (method !== 'GET') {
    requirePermission(account, 'administration');
    requireValue(['POST', 'PATCH', 'DELETE'].includes(method), 405, msg('common.action_isnt_available_here'));
    const body = await bodyOf(request);
    const prior = await friendlyShopRow(db);
    const items = prior ? JSON.parse(prior.value) : friendlyShopDefaults();
    const index = items.findIndex(shop => shop.id === body.id);
    const creating = method === 'POST';
    requireValue(creating || index >= 0, 404, msg('friendlyshops.not_found'));
    const old = creating ? null : items[index];
    if (old) requireValue(old.version === body.version, 409, msg('common.data_has_changed_refresh_try_again'));
    let saved = null;
    if (method === 'DELETE') items.splice(index, 1);
    else {
      const fields = Object.fromEntries(friendlyShopFields.filter(key => Object.hasOwn(body, key)).map(key => [key, body[key]]));
      saved = { ...friendlyShopInput({ ...old, ...fields }), id: old?.id ?? crypto.randomUUID(), version: (old?.version ?? 0) + 1 };
      if (creating) items.push(saved); else items[index] = saved;
    }
    await commitChange(db, sql(db, "INSERT INTO site_settings(key,value) SELECT ?,? WHERE " + actorGuard + " AND COALESCE((SELECT value FROM site_settings WHERE key=?),'')=? ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      friendlyShopKey, JSON.stringify(items), ...actorBindings(account), friendlyShopKey, prior?.value ?? ''), account,
      [saved ? 'friendlyshops.saved' : 'friendlyshops.removed'], saved?.name ?? old.name);
    return json({ items, ...(saved ? { id: saved.id, version: saved.version } : {}), can_edit: true });
  }
  return json({ items: await friendlyShopList(db), can_edit: can(account, 'administration') });
}
