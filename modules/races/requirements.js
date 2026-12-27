// 參賽必要資料與待送件判斷，全部入口共用這一份（賽務維護）。
// 每項：欄位代號（同 fixedRaceFields）、資料庫欄位。JS 的缺件清單與寫入當下的 SQL 條件都由此產生，不會各算各的。
const raceDataColumns = { name: 'm.name', nationality: 'p.nationality', sex: 'p.sex', birthday: 'p.birthday', contact: 'p.contact',
  emergency_name: 'p.emergency_contact_name', emergency_phone: 'p.emergency_contact_phone', national_id: 'p.national_id', address: 'p.address' };
const raceFileKinds = ['athlete', 'id_front', 'id_back'];
const raceFileLabels = { athlete: msg('common.race_photo'), id_front: msg('common.id_front'), id_back: msg('common.id_back') };
const raceNeeds = id => raceCollects[id] !== false;
const requiredRaceFiles = raceFileKinds.filter(raceNeeds);

// 資料齊全的隊員 id；放進寫入條件，確認「寫入當下」仍然齊全。
const raceReadyMembers = '(SELECT m.id FROM dispatch_members m JOIN member_profiles p ON p.member_id=m.id WHERE ' +
  Object.entries(raceDataColumns).filter(([id]) => raceNeeds(id)).map(([, column]) => 'COALESCE(' + column + ",'')<>''").join(' AND ') +
  requiredRaceFiles.map(kind => " AND EXISTS (SELECT 1 FROM member_race_attachments x WHERE x.member_id=m.id AND x.status='active' AND x.kind='" + kind + "')").join('') + ')';

// 報名有效但還沒向主辦單位送件的名單；已取消的活動不算。
const pendingRaceEntries = "race_entries e JOIN race_events r ON r.id=e.race_id WHERE e.processing_status='pending' AND r.status='draft' " +
  "AND NOT EXISTS (SELECT 1 FROM activities a WHERE a.id=r.activity_id AND a.status='cancelled')";
const hasPendingRace = member => 'EXISTS (SELECT 1 FROM ' + pendingRaceEntries + ' AND e.member_id=' + member + ')';
const pendingRaces = async (db, memberId) => (await sql(db, 'SELECT r.id AS race_id,r.name,r.activity_id FROM ' + pendingRaceEntries + ' AND e.member_id=? ORDER BY r.created_at,r.id', memberId).all()).results;

// 還有賽事等著用這些資料時不可清空。寫入條件另外加上 NOT hasPendingRace()，避免同時報名。
async function requireNoPendingRace(db, memberId) {
  const races = (await pendingRaces(db, memberId)).map(race => race.name);
  requireValue(!races.length, 409, msg('members.still_needed_by_races', { races }));
}

// 指定隊員中資料還沒填齊的人與缺哪些欄位，不含內容。
async function raceMissing(db, memberIds) {
  const { results } = await sql(db, 'SELECT m.id AS member_id,' + raceProfileColumns + ',' + requiredRaceFiles.map(kind => "EXISTS (SELECT 1 FROM member_race_attachments x WHERE x.member_id=m.id AND x.status='active' AND x.kind='" + kind + "') AS file_" + kind).join(',') +
    ' FROM dispatch_members m LEFT JOIN member_profiles p ON p.member_id=m.id WHERE m.id IN (SELECT value FROM json_each(?)) AND m.id NOT IN ' + raceReadyMembers, JSON.stringify(memberIds)).all();
  return results.map(row => ({ row, missing: ownMissing(entryFieldState(row, { groups_json: '[]' }).fields, requiredRaceFiles.filter(kind => row['file_' + kind])) }));
}

// 加入名單前確認資料齊全。self 為本人報名，否則列出是哪幾位。
async function requireRaceReady(db, memberIds, { self = false } = {}) {
  const results = memberIds.length ? await raceMissing(db, memberIds) : [];
  if (!results.length) return;
  throw new RequestError(400, self ? msg('activities.before_registering_for_race_complete_missing', { missing: results[0].missing })
    : msg('races.members_details_incomplete', { members: results.slice(0, 20).map(({ row, missing }) => msg('races.member_lacks_fields', { member: row.member_nickname || row.member_name, fields: missing })) }));
}
