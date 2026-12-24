// 依語言顯示文字、日期與標點；伺服器與前端共用，不含任何翻譯內容。說明見 docs/i18n.md。
// 時間一律以 Asia/Taipei 顯示，金額一律寫 NT$，語言只影響寫法。

// 翻譯文字中的 {name} 代入參數；{count, day, days} 依數字選單數或複數（給有複數變化的語言）。
function i18nFill(text, params, show) {
  return text.replace(/\{(\w+)(?:, ([^,{}]*), ([^,{}]*))?\}/g, (whole, name, one, many) => {
    if (!Object.hasOwn(params, name)) return '';
    const value = show(params[name]);
    return one === undefined ? value : value + ' ' + (Number(value) === 1 ? one : many);
  });
}

// 不在翻譯文字內的標點：中文與日文用全形，其他語言用半形。
const i18nPunctuation = wide => wide
  ? { colon: '：', comma: '，', list: '、', semicolon: '；', stop: '。', pipe: '｜', open: '（', close: '）' }
  : { colon: ': ', comma: ', ', list: ', ', semicolon: '; ', stop: '. ', pipe: ' | ', open: ' (', close: ')' };

// date 為台灣日期 YYYY-MM-DD，iso 為 UTC 時間。繁體中文維持既有寫法「1/9（六）」。
function i18nDates({ code, locale }) {
  const chinese = code === 'zh-TW';
  const cache = {};
  const format = (name, options) => cache[name] ??= new Intl.DateTimeFormat(locale, options);
  const day = value => new Date(value + 'T00:00:00Z');
  const local = iso => new Date(Date.parse(iso) + 8 * 3600000).toISOString();
  const weekday = index => chinese ? '星期' + '日一二三四五六'[index] : format('weekday', { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 1, 1 + index)));
  const date = value => chinese ? Number(value.slice(5, 7)) + '/' + Number(value.slice(8)) + '（' + '日一二三四五六'[day(value).getUTCDay()] + '）'
    : format('date', { month: ['ja', 'ko'].includes(code) ? 'numeric' : 'short', day: 'numeric', weekday: 'short', timeZone: 'UTC' }).format(day(value));
  return {
    date, weekday,
    moment: iso => date(local(iso).slice(0, 10)) + ' ' + local(iso).slice(11, 16),
    dateTime: (value, timeStyle = 'short') => format('dateTime:' + timeStyle, { timeZone: 'Asia/Taipei', dateStyle: chinese ? 'short' : 'medium', timeStyle }).format(new Date(value)),
    month: value => chinese ? Number(value.slice(0, 4)) + ' 年 ' + Number(value.slice(5)) + ' 月' : format('month', { year: 'numeric', month: 'long', timeZone: 'UTC' }).format(day(value + '-01')),
    // 月曆大標題用：只有月份名稱，西元年由畫面另外顯示。
    monthName: value => chinese ? ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'][Number(value.slice(5)) - 1] + '月' : format('monthName', { month: 'long', timeZone: 'UTC' }).format(day(value + '-01')),
    weekdays: () => [0, 1, 2, 3, 4, 5, 6].map(index => chinese ? '日一二三四五六'[index] : format('short', { weekday: code === 'th' ? 'narrow' : 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 1, 1 + index)))),
  };
}
