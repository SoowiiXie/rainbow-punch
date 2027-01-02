// 本機畫面專用：真實 build Worker + 每次獨立記憶體 SQLite。沒有 Wrangler、遠端 DB 或正式憑證。
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { seedSql, demoStaffSql, syntheticId } from '../synthetic/members.mjs';
import { clearItems, demoImages, homeDemoSql } from '../synthetic/home-demo.mjs';
import { demoImage } from '../synthetic/covers.mjs';

const DAY = 86400000;
const dateText = date => date.toISOString().slice(0, 10);
const shiftDate = (text, days) => dateText(new Date(Date.parse(text + 'T00:00:00Z') + days * DAY));
const fixtureFriday = '2026-12-25';
const fixtureNow = fixtureFriday + 'T04:00:00.000Z';
const password = () => randomBytes(18).toString('base64url');

// 讓第一場已公布船次永遠在下一個週六（即使今天是週六）。整組展示日期按週平移，維持星期及相對截止日。
export function previewDates(now = new Date()) {
  const today = new Date(dateText(new Date(now.getTime() + 8 * 3600000)) + 'T00:00:00Z');
  const nextSaturday = ((6 - today.getUTCDay() + 7) % 7) || 7;
  const friday = dateText(new Date(today.getTime() + (nextSaturday - 1) * DAY));
  const days = (Date.parse(friday) - Date.parse(fixtureFriday)) / DAY;
  return { friday, days, seedNow: friday + 'T04:00:00.000Z', nextPractice: shiftDate(friday, 1) };
}

function shiftedDemo(sql, days, now) {
  // 只處理 home-demo 的日期（包括 HTML/JSON/公告內的 M/D）；不改正式合成工具、資料庫或生日。
  return sql.replace(/\b202[67]-\d{2}-\d{2}\b/g, date => shiftDate(date, days))
    .replace(/\b(12|1)\/(\d{1,2})(?=（|[、\s]|')/g, (_, month, day) => {
      const date = shiftDate(`${month === '12' ? 2026 : 2027}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`, days);
      return `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
    }).replaceAll(shiftDate(fixtureFriday, days) + 'T04:00:00.000Z', now);
}

export async function createPreview({ port = 0, now = new Date(), memberPassword = process.env.RP_PREVIEW_PASSWORD || password(), setupFixture } = {}) {
  const started = performance.now();
  const { default: worker } = await import('../../dist/server/index.js');
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON');
  const root = new URL('../../drizzle/', import.meta.url);
  for (const name of readdirSync(root).filter(name => name.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(name, root), 'utf8'));
  const dates = previewDates(now), staffNames = ['preview-cap', 'preview-train', 'preview-money', 'preview-office'];
  const staffPasswords = staffNames.map(password);
  db.exec(seedSql({ password: memberPassword, staffPassword: memberPassword, now: dates.seedNow }).replaceAll(dates.seedNow, now.toISOString()));
  db.exec(demoStaffSql({ usernames: staffNames, passwords: staffPasswords, now: now.toISOString() }));
  // home-demo 原本要求沒有賽季的 seed；在全新的記憶體庫移除重疊的 seed 業務項目，保留隊員、船次與基本收費。
  const pattern = (kind, suffix = '*') => syntheticId(kind, 0).slice(0, -12) + suffix;
  db.exec(clearItems({ fee: pattern('fee', '0000000000[12]?'), activity: pattern('activity'), race: syntheticId('race', 3), category: pattern('category'), season: pattern('season'), day: pattern('day') }).join('\n'));
  db.exec("INSERT INTO river_cameras(id,location,name,source_name,source_code,provider,image_url,watch_url,backup_url,description,mode,sort_order,active) VALUES ('pb048','百齡','百齡','','','','https://example.invalid/i','https://example.invalid/w','','','image',1,1)");
  const images = await Promise.all(demoImages.map((_, index) => demoImage(index)));
  const files = new Map(demoImages.map((key, index) => [key, images[index]]));
  db.exec(shiftedDemo(homeDemoSql({ sizes: images.map(image => image.length), now: fixtureNow }), dates.days, now.toISOString()));
  // 測試可在隔離的資料庫準備 OAuth fixture；正式 Worker 不增加任何測試入口。
  if (setupFixture) setupFixture(db);
  const statement = (query, args = []) => {
    const run = () => {
      const handle = db.prepare(query);
      return handle.columns().length ? { results: handle.all(...args).map(row => ({ ...row })), meta: { changes: 0 } } : { results: [], meta: { changes: Number(handle.run(...args).changes) } };
    };
    return { bind: (...values) => statement(query, values), first: column => { const row = run().results[0] ?? null; return column ? row?.[column] ?? null : row; }, all: run, run, raw: () => db.prepare(query).setReturnArrays(true).all(...args) };
  };
  const env = { DB: { prepare: statement, batch: list => { db.exec('BEGIN'); try { const results = list.map(item => item.run()); db.exec('COMMIT'); return results; } catch (error) { db.exec('ROLLBACK'); throw error; } } },
    ATTACHMENTS: { get: async key => files.has(key) ? { body: files.get(key) } : null,
      put: async () => { throw new Error('本機預覽不支援附件寫入'); }, delete: async () => { throw new Error('本機預覽不支援附件刪除'); } }, RP_REGISTRATION: 'invite' };
  // Worker 若嘗試呼叫外部服務，立即失敗；此 adapter 只用於隔離畫面預覽。
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('本機預覽不連外部服務'); };
  let origin;
  const server = createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers)) if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(', ') : value);
      const request = new Request(new URL(req.url, origin), { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
      const response = await worker.fetch(request, env);
      res.statusCode = response.status;
      for (const [key, value] of response.headers) res.setHeader(key, value);
      if (response.headers.getSetCookie().length) res.setHeader('Set-Cookie', response.headers.getSetCookie());
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (error) { console.error('本機預覽：', error.message); res.statusCode = 500; res.end('Local preview error'); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  origin = `http://localhost:${server.address().port}`;
  const credentials = Object.fromEntries(staffNames.map((name, index) => [name, staffPasswords[index]]));
  const login = user => ({ username: user, password: credentials[user] ?? memberPassword });
  return { origin, login, dates, setupMs: Math.round(performance.now() - started), close: async () => { await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }); globalThis.fetch = originalFetch; db.close(); } };
}
