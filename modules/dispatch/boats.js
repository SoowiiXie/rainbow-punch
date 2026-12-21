function memberAliases(member) {
  return [member.name, member.nickname].filter(Boolean).map(normalizeName);
}

function boatData(body, members) {
  const name = requiredText(body.name, 100, '船次名稱');
  const rows = Number(body.rows);
  requireValue(Number.isInteger(rows) && rows >= 1 && rows <= 30, 400, '座位排數須為 1–30。');
  requireValue(Array.isArray(body.seats) && body.seats.length <= 60, 400, '座位資料格式或數量有誤。');
  const positions = new Set();
  const roster = new Set();
  const warnings = [];
  const seats = [];
  const memberMap = new Map(members.map(member => [member.id, member]));
  for (const input of body.seats) {
    requireValue(input && typeof input === 'object', 400, '座位資料格式有誤。');
    const row = Number(input.row);
    const side = input.side;
    const key = side + row;
    requireValue(['L', 'R'].includes(side) && Number.isInteger(row) && row >= 1 && row <= rows, 400, '有座位落在有效排數以外。');
    requireValue(!positions.has(key), 400, '重複座位 ' + key + '。');
    positions.add(key);
    const name = shortText(input.name, key + ' 姓名');
    const memberId = shortText(input.memberId, key + ' 隊員識別');
    const weight = decimalWeight(input.weight, key);
    const preference = preferenceOf(input.preference, key);
    const notes = shortText(input.notes, key + ' 備註', 300);
    if (!name) {
      requireValue(!memberId && weight === null && !preference && !input.other && !notes, 400, key + ' 有資料但缺少隊員名稱。');
      continue;
    }
    const matches = members.filter(member => memberAliases(member).includes(normalizeName(name)));
    requireValue(!memberId || memberMap.has(memberId), 400, key + ' 指定的隊員主檔不存在。');
    if (!memberId && matches.length > 1) warnings.push(key + '「' + name + '」有多個隊員主檔，請確認關聯。');
    const linked = memberId || (matches.length === 1 ? matches[0].id : '');
    const paddler = linked ? 'member:' + linked : 'name:' + normalizeName(name);
    requireValue(!roster.has(paddler), 400, '同一艘船重複安排「' + name + '」。');
    roster.add(paddler);
    if ((preference === 'L' && side === 'R') || (preference === 'R' && side === 'L') ||
      (preference === 'L>R' && side === 'R') || (preference === 'R>L' && side === 'L')) warnings.push(key + '「' + name + '」與槳側偏好不同。');
    seats.push({ side, row, name, nameKey: normalizeName(name), memberId: linked || null, paddler, weight, preference, other: input.other === true, notes });
  }
  return { details: { name, rows, kind: shortText(body.kind, '船型'), training: shortText(body.training, '訓練'),
    coach: shortText(body.coach, '教練'), warmup: shortText(body.warmup, '熱身'), helm: shortText(body.helm, '舵手'),
    helmWeight: decimalWeight(body.helmWeight, '舵手'), helmPreference: preferenceOf(body.helmPreference, '舵手'),
    notes: shortText(body.notes, '船次備註', 1200) }, seats, warnings };
}

async function setting(db, key) {
  return (await sql(db, 'SELECT value FROM site_settings WHERE key=?', key).first())?.value;
}

function withBoatWeights(boat) {
  return { ...boat, helmWeight:boat.helmWeight ?? null, helmPreference:boat.helmPreference ?? '',
    weights:weightSummary(boat.seats, boat.helmWeight) };
}

function parseBoat(row) {
  return withBoatWeights({ id: row.id, practiceId: row.practice_id, version: row.version, snapshotId: row.snapshot_id,
    ...JSON.parse(row.details), seats:JSON.parse(row.seats) });
}

function readPublication(data) {
  const snapshot = JSON.parse(data);
  return { ...snapshot, boat:withBoatWeights(snapshot.boat) };
}

