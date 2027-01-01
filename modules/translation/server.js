// 公告與活動的動態翻譯：來源與權限、儲存、執行、讀取。規則見同目錄 README.md。
// 原文永遠是唯一正式來源；讀取時只有「送翻時的原文與目前完全相同」的譯文才會附上，其餘一律顯示原文。
const translationLanguages = i18nLanguages.slice(1).map(language => language.code).filter(code => translationNames[code]);
const translationAttempts = 3;
const translationLease = 15 * 60 * 1000; // 大於最長內容逐段翻譯所需的時間
const translationRetry = 10 * 60 * 1000;
const translationDailyNeurons = 8000; // 每天自己的上限，低於免費額度 10,000，保留餘裕
const translationUsageKey = 'translation.usage';

// 可翻譯的內容。只列出的欄位會送出；要新增類型時在這裡加一列，並在資料表加對應的外鍵欄位。
const translationTypes = {
  notice: { column: 'notice_id', table: 'notices', title: 'title', body: 'body',
    async load(db, account, id) {
      requirePermission(account, 'administration');
      const row = await sql(db, 'SELECT title,body FROM notices WHERE id=?', id).first();
      requireValue(row, 404, msg('notices.notice_not_found'));
      return row;
    } },
  activity: { column: 'activity_id', table: 'activities', title: 'title', body: 'description',
    async load(db, account, id) {
      const activity = await activityRow(db, id);
      await requireActivityAccess(db, account, activity);
      return { title: activity.title, body: activity.description };
    } },
};

// 明顯的個資不送出：證號、電話、Email、九位以上連續數字（帳號等）。其餘由幹部勾選確認。
function translationPrivate(text) {
  const plain = text.normalize('NFKC').replace(/https?:\/\/\S+/g, ' ');
  return /(?<![A-Za-z0-9])[A-Za-z][1289A-Da-d]\d{8}(?!\d)/.test(plain) || /(?<!\d)09\d{2}[- ]?\d{3}[- ]?\d{3}(?!\d)/.test(plain) || /(?<!\d)\(?0\d{1,2}\)?[- ]?\d{3,4}[- ]?\d{4}(?!\d)/.test(plain) ||
    /\+\d{1,3}[- ]?\d[\d -]{6,}/.test(plain) || /\d{9,}/.test(plain) || /[\w.+-]+@[\w-]+\.\w+/.test(plain);
}

const translationRows = (db, spec, id) => sql(db, 'SELECT id,language,title,body,origin,needs_review,status,error,version,updated_at,source_title,source_body FROM content_translations WHERE ' + spec.column + '=?', id).all();
async function translationState(db, type, id, source) {
  const { results } = await translationRows(db, translationTypes[type], id);
  return { type, id, source, translations: translationLanguages.map(language => {
    const row = results.find(item => item.language === language);
    const { name } = i18nLanguages.find(item => item.code === language);
    if (!row) return { language, name, status: 'none', version: 0 };
    const current = row.source_title === source.title && row.source_body === source.body;
    const { title, body, origin, status, error, version, updated_at } = row;
    // outdated：原文已修改，隊員看到的是原文；舊譯文只給幹部參考。
    return { language, name, status: current ? status : 'outdated', title, body, origin, needs_review: Boolean(row.needs_review), error, version, updated_at };
  }) };
}

// 建立或重設待翻譯。同一份原文已有譯文或正在處理時略過；regenerate 才會重做，重做成功前仍顯示原譯文。
async function requestTranslations(db, account, type, id, source, languages, regenerate) {
  const spec = translationTypes[type];
  const now = timestamp();
  const same = 'content_translations.source_title=excluded.source_title AND content_translations.source_body=excluded.source_body';
  const [written] = await db.batch([
    sql(db, 'INSERT INTO content_translations (' + spec.column + ',language,source_title,source_body,status,next_attempt_at,requested_by,created_at,updated_at) ' +
      "SELECT s.id,e.value,s." + spec.title + ',s.' + spec.body + ",'pending',?,?,?,? FROM " + spec.table + ' s, json_each(?) e WHERE s.id=? AND s.' + spec.title + '=? AND s.' + spec.body + '=? AND ' + actorGuard +
      ' ON CONFLICT(' + spec.column + ',language) DO UPDATE SET title=CASE WHEN ' + same + ' THEN content_translations.title END,body=CASE WHEN ' + same + ' THEN content_translations.body END,' +
      "source_title=excluded.source_title,source_body=excluded.source_body,status='pending',error=NULL,attempts=0,next_attempt_at=excluded.next_attempt_at,requested_by=excluded.requested_by,updated_at=excluded.updated_at,version=content_translations.version+1 " +
      'WHERE NOT (' + same + ") OR content_translations.status='failed' OR (? AND content_translations.status='done')",
      now, account.id, now, now, JSON.stringify(languages), id, source.title, source.body, ...actorBindings(account), Number(regenerate)),
    sql(db, "INSERT INTO audit_log(actor,occurred_at,action,target,detail) SELECT ?,?,'translation.requested',?,? WHERE changes()>0", account.username, now, id, JSON.stringify({ type, languages, regenerate })),
  ]);
  return written.meta.changes;
}

// 所有原文寫入入口共用：預設翻譯，明確 false 才跳過。先持久化工作，再背景執行；未修改內容不重翻。
async function autoTranslateContent(env, account, type, id, source, preference, changed = true) {
  if (preference === false) return 'skipped';
  if (!changed && preference !== true) return 'unchanged';
  if (translationPrivate(source.title + '\n' + source.body)) return 'private';
  if (!env?.AI) return 'unavailable';
  try {
    const queued = await requestTranslations(env.DB, account, type, id, source, translationLanguages, false);
    if (!queued) return 'unchanged';
    await background(env, runTranslations(env, { type, id }));
    return 'queued';
  } catch (error) {
    console.error('Automatic translation queue failed', error?.name);
    return 'failed';
  }
}

const translationDay = () => timestamp().slice(0, 10); // 額度依 UTC 日期重置
async function translationUsed(db) {
  const row = await sql(db, 'SELECT value FROM site_settings WHERE key=?', translationUsageKey).first();
  const usage = row ? JSON.parse(row.value) : null;
  return usage?.day === translationDay() ? usage.neurons : 0;
}
const addTranslationUsage = (db, neurons) => sql(db, "INSERT INTO site_settings(key,value) VALUES (?1,json_object('day',?2,'neurons',?3)) ON CONFLICT(key) DO UPDATE SET value=json_object('day',?2,'neurons',?3+CASE WHEN json_extract(value,'$.day')=?2 THEN json_extract(value,'$.neurons') ELSE 0 END)",
  translationUsageKey, translationDay(), neurons);

async function translateRow(env, row) {
  const db = env.DB;
  const started = Date.now();
  // 先占用：次數加一、下次時間往後推。別的請求或排程同時拿到同一列時只有一個會成功。
  const claim = await sql(db, "UPDATE content_translations SET attempts=attempts+1,next_attempt_at=?,version=version+1 WHERE id=? AND version=? AND status='pending' AND next_attempt_at<=?",
    new Date(started + translationLease).toISOString(), row.id, row.version, new Date(started).toISOString()).run();
  if (claim.meta.changes !== 1) return;
  const version = row.version + 1;
  const attempts = row.attempts + 1;
  let usage = 0;
  try {
    if (await translationUsed(db) >= translationDailyNeurons) throw new TranslationError('quota');
    const result = await translateText(env, { title: row.source_title, body: row.source_body }, row.language);
    usage = result.usage;
    await sql(db, "UPDATE content_translations SET title=?,body=?,origin='ai',needs_review=?,status='done',error=NULL,next_attempt_at=NULL,updated_at=?,version=version+1 WHERE id=? AND version=?",
      result.title, result.body, Number(result.needs_review), timestamp(), row.id, version).run();
  } catch (error) {
    if (!(error instanceof TranslationError)) throw error;
    usage = error.usage;
    // 結果不合格不自動重試；額度用完等隔天重置；暫時失敗稍後再試。最多三次。
    const tomorrow = new Date(Math.floor(started / 86400000) * 86400000 + 86400000 + 5 * 60 * 1000).toISOString();
    const next = error.kind === 'output' || attempts >= translationAttempts ? null : error.kind === 'quota' ? tomorrow : new Date(started + translationRetry).toISOString();
    await sql(db, 'UPDATE content_translations SET status=?,error=?,next_attempt_at=?,updated_at=?,version=version+1 WHERE id=? AND version=?', next ? 'pending' : 'failed', error.kind, next, timestamp(), row.id, version).run();
  }
  if (usage) await addTranslationUsage(db, usage).run();
}

// 執行到期的翻譯。由幹部送出後的請求與每 15 分鐘的排程呼叫；瀏覽器關掉或中斷時由排程接手。
async function runTranslations(env, { type, id, limit = 4 } = {}) {
  if (!env.AI) return;
  const db = env.DB;
  const spec = type && translationTypes[type];
  const { results } = await sql(db, "SELECT id,language,source_title,source_body,attempts,version FROM content_translations WHERE status='pending' AND next_attempt_at<=? AND (" + Object.values(translationTypes).map(item => 'EXISTS (SELECT 1 FROM ' + item.table + ' s WHERE s.id=content_translations.' + item.column + ' AND s.' + item.title + '=source_title AND s.' + item.body + '=source_body)').join(' OR ') + ')'  + (spec ? ' AND ' + spec.column + '=?' : '') + ' ORDER BY next_attempt_at,id LIMIT ?',
    timestamp(), ...(spec ? [id] : []), limit).all();
  const expired = results.filter(row => row.attempts >= translationAttempts); // 每次都在執行途中中斷，不再重試
  if (expired.length) await sql(db, "UPDATE content_translations SET status='failed',error='busy',next_attempt_at=NULL,version=version+1 WHERE status='pending' AND attempts>=? AND id IN (SELECT value FROM json_each(?))", translationAttempts, JSON.stringify(expired.map(row => row.id))).run();
  const settled = await Promise.allSettled(results.filter(row => row.attempts < translationAttempts).map(row => translateRow(env, row)));
  for (const { reason } of settled) if (reason) console.error('Translation failed', reason.name, reason.message);
}

// /api/admin/translations/:type/:id
// GET 狀態與譯文；POST 產生（confirmed 為確認沒有個資）；PUT 修正單一語言；DELETE 移除單一語言，改回顯示原文。
async function translationApi(request, env, path, method, account) {
  const db = env.DB;
  const match = path.match(/^\/api\/admin\/translations\/(notice|activity)\/([a-f0-9-]{36})$/);
  requireValue(match, 404, msg('common.feature_wasnt_found'));
  const [, type, id] = match;
  const spec = translationTypes[type];
  const source = await spec.load(db, account, id);
  if (method === 'GET') return json(await translationState(db, type, id, source));
  requireValue(['POST', 'PUT', 'DELETE'].includes(method), 405, msg('common.action_isnt_available_here'));
  const body = await bodyOf(request, 40000);
  if (method === 'POST') {
    const languages = body.languages ?? translationLanguages;
    requireValue(body.confirmed === true, 400, msg('translation.confirm_no_personal_data'));
    requireValue(Array.isArray(languages) && languages.length && languages.every(code => translationLanguages.includes(code)) && (body.regenerate === undefined || typeof body.regenerate === 'boolean'), 400, msg('translation.choose_language'));
    requireValue(!translationPrivate(source.title + '\n' + source.body), 400, msg('translation.looks_like_personal_data'));
    requireValue(env.AI, 503, msg('translation.service_not_set_up'));
    await rateLimit(db, [['translate:' + account.id, 20]]);
    await requestTranslations(db, account, type, id, source, [...new Set(languages)], Boolean(body.regenerate));
    // 這個請求會等翻譯完成；原文早已儲存，關掉頁面也不影響。
    await runTranslations(env, { type, id });
    return json(await translationState(db, type, id, source));
  }
  const { language, version } = body;
  requireValue(translationLanguages.includes(language) && Number.isInteger(version), 400, msg('translation.choose_language'));
  const now = timestamp();
  const audited = action => sql(db, 'INSERT INTO audit_log(actor,occurred_at,action,target,detail) SELECT ?,?,?,?,? WHERE changes()=1', account.username, now, action, id, JSON.stringify({ type, language }));
  let results;
  if (method === 'DELETE') results = await db.batch([sql(db, 'DELETE FROM content_translations WHERE ' + spec.column + '=? AND language=? AND version=? AND ' + actorGuard, id, language, version, ...actorBindings(account)), audited('translation.removed')]);
  else {
    const title = requiredText(body.title, 400, msg('translation.translated_title'));
    const text = source.body ? requiredText(body.body, 12000, msg('translation.translated_text')) : '';
    // 開著編輯畫面時原文或譯文被改過就不寫入，避免把舊譯文標成最新。
    requireValue(body.source?.title === source.title && body.source?.body === source.body, 409, msg('translation.changed_refresh'));
    results = await db.batch([
      sql(db, 'INSERT INTO content_translations (' + spec.column + ',language,source_title,source_body,title,body,origin,status,requested_by,created_at,updated_at) SELECT s.id,?,s.' + spec.title + ',s.' + spec.body + ",?,?,'staff','done',?,?,? FROM " + spec.table + ' s WHERE s.id=? AND s.' + spec.title + '=? AND s.' + spec.body + '=? AND ' + actorGuard +
        ' AND COALESCE((SELECT version FROM content_translations WHERE ' + spec.column + '=? AND language=?),0)=? ON CONFLICT(' + spec.column + ",language) DO UPDATE SET source_title=excluded.source_title,source_body=excluded.source_body,title=excluded.title,body=excluded.body,origin='staff',needs_review=0,status='done',error=NULL,next_attempt_at=NULL,updated_at=excluded.updated_at,version=content_translations.version+1",
        language, title, text, account.id, now, now, id, source.title, source.body, ...actorBindings(account), id, language, version),
      audited('translation.edited'),
    ]);
  }
  requireValue(results[0].meta.changes === 1, 409, msg('translation.changed_refresh'));
  return json(await translationState(db, type, id, source));
}

// 讀取：把目前語言的有效譯文附在 translation，原本欄位完全不變。rows 必須是已經過可見範圍篩選的內容。
// 只給網站畫面使用；LINE Bot、MCP、匯出與通知維持原文。讀取失敗時照常顯示原文。
async function withTranslations(db, type, rows, language) {
  if (!rows?.length || !translationLanguages.includes(language)) return rows;
  const spec = translationTypes[type];
  try {
    const { results } = await sql(db, 'SELECT t.' + spec.column + ' AS id,t.title,t.body,t.origin FROM content_translations t JOIN ' + spec.table + ' s ON s.id=t.' + spec.column +
      ' WHERE t.language=? AND t.title IS NOT NULL AND t.source_title=s.' + spec.title + ' AND t.source_body=s.' + spec.body + ' AND t.' + spec.column + ' IN (SELECT value FROM json_each(?))', language, JSON.stringify(rows.map(row => row.id))).all();
    const found = new Map(results.map(({ id, ...translation }) => [id, translation]));
    return found.size ? rows.map(row => found.has(row.id) ? { ...row, translation: found.get(row.id) } : row) : rows;
  } catch (error) { console.error('Translation read failed', error?.name, error?.message); return rows; }
}
