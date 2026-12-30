// 本人出生資料由 session 決定。僅記錄主檔生日對應的星盤，不接受別人的會員編號。
// 星體黃經由本人瀏覽器計算（娛樂用途），避免 Worker 冷啟動計算星曆超過免費 CPU 上限。
async function synastryView(env, account) {
  const row = await sql(env.DB, 'SELECT f.birthday,s.birthday AS recorded_birthday,s.birth_time,s.utc_offset,s.latitude,s.longitude,s.chart_gender,s.ziwei_cache FROM accounts a LEFT JOIN member_profiles f ON f.member_id=a.member_id LEFT JOIN synastry_profiles s ON s.account_id=a.id AND s.member_id=a.member_id WHERE a.id=?', account.id).first();
  return { draftOwner: String(account.id), birthday: row?.birthday || null, profile: row?.birth_time ? { time: row.birth_time, offset: row.utc_offset, latitude: row.latitude, longitude: row.longitude, gender: row.chart_gender ?? null, ziweiPending: !!row.chart_gender && !row.ziwei_cache, stale: row.birthday !== row.recorded_birthday } : null,
    notice: await matchViewer(env, account) ? msg('match.synastry_notice') : undefined };
}

async function synastryApi(request, env, method, account) {
  const db = env.DB;
  if (method === 'GET') return json(await synastryView(env, account));
  if (method === 'DELETE') {
    requireSameOrigin(request);
    await sql(db, 'DELETE FROM synastry_profiles WHERE account_id=?', account.id).run();
    return json({ ok: true });
  }
  // 既有性別記錄只補算快取；若刪除、生日或性別改變，這個請求不會重建舊資料。
  if (method === 'PATCH') {
    requireSameOrigin(request);
    const {date,time,gender,ziwei} = await bodyOf(request);
    requireValue(['male','female'].includes(gender) && rpZiwei.validCache(ziwei), 400, msg('synastry.invalid'));
    await sql(db, 'UPDATE synastry_profiles SET ziwei_cache=? WHERE account_id=? AND member_id=? AND birthday=? AND birth_time=? AND chart_gender=? AND ziwei_cache IS NULL AND EXISTS (SELECT 1 FROM member_profiles f WHERE f.member_id=synastry_profiles.member_id AND f.birthday=synastry_profiles.birthday)', JSON.stringify({p:ziwei.p,m:ziwei.m}), account.id, requireMemberId(account), date,time,gender).run();
    return json({ok:true});
  }
  requireValue(method === 'PUT', 405, msg('common.action_isnt_available_here'));
  const { consent, date, time, offset, latitude, longitude, angles, gender, ziwei } = await bodyOf(request);
  const memberId = requireMemberId(account);
  const birthday = (await sql(db, 'SELECT birthday FROM member_profiles WHERE member_id=?', memberId).first())?.birthday;
  requireValue(consent === true && birthday && date === birthday, 400, msg('synastry.own_only'));
  requireValue(typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time) && Number.isFinite(offset) && Math.abs(offset) <= 14, 400, msg('synastry.invalid'));
  const located = Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) < 90 && Math.abs(longitude) <= 180;
  requireValue(located || (latitude === null && longitude === null), 400, msg('synastry.invalid'));
  requireValue(gender == null || gender === 'male' || gender === 'female', 400, msg('synastry.invalid'));
  requireValue(ziwei == null || (gender != null && rpZiwei.validCache(ziwei)), 400, msg('synastry.invalid'));
  requireValue(rpSynastry.validAngles(angles, located), 400, msg('synastry.invalid'));
  const written = await sql(db, 'INSERT INTO synastry_profiles(account_id,member_id,birthday,birth_time,utc_offset,latitude,longitude,angles,updated_at,chart_gender,ziwei_cache) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM accounts a JOIN member_profiles f ON f.member_id=a.member_id WHERE a.id=? AND a.member_id=? AND a.active=1 AND f.birthday=?) ON CONFLICT(account_id) DO UPDATE SET member_id=excluded.member_id,birthday=excluded.birthday,birth_time=excluded.birth_time,utc_offset=excluded.utc_offset,latitude=excluded.latitude,longitude=excluded.longitude,angles=excluded.angles,updated_at=excluded.updated_at,chart_gender=CASE WHEN excluded.member_id=synastry_profiles.member_id THEN COALESCE(excluded.chart_gender,synastry_profiles.chart_gender) ELSE excluded.chart_gender END,ziwei_cache=CASE WHEN excluded.ziwei_cache IS NOT NULL THEN excluded.ziwei_cache WHEN excluded.member_id=synastry_profiles.member_id AND excluded.birthday=synastry_profiles.birthday AND excluded.birth_time=synastry_profiles.birth_time AND (excluded.chart_gender IS NULL OR excluded.chart_gender=synastry_profiles.chart_gender) THEN synastry_profiles.ziwei_cache ELSE NULL END',
    account.id, memberId, birthday, time, offset, latitude, longitude, JSON.stringify(angles), timestamp(), gender ?? null, ziwei ? JSON.stringify({p:ziwei.p,m:ziwei.m}) : null, account.id, memberId, birthday).run();
  requireValue(written.meta.changes === 1, 409, msg('synastry.own_only'));
  return json(await synastryView(env, account));
}

// 只在已配對的 SELECT 中使用，原始出生資料與黃經都不回傳。
// 生日或帳號連結改變後，舊星盤先不分享，等本人下次儲存更新。
const synastryMatchFields = `(SELECT json_object('angles',s.angles,'ziwei',CASE WHEN s.chart_gender IS NOT NULL THEN s.ziwei_cache END) FROM synastry_profiles s WHERE s.account_id=p.account_id AND s.member_id=a.member_id AND s.birthday=f.birthday) AS other_chart,
  (SELECT json_object('angles',s.angles,'ziwei',CASE WHEN s.chart_gender IS NOT NULL THEN s.ziwei_cache END) FROM synastry_profiles s JOIN accounts own ON own.id=s.account_id AND own.member_id=s.member_id JOIN member_profiles own_f ON own_f.member_id=s.member_id AND own_f.birthday=s.birthday WHERE s.account_id=?) AS my_chart`;
function synastryMatchResult(person) {
  if (!person.my_chart || !person.other_chart) return undefined;
  let a, b, my, other;
  try { my=JSON.parse(person.my_chart); other=JSON.parse(person.other_chart); a=rpSynastry.fromAngles(JSON.parse(my.angles)); b=rpSynastry.fromAngles(JSON.parse(other.angles)); }
  catch { return undefined; }
  if (!a || !b) return undefined;
  let ziwei;
  try {
    const x=rpZiwei.fromCache(JSON.parse(my.ziwei)), y=rpZiwei.fromCache(JSON.parse(other.ziwei));
    if (x && y) ziwei=rpZiwei.compare(x,y);
  } catch { /* 舊資料、快取無效：仍正常顯示西洋合盤。 */ }
  return { ziwei, aspects: rpSynastry.compare(a, b).map(({ a, b, kind, orb }) => ({ a, b, kind, orb: Math.round(orb * 10) / 10 })),
    houses: rpSynastry.overlay(a, b), reverseHouses: rpSynastry.overlay(b, a) };
}
