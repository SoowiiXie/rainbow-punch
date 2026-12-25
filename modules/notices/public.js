// 前台公告：可見範圍（viewer_scope）決定誰看得到。audience 是停用的競選主題欄位，只用來隱藏舊的競選版公告。
// account 省略即為訪客，只會取得公開公告；LINE Bot、未來的跑馬燈等都從這裡取，不自行查詢 notices。
function noticeScopes(account) {
  if (!account || account.must_change) return ['public'];
  return isStaff(account) ? ['public', 'member', 'staff'] : ['public', 'member'];
}

const noticePublicFields = 'id,title,body,category,publish_date,link_url,link_label,pinned,viewer_scope,end_date';
const noticePublished = "FROM notices WHERE visible=1 AND publish_date<=? AND audience<>'campaign' AND viewer_scope IN (SELECT value FROM json_each(?))";
// 到期：end_date 當天仍顯示，隔天起為已結束；空白不會結束。
const noticeCurrent = noticePublished + ' AND (end_date IS NULL OR end_date>=?) ORDER BY pinned DESC,publish_date DESC,created_at DESC';
const noticeBindings = (account, date = taipeiToday(timestamp())) => [date, JSON.stringify(noticeScopes(account)), date];

// 現行公告：已發布、還沒到期。
const visibleNotices = async (db, account = null) => (await sql(db, 'SELECT ' + noticePublicFields + ' ' + noticeCurrent, ...noticeBindings(account)).all()).results;

// 隊員首頁：只查置頂在前的五則與總數；總數含已結束的，供「查看全部公告」顯示。
const homeNoticeLimit = 5;
async function homeNotices(db, account, language) {
  const bindings = noticeBindings(account);
  const [items, count] = await db.batch([
    sql(db, 'SELECT ' + noticePublicFields + ' ' + noticeCurrent + ' LIMIT ?', ...bindings, homeNoticeLimit),
    sql(db, 'SELECT count(*) AS total ' + noticePublished, ...bindings.slice(0, 2)),
  ]);
  return { items: await withTranslations(db, 'notice', items.results, language), total: count.results[0].total };
}

const noticeEnded = "(end_date IS NOT NULL AND end_date<?)";
const noticeView = ({ ended, ...notice }) => ended ? { ...notice, ended: true } : notice;
// GET /api/me/notices：只有打開 /notices 才載入。現行公告（置頂在前）之後接已結束的，標 ended；手動停用的不列入。
// GET /api/me/notices/:id：從通知點進首頁、而那則不在首頁五則內時使用。可見範圍相同。
async function memberNoticeApi(db, account, id, language) {
  const [date, scopes] = noticeBindings(account);
  const select = 'SELECT ' + noticePublicFields + ',' + noticeEnded + ' AS ended ' + noticePublished;
  if (id) {
    const notice = await sql(db, select + ' AND id=?', date, date, scopes, id).first();
    requireValue(notice, 404, msg('notices.notice_not_found'));
    return json({ notice: (await withTranslations(db, 'notice', [noticeView(notice)], language))[0] });
  }
  const { results } = await sql(db, select + ' ORDER BY ended,CASE WHEN ended THEN 0 ELSE pinned END DESC,publish_date DESC,created_at DESC', date, date, scopes).all();
  return json({ notices: await withTranslations(db, 'notice', results.map(noticeView), language) });
}
