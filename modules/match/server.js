// 配對。規則、API 與開放方式見同目錄 README.md。
// 隱私：不寫操作紀錄，後台、匯出、MCP 與 LINE Bot 都沒有這裡的資料；錯誤紀錄不得帶帳號、ref 或檔名。
// 對象看不到的原因（不存在、退出、停用、隱藏、標籤不合、自己）一律回同一種 404，不透露是哪一種。
const matchLabels = ['L', 'L>R', 'both', 'R>L', 'R'];
const matchPhotoChoices = ['none', 'line', 'upload'];
const matchModes = ['off', 'listed', 'all'];
const matchCardLimit = 20;
const matchMinimumAge = 18;
const matchNoticeType = 'message.new'; // 中性名稱：不得透露功能
const matchSynthetic = 'ffff2026-*'; // 模擬隊員編號
// 內容已說明這個功能的個資告知版本。換版本時若仍有說明，把新版本代號加進來，才能開放給全部隊員。
const matchPrivacyVersions = ['2026-12-trial-3', '2026-12-trial-4', '2026-12-trial-5', '2026-12-trial-6', '2026-12-27c', '2026-12-27d', '2026-12-27e', '2026-12-27f', '2026-12-27g', '2026-12-28a', '2026-12-28b', '2026-12-28c'];

// ---- 開放範圍 ----
// 開放給全部隊員的條件：每個人都會自動有卡片，所以要先告知，而且外人不能自行註冊。
const matchBlockers = env => [
  ...(privacyApproved(env) && matchPrivacyVersions.includes(privacyVersion) ? [] : ['privacy_notice']),
  ...(env.RP_REGISTRATION === 'open' ? ['registration_open'] : []),
];
// 沒開放回 null。只看帳號 id，不看角色：超管沒有例外。
// 開啟後若條件不再成立（例如重新開放註冊），自動退回指定帳號，不讓外人看到隊員卡片。
async function matchViewer(env, account) {
  if (!account || account.must_change) return null;
  const row = await sql(env.DB, 'SELECT s.mode,s.show_weight,x.account_id AS manager,m.active AS member_active FROM match_settings s JOIN accounts a ON a.id=? AND a.active=1 LEFT JOIN dispatch_members m ON m.id=a.member_id LEFT JOIN match_access x ON x.account_id=a.id', account.id).first();
  if (!row || row.mode === 'off') return null;
  const mode = row.mode === 'all' && !matchBlockers(env).length ? 'all' : 'listed';
  const manager = Boolean(row.manager);
  return manager || (mode === 'all' && row.member_active) ? { id: account.id, mode, manager, showWeight: Boolean(row.show_weight) } : null;
}

// ---- 看得到誰 ----
const matchAdultCutoff = () => { const today = taipeiToday(timestamp()); return (Number(today.slice(0, 4)) - matchMinimumAge) + today.slice(4); };
// 基本卡的資格：啟用中、已完成註冊、有暱稱、生日已填且年滿 18 歲。指定帳號模式只有模擬隊員與指定帳號，不發其他真實隊員。
const matchAccounts = 'accounts a JOIN dispatch_members m ON m.id=a.member_id AND m.active=1 JOIN member_profiles f ON f.member_id=m.id';
const matchEligible = viewer => [`a.active=1 AND a.must_change=0 AND m.nickname<>'' AND f.birthday<>'' AND f.birthday<=?` +
  (viewer.mode === 'all' ? '' : ` AND (a.member_id GLOB '${matchSynthetic}' OR EXISTS (SELECT 1 FROM match_access x WHERE x.account_id=a.id))`), matchAdultCutoff()];
// p 卡片、j 加入的設定（沒加入為空）、a 帳號、m 主檔、f 個人資料、l LINE、o 上傳的照片。
const matchPeople = matchAccounts + ' JOIN match_people p ON p.account_id=a.id LEFT JOIN match_profiles j ON j.account_id=a.id LEFT JOIN account_line_logins l ON l.account_id=a.id LEFT JOIN match_photos o ON o.account_id=j.account_id';
const matchPersonFields = 'p.account_id,p.ref,j.account_id AS joined,j.label,j.bio,j.photo,j.share_line,j.share_instagram,m.nickname,m.weight,m.preference,m.line_contact_id,m.instagram_account,l.line_picture,o.object_key,o.content_type,o.size';
// 每段條件與它的參數放在一起，避免錯位。
const matchNear = viewer => {
  const [eligible, ...bindings] = matchEligible(viewer);
  return [`${eligible} AND p.closed=0 AND p.account_id<>? AND NOT EXISTS (SELECT 1 FROM match_hidden h WHERE (h.account_id=? AND h.target_id=p.account_id) OR (h.account_id=p.account_id AND h.target_id=?))`, ...bindings, viewer.id, viewer.id, viewer.id];
};
const matchPaired = me => ['EXISTS (SELECT 1 FROM match_pairs r WHERE (r.low_id=? AND r.high_id=p.account_id) OR (r.high_id=? AND r.low_id=p.account_id))', me, me];
const matchSuitable = viewer => { // 左右合適、還沒配對。加入的人看本人選的標籤，沒加入的人看槳側。
  const me = viewer.id;
  const [near, ...nearBindings] = matchNear(viewer);
  const [paired, ...pairBindings] = matchPaired(me);
  return [near + " AND NOT EXISTS (SELECT 1 FROM match_profiles i WHERE i.account_id=? AND i.label IN ('L','R') AND i.label=CASE WHEN j.account_id IS NULL THEN m.preference ELSE j.label END) AND NOT " + paired, ...nearBindings, me, ...pairBindings];
};
const matchFresh = viewer => { // 可以滑的卡片：還沒滑過
  const [suitable, ...bindings] = matchSuitable(viewer);
  return [suitable + ' AND NOT EXISTS (SELECT 1 FROM match_swipes w WHERE w.account_id=? AND w.target_id=p.account_id)', ...bindings, viewer.id];
};
const matchGone = () => new RequestError(404, msg('match.no_longer_available'));
const matchSide = preference => matchLabels.includes(preference) ? preference : null;

const matchPhotoUrl = person => person.photo === 'upload' && person.object_key ? '/api/match/photo/' + person.ref + '?v=' + person.object_key.slice(-12, -4)
  : person.photo === 'line' && lineAvatarUrl(person.line_picture) ? '/api/match/photo/' + person.ref : null;
// 體重、介紹與聯絡方式沒開放或沒填時，整個欄位不回傳（undefined），也不說明原因。
// 基本卡給槳側；完整卡改給本人選的標籤與照片，不另外給槳側，否則「不顯示標籤」就沒有意義。
const matchCard = (person, viewer) => ({ ref: person.ref, nickname: person.nickname, weight: viewer.showWeight ? person.weight ?? undefined : undefined,
  ...(person.joined ? { label: person.label, bio: person.bio ?? undefined, photo_url: matchPhotoUrl(person) } : { side: matchSide(person.preference) }) });
const matchContact = person => ({ ref: person.ref, nickname: person.nickname, bio: person.bio ?? undefined, photo_url: matchPhotoUrl(person),
  line: person.share_line ? person.line_contact_id || undefined : undefined, instagram: person.share_instagram ? person.instagram_account || undefined : undefined, synastry: synastryMatchResult(person) });

// ---- 本人 ----
async function matchSelf(db, account) {
  const row = await sql(db, 'SELECT m.nickname,m.weight,m.preference,m.active AS member_active,m.line_contact_id,m.instagram_account,f.birthday,l.line_picture,p.ref,p.closed,j.account_id AS joined,j.label,j.bio,j.photo,j.share_line,j.share_instagram,j.consented_at,o.object_key,CASE WHEN s.chart_gender IS NOT NULL AND s.ziwei_cache IS NULL THEN 1 ELSE 0 END AS ziwei_pending ' +
    'FROM accounts a LEFT JOIN dispatch_members m ON m.id=a.member_id LEFT JOIN member_profiles f ON f.member_id=m.id LEFT JOIN account_line_logins l ON l.account_id=a.id LEFT JOIN match_people p ON p.account_id=a.id LEFT JOIN match_profiles j ON j.account_id=a.id LEFT JOIN match_photos o ON o.account_id=j.account_id LEFT JOIN synastry_profiles s ON s.account_id=a.id AND s.member_id=a.member_id AND s.birthday=f.birthday WHERE a.id=?', account.id).first();
  const reason = !row.member_active ? 'member' : !row.nickname ? 'nickname' : !row.birthday ? 'birthday' : row.birthday > matchAdultCutoff() ? 'age' : null;
  return { ...row, joined: Boolean(row.joined), reason };
}
const matchReasons = { member: msg('match.need_member'), nickname: msg('match.need_nickname'), birthday: msg('match.need_birthday'), age: msg('match.need_adult') };

function matchSelfView(self, viewer) {
  return { ziwei_pending: self.ziwei_pending ? true : undefined, demo: viewer.mode === 'listed', joined: self.joined, eligible: !self.reason, reason: self.reason, visible: !self.reason && !self.closed,
    nickname: self.nickname ?? null, weight: self.weight ?? null, show_weight: viewer.showWeight, side: matchSide(self.preference), suggested_label: matchSide(self.preference),
    available: { line_photo: Boolean(lineAvatarUrl(self.line_picture)), line: Boolean(self.line_contact_id), instagram: Boolean(self.instagram_account) },
    profile: self.joined ? { ref: self.ref, label: self.label, bio: self.bio ?? undefined, photo: self.photo, photo_url: matchPhotoUrl(self),
      share_line: Boolean(self.share_line), share_instagram: Boolean(self.share_instagram), consented_at: self.consented_at } : null };
}

async function requireMatchJoined(db, account) {
  const self = await matchSelf(db, account);
  requireValue(self.joined, 409, msg('match.join_first'));
  requireValue(!self.reason, 403, matchReasons[self.reason]);
  return self;
}

const showMatchCard = (db, account, now) => sql(db, 'INSERT INTO match_people (account_id,ref,updated_at) VALUES (?,?,?) ON CONFLICT(account_id) DO UPDATE SET closed=0,updated_at=excluded.updated_at', account.id, random(16), now);

// 加入或修改。加入時 consent 必須為 true；沒帶的欄位維持原樣，第一次則用預設值。關掉過卡片的人加入後重新出現。
async function saveMatchProfile(env, account, body) {
  const db = env.DB;
  const self = await matchSelf(db, account);
  requireValue(!self.reason, 403, matchReasons[self.reason]);
  requireValue(body.consent === undefined ? self.joined : body.consent === true, 400, msg('match.consent_required'));
  const pick = (key, fallback) => body[key] === undefined ? (self.joined ? self[key] : fallback) : body[key];
  const flag = key => {
    requireValue(body[key] === undefined || typeof body[key] === 'boolean', 400, msg('common.invalid_data_format'));
    return Number(pick(key, false));
  };
  const label = pick('label', matchSide(self.preference));
  requireValue(label === null || matchLabels.includes(label), 400, msg('common.invalid_data_format'));
  const photo = pick('photo', 'none');
  requireValue(matchPhotoChoices.includes(photo), 400, msg('common.invalid_data_format'));
  requireValue(body.photo === undefined || photo === 'none' || (photo === 'line' ? lineAvatarUrl(self.line_picture) : self.object_key), 409, msg('match.photo_missing'));
  const values = [label, body.bio === undefined ? self.bio : cleanMatchBio(body.bio), photo, flag('share_line'), flag('share_instagram')];
  const now = timestamp();
  const [, saved] = await db.batch([
    sql(db, 'INSERT INTO match_people (account_id,ref,updated_at) VALUES (?,?,?) ON CONFLICT DO NOTHING', account.id, random(16), now),
    // 沒有再次同意時只能修改：同一時間在別處退出，不得因為這次儲存又加入。
    sql(db, 'INSERT INTO match_profiles (account_id,label,bio,photo,share_line,share_instagram,consented_at,updated_at) SELECT ?,?,?,?,?,?,?,? ' +
      'WHERE ?=1 OR EXISTS (SELECT 1 FROM match_profiles WHERE account_id=?) ' +
      'ON CONFLICT(account_id) DO UPDATE SET label=excluded.label,bio=excluded.bio,photo=excluded.photo,share_line=excluded.share_line,share_instagram=excluded.share_instagram,updated_at=excluded.updated_at',
      account.id, ...values, now, now, Number(body.consent === true), account.id),
    sql(db, 'UPDATE match_people SET closed=0,updated_at=? WHERE changes()=1 AND account_id=?', now, account.id),
    // 不再使用上傳的照片就刪除，不留著。
    sql(db, "UPDATE match_photos SET account_id=NULL WHERE account_id=? AND ?<>'upload'", account.id, photo),
  ]);
  if (self.object_key && photo !== 'upload') await flushMatchPhotos(env, self.object_key);
  requireValue(saved.meta.changes === 1, 409, msg('match.join_first'));
}

// 退出，或沒加入的人關掉基本卡：卡片立即消失並換新 ref。個人設定與配對由外鍵一起刪除，雙方互相滑過的紀錄、照片與相關通知也刪除。
// 「不想看到他」（不論誰按的）與解除紀錄都保留，重新加入後仍然有效。
async function closeMatchCard(env, account) {
  const db = env.DB;
  const photo = await sql(db, 'SELECT object_key FROM match_photos WHERE account_id=?', account.id).first();
  await db.batch([
    sql(db, 'DELETE FROM notifications WHERE account_id=? AND type=?', account.id, matchNoticeType),
    sql(db, 'DELETE FROM match_swipes WHERE target_id=?', account.id),
    sql(db, 'DELETE FROM match_profiles WHERE account_id=?', account.id),
    sql(db, 'INSERT INTO match_people (account_id,ref,closed,updated_at) VALUES (?,?,1,?) ON CONFLICT(account_id) DO UPDATE SET ref=excluded.ref,closed=1,updated_at=excluded.updated_at', account.id, random(16), timestamp()),
  ]);
  if (photo) await flushMatchPhotos(env, photo.object_key);
}

// 不必加入也能開關自己的卡片；已加入的人關掉等同退出。
async function saveMatchVisibility(env, account, { visible }) {
  requireValue(typeof visible === 'boolean', 400, msg('common.invalid_data_format'));
  if (visible) await showMatchCard(env.DB, account, timestamp()).run();
  else await closeMatchCard(env, account);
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
async function matchPhoto(env, account, viewer, ref) {
  const db = env.DB;
  await requireMatchJoined(db, account);
  const [fresh, ...freshBindings] = matchFresh(viewer);
  const [near, ...nearBindings] = matchNear(viewer);
  const [paired, ...pairBindings] = matchPaired(viewer.id);
  const person = await sql(db, `SELECT ${matchPersonFields} FROM ${matchPeople} WHERE p.ref=? AND (p.account_id=? OR (${fresh}) OR (${near} AND ${paired}))`,
    ref, viewer.id, ...freshBindings, ...nearBindings, ...pairBindings).first();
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
async function matchCards(db, account, viewer) {
  await requireMatchJoined(db, account);
  const [eligible, ...eligibleBindings] = matchEligible(viewer);
  const [fresh, ...freshBindings] = matchFresh(viewer);
  const [, cards] = await db.batch([
    // 第一次輪到的隊員在這裡建立卡片。
    sql(db, `INSERT INTO match_people (account_id,ref,updated_at) SELECT a.id,lower(hex(randomblob(16))),? FROM ${matchAccounts} WHERE ${eligible} AND NOT EXISTS (SELECT 1 FROM match_people p WHERE p.account_id=a.id) ON CONFLICT DO NOTHING`, timestamp(), ...eligibleBindings),
    // 隨機排列：固定順序會透露加入先後或誰在意你。
    sql(db, `SELECT ${matchPersonFields} FROM ${matchPeople} WHERE ${fresh} ORDER BY random() LIMIT ${matchCardLimit}`, ...freshBindings),
  ]);
  return cards.results.map(person => matchCard(person, viewer));
}

async function matchSwipe(env, account, viewer, { ref, like }) {
  const db = env.DB;
  requireValue(typeof ref === 'string' && typeof like === 'boolean', 400, msg('common.invalid_data_format'));
  await requireMatchJoined(db, account);
  const now = timestamp();
  const me = account.id;
  const [fresh, ...freshBindings] = matchFresh(viewer);
  const [near, ...nearBindings] = matchNear(viewer);
  const [paired, ...pairBindings] = matchPaired(me);
  // 同一交易：記下這次的選擇 → 雙方都喜歡才成立（主鍵保證只有一列）→ 讀結果。重複送出不改變第一次的選擇。
  // 對象還沒加入也照樣記錄，回應與對方沒興趣完全相同。
  const [, created, shown] = await db.batch([
    sql(db, `INSERT INTO match_swipes (account_id,target_id,liked,created_at) SELECT ?,p.account_id,?,? FROM ${matchPeople} WHERE p.ref=? AND ${fresh} ON CONFLICT DO NOTHING`, me, Number(like), now, ref, ...freshBindings),
    sql(db, `INSERT INTO match_pairs (low_id,high_id,id,created_at) SELECT min(?,p.account_id),max(?,p.account_id),?,? FROM ${matchPeople} WHERE p.ref=? AND ${near} ` +
      'AND EXISTS (SELECT 1 FROM match_swipes w WHERE w.account_id=? AND w.target_id=p.account_id AND w.liked=1) AND EXISTS (SELECT 1 FROM match_swipes w WHERE w.account_id=p.account_id AND w.target_id=? AND w.liked=1) ON CONFLICT DO NOTHING RETURNING id,low_id,high_id',
      me, me, random(16), now, ref, ...nearBindings, me, me),
    sql(db, `SELECT ${matchPersonFields},${paired} AS paired, ${synastryMatchFields} FROM ${matchPeople} WHERE p.ref=? AND ${near} AND EXISTS (SELECT 1 FROM match_swipes w WHERE w.account_id=? AND w.target_id=p.account_id)`, ...pairBindings, me, ref, ...nearBindings, me),
  ]);
  const [person] = shown.results;
  if (!person) throw matchGone();
  const [pair] = created.results;
  if (pair) await notifyMatch(env, pair);
  return { matched: Boolean(person.paired), match: person.paired ? matchContact(person) : null };
}

// 儲存的通知及鎖定畫面保持中性。站內通知 API 只對已開放的本人展開功能名稱與配對清單連結。
// 不寫入模擬隊員的通知。
async function notifyMatch(env, pair) {
  const { results } = await sql(env.DB, `SELECT id FROM accounts WHERE id IN (?,?) AND member_id NOT GLOB '${matchSynthetic}'`, pair.low_id, pair.high_id).all();
  await notify(env, { accounts: results.map(row => row.id), type: matchNoticeType, title: '你有一則新消息', url: '/home', key: 'message:' + pair.id });
}

async function matchList(db, account, viewer) {
  await requireMatchJoined(db, account);
  const me = viewer.id;
  const [near, ...bindings] = matchNear(viewer);
  const { results } = await sql(db, `SELECT ${matchPersonFields}, ${synastryMatchFields} FROM ${matchPeople} JOIN match_pairs r ON (r.low_id=? AND r.high_id=p.account_id) OR (r.high_id=? AND r.low_id=p.account_id) WHERE ${near} ORDER BY r.created_at DESC`, me, me, me, ...bindings).all();
  return results.map(matchContact);
}

// 結束兩人的關係：雙向看不到，配對與互相滑過的紀錄一起刪除，都不通知。之後清空重滑或退出再加入都不會再遇到。
// pairedOnly 為解除配對，只對已配對的人有效；不想看到他對看得到的人都有效，已配對時等同解除。
async function endMatch(db, account, viewer, ref, pairedOnly) {
  await requireMatchJoined(db, account);
  const me = account.id;
  const [near, ...nearBindings] = matchNear(viewer);
  const [paired, ...pairBindings] = matchPaired(me);
  const target = '(SELECT account_id FROM match_people WHERE ref=?)';
  const hidden = ` AND EXISTS (SELECT 1 FROM match_hidden WHERE account_id=? AND target_id=${target})`;
  const between = (one, two) => `((${one}=? AND ${two}=${target}) OR (${two}=? AND ${one}=${target}))`;
  const [added] = await db.batch([
    sql(db, `INSERT INTO match_hidden (account_id,target_id,reason,created_at) SELECT ?,p.account_id,CASE WHEN ${paired} THEN 'unmatch' ELSE 'hide' END,? FROM ${matchPeople} WHERE p.ref=? AND ${near}${pairedOnly ? ' AND ' + paired : ''} ON CONFLICT DO NOTHING`,
      me, ...pairBindings, timestamp(), ref, ...nearBindings, ...(pairedOnly ? pairBindings : [])),
    sql(db, 'DELETE FROM match_pairs WHERE ' + between('low_id', 'high_id') + hidden, me, ref, me, ref, me, ref),
    sql(db, 'DELETE FROM match_swipes WHERE ' + between('account_id', 'target_id') + hidden, me, ref, me, ref, me, ref),
  ]);
  if (added.meta.changes !== 1) throw matchGone();
}

// 重看跳過的人：只刪除自己左滑的紀錄，右滑保留並繼續有效；不限次數。回傳重新出現的人數。
async function resetMatch(db, account, viewer) {
  await requireMatchJoined(db, account);
  const [suitable, ...bindings] = matchSuitable(viewer);
  const [again] = await db.batch([
    sql(db, `SELECT count(*) AS n FROM ${matchPeople} WHERE ${suitable} AND EXISTS (SELECT 1 FROM match_swipes w WHERE w.account_id=? AND w.target_id=p.account_id AND w.liked=0)`, ...bindings, account.id),
    sql(db, 'DELETE FROM match_swipes WHERE account_id=? AND liked=0', account.id),
  ]);
  return again.results[0].n;
}

// 上一步：取消自己最近一次滑卡，可以連續退。回傳那張卡片；對方現在看不到時仍刪除紀錄，回傳 null，不說明原因。
// 三個動作在同一交易：對方同時右滑時，配對先成立就不能退，先退了就不會配對。
async function undoMatchSwipe(db, account, viewer) {
  await requireMatchJoined(db, account);
  const me = account.id;
  const last = '(SELECT target_id FROM match_swipes WHERE account_id=? ORDER BY created_at DESC,rowid DESC LIMIT 1)';
  const paired = 'EXISTS (SELECT 1 FROM match_pairs r WHERE r.low_id=min(w.account_id,w.target_id) AND r.high_id=max(w.account_id,w.target_id))';
  const [suitable, ...bindings] = matchSuitable(viewer);
  const [latest, card] = await db.batch([
    sql(db, `SELECT ${paired} AS paired FROM match_swipes w WHERE w.account_id=? AND w.target_id=${last}`, me, me),
    sql(db, `SELECT ${matchPersonFields} FROM ${matchPeople} WHERE p.account_id=${last} AND ${suitable}`, me, ...bindings),
    sql(db, `DELETE FROM match_swipes AS w WHERE w.account_id=? AND w.target_id=${last} AND NOT ${paired}`, me, me),
  ]);
  requireValue(latest.results.length, 409, msg('match.nothing_to_undo'));
  requireValue(!latest.results[0].paired, 409, msg('match.undo_matched'));
  return card.results.length ? matchCard(card.results[0], viewer) : null;
}

// ---- 全站設定：只有指定帳號可以看與改，其他人（含超管）是一般的 404 ----
async function matchSettingsApi(request, env, method) {
  const db = env.DB;
  const blockers = matchBlockers(env);
  if (method === 'PUT') {
    const { mode, show_weight: weight } = await bodyOf(request);
    requireValue((mode === undefined || matchModes.includes(mode)) && (weight === undefined || typeof weight === 'boolean'), 400, msg('common.invalid_data_format'));
    if (mode === 'all' && blockers.length) {
      const text = blockers.length === 2 ? msg('match.all_needs_both') : blockers[0] === 'privacy_notice' ? msg('match.all_needs_notice') : msg('match.all_needs_invite_only');
      return json({ ...await errorResponse(text, 409, request).json(), blockers }, 409);
    }
    await sql(db, 'UPDATE match_settings SET mode=COALESCE(?,mode),show_weight=COALESCE(?,show_weight) WHERE id=1', mode ?? null, weight === undefined ? null : Number(weight)).run();
  }
  const row = await sql(db, 'SELECT mode,show_weight FROM match_settings WHERE id=1').first();
  return json({ mode: row.mode, show_weight: Boolean(row.show_weight), blockers });
}

// ---- 路由 ----
async function matchApi(request, env, path, method, account) {
  const db = env.DB;
  const viewer = await matchViewer(env, account);
  const missing = () => new RequestError(404, msg('common.feature_wasnt_found'));
  if (!viewer) throw missing();
  const [, action = '', ref] = path.match(/^\/api\/match(?:\/(profile|card|photo|cards|swipes|matches|hide|reset|undo|settings)(?:\/([a-f0-9]{32}))?)?$/) ?? [];
  const route = method + ' ' + action + (ref ? '/ref' : '');
  if ((path !== '/api/match' && !action) || (action === 'settings' && !viewer.manager)) throw missing();
  if (method === 'DELETE' || ['reset', 'undo'].includes(action)) requireSameOrigin(request); // 其他寫入由 bodyOf() 與上傳檢查
  const mine = async (status = 200) => json(matchSelfView(await matchSelf(db, account), viewer), status);
  switch (route) {
    case 'GET ': return mine();
    case 'PUT profile': await saveMatchProfile(env, account, await bodyOf(request)); return mine();
    case 'DELETE profile': await closeMatchCard(env, account); return mine();
    case 'PUT card': await saveMatchVisibility(env, account, await bodyOf(request)); return mine();
    case 'POST photo': await uploadMatchPhoto(request, env, account); return mine(201);
    case 'GET photo/ref': return matchPhoto(env, account, viewer, ref);
    case 'GET cards': return json({ cards: await matchCards(db, account, viewer) });
    case 'POST swipes': return json(await matchSwipe(env, account, viewer, await bodyOf(request)));
    case 'GET matches': return json({ matches: await matchList(db, account, viewer) });
    case 'DELETE matches/ref': await endMatch(db, account, viewer, ref, true); return json({ ok: true });
    case 'POST hide': {
      const body = await bodyOf(request);
      requireValue(typeof body.ref === 'string', 400, msg('common.invalid_data_format'));
      await endMatch(db, account, viewer, body.ref, false);
      return json({ ok: true });
    }
    case 'POST reset': return json({ ok: true, count: await resetMatch(db, account, viewer) });
    case 'POST undo': return json({ card: await undoMatchSwipe(db, account, viewer) });
    case 'GET settings': case 'PUT settings': return matchSettingsApi(request, env, method);
    default: throw new RequestError(405, msg('common.action_isnt_available_here'));
  }
}
