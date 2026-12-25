// 配對。規則、API 與開放方式見同目錄 README.md。
// 隱私：不寫操作紀錄，後台、匯出、MCP 與 LINE Bot 都沒有這裡的資料；錯誤紀錄不得帶帳號、ref 或檔名。
// 對象看不到的原因（不存在、退出、停用、隱藏、標籤不合、自己）一律回同一種 404，不透露是哪一種。
const matchLabels = ['L', 'L>R', 'both', 'R>L', 'R'];
const matchPhotoChoices = ['none', 'line', 'upload'];
const matchCardLimit = 20;
const matchMinimumAge = 18;
const matchNoticeType = 'message.new'; // 中性名稱：不得透露功能

// ---- 開放範圍 ----
const matchAllowed = account => `EXISTS (SELECT 1 FROM match_settings s WHERE s.mode='all' OR (s.mode='listed' AND EXISTS (SELECT 1 FROM match_access x WHERE x.account_id=${account}.id)))`;
// 回傳 'listed'／'all'，沒開放回 null。只看帳號 id，不看角色：超管沒有例外。
async function matchMode(db, account) {
  if (!account || account.must_change) return null;
  const row = await sql(db, "SELECT s.mode FROM match_settings s JOIN accounts a ON a.id=? AND a.active=1 LEFT JOIN dispatch_members m ON m.id=a.member_id WHERE " + matchAllowed('a') + " AND (s.mode='listed' OR m.active=1)", account.id).first();
  return row?.mode ?? null;
}

// ---- 看得到誰 ----
const matchAdultCutoff = () => { const today = taipeiToday(timestamp()); return (Number(today.slice(0, 4)) - matchMinimumAge) + today.slice(4); };
// p 對象、a 帳號、m 主檔、f 個人資料、l LINE、o 上傳的照片。
const matchPeople = 'match_profiles p JOIN accounts a ON a.id=p.account_id AND a.active=1 JOIN dispatch_members m ON m.id=a.member_id AND m.active=1 LEFT JOIN member_profiles f ON f.member_id=m.id LEFT JOIN account_line_logins l ON l.account_id=a.id LEFT JOIN match_photos o ON o.account_id=p.account_id';
const matchPersonFields = 'p.account_id,p.ref,p.label,p.show_weight,p.photo,p.share_line,p.share_instagram,m.nickname,m.weight,m.line_contact_id,m.instagram_account,l.line_picture,o.object_key,o.content_type,o.size';
// 每段條件與它的參數放在一起，避免錯位。生日在加入時已檢查，之後可能因賽務資料清除而空白；填成未滿 18 歲就不再出現。
const matchNear = me => [`p.account_id<>? AND (f.birthday IS NULL OR f.birthday<=?) AND ${matchAllowed('a')} AND NOT EXISTS (SELECT 1 FROM match_hidden h WHERE (h.account_id=? AND h.target_id=p.account_id) OR (h.account_id=p.account_id AND h.target_id=?))`, me, matchAdultCutoff(), me, me];
const matchPaired = me => ['EXISTS (SELECT 1 FROM match_pairs r WHERE (r.low_id=? AND r.high_id=p.account_id) OR (r.high_id=? AND r.low_id=p.account_id))', me, me];
const matchFresh = me => { // 可以滑的卡片：標籤合適、還沒滑過、還沒配對
  const [near, ...nearBindings] = matchNear(me);
  const [paired, ...pairBindings] = matchPaired(me);
  return [near + ` AND NOT EXISTS (SELECT 1 FROM match_profiles i WHERE i.account_id=? AND i.label IN ('L','R') AND i.label=p.label) AND NOT EXISTS (SELECT 1 FROM match_swipes w WHERE w.account_id=? AND w.target_id=p.account_id) AND NOT ` + paired, ...nearBindings, me, me, ...pairBindings];
};
const matchGone = () => new RequestError(404, msg('match.no_longer_available'));

const matchPhotoUrl = person => person.photo === 'upload' && person.object_key ? '/api/match/photo/' + person.ref + '?v=' + person.object_key.slice(-12, -4)
  : person.photo === 'line' && lineAvatarUrl(person.line_picture) ? '/api/match/photo/' + person.ref : null;
// 體重與聯絡方式沒開放或沒填時，整個欄位不回傳（undefined），也不說明原因。
const matchCard = person => ({ ref: person.ref, nickname: person.nickname, label: person.label, weight: person.show_weight ? person.weight ?? undefined : undefined, photo_url: matchPhotoUrl(person) });
const matchContact = person => ({ ref: person.ref, nickname: person.nickname, photo_url: matchPhotoUrl(person),
  line: person.share_line ? person.line_contact_id || undefined : undefined, instagram: person.share_instagram ? person.instagram_account || undefined : undefined });

// ---- 本人 ----
async function matchSelf(db, account) {
  const row = await sql(db, 'SELECT m.nickname,m.weight,m.preference,m.active AS member_active,m.line_contact_id,m.instagram_account,f.birthday,l.line_picture,p.account_id AS joined,p.ref,p.label,p.show_weight,p.photo,p.share_line,p.share_instagram,p.consented_at,p.reset_on,o.object_key ' +
    'FROM accounts a LEFT JOIN dispatch_members m ON m.id=a.member_id LEFT JOIN member_profiles f ON f.member_id=m.id LEFT JOIN account_line_logins l ON l.account_id=a.id LEFT JOIN match_profiles p ON p.account_id=a.id LEFT JOIN match_photos o ON o.account_id=p.account_id WHERE a.id=?', account.id).first();
  const joined = Boolean(row.joined);
  const reason = !row.member_active ? 'member' : !row.nickname ? 'nickname' : !row.birthday ? (joined ? null : 'birthday') : row.birthday > matchAdultCutoff() ? 'age' : null;
  return { ...row, joined, reason };
}
const matchReasons = { member: msg('match.need_member'), nickname: msg('match.need_nickname'), birthday: msg('match.need_birthday'), age: msg('match.need_adult') };

function matchSelfView(self, mode) {
  return { demo: mode === 'listed', joined: self.joined, eligible: !self.reason, reason: self.reason,
    nickname: self.nickname ?? null, weight: self.weight ?? null, suggested_label: matchLabels.includes(self.preference) ? self.preference : null,
    available: { line_photo: Boolean(lineAvatarUrl(self.line_picture)), line: Boolean(self.line_contact_id), instagram: Boolean(self.instagram_account) },
    profile: self.joined ? { ref: self.ref, label: self.label, show_weight: Boolean(self.show_weight), photo: self.photo, photo_url: matchPhotoUrl(self),
      share_line: Boolean(self.share_line), share_instagram: Boolean(self.share_instagram), consented_at: self.consented_at, next_reset_at: self.reset_on === taipeiToday(timestamp()) ? nextMatchReset() : null } : null };
}

async function requireMatchJoined(db, account) {
  const self = await matchSelf(db, account);
  requireValue(self.joined, 409, msg('match.join_first'));
  requireValue(!self.reason, 403, matchReasons[self.reason]);
  return self;
}

// 加入或修改。加入時 consent 必須為 true；沒帶的欄位維持原樣，第一次則用預設值。
async function saveMatchProfile(env, account, body) {
  const db = env.DB;
  const self = await matchSelf(db, account);
  requireValue(!self.reason, 403, matchReasons[self.reason]);
  requireValue(body.consent === undefined ? self.joined : body.consent === true, 400, msg('match.consent_required'));
  const pick = (key, fallback) => body[key] === undefined ? (self.joined ? self[key] : fallback) : body[key];
  const flag = (key, fallback) => {
    requireValue(body[key] === undefined || typeof body[key] === 'boolean', 400, msg('common.invalid_data_format'));
    return Number(pick(key, fallback));
  };
  const label = pick('label', matchLabels.includes(self.preference) ? self.preference : null);
  requireValue(label === null || matchLabels.includes(label), 400, msg('common.invalid_data_format'));
  const photo = pick('photo', 'none');
  requireValue(matchPhotoChoices.includes(photo), 400, msg('common.invalid_data_format'));
  requireValue(body.photo === undefined || photo === 'none' || (photo === 'line' ? lineAvatarUrl(self.line_picture) : self.object_key), 409, msg('match.photo_missing'));
  const values = [label, flag('show_weight', true), photo, flag('share_line', false), flag('share_instagram', false)];
  const now = timestamp();
  await db.batch([
    sql(db, 'INSERT INTO match_profiles (account_id,ref,label,show_weight,photo,share_line,share_instagram,consented_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?) ' +
      'ON CONFLICT(account_id) DO UPDATE SET label=excluded.label,show_weight=excluded.show_weight,photo=excluded.photo,share_line=excluded.share_line,share_instagram=excluded.share_instagram,updated_at=excluded.updated_at',
      account.id, crypto.randomUUID(), ...values, now, now),
    // 不再使用上傳的照片就刪除，不留著。
    sql(db, "UPDATE match_photos SET account_id=NULL WHERE account_id=? AND ?<>'upload'", account.id, photo),
  ]);
  if (self.object_key && photo !== 'upload') await flushMatchPhotos(env, self.object_key);
  return matchSelf(db, account);
}

// 退出：個人資料、雙方互相滑過的紀錄與配對由外鍵一起刪除，照片立即斷開並刪除；自己收到的相關通知也移除。
// 別人對我按的「不想看到他」與解除紀錄保留，重新加入後仍然有效。
async function leaveMatch(env, account) {
  const db = env.DB;
  const photo = await sql(db, 'SELECT object_key FROM match_photos WHERE account_id=?', account.id).first();
  await db.batch([
    sql(db, 'DELETE FROM notifications WHERE account_id=? AND type=?', account.id, matchNoticeType),
    sql(db, "DELETE FROM match_hidden WHERE account_id=? AND reason='hide'", account.id),
    sql(db, 'DELETE FROM match_profiles WHERE account_id=?', account.id),
  ]);
  if (photo) await flushMatchPhotos(env, photo.object_key);
}

// ---- 照片 ----
async function uploadMatchPhoto(request, env, account) {
  const db = env.DB;
  const self = await requireMatchJoined(db, account);
  const { 'image/jpeg': jpeg, 'image/png': png } = raceAttachmentTypes;
  const upload = await validatedAttachmentUpload(request, { label: msg('match.photo'), types: { 'image/jpeg': jpeg, 'image/png': png } });
  await rateLimit(db, [['photo:' + account.id, 20]]);
  const bytes = cleanMatchPhoto(upload.bytes, upload.contentType);
  const bucket = requireAttachmentBucket(env);
  const key = 'match-photos/' + crypto.randomUUID() + '.' + upload.extension;
  // 先登記再存檔：中途中斷也會由排程清掉，不留孤兒檔案。
  await sql(db, 'INSERT INTO match_photos (object_key,content_type,size,created_at) VALUES (?,?,?,?)', key, upload.contentType, bytes.length, timestamp()).run();
  await bucket.put(key, bytes, { httpMetadata: { contentType: upload.contentType } });
  const [, , linked] = await db.batch([
    sql(db, 'UPDATE match_photos SET account_id=NULL WHERE account_id=?', account.id),
    sql(db, "UPDATE match_profiles SET photo='upload',updated_at=? WHERE account_id=?", timestamp(), account.id),
    sql(db, 'UPDATE match_photos SET account_id=? WHERE object_key=? AND EXISTS (SELECT 1 FROM match_profiles WHERE account_id=?)', account.id, key, account.id),
  ]);
  const stale = linked.meta.changes === 1 ? self.object_key : key; // 上傳期間退出了：剛存的檔案不留
  if (stale) await flushMatchPhotos(env, stale);
  requireValue(linked.meta.changes === 1, 409, msg('match.join_first'));
  return matchSelf(db, account);
}

// 刪除不再使用的 R2 物件；失敗時保留紀錄，由排程（每 15 分鐘）重試。排程只處理一小時前的，避免刪到正在上傳的檔案。
async function flushMatchPhotos(env, key = null) {
  const db = env.DB;
  const { results } = await sql(db, 'SELECT object_key FROM match_photos WHERE account_id IS NULL AND (object_key=? OR (? IS NULL AND created_at<?)) LIMIT 100', key, key, hoursFrom(timestamp(), -1)).all();
  if (!results.length) return;
  const keys = results.map(row => row.object_key);
  try { await requireAttachmentBucket(env).delete(keys); }
  catch (error) { console.error('Photo deletion deferred', error?.name); return; }
  await sql(db, 'DELETE FROM match_photos WHERE account_id IS NULL AND object_key IN (SELECT value FROM json_each(?))', JSON.stringify(keys)).run();
}

// 只給本人、目前看得到這張卡的人與已配對的人。LINE 照片由伺服器轉送，不把圖床網址交給別人，退出後也不會留下可用的連結。
async function matchPhoto(env, account, ref) {
  const db = env.DB;
  await requireMatchJoined(db, account);
  const [fresh, ...freshBindings] = matchFresh(account.id);
  const [near, ...nearBindings] = matchNear(account.id);
  const [paired, ...pairBindings] = matchPaired(account.id);
  const person = await sql(db, `SELECT ${matchPersonFields} FROM ${matchPeople} WHERE p.ref=? AND (p.account_id=? OR (${fresh}) OR (${near} AND ${paired}))`,
    ref, account.id, ...freshBindings, ...nearBindings, ...pairBindings).first();
  if (!person || !matchPhotoUrl(person)) throw matchGone();
  const headers = { ...privateHeaders, 'Content-Security-Policy': 'sandbox', 'Content-Disposition': 'inline' };
  if (person.photo === 'upload') {
    const object = await requireAttachmentBucket(env).get(person.object_key);
    if (!object) throw matchGone();
    return new Response(object.body, { headers: { ...headers, 'Content-Type': person.content_type, 'Content-Length': String(person.size) } });
  }
  let image;
  try { image = await fetch(lineAvatarUrl(person.line_picture), { redirect: 'error', signal: AbortSignal.timeout(5000) }); } catch { throw matchGone(); }
  const type = image.headers.get('Content-Type')?.split(';')[0];
  if (!image.ok || !['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(type)) { await image.body?.cancel(); throw matchGone(); }
  return new Response(image.body, { headers: { ...headers, 'Content-Type': type } });
}

// ---- 滑卡與配對 ----
async function matchCards(db, account) {
  await requireMatchJoined(db, account);
  const [fresh, ...bindings] = matchFresh(account.id);
  // 隨機排列：固定順序會透露加入先後或誰在意你。
  const { results } = await sql(db, `SELECT ${matchPersonFields} FROM ${matchPeople} WHERE ${fresh} ORDER BY random() LIMIT ${matchCardLimit}`, ...bindings).all();
  return results.map(matchCard);
}

async function matchSwipe(env, account, { ref, like }) {
  const db = env.DB;
  requireValue(typeof ref === 'string' && typeof like === 'boolean', 400, msg('common.invalid_data_format'));
  await requireMatchJoined(db, account);
  const now = timestamp();
  const me = account.id;
  const [fresh, ...freshBindings] = matchFresh(me);
  const [near, ...nearBindings] = matchNear(me);
  const [paired, ...pairBindings] = matchPaired(me);
  // 同一交易：記下這次的選擇 → 雙方都喜歡才成立（主鍵保證只有一列）→ 讀結果。重複送出不改變第一次的選擇。
  const [, created, shown] = await db.batch([
    sql(db, `INSERT INTO match_swipes (account_id,target_id,liked,created_at) SELECT ?,p.account_id,?,? FROM ${matchPeople} WHERE p.ref=? AND ${fresh} ON CONFLICT DO NOTHING`, me, Number(like), now, ref, ...freshBindings),
    sql(db, `INSERT INTO match_pairs (low_id,high_id,id,created_at) SELECT min(?,p.account_id),max(?,p.account_id),?,? FROM ${matchPeople} WHERE p.ref=? AND ${near} ` +
      'AND EXISTS (SELECT 1 FROM match_swipes w WHERE w.account_id=? AND w.target_id=p.account_id AND w.liked=1) AND EXISTS (SELECT 1 FROM match_swipes w WHERE w.account_id=p.account_id AND w.target_id=? AND w.liked=1) ON CONFLICT DO NOTHING RETURNING id,low_id,high_id',
      me, me, crypto.randomUUID(), now, ref, ...nearBindings, me, me),
    sql(db, `SELECT ${matchPersonFields},${paired} AS paired FROM ${matchPeople} WHERE p.ref=? AND ${near} AND EXISTS (SELECT 1 FROM match_swipes w WHERE w.account_id=? AND w.target_id=p.account_id)`, ...pairBindings, ref, ...nearBindings, me),
  ]);
  const [person] = shown.results;
  if (!person) throw matchGone();
  const [pair] = created.results;
  // 站內通知與鎖定畫面都只有這一句，不得加入功能名稱、暱稱或「配對」。網址白名單在所有人都下載的腳本裡，所以不加 /match，改回首頁。
  if (pair) await notify(env, { accounts: [pair.low_id, pair.high_id], type: matchNoticeType, title: '你有一則新消息', url: '/home', key: 'message:' + pair.id });
  return { matched: Boolean(person.paired), match: person.paired ? matchContact(person) : null };
}

async function matchList(db, account) {
  await requireMatchJoined(db, account);
  const me = account.id;
  const [near, ...bindings] = matchNear(me);
  const { results } = await sql(db, `SELECT ${matchPersonFields} FROM ${matchPeople} JOIN match_pairs r ON (r.low_id=? AND r.high_id=p.account_id) OR (r.high_id=? AND r.low_id=p.account_id) WHERE ${near} ORDER BY r.created_at DESC`, me, me, ...bindings).all();
  return results.map(matchContact);
}

const matchBetween = '((account_id=? AND target_id=(SELECT account_id FROM match_profiles WHERE ref=?)) OR (target_id=? AND account_id=(SELECT account_id FROM match_profiles WHERE ref=?)))';
const matchPairOf = '((low_id=? AND high_id=(SELECT account_id FROM match_profiles WHERE ref=?)) OR (high_id=? AND low_id=(SELECT account_id FROM match_profiles WHERE ref=?)))';

// 結束兩人的關係：雙向看不到，配對與互相滑過的紀錄一起刪除，都不通知。之後清空重滑或退出再加入都不會再遇到。
// pairedOnly 為解除配對，只對已配對的人有效；不想看到他對看得到的人都有效，已配對時等同解除。
async function endMatch(db, account, ref, pairedOnly) {
  await requireMatchJoined(db, account);
  const me = account.id;
  const [near, ...nearBindings] = matchNear(me);
  const [paired, ...pairBindings] = matchPaired(me);
  const both = [me, ref, me, ref];
  const hidden = ' AND EXISTS (SELECT 1 FROM match_hidden WHERE account_id=? AND target_id=(SELECT account_id FROM match_profiles WHERE ref=?))';
  const [added] = await db.batch([
    sql(db, `INSERT INTO match_hidden (account_id,target_id,reason,created_at) SELECT ?,p.account_id,CASE WHEN ${paired} THEN 'unmatch' ELSE 'hide' END,? FROM ${matchPeople} WHERE p.ref=? AND ${near}${pairedOnly ? ' AND ' + paired : ''} ON CONFLICT DO NOTHING`,
      me, ...pairBindings, timestamp(), ref, ...nearBindings, ...(pairedOnly ? pairBindings : [])),
    sql(db, 'DELETE FROM match_pairs WHERE ' + matchPairOf + hidden, ...both, me, ref),
    sql(db, 'DELETE FROM match_swipes WHERE ' + matchBetween + hidden, ...both, me, ref),
  ]);
  if (added.meta.changes !== 1) throw matchGone();
}

// 清空重滑：每個台灣日曆日一次，午夜重算；已配對與看不到的人不受影響。回傳是否成功與下次可用時間。
const nextMatchReset = () => new Date(Date.parse(taipeiToday(timestamp()) + 'T00:00:00+08:00') + 86400000).toISOString();
async function resetMatch(db, account) {
  await requireMatchJoined(db, account);
  const today = taipeiToday(timestamp());
  const [marked] = await db.batch([
    sql(db, 'UPDATE match_profiles SET reset_on=? WHERE account_id=? AND reset_on IS NOT ?', today, account.id, today),
    sql(db, 'DELETE FROM match_swipes WHERE changes()=1 AND account_id=? AND NOT EXISTS (SELECT 1 FROM match_pairs r WHERE r.low_id=min(match_swipes.account_id,match_swipes.target_id) AND r.high_id=max(match_swipes.account_id,match_swipes.target_id))', account.id),
  ]);
  return marked.meta.changes === 1;
}
async function matchResetResponse(request, db, account) {
  const done = await resetMatch(db, account);
  const next_at = nextMatchReset();
  if (done) return json({ ok: true, next_at });
  const problem = await errorResponse(msg('match.reset_once_a_day'), 429, request).json();
  return json({ ...problem, next_at }, 429, { 'Retry-After': String(Math.ceil((Date.parse(next_at) - Date.now()) / 1000)) });
}

// ---- 路由 ----
async function matchApi(request, env, path, method, account) {
  const db = env.DB;
  const mode = await matchMode(db, account);
  const missing = () => new RequestError(404, msg('common.feature_wasnt_found'));
  if (!mode) throw missing();
  const [, action = '', ref] = path.match(/^\/api\/match(?:\/(profile|photo|cards|swipes|matches|hide|reset)(?:\/([a-f0-9-]{36}))?)?$/) ?? [];
  const route = method + ' ' + action + (ref ? '/ref' : '');
  if (path !== '/api/match' && !action) throw missing();
  if (!['GET', 'PUT', 'POST'].includes(method) || action === 'reset') requireSameOrigin(request);
  switch (route) {
    case 'GET ': return json(matchSelfView(await matchSelf(db, account), mode));
    case 'PUT profile': return json(matchSelfView(await saveMatchProfile(env, account, await bodyOf(request)), mode));
    case 'DELETE profile': await leaveMatch(env, account); return json(matchSelfView(await matchSelf(db, account), mode));
    case 'POST photo': return json(matchSelfView(await uploadMatchPhoto(request, env, account), mode), 201);
    case 'GET photo/ref': return matchPhoto(env, account, ref);
    case 'GET cards': return json({ cards: await matchCards(db, account) });
    case 'POST swipes': return json(await matchSwipe(env, account, await bodyOf(request)));
    case 'GET matches': return json({ matches: await matchList(db, account) });
    case 'DELETE matches/ref': await endMatch(db, account, ref, true); return json({ ok: true });
    case 'POST hide': {
      const body = await bodyOf(request);
      requireValue(typeof body.ref === 'string', 400, msg('common.invalid_data_format'));
      await endMatch(db, account, body.ref, false);
      return json({ ok: true });
    }
    case 'POST reset': return matchResetResponse(request, db, account);
    default: throw new RequestError(405, msg('common.action_isnt_available_here'));
  }
}
