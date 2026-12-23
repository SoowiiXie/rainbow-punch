const preferences = ['', 'L', 'R', 'both', 'L>R', 'R>L'];
const locationOptions = ['三腳渡', '百齡碼頭', '大佳'];
const normalizeName = value => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const timeOk = time => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);
const dateOk = date => /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
const localDate = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', dateStyle: 'short' }).format(new Date());

function shortText(value, label, limit = 100) {
  if (value === undefined || value === null) return '';
  requireValue(typeof value === 'string' && value.length <= limit, 400, msg('common.label_invalid_longer_than_limit_characters', { label, limit }));
  return value.trim();
}

function decimalWeight(value, label) {
  if (value === '' || value == null) return null;
  requireValue((typeof value === 'string' || typeof value === 'number') && /^\d+(?:\.\d{1,3})?$/.test(String(value)) &&
    Number(value) > 0 && Number(value) <= 500, 400, msg('common.weight_for_label_must_above_0', { label }));
  return Number(value);
}

function preferenceOf(value, label) {
  requireValue(preferences.includes(value ?? ''), 400, msg('common.invalid_paddling_side_for_label', { label }));
  return value ?? '';
}

