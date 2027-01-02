// LINE 群組點名：「阿水未到」「阿水請假」「阿水到了」「阿水已到」或「阿水遞補」（也可以說補位）。寫入只經過 markAttendance()，與網站使用相同的驗證、版本與稽核。
// 必須同時符合：群組由超管啟用、發話者的 LINE 已連結網站帳號、帳號有效且具 training 或為超管。每則訊息都重新查詢。
// 回覆只含被點名者的編號、暱稱與結果，不列名單、原因或其他資料。
const lineGroupKey = 'line.attendance_group:';
const lineAttendanceWords = { 未到: 'no_show', 請假: 'excused', 到了: 'present', 已到: 'present', 遞補: 'present', 補位: 'present' };
const lineSubstituteWords = ['遞補', '補位'];
const lineAttendanceLabels = { no_show: '未到', excused: '請假', present: '已到', pending: '預設有到', not_expected: '不需出席' };
const lineAttendancePattern = /^#?(\S(?:.*\S)?)\s*(未到|請假|到了|已到|遞補|補位)$/;

const lineGroupId = event => event.source?.type === 'group' && typeof event.source.groupId === 'string' && event.source.groupId.length <= 64 ? event.source.groupId : null;
const lineGroupEnabled = async (db, groupId) => Boolean(await sql(db, 'SELECT 1 AS found FROM site_settings WHERE key=?', lineGroupKey + groupId).first());
// 稽核只留群組識別的末六碼。
const lineGroupLabel = groupId => '…' + groupId.slice(-6);

// 群組內的發話者。只供點名與群組設定使用。
async function lineOperator(env, event) {
  if (!event.source?.userId) return null;
  const account = await sql(env.DB, 'SELECT ' + accountAccessFields + ' FROM account_line_logins l JOIN accounts a ON a.id=l.account_id WHERE l.line_sub=?', event.source.userId).first();
  return account?.active && !account.must_change ? account : null;
}

const lineAttendanceDenied = '點名只限具有「訓練管理」權限的幹部（含超管），須有啟用中、無待改密碼要求且已綁定 LINE 的網站帳號。請到網站確認 LINE 綁定及權限，不用另外向歐噴槳綁定。這次沒有登記。隊員首頁：' + lineSite('/home');
const lineAttendanceUsage = '操作者須有「訓練管理」權限（含超管），且使用已綁定 LINE 的有效網站帳號（無待改密碼要求），不需要另外向歐噴槳綁定。被點名的隊員不必綁定 LINE 或加入該群組。\n\n點名方式（只登記例外，正常到場不用傳）：\n・阿水未到\n・阿水請假\n・阿水到了、阿水已到（更正未到或請假）\n・阿水遞補（沒填參加、臨時來補位，算有出席）\n同名時改用隊員編號，例如：#12 未到\n收到「已登記」、「已更正」或「已確認」即確認該狀態。沒收到回覆不代表未寫入，請先到網站核對；尚未有後續更正時可再傳相同指令確認。名單與完成當日紀錄請到網站：' + lineSite('/central?admin=training');

// 以唯一暱稱或隊員編號找人；純數字同時比對編號與暱稱，加 # 只看編號。不比對真實姓名。
async function lineAttendanceTargets(db, text) {
  const target = text.replace(/^#/, '').replace(/號$/, '');
  const serial = /^\d{1,6}$/.test(target) ? Number(target) : null;
  const nickname = text.startsWith('#') ? null : normalizeName(text);
  const { results } = await sql(db, 'SELECT id,serial_no,name,nickname FROM dispatch_members').all();
  return results.filter(member => member.serial_no === serial || nickname && normalizeName(member.nickname) === nickname);
}

async function lineAttendance(env, event, text) {
  const match = lineAttendancePattern.exec(text);
  if (!match) return null;
  if (linePrivate(event)) return lineText('點名只能在超級管理員啟用的群組使用；也可以到網站登記：' + lineSite('/central?admin=training'));
  const db = env.DB;
  const groupId = lineGroupId(event);
  if (!groupId || !await lineGroupEnabled(db, groupId)) return null;
  const status = lineAttendanceWords[match[2]];
  const substitute = lineSubstituteWords.includes(match[2]);
  const [account, targets] = [await lineOperator(env, event), await lineAttendanceTargets(db, text.slice(0, -match[2].length).trim())];
  // 沒有權限時只在確實像點名（對得上隊員）時提醒，避免打斷「我請假」這類聊天。
  if (!can(account, 'training')) return targets.length ? lineText(lineAttendanceDenied) : null;
  if (!targets.length) return status === 'present' && !substitute ? null : lineText('找不到這位隊員，沒有登記。請確認暱稱，或改用隊員編號，例如：#12 ' + match[2]);
  if (targets.length > 1) return lineText('有不只一位符合，沒有登記。請改用隊員編號，例如：#12 ' + match[2]);
  const [member] = targets;
  const label = lineMemberLabel(member);
  await rateLimit(db, [['line-attendance:' + account.id, 120]]);
  try {
    const result = await markAttendance(db, account, { date: taipeiToday(timestamp()), memberId: member.id, status, substitute });
    const day = '（' + dateLabel(result.practice_date) + '）';
    if (result.existingStatus) {
      const existing = lineAttendanceLabels[result.existingStatus];
      const guidance = ['no_show', 'excused'].includes(result.existingStatus) ? '若實際到場，請用「已到」更正。' :
        result.existingStatus === 'not_expected' ? '如需重新登記，請到網站確認。' : '不用重複遞補。';
      return lineText('已確認：' + label + ' 已經在今天的名單上，狀態為「' + existing + '」，沒有變更。' + day + guidance);
    }
    if (result.pending) return lineText('已確認：' + label + ' 沒有未到或請假的登記，預設有到，不用更正。' + day);
    if (!result.changed) return lineText('已確認：' + label + ' 已經是「' + lineAttendanceLabels[status] + '」，沒有變更。' + day);
    return lineText((result.finalized ? '已更正：' : '已登記：') + label + '　' + (substitute ? '遞補，算有出席' : lineAttendanceLabels[status]) + day + (result.finalized ? '\n當日紀錄先前已完成，這次會留下更正紀錄。' : ''));
  } catch (error) {
    if (!(error instanceof RequestError)) throw error;
    // 沒有暱稱的隊員在網站訊息中會顯示姓名，群組改用編號。
    return lineText('沒有登記。' + error.message.replaceAll(memberLabel(member), label).replace('請重新整理後再登記', '請再傳一次').replace('請重新整理後再試', '請再傳一次'));
  }
}

// ---- 群組設定 ----
// 「啟用點名」「停用點名」在要設定的群組內由超管傳送；「停用全部點名」在私訊使用，供離開群組後仍能關閉。
// 每個群組一筆 site_settings，沒有資料就是停用。
async function lineAttendanceSetting(env, event, command) {
  const db = env.DB;
  const account = await lineOperator(env, event);
  const all = command === '停用全部點名';
  const groupId = lineGroupId(event);
  if (all !== linePrivate(event) || !all && !groupId) return lineText(all ? '「停用全部點名」請在私人聊天使用。' : '「' + command + '」請在要設定的群組內使用。');
  if (account?.role !== 'super') return lineText('只有超級管理員可以設定點名群組。');
  const save = (query, values, action, target) => commitChange(db, sql(db, query + ' AND ' + actorGuard, ...values, ...actorBindings(account)), account, [action], target, '設定剛被更新，請再傳一次。');
  if (all) {
    const count = await lineGroupCount(db);
    if (!count) return lineText('目前沒有啟用點名的群組。');
    // 一次刪除多筆，稽核只記一筆。
    const [removed] = await db.batch([sql(db, 'DELETE FROM site_settings WHERE key GLOB ? AND ' + actorGuard, lineGroupKey + '*', ...actorBindings(account)),
      sql(db, "INSERT INTO audit_log(actor,occurred_at,action,target) SELECT ?,?,'line.attendance_disabled','全部群組' WHERE changes()>0", account.username, timestamp())]);
    return lineText('已停用 ' + removed.meta.changes + ' 個群組的點名。');
  }
  const enabled = await lineGroupEnabled(db, groupId);
  if (command === '啟用點名') {
    if (enabled) return lineText('這個群組已經啟用點名。');
    await save('INSERT OR IGNORE INTO site_settings(key,value) SELECT ?,? WHERE 1=1', [lineGroupKey + groupId, timestamp()], 'line.attendance_enabled', lineGroupLabel(groupId));
    return lineText('已啟用這個群組的點名。\n\n' + lineAttendanceUsage);
  }
  if (!enabled) return lineText('這個群組沒有啟用點名。');
  await save('DELETE FROM site_settings WHERE key=?', [lineGroupKey + groupId], 'line.attendance_disabled', lineGroupLabel(groupId));
  return lineText('已停用這個群組的點名。');
}
const lineGroupCount = async db => (await sql(db, 'SELECT count(*) AS n FROM site_settings WHERE key GLOB ?', lineGroupKey + '*').first()).n;

// Bot 離開群組即關閉點名；過期的離群事件不得關閉之後重新啟用的設定。
async function lineAttendanceLeave(db, event) {
  const groupId = lineGroupId(event);
  const leftAt = new Date(event.timestamp);
  if (!groupId || typeof event.timestamp !== 'number' || !Number.isFinite(leftAt.getTime())) return;
  await db.batch([
    sql(db, 'DELETE FROM site_settings WHERE key=? AND value<=?', lineGroupKey + groupId, leftAt.toISOString()),
    auditDetail(db, { username: 'system' }, 'line.attendance_disabled', lineGroupLabel(groupId), { via: 'line', reason: 'group_left' }),
  ]);
}

// 「點名說明」：有權限的人看到用法與目前狀態；未啟用的群組只回覆超管。
async function lineAttendanceHelp(env, event) {
  const account = await lineOperator(env, event);
  const boss = account?.role === 'super';
  if (linePrivate(event)) return lineText(!can(account, 'training') ? lineAttendanceDenied.replace('這次沒有登記。', '') : lineAttendanceUsage + (boss ? '\n\n目前啟用 ' + await lineGroupCount(env.DB) + ' 個群組。在群組內傳「啟用點名」「停用點名」設定；私訊傳「停用全部點名」可一次關閉。' : ''));
  const groupId = lineGroupId(event);
  const enabled = groupId && await lineGroupEnabled(env.DB, groupId);
  if (!enabled) return boss && groupId ? lineText('這個群組沒有啟用點名。需要時請傳「啟用點名」。') : null;
  return can(account, 'training') ? lineText('這個群組已啟用點名。\n\n' + lineAttendanceUsage) : null;
}

// 點名與設定指令的入口。undefined 代表不是這類指令，交給其他指令處理；null 代表不回覆。
async function lineAttendanceCommand(env, event, text) {
  const setting = ['啟用點名', '停用點名', '停用全部點名'].includes(text);
  const mark = !setting && lineAttendancePattern.test(text) && text.length <= 110 && !text.includes('\n');
  if (['點名說明', '點名狀態'].includes(text)) return lineAttendanceHelp(env, event);
  if (!setting && !mark) return undefined;
  // LINE 逾時重送的舊訊息可能晚於後來的更正，因此重送一律不寫入；沒收到回覆的人會再傳一次。
  if (event.deliveryContext?.isRedelivery) return null;
  return setting ? lineAttendanceSetting(env, event, text) : lineAttendance(env, event, text);
}
