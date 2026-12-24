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
  const name = requiredText(body.name, 100, msg('dispatch.boat_name'));
  const rows = Number(body.rows);
  requireValue(Number.isInteger(rows) && rows >= 1 && rows <= 30, 400, msg('dispatch.rows_must_between_1_30'));
  requireValue(Array.isArray(body.seats) && body.seats.length <= 60, 400, msg('dispatch.invalid_seat_data_number_seats'));
  const positions = new Set();
  const roster = new Set();
  const warnings = [];
  const seats = [];
  const memberMap = new Map(members.map(member => [member.id, member]));
  const unlinked = [];
  // 回傳 [顯示名稱, 隊員 id 或 null]。已對應且填的是主檔真名時，改以暱稱顯示。
  const identity = (rawName, rawId, slot, label) => {
    const id = shortText(rawId, msg('dispatch.label_member_id', { label }));
    const member = memberMap.get(id);
    requireValue(!id || member, 400, msg('dispatch.member_record_chosen_for_label_doesnt', { label }));
    const name = rawName || (member && ['coach', 'helm'].includes(slot) ? member.nickname || member.name : '');
    if (!member) {
      const candidates = name ? linkCandidates(name, members) : [];
      if (name && (candidates.length || !['coach', 'helm'].includes(slot))) unlinked.push({ slot, name, candidates });
      return [name, null];
    }
    requireValue(member.active || keep.has(id), 400, msg('dispatch.label_member_label_inactive_cant_newly_seated', { label, member_label: memberLabel(member) }));
    if (name && !memberAliases(member).includes(normalizeName(name))) warnings.push(msg('dispatch.label_name_doesnt_match_linked_member', { label, name, member: memberLabel(member) }));
    return [name && member.nickname && normalizeName(name) === normalizeName(member.name) ? member.nickname : name, id];
  };
  for (const input of body.seats) {
    requireValue(input && typeof input === 'object', 400, msg('dispatch.invalid_seat_data'));
    const row = Number(input.row);
    const side = input.side;
    const key = side + row;
    requireValue(['L', 'R'].includes(side) && Number.isInteger(row) && row >= 1 && row <= rows, 400, msg('dispatch.some_seats_outside_available_rows'));
    requireValue(!positions.has(key), 400, msg('dispatch.seat_key_repeated', { key }));
    positions.add(key);
    const [name, memberId] = identity(shortText(input.name, msg('dispatch.key_name', { key })), input.memberId, key, key);
    const weight = decimalWeight(input.weight, key);
    const preference = preferenceOf(input.preference, key);
    const notes = shortText(input.notes, msg('dispatch.key_notes', { key }), 300);
    if (!name) {
      requireValue(!memberId && weight === null && !preference && !input.other && !notes, 400, msg('dispatch.key_has_data_but_no_member', { key }));
      continue;
    }
    const paddler = memberId ? 'member:' + memberId : 'name:' + normalizeName(name);
    requireValue(!roster.has(paddler), 400, msg('dispatch.name_seated_twice_in_same_boat', { name }));
    roster.add(paddler);
    if ((preference === 'L' && side === 'R') || (preference === 'R' && side === 'L') ||
      (preference === 'L>R' && side === 'R') || (preference === 'R>L' && side === 'L')) warnings.push(msg('dispatch.key_name_isnt_on_their_preferred', { key, name }));
    seats.push({ side, row, name, nameKey: normalizeName(name), memberId, paddler, weight, preference, other: input.other === true, notes });
  }
  const [coach, coachId] = identity(shortText(body.coach, msg('common.coach')), body.coachId, 'coach', msg('common.coach'));
  const [helm, helmId] = identity(shortText(body.helm, msg('common.steerer')), body.helmId, 'helm', msg('common.steerer'));
  requireValue(!helmId || !roster.has('member:' + helmId), 400, msg('dispatch.helm_both_steerer_paddler', { helm }));
  const clock = (value, label) => { const time = shortText(value, label); requireValue(!time || timeOk(time), 400, msg('dispatch.time_label_invalid', { label })); return time; };
  const gatherAt = clock(body.gatherAt, msg('dispatch.gather_time')), warmupAt = clock(body.warmupAt, msg('dispatch.warm_up_time'));
  requireValue(!gatherAt || !warmupAt || gatherAt <= warmupAt, 400, msg('dispatch.warm_up_before_gathering'));
  if (unlinked.length) warnings.push(msg('dispatch.count_person_isnt_matched_member_record', { count: unlinked.length, names: [...unlinked.slice(0, 5).map(item => item.name), ...(unlinked.length > 5 ? ['…'] : [])] }));
  return { details: { name, rows, kind: shortText(body.kind, msg('dispatch.boat_type')), training: shortText(body.training, msg('dispatch.training')),
    coach, coachId, gatherAt, warmupAt, warmup: shortText(body.warmup, msg('dispatch.warm_up_lead')), helm, helmId,
    helmWeight: decimalWeight(body.helmWeight, msg('common.steerer')), helmPreference: preferenceOf(body.helmPreference, msg('common.steerer')),
    notes: shortText(body.notes, msg('dispatch.boat_notes'), 1200) }, seats, warnings, unlinked };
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
const clashText = ({ person, boat, starts, ends }) => msg('dispatch.person_already_in_boat_at_overlapping', { person, boat, time: starts + '–' + ends });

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

