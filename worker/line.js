// LINE Bot：Webhook 入口。與網站共用同一個 Worker、D1 及 R2，不另建業務資料。
// 憑證由 Cloudflare Secrets 提供：LINE_CHANNEL_SECRET、LINE_CHANNEL_ACCESS_TOKEN。
// 未設定 Secret 時此路由回 404，不影響其他網站功能。
const lineWebhookPath = '/line/webhook';
const lineReplyApi = 'https://api.line.me/v2/bot/message/reply';

async function lineSignatureValid(secret, raw, signature) {
  if (!signature) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const expected = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', key, raw))));
  if (expected.length !== signature.length) return false;
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) mismatch |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return mismatch === 0;
}

// 指令分派：只在被明確呼叫時回覆。後續功能（排船、天氣、隊員）在此新增。
// 回傳 LINE 訊息物件陣列；回傳 null 代表不回覆（群組一般聊天不插話）。
const lineNoticeLimit = 4;

async function lineNotices(env) {
  const notices = await publicNotices(env.DB, 'official');
  if (!notices.length) return [{ type: 'text', text: '目前沒有有效公告。' }];
  const shown = notices.slice(0, lineNoticeLimit).map(n => {
    const text = '【' + n.category + '】' + n.title + '\n' + n.publish_date + (n.pinned ? '（置頂）' : '') + '\n' + n.body +
      (n.link_url ? '\n' + (n.link_label || '相關連結') + '：' + n.link_url : '');
    return { type: 'text', text: text.length > 4500 ? text.slice(0, 4490) + '…（全文請見網站）' : text };
  });
  const more = notices.length - shown.length;
  shown.push({ type: 'text', text: (more > 0 ? '另有 ' + more + ' 則公告，' : '') + '完整公告：' + publicSiteOrigin + '/#notices' });
  return shown;
}

const lineMemberLimit = 10;

// 隊員公開查詢：只用網站公開欄位（編號、暱稱、體重、槳側），沿用 publicMembers()。
async function lineMembers(env, keyword) {
  if (!keyword) return [{ type: 'text', text: '請輸入編號或暱稱，例如：隊員 12 或 隊員 阿水\n完整清單：' + publicSiteOrigin + '/members' }];
  const { rows, total } = await publicMembers(env.DB, keyword, 1);
  if (!rows.length) return [{ type: 'text', text: '找不到符合「' + keyword + '」的隊員。' }];
  const lines = rows.slice(0, lineMemberLimit).map(m => '#' + formatSerial(m.serial_no) + ' ' + (m.nickname || '隊員#' + formatSerial(m.serial_no)) +
    '・' + (m.weight == null ? '體重未知' : m.weight + ' kg') + '・' + (publicPreferenceLabels[m.preference] ?? m.preference));
  const more = total > lines.length ? '\n共 ' + total + ' 位，只列前 ' + lines.length + ' 位，請輸入更精確的關鍵字。' : '';
  return [{ type: 'text', text: lines.join('\n') + more + '\n' + publicSiteOrigin + '/members?q=' + encodeURIComponent(keyword) }];
}

async function lineCommand(text, event, env) {
  const command = text.trim().toLowerCase();
  if (command === '測試' || command === 'ping') return [{ type: 'text', text: '彩虹重擊 Bot 運作中 🌈' }];
  if (['公告', '最新公告', '公告查詢'].includes(command)) return lineNotices(env);
  const member = /^(?:查)?隊員(?:清單)?(?:\s+(.+))?$/.exec(text.trim());
  if (member) return lineMembers(env, (member[1] ?? '').trim());
  if (command === '說明' || command === 'help') return [{ type: 'text', text: '可用指令：公告、隊員 編號或暱稱、測試、說明。排船、天氣開發中。' }];
  return null;
}

async function lineReply(env, replyToken, messages) {
  const response = await fetch(lineReplyApi, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.LINE_CHANNEL_ACCESS_TOKEN },
    body: JSON.stringify({ replyToken, messages: messages.slice(0, 5) }),
  });
  if (!response.ok) console.error('LINE reply failed', response.status);
}

async function lineWebhook(request, env) {
  if (!env.LINE_CHANNEL_SECRET || !env.LINE_CHANNEL_ACCESS_TOKEN) {
    return Response.json({ error: '尚未設定 LINE Bot。' }, { status: 404 });
  }
  if (request.method !== 'POST') return Response.json({ error: '此操作不適用。' }, { status: 405 });
  const raw = await request.arrayBuffer();
  if (raw.byteLength > 1_000_000 ||
      !await lineSignatureValid(env.LINE_CHANNEL_SECRET, raw, request.headers.get('x-line-signature'))) {
    return Response.json({ error: '簽章無效。' }, { status: 401 });
  }
  let body;
  try { body = JSON.parse(new TextDecoder().decode(raw)); } catch { return Response.json({ error: '格式無效。' }, { status: 400 }); }
  for (const event of Array.isArray(body.events) ? body.events : []) {
    // LINE 驗證請求使用假 replyToken，且可能無 events，皆直接回 200。
    if (event.type !== 'message' || event.message?.type !== 'text' || !event.replyToken) continue;
    try {
      const messages = await lineCommand(event.message.text, event, env);
      if (messages) await lineReply(env, event.replyToken, messages);
    } catch (error) {
      console.error('LINE event failed', error.name, error.message);
    }
  }
  return Response.json({ ok: true });
}
