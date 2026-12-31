import assert from 'node:assert/strict';
import { createPreview, previewDates } from './local.mjs';
// 覆蓋 fixture 之後的日期、台北跨日和週六執行，日期不再鎖在 2027/1/31 以前。
for (const [now, expected] of [
  ['2026-12-31T03:00:00Z', '2027-01-02'],
  ['2027-02-05T16:01:00Z', '2027-02-13'],
  ['2027-07-04T04:00:00Z', '2027-07-10'],
]) assert.equal(previewDates(new Date(now)).nextPractice, expected);
const fetchLocal = globalThis.fetch;
const preview = await createPreview();
try {
  const login = await fetchLocal(preview.origin + '/api/session', { method: 'POST', headers: { Origin: preview.origin, 'Content-Type': 'application/json' }, body: JSON.stringify(preview.login('syn-member-001')) });
  assert.equal(login.status, 200);
  const cookie = login.headers.getSetCookie()[0].split(';')[0];
  const response = await fetchLocal(preview.origin + '/api/me/home', { headers: { Cookie: cookie } });
  assert.equal(response.status, 200);
  const home = await response.json();
  assert.equal(home.next_practice.date, preview.dates.nextPractice);
  assert.equal(home.next_practice.state, 'published');
  assert.equal(home.next_practice.forecast_place.name, '百齡');
  assert.ok(home.fees.total > 0);
  assert.ok(home.activities.items.length > 0);
  const cover = await fetchLocal(preview.origin + home.activities.items.find(item => item.cover_url).cover_url, { headers: { Cookie: cookie } });
  assert.equal(cover.status, 200);
  assert.equal(cover.headers.get('Content-Type'), 'image/png');
  console.log('預覽日期、登入、首頁天氣地點、待繳款、合成活動封面驗證通過');
} finally { await preview.close(); }
