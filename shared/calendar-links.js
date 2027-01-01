// 「加入行事曆」彈窗由行事曆及活動詳情共用。links 為伺服器提供的 { google, ics }，沒有即不顯示。
// noreferrer：不讓外部網站得知來源網址。
// function 宣告可在同一頁載入兩支含本檔的腳本。
function calendarLinks(links) {
  if (!links) return '';
  const esc = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  return `<div class="calendar-export" data-calendar-export><button type="button" class="button subtle calendar-export-open" data-calendar-export-open aria-haspopup="dialog"><span aria-hidden="true">＋</span>${t('common.add_my_own_calendar')}</button>
<dialog class="sheet calendar-export-dialog" aria-label="${t('common.add_my_own_calendar')}"><div class="sheet-head"><h2><span>${t('common.add_my_own_calendar')}</span><small>${t('common.one_time_copy_later_changes_date')}</small></h2><button type="button" class="sheet-close" data-calendar-export-close aria-label="${t('common.close')}">✕</button></div>
<div class="calendar-export-options"><a class="button subtle" data-calendar-export-option href="${esc(links.google)}" target="_blank" rel="noopener noreferrer">${t('common.google_calendar')}</a><a class="button subtle" data-calendar-export-option href="${esc(links.ics)}">${t('common.download_ics_iphone_outlook_etc')}</a></div></dialog></div>`;
}

// 呼叫端處理完本彈窗事件就停止，避免日曆外層的小視窗也被關閉。
function calendarExportClick(event) {
  const target = event.target;
  const container = target.closest('[data-calendar-export]');
  if (!container) return false;
  const dialog = container.querySelector('dialog');
  if (target.closest('[data-calendar-export-open]')) {
    if (!dialog.open) dialog.showModal();
  } else if (target === dialog || target.closest('[data-calendar-export-close], [data-calendar-export-option]')) {
    if (dialog.open) dialog.close();
  }
  return true;
}
