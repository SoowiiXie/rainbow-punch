// 由 drizzle/ 的 migration 產生 docs/v2-er-diagram.md。用法：node scripts/schema/er-diagram.mjs [--check]
// 新增資料表時，在 groups 補上所屬模組後重新執行；npm test 會檢查文件與 schema 一致。
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const root = new URL('../../', import.meta.url);
const target = new URL('docs/v2-er-diagram.md', root);
const groups = [
  ['帳號、登入與權限', '阿水', ['accounts', 'account_roles', 'sessions', 'account_password_resets', 'login_limits', 'account_line_logins', 'line_bindings', 'registration_links', 'ai_connections', 'line_registrations', 'privacy_acknowledgements']],
  ['隊員主檔', '阿水', ['dispatch_members', 'member_profiles', 'member_race_attachments', 'race_file_deletions', 'member_claim_links', 'member_tags', 'member_tag_links']],
  ['賽季、意願與出席', '陳龍', ['seasons', 'practice_days', 'practice_intentions', 'practice_intention_exceptions', 'practice_attendance']],
  ['排船', '陳龍', ['dispatch_practices', 'dispatch_boats', 'dispatch_publications']],
  ['划船路線', '阿水', ['row_routes']],
  ['意見信箱', '阿水', ['feedback']],
  ['活動報名', '子賢（內容）、Tom（報名異動與費用）', ['activity_categories', 'activities', 'activity_registrations', 'activity_registration_changes', 'activity_order_lines']],
  ['賽事報名與補件', '陳龍', ['race_events', 'race_officers', 'race_entries', 'race_attachments', 'race_links', 'race_fields', 'race_field_values']],
  ['繳費、收費方案與應收異動', 'Tom', ['fee_items', 'fee_entries', 'fee_methods', 'fee_activities', 'fee_activity_options', 'fee_activity_items', 'fee_activity_item_sizes', 'fee_seasons', 'fee_entry_changes']],
  ['公告', '子賢', ['notice_categories', 'notices']],
  ['內容翻譯', '阿水（機制）、子賢（操作介面）', ['content_translations']],
  ['迷阿論命', '阿水', ['synastry_profiles']],
  ['配對', '阿水', ['match_settings', 'match_access', 'match_people', 'match_profiles', 'match_photos', 'match_swipes', 'match_pairs', 'match_hidden']],
  ['通知、設定、河道與稽核', '阿水', ['notifications', 'push_subscriptions', 'site_settings', 'river_cameras', 'audit_log']],
];

const db = new DatabaseSync(':memory:');
const migrations = readdirSync(new URL('drizzle/', root)).filter(name => name.endsWith('.sql')).sort();
for (const name of migrations) db.exec(readFileSync(new URL('drizzle/' + name, root), 'utf8'));
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(row => row.name);
const grouped = groups.flatMap(([, , names]) => names);
const missing = [...tables.filter(name => !grouped.includes(name)), ...grouped.filter(name => !tables.includes(name))];
if (missing.length) throw new Error('groups 與資料表不一致：' + missing.join('、'));

const columns = name => db.prepare('SELECT * FROM pragma_table_info(?)').all(name);
const foreignKeys = name => db.prepare('SELECT * FROM pragma_foreign_key_list(?) ORDER BY "from"').all(name);
const indexes = name => db.prepare('SELECT * FROM pragma_index_list(?) ORDER BY name').all(name).map(index => ({ ...index, columns: db.prepare('SELECT name FROM pragma_index_info(?)').all(index.name).map(row => row.name ?? '運算式') }));
// 單欄唯一；部分索引只有條件是「該欄 IS NOT NULL」時才等同唯一，其他條件（例如只限未使用的連結）不算。
const uniqueColumns = name => new Set(indexes(name).filter(index => index.unique && index.columns.length === 1 && (!index.partial ||
  new RegExp('WHERE\\s+`?' + index.columns[0] + '`?\\s+IS\\s+NOT\\s+NULL\\s*$', 'i').test(db.prepare('SELECT sql FROM sqlite_master WHERE name=?').get(index.name).sql))).map(index => index.columns[0]));
const relation = (name, key) => {
  const list = columns(name);
  const required = list.find(column => column.name === key.from).notnull;
  const primary = list.filter(column => column.pk).map(column => column.name);
  const single = (primary.length === 1 && primary[0] === key.from) || uniqueColumns(name).has(key.from);
  return `  ${key.table} ${required ? '||' : '|o'}--${single ? 'o|' : 'o{'} ${name} : ${key.from}`;
};
const mermaid = lines => ['```mermaid', 'erDiagram', ...lines, '```'].join('\n');
const entity = name => {
  const keys = new Set(foreignKeys(name).map(key => key.from));
  const unique = uniqueColumns(name);
  return [`  ${name} {`, ...columns(name).map(column => {
    const marks = [column.pk && 'PK', keys.has(column.name) && 'FK', !column.pk && unique.has(column.name) && 'UK'].filter(Boolean).join(', ');
    return `    ${column.type.toLowerCase()} ${column.name}${marks ? ' ' + marks : ''}${column.notnull || column.pk ? '' : ' "可空"'}`;
  }), '  }'];
};

const output = `# 資料庫 ER 圖

本檔由 \`node scripts/schema/er-diagram.mjs\` 依 \`drizzle/\` 的 migration 產生，**請勿手動修改**；\`npm test\` 會檢查是否與 schema 一致。
目前最新 migration：\`${migrations.at(-1)}\`，共 ${tables.length} 張資料表（不含 D1 自己的 \`d1_migrations\`）。欄位意義與設計理由見 [v2-stage7-database.md](archive/v2-stage7-database.md) 與 [v2-architecture.md](v2-architecture.md)。

圖例：\`||\` 必填、\`|o\` 可空、\`o{\` 零或多筆、\`o|\` 最多一筆；線上文字是外鍵欄位。PK 主鍵（多欄同時標示為複合主鍵）、FK 外鍵、UK 單欄唯一。

## 全部關聯

${mermaid(tables.flatMap(name => foreignKeys(name).map(key => relation(name, key))))}

沒有外鍵的資料表：${tables.filter(name => !foreignKeys(name).length && !tables.some(other => foreignKeys(other).some(key => key.table === name))).map(name => '`' + name + '`').join('、')}。

${groups.map(([title, owner, names], index) => `## ${index + 1}. ${title}

負責人：${owner}。

${mermaid([...names.flatMap(entity), ...names.flatMap(name => foreignKeys(name).filter(key => names.includes(key.table)).map(key => relation(name, key)))])}

| 資料表 | 對外的外鍵（刪除時） | 唯一鍵與索引（自動的主鍵索引除外） |
| --- | --- | --- |
${names.map(name => `| \`${name}\` | ${foreignKeys(name).map(key => `${key.from} → ${key.table}.${key.to ?? 'id'}（${key.on_delete}）`).join('<br>') || '—'} | ${indexes(name).filter(item => item.origin !== 'pk').map(item => `${item.unique ? '唯一' : '索引'}（${item.columns.join(', ')}）${item.partial ? '，部分索引' : ''}`).join('<br>') || '—'} |`).join('\n')}`).join('\n\n')}
`;

if (process.argv.includes('--check')) {
  if (readFileSync(target, 'utf8') !== output) { console.error('docs/v2-er-diagram.md 與 migration 不一致，請執行 node scripts/schema/er-diagram.mjs'); process.exit(1); }
  console.log('通過：ER 圖與 ' + migrations.at(-1) + ' 為止的 schema 一致。');
} else { writeFileSync(target, output); console.log('已更新 docs/v2-er-diagram.md（' + tables.length + ' 張資料表）'); }
