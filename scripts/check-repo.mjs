// 零依賴、唯讀；只檢查 Git 追蹤的檔案，不碰本機未提交的秘密，也不連網。
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { posix } from 'node:path';

const root = new URL('../', import.meta.url);
let paths;
try {
  paths = execFileSync('git', ['ls-files', '--cached', '-z'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\0').filter(Boolean);
} catch {
  // 原始碼壓縮包不包含 Git index；正式 GitHub CI 一律有 checkout。
  if (process.env.GITHUB_ACTIONS === 'true') throw new Error('無法取得 Git 追蹤清單。');
  console.log('非 Git checkout，跳過追蹤檔案／文件連結檢查。');
  process.exit(0);
}
const tracked = new Set(paths);
const read = path => readFileSync(new URL(path.split('/').map(encodeURIComponent).join('/'), root), 'utf8');
const report = (problems, message) => {
  if (problems.length) {
    console.error(message + '\n' + problems.map(p => '  ' + p).join('\n'));
    process.exitCode = 1;
  }
};
function forbidden(path) {
  const parts = path.split('/');
  const name = parts.at(-1);
  if (parts.some(p => ['dist', '.wrangler', '.preview', 'node_modules'].includes(p)) || name === 'site.tar.gz') return '可重建產物／本機相依套件';
  if (/\.(?:sqlite3?|db)(?:-(?:wal|shm|journal))?$/i.test(name)) return '本機資料庫';
  if (/^(?:\.env|\.dev\.vars)(?:\.|$)/.test(name) && !/\.(?:example|sample|template)$/.test(name)) return '環境憑證檔';
  if (/\.(?:key|p12|pfx)$/i.test(name) || /^(?:id_rsa|id_ed25519|credentials\.json|service-account\.json)$/i.test(name)) return '私密金鑰／憑證檔';
  return '';
}
// 只辨認少數高信心格式。不得輸出比對到的值；不做泛用 password/token 關鍵字掃描。
const secrets = [
  ['私密金鑰', /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----\s*[A-Za-z0-9+/=]{40,}/],
  ['GitHub 權杖', /\b(?:gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{50,255})\b/],
  ['OpenAI 專案金鑰', /\bsk-(?:proj|svcacct)-[A-Za-z0-9_-]{40,}\b/],
];
function checkFiles() {
  const problems = [];
  for (const path of tracked) {
    const reason = forbidden(path);
    if (reason) { problems.push(path + '：' + reason); continue; }
    // 常見文字檔；圖片、字型、壓縮檔、超大 vendor 檔等不讀。
    if (!/\.(?:[cm]?js|ts|tsx|jsx|jsonc?|ya?ml|toml|ini|conf|md|txt|sql|sh|py|html|css|pem|xml|env|vars|example|sample|template)$/i.test(path) && !/(?:^|\/)\.[^/]+$/.test(path)) continue;
    const file = new URL(path.split('/').map(encodeURIComponent).join('/'), root);
    let bytes;
    try {
      if (!statSync(file).isFile() || statSync(file).size > 2_000_000) continue;
      bytes = readFileSync(file);
    } catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    if (bytes.includes(0)) continue;
    const content = bytes.toString('utf8');
    for (const [label, pattern] of secrets) {
      const match = pattern.exec(content);
      if (match) problems.push(path + ':' + (content.slice(0, match.index).split('\n').length) + '：疑似' + label + '（內容已隱藏）');
    }
  }
  report(problems, '追蹤檔案檢查失敗：不要提交本機資料、憑證或產物。');
  const missing = [];
  for (const path of tracked) {
    if (!/^(?:auth|modules|shared|web|worker)\/.+\.(?:[cm]?js|css|html|json|webmanifest)$/.test(path)) continue;
    let content;
    try { content = read(path); } catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    // pageHead('fees', …) 會組出 /brand/page-fees.svg。
    const names = [...content.matchAll(/\/brand\/([\w-]+\.(?:svg|png|webp|jpe?g|gif|ico))/g)].map(m => m[1])
      .concat([...content.matchAll(/pageHead\('([\w-]+)'/g)].map(m => `page-${m[1]}.svg`));
    for (const name of new Set(names)) if (!tracked.has('web/brand/' + name)) missing.push(path + ' → web/brand/' + name);
  }
  report(missing, '程式引用的圖片沒有加入 Git（正式站會破圖）：請 git add，或修正檔名。');
  if (!problems.length && !missing.length) console.log('追蹤檔案檢查通過。');
}

function linesOf(path) {
  const source = read(path).replace(/<!--[\s\S]*?-->/g, text => text.replace(/[^\n]/g, ' '));
  let fence = null;
  return source.split(/\r?\n/).map((line, i) => {
    const marker = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (marker && !fence) { fence = marker[1]; return ['', i + 1]; }
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && /^\s{0,3}(?:`+|~+)\s*$/.test(line)) fence = null;
      return ['', i + 1];
    }
    return [line, i + 1];
  });
}
const anchors = new Map();
function headings(path) {
  if (anchors.has(path)) return anchors.get(path);
  const result = new Set();
  const lines = linesOf(path);
  for (let i = 0; i < lines.length; i++) {
    const [line] = lines[i];
    for (const explicit of line.matchAll(/<(?:a|h[1-6])\b[^>]*\b(?:id|name)=["']([^"']+)["']/gi)) result.add(explicit[1]);
    let heading = line.match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/)?.[1];
    if (!heading && line.trim() && /^\s{0,3}(?:={2,}|-{2,})\s*$/.test(lines[i + 1]?.[0] ?? '')) heading = line.trim();
    if (!heading) continue;
    const slug = heading.toLowerCase().replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/<[^>]*>/g, '').replace(/[^\p{L}\p{N}\p{M}_\-\s]/gu, '').replace(/\s/g, '-');
    let candidate = slug, suffix = 1;
    while (result.has(candidate)) candidate = slug + '-' + suffix++;
    result.add(candidate);
  }
  anchors.set(path, result);
  return result;
}
function links(path) {
  const result = [];
  for (const [raw, n] of linesOf(path)) {
    // 忽略行內程式碼與 fenced 範例。支援行內連結、圖片、reference 定義及 HTML href/src。
    const line = raw.replace(/(`+)[^`]*?\1/g, '');
    const inline = /\]\(\s*(<[^>]+>|(?:[^()\s]+|\([^()]*\))+)(?:\s+["'][^"']*["'])?\s*\)/g;
    for (const m of line.matchAll(inline)) result.push([m[1].replace(/^<|>$/g, ''), n]);
    const ref = line.match(/^\s{0,3}\[[^\]]+\]:\s*(<[^>]+>|\S+)/);
    if (ref) result.push([ref[1].replace(/^<|>$/g, ''), n]);
    for (const m of line.matchAll(/<(?:a|img)\b[^>]*\b(?:href|src)=["']([^"']+)["']/gi)) result.push([m[1], n]);
  }
  return result;
}
function checkDocs() {
  const problems = [];
  const docs = [...tracked].filter(p => p.endsWith('.md') && !p.startsWith('docs/archive/'));
  for (const path of docs) for (const [link, line] of links(path)) {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(link)) continue; // 外站不查，不產生網路成本。
    const [resource, fragment] = link.split('#', 2);
    let target, anchor;
    try {
      const local = decodeURIComponent(resource.split('?')[0]);
      target = local ? posix.normalize(local.startsWith('/') ? local.slice(1) : posix.join(posix.dirname(path), local)).replace(/\/$/, '') : path;
      anchor = fragment ? decodeURIComponent(fragment) : '';
    } catch { problems.push(path + ':' + line + '：無效連結編碼'); continue; }
    if (target === '.') continue;
    const file = tracked.has(target);
    if (!file && !paths.some(p => p.startsWith(target + '/'))) problems.push(path + ':' + line + '：找不到 ' + target);
    else if (file && anchor && target.endsWith('.md') && !headings(target).has(anchor)) problems.push(path + ':' + line + '：找不到章節 ' + target + '#' + anchor);
  }
  report(problems, '文件內部連結檢查失敗：');
  if (!problems.length) console.log('文件內部連結檢查通過（' + docs.length + ' 份；歷史文件不掃描）。');
}
if (process.argv[2] === 'files') checkFiles();
else if (process.argv[2] === 'docs') checkDocs();
else { checkFiles(); checkDocs(); }
