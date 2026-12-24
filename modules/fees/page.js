function feePage(t) {
  return `<main id="main" class="section wrap member-page fee-page"><p class="page-back"><a href="/home">${t('common.back_member_home')}</a></p><h1 id="fee-title">${t('common.member_payments')}</h1>
<section class="admin-card fee-card"><div class="admin-form">
<p id="fee-member"></p>
<p id="fee-status" role="status" aria-live="polite">${t('common.loading')}</p>
<div id="fee-login" class="admin-actions" hidden><a class="button" href="/home">${t('common.log_in_sign_up_2')}</a></div>
<div id="fee-summary" class="fee-summary" hidden></div>
<div id="fee-items" hidden><div class="admin-form">
<label>${t('fees.item_pay')}<select id="fee-item"><option value="">${t('common.select')}</option></select></label>
<div id="fee-details" hidden><div class="admin-form">
<div class="fee-amount"><span>${t('fees.amount_due')}</span><strong id="fee-amount"></strong></div>
<p id="fee-source-note" hidden></p>
<p id="fee-adjusted" role="status" hidden></p>
<p id="fee-kind-note" hidden>${t('fees.optional_paying_completes_registration')}</p>
<p id="fee-already-paid" role="status" hidden>${t('fees.payment_reported')}</p>
<button id="fee-replace" class="subtle" type="button" hidden>${t('fees.update_payment_details')}</button>
<div id="fee-unpaid"><div class="admin-form">
<label>${t('fees.payment_method')}<select id="fee-method"><option value="">${t('common.select')}</option></select></label>
<div id="fee-instructions" hidden><h3>${t('fees.how_pay')}</h3><p id="fee-instructions-text"></p></div>
<label id="fee-other" hidden>${t('fees.describe_other_method')}<input id="fee-other-note" name="note" maxlength="200" placeholder="${t('fees.describe_how_paid')}"></label>
<form id="fee-payment-form" class="admin-form" enctype="multipart/form-data" hidden>
<label>${t('fees.amount_paid_nt')}<input id="fee-paid-amount" name="paid_amount" type="number" min="0" step="1" required></label>
<p id="fee-amount-difference" role="status" hidden></p>
<label id="fee-bank-last5-field" hidden>${t('fees.last_5_digits_bank_account')}<input id="fee-bank-last5" name="bank_last5" type="text" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" placeholder="${t('fees.e_g_00123')}" disabled></label>
<label>${t('fees.proof_payment')}<input type="file" id="fee-file" name="file" accept="image/jpeg,image/png,application/pdf" required></label>
<small>${t('fees.jpg_png_pdf_up_5_mb')}</small>
<figure id="fee-file-preview" class="fee-file-preview" hidden><figcaption><strong id="fee-preview-label"></strong><span id="fee-preview-name"></span></figcaption><img id="fee-preview-image" alt="${t('fees.selected_proof_payment')}" hidden></figure>
<button id="fee-submit" type="submit">${t('fees.report_payment')}</button>
<p id="fee-submit-status" role="status" aria-live="polite"></p>
</form></div></div>
</div></div></div></div>
<p class="fee-preview-note" id="fee-closed" hidden>${t('fees.preview_for_checking_only_payment_reporting')}</p>
</div></section></main>`;
}
