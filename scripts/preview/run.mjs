// 用法及限制見 README.md；只會啟動獨立、loopback 的本機站，不使用 Wrangler 帳號或正式站。
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createPreview } from './local.mjs';

const { values: opts } = parseArgs({ options: {
  help: { type: 'boolean' }, serve: { type: 'boolean' }, 'no-build': { type: 'boolean' },
  port: { type: 'string', default: '0' }, lang: { type: 'string', default: 'zh-TW' }, theme: { type: 'string', default: 'light' },
  width: { type: 'string', default: '390' }, height: { type: 'string', default: '844' }, dpr: { type: 'string', default: '2' },
  pages: { type: 'string' }, user: { type: 'string' }, 'wait-for': { type: 'string' }, 'scroll-to': { type: 'string' },
  out: { type: 'string', default: '.preview' },
} });
if (opts.help) { console.log('node scripts/preview/run.mjs [--serve] [--no-build] [--lang zh-TW|en|ja|th|ko] [--theme light|dark] [--width 390 --height 844 --dpr 2] [--pages /home,/calendar] [--user syn-member-001|preview-cap|public] [--wait-for CSS] [--scroll-to CSS] [--out .preview] [--port 8877]\n未指定 --pages 時擷取 README 三聯圖。'); process.exit(0); }
const locales = { 'zh-TW': 'zh-TW', en: 'en-US', ja: 'ja-JP', th: 'th-TH', ko: 'ko-KR' };
// 前端 html lang 用 BCP 47 寫法（繁中 zh-Hant-TW），與 rp_lang 代碼不同；兩種寫法都接受。
const htmlLangs = { 'zh-TW': ['zh-TW', 'zh-Hant-TW'], en: ['en'], ja: ['ja'], th: ['th'], ko: ['ko'] };
if (!locales[opts.lang] || !['light', 'dark'].includes(opts.theme)) throw new Error('不支援的語系或主題，請看 --help');
const width = Number(opts.width), height = Number(opts.height), dpr = Number(opts.dpr), port = Number(opts.port);
if (![width, height].every(n => Number.isInteger(n) && n > 0) || !Number.isFinite(dpr) || dpr <= 0 || !Number.isInteger(port) || port < 0 || port > 65535) throw new Error('尺寸、DPR 或連接埠不正確');
const root = fileURLToPath(new URL('../../', import.meta.url));
const out = resolve(root, opts.out);
const readme = !opts.pages;
const pages = (opts.pages ?? '/home,/dispatch,/connect').split(',').map(path => path.trim());
if (pages.some(path => !path.startsWith('/') || path.startsWith('//') || path.includes('\\'))) throw new Error('只接受本機相對路徑，例如 /home');
if ((opts['wait-for'] || opts['scroll-to']) && pages.length !== 1) throw new Error('--wait-for / --scroll-to 請搭配單一頁面');
const started = performance.now();
if (!opts['no-build']) {
  const result = spawnSync('bash', ['scripts/build.sh'], { cwd: root, stdio: 'inherit' });
  if (result.status !== 0) throw new Error('build 失敗');
}
const preview = await createPreview({ port });
console.log(`本機合成站 ${preview.origin}；初始化 ${(preview.setupMs / 1000).toFixed(2)}s（模擬資料；不連外部服務）`);
if (opts.serve) {
  console.log('僅本機：', preview.login('syn-member-001'), preview.login('preview-cap'));
  console.log('手動瀏覽用；天氣模擬由截圖模式的 Playwright 處理。Ctrl+C 停止。');
  await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  await preview.close();
} else {
  let browser;
  try {
    const require = createRequire(import.meta.url);
    let chromium;
    try { ({ chromium } = require(process.env.RP_PREVIEW_PLAYWRIGHT || 'playwright')); }
    catch { throw new Error('找不到 Playwright。優先沿用環境既有套件，或按 README 的 repo 外安裝方式設定 RP_PREVIEW_PLAYWRIGHT。'); }
    const args = JSON.parse(process.env.RP_PREVIEW_CHROMIUM_ARGS || '[]').filter(arg => arg !== '--single-process');
    browser = await chromium.launch({ headless: true, executablePath: process.env.RP_PREVIEW_CHROMIUM || undefined, args });
    mkdirSync(out, { recursive: true });
    const contexts = new Map();
    async function pageFor(user) {
      if (contexts.has(user)) return contexts.get(user);
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, isMobile: width <= 600, hasTouch: width <= 600, locale: locales[opts.lang], timezoneId: 'Asia/Taipei', colorScheme: opts.theme });
      await context.addCookies([{ name: 'rp_lang', value: opts.lang, url: preview.origin }, { name: 'rp_theme', value: opts.theme, url: preview.origin }]);
      await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === preview.origin) return route.continue();
        if (url.hostname === 'api.open-meteo.com' && url.pathname === '/v1/forecast') {
          const day = url.searchParams.get('start_date') ?? preview.dates.nextPractice;
          const time = Array.from({ length: 24 }, (_, hour) => `${day}T${String(hour).padStart(2, '0')}:00`);
          return route.fulfill({ json: { hourly: { time, weather_code: time.map(() => 2), temperature_2m: time.map((_, i) => i < 9 ? 15 : 17), precipitation_probability: time.map(() => 20), wind_gusts_10m: time.map(() => 10) }, daily: { time: [day], weather_code: [2], temperature_2m_min: [15], temperature_2m_max: [17], precipitation_probability_max: [20], wind_gusts_10m_max: [10] } }, headers: { 'Access-Control-Allow-Origin': '*' } });
        }
        return route.abort(); // 不發送任何對正式站或第三方的請求。
      });
      const page = await context.newPage();
      page.on('pageerror', error => console.error('瀏覽器錯誤：', error.message));
      if (user !== 'public') {
        // 在 localhost 的 Chromium 中以同源 API 正常登入，讓 Secure/HttpOnly Cookie 由瀏覽器接收，不手動改寫標頭。
        await page.goto(preview.origin + '/', { waitUntil: 'domcontentloaded' });
        const result = await page.evaluate(async credentials => {
          const response = await fetch('/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(credentials) });
          return { status: response.status, message: response.ok ? '' : (await response.text()).slice(0, 160) };
        }, preview.login(user));
        if (result.status !== 200) throw new Error(`${user} 登入失敗：${result.status} ${result.message}`);
        if (!(await context.cookies()).some(cookie => cookie.name === '__Host-rp_session')) throw new Error('瀏覽器未接收本機 Secure session cookie');
      }
      contexts.set(user, page);
      return page;
    }
    const captures = [];
    const captureStart = performance.now();
    for (const path of pages) {
      const user = opts.user ?? (path === '/connect' ? 'preview-cap' : 'syn-member-001');
      const page = await pageFor(user);
      await page.goto(preview.origin + path, { waitUntil: 'domcontentloaded' });
      if (new URL(page.url()).origin !== preview.origin || new URL(page.url()).pathname !== new URL(path, preview.origin).pathname) throw new Error(`${path} 轉址至 ${page.url()}，請確認帳號權限或目的頁`);
      const htmlLang = await page.locator('html').getAttribute('lang');
      if (!htmlLangs[opts.lang].includes(htmlLang)) throw new Error(`${path} 語系不符：html lang=${htmlLang}，預期 ${htmlLangs[opts.lang].join(' 或 ')}`);
      if (path === '/home') {
        const home = await page.evaluate(async () => { const response = await fetch('/api/me/home'); if (!response.ok) throw new Error(`首頁 API: ${response.status}`); return response.json(); });
        if (readme && !home.next_practice?.forecast_place) throw new Error('展示首頁缺少練習氣象地點');
        if (home.next_practice?.forecast_place) await page.locator('[data-home-weather] a').waitFor({ timeout: 12000 });
      }
      const selector = opts['wait-for'] ?? (readme && path === '/dispatch' ? '.boat-staff' : readme && path === '/connect' ? 'main h1' : 'main');
      await page.locator(selector).first().waitFor({ timeout: 10000 });
      await page.evaluate(() => document.fonts.ready);
      const scroll = opts['scroll-to'] ?? (readme && path === '/dispatch' ? '.boat-staff' : null);
      if (scroll) await page.locator(scroll).first().evaluate(e => window.scrollBy(0, e.getBoundingClientRect().top - 8));
      const name = `${String(captures.length + 1).padStart(2, '0')}-${path.split('?')[0].replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'public'}.png`;
      const file = join(out, name);
      await page.screenshot({ path: file });
      captures.push(file);
      console.log(`${path} / ${user} → ${file}`);
    }
    if (readme) {
      // 只拼接真實截圖，不重新製作 UI；沿用 README 1500×1043 WebP 版型。
      const page = await browser.newPage();
      const data = await page.evaluate(async sources => {
        const canvas = document.createElement('canvas'); canvas.width = 1500; canvas.height = 1043;
        const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 1500, 1043);
        for (const [i, source] of sources.entries()) {
          const image = new Image(); image.src = source; await image.decode();
          const scale = Math.min(500 / image.width, 1043 / image.height), w = image.width * scale, h = image.height * scale;
          ctx.drawImage(image, i * 500 + (500 - w) / 2, (1043 - h) / 2, w, h);
        }
        return canvas.toDataURL('image/webp', 0.86).split(',')[1];
      }, captures.map(file => 'data:image/png;base64,' + readFileSync(file).toString('base64')));
      const file = join(out, `readme-screens-${opts.lang}.webp`); writeFileSync(file, Buffer.from(data, 'base64')); console.log(`三聯圖 → ${file}`);
    }
    console.log(`截圖及拼圖 ${( (performance.now() - captureStart) / 1000).toFixed(2)}s；總耗時 ${( (performance.now() - started) / 1000).toFixed(2)}s（不含 clone/安裝）`);
  } finally { await browser?.close(); await preview.close(); }
}
