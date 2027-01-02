#!/usr/bin/env bash
set -euo pipefail

project_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
dist_root="$project_root/dist"

node "$project_root/scripts/check-source-manifest.mjs"

rm -rf "$dist_root"
mkdir -p "$dist_root/server" "$dist_root/.openai"
node - "$project_root" "$dist_root/server/index.js" <<'NODE'
const { readFileSync, writeFileSync, appendFileSync, readdirSync } = require('node:fs');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const contentHash = source => createHash('sha256').update(source).digest('hex').slice(0, 12);
const [root, output] = process.argv.slice(2);
// 建置時寫入 checkout 的 commit；不以目前 main 或部署時間推測。
let deploymentCommit;
try { deploymentCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
catch { deploymentCommit = process.env.WORKERS_CI_COMMIT_SHA || process.env.GITHUB_SHA || 'unknown'; }
if (!/^[a-f0-9]{40}$/.test(deploymentCommit)) deploymentCommit = 'unknown';
if (deploymentCommit === 'unknown' && (process.env.WORKERS_CI_BRANCH === 'main' || process.env.GITHUB_ACTIONS === 'true')) throw new Error('正式建置無法識別 Git commit');
const manifest = JSON.parse(readFileSync(root + '/scripts/source-manifest.json', 'utf8'));
const assemble = paths => paths.map(path => readFileSync(root + '/' + path, 'utf8')).join('\n');
const i18n = require(root + '/scripts/i18n.cjs').buildI18n(root, manifest);
writeFileSync(output, 'const deploymentCommit = ' + JSON.stringify(deploymentCommit) + ';\nconst i18nLanguages = ' + JSON.stringify(i18n.languages) + ';\n' + assemble(manifest.server));
appendFileSync(output, '\nconst i18nServerTexts = ' + JSON.stringify(i18n.serverTexts) + ';\nconst i18nAssets = ' + JSON.stringify(i18n.assets) + ';\nconst i18nMatchTexts = ' + JSON.stringify(i18n.matchTexts) + ';\n');
const compiled = {};
for (const [binding, paths] of Object.entries(manifest.assets)) {
  const source = assemble(paths);
  const script = binding === 'riverScript' ? source + '\nvoid loadRiverPage();\n' : source;
  compiled[binding] = script;
  appendFileSync(output, '\nconst ' + binding + ' = ' + JSON.stringify(script) + ';\n');
}
// 簽署只在已登入頁面的固定行內腳本；不放寬其餘 CSP。
appendFileSync(output, '\nconst headerPrepaintHash = ' + JSON.stringify(createHash('sha256').update(compiled.headerPrepaintScript).digest('base64')) + ';\n');
// 每份樣式各自對應一份深色版；site.css 的變數其他樣式也會用到。
// 網址跟著清單最後一個檔名（模組自己的樣式）；前面可以併入共用的圖示樣式。
const { darkCss } = require(root + '/scripts/dark-css.cjs');
const site = assemble(manifest.assets.styles);
const dark = Object.fromEntries(Object.entries(manifest.assets).filter(([binding, paths]) => binding !== 'pageTransitionStyles' && paths.at(-1).endsWith('.css')).map(([binding, paths]) =>
  ['/dark/' + paths.at(-1).split('/').pop(), binding === 'styles' ? darkCss(site) + '\n' + assemble(['shared/dark-fixes.css']) : darkCss(assemble(paths), site)]));
appendFileSync(output, '\nconst darkStyles = ' + JSON.stringify(dark) + ';\n');
// 公開且不含個資的 JS/CSS 才能使用長期快取；受限或依請求生成的資源仍由原路由供應。
const publicEntries = [];
for (const [path, binding] of Object.entries(manifest.publicAssets)) {
  if (!Object.hasOwn(compiled, binding)) throw new Error('Missing bundle: ' + binding);
  publicEntries.push(JSON.stringify(path) + ': {source:' + binding + ',hash:' + JSON.stringify(contentHash(compiled[binding])) + '}');
  const darkPath = '/dark' + path;
  if (Object.hasOwn(dark, darkPath)) publicEntries.push(JSON.stringify(darkPath) + ': {source:darkStyles[' + JSON.stringify(darkPath) + '],hash:' + JSON.stringify(contentHash(dark[darkPath])) + '}');
}
appendFileSync(output, '\nconst publicAssets = {' + publicEntries.join(',') + '};\n');

const imageTypes = { png: 'image/png', svg: 'image/svg+xml', webp: 'image/webp' };
// web/brand 為隊徽與載入圖示；web/app 為加入主畫面與系統通知用的中性圖示。
for (const [binding, folder] of [['brandAssets', '/web/brand/'], ['appAssets', '/web/app/']]) {
  const images = Object.fromEntries(readdirSync(root + folder).map(name => {
    const type = imageTypes[name.split('.').pop()];
    if (!type) throw new Error('Unsupported image asset: ' + folder + name);
    return [name, { type, base64: readFileSync(root + folder + name, 'base64') }];
  }));
  appendFileSync(output, '\nconst ' + binding + ' = ' + JSON.stringify(images) + ';\n');
}
NODE
cp "$project_root/.openai/hosting.json" "$dist_root/.openai/hosting.json"
cp -R "$project_root/drizzle" "$dist_root/drizzle"


# Workers Builds only: production schema must be current before deploying.
# Do not run remote migrations from local builds or branch previews.
if [[ "${WORKERS_CI:-}" == "1" && "${WORKERS_CI_BRANCH:-}" == "main" ]]; then
  (cd "$project_root" && npx --yes wrangler d1 migrations apply DB --remote)
fi

echo "Built $dist_root"
