// 合成測試隊員：只輸出 SQL，不連線任何資料庫。所有列以 synthetic- 前綴識別，可整批清除。
//   SYNTHETIC_PASSWORD=... node scripts/synthetic/members.mjs seed [--registered 80] [--unregistered 20] > seed.sql
//   node scripts/synthetic/members.mjs cleanup > cleanup.sql
// 套用方式與注意事項見同目錄 README.md。
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const quote = value => value === null ? 'NULL' : "'" + String(value).replaceAll("'", "''") + "'";
const insert = (table, row) => `INSERT INTO ${table} (${Object.keys(row).join(',')}) VALUES (${Object.values(row).map(quote).join(',')});`;

export function passwordHashOf(password) {
  const salt = randomBytes(16);
  return `pbkdf2-sha256$100000$${salt.toString('hex')}$${pbkdf2Sync(password, salt, 100000, 32, 'sha256').toString('hex')}`;
}

// A 開頭 10 碼；加權和不為 10 的倍數即檢查碼不成立。
export function syntheticNationalId(i) {
  const body = '20000' + String(i).padStart(3, '0');
  const sum = 1 + [...body].reduce((total, digit, index) => total + Number(digit) * (8 - index), 0);
  return 'A' + body + ((10 - sum % 10) + 1) % 10;
}

export function seedSql({ registered = 80, unregistered = 20, password, now = new Date().toISOString() }) {
  if (![registered, unregistered].every(n => Number.isInteger(n) && n >= 0 && n <= 500)) throw new Error('人數須為 0–500 的整數。');
  if (registered && !(typeof password === 'string' && password.length >= 8 && password.length <= 128)) {
    throw new Error('請以環境變數 SYNTHETIC_PASSWORD 提供 8–128 字元的測試密碼。');
  }
  const lines = [];
  for (let i = 1; i <= registered + unregistered; i++) {
    const no = String(i).padStart(3, '0');
    const memberId = 'synthetic-member-' + no;
    lines.push('INSERT INTO dispatch_members (id,name,nickname,weight,preference,active,notes,line_contact_id,instagram_account,serial_no) ' +
      `SELECT ${quote(memberId)},${quote('【模擬】隊員' + no)},${quote('模擬' + no)},${50 + i % 35},'',1,'',${i % 3 ? quote('synthetic-line-' + no) : 'NULL'},${i % 2 ? quote('synthetic.ig.' + no) : 'NULL'},COALESCE(MAX(serial_no),0)+1 FROM dispatch_members;`);
    // 三分之二填有賽務資料，供缺件畫面測試。證號尾數選用檢查碼不成立者，不可能是真實證號。
    if (i % 3) lines.push(insert('member_profiles', { member_id: memberId, contact: '0900000' + no, emergency_contact_name: '【模擬】聯絡人' + no,
      emergency_contact_phone: '0911000' + no, birthday: '1990-01-01', national_id: syntheticNationalId(i), notes: '合成測試資料', created_at: now, updated_at: now }));
    if (i > registered) continue;
    const accountId = 'synthetic-account-' + no;
    lines.push(insert('accounts', { id: accountId, username: 'syn-member-' + no, position: '模擬隊員', role: 'member', member_id: memberId,
      active: 1, password_hash: passwordHashOf(password), must_change: 0, created_at: now, updated_at: now }));
    lines.push(insert('account_line_logins', { account_id: accountId, line_sub: 'SYNTHETIC-U' + no, line_name: '模擬 LINE ' + no,
      line_picture: '/campaign/dragon-boat-icon.svg', linked_at: now }));
  }
  return lines.join('\n') + '\n';
}

// 只刪 synthetic- 前綴的列。合成隊員若已有繳費或參賽照片紀錄，外鍵 RESTRICT 會讓清除失敗，須先人工確認。
export function cleanupSql() {
  const account = "account_id GLOB 'synthetic-account-*'";
  return [
    `DELETE FROM sessions WHERE ${account};`,
    `DELETE FROM account_line_logins WHERE ${account};`,
    `DELETE FROM account_roles WHERE ${account};`,
    `DELETE FROM race_officers WHERE ${account};`,
    "DELETE FROM member_claim_links WHERE member_id GLOB 'synthetic-member-*';",
    "DELETE FROM accounts WHERE id GLOB 'synthetic-account-*';",
    "DELETE FROM dispatch_members WHERE id GLOB 'synthetic-member-*';",
  ].join('\n') + '\n';
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [command, ...rest] = process.argv.slice(2);
  const option = (name, fallback) => rest.includes(name) ? Number(rest[rest.indexOf(name) + 1]) : fallback;
  if (command === 'seed') {
    process.stdout.write(seedSql({ registered: option('--registered', 80), unregistered: option('--unregistered', 20), password: process.env.SYNTHETIC_PASSWORD }));
  } else if (command === 'cleanup') process.stdout.write(cleanupSql());
  else throw new Error('用法：members.mjs seed|cleanup');
}
