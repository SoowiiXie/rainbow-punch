// 給財務與個人行事曆使用的唯讀介面；用法與範例見同目錄 README.md。內部函式，沒有對外 API，由呼叫的模組自行驗權。

// 報名異動，依 id 由舊到新。after 為上次處理到的 id；同一個 id 內容永不改變，可安全重複讀取。
// source 為 link 的是既有賽事名單匯入，不是新的報名。
// 預設只回傳報名狀態的變化；採買改數量（前後都是 joined）要帶 orderChanges 才會列出，並多附 change_type 與 items_json，不可當成重新報名。
async function activityRegistrationChanges(db, { after = 0, limit = 200, activityId = null, orderChanges = false } = {}) {
  const { results } = await sql(db, 'SELECT h.id,h.activity_id,a.kind AS activity_kind,a.title AS activity_title,a.status AS activity_status,a.version AS activity_version,a.cancelled_at AS activity_cancelled_at,' +
    'h.member_id,h.registration_version,h.previous_status,h.next_status,h.fee_option_name,h.fee_amount,h.changed_at,h.source' + (orderChanges ? ',h.change_type,h.items_json' : '') + ' FROM activity_registration_changes h JOIN activities a ON a.id=h.activity_id ' +
    'WHERE h.id>? AND ' + (orderChanges ? '' : "h.change_type='status' AND ") + '(? IS NULL OR h.activity_id=?) ORDER BY h.id LIMIT ?', after, activityId, activityId, limit).all();
  return results;
}

// 活動目前的報名狀態，用來核對或重算。整場取消不會改變個人報名狀態，須另看活動的 status 與 cancelled_at。
async function activityRegistrationState(db, activityId) {
  const activity = await sql(db, 'SELECT id,kind,title,status,version,cancelled_at,start_date FROM activities WHERE id=?', activityId).first();
  if (!activity) return null;
  const { results } = await sql(db, 'SELECT member_id,status,version,fee_option_id,fee_option_name,fee_amount,responded_at,updated_at FROM activity_registrations WHERE activity_id=? ORDER BY member_id', activityId).all();
  return { activity, registrations: results };
}

// 個人行事曆：本人已參加、且日期與範圍重疊的活動與賽事（含已取消）。沒有日期的不列；未連結活動的舊賽事沒有日期，也不列。
const activityEvent = (activity, now) => ({ key: 'activity:' + activity.id, source: activity.kind === 'race' ? 'race' : 'activity', date: activity.start_date, endDate: activity.end_date ?? activity.start_date,
  startsAt: activity.start_time, endsAt: activity.end_time, allDay: !activity.start_time, timePending: false, title: activity.title, location: activity.venue, status: activity.status,
  canEdit: activityWindow(activity, 'joined', now).can_decline, detailUrl: '/activities?id=' + activity.id });
async function memberActivityEvents(db, memberId, from, to) {
  const now = timestamp();
  const { results } = await sql(db, 'SELECT ' + activityColumns + activityFrom + "JOIN activity_registrations g ON g.activity_id=a.id AND g.member_id=? AND g.status='joined' " +
    "WHERE a.status<>'draft' AND a.start_date<=? AND COALESCE(a.end_date,a.start_date)>=? ORDER BY a.start_date,a.start_time", memberId, to, from).all();
  return results.map(activity => activityEvent(activity, now));
}
