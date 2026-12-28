'use strict';

// 前端翻譯：/i18n/<語言>/front.js 與 admin.js 由建置產生，內容是這個檔案加上該語言的文字，排在所有頁面腳本之前載入。
// 其他腳本直接使用 t(key, { 參數 })；msg 供伺服器與前端共用的檔案使用，在前端與 t 相同。
const { t, msg, punct, i18nLoad, i18nLanguage, i18nDate, i18nMoment, i18nDateTime, i18nMonth, i18nMonthName, i18nWeekday, i18nWeekdays, i18nError } = (() => {
  const texts = {};
  let language;
  let dates;
  const punct = {};
  const show = value => Array.isArray(value) ? value.map(show).join(punct.list) : String(value);
  const t = (key, params = {}) => {
    if (!Object.hasOwn(texts, key)) { console.warn('缺少翻譯：' + key); return ''; }
    return i18nFill(texts[key], params, show);
  };
  return {
    t, msg: t, punct,
    i18nLoad(chosen, entries) {
      if (!language) { language = chosen; dates = i18nDates(chosen); Object.assign(punct, i18nPunctuation(chosen.wide)); }
      Object.assign(texts, entries);
    },
    i18nLanguage: () => language.code,
    i18nDate: value => dates.date(value),
    i18nMoment: value => dates.moment(value),
    i18nDateTime: (value, timeStyle) => dates.dateTime(value, timeStyle),
    i18nMonth: value => dates.month(value),
    i18nMonthName: value => dates.monthName(value),
    i18nWeekday: index => dates.weekday(index),
    i18nWeekdays: () => dates.weekdays(),
    // API 錯誤：error 一律是繁體中文，message 是目前語言。
    i18nError: (body, fallback) => body.message ?? body.error ?? fallback,
  };
})();

// 常用碼頭只翻譯顯示文字；其他地點、表單值及地圖搜尋一律保留原文。
function practiceVenueLabel(value) {
  if (!value || i18nLanguage() === 'zh-TW') return value;
  const demo = value.startsWith('【模擬】');
  const original = demo ? value.slice('【模擬】'.length) : value;
  const labels = { '三腳渡': t('common.venue_sanjiaodu'), '百齡碼頭': t('common.venue_bailing'), '大佳': t('common.venue_dajia') };
  if (!Object.hasOwn(labels, original)) return value;
  return demo ? t('common.venue_simulated', { venue: labels[original] }) : labels[original];
}
