// 公告預設顯示一個月（伺服器與後台表單共用）：從發布日起算，發布日已過時從今天起算；下個月沒有同一天時取月底。
const noticeDefaultEnd = (publishDate, todayDate) => {
  const [year, month, day] = (publishDate > todayDate ? publishDate : todayDate).split('-').map(Number);
  return new Date(Date.UTC(year, month, Math.min(day, new Date(Date.UTC(year, month + 1, 0)).getUTCDate()))).toISOString().slice(0, 10);
};
