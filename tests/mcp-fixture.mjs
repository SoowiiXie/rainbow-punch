// 只在隔離的合成 SQLite 內建立測試權杖；Worker 一律走真正的 OAuth Bearer 驗權。
// 授權碼、PKCE、權杖換發與撤銷完整流程由 tests/connect.mjs 另行覆蓋。
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
const cache = new WeakMap();
const hash = value => createHash('sha256').update(value).digest('hex');
export function fixtureMcpHeaders(db, username) {
  const account = username
    ? db.prepare("SELECT id,auth_version FROM accounts WHERE username=? AND active=1 AND must_change=0").get(username)
    : db.prepare("SELECT id,auth_version FROM accounts WHERE role='super' AND active=1 AND must_change=0 ORDER BY id LIMIT 1").get();
  assert.ok(account, '合成 MCP 測試需有效幹部帳號');
  if (!cache.has(db)) cache.set(db, new Map());
  const tokens = cache.get(db);
  const key = account.id + ':' + account.auth_version;
  let token = tokens.get(key);
  if (!token || !db.prepare('SELECT id FROM ai_connections WHERE access_hash=?').get(hash(token))) {
    token = 'rpa_' + randomBytes(32).toString('hex');
    const now = new Date().toISOString();
    db.prepare('INSERT INTO ai_connections(id,account_id,auth_version,client_name,client_hash,redirect_uri,access_hash,access_expires_at,created_at,last_used_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(randomUUID(),account.id,account.auth_version,'合成測試','synthetic-client','https://synthetic.invalid/callback',hash(token),Date.now()+3600000,now,now);
    tokens.set(key,token);
  }
  return { Authorization:'Bearer ' + token };
}
