// 共用排程通知：Cron Trigger 每 15 分鐘呼叫 runScheduledNotices()。排程只判斷時間與收件人，寫入、去重、WebSocket 與推播都由 notify() 處理。
//
// 新增來源：在負責的模組寫 async (db, window) => 事件清單，加進 scheduledNotices；範例見同目錄 README.md。
//   window：{ now, after }。只回傳「到期時間在 after 之後、now 以前」的事件，用 scheduleDue(到期時間, window) 判斷。
//   事件：{ due, accounts 或 members, type, title, body, url, key, summary }，summary 為超管執行摘要（名稱、練習日期或採買類別），不傳給 notify()。
//   key 必須固定（業務識別＋到期時間），不可用目前時間：到期後的補償期間內每次都會再掃到同一事件，靠 key 避免重複。
//   每次都讀最新業務資料；已取消、已截止、幹部選擇不通知的，來源自行排除。
const scheduledNotices = [trainingScheduledNotices, activityScheduledNotices];

const scheduleEveryMinutes = 15; // 與 wrangler.jsonc 的 crons 一致
const scheduleCatchUpHours = 3;  // 排程中斷後最多補這麼久以內的事件，更早的不補發
const scheduleRecipientLimit = 300; // 一次執行最多新增的通知數；其餘留到下一次，避免超過免費方案的單次上限
const scheduleHeartbeatMinutes = 60; // 沒有事件時，最多每小時記一次「正常執行」

const scheduleKey = 'schedule.notifications';
const scheduleRunKey = 'schedule.last_run';
// off 停用（預設）；test 只通知按下啟用的超管本人，用來驗收；on 正式通知。since 為切換到目前模式的時間，之前到期的事件一律不發。
const scheduleModes = ['off', 'test', 'on'];
const defaultSchedule = Object.freeze({ mode: 'off', since: null, test_account: null, version: 0 });

const hoursFrom = (iso, hours) => new Date(Date.parse(iso) + hours * 3600000).toISOString();
const scheduleDue = (due, { now, after }) => due > after && due <= now;

// 截止提醒：截止前 24 小時一次。開放時間（或允許通知的時間）比提醒時間還晚時，開放當下的通知已經足夠，不再另外提醒。
const reminderLeadHours = 24;
const reminderDue = closes => hoursFrom(closes, -reminderLeadHours);
const reminderApplies = (closes, opens, from) => reminderDue(closes) > from && (!opens || reminderDue(closes) > opens);

async function scheduleState(db) {
  const { results } = await sql(db, 'SELECT key,value FROM site_settings WHERE key IN (?,?)', scheduleKey, scheduleRunKey).all();
  const stored = Object.fromEntries(results.map(row => [row.key, JSON.parse(row.value)]));
  return { setting: stored[scheduleKey] ?? defaultSchedule, lastRun: stored[scheduleRunKey] ?? null };
}

async function runScheduledNotices(env) {
  const db = env.DB;
  const { setting, lastRun } = await scheduleState(db);
  if (!['test', 'on'].includes(setting.mode)) return;
  const now = timestamp();
  const oldest = hoursFrom(now, -scheduleCatchUpHours);
  const window = { now, after: setting.since > oldest ? setting.since : oldest };
  const sources = await Promise.allSettled(scheduledNotices.map(source => source(db, window)));
  for (const { reason } of sources) if (reason) console.error('Schedule source failed', reason.name, reason.message);
  const events = sources.flatMap(source => source.value ?? []).filter(event => scheduleDue(event.due, window)).sort((a, b) => a.due.localeCompare(b.due));
  const sent = [];
  let total = 0;
  for (const { due, summary, ...event } of events) {
    const expected = (event.accounts ?? event.members).length;
    if (!expected) continue;
    if (total && total + expected > scheduleRecipientLimit) { console.log('Schedule deferred to next run'); break; }
    const count = await notify(env, setting.mode === 'on' ? event : { ...event, members: undefined, accounts: [setting.test_account], title: '測試：' + event.title, body: '（測試，正式啟用時會通知 ' + expected + ' 人）' + event.body, key: 'schedule.test:' + event.key });
    if (count) { total += count; sent.push({ type: event.type, count, ...(summary ? { summary } : {}), ...(setting.mode === 'test' ? { test_expected: expected } : {}) }); }
  }
  await recordScheduleRun(db, lastRun, now, sent, sources.filter(source => source.reason).length);
}

// 執行摘要只留事件名稱、日期、類型、實際新增筆數及測試預估人數，不留收件人或通知內文。每次執行的完整紀錄在 Cloudflare 的 Cron 記錄。
async function recordScheduleRun(db, last, now, sent, failed) {
  if (!sent.length && !failed && last && last.checked_at > hoursFrom(now, -scheduleHeartbeatMinutes / 60)) return;
  const value = { checked_at: now, sent: sent.length ? { at: now, items: sent } : last?.sent ?? null, failed: failed ? { at: now, sources: failed } : last?.failed ?? null };
  await sql(db, 'INSERT INTO site_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', scheduleRunKey, JSON.stringify(value)).run();
}

// GET／PUT /api/admin/schedule：只限超管。每次切換都重設 since，停用期間到期的事件不會在重新啟用後補發。
async function scheduleApi(request, db, method, account) {
  requireValue(account.role === 'super', 403, msg('notifications.only_super_admins_can_set_automatic'));
  if (method !== 'GET') {
    requireValue(method === 'PUT', 405, msg('common.action_isnt_available_here'));
    const body = await bodyOf(request);
    requireValue(scheduleModes.includes(body.mode) && Number.isInteger(body.version), 400, msg('notifications.choose_mode_for_automatic_notifications'));
    const next = { mode: body.mode, since: timestamp(), test_account: body.mode === 'test' ? account.id : null, version: body.version + 1 };
    await commitChange(db, sql(db, "INSERT INTO site_settings(key,value) SELECT ?,? WHERE (?=0 OR EXISTS (SELECT 1 FROM site_settings WHERE key=?)) AND " + actorGuard +
      " ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE json_extract(site_settings.value,'$.version')=?", scheduleKey, JSON.stringify(next), body.version, scheduleKey, ...actorBindings(account), body.version),
    account, ['schedule.updated'], { off: '停用', test: '測試', on: '正式啟用' }[body.mode], msg('notifications.settings_have_been_updated_refresh'));
  }
  const { setting: { mode, since, version }, lastRun } = await scheduleState(db);
  return json({ mode, since, version, last_run: lastRun, every_minutes: scheduleEveryMinutes, reminder_hours: reminderLeadHours });
}
