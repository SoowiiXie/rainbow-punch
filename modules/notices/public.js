async function publicNotices(db, theme = 'official') {
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', dateStyle: 'short' }).format(new Date());
  const rows = await sql(db, "SELECT id,title,body,category,publish_date,link_url,link_label,pinned FROM notices WHERE visible=1 AND publish_date<=? AND audience IN ('shared',?) ORDER BY pinned DESC,publish_date DESC,created_at DESC", date, theme).all();
  return rows.results;
}


