import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../dist/server/index.js', import.meta.url));
const { default: worker } = await import('data:text/javascript;base64,' + source.toString('base64'));
const secret = 'test-secret';
const env = { LINE_CHANNEL_SECRET: secret, LINE_CHANNEL_ACCESS_TOKEN: 'test-token' };
const call = (body, signature, e = env) => worker.fetch(new Request('https://x.test/line/webhook', {
  method: 'POST', body, headers: signature === undefined ? {} : { 'x-line-signature': signature } }), e);
const sign = body => createHmac('sha256', secret).update(body).digest('base64');

assert.equal((await call('{}', 'x', {})).status, 404, '未設定憑證回 404');
const verify = JSON.stringify({ events: [] });
assert.equal((await call(verify, sign(verify))).status, 200, '驗證請求');
assert.equal((await call(verify, 'bad')).status, 401, '簽章錯誤');
assert.equal((await call(verify)).status, 401, '缺少簽章');

const sent = [];
globalThis.fetch = async (url, init) => { sent.push({ url, init }); return new Response('{}'); };
const event = text => JSON.stringify({ events: [{ type: 'message', replyToken: 'r1', message: { type: 'text', text } }] });
for (const [text, expect] of [['測試', 1], ['路人閒聊', 0]]) {
  sent.length = 0;
  const body = event(text);
  assert.equal((await call(body, sign(body))).status, 200);
  assert.equal(sent.length, expect, text);
}
const body = event('ping');
sent.length = 0;
await call(body, sign(body));
assert.equal(sent[0].url, 'https://api.line.me/v2/bot/message/reply');
assert.equal(sent[0].init.headers.Authorization, 'Bearer test-token');
assert.equal(JSON.parse(sent[0].init.body).replyToken, 'r1');
console.log('LINE webhook tests passed');
