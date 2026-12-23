// 「加入自己的行事曆」按鈕，行事曆與活動頁共用。links 為伺服器提供的 { google, ics }，沒有即不顯示。
// noreferrer：不讓外部網站得知來源網址。
// 用 function 宣告：同一頁載入多個含本檔的腳本時不會因重複宣告而失敗。
function calendarLinks(links) {
  if (!links) return '';
  const esc = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  return `<details class="calendar-export"><summary>${t('common.add_my_own_calendar')}</summary><div class="admin-actions"><a class="button subtle" href="${esc(links.google)}" target="_blank" rel="noopener noreferrer">${t('common.google_calendar')}</a><a class="button subtle" href="${esc(links.ics)}">${t('common.download_ics_iphone_outlook_etc')}</a></div>
<p><small>${t('common.one_time_copy_later_changes_date')}</small></p></details>`;
}
