// 分類清單在 notice_categories；prior 為原公告，沿用已停用的原分類時不擋。
async function validatedNotice(db, body, prior) {
  const title = requiredText(body.title, 120, '標題');
  const content = requiredText(body.body, 3000, '內文');
  const available = (await categoryList(db, 'notice_categories')).filter(category => category.active).map(category => category.name);
  requireValue(typeof body.category === 'string' && (available.includes(body.category) || body.category === prior?.category), 400, '請選擇有效公告分類：' + available.join('、') + '。');
  const date = body.publish_date;
  requireValue(typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date, 400, '請選擇有效發布日期。');
  requireValue(typeof body.pinned === 'boolean' && typeof body.visible === 'boolean', 400, '請指定置頂與顯示狀態。');
  let link = null;
  let label = null;
  if (body.link_url) {
    const source = requiredText(body.link_url, 1500, '外部網址');
    let url;
    try { url = new URL(source); } catch { throw new RequestError(400, '請輸入完整網頁網址。'); }
    requireValue(['https:', 'http:'].includes(url.protocol) && !url.username && !url.password, 400, '外部網址須使用 HTTP 或 HTTPS。');
    link = url.href;
    label = body.link_label ? requiredText(body.link_label, 60, '按鈕文字') : '開啟連結';
  }
  const audience = body.audience === undefined ? 'shared' : body.audience;
  requireValue(['shared','official','campaign'].includes(audience), 400, '公告適用主題無效。');
  // 誰看得到；與上面的適用主題無關。新增未指定時為隊內公告。
  const scope = body.viewer_scope === undefined ? 'member' : body.viewer_scope;
  requireValue(['public','member','staff'].includes(scope), 400, '公告可見範圍無效。');
  return [title, content, body.category, date, link, label, Number(body.pinned), Number(body.visible), audience, scope];
}

