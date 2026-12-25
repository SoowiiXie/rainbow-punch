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

function rowRouteInput(body) {
  const date = requiredDate(body.date, msg('common.date'));
  const label = typeof body.label === 'string' ? body.label.replace(/[\s\p{Cc}]+/gu, ' ').trim() : '';
  requireValue(label && [...label].length <= rowRouteLimits.label, 400, msg('routes.label_length', { limit: rowRouteLimits.label }));
  requireValue(typeof body.started_at === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(body.started_at) && Number.isFinite(Date.parse(body.started_at)), 400, msg('common.invalid_data_format'));
  const started = new Date(body.started_at).toISOString();
  requireValue(started <= timestamp(), 400, msg('routes.in_future'));
  requireValue(date === taipeiToday(started), 400, msg('routes.date_must_match'));
  return { date, label, started, points: rowRoutePoints(body.points) };
}

// ---- 讀取 ----
const rowRouteFields = 'r.id,r.route_date,r.label,r.distance_m,r.duration_s,r.best_500_s,r.uploaded_by_account_id,m.nickname';
const rowRouteTables = 'row_routes r LEFT JOIN accounts a ON a.id=r.uploaded_by_account_id LEFT JOIN dispatch_members m ON m.id=a.member_id';
const rowRouteView = (row, account) => ({ id: row.id, date: row.route_date, label: row.label, distance_m: row.distance_m, duration_s: row.duration_s, best_500_s: row.best_500_s,
  uploader: row.nickname || null, mine: row.uploaded_by_account_id === account.id });

async function rowRouteOne(db, account, id) {
  const row = await sql(db, `SELECT ${rowRouteFields},r.points_json FROM ${rowRouteTables} WHERE r.id=?`, id).first();
  requireValue(row, 404, msg('routes.not_found'));
  return row;
}

// 本季公里數：進行中賽季裡沒有取消的練習日，每天只取最長的一條，兩艘船同一趟不重複計算。
async function rowRouteSeason(db) {
  const season = currentAttendanceSeason(await attendanceSeasons(db), taipeiToday(timestamp()));
  if (!season) return null;
  const { total } = await sql(db, "SELECT COALESCE(sum(longest),0) AS total FROM (SELECT max(r.distance_m) AS longest FROM row_routes r JOIN practice_days d ON d.practice_date=r.route_date WHERE d.season_id=? AND d.status='scheduled' GROUP BY r.route_date)", season.id).first();
  return { name: season.name, distance_m: total };
}

async function rowRouteList(db, account) {
  const [season, { results }] = await Promise.all([rowRouteSeason(db), sql(db, `SELECT ${rowRouteFields} FROM ${rowRouteTables} ORDER BY r.route_date DESC,r.started_at DESC,r.id`).all()]);
  return { season, routes: results.map(row => rowRouteView(row, account)) };
}

// ---- 寫入 ----
async function createRowRoute(db, account, body) {
  const { date, label, started, points } = rowRouteInput(body);
  await rateLimit(db, [['row-route:' + account.id, rowRouteLimits.uploads]]);
  const stats = rowRouteStats(points);
  const id = crypto.randomUUID();
  await commitChange(db, sql(db, 'INSERT INTO row_routes (id,route_date,label,started_at,points_json,distance_m,duration_s,best_500_s,uploaded_by_account_id,created_at) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(route_date,label) DO NOTHING',
    id, date, label, started, JSON.stringify(points), stats.distance_m, stats.duration_s, stats.best_500_s, account.id, timestamp()),
  account, ['route.created'], date + ' ' + label, msg('routes.already_uploaded'));
  return rowRouteOne(db, account, id);
}

async function deleteRowRoute(db, account, id) {
  const row = await rowRouteOne(db, account, id);
  requireValue(row.uploaded_by_account_id === account.id || can(account, 'training'), 403, msg('routes.only_uploader_can_delete'));
  await commitChange(db, sql(db, 'DELETE FROM row_routes WHERE id=?', id), account, ['route.deleted'], row.route_date + ' ' + row.label);
}

// ---- 路由：登入的隊員都能看和上傳；停用的隊員不行 ----
async function rowRouteApi(request, env, path, method, account) {
  const db = env.DB;
  const id = path.match(/^\/api\/routes\/([a-f0-9-]{36})$/)?.[1];
  requireValue(id || path === '/api/routes', 404, msg('routes.not_found'));
  if (account.member_id) requireValue((await currentMember(db, account)).active, 403, msg('routes.member_inactive'));
  switch (method + (id ? ' one' : '')) {
    case 'GET': return json(await rowRouteList(db, account));
    case 'POST': return json(rowRouteView(await createRowRoute(db, account, await bodyOf(request, rowRouteLimits.body)), account), 201);
    case 'GET one': { const row = await rowRouteOne(db, account, id); return json({ ...rowRouteView(row, account), points: JSON.parse(row.points_json) }); }
    case 'DELETE one': requireSameOrigin(request); await deleteRowRoute(db, account, id); return json({ ok: true });
    default: throw new RequestError(405, msg('common.action_isnt_available_here'));
  }
}
