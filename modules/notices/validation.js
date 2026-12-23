// 分類清單在 notice_categories；prior 為原公告，沿用已停用的原分類時不擋。
const validNoticeDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
async function validatedNotice(db, body, prior) {
  const title = requiredText(body.title, 120, msg('notices.title'));
  const content = requiredText(body.body, 3000, msg('notices.text'));
  const available = (await categoryList(db, 'notice_categories')).filter(category => category.active).map(category => category.name);
  requireValue(typeof body.category === 'string' && (available.includes(body.category) || body.category === prior?.category), 400, msg('notices.choose_valid_notice_category_available', { available: available.join('、') }));
  const date = body.publish_date;
  requireValue(validNoticeDate(date), 400, msg('notices.choose_valid_publish_date'));
  // 顯示到哪一天（含當天）。新增未指定時為一個月；空白或 null 代表不自動下架。
  const end = body.end_date === undefined ? noticeDefaultEnd(date, taipeiToday(timestamp())) : body.end_date || null;
  requireValue(end === null || validNoticeDate(end) && end >= date, 400, msg('notices.choose_valid_end_date'));
  requireValue(typeof body.pinned === 'boolean' && typeof body.visible === 'boolean', 400, msg('notices.set_whether_its_pinned_shown'));
  let link = null;
  let label = null;
  if (body.link_url) {
    const source = requiredText(body.link_url, 1500, msg('notices.external_url'));
    let url;
    try { url = new URL(source); } catch { throw new RequestError(400, msg('notices.enter_full_web_address')); }
    requireValue(['https:', 'http:'].includes(url.protocol) && !url.username && !url.password, 400, msg('notices.external_urls_must_use_http_https'));
    link = url.href;
    label = body.link_label ? requiredText(body.link_label, 60, msg('notices.button_text')) : '開啟連結';
  }
  // 誰看得到。新增未指定時為隊內公告。
  const scope = body.viewer_scope === undefined ? 'member' : body.viewer_scope;
  requireValue(['public','member','staff'].includes(scope), 400, msg('notices.invalid_notice_visibility'));
  return [title, content, body.category, date, link, label, Number(body.pinned), Number(body.visible), scope, end];
}

