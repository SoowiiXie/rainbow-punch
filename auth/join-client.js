// 從 LINE 等其他網站點連結進來時，瀏覽器不會帶登入 Cookie，伺服器認不出已登入的人；頁面開啟後再確認一次。
fetch('/api/notifications/count', { cache: 'no-store', credentials: 'same-origin' }).then(response => response.json())
  .then(state => { if (state.signed_in) location.replace('/home'); }).catch(() => {});
