function feePage() {
  return `<main id="main" class="section wrap fee-page"><div class="section-head"><h1 id="fee-title">隊員繳費</h1></div>
<section class="admin-card fee-card"><div class="admin-form">
<p id="fee-member"></p>
<p id="fee-status" role="status" aria-live="polite">正在載入…</p>
<div id="fee-login" class="admin-actions" hidden><a class="button" href="/home">登入或註冊</a></div>
<div id="fee-summary" class="fee-summary" hidden></div>
<div id="fee-items" hidden><div class="admin-form">
<label>應繳項目<select id="fee-item"><option value="">請選擇</option></select></label>
<div id="fee-details" hidden><div class="admin-form">
<div class="fee-amount"><span>應繳金額</span><strong id="fee-amount"></strong></div>
<p id="fee-source-note" hidden></p>
<p id="fee-adjusted" role="status" hidden></p>
<p id="fee-kind-note" hidden>自願報名：完成繳費即完成報名。</p>
<p id="fee-already-paid" role="status" hidden>✓ 已登記繳費。</p>
<button id="fee-replace" class="subtle" type="button" hidden>更新繳費資料</button>
<div id="fee-unpaid"><div class="admin-form">
<label>繳款方式<select id="fee-method"><option value="">請選擇</option></select></label>
<div id="fee-instructions" hidden><h3>收款資訊</h3><p id="fee-instructions-text"></p></div>
<label id="fee-other" hidden>其他方式說明<input id="fee-other-note" name="note" maxlength="200" placeholder="請說明繳款方式"></label>
<form id="fee-payment-form" class="admin-form" enctype="multipart/form-data" hidden>
<label>實際繳款金額（元）<input id="fee-paid-amount" name="paid_amount" type="number" min="0" step="1" required></label>
<p id="fee-amount-difference" role="status" hidden></p>
<label id="fee-bank-last5-field" hidden>轉帳帳號末五碼<input id="fee-bank-last5" name="bank_last5" type="text" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" placeholder="例如 00123" disabled></label>
<label>繳款證明<input type="file" id="fee-file" name="file" accept="image/jpeg,image/png,application/pdf" required></label>
<small>JPG、PNG、PDF，5MB 以內。證明僅供授權幹部查看。</small>
<figure id="fee-file-preview" class="fee-file-preview" hidden><figcaption><strong id="fee-preview-label"></strong><span id="fee-preview-name"></span></figcaption><img id="fee-preview-image" alt="本次選擇的繳款證明" hidden></figure>
<button id="fee-submit" type="submit">登記已繳費</button>
<p id="fee-submit-status" role="status" aria-live="polite"></p>
</form></div></div>
</div></div></div></div>
<p class="fee-preview-note" id="fee-closed" hidden>目前僅開放查詢預覽，尚未開放繳費登記及上傳證明。請勿依此頁進行正式繳款。</p>
</div></section></main>`;
}
