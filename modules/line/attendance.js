// LINE 群組點名：「阿水未到」「阿水請假」「阿水到了」「阿水已到」或「阿水遞補」（也可以說補位）。寫入只經過 markAttendance()，與網站使用相同的驗證、版本與稽核。
// 必須同時符合：群組由超管啟用、發話者的 LINE 已連結網站帳號、帳號有效且具 training 或為超管。每則訊息都重新查詢。
// 回覆只含被點名者的編號、暱稱與結果，不列名單、原因或其他資料。
const lineGroupKey = 'line.attendance_group:';
const lineGroupMetaKey = 'line.group:';
const lineAttendanceUndoWords = ['取消遞補','撤銷遞補','取消補位','撤銷補位'];
const lineAttendanceWords = { 未到: 'no_show', 請假: 'excused', 到了: 'present', 已到: 'present', 遞補: 'present', 補位: 'present' };
const lineSubstituteWords = ['遞補', '補位'];
const lineAttendanceLabels = { no_show: '未到', excused: '請假', present: '已到', pending: '預設有到', not_expected: '不需出席' };
const lineAttendancePattern = /^#?(\S(?:.*?\S)?)\s*(取消遞補|撤銷遞補|取消補位|撤銷補位|未到|請假|到了|已到|遞補|補位)$/;

const lineGroupId = event => event.source?.type === 'group' && typeof event.source.groupId === 'string' && event.source.groupId.length <= 64 ? event.source.groupId : null;
const lineGroupEnabled = async (db, groupId) => Boolean(await sql(db, 'SELECT 1 AS found FROM site_settings WHERE key=?', lineGroupKey + groupId).first());
// 稽核只留群組識別的末六碼。
const lineGroupLabel = groupId => '…' + groupId.slice(-6);

// LINE 群組管理：只保存群組本身的最小資料，不讀取或保存成員名單、聊天內容。
const lineGroupMeta = async (db, groupId) => {
  const row = await sql(db, 'SELECT value FROM site_settings WHERE key=?', lineGroupMetaKey + groupId).first();
  return row ? JSON.parse(row.value) : null;
};
const lineEventTime = event => {
  const date = new Date(event.timestamp);
  return typeof event.timestamp === 'number' && Number.isFinite(date.getTime()) ? date.toISOString() : null;
};

// 加入/離群狀態以 LINE 事件時間為序，不讓較舊的訊息覆蓋較新的狀態。
// 同一時間的離群優先；不保存事件的歷史明細。
function lineGroupStateWrite(db, groupId, prior, state, at, explicitJoin = false) {
  const next = {
    name: prior?.name ?? null, state, firstSeenAt: prior?.firstSeenAt ?? at, membershipAt: at,
    joinedAt: state === 'joined' ? (explicitJoin ? at : prior?.state === 'joined' ? prior.joinedAt : null) : prior?.joinedAt ?? null,
    leftAt: state === 'left' ? at : null, nameCheckedAt: state === 'joined' ? null : prior?.nameCheckedAt ?? null
  };
  const before = "json_extract(site_settings.value,'$.membershipAt')";
  const after = "json_extract(excluded.value,'$.membershipAt')";
  const tie = state === 'left' ? " OR (" + before + "=" + after + " AND json_extract(site_settings.value,'$.state')<>'left')" : '';
  return sql(db, 'INSERT INTO site_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE ' + before + '<' + after + tie,
    lineGroupMetaKey + groupId, JSON.stringify(next));
}

// 名稱不用每次都查，入群或首次發現時查，之後有訊息才最多每日更新一次。
// 先記嘗試時間，避免併發/LINE API 暫時失敗造成大量呼叫。
async function lineGroupRefreshName(env, groupId) {
  const db = env.DB, now = timestamp(), cutoff = new Date(Date.parse(now) - 24 * 3600000).toISOString();
  const key = lineGroupMetaKey + groupId;
  const reserved = await sql(db, "UPDATE site_settings SET value=json_set(value,'$.nameCheckedAt',?) WHERE key=? AND json_extract(value,'$.state')='joined' AND (json_extract(value,'$.nameCheckedAt') IS NULL OR json_extract(value,'$.nameCheckedAt')<=?)", now, key, cutoff).run();
  if (!reserved.meta.changes) return;
  try {
    const response = await fetch('https://api.line.me/v2/bot/group/' + encodeURIComponent(groupId) + '/summary', {
      headers: { Authorization: 'Bearer ' + env.LINE_CHANNEL_ACCESS_TOKEN }, signal: AbortSignal.timeout(3000)
    });
    if (!response.ok) return;
    const data = await response.json();
    const name = typeof data.groupName === 'string' ? data.groupName.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 100) : '';
    if (data.groupId !== groupId || !name) return;
    await sql(db, "UPDATE site_settings SET value=json_set(value,'$.name',?) WHERE key=? AND json_extract(value,'$.state')='joined' AND json_extract(value,'$.nameCheckedAt')=?", name, key, now).run();
  } catch { /* 群名取得失敗不影響 Bot 回覆，下一日再嘗試。 */ }
}

async function lineGroupObserve(env, event) {
  const groupId = lineGroupId(event);
  if (!groupId || !['join', 'message', 'memberJoined', 'memberLeft'].includes(event.type)) return;
  if (event.deliveryContext?.isRedelivery && event.type !== 'join') return;
  const at = lineEventTime(event) ?? (event.deliveryContext?.isRedelivery ? null : timestamp());
  if (!at) return;
  const prior = await lineGroupMeta(env.DB, groupId);
  if (prior && (at < prior.membershipAt || prior.state === 'left' && at === prior.membershipAt)) return;
  if (!prior || prior.state !== 'joined' || event.type === 'join' && at > prior.membershipAt) {
    await lineGroupStateWrite(env.DB, groupId, prior, 'joined', at, event.type === 'join').run();
    await background(env, lineGroupRefreshName(env, groupId));
  } else if (!prior.nameCheckedAt || Date.parse(prior.nameCheckedAt) <= Date.parse(timestamp()) - 24 * 3600000) {
    await background(env, lineGroupRefreshName(env, groupId));
  }
}

// 舊版有點名設定但尚未收到新事件的群組列為 unknown，不假稱仍在群內。
async function lineGroupRegistry(db) {
  const { results } = await sql(db, 'SELECT key,value FROM site_settings WHERE key GLOB ? OR key GLOB ?', lineGroupMetaKey + '*', lineGroupKey + '*').all();
  const groups = new Map();
  for (const row of results) if (row.key.startsWith(lineGroupMetaKey)) {
    const id = row.key.slice(lineGroupMetaKey.length);
    groups.set(id, { id, ...JSON.parse(row.value), enabledAt: null });
  }
  for (const row of results) if (row.key.startsWith(lineGroupKey)) {
    const id = row.key.slice(lineGroupKey.length);
    const info = groups.get(id) ?? { id, state: 'unknown', name: null, firstSeenAt: null, membershipAt: null, joinedAt: null, leftAt: null };
    groups.set(id, { ...info, enabledAt: row.value });
  }
  return [...groups.values()].sort((a,b) => Number(Boolean(b.enabledAt))-Number(Boolean(a.enabledAt)) || (b.membershipAt ?? '').localeCompare(a.membershipAt ?? '') || a.id.localeCompare(b.id));
}

const linePointAccess = account => Boolean(account?.active && !account.must_change && can(account, 'training'));
const linePointAdmin = account => Boolean(account?.active && !account.must_change && account.role === 'super');

// 群組內的發話者。只供點名與群組設定使用。
async function lineOperator(env, event) {
  if (!event.source?.userId) return null;
  const account = await sql(env.DB, 'SELECT ' + accountAccessFields + ' FROM account_line_logins l JOIN accounts a ON a.id=l.account_id WHERE l.line_sub=?', event.source.userId).first();
  return account?.active && !account.must_change ? account : null;
}

const lineAttendanceDenied = '點名只限具有「訓練管理」權限的幹部（含超管），須有啟用中、無待改密碼要求且已綁定 LINE 的網站帳號。請到網站確認 LINE 綁定及權限，不用另外向歐噴槳綁定。這次沒有登記。隊員首頁：' + lineSite('/home');
const lineAttendanceUsage = '操作者須有「訓練管理」權限（含超管），且使用已綁定 LINE 的有效網站帳號（無待改密碼要求），不需要另外向歐噴槳綁定。被點名的隊員不必綁定 LINE 或加入該群組。\n\n點名方式（只登記例外，正常到場不用傳）：\n・阿水未到\n・阿水請假\n・阿水到了、阿水已到（更正未到或請假）\n・阿水遞補（沒填參加、臨時來補位，算有出席）\n・阿水取消遞補（誤加的臨時出席）\n多人可傳「阿水、小海未到」，或每行一個指令。\n同名時改用隊員編號，例如：#12 未到\n收到「已登記」、「已更正」、「已撤銷」或「已確認」即確認該狀態。沒收到回覆不代表未寫入，請先到網站核對；尚未有後續更正時可再傳相同指令確認。名單與完成當日紀錄請到網站：' + lineSite('/central?admin=training');

// 只認完整指令。逗號／頓號可將多人用同一狀態，換行或分號可混合不同狀態。
// 有未完成的片段就不當成點名指令，避免一般群聊誤觸發。
function lineAttendanceParse(text) {
  const commands = [];
  for (const line of text.split(/[\n;]+/).map(value=>value.trim()).filter(Boolean)) {
    const pending = [];
    for (const part of line.split(/[,、]/).map(value=>value.trim())) {
      if (!part || part.length > 110) return null;
      const match = lineAttendancePattern.exec(part);
      if (!match) { pending.push(part); continue; }
      const word = match[2], target = part.slice(0,-word.length).trim();
      for (const name of [...pending,target]) commands.push({name,word,status:lineAttendanceWords[word],substitute:lineSubstituteWords.includes(word),undo:lineAttendanceUndoWords.includes(word)});
      pending.length = 0;
    }
    if (pending.length) return null;
  }
  return commands.length ? commands : null;
}

// 以唯一暱稱或隊員編號找人；純數字同時比對編號與暱稱，加 # 只看編號。不比對真實姓名。
function lineAttendanceTargets(members, text) {
  const target = text.replace(/^#/, '').replace(/號$/, '');
  const serial = /^\d{1,6}$/.test(target) ? Number(target) : null;
  const nickname = text.startsWith('#') ? null : normalizeName(text);
  return members.filter(member => member.serial_no === serial || nickname && normalizeName(member.nickname) === nickname);
}

function lineAttendanceError(error, members, label = '') {
  // 整批寫入衝突的錯誤可能引用另一位隊員，只保留暱稱或編號。
  let message = error.message;
  for (const member of members) message = message.replaceAll(memberLabel(member),lineMemberLabel(member));
  return (label ? label + '：' : '') + '沒有登記。' + message.replace('請重新整理後再登記','請再傳一次').replace('請重新整理後再試','請再傳一次');
}

function lineAttendanceResult(command, result) {
  const label = lineMemberLabel(command.member);
  const day = '（' + dateLabel(result.practice_date) + '）';
  if (command.undo && result.undone) return result.changed ?
    (result.finalized ? '已更正：' : '已撤銷：') + label + '　' + (result.finalized ? '取消遞補，改為不需出席' : '取消遞補，已移出臨時名單') + day :
    '已確認：' + label + ' 沒有待撤銷的遞補，沒有變更。' + day;
  if (result.existingStatus) {
    const existing = lineAttendanceLabels[result.existingStatus];
    const guidance = ['no_show','excused'].includes(result.existingStatus) ? '若實際到場，請用「已到」更正。' :
      result.existingStatus === 'not_expected' ? '如需重新登記，請到網站確認。' : '不用重複遞補。';
    return '已確認：' + label + ' 已經在今天的名單上，狀態為「' + existing + '」，沒有變更。' + day + guidance;
  }
  if (result.pending) return '已確認：' + label + ' 沒有未到或請假的登記，預設有到，不用更正。' + day;
  if (!result.changed) return '已確認：' + label + ' 已經是「' + lineAttendanceLabels[command.status] + '」，沒有變更。' + day;
  return (result.finalized ? '已更正：' : '已登記：') + label + '　' + (command.substitute ? '遞補，算有出席' : lineAttendanceLabels[command.status]) + day + (result.finalized ? '\n當日紀錄先前已完成，這次會留下更正紀錄。' : '');
}

async function lineAttendance(env, event, commands) {
  if (linePrivate(event)) return lineText('點名只能在超級管理員啟用的群組使用；也可以到網站登記：' + lineSite('/central?admin=training'));
  const db = env.DB, groupId = lineGroupId(event);
  if (!groupId || !await lineGroupEnabled(db, groupId)) return null;
  const account = await lineOperator(env,event);
  const { results:members } = await sql(db,'SELECT id,serial_no,name,nickname FROM dispatch_members').all();
  const resolved = commands.map(command=>({...command,targets:lineAttendanceTargets(members,command.name)}));
  if (!can(account,'training')) return resolved.some(command=>command.targets.length) ? lineText(lineAttendanceDenied) : null;
  if (commands.length > 100) return lineText('一次最多 100 位（與網站相同）。本次沒有登記，請分成幾批再傳。');
  const single = commands.length === 1;
  const occurrences = new Map();
  for (const row of resolved) if (row.targets.length===1) occurrences.set(row.targets[0].id,(occurrences.get(row.targets[0].id)??0)+1);
  const accepted = [];
  for (const row of resolved) {
    if (!row.targets.length) {
      if (single && row.status==='present' && !row.substitute) return null;
      row.message = '找不到這位隊員，沒有登記。請確認暱稱，或改用隊員編號，例如：#12 ' + row.word;
    } else if (row.targets.length>1) row.message = '有不只一位符合，沒有登記。請改用隊員編號，例如：#12 ' + row.word;
    else {
      row.member = row.targets[0];
      if (occurrences.get(row.member.id)>1) row.message = lineMemberLabel(row.member) + '：同一批有重複指令，沒有登記；請只保留一個狀態。';
      else accepted.push(row);
    }
    if (row.message) row.failed = true;
  }
  if (accepted.length) {
    await rateLimit(db,[['line-attendance:'+account.id,120]]);
    try {
      const results = await markAttendanceBatch(db,account,{date:taipeiToday(timestamp()),lineGroupId:groupId,items:accepted.map(row=>({memberId:row.member.id,status:row.status,substitute:row.substitute,undo:row.undo}))});
      for (const [i,result] of results.entries()) {
        const row=accepted[i];
        row.failed=Boolean(result.error); row.changed=result.changed;
        row.message=result.error ? lineAttendanceError(result.error,members,single ? '' : lineMemberLabel(row.member)) : lineAttendanceResult(row,result);
      }
    } catch (error) {
      if (!(error instanceof RequestError)) throw error;
      for (const row of accepted) { row.failed=true; row.message=lineAttendanceError(error,members,single ? '' : lineMemberLabel(row.member)); }
    }
  }
  if (single) return lineText(resolved[0].message);
  const changed=resolved.filter(row=>row.changed).length, failed=resolved.filter(row=>row.failed).length;
  const lines=['批次點名：已變更 '+changed+' 位｜已確認 '+(resolved.length-changed-failed)+' 位｜未登記 '+failed+' 筆',
    ...resolved.map(row=>((row.member ? '' : row.name+'：')+row.message).replace(/\n/g,' ').slice(0,225))];
  // LINE 每則文字最多 5000 字，一次最多 5 則；每筆最多 225 字，100 筆也能完整回報。
  const replies=[]; let page='';
  for (const line of lines) { if (page && page.length+line.length+1>4800) { replies.push(...lineText(page));page=''; } page+=(page?'\n':'')+line; }
  if (page) replies.push(...lineText(page));
  return replies;
}

// ---- 群組設定：LINE 指令及 MCP 共用寫入、驗權、稽核 ----
async function lineGroupToggle(db, account, groupId, enabled, { via = 'line', requireJoined = false } = {}) {
  requireValue(account?.role === 'super', 403, '只有超級管理員可以設定點名群組。');
  const key = lineGroupKey + groupId, metaKey = lineGroupMetaKey + groupId;
  if (enabled && requireJoined) requireValue((await lineGroupMeta(db, groupId))?.state === 'joined', 409, '尚未確認歐噴槳在這個群組內，請先讓群組收到 LINE 事件再啟用。');
  if (enabled === await lineGroupEnabled(db, groupId)) return { changed:false, enabled };
  // LINE 已驗簽的當前群組可啟用；MCP 只能啟用已有入群證據的群組。交易內再次驗證，避免剛離群就啟用。
  const groupGuard = requireJoined ?
    "EXISTS (SELECT 1 FROM site_settings WHERE key=? AND json_extract(value,'$.state')='joined')" :
    "NOT EXISTS (SELECT 1 FROM site_settings WHERE key=? AND json_extract(value,'$.state')='left')";
  const write = enabled ?
    sql(db, 'INSERT OR IGNORE INTO site_settings(key,value) SELECT ?,? WHERE ' + actorGuard + ' AND ' + groupGuard, key, timestamp(), ...actorBindings(account), metaKey) :
    sql(db, 'DELETE FROM site_settings WHERE key=? AND ' + actorGuard, key, ...actorBindings(account));
  const [saved] = await db.batch([write, auditDetail(db, account, enabled ? 'line.attendance_enabled' : 'line.attendance_disabled', lineGroupLabel(groupId), { via })]);
  requireValue(saved.meta.changes === 1, 409, '設定或權限剛被更新，請重新查詢後再試。');
  return { changed:true, enabled };
}

async function lineGroupDisableAll(db, account, via = 'line') {
  requireValue(account?.role === 'super', 403, '只有超級管理員可以設定點名群組。');
  const [removed] = await db.batch([
    sql(db, 'DELETE FROM site_settings WHERE key GLOB ? AND ' + actorGuard, lineGroupKey + '*', ...actorBindings(account)),
    sql(db, "INSERT INTO audit_log(actor,occurred_at,action,target,detail) SELECT ?,?,'line.attendance_disabled','全部群組',? WHERE changes()>0", account.username, timestamp(), JSON.stringify({ via }))
  ]);
  return removed.meta.changes;
}

// LINE 設定指令在群組內操作；私訊可一次停用全部。
async function lineAttendanceSetting(env, event, command) {
  const db = env.DB;
  const account = await lineOperator(env, event);
  const all = command === '停用全部點名';
  const groupId = lineGroupId(event);
  if (all !== linePrivate(event) || !all && !groupId) return lineText(all ? '「停用全部點名」請在私人聊天使用。' : '「' + command + '」請在要設定的群組內使用。');
  if (account?.role !== 'super') return lineText('只有超級管理員可以設定點名群組。');
  if (all) {
    const count = await lineGroupDisableAll(db, account);
    return lineText(count ? '已停用 ' + count + ' 個群組的點名。' : '目前沒有啟用點名的群組。');
  }
  const enabled = command === '啟用點名';
  const result = await lineGroupToggle(db, account, groupId, enabled);
  if (enabled) return lineText(result.changed ? '已啟用這個群組的點名。\n\n' + lineAttendanceUsage : '這個群組已經啟用點名。');
  return lineText(result.changed ? '已停用這個群組的點名。' : '這個群組沒有啟用點名。');
}
const lineGroupCount = async db => (await sql(db, 'SELECT count(*) AS n FROM site_settings WHERE key GLOB ?', lineGroupKey + '*').first()).n;

// Bot 離開群組即關閉點名；以最新入離群事件為準（MCP 可能在離群事件送達前啟用）。
async function lineAttendanceLeave(db, event) {
  const groupId = lineGroupId(event);
  const leftAt = lineEventTime(event);
  if (!groupId || !leftAt) return;
  const prior = await lineGroupMeta(db, groupId);
  await db.batch([
    lineGroupStateWrite(db, groupId, prior, 'left', leftAt),
    sql(db, "DELETE FROM site_settings WHERE key=? AND EXISTS (SELECT 1 FROM site_settings WHERE key=? AND json_extract(value,'$.state')='left' AND json_extract(value,'$.membershipAt')=?)",
      lineGroupKey + groupId, lineGroupMetaKey + groupId, leftAt),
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

// LINE 與 MCP 共用：這是全隊當日出席，不是群組的成員名單或獨立出席資料。
async function lineAttendanceSummary(db, date = taipeiToday(timestamp())) {
  const found = await sql(db, 'SELECT id FROM practice_days WHERE practice_date=?', date).first();
  if (!found) return { date, state:'no_practice', counts:null };
  const day = await attendanceDay(db, found.id);
  const state = attendanceState(day, date);
  if (state === 'cancelled') return { date, state, counts:null };
  const { list } = await attendanceList(db, day);
  return { date, state, counts:attendanceCounts(list.values()) };
}

// 「點名狀態」只提供群組設定及當日出席總數，不列出個人資料或理由。
// 私訊超管可看已知群組，訓練幹部只看自己的資格。
async function lineAttendanceStatus(env, event) {
  const account = await lineOperator(env, event);
  if (linePrivate(event)) {
    if (!linePointAccess(account)) return lineText('你的 LINE 目前沒有點名操作權限。' + lineAttendanceDenied.replace('這次沒有登記。', ''));
    if (!linePointAdmin(account)) return lineText('LINE 點名操作：有權限。請於已啟用的群組傳「點名狀態」查看全隊當日出席總數，或傳「點名說明」查看用法。');
    const groups = await lineGroupRegistry(env.DB);
    const count = state => groups.filter(group => group.state === state).length;
    const enabled = groups.filter(group => group.enabledAt).length;
    const rows = groups.slice(0, 25).map(group => '・' + (group.name ?? '未取得群名') + '（' + lineGroupLabel(group.id) + '）｜' +
      ({ joined:'已知在群', left:'已離群', unknown:'尚未確認' }[group.state]) + '｜' + (group.enabledAt ? '點名啟用' : '點名停用'));
    return lineText(['LINE 群組狀態（超管）', '已知在群：' + count('joined') + ' 個；已離群：' + count('left') + ' 個；尚未確認：' + count('unknown') + ' 個。',
      '目前啟用點名：' + enabled + ' 個。', ...rows, ...(groups.length > rows.length ? ['另有 ' + (groups.length - rows.length) + ' 個已知群組。'] : []),
      '這是已收到事件的群組及舊啟用設定，不保證涵蓋所有既有群組。'].join('\n'));
  }
  const groupId = lineGroupId(event);
  if (!groupId || !linePointAccess(account)) return null;
  if (!await lineGroupEnabled(env.DB, groupId)) return lineText('這個群組尚未啟用點名。只有超級管理員可以啟用。');
  const { date, state, counts:c } = await lineAttendanceSummary(env.DB);
  const title = '這個群組已啟用點名。\n' + dateLabel(date);
  if (state === 'no_practice') return lineText(title + '：沒有練習日。');
  if (state === 'cancelled') return lineText(title + '：練習已取消。');
  return lineText([title + ' 全隊出席紀錄（' + (state === 'finalized' ? '已完成' : '尚未完成') + '）',
    '應到：' + c.expected + ' 人｜已到：' + c.present + ' 人｜預設有到：' + c.pending + ' 人',
    '未到：' + c.no_show + ' 人｜請假：' + c.excused + ' 人｜臨時出席：' + c.extra + ' 人｜不需出席：' + c.not_expected + ' 人',
    '預設有到不代表已完成確認。詳細名單與更正請到網站：' + lineSite('/central?admin=training')].join('\n'));
}

// 點名與設定指令的入口。undefined 代表不是這類指令，交給其他指令處理；null 代表不回覆。
async function lineAttendanceCommand(env, event, text) {
  const setting = ['啟用點名', '停用點名', '停用全部點名'].includes(text);
  const mark = !setting && lineAttendanceParse(text);
  if (text === '點名說明') return lineAttendanceHelp(env, event);
  if (text === '點名狀態') return lineAttendanceStatus(env, event);
  if (!setting && !mark) return undefined;
  // LINE 逾時重送的舊訊息可能晚於後來的更正，因此重送一律不寫入；沒收到回覆的人會再傳一次。
  if (event.deliveryContext?.isRedelivery) return null;
  return setting ? lineAttendanceSetting(env, event, text) : lineAttendance(env, event, mark);
}
