// 前台公告：主題（audience）決定顯示在哪個版本，可見範圍（viewer_scope）決定誰看得到。
// account 省略即為訪客，只會取得公開公告；LINE Bot、未來的跑馬燈等都從這裡取，不自行查詢 notices。
function noticeScopes(account) {
  if (!account || account.must_change) return ['public'];
  return isStaff(account) ? ['public', 'member', 'staff'] : ['public', 'member'];
}

async function visibleNotices(db, theme = 'official', account = null) {
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', dateStyle: 'short' }).format(new Date());
  const rows = await sql(db, "SELECT id,title,body,category,publish_date,link_url,link_label,pinned,viewer_scope FROM notices WHERE visible=1 AND publish_date<=? AND audience IN ('shared',?) " +
    'AND viewer_scope IN (SELECT value FROM json_each(?)) ORDER BY pinned DESC,publish_date DESC,created_at DESC', date, theme, JSON.stringify(noticeScopes(account))).all();
  return rows.results;
}
