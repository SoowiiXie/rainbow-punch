const preferences = ['', 'L', 'R', 'both', 'L>R', 'R>L'];
const locationOptions = ['三腳渡', '百齡碼頭', '大佳'];
const normalizeName = value => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const timeOk = time => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);
const dateOk = date => /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
const localDate = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', dateStyle: 'short' }).format(new Date());

function shortText(value, label, limit = 100) {
  if (value === undefined || value === null) return '';
  requireValue(typeof value === 'string' && value.length <= limit, 400, label + '格式不符或超過 ' + limit + ' 字。');
  return value.trim();
}

function decimalWeight(value, label) {
  if (value === '' || value == null) return null;
  requireValue((typeof value === 'string' || typeof value === 'number') && /^\d+(?:\.\d{1,3})?$/.test(String(value)) &&
    Number(value) > 0 && Number(value) <= 500, 400, label + '的體重須介於 0 與 500 公斤（不含 0，最多三位小數）。');
  return Number(value);
}

function preferenceOf(value, label) {
  requireValue(preferences.includes(value ?? ''), 400, label + '的槳側偏好無效。');
  return value ?? '';
}

