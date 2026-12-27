// 公告與活動譯文的 MCP 工具。全部呼叫後台既有的翻譯介面，權限、個資檢查、版本與稽核都相同。
const mcpTranslation = mcpAdmin((...args) => translationApi(...args), '/api/admin/translations');
// 後台存檔時會比對整份原文；AI 只要帶回查詢時的短碼，不必把原文再抄一次。
const mcpSourceKey = async source => (await digest(JSON.stringify([source.title, source.body]))).slice(0, 16);
const mcpTranslationView = async ({ type, id, source, translations }) => ({ kind: type, id, source_key: await mcpSourceKey(source), source, translations: translations.map(({ name, ...item }) => item) });

// 改了原文後，已有的譯文會失效、隊員先看到中文；回傳哪些語言，讓 AI 提醒使用者要不要重新翻譯。
async function mcpOutdatedTranslations(db, kind, id) {
  const [table, body, column] = kind === 'notice' ? ['notices', 'body', 'notice_id'] : ['activities', 'description', 'activity_id'];
  const { results } = await sql(db, `SELECT t.language FROM content_translations t JOIN ${table} s ON s.id=t.${column} WHERE s.id=? AND t.title IS NOT NULL AND (t.source_title IS NOT s.title OR t.source_body IS NOT s.${body}) ORDER BY t.language`, id).all();
  return results.length ? { translations_outdated: results.map(row => row.language) } : {};
}

async function siteMcpTranslations(env, args, actor) {
  mcpNeed(args, 'kind', 'id');
  return mcpTranslationView(await mcpTranslation(env, actor, '/' + args.kind + '/' + args.id));
}

async function siteMcpTranslationManage(env, args, actor) {
  const { action, kind, id, items } = args;
  mcpFields(args, ['kind', 'id', ...{ generate: ['languages', 'regenerate', 'no_personal_data'], save: ['source_key', 'items'], remove: ['items'] }[action]]);
  const path = '/' + kind + '/' + id;
  if (action === 'generate') return mcpTranslationView(await mcpTranslation(env, actor, path, 'POST', { confirmed: args.no_personal_data === true, languages: args.languages, regenerate: args.regenerate }));
  mcpNeed(args, 'items', ...(action === 'save' ? ['source_key'] : []));
  let state = await mcpTranslation(env, actor, path);
  requireValue(action === 'remove' || args.source_key === await mcpSourceKey(state.source), 409, '原文在你查詢後修改過，請重新查詢並對照新的原文。');
  const results = [];
  for (const { language, version, title, body } of items) {
    try {
      state = await mcpTranslation(env, actor, path, action === 'save' ? 'PUT' : 'DELETE', { language, version, ...(action === 'save' ? { title, body, source: state.source } : {}) });
      const { status, version: saved } = state.translations.find(item => item.language === language);
      results.push({ language, status, version: saved });
    } catch (error) {
      if (!(error instanceof RequestError)) throw error;
      results.push({ language, error: error.message, code: error.status });
    }
  }
  return { results };
}
