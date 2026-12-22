// 「加入自己的行事曆」按鈕，行事曆與活動頁共用。links 為伺服器提供的 { google, ics }，沒有即不顯示。
// noreferrer：不讓外部網站得知來源網址。
// 用 function 宣告：同一頁載入多個含本檔的腳本時不會因重複宣告而失敗。
function calendarLinks(links) {
  if (!links) return '';
  const esc = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  return `<details class="calendar-export"><summary>加入自己的行事曆</summary><div class="admin-actions"><a class="button subtle" href="${esc(links.google)}" target="_blank" rel="noopener noreferrer">Google 日曆</a><a class="button subtle" href="${esc(links.ics)}">下載 ICS（iPhone、Outlook 等）</a></div>
<p><small>這是<strong>單次加入</strong>：之後網站上的日期、時間或取消，不會自動更新你行事曆裡的事件，請以網站與通知為準。加入的標題只寫「練習」或「活動」，並附上時間與地點，不含隊名與名單。在 LINE 裡打不開時，請改用瀏覽器開啟本站。</small></p></details>`;
}
