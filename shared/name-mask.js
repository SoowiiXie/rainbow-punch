// 遮起來的姓名：LINE Pay 與銀行明細只顯示「王*明」，* 代表一個字以上。
// 回傳比對函式；不是這種寫法就回傳 null，照一般搜尋處理。伺服器與後台畫面共用。
function maskedName(text) {
  const parts = text.normalize('NFKC').trim().toLowerCase().split(/[*○〇●◯]+/);
  if (parts.length < 2 || parts.length > 4 || !parts.join('').trim()) return null;
  const pattern = new RegExp('^' + parts.map(part => part.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')).join('.+') + '$', 'u');
  return name => pattern.test(name.normalize('NFKC').trim().toLowerCase());
}
