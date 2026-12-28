// 划船路線。規則與 API 見同目錄 README.md。shared 已有導覽用的 routes，這裡的名稱一律用 rowRoute 開頭。
// 座標是個人位置：不得寫進操作紀錄、錯誤訊息與錯誤紀錄。
const rowRouteLimits = { points: [10, 2000], seconds: 6 * 3600, label: 20, body: 150000, uploads: 20 };
const rowRouteArea = { latitude: [21.5, 26.5], longitude: [118, 122.5] }; // 台灣，含金門、馬祖、澎湖與蘭嶼
const rowRouteMaxSpeed = 40 / 3.6; // 公尺／秒；更快視為 GPS 跳動

// ---- 計算 ----
function rowRouteMeters([latitude1, longitude1], [latitude2, longitude2]) {
  const rad = Math.PI / 180;
  const half = (Math.sin((latitude2 - latitude1) * rad / 2) ** 2) + Math.cos(latitude1 * rad) * Math.cos(latitude2 * rad) * (Math.sin((longitude2 - longitude1) * rad / 2) ** 2);
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(half)));
}

// 跳動的那一段不計距離，但時間照算，所以最快 500 公尺不會因為跳動變快。
function rowRouteStats(points) {
  const covered = [0];
  for (let index = 1; index < points.length; index++) {
    const meters = rowRouteMeters(points[index - 1], points[index]);
    covered.push(covered[index - 1] + (meters <= rowRouteMaxSpeed * (points[index][2] - points[index - 1][2]) ? meters : 0));
  }
  return { distance_m: Math.round(covered.at(-1)), duration_s: Math.round(points.at(-1)[2]), best_500_s: rowRouteBest(points, covered, 500) };
}

// 任意連續 500 公尺的最短時間。最短的一段必定從某個點開始或在某個點結束，另一端用內插。
function rowRouteBest(points, covered, meters) {
  const total = covered.at(-1);
  if (total < meters) return null;
  const between = (before, after, target) => points[before][2] + (points[after][2] - points[before][2]) * (target - covered[before]) / (covered[after] - covered[before]);
  let best = Infinity;
  for (let index = 0, from = 0, to = 0; index < points.length; index++) {
    const start = covered[index] - meters, end = covered[index] + meters;
    if (start >= 0) { // 在這個點結束：最晚的起點
      while (covered[from + 1] <= start) from++;
      best = Math.min(best, points[index][2] - (covered[from] === start ? points[from][2] : between(from, from + 1, start)));
    }
    if (end <= total) { // 從這個點開始：最早的終點
      while (covered[to] < end) to++;
      best = Math.min(best, (covered[to] === end ? points[to][2] : between(to - 1, to, end)) - points[index][2]);
    }
  }
  return Math.round(best);
}

// ---- 檢查 ----
function rowRoutePoints(value) {
  const [least, most] = rowRouteLimits.points;
  requireValue(Array.isArray(value), 400, msg('common.invalid_data_format'));
  requireValue(value.length >= least && value.length <= most, 400, msg('routes.point_count', { least, most }));
  requireValue(value.every(point => Array.isArray(point) && point.length === 3 && point.every(Number.isFinite)), 400, msg('common.invalid_data_format'));
  const inside = (number, [low, high]) => number >= low && number <= high;
  requireValue(value.every(([latitude, longitude]) => inside(latitude, rowRouteArea.latitude) && inside(longitude, rowRouteArea.longitude)), 400, msg('routes.outside_taiwan'));
  requireValue(value[0][2] === 0 && value.every((point, index) => !index || point[2] > value[index - 1][2]), 400, msg('routes.times_must_increase'));
  requireValue(value.at(-1)[2] <= rowRouteLimits.seconds, 400, msg('routes.too_long', { hours: rowRouteLimits.seconds / 3600 }));
  const five = number => Math.round(number * 1e5) / 1e5;
  return value.map(([latitude, longitude, seconds]) => [five(latitude), five(longitude), seconds]);
}

const rowRouteLabel = value => typeof value === 'string' ? value.replace(/[\s\p{Cc}]+/gu, ' ').trim() : '';

function rowRouteInput(body) {
  const date = requiredDate(body.date, msg('common.date'));
  const boatId = body.boat_id ?? null;
  requireValue(boatId === null || typeof boatId === 'string', 400, msg('common.invalid_data_format'));
  const label = rowRouteLabel(body.label);
  requireValue(boatId || (label && [...label].length <= rowRouteLimits.label), 400, msg('routes.label_length', { limit: rowRouteLimits.label }));
  requireValue(typeof body.started_at === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(body.started_at) && Number.isFinite(Date.parse(body.started_at)), 400, msg('common.invalid_data_format'));
  const started = new Date(body.started_at).toISOString();
  requireValue(started <= timestamp(), 400, msg('routes.in_future'));
  requireValue(date === taipeiToday(started), 400, msg('routes.date_must_match'));
  const points = rowRoutePoints(body.points);
  const replace = [body.replace ?? []].flat();
  requireValue(replace.length <= 10 && replace.every(id => typeof id === 'string' && id.length <= 36), 400, msg('common.invalid_data_format'));
  return { date, label, boatId, started, ended: new Date(Date.parse(started) + points.at(-1)[2] * 1000).toISOString(), points, replace };
}

// ---- 讀取 ----
const rowRouteFields = 'r.id,r.route_date,r.label,r.started_at,r.distance_m,r.duration_s,r.best_500_s,r.uploaded_by_account_id,r.created_at,m.nickname';
const rowRouteTables = 'row_routes r LEFT JOIN accounts a ON a.id=r.uploaded_by_account_id LEFT JOIN dispatch_members m ON m.id=a.member_id';
const rowRouteView = (row, account) => ({ id: row.id, date: row.route_date, started_at: row.started_at, label: row.label, distance_m: row.distance_m, duration_s: row.duration_s, best_500_s: row.best_500_s,
  uploader: row.nickname || null, uploaded_at: row.created_at, mine: row.uploaded_by_account_id === account.id });

async function rowRouteOne(db, account, id) {
  const row = await sql(db, `SELECT ${rowRouteFields},r.points_json FROM ${rowRouteTables} WHERE r.id=?`, id).first();
  requireValue(row, 404, msg('routes.not_found'));
  return row;
}

// 公里數：同一天先把同一艘船的每趟相加，再取最多的那艘船，兩艘船同一趟不重複計算。
const rowRouteMileage = where => `SELECT COALESCE(sum(longest),0) FROM (SELECT max(meters) AS longest FROM (SELECT r.route_date,sum(r.distance_m) AS meters FROM row_routes r ${where} GROUP BY r.route_date,r.label) GROUP BY route_date)`;

// 個人里程的來源：本人在已公布的船上（槳手、舵手、教練都算），那艘船有路線，而且沒有被標未到、請假或不需出席；取消的練習不算。只有本人看得到。
const rowRouteOwnSql = () => `SELECT r.route_date,r.started_at,r.ended_at,r.distance_m FROM row_routes r JOIN ${effectivePublication} WHERE b.id=r.boat_id AND ${publicationHasMember}
  AND NOT EXISTS (SELECT 1 FROM practice_days d LEFT JOIN practice_attendance t ON t.practice_day_id=d.id AND t.member_id=? WHERE d.practice_date=r.route_date AND (d.status='cancelled' OR t.status IN ('no_show','excused','not_expected')))
  ORDER BY r.route_date,r.distance_m DESC`;

// 同一時間只算一趟，取較長的：教練可能同時帶兩艘，或掛教練又在另一艘划。前後相接的二刷兩趟都算。
function rowRouteOwn(rows, season) {
  const trips = [];
  for (const row of rows) {
    const taken = trips.some(trip => trip.route_date === row.route_date && trip.started_at < row.ended_at && row.started_at < trip.ended_at);
    if (!taken) trips.push(row);
  }
  const sum = list => list.reduce((meters, trip) => meters + trip.distance_m, 0);
  return { season_m: season ? sum(trips.filter(trip => trip.route_date >= season.start_date && trip.route_date <= season.end_date)) : null, total_m: sum(trips) };
}

// 本季為進行中賽季開始日到結束日之間（含）的每一天，不看是不是練習日：比賽、加練、取消後自行下水都算。累計不限賽季，count 為路線筆數。
async function rowRouteList(db, account) {
  const season = currentAttendanceSeason(await attendanceSeasons(db), taipeiToday(timestamp()));
  const member = account.member_id; // 沒有連結隊員就沒有個人里程；不可拿空的編號去比對
  const [routes, total, current, own] = await db.batch([
    sql(db, `SELECT ${rowRouteFields} FROM ${rowRouteTables} ORDER BY r.route_date DESC,r.started_at DESC,r.id`),
    sql(db, `SELECT (${rowRouteMileage('')}) AS distance_m,(SELECT count(*) FROM row_routes) AS count`),
    sql(db, `SELECT (${rowRouteMileage('WHERE r.route_date BETWEEN ? AND ?')}) AS distance_m`, season?.start_date ?? '', season?.end_date ?? ''),
    ...(member ? [sql(db, rowRouteOwnSql(), member, member, member, member)] : []),
  ]);
  return { season: season ? { name: season.name, distance_m: current.results[0].distance_m } : null, total: { distance_m: total.results[0].distance_m, count: total.results[0].count },
    own: own ? rowRouteOwn(own.results, season) : null, routes: routes.results.map(row => rowRouteView(row, account)) };
}

// ---- 寫入 ----
// 當天已公布的船，供上傳時選擇。不含名單，只標示自己在哪一艘。
async function rowRouteBoats(db, account, date) {
  const { boats } = await practiceBoatRoster(db, date);
  return boats.map(({ boat_id: id, name, starts, ends, members }) => ({ id, name, starts, ends, mine: Boolean(account.member_id) && members.some(member => member.member_id === account.member_id) }));
}

// 決定船名與船次。選了船就以那艘為準，船名由伺服器帶（排船的船名可以更長，這裡只留前 20 字）。
// 自己填船名時，和當天已公布的船完全相同就連上；同名有多艘時取時間重疊最久的，都沒重疊就留空。
async function rowRouteBoat(db, { date, label, boatId, started, ended }) {
  const { boats: published } = await practiceBoatRoster(db, date);
  if (boatId) {
    const chosen = published.find(boat => boat.boat_id === boatId);
    requireValue(chosen, 400, msg('routes.boat_not_available'));
    return { label: [...rowRouteLabel(chosen.name)].slice(0, rowRouteLimits.label).join('').trim(), boatId };
  }
  return { label, boatId: rowRouteSameName(published.filter(boat => boat.name.trim() === label), date, started, ended) };
}

function rowRouteSameName(boats, date, started, ended) {
  if (boats.length < 2) return boats[0]?.boat_id ?? null;
  const shared = boat => Math.min(Date.parse(ended), Date.parse(taipeiTime(date, boat.ends))) - Math.max(Date.parse(started), Date.parse(taipeiTime(date, boat.starts)));
  const [best] = boats.sort((a, b) => shared(b) - shared(a));
  return shared(best) > 0 ? best.boat_id : null;
}

// 同一天、同一艘船、時間重疊＝同一趟；前後相接不算。兩邊都有船次時比船次，否則比船名。取代只在確認是同一趟、而且取代後不再重疊時才刪除，刪舊與存新在同一交易。
// 回傳 { row } 或 { existing }（已經有人傳過）。
async function createRowRoute(db, account, body) {
  const input = rowRouteInput(body);
  const { date, started, ended, points } = input;
  await rateLimit(db, [['row-route:' + account.id, rowRouteLimits.uploads]]);
  const stats = rowRouteStats(points);
  const { label, boatId } = await rowRouteBoat(db, input);
  const id = crypto.randomUUID();
  const now = timestamp();
  const target = date + ' ' + label;
  const replace = JSON.stringify(input.replace);
  const same = 'r.route_date=? AND CASE WHEN r.boat_id IS NOT NULL AND ? IS NOT NULL THEN r.boat_id=? ELSE r.label=? END AND r.started_at<? AND r.ended_at>?', trip = [date, boatId, boatId, label, ended, started];
  const listed = 'r.id IN (SELECT value FROM json_each(?))';
  const replaced = `${same} AND ${listed} AND NOT EXISTS (SELECT 1 FROM row_routes r WHERE ${same} AND NOT ${listed})`, replacedBindings = [...trip, replace, ...trip, replace];
  const [, , saved] = await db.batch([
    sql(db, `INSERT INTO audit_log(actor,occurred_at,action,target,detail) SELECT ?,?,'route.replaced',?,json_object('previous',a.username,'distance_m',r.distance_m) FROM row_routes r LEFT JOIN accounts a ON a.id=r.uploaded_by_account_id WHERE ${replaced}`, account.username, now, target, ...replacedBindings),
    sql(db, `DELETE FROM row_routes WHERE id IN (SELECT r.id FROM row_routes r WHERE ${replaced})`, ...replacedBindings),
    sql(db, `INSERT INTO row_routes (id,route_date,label,started_at,ended_at,points_json,distance_m,duration_s,best_500_s,boat_id,uploaded_by_account_id,created_at) SELECT ?,?,?,?,?,?,?,?,?,(SELECT id FROM dispatch_boats WHERE id=?),?,? WHERE NOT EXISTS (SELECT 1 FROM row_routes r WHERE ${same})`,
      id, date, label, started, ended, JSON.stringify(points), stats.distance_m, stats.duration_s, stats.best_500_s, boatId, account.id, now, ...trip),
    auditAfterWrite(db, account, ['route.created'], target),
  ]);
  if (saved.meta.changes === 1) return { row: await rowRouteOne(db, account, id) };
  const existing = await sql(db, `SELECT ${rowRouteFields} FROM ${rowRouteTables} WHERE ${same} ORDER BY ${listed},r.started_at LIMIT 1`, ...trip, replace).first();
  requireValue(existing, 409, msg('common.data_has_changed_refresh_try_again'));
  return { existing };
}

async function rowRouteUpload(request, db, account) {
  const { row, existing } = await createRowRoute(db, account, await bodyOf(request, rowRouteLimits.body));
  if (row) return json(rowRouteView(row, account), 201);
  const { id, uploader, distance_m, duration_s } = rowRouteView(existing, account);
  return json({ ...await errorResponse(msg('routes.already_uploaded'), 409, request).json(), existing: { id, uploader, distance_m, duration_s } }, 409);
}

async function deleteRowRoute(db, account, id) {
  const row = await rowRouteOne(db, account, id);
  requireValue(row.uploaded_by_account_id === account.id || can(account, 'training'), 403, msg('routes.only_uploader_can_delete'));
  await commitChange(db, sql(db, 'DELETE FROM row_routes WHERE id=?', id), account, ['route.deleted'], row.route_date + ' ' + row.label);
}

// ---- 路由：登入的隊員都能看和上傳；停用的隊員不行 ----
async function rowRouteApi(request, env, path, method, account) {
  const db = env.DB;
  const boats = path === '/api/routes/boats';
  const id = path.match(/^\/api\/routes\/([a-f0-9-]{36})$/)?.[1];
  requireValue(id || boats || path === '/api/routes', 404, msg('routes.not_found'));
  if (account.member_id) requireValue((await currentMember(db, account)).active, 403, msg('routes.member_inactive'));
  switch (method + (id ? ' one' : boats ? ' boats' : '')) {
    case 'GET boats': return json({ boats: await rowRouteBoats(db, account, requiredDate(new URL(request.url).searchParams.get('date'), msg('common.date'))) });
    case 'GET': return json(await rowRouteList(db, account));
    case 'POST': return rowRouteUpload(request, db, account);
    case 'GET one': { const row = await rowRouteOne(db, account, id); return json({ ...rowRouteView(row, account), points: JSON.parse(row.points_json) }); }
    case 'DELETE one': requireSameOrigin(request); await deleteRowRoute(db, account, id); return json({ ok: true });
    default: throw new RequestError(405, msg('common.action_isnt_available_here'));
  }
}
