// 登入後的本人賽事與補件。
const ownMissing = (fields, files) => [...fields.filter(field => !field.value && field.profile_source && raceNeeds(field.field_id)).map(field => field.label), ...requiredRaceFiles.filter(kind => !files.includes(kind)).map(kind => raceFileLabels[kind])];
const memberRaceFiles = async (db, memberId) => (await sql(db, "SELECT kind FROM member_race_attachments WHERE member_id=? AND status='active'", memberId).all()).results.map(row => row.kind);
// 本人的資料齊全程度，供活動報名頁顯示；報名時另由 requireRaceReady() 把關。
// 活動回應只有欄位代號與名稱，不夾帶個資；報名頁要核對的內容由畫面另向本人的 /api/me 取得。
async function memberRaceState(db, memberId, raceId) {
  const [row, files, submitted] = await Promise.all([sql(db, 'SELECT ' + raceProfileColumns + ' FROM dispatch_members m LEFT JOIN member_profiles p ON p.member_id=m.id WHERE m.id=?', memberId).first(), memberRaceFiles(db, memberId),
    sql(db, "SELECT 1 FROM race_entries WHERE race_id=? AND member_id=? AND processing_status='confirmed'", raceId, memberId).first()]);
  const { fields } = entryFieldState(row, { groups_json: '[]' });
  return { submitted: Boolean(submitted), ready: [...fields.filter(field => field.profile_source && field.value && raceNeeds(field.field_id)).map(field => ({ id: field.field_id, label: field.label })), ...requiredRaceFiles.filter(kind => files.includes(kind)).map(kind => ({ id: kind, label: raceFileLabels[kind] }))], missing: submitted ? [] : ownMissing(fields, files) };
}

// 已送件的賽事不再檢查缺件：資料可能已依本人選擇清除。
// 已取消的活動不再列出，也不再提醒補件；名單仍保留在賽務後台。
async function ownRaces(db, memberId) {
  const { results } = await sql(db, 'SELECT ' + raceEntryColumns + ',r.name AS race_name,r.groups_json FROM race_entries e JOIN race_events r ON r.id=e.race_id ' +
    "JOIN dispatch_members m ON m.id=e.member_id LEFT JOIN member_profiles p ON p.member_id=e.member_id WHERE e.member_id=? AND r.status='draft' AND NOT EXISTS (SELECT 1 FROM activities a WHERE a.id=r.activity_id AND a.status='cancelled') ORDER BY r.created_at DESC,r.id", memberId).all();
  const files = results.length ? await memberRaceFiles(db, memberId) : [];
  return results.map(entry => ({ race_id: entry.race_id, race_name: entry.race_name, group_name: entry.group_name, submitted: raceSubmitted(entry), missing: raceSubmitted(entry) ? [] : ownMissing(entryFieldState(entry, entry).fields, files) }));
}

async function raceReminder(db, memberId) {
  const races = (await ownRaces(db, memberId)).filter(race => race.missing.length);
  return races.length ? { key: 'races', title: msg('races.race_details_complete_count_race', { count: races.length }),
    items: races.map(race => msg('races.race_missing_fields', { race: race.race_name, fields: race.missing })), action: { label: msg('races.add_details'), url: '/race-entry' } } : null;
}

// GET /api/me/races 一律依登入帳號的 member_id。
async function ownRacesApi(db, account) {
  return json({ races: await ownRaces(db, requireMemberId(account)) });
}
