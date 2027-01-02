// 保留原本測試順序；新登記的 test:* 自動加入，manifest 已由 build 執行。
// 預設短輸出與第一個失敗的重跑指令；需要完整效能數值或過程用 npm test -- --verbose。
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const root = new URL('../', import.meta.url);
const { scripts } = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
const order = ["test:repo", "test:docs", "build", "validate", "test:migrations", "test:contracts", "test:i18n", "test:form-fields", "test:bundle-names", "test:dispatch", "test:river", "test:races", "test:race-data", "test:fees", "test:billing", "test:orders", "test:line", "test:line-login", "test:site", "test:translation", "test:river-weather", "test:accounts", "test:members", "test:permissions", "test:portal", "test:training", "test:activities", "test:member-list-view", "test:calendar", "test:lineup", "test:attendance", "test:attendance-stats", "test:live-rate-view", "test:audit", "test:home", "test:line-training", "test:notifications", "test:push", "test:schedule", "test:match", "test:synastry", "test:breakfast", "test:routes", "test:feedback", "test:routes-view", "test:beta-data", "test:home-demo", "test:cleanup", "test:connect", "test:integration", "test:load", "test:scale", "test:schema", "test:business-backup"];
const steps = [...new Set([...order, ...Object.keys(scripts).filter(name => name.startsWith('test:') && name !== 'test:manifest')])];
const verbose = process.argv.includes('--verbose');
const npmCli = process.env.npm_execpath;
const command = npmCli ? process.execPath : 'npm';
const args = npmCli ? [npmCli, 'run', '--silent'] : ['run', '--silent'];
let passed = 0;
const started = Date.now();
for (const step of steps) {
  const result = spawnSync(command, [...args, step], { cwd: root, encoding: 'utf8', stdio: verbose ? 'inherit' : ['ignore', 'pipe', 'pipe'], maxBuffer: 8 * 1024 * 1024 });
  if (result.status !== 0 || result.error) {
    console.error('失敗：' + step + '（已通過 ' + passed + '/' + steps.length + '）');
    if (!verbose) {
      const output = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
      // 保留最先出現的錯誤和尾端堆疊，避免整份 log 塞進模型。
      if (output.length <= 6000) console.error(output);
      else console.error(output.slice(0, 3000) + '\n…（中間輸出已省略）…\n' + output.slice(-3000));
    }
    if (result.error) console.error(result.error.message);
    if (result.signal) console.error('訊號：' + result.signal);
    console.error('單獨重跑：npm run ' + step + '；完整輸出：npm test -- --verbose');
    process.exit(result.status || 1);
  }
  passed++;
  console.log('通過：' + step);
}
console.log('全部通過：' + passed + '/' + steps.length + ' 步驟（' + ((Date.now() - started) / 1000).toFixed(1) + ' 秒）');
