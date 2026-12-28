// 練習地點欄位：訓練的練習日與排船的場次共用。常用地點直接列出來點，選「其他」才出現輸入框。
// 存進去的仍是原本的中文文字；name="venue" 的輸入框永遠是要送出的值，選項只負責改它。
const practiceVenues = ['三腳渡', '百齡碼頭', '大佳'];
let venueFields = 0;

// 不預先選好；value 是常用地點之一就選起來，不是的話選「其他」並原樣帶出。blank：可以不填的欄位才列出「不填」。
function venueField(label, value, { required = false, blank = false, attributes = '', hint = '' } = {}) {
  const name = 'venue_choice_' + (venueFields += 1); // 匯入預覽同時有好幾艘船，各自一組
  value ??= '';
  const other = value !== '' && !practiceVenues.includes(value);
  const choice = (key, text, checked) => `<label><input type="radio" name="${name}" value="${key}" data-venue-choice ${checked ? 'checked' : ''} ${required ? 'required' : ''}><span>${text}</span></label>`;
  return `<fieldset class="venue-field" data-venue-field ${attributes}><legend>${label}</legend><div class="venue-choices">${practiceVenues.map(venue => choice(venue, esc(practiceVenueLabel(venue)), venue === value)).join('')}${choice('other', t('common.other_place'), other)}${blank ? choice('blank', t('common.leave_place_blank'), false) : ''}</div>
<input name="venue" maxlength="100" value="${esc(value)}" placeholder="${t('common.enter_place')}" aria-label="${t('common.enter_place')}" ${other ? (required ? 'required' : '') : 'hidden'} data-required="${required}">${hint ? `<small>${hint}</small>` : ''}</fieldset>`;
}

// 用 capture：各頁自己的 change 處理讀到的已經是新地點。用手點「其他」才把游標移到輸入框，鍵盤方向鍵經過時不搶焦點。
let venueTapped = false;
document.addEventListener('pointerdown', event => { venueTapped = Boolean(event.target.closest?.('[data-venue-field]')); }, true);
document.addEventListener('keydown', () => { venueTapped = false; }, true);
document.addEventListener('change', ({ target }) => {
  if (!target.matches?.('[data-venue-choice]')) return;
  const input = target.closest('[data-venue-field]').querySelector('[name="venue"]');
  const other = target.value === 'other';
  input.value = other || target.value === 'blank' ? '' : target.value;
  input.hidden = !other;
  input.required = other && input.dataset.required === 'true';
  if (other && venueTapped) input.focus();
}, true);
