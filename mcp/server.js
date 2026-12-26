const mcpProtocol = '2026-07-28';

function mcpResult(id, result, status = 200) {
  return json({ jsonrpc: '2.0', id, result }, status);
}

function mcpError(id, code, message, status = 200) {
  return json({ jsonrpc: '2.0', id, error: { code, message } }, status);
}


async function forwardSiteMcp(env, input) {
  const url = new URL(env.RP_MCP_RELAY_URL);
  requireValue(url.protocol === 'https:' && url.pathname === '/_sites/mcp' && !url.username &&
    !url.password && !url.search && !url.hash && env.RP_MCP_RELAY_PRIVATE_KEY,
  503, 'Sites MCP 轉接尚未完成設定。');
  const time = String(Date.now());
  const nonce = crypto.randomUUID().replaceAll('-', '');
  const body = JSON.stringify(input);
  const keyBytes = Uint8Array.from(atob(env.RP_MCP_RELAY_PRIVATE_KEY), char => char.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', keyBytes,
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const signed = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key,
    encoder.encode([url.href, time, nonce, body].join('\n')));
  const proof = [time, nonce, btoa(String.fromCharCode(...new Uint8Array(signed)))].join('.');
  const response = await fetch(url, {
    method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(20000), body,
    headers: { 'Content-Type': 'application/json', 'X-RP-Relay-Proof': proof },
  });
  const payload = await response.json().catch(() => null);
  requireValue(response.ok && payload?.jsonrpc === '2.0' && payload.id === (input.id ?? null) &&
    Array.isArray(payload.result?.content), response.status >= 400 ? response.status : 502,
  typeof payload?.error === 'string' ? payload.error : 'Cloudflare MCP 轉接暫時無法取得有效回覆。');
  return payload.result;
}

async function siteMcp(request, env) {
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { ...privateHeaders, Allow: 'POST' } });
  let input;
  try { input = await bodyOf(request, 350000); }
  catch (error) { return mcpError(null, -32700, error instanceof RequestError ? error.message : '無法解析請求。', error.status ?? 400); }
  const id = input.id ?? null;
  if (input.jsonrpc !== '2.0' || typeof input.method !== 'string' || (id !== null && !['string','number'].includes(typeof id))) {
    return mcpError(null, -32600, '無效的 JSON-RPC 請求。');
  }
  // Sites may fetch protocol and schema metadata when publishing the canonical plugin.
  if (input.method === 'server/discover') return mcpResult(id, { supportedVersions: [mcpProtocol], capabilities: { tools: {} } });
  if (input.method === 'initialize') return mcpResult(id, { protocolVersion: mcpProtocol, capabilities: { tools: {} },
    serverInfo: { name: '彩虹重擊', version: '1.3.0' }, instructions: mcpRules });
  if (input.method === 'notifications/initialized') return new Response(null, { status: 202 });
  if (input.method === 'tools/list') return mcpResult(id, { tools: siteMcpTools });
  if (input.method !== 'tools/call') return mcpError(id, -32601, '不支援此 MCP 方法。');
  const owner = env.RP_MCP_OWNER_EMAIL?.trim().toLowerCase();
  const verified = request.headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
  const platformUser = request.headers.get('oai-authenticated-user-id');
  if (!owner || !platformUser || !verified || !fixedEqual(owner, verified)) {
    return mcpError(id, -32001, '需要彩虹重擊站主的私人外掛授權。', platformUser ? 403 : 401);
  }
  const tool = siteMcpTools.find(item => item.name === input.params?.name);
  if (!tool) return mcpError(id, -32602, '找不到指定工具。');
  try {
    const args = input.params.arguments ?? {};
    validateMcpValue(tool.inputSchema, args);
    if (env.RP_MCP_RELAY_URL) return mcpResult(id, await forwardSiteMcp(env, input));
    const result = await callSiteTool(tool.name, args, env);
    return mcpResult(id, { content: Array.isArray(result?.mcpContent) ? result.mcpContent : [{ type:'text', text:JSON.stringify(result) }] });
  } catch (error) {
    if (!(error instanceof RequestError)) console.error('Site MCP operation failed', tool.name, error.name);
    return mcpResult(id, { isError:true, content:[{ type:'text',
      text:JSON.stringify({ error: error instanceof RequestError ? error.message : '操作暫時無法完成。', status: error.status ?? 500 }) }] });
  }
}

async function mcpResponse(response) {
  const result = await response.json();
  if (!response.ok) throw new RequestError(response.status, result.error ?? '操作失敗。');
  return result;
}

function mcpRequireVersion(record) {
  if (record.id) requireValue(Number.isInteger(record.version), 400, '更新既有資料須提供最新 version。');
}

// actor 預設為 ChatGPT Sites 轉接的站主；通用入口（connect.js）傳入登入的幹部帳號。
async function callSiteTool(name, args, env, actor = siteMcpActor) {
  switch (name) {
    case 'site_query': return siteMcpQuery(env, args);
    case 'content_manage': return siteMcpContent(env, args, actor);
    case 'member_manage':
      args.items.forEach(mcpRequireVersion);
      return mcpResponse(await dispatchWrite(env, 'members/import', args, actor));
    case 'dispatch_manage': return siteMcpDispatch(env, args.items, actor);
    case 'dispatch_import': return siteMcpImport(env, args, actor);
    case 'account_query': return siteMcpAccounts(env.DB, args);
    case 'account_manage': return siteMcpAccountWrite(env.DB, args, actor);
    case 'race_query': return siteMcpRaceQuery(env, args, actor);
    case 'race_manage': return siteMcpRaceManage(env, args, actor);
    case 'fee_query': return siteMcpFeeQuery(env,args, actor);
    case 'fee_manage': return siteMcpFeeManage(env,args, actor);
    case 'site_export': return siteMcpExport(env, args, actor);
  }
}

function mcpDateFilter(args) {
  requireValue(!args.from || dateOk(args.from), 400, '起日格式錯誤。');
  requireValue(!args.to || dateOk(args.to), 400, '迄日格式錯誤。');
  requireValue(!args.from || !args.to || args.from <= args.to, 400, '起日不得晚於迄日。');
}

async function mcpRows(db, source, args, filters, transform) {
  const limit = args.limit ?? 20;
  const offset = args.offset ?? 0;
  const active = filters.filter(([enabled]) => enabled);
  const rows = (await sql(db, source.select + (active.length ? ' WHERE ' + active.map(([, clause]) => clause).join(' AND ') : '') +
    ' ORDER BY ' + source.order + ' LIMIT ? OFFSET ?', ...active.map(([, , value]) => value), limit + 1, offset).all()).results;
  return { items: rows.slice(0, limit).map(transform ?? (value => value)), nextOffset: rows.length > limit ? offset + limit : null };
}

const exactId = (args, column = 'id') => [args.id, column + '=?', args.id];
const searchName = (args, column) => [args.name, 'instr(lower(' + column + '),lower(?))>0', args.name];
const dateFilters = (args, column) => [[args.from, column + '>=?', args.from], [args.to, column + '<=?', args.to]];
const stateFilter = (args, positive, negative, column) => [[args.status === positive || args.status === negative, column + '=?', Number(args.status === positive)]];

async function siteMcpQuery(env, args) {
  const db = env.DB;
  mcpDateFilter(args);
  const section = args.section;
  const allowedStatus = { notices:['visible','hidden'], cameras:['active','inactive'], members:['active','inactive'],
    boats:['published','draft'], lineups:['published','draft'], snapshots:['visible','hidden'] };
  requireValue(!args.status || (allowedStatus[section] ?? []).includes(args.status), 400, '此查詢區段不支援選定的狀態。');
  if (section === 'overview') {
    await seedRiver(db, env.RIVER_INITIAL_CAMERAS);
    const count = await sql(db, 'SELECT (SELECT count(*) FROM notices) AS notices,(SELECT count(*) FROM river_cameras) AS cameras,(SELECT count(*) FROM dispatch_members) AS members,(SELECT count(*) FROM dispatch_practices) AS practices,(SELECT count(*) FROM dispatch_boats) AS boats').first();
    return { site: '彩虹重擊 Rainbow Punch', timeZone: 'Asia/Taipei', count };
  }
  if (section === 'settings') {
    const { results } = await sql(db, "SELECT key,value FROM site_settings WHERE " + businessSettingFilter).all();
    const googleSheetsCredentialPresent = Boolean(env.GOOGLE_SHEETS_SERVICE_ACCOUNT);
    const googleSheetsConfigured = googleSheetsCredentialPresent &&
      results.some(row => row.key === sheetDefaultKey || row.key.startsWith(sheetAlternatePrefix));
    return { ...businessSettings(results), googleSheetsCredentialPresent, googleSheetsConfigured };
  }
  if (section === 'notices') return mcpRows(db, { select:'SELECT ' + noticeFields + ' FROM notices', order:'pinned DESC,publish_date DESC,id' }, args,
    [exactId(args), searchName(args,'title'), ...dateFilters(args,'publish_date'), ...stateFilter(args,'visible','hidden','visible')], row => ({ ...row, visible:Boolean(row.visible), pinned:Boolean(row.pinned) }));
  if (section === 'cameras') {
    await seedRiver(db, env.RIVER_INITIAL_CAMERAS);
    return mcpRows(db, { select:'SELECT id,' + cameraFields + ',version FROM river_cameras', order:'sort_order,id' }, args,
      [exactId(args), searchName(args,"name || ' ' || location || ' ' || source_code"), ...stateFilter(args,'active','inactive','active')], row => ({ ...row, active:Boolean(row.active) }));
  }
  if (section === 'members') return mcpRows(db, { select:'SELECT id,name,nickname,weight,preference,active,notes,version,serial_no,updated_at FROM dispatch_members', order:'active DESC,name,nickname,id' }, args,
    [exactId(args), searchName(args,"name || ' ' || nickname"), ...stateFilter(args,'active','inactive','active')], row => ({ ...row, active:Boolean(row.active) }));
  if (section === 'practices') return mcpRows(db, { select:'SELECT * FROM dispatch_practices', order:'date DESC,starts,id' }, args,
    [exactId(args), searchName(args,'venue'), ...dateFilters(args,'date')]);
  if (section === 'snapshots') {
    const dateField = "json_extract(data,'$.practice.date')";
    return mcpRows(db, { select:'SELECT id,boat_id,created_at,visible,data FROM dispatch_publications', order:'created_at DESC,id' }, args,
      [exactId(args), [args.boatId,'boat_id=?',args.boatId], searchName(args,"json_extract(data,'$.boat.name')"), ...dateFilters(args,dateField),
        ...stateFilter(args,'visible','hidden','visible')], row => ({ ...row, visible:Boolean(row.visible), data:readPublication(row.data) }));
  }
  return mcpRows(db, { select:'SELECT b.*,p.date,p.venue,p.starts,p.ends,p.version AS practice_version,pub.visible AS public_visible FROM dispatch_boats b JOIN dispatch_practices p ON p.id=b.practice_id LEFT JOIN dispatch_publications pub ON pub.id=b.snapshot_id', order:'p.date DESC,p.starts,b.name_key,b.id' },
    args, [exactId(args,'b.id'), [args.practiceId,'b.practice_id=?',args.practiceId], searchName(args,'b.name_key'),
      ...dateFilters(args,'p.date'), ...stateFilter(args,'published','draft','(b.snapshot_id IS NOT NULL)')], row => {
      const { seats, weights, ...boat } = parseBoat(row);
      return { ...boat, practiceVersion:row.practice_version, date:row.date, venue:row.venue, starts:row.starts, ends:row.ends,
        visible:Boolean(row.public_visible), ...(section === 'lineups' ? { seats, weights } : {}) };
    });
}

async function siteMcpContent(env, args, actor) {
  const { kind, action, id, version, expectedUpdatedAt } = args;
  // audience 是已移除的競選主題欄位；Sites 轉接站同步前仍可能帶入，一律忽略。
  const { audience, ...fields } = args.fields ?? {};
  const db = env.DB;
  requireValue(action === 'create' ? !id : id, 400, '新增不帶 id，修改或刪除須提供 id。');
  if (kind === 'notice') {
    requireValue(action === 'create' || expectedUpdatedAt, 400, '修改或刪除前請查詢公告 updated_at。');
    const allowed = ['title','body','category','publish_date','link_url','link_label','pinned','visible','viewer_scope','end_date'];
    requireValue(Object.keys(fields).every(key => allowed.includes(key)), 400, '公告欄位不符。');
    return mcpResponse(await manageNotices(db, { create:'POST',update:'PATCH',delete:'DELETE' }[action],
      id, actor, { ...(action === 'create' ? { visible:false,pinned:false } : {}), ...fields, expectedUpdatedAt }));
  }
  requireValue(action !== 'delete', 400, '攝影機可停用。');
  requireValue(Object.keys(fields).every(key => cameraFields.split(',').includes(key)), 400, '攝影機欄位不符。');
  await seedRiver(db, env.RIVER_INITIAL_CAMERAS);
  const prior = id ? await sql(db, 'SELECT * FROM river_cameras WHERE id=?', id).first() : null;
  if (id) {
    requireValue(prior, 404, '找不到攝影機。');
    requireValue(version === prior.version, 409, '攝影機已修改，請指定最新 version。');
  }
  return mcpResponse(await writeRiver(env, { ...(prior ?? { active:false, mode:'pending', sort_order:100 }), active:Boolean(prior?.active),
    ...fields, id, version }, actor));
}

function applySeatChanges(existing, changes) {
  const seats = new Map(existing.map(seat => [seat.row + ':' + seat.side, seat]));
  for (const { remove, ...seat } of changes) {
    const key = seat.row + ':' + seat.side;
    if (remove) { seats.delete(key); continue; }
    // 只改姓名而沒有指定隊員時，舊的對應不再適用。
    const prior = seats.get(key);
    const renamed = prior && seat.name !== undefined && normalizeName(seat.name) !== normalizeName(prior.name) && seat.memberId === undefined;
    seats.set(key, { ...prior, ...seat, ...(renamed ? { memberId: null } : {}) });
  }
  return [...seats.values()];
}

async function siteMcpDispatch(bindings, items, actor) {
  const db = meteredDb(bindings.DB);
  const env = { ...bindings, DB: db };
  const results = [];
  // 連續的公布與取消公布視為同一批，跨船調整才能一起生效。
  const publishing = item => ['publish', 'unpublish'].includes(item.action);
  for (const [index, item] of items.entries()) {
    if (publishing(item) && index && publishing(items[index - 1])) continue;
    if (!db.hasRoom(10)) { results.push(...items.slice(index).map((_, offset) => unprocessed(index + offset))); break; }
    try {
      const { action, id, version, target, fields = {}, seatChanges } = item;
      mcpRequireVersion(item);
      let outcome;
      if (publishing(item)) {
        const end = items.findIndex((next, position) => position > index && !publishing(next));
        const valid = [];
        for (const [offset, entry] of items.slice(index, end < 0 ? items.length : end).entries()) {
          const problem = !(entry.id && entry.version && entry.practiceVersion) ? '發布及取消發布須提供船次 id、version 與 practiceVersion。'
            : entry.action === 'publish' && typeof entry.visible !== 'boolean' ? '公布須明確指定 visible。' : null;
          if (problem) results.push({ index:index + offset, status:400, error:problem });
          else valid.push({ position:index + offset, id:entry.id, version:entry.version, practiceVersion:entry.practiceVersion, visible:entry.visible, unpublish:entry.action === 'unpublish' });
        }
        if (valid.length) results.push(...(await publishBoats(env, valid, actor)).map(result => ({ ...result, index:valid[result.index].position })));
        continue;
      } else if (action === 'deleteDraft') {
        requireValue(id && version && target, 400, '刪除須提供 target、id 與 version。');
        outcome = await mcpResponse(await dispatchWrite(env, 'delete', { type:target, id, version }, actor));
      } else if (action === 'savePractice') {
        requireValue(Object.keys(fields).every(key => Object.hasOwn(mcpPractice, key)), 400, '場次欄位不符。');
        const prior = id ? await sql(db, 'SELECT * FROM dispatch_practices WHERE id=?', id).first() : null;
        requireValue(!id || prior, 404, '找不到場次。');
        outcome = { id:await savePractice(db, { ...prior, ...fields, id, version }, actor) };
      } else {
        requireValue(Object.keys(fields).every(key => Object.hasOwn(mcpBoat, key)), 400, '船次欄位不符。');
        requireValue(!seatChanges || !fields.seats, 400, '可指定 seats 或 seatChanges 其中一項。');
        const prior = id ? await sql(db, 'SELECT * FROM dispatch_boats WHERE id=?', id).first() : null;
        requireValue(!id || prior, 404, '找不到船次。');
        const copy = action === 'copyBoat';
        requireValue(!copy || (prior && prior.version === version && fields.name && (fields.practiceId || fields.practice)),
          409, '複製須提供來源船次最新版本、新船名及目標場次。');
        const old = prior ? parseBoat(prior) : {};
        const merged = { rows:10, ...old, ...fields, id:copy ? undefined : id, version:copy ? undefined : version };
        if (fields.practice && !fields.practiceId) delete merged.practiceId;
        for (const key of ['coach', 'helm']) if (fields[key] !== undefined && fields[key + 'Id'] === undefined && normalizeName(fields[key]) !== normalizeName(old[key] ?? '')) merged[key + 'Id'] = null;
        merged.seats = seatChanges ? applySeatChanges(old.seats ?? [], seatChanges) : merged.seats ?? [];
        outcome = await mcpResponse(await dispatchWrite(env, 'boat', merged, actor));
      }
      results.push({ index, ...outcome });
    } catch (error) {
      if (!(error instanceof RequestError)) throw error;
      results.push({ index, status:error.status, error:error.message });
    }
  }
  return { results };
}

async function siteMcpImport(bindings, args, actor) {
  const db = meteredDb(bindings.DB);
  const env = { ...bindings, DB: db };
  let items = args.items;
  const mode = args.mode ?? 'preview';
  requireValue(!args.sheet || (args.source === 'sheets' && mode === 'preview'), 400, '直接指定試算表只支援唯讀預覽。');
  requireValue(mode !== 'publish' || typeof args.visible === 'boolean', 400, '發布匯入結果前須指定 visible。');
  if (args.source === 'tsv' || args.source === 'sheets') {
    let parsed;
    try {
      if (args.source === 'tsv') {
        requireValue(args.tsv, 400, '請提供 TSV 文字。');
        parsed = parseDispatchMatrix(tsvMatrix(args.tsv), { year: args.year });
      } else {
        const sheet = args.sheet ? validatedSheetSource(args.sheet) : undefined;
        const sheets = await readDispatchSheet(db, env, undefined, sheet);
        parsed = sheets.matrices.flatMap(matrix => parseDispatchMatrix(matrix.cells, { year: args.year, title: matrix.title }));
      }
    } catch (error) {
      if (error instanceof RequestError) throw error;
      throw new RequestError(400, '排船表格無法解析：' + error.message);
    }
    items = parsed.map(({ warnings, sourceStats, last, ...boat }) => ({ ...boat, seats:boat.seats.map(seat => ({
      ...seat, weight: seat.weight === '' ? null : (/^\d+(?:\.\d{1,3})?$/.test(String(seat.weight)) ? Number(seat.weight) : seat.weight), other:Boolean(seat.other),
    })), tableWarnings: warnings }));
  }
  requireValue(Array.isArray(items) && items.length > 0 && items.length <= 40, 400, '一批可匯入 1–40 艘船。');
  const members = (await sql(db, 'SELECT ' + dispatchMemberColumns + ' FROM dispatch_members').all()).results;
  // 場次與同名船次一次讀完，查詢次數不隨船數增加。
  const entries = items.filter(item => item && typeof item === 'object');
  const practices = (await sql(db, 'SELECT * FROM dispatch_practices WHERE id IN (SELECT value FROM json_each(?)) OR date IN (SELECT value FROM json_each(?))',
    JSON.stringify(entries.map(item => item.practiceId).filter(Boolean)), JSON.stringify(entries.map(item => item.practice?.date).filter(Boolean))).all()).results;
  const boats = practices.length ? (await sql(db, 'SELECT id,version,practice_id,name_key FROM dispatch_boats WHERE practice_id IN (SELECT value FROM json_each(?))', JSON.stringify(practices.map(row => row.id))).all()).results : [];
  const preview = [];
  for (const [index, item] of items.entries()) {
    try {
      mcpRequireVersion(item);
      const { details, seats, warnings, unlinked } = boatData(item, members, new Set(members.map(member => member.id)));
      const source = item.practiceId ? practices.find(row => row.id === item.practiceId) : null;
      const practice = source ?? (item.practice ? practiceData(item.practice) : null);
      requireValue(practice, 400, '請提供日期、地點、開始與結束時間或既有場次 id。');
      const existingPractice = source ?? practices.find(row => row.date === practice.date && row.venue_key === practice.venueKey && row.starts === practice.starts && row.ends === practice.ends);
      const duplicate = existingPractice && boats.find(row => row.practice_id === existingPractice.id && row.name_key === normalizeName(details.name));
      const ambiguity = duplicate && duplicate.id !== item.id ? { message:'同一場次已有同名船次，更新須指明此 id 與 version。', id:duplicate.id, version:duplicate.version } : undefined;
      preview.push({ index, name:details.name, date:practice.date, practiceId:existingPractice?.id, helm:details.helm, helmWeight:details.helmWeight, helmPreference:details.helmPreference, unlinked, warnings:[...(item.tableWarnings ?? []), ...warnings],
        weights:weightSummary(seats, details.helmWeight), ...(ambiguity ? { duplicate:ambiguity } : {}) });
    } catch (error) {
      if (!(error instanceof RequestError)) throw error;
      preview.push({ index, status:error.status, error:error.message, warnings:item.tableWarnings ?? [] });
    }
  }
  if (mode === 'preview') return { preview };
  const writes = [];
  for (const before of preview) {
    if (before.error || before.duplicate) continue;
    if (!db.hasRoom(mode === 'publish' ? 16 : 6)) { writes.push(unprocessed(before.index)); continue; }
    try {
      const item = items[before.index];
      const saved = await saveBoat(db, item, actor, members, true);
      writes.push({ index:before.index, ...saved });
    } catch (error) {
      if (!(error instanceof RequestError)) throw error;
      writes.push({ index:before.index, error:error.message, status:error.status });
    }
  }
  const saved = writes.filter(write => write.id);
  if (mode === 'publish' && saved.length) {
    const versions = new Map((await sql(db, 'SELECT b.id,b.version,p.version AS practice_version FROM dispatch_boats b JOIN dispatch_practices p ON p.id=b.practice_id WHERE b.id IN (SELECT value FROM json_each(?))', JSON.stringify(saved.map(write => write.id))).all()).results.map(row => [row.id, row]));
    const published = await publishBoats(env, saved.map(({ id }) => ({ id, version:versions.get(id).version, practiceVersion:versions.get(id).practice_version, visible:args.visible })), actor);
    for (const { index, id, ...result } of published) saved[index].published = { id, ...result };
  }
  return { preview, writes };
}

async function siteMcpAccounts(db, args) {
  return mcpRows(db, { select:'SELECT ' + accountFields + ',' + accountRoleCodes('accounts.id') + ' FROM accounts', order:'active DESC,username' }, args,
    [exactId(args), searchName(args,"username || ' ' || position"), ...stateFilter(args,'active','inactive','active')], accountView);
}

async function siteMcpAccountWrite(db, args, actor) {
  const { action, id, generatePassword, password, ...fields } = args;
  requireValue(action === 'create' ? !id : id, 400, '新增不帶 id，更新或重設須有 id。');
  mcpRequireVersion(args);
  const credentialsNeeded = action !== 'update';
  requireValue(credentialsNeeded ? Boolean(password) !== Boolean(generatePassword) : !password && !generatePassword,
    400, '新增或重設須擇一指定密碼或 generatePassword。');
  const initial = generatePassword ? random(12) : password;
  const body = { ...fields, password:initial };
  const result = await mcpResponse(await manageAccounts(db, action === 'update' ? 'PATCH' : 'POST', id, action === 'reset', actor, body));
  return { ...result, ...(generatePassword ? { temporaryPassword:initial, mustChange:true } : {}) };
}

async function siteMcpExport(env, args, actor) {
  if (args.action === 'scope') return { schemaVersion:5, transport:'單一 application/json 內嵌資源',
    includes:['公告','攝影機','隊員','場次','船次','座位','歷史發布快照','職位帳號基本資料','操作紀錄','非秘密設定','schema 及匯出時間'], excludes:['賽務個資（含證號）及附件','社群聯絡帳號','繳費名單、金額、末五碼及證明內容（財務 CSV 另行授權匯出）'] };
  if (args.action === 'audit') {
    mcpDateFilter(args);
    return mcpRows(env.DB, { select:'SELECT id,actor,occurred_at,action,target FROM audit_log', order:'id DESC' }, args,
      [...dateFilters(args,"date(occurred_at,'+8 hours')"), [args.event,'action=?',args.event],
        [args.target,'instr(lower(target),lower(?))>0',args.target], [args.actor,'actor=?',args.actor]]);
  }
  const data = await collectBusiness(env, actor);
  // 社群聯絡帳號只供幹部聯絡，不經 MCP 輸出。
  data.members = data.members.map(({ line_contact_id, instagram_account, ...member }) => member);
  const name = businessFilename();
  return { mcpContent:[{ type:'text', text:name }, { type:'resource', resource:{
    uri:'rainbow-punch://export/' + name, mimeType:'application/json', text:JSON.stringify(data),
  } }] };
}

// Keep the existing race API as the single writer, including its version and audit checks.
// Only explicitly approved summary fields are returned to the private MCP.
async function siteMcpRaceQuery(env, args, actor) {
  const { section, race_id, q = '', limit = 20, offset = 0 } = args;
  const needle = q.trim().toLowerCase();
  let items;
  if (section === 'races') {
    const data = await mcpResponse(await raceApi(null, env, 'GET', null, actor));
    items = data.races.filter(r => (!race_id || r.id === race_id) &&
      (!needle || [r.id,r.name].some(v => v.toLowerCase().includes(needle))))
      .map(({ id,name,groups,version,fee }) => ({ id,name,groups,version,fee }));
  } else {
    requireValue(race_id, 400, '查詢報名名單須指定 race_id。');
    const data = await mcpResponse(await raceApi(null, env, 'GET', race_id, actor, { type:'entries' }));
    const members = new Map(data.members.map(m => [m.id,m]));
    items = data.entries.map(e => ({
      id:e.id, race_id:e.race_id, member_id:e.member_id,
      serial_no:members.get(e.member_id)?.serial_no, nickname:e.member_nickname,
      active:e.member_active, group_name:e.group_name, version:e.version,
      missing:e.missing, has_photo:e.attachments.some(item => item.kind === 'athlete'),
    })).filter(e => !needle || [e.member_id,e.nickname,String(e.serial_no),
      String(e.serial_no).padStart(3,'0'), '#' + String(e.serial_no).padStart(3,'0')]
      .some(v => String(v ?? '').toLowerCase().includes(needle)));
  }
  return { items:items.slice(offset,offset + limit), total:items.length,
    nextOffset:offset + limit < items.length ? offset + limit : null };
}

async function siteMcpRaceManage(env, args, actor) {
  const { action, race_id, entry_id, fee_option_id, member_id, version, name, groups, group_name } = args;
  const permitted = {
    create_race:['name','groups'], update_race:['race_id','version','name','groups'],
    add_member:['race_id','member_id','fee_option_id'], remove_member:['race_id','entry_id','version'],
    set_group:['race_id','entry_id','version','group_name'],
  }[action];
  requireValue(Object.keys(args).every(k => k === 'action' || permitted.includes(k)), 400, '此操作包含不適用的參數。');
  const request = (method, body) => new Request('https://internal.invalid/api/admin/races',
    { method, headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(body) });
  if (action === 'create_race') {
    return mcpResponse(await raceApi(request('POST',{ name,groups }), env,'POST',null,actor));
  }
  requireValue(race_id, 400, '必須指定 race_id。');
  if (action === 'update_race') {
    requireValue(Number.isInteger(version) && (name !== undefined || groups !== undefined), 400, '須指定最新 version 及欲更新欄位。');
    return mcpResponse(await raceApi(request('PATCH',{ name,groups,version }),env,'PATCH',race_id,actor));
  }
  if (action === 'add_member') {
    requireValue(member_id,400,'必須指定 member_id。');
    return mcpResponse(await raceApi(request('POST',{ member_id, fee_option_id }),env,'POST',race_id,actor,{ type:'entries' }));
  }
  requireValue(entry_id && Number.isInteger(version),400,'須指定 entry_id 及最新 version。');
  const method = action === 'remove_member' ? 'DELETE' : 'PATCH';
  if (method === 'PATCH') requireValue(Object.hasOwn(args,'group_name'),400,'須指定 group_name。');
  return mcpResponse(await raceApi(request(method,method === 'DELETE' ? {version} : {version,group_name}),
    env,method,race_id,actor,{ type:'entries',id:entry_id }));
}


async function siteMcpFeeQuery(env,args, actor) {
  const {section,fee_id,q='',status,method_id,limit=20,offset=0}=args;
  requireValue(section==='entries' ? feeIdValid(fee_id) : !status && !method_id,400,'狀態及方式篩選只適用名單，且名單須指定有效 fee_id。');
  requireValue(section!=='methods' || !fee_id,400,'方式查詢不適用 fee_id。');
  const query=(id,part)=>feeManageApi(null,env,'GET',actor,id,part).then(mcpResponse);
  const matches=(...values)=>values.some(v=>String(v??'').toLowerCase().includes(q.trim().toLowerCase()));
  let items,summary;
  if(section==='items') {
    const data=await query();
    items=data.items.filter(f=>(!fee_id||f.id===fee_id)&&matches(f.id,f.name))
      .map(({id,name,default_amount,fee_kind,active,version,member_count,total_amount,paid_count,paid_total,mismatch_count,review_count,source})=>
        ({id,name,default_amount,fee_kind,active,version,member_count,total_amount,paid_count,paid_total,mismatch_count,review_count,source}));
  } else if(section==='methods') {
    items=(await query('methods')).methods.filter(m=>matches(m.id,m.name)).map(({id,name,active,version})=>({id,name,active,version}));
  } else {
    const data=await query(fee_id,'entries');
    items=data.entries.filter(e=>matches(e.member_id,e.nickname,e.serial_no,'#'+String(e.serial_no).padStart(3,'0'),String(e.serial_no).padStart(3,'0')) &&
      (!status || (status==='paid'?!!e.paid_at:status==='unpaid'?!e.paid_at:!!e.paid_at&&e.paid_amount!==e.amount)) &&
      (!method_id || e.payment_method_id===method_id))
      .map(({member_id,serial_no,nickname,active,amount,amount_override,version,paid_at,paid_amount,payment_method_id,payment_method_name,has_proof,payment_updated_at,review_reason})=>
        ({member_id,serial_no,nickname,active:Boolean(active),amount,amount_override,version,paid:Boolean(paid_at),paid_amount,
          payment_method_id,payment_method_name,has_proof:Boolean(has_proof),payment_updated_at,review_reason}));
    summary={fee_kind:data.item.fee_kind,member_count:items.length,paid_count:items.filter(e=>e.paid).length,
      paid_total:items.reduce((sum,e)=>sum+(e.paid?e.paid_amount:0),0),
      mismatch_count:items.filter(e=>e.paid&&e.paid_amount!==e.amount).length};
  }
  return {items:items.slice(offset,offset+limit),total:items.length,nextOffset:offset+limit<items.length?offset+limit:null,...(summary?{summary}:{})};
}
async function siteMcpFeeManage(env,args, actor) {
  const {action,fee_id,member_id,member_ids,version,name,default_amount,fee_kind,active,amount_override}=args;
  const allowed={
    create_item:['name','default_amount','fee_kind','active'],update_item:['fee_id','version','name','default_amount','fee_kind','active'],
    add_members:['fee_id','member_ids'],remove_member:['fee_id','member_id','version'],set_amount:['fee_id','member_id','version','amount_override']
  }[action];
  requireValue(Object.keys(args).every(k=>k==='action'||allowed.includes(k)),400,'此操作包含不適用的參數。');
  const write=(method,body,id,section,member)=>feeManageApi(new Request('https://internal.invalid/api/admin/fees',{
    method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  }),env,method,actor,id,section,member).then(mcpResponse);
  if(action==='create_item') return write('POST',{name,default_amount,fee_kind:fee_kind??'required',active:active??true});
  requireValue(feeIdValid(fee_id),400,'須指定有效 fee_id。');
  if(action==='add_members') return write('POST',{member_ids},fee_id,'entries');
  requireValue(Number.isSafeInteger(version),400,'須提供最新 version。');
  if(action==='update_item') {
    requireValue(['name','default_amount','fee_kind','active'].some(k=>Object.hasOwn(args,k)),400,'須提供欲更新欄位。');
    const prior=await feeItem(env.DB,fee_id);
    return write('PATCH',{version,name:name??prior.name,default_amount:default_amount??prior.default_amount,
      fee_kind:fee_kind??prior.fee_kind,active:active??Boolean(prior.active)},fee_id);
  }
  requireValue(member_id,400,'須提供 member_id。');
  if(action==='remove_member') return write('DELETE',{version},fee_id,'entries',member_id);
  requireValue(Object.hasOwn(args,'amount_override'),400,'須指定 amount_override（null 還原預設）。');
  return write('PATCH',{version,amount_override},fee_id,'entries',member_id);
}
