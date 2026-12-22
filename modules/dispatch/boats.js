function memberAliases(member) {
  return [member.name, member.nickname].filter(Boolean).map(normalizeName);
}

// 姓名只用來提出建議，不會自動對應：同名不代表同一人，須由幹部確認後帶入隊員 id。
const memberLabel = member => '#' + formatSerial(member.serial_no) + ' ' + (member.nickname || member.name);
function linkCandidates(name, members) {
  const key = normalizeName(name);
  return members.filter(member => memberAliases(member).includes(key)).map(member => ({ id: member.id, label: memberLabel(member), active: Boolean(member.active) }));
}

// keep：原本就在這些船上的隊員 id；停用隊員只能保留，不能新排。
function boatData(body, members, keep = new Set()) {
  const name = requiredText(body.name, 100, '船次名稱');
  const rows = Number(body.rows);
  requireValue(Number.isInteger(rows) && rows >= 1 && rows <= 30, 400, '座位排數須為 1–30。');
  requireValue(Array.isArray(body.seats) && body.seats.length <= 60, 400, '座位資料格式或數量有誤。');
  const positions = new Set();
  const roster = new Set();
  const warnings = [];
  const seats = [];
  const memberMap = new Map(members.map(member => [member.id, member]));
  const unlinked = [];
  // 回傳 [顯示名稱, 隊員 id 或 null]。已對應且填的是主檔真名時，改以暱稱顯示。
  const identity = (rawName, rawId, slot, label) => {
    const id = shortText(rawId, label + ' 隊員識別');
    const member = memberMap.get(id);
    requireValue(!id || member, 400, label + ' 指定的隊員主檔不存在。');
    const name = rawName || (member && ['coach', 'helm'].includes(slot) ? member.nickname || member.name : '');
    if (!member) {
      const candidates = name ? linkCandidates(name, members) : [];
      if (name && (candidates.length || !['coach', 'helm'].includes(slot))) unlinked.push({ slot, name, candidates });
      return [name, null];
    }
    requireValue(member.active || keep.has(id), 400, label + '「' + memberLabel(member) + '」已停用，不能新排入船次。');
    if (name && !memberAliases(member).includes(normalizeName(name))) warnings.push(label + '「' + name + '」與對應的隊員 ' + memberLabel(member) + ' 名稱不同，請確認。');
    return [name && member.nickname && normalizeName(name) === normalizeName(member.name) ? member.nickname : name, id];
  };
  for (const input of body.seats) {
    requireValue(input && typeof input === 'object', 400, '座位資料格式有誤。');
    const row = Number(input.row);
    const side = input.side;
    const key = side + row;
    requireValue(['L', 'R'].includes(side) && Number.isInteger(row) && row >= 1 && row <= rows, 400, '有座位落在有效排數以外。');
    requireValue(!positions.has(key), 400, '重複座位 ' + key + '。');
    positions.add(key);
    const [name, memberId] = identity(shortText(input.name, key + ' 姓名'), input.memberId, key, key);
    const weight = decimalWeight(input.weight, key);
    const preference = preferenceOf(input.preference, key);
    const notes = shortText(input.notes, key + ' 備註', 300);
    if (!name) {
      requireValue(!memberId && weight === null && !preference && !input.other && !notes, 400, key + ' 有資料但缺少隊員名稱。');
      continue;
    }
    const paddler = memberId ? 'member:' + memberId : 'name:' + normalizeName(name);
    requireValue(!roster.has(paddler), 400, '同一艘船重複安排「' + name + '」。');
    roster.add(paddler);
    if ((preference === 'L' && side === 'R') || (preference === 'R' && side === 'L') ||
      (preference === 'L>R' && side === 'R') || (preference === 'R>L' && side === 'L')) warnings.push(key + '「' + name + '」與槳側偏好不同。');
    seats.push({ side, row, name, nameKey: normalizeName(name), memberId, paddler, weight, preference, other: input.other === true, notes });
  }
  const [coach, coachId] = identity(shortText(body.coach, '教練'), body.coachId, 'coach', '教練');
  const [helm, helmId] = identity(shortText(body.helm, '舵手'), body.helmId, 'helm', '舵手');
  requireValue(!helmId || !roster.has('member:' + helmId), 400, '「' + helm + '」同時排在舵手與槳手座位。');
  if (unlinked.length) warnings.push(unlinked.length + ' 人尚未對應隊員主檔（' + unlinked.slice(0, 5).map(item => item.name).join('、') + (unlinked.length > 5 ? '…' : '') + '），公布後本人看不到這艘船。');
  return { details: { name, rows, kind: shortText(body.kind, '船型'), training: shortText(body.training, '訓練'),
    coach, coachId, warmup: shortText(body.warmup, '熱身'), helm, helmId,
    helmWeight: decimalWeight(body.helmWeight, '舵手'), helmPreference: preferenceOf(body.helmPreference, '舵手'),
    notes: shortText(body.notes, '船次備註', 1200) }, seats, warnings, unlinked };
}

// ---- 時段重疊 ----
// 船上的人（槳手與舵手）不能同時在兩艘船；教練可同時帶多艘，不列入。
// 雙方都有隊員 id 時只比 id；任一方沒有對應時比姓名。舵手只有文字姓名時不比對，沿用舊資料。
function boatOccupants({ seats, helm, helmId }, { date, starts, ends }) {
  return [...seats.map(({ name, nameKey, memberId }) => ({ name, nameKey: nameKey ?? normalizeName(name), memberId: memberId ?? null, date, starts, ends })),
    ...(helmId ? [{ name: helm, nameKey: null, memberId: helmId, date, starts, ends }] : [])];
}
const samePerson = (a, b) => a.memberId && b.memberId ? a.memberId === b.memberId : Boolean(a.nameKey) && a.nameKey === b.nameKey;
const overlaps = (a, b) => a.date === b.date && a.starts < b.ends && a.ends > b.starts;
const boatClash = (left, right) => left.find(a => right.some(b => overlaps(a, b) && samePerson(a, b)));

// 與 boatClash() 相同的規則，讀取衝突與寫入條件共用；兩者須一起修改。綁定：[boatOccupants 的 JSON, 不比對的船次 id JSON]。
const occupantMatch = (helm, seats) => `(${helm}=json_extract(r.value,'$.memberId') OR EXISTS (SELECT 1 FROM ${seats} s
  WHERE json_extract(s.value,'$.memberId')=json_extract(r.value,'$.memberId') OR ((json_extract(s.value,'$.memberId') IS NULL OR json_extract(r.value,'$.memberId') IS NULL)
    AND json_extract(s.value,'$.nameKey')=json_extract(r.value,'$.nameKey'))))`;
const draftClashSql = `SELECT json_extract(r.value,'$.name') AS person,json_extract(b.details,'$.name') AS boat,p.starts,p.ends FROM json_each(?) r
  JOIN dispatch_practices p ON p.date=json_extract(r.value,'$.date') AND p.starts<json_extract(r.value,'$.ends') AND p.ends>json_extract(r.value,'$.starts')
  JOIN dispatch_boats b ON b.practice_id=p.id AND b.id NOT IN (SELECT value FROM json_each(?)) WHERE ${occupantMatch("json_extract(b.details,'$.helmId')", 'json_each(b.seats)')}`;
const publishedField = path => "json_extract(p.data,'$." + path + "')";
const publishedClashSql = `SELECT json_extract(r.value,'$.owner') AS owner,json_extract(r.value,'$.name') AS person,${publishedField('boat.name')} AS boat,${publishedField('practice.starts')} AS starts,${publishedField('practice.ends')} AS ends FROM json_each(?) r
  JOIN dispatch_boats b ON b.id NOT IN (SELECT value FROM json_each(?)) JOIN dispatch_publications p ON p.id=b.snapshot_id AND p.visible=1
  WHERE ${publishedField('practice.date')}=json_extract(r.value,'$.date') AND ${publishedField('practice.starts')}<json_extract(r.value,'$.ends') AND ${publishedField('practice.ends')}>json_extract(r.value,'$.starts')
    AND ${occupantMatch(publishedField('boat.helmId'), "json_each(p.data,'$.boat.seats')")}`;
const clashText = ({ person, boat, starts, ends }) => '「' + person + '」已在重疊時段的「' + boat + '」（' + starts + '–' + ends + '）';

async function setting(db, key) {
  return (await sql(db, 'SELECT value FROM site_settings WHERE key=?', key).first())?.value;
}

function withBoatWeights(boat) {
  return { ...boat, helmWeight:boat.helmWeight ?? null, helmPreference:boat.helmPreference ?? '',
    weights:weightSummary(boat.seats, boat.helmWeight) };
}

function parseBoat(row) {
  // 舊資料沒有 coachId、helmId，視為尚未對應。
  return withBoatWeights({ coachId: null, helmId: null, id: row.id, practiceId: row.practice_id, version: row.version, snapshotId: row.snapshot_id,
    ...JSON.parse(row.details), seats:JSON.parse(row.seats) });
}

function readPublication(data) {
  const snapshot = JSON.parse(data);
  return { ...snapshot, boat:withBoatWeights(snapshot.boat) };
}

