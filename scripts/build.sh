#!/usr/bin/env bash
set -euo pipefail

project_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
dist_root="$project_root/dist"

rm -rf "$dist_root"
mkdir -p "$dist_root/server" "$dist_root/.openai"
cat "$project_root"/worker/{index,manage,races,fees,themes,dispatch,sheets,river,export,mcp-schema,mcp,line,pages}.js > "$dist_root/server/index.js"
cat "$project_root/web/dispatch-table.js" >> "$dist_root/server/index.js"
node - "$project_root" "$dist_root/server/index.js" <<'NODE'
const { readFileSync, appendFileSync, readdirSync } = require('node:fs');
const [root, output] = process.argv.slice(2);
for (const [binding, path] of Object.entries({ styles: 'site.css', adminScript: 'admin.js', dispatchScript: 'dispatch.js',
  tableScript: 'dispatch-table.js', riverScript: 'river.js', navigationScript: 'navigation.js',
  raceEntryScript: 'race-entry.js', feeScript: 'fees.js' })) {
  const source = readFileSync(root + '/web/' + path, 'utf8');
  const script = binding === 'riverScript'
    ? source + '\n' + readFileSync(root + '/web/river-weather.js', 'utf8') + '\nvoid loadRiverPage();\n'
    : source;
  appendFileSync(output, '\nconst ' + binding + ' = ' + JSON.stringify(script) + ';\n');
}
const campaignDirectory = root + '/web/campaign/';
const imageTypes = { png: 'image/png', svg: 'image/svg+xml', webp: 'image/webp' };
const campaignAssets = Object.fromEntries(readdirSync(campaignDirectory).map(name => {
  const type = imageTypes[name.split('.').pop()];
  if (!type) throw new Error('Unsupported campaign asset: ' + name);
  return [name, { type, base64: readFileSync(campaignDirectory + name, 'base64') }];
}));
appendFileSync(output, '\nconst campaignAssets = ' + JSON.stringify(campaignAssets) + ';\n');
NODE
cp "$project_root/.openai/hosting.json" "$dist_root/.openai/hosting.json"
cp -R "$project_root/drizzle" "$dist_root/drizzle"


# Workers Builds only: production schema must be current before deploying.
# Do not run remote migrations from local builds or branch previews.
if [[ "${WORKERS_CI:-}" == "1" && "${WORKERS_CI_BRANCH:-}" == "main" ]]; then
  (cd "$project_root" && npx --yes wrangler d1 migrations apply DB --remote)
fi

echo "Built $dist_root"
