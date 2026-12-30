// 讀取 i18n/*.json，依程式實際用到的 key 產生伺服器與前端的翻譯內容。build.sh 與 tests/i18n.mjs 共用。
const { readFileSync, readdirSync } = require('node:fs');
const { createHash } = require('node:crypto');

const usedKeys = source => new Set([...source.matchAll(/(?<![\w.$])(?:t|msg)\('((?:[^'\\]|\\.)+)'/g)].map(match => match[1].replace(/\\(.)/g, (_, c) => c === 'n' ? '\n' : c)));

function readTexts(root) {
  const languages = JSON.parse(readFileSync(root + '/i18n/languages.json', 'utf8'));
  const texts = {};
  for (const file of readdirSync(root + '/i18n').filter(name => name.endsWith('.json') && name !== 'languages.json').sort()) {
    for (const [key, values] of Object.entries(JSON.parse(readFileSync(root + '/i18n/' + file, 'utf8')))) {
      if (texts[key]) throw new Error('重複的翻譯 key：' + key);
      if (!values[0]) throw new Error('缺少繁體中文：' + key);
      texts[key] = values;
    }
  }
  return { languages, texts };
}

// 缺漏的語言在這裡補上繁體中文，執行時不需再判斷。
function pick(texts, keys, index) {
  return Object.fromEntries([...keys].sort().map(key => {
    if (!Object.hasOwn(texts, key)) throw new Error('程式使用了不存在的翻譯 key：' + key);
    return [key, texts[key][index] || texts[key][0]];
  }));
}

function buildI18n(root, manifest) {
  const { languages, texts } = readTexts(root);
  const read = paths => paths.filter(path => path !== 'modules/synastry/iztro.min.js').map(path => readFileSync(root + '/' + path, 'utf8')).join('\n');
  const { styles, serviceWorkerScript, adminScript, dispatchScript, tableScript, matchScript, matchStyles, ...pages } = manifest.assets;
  const front = usedKeys(read(['shared/i18n-client.js', ...Object.values(pages).flat()]));
  const admin = new Set([...usedKeys(read([...adminScript, ...dispatchScript, ...tableScript]))].filter(key => !front.has(key)));
  // 只給開放的人的文字，不放進任何人都能下載的翻譯檔（modules/match/page.js 送出）。
  const match = new Set([...usedKeys(read(matchScript))].filter(key => !front.has(key)));
  const server = usedKeys(read(manifest.server));
  const runtime = read(['shared/i18n-core.js', 'shared/i18n-client.js']);
  const asset = source => ({ hash: createHash('sha256').update(source).digest('hex').slice(0, 12), source });
  const load = (language, keys, index) => 'i18nLoad(' + JSON.stringify(language) + ', ' + JSON.stringify(pick(texts, keys, index)) + ');\n';
  return {
    keys: { front, admin, server, match }, texts, languages,
    matchTexts: Object.fromEntries(languages.map((language, index) => [language.code, load(language, match, index)])),
    serverTexts: Object.fromEntries(languages.map(({ code }, index) => [code, JSON.stringify(pick(texts, server, index))])),
    assets: Object.fromEntries(languages.map((language, index) => [language.code, {
      front: asset(runtime + '\n' + load(language, front, index)), admin: asset(load(language, admin, index)) }])),
  };
}

module.exports = { buildI18n, pick, readTexts, usedKeys };

// 校對用：node scripts/i18n.cjs review ja [模組]，輸出「代號、繁體中文、該語言」的 Tab 分隔表，可貼進試算表。
if (require.main === module) {
  const [command, code, module] = process.argv.slice(2);
  const { languages, texts } = readTexts(__dirname + '/..');
  const index = languages.findIndex(language => language.code === code);
  if (command !== 'review' || index < 0) throw new Error('用法：node scripts/i18n.cjs review <' + languages.map(language => language.code).join('|') + '> [模組]');
  for (const [key, values] of Object.entries(texts)) if (!module || key.startsWith(module + '.')) console.log([key, values[0], values[index]].map(value => value.replace(/\n/g, '\\n')).join('\t'));
}
