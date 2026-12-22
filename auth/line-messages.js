// LINE 登入導回後的結果訊息；管理後台與隊員頁面共用。
const lineMessages = {
  linked: ['LINE 已綁定，之後可直接用 LINE 登入這個帳號。'],
  taken: ['綁定失敗：這個 LINE 已綁定其他帳號，或本帳號已綁定 LINE。請聯絡幹部協助。', true],
  claim_unused: ['這個 LINE 已經有帳號，已直接登入，沒有使用認領連結。若要改連到幹部給你的那份資料，請聯絡幹部。', true],
  need_claim: ['幹部已經建立你的隊員資料，但還沒連結帳號。請先向幹部索取「認領連結」再註冊，避免產生重複資料。', true],
  reset_unlinked: ['這個 LINE 沒有綁定任何帳號，無法用來設定新密碼。請改用當初綁定的 LINE，或聯絡超級管理員。', true],
  reset_mismatch: ['這個 LINE 對應的不是目前登入的帳號，沒有做任何變更。請改用自己的 LINE 驗證。', true],
  inactive: ['此帳號已停用，無法登入。', true],
  cancelled: ['已取消 LINE 授權。', true],
  retry: ['LINE 登入未完成，請在同一個瀏覽器再按一次。', true],
  session: ['原登入已失效，請重新登入後再綁定。', true],
  failed: ['無法向 LINE 確認身分，請稍後再試。', true],
  unavailable: ['LINE 登入目前無法使用（此網站尚未啟用或設定異常），請改用帳號密碼登入。', true],
};

function takeLineResult() {
  const url = new URL(location.href);
  const code = url.searchParams.get('line');
  if (code !== null) {
    url.searchParams.delete('line');
    history.replaceState(null, '', url);
  }
  return Object.hasOwn(lineMessages, code) ? code : null;
}
