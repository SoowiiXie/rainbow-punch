// 隊員標籤：全體幹部都能看、能改，隊員看不到（阿水 2026/12/28 決定；之後要不要開放由幹部決定）。
// 只用來找人（排船、隊員清單），不影響權限、報名、繳費與排船規則。過季的封存，不刪除。
const memberTagColors = ['blue', 'green', 'yellow', 'orange', 'red', 'pink', 'purple', 'gray'];
const memberTagLimit = 300; // 一次最多異動的人數

// 新的在前面：每年會重新分船，今年的比較常用。
async function memberTagRows(db, activeOnly = false) {
  const { results } = await sql(db, 'SELECT id,name,color,active,version FROM member_tags' + (activeOnly ? ' WHERE active=1' : '') + ' ORDER BY active DESC,created_at DESC,name_key').all();
  return results.map(row => ({ ...row, active: Boolean(row.active) }));
}

// 使用中的標籤，以及每位隊員有哪些（隊員 id → 標籤 id 清單，順序同標籤）。
async function memberTagMap(db) {
  const tags = (await memberTagRows(db, true)).map(({ id, name, color }) => ({ id, name, color }));
  const { results } = tags.length ? await sql(db, 'SELECT l.tag_id,l.member_id FROM member_tag_links l JOIN member_tags t ON t.id=l.tag_id WHERE t.active=1').all() : { results: [] };
  const order = new Map(tags.map((tag, index) => [tag.id, index]));
  const members = new Map();
  for (const { tag_id, member_id } of results.sort((a, b) => order.get(a.tag_id) - order.get(b.tag_id))) members.set(member_id, [...(members.get(member_id) ?? []), tag_id]);
  return { tags, members };
}

async function memberTagList(db) {
  const [tags, { results }] = await Promise.all([memberTagRows(db), sql(db, 'SELECT l.tag_id,l.member_id FROM member_tag_links l JOIN dispatch_members m ON m.id=l.member_id ORDER BY m.active DESC,m.serial_no').all()]);
  return { tags: tags.map(tag => ({ ...tag, member_ids: results.filter(row => row.tag_id === tag.id).map(row => row.member_id) })), colors: memberTagColors };
}

async function saveMemberTag(db, id, body, account) {
  requireValue(Object.keys(body).every(key => ['name', 'color', 'active', 'version'].includes(key)), 400, msg('members.tag_invalid'));
  const prior = id && await sql(db, 'SELECT * FROM member_tags WHERE id=?', id).first();
  requireValue(!id || prior, 404, msg('members.tag_not_found'));
  const name = body.name === undefined && prior ? prior.name : requiredText(body.name, 20, msg('members.tag_name'));
  const color = body.color ?? prior?.color ?? memberTagColors[0];
  const active = body.active ?? Boolean(prior?.active ?? true);
  requireValue(memberTagColors.includes(color) && typeof active === 'boolean', 400, msg('members.tag_invalid'));
  const key = normalizeName(name);
  const same = await sql(db, 'SELECT id,active FROM member_tags WHERE name_key=? AND id<>?', key, id ?? '').first();
  requireValue(!same, 409, same?.active ? msg('members.tag_name_used') : msg('members.tag_name_archived'));
  const now = timestamp(), target = id ?? crypto.randomUUID();
  const write = prior
    ? sql(db, 'UPDATE member_tags SET name=?,name_key=?,color=?,active=?,updated_at=?,version=version+1 WHERE id=? AND version=? AND ' + actorGuard, name, key, color, Number(active), now, id, body.version ?? 0, ...actorBindings(account))
    : sql(db, 'INSERT INTO member_tags(id,name,name_key,color,active,created_at,updated_at) SELECT ?,?,?,?,?,?,? WHERE ' + actorGuard, target, name, key, color, Number(active), now, now, ...actorBindings(account));
  const action = !prior ? 'member_tag.created' : Boolean(prior.active) === active ? 'member_tag.updated' : active ? 'member_tag.restored' : 'member_tag.archived';
  await commitChange(db, write, account, [action], target);
  return target;
}

// 貼上或拿掉：只送有變動的人，兩位幹部同時改不同的人不會互相蓋掉。已經是那個狀態的略過。
async function setMemberTag(db, id, { add = [], remove = [], ...rest }, account) {
  const valid = list => Array.isArray(list) && list.length <= memberTagLimit && list.every(value => typeof value === 'string' && value.length <= 160);
  requireValue(!Object.keys(rest).length && valid(add) && valid(remove) && add.length + remove.length && !add.some(value => remove.includes(value)), 400, msg('members.tag_choose_members'));
  requireValue(await sql(db, 'SELECT 1 FROM member_tags WHERE id=?', id).first(), 404, msg('members.tag_not_found'));
  const tagged = new Set((await sql(db, 'SELECT member_id FROM member_tag_links WHERE tag_id=?', id).all()).results.map(row => row.member_id));
  const wanted = [...new Set(add)];
  const { found } = await sql(db, 'SELECT count(*) AS found FROM dispatch_members WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(wanted)).first();
  requireValue(found === wanted.length, 400, msg('members.tag_member_missing'));
  const adding = wanted.filter(value => !tagged.has(value)), removing = [...new Set(remove)].filter(value => tagged.has(value));
  if (!adding.length && !removing.length) return;
  const guard = actorBindings(account);
  const detail = JSON.stringify({ changes: [...adding.map(member_id => ({ member_id, tagged: true })), ...removing.map(member_id => ({ member_id, tagged: false }))] });
  const results = await db.batch([
    sql(db, 'INSERT OR IGNORE INTO member_tag_links(tag_id,member_id) SELECT ?,m.id FROM dispatch_members m WHERE m.id IN (SELECT value FROM json_each(?)) AND ' + actorGuard, id, JSON.stringify(adding), ...guard),
    sql(db, 'DELETE FROM member_tag_links WHERE tag_id=? AND member_id IN (SELECT value FROM json_each(?)) AND ' + actorGuard, id, JSON.stringify(removing), ...guard),
    sql(db, 'INSERT INTO audit_log(actor,occurred_at,action,target,detail) SELECT ?,?,?,?,? WHERE ' + actorGuard, account.username, timestamp(), 'member_tag.members_updated', id, detail, ...guard),
  ]);
  requireValue(results[2].meta.changes === 1, 409, msg('common.data_has_changed_refresh_try_again'));
}

// GET 全部標籤與名單；POST 新增；PATCH /:id 改名、換色、封存；PUT /:id/members 貼上或拿掉。寫入後都回最新清單。
async function memberTagApi(request, db, method, id, members, account) {
  requireStaff(account);
  if (method !== 'GET') {
    requireValue(method === (members ? 'PUT' : id ? 'PATCH' : 'POST'), 405, msg('common.action_isnt_available_here'));
    const body = await bodyOf(request, 64000);
    if (members) await setMemberTag(db, id, body, account);
    else return json({ id: await saveMemberTag(db, id, body, account), ...await memberTagList(db) }, id ? 200 : 201);
  }
  return json(await memberTagList(db));
}
