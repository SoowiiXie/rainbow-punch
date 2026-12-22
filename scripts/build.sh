#!/usr/bin/env bash
set -euo pipefail

project_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
dist_root="$project_root/dist"

rm -rf "$dist_root"
mkdir -p "$dist_root/server" "$dist_root/.openai"
node - "$project_root" "$dist_root/server/index.js" <<'NODE'
const { readFileSync, writeFileSync, appendFileSync, readdirSync } = require('node:fs');
const [root, output] = process.argv.slice(2);
const manifest = JSON.parse(readFileSync(root + '/scripts/source-manifest.json', 'utf8'));
const assemble = paths => paths.map(path => readFileSync(root + '/' + path, 'utf8')).join('\n');
writeFileSync(output, assemble(manifest.server));
for (const [binding, paths] of Object.entries(manifest.assets)) {
  const source = assemble(paths);
  const script = binding === 'riverScript' ? source + '\nvoid loadRiverPage();\n' : source;
  appendFileSync(output, '\nconst ' + binding + ' = ' + JSON.stringify(script) + ';\n');
}
const imageTypes = { png: 'image/png', svg: 'image/svg+xml', webp: 'image/webp' };
// web/campaign 為主題美術；web/app 為加入主畫面與系統通知用的中性圖示。
for (const [binding, folder] of [['campaignAssets', '/web/campaign/'], ['appAssets', '/web/app/']]) {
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
