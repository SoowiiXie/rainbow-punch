// 以 node:vm 執行前端檔案的測試共用：提供與網頁相同的翻譯執行環境（t、msg、日期格式）。
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
export const root = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
export const manifest = JSON.parse(readFileSync(root + '/scripts/source-manifest.json', 'utf8'));
export const { buildI18n, usedKeys } = require('../scripts/i18n.cjs');
export const i18n = buildI18n(root, manifest);
export const browserI18n = (code = 'zh-TW') => i18n.assets[code].front.source + i18n.assets[code].admin.source;
