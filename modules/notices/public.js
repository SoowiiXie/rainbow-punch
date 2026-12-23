// 前台公告：可見範圍（viewer_scope）決定誰看得到。audience 是停用的競選主題欄位，只用來隱藏舊的競選版公告。
// account 省略即為訪客，只會取得公開公告；LINE Bot、未來的跑馬燈等都從這裡取，不自行查詢 notices。
function noticeScopes(account) {
  if (!account || account.must_change) return ['public'];
  return isStaff(account) ? ['public', 'member', 'staff'] : ['public', 'member'];
}

const noticePublicFields = 'id,title,body,category,publish_date,link_url,link_label,pinned,viewer_scope,end_date';
const noticePublished = "visible=1 AND publish_date<=? AND audience<>'campaign' AND viewer_scope IN (SELECT value FROM json_each(?))";

// 現行公告：已發布、還沒到期（end_date 當天仍顯示）。
async function visibleNotices(db, account = null) {
  const date = taipeiToday(timestamp());
  return (await sql(db, 'SELECT ' + noticePublicFields + ' FROM notices WHERE ' + noticePublished + ' AND (end_date IS NULL OR end_date>=?) ORDER BY pinned DESC,publish_date DESC,created_at DESC',
    date, JSON.stringify(noticeScopes(account)), date).all()).results;
}

// 歷史公告：已到期的公告，可見範圍相同，最近 50 則。手動停用的公告不列入。
async function pastNotices(db, account) {
  const date = taipeiToday(timestamp());
  return (await sql(db, 'SELECT ' + noticePublicFields + ' FROM notices WHERE ' + noticePublished + ' AND end_date<? ORDER BY publish_date DESC,created_at DESC LIMIT 50',
    date, JSON.stringify(noticeScopes(account)), date).all()).results;
}
