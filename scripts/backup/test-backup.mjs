// 備份／還原演練：本機 wrangler（--local）＋合成資料，不連正式站。
// node scripts/backup/test-backup.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, cpSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pbkdf2Sync } from 'node:crypto';
import { wrangler, openDump, referencedObjects, repo } from './common.mjs';

const work = mkdtempSync(join(tmpdir(), 'rp-drill-'));
const run = (script, ...args) => execFileSync(process.execPath, [join(repo, 'scripts/backup', script), ...args], { stdio: 'pipe', encoding: 'utf8' });
function side(name, n) {
  mkdirSync(join(work, name));
  const config = join(work, name, 'wrangler.json');
  writeFileSync(config, JSON.stringify({ name: 'drill', compatibility_date: '2026-12-01',
    d1_databases: [{ binding: 'DB', database_name: 'drill-' + name, database_id: '00000000-0000-0000-0000-00000000000' + n, migrations_dir: join(repo, 'drizzle') }],
    r2_buckets: [{ binding: 'ATTACHMENTS', bucket_name: 'drill-' + name }] }));
  return config;
}
const source = side('src', 1), target = side('dst', 2);
const now = '2026-01-01T00:00:00.000Z', salt = '00112233445566778899aabbccddeeff';
const password = 'synthetic-only-password';
const hash = `pbkdf2-sha256$100000$${salt}$${pbkdf2Sync(password, Buffer.from(salt, 'hex'), 100000, 32, 'sha256').toString('hex')}`;
const bytes = text => Buffer.from('synthetic object ' + text);
const keys = { front: 'race-attachments/members/front.png', photo: 'race-attachments/members/a.png', legacy: 'race-attachments/old/b.pdf', proof: 'fee-proofs/c.jpg', cover: 'activity-covers/d.png', match: 'match-photos/e.jpg' };
const excluded = { deleted: 'race-attachments/members/gone.png', pending: 'race-attachments/members/pending.png', matchGone: 'match-photos/gone.jpg' };
const sql = [
  `INSERT INTO accounts(id,username,position,role,active,password_hash,must_change) VALUES ('a1','drill','演練 O''Hara','super',1,'${hash}',0)`,
  `INSERT INTO account_roles VALUES ('a1','captain')`,
  `INSERT INTO sessions VALUES ('t','a1',0,4102444800000)`,
  `INSERT INTO login_limits VALUES ('x',1,4102444800000)`,
  `INSERT INTO notices(id,title,body,category,publish_date,pinned,visible,created_at,created_by,updated_at,updated_by) VALUES ('n1','多行','第一行\n第二行；含分號','其他','2026-01-01',0,1,'${now}','a','${now}','a')`,
  `INSERT INTO audit_log(actor,occurred_at,action,target,detail) VALUES ('drill','${now}','a','b','{"n":1}'),('drill','${now}','a','c',NULL)`,
  `DELETE FROM audit_log WHERE target='c'`,
  `INSERT INTO site_settings VALUES ('dispatch.namesPublic','1')`,
  `INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES ('m1','合成','演練',62.5,'L',1,'',1),('m2','合成二','二',NULL,'',1,'',2)`,
  `UPDATE accounts SET member_id='m1' WHERE id='a1'`,
  `INSERT INTO dispatch_practices(id,date,venue,venue_key,starts,ends,notes) VALUES ('p1','2026-01-01','大佳','大佳','09:00','10:00','')`,
  `INSERT INTO dispatch_boats(id,practice_id,name_key,details,seats,snapshot_id) VALUES ('b1','p1','甲','{"name":"甲"}','[]','s1')`,
  `INSERT INTO dispatch_publications VALUES ('s1','b1','${now}',1,'{"boat":{}}')`,
  `INSERT INTO river_cameras VALUES ('pb113','a','b','c','d','e','','','','','pending',0,1,1)`,
  `INSERT INTO race_events(id,name,created_at,updated_at) VALUES ('r1','合成賽事','${now}','${now}')`,
  `INSERT INTO race_fields(id,race_id,label,field_type,created_at,updated_at) VALUES ('f1','r1','舊欄位','text','${now}','${now}')`,
  `INSERT INTO race_entries(id,race_id,member_id,group_name,created_at,updated_at) VALUES ('e1','r1','m1','公開組','${now}','${now}')`,
  `INSERT INTO race_field_values(id,entry_id,field_id,value,created_at,updated_at) VALUES ('v1','e1','f1','舊值','${now}','${now}')`,
  `INSERT INTO member_profiles(member_id,contact,birthday,nationality,sex,address,race_data_retention,race_data_cleared_at,notes,created_at,updated_at) VALUES ('m1','demo','2000-01-01','TW','female','合成路 1 號','files','${now}','備註','${now}','${now}')`,
  `UPDATE race_entries SET processing_status='confirmed',confirmed_at='${now}' WHERE id='e1'`,
  `INSERT INTO content_translations(notice_id,language,source_title,source_body,title,body,origin,status,requested_by,created_at,updated_at) VALUES ('n1','en','多行','第一行\n第二行；含分號','Lines','It''s line 1\nline 2','staff','done','a1','${now}','${now}')`,
  `INSERT INTO race_file_deletions(object_key,member_id,requested_at,attempts,last_failed_at) VALUES ('race-attachments/members/gone.png','m1','${now}',2,'${now}')`,
  `INSERT INTO member_race_attachments(id,member_id,kind,object_key,filename,content_type,size,uploaded_by,created_at,updated_at) VALUES ('mf','m1','id_front','${keys.front}','f.png','image/png',${bytes('front').length},'a','${now}','${now}')`,
  `INSERT INTO member_race_attachments(id,member_id,kind,object_key,filename,content_type,size,uploaded_by,created_at,updated_at) VALUES ('mp','m1','id_back','${excluded.pending}','p.png','image/png',${bytes('pending').length},'a','${now}','${now}')`,
  `INSERT INTO race_file_deletions(object_key,member_id,requested_at) VALUES ('${excluded.pending}','m1','${now}')`,
  `INSERT INTO race_links(id,token_hash,race_id,member_id,expires_at,created_by,created_at) VALUES ('l1','${'a'.repeat(64)}','r1','m1','${now}','a','${now}')`,
  `INSERT INTO race_officers VALUES ('r1','a1','drill','${now}')`,
  `INSERT INTO race_attachments(id,entry_id,field_id,object_key,filename,content_type,size,uploaded_by,created_at,updated_at) VALUES ('ra','e1','f1','${keys.legacy}','b.pdf','application/pdf',${bytes('legacy').length},'a','${now}','${now}')`,
  `INSERT INTO member_race_attachments(id,member_id,object_key,filename,content_type,size,uploaded_by,created_at,updated_at) VALUES ('ma','m1','${keys.photo}','a.png','image/png',${bytes('photo').length},'a','${now}','${now}')`,
  `INSERT INTO member_race_attachments(id,member_id,object_key,filename,content_type,size,status,uploaded_by,created_at,updated_at,deleted_at) VALUES ('md','m2','race-attachments/members/gone.png','g.png','image/png',9,'deleted','a','${now}','${now}','${now}')`,
  `INSERT INTO fee_items(id,name,default_amount,created_at,updated_at) VALUES ('i1','合成費用',100,'${now}','${now}')`,
  `INSERT INTO fee_entries(fee_id,member_id,created_at,updated_at,paid_at,paid_amount,payment_method_id,payment_method_name,bank_last5,proof_key,proof_filename,proof_content_type,proof_size) VALUES ('i1','m1','${now}','${now}','${now}',100,'bank_transfer','銀行轉帳','00000','${keys.proof}','c.jpg','image/jpeg',${bytes('proof').length})`,
  `INSERT INTO line_bindings(line_user_id,member_id,bound_at,display_name) VALUES ('U-synthetic','m1','${now}','合成')`,
  `INSERT INTO member_claim_links(id,token_hash,member_id,expires_at,created_by,created_at) VALUES ('c1','${'b'.repeat(64)}','m2','${now}','a','${now}')`,
  `INSERT INTO ai_connections(id,account_id,auth_version,client_name,client_hash,redirect_uri,refresh_hash,created_at) VALUES ('ai1','a1',1,'合成 AI','${'e'.repeat(64)}','https://ai.invalid/callback','${'f'.repeat(64)}','${now}')`,
  `INSERT INTO member_tags(id,name,name_key,color,created_at,updated_at) VALUES ('tag1','合成公開 A','合成公開 a','green','${now}','${now}')`,
  `INSERT INTO member_tag_links VALUES ('tag1','m1')`,
  `INSERT INTO registration_links(id,token_hash,expires_at,created_by,created_at) VALUES ('rl1','${'d'.repeat(64)}','${now}','a','${now}')`,
  `INSERT INTO line_registrations(token_hash,line_sub,claim_id,invite_id,expires_at) VALUES ('${'c'.repeat(64)}','sub-pending','c1','rl1',4102444800000)`,
  `INSERT INTO account_password_resets(token_hash,account_id,line_sub,auth_version,expires_at) VALUES ('${'d'.repeat(64)}','a1','sub-reset',0,4102444800000)`,
  `INSERT INTO notifications(account_id,type,title,body,target_url,event_key,created_at) VALUES ('a1','race.enrolled','合成通知','內容','/race-entry','k1','${now}')`,
  `INSERT INTO push_subscriptions(account_id,endpoint,p256dh,auth,auth_version,session_hash,created_at,updated_at) VALUES ('a1','https://fcm.googleapis.com/synthetic','${'p'.repeat(87)}','${'a'.repeat(22)}',0,'x','${now}','${now}')`,
  `INSERT INTO privacy_acknowledgements(account_id,version,language,acknowledged_at) VALUES ('a1','synthetic-1','zh-TW','${now}')`,
  `INSERT INTO activity_categories(id,name,created_at,updated_at) VALUES ('ac1','合成分類','${now}','${now}')`,
  `INSERT INTO activities(id,kind,category_id,title,start_date,cover_key,cover_type,cover_size,status,registration_closes_at,created_at,updated_at) VALUES ('av1','race','ac1','合成活動','2026-02-01','${keys.cover}','image/png',${bytes('cover').length},'published','${now}','${now}','${now}')`,
  `INSERT INTO content_translations(activity_id,language,source_title,source_body,status,next_attempt_at,created_at,updated_at) VALUES ('av1','th','合成','','pending','${now}','${now}','${now}')`,
  `UPDATE race_events SET activity_id='av1' WHERE id='r1'`,
  `INSERT INTO activity_registrations(activity_id,member_id,status,responded_at,updated_at,updated_by_account_id) VALUES ('av1','m1','joined','${now}','${now}','a1')`,
  `INSERT INTO activity_registration_changes(activity_id,member_id,registration_version,next_status,group_name,source,changed_at,actor_account_id) VALUES ('av1','m1',1,'joined','公開組','link','${now}','a1')`,
  `INSERT INTO seasons(id,name,start_date,end_date,status,deadline_rule_json,created_at,updated_at) VALUES ('se1','合成賽季','2026-01-01','2026-03-31','active','{"mode":"weekly","weekday":3,"time":"23:59"}','${now}','${now}')`,
  `INSERT INTO practice_days(id,season_id,practice_date,venue,closes_at,created_at,updated_at) VALUES ('pd1','se1','2026-01-03','大佳','2026-01-02T00:00:00.000Z','${now}','${now}')`,
  `INSERT INTO practice_intentions(practice_day_id,member_id,response,note,responded_at,updated_at,updated_by_account_id) VALUES ('pd1','m1','maybe','只能到十點；O''Hara','${now}','${now}','a1')`,
  `INSERT INTO practice_attendance(practice_day_id,member_id,expected,status,note,source,version,created_at,updated_at,updated_by_account_id) VALUES ('pd1','m1',1,'excused','合成；理由','roster',2,'${now}','${now}','a1'),('pd1','m2',0,'present','','manual',1,'${now}','${now}',NULL)`,
  `UPDATE practice_days SET attendance_finalized_at='${now}',attendance_finalized_by='a1',attendance_version=3 WHERE id='pd1'`,
  `INSERT INTO practice_intention_exceptions(practice_day_id,member_id,expires_at,granted_by_account_id,created_at) VALUES ('pd1','m2','2026-01-03T00:00:00.000Z','a1','${now}')`,
  `INSERT INTO fee_items(id,name,default_amount,created_at,updated_at) VALUES ('i2','合成活動',0,'${now}','${now}'),('i3','合成賽季 練習費',0,'${now}','${now}')`,
  `INSERT INTO fee_activities(activity_id,mode,fee_id,created_at,updated_at) VALUES ('av1','priced','i2','${now}','${now}')`,
  `INSERT INTO fee_activity_options(id,activity_id,name,amount,created_at,updated_at) VALUES ('fo1','av1','四人房',2400,'${now}','${now}')`,
  `INSERT INTO fee_seasons(season_id,fee_id,daily_rate,season_cap,created_at,updated_at) VALUES ('se1','i3',200,1000,'${now}','${now}')`,
  `INSERT INTO fee_activity_items(id,activity_id,name,amount,created_at,updated_at) VALUES ('fi1','av1','合成商品',600,'${now}','${now}')`,
  `INSERT INTO fee_activity_item_sizes(id,item_id,name,created_at,updated_at) VALUES ('fz1','fi1','M','${now}','${now}')`,
  `INSERT INTO activity_order_lines(activity_id,member_id,registration_version,line_no,item_id,size_id,item_name,size_name,unit_price,quantity) VALUES ('av1','m1',1,0,'fi1','fz1','合成商品','M',600,2)`,
  `UPDATE activity_registrations SET fee_option_id='fo1',fee_option_name='四人房',fee_amount=2400`,
  `INSERT INTO fee_entries(fee_id,member_id,amount_override,review_reason,created_at,updated_at,paid_at,paid_amount) VALUES ('i2','m1',0,'cancelled','${now}','${now}','${now}',2400)`,
  `INSERT INTO fee_entry_changes(fee_id,member_id,previous_amount,next_amount,reason,detail,paid,changed_at,actor_account_id) VALUES ('i2','m1',2400,0,'registration','四人房',1,'${now}','a1')`,
  `INSERT INTO account_line_logins(account_id,line_sub,linked_at) VALUES ('a1','sub-synthetic','${now}')`,
  `INSERT INTO accounts(id,username,position,role,active,password_hash,must_change) VALUES ('a2','drill-2','','member',1,'${hash}',0)`,
  `UPDATE match_settings SET mode='listed'`,
  `INSERT INTO match_access VALUES ('a1')`,
  `INSERT INTO match_people(account_id,ref,closed,reset_on,updated_at) VALUES ('a1','ref-1',0,'2026-01-01','${now}'),('a2','ref-2',0,NULL,'${now}')`,
  `INSERT INTO match_profiles(account_id,label,bio,photo,share_line,share_instagram,consented_at,updated_at) VALUES ('a1','L>R','喜歡划船 🏳️‍🌈','upload',1,0,'${now}','${now}'),('a2',NULL,NULL,'none',0,0,'${now}','${now}')`,
  `INSERT INTO match_photos(object_key,account_id,content_type,size,created_at) VALUES ('${keys.match}','a1','image/jpeg',${bytes('match').length},'${now}'),('match-photos/gone.jpg',NULL,'image/jpeg',9,'${now}')`,
  `INSERT INTO match_swipes VALUES ('a1','a2',1,'${now}'),('a2','a1',1,'${now}')`,
  `INSERT INTO match_pairs VALUES ('a1','a2','pair-1','${now}')`,
  `INSERT INTO feedback VALUES ('fb1','合成意見',NULL,'2026-01-03',0),('fb2','合成意見二','合成','2026-01-04',1)`,
  `INSERT INTO row_routes SELECT 'rr1','2026-01-03','合成船','2026-01-03T00:00:00.000Z','2026-01-03T00:01:00.000Z','[[25.08,121.5,0],[25.081,121.5,60]]',111,60,NULL,(SELECT id FROM dispatch_boats LIMIT 1),'a1','${now}'`,
  `INSERT INTO match_hidden VALUES ('a2','a1','unmatch','${now}')`,
];

try {
  wrangler(['d1', 'migrations', 'apply', 'drill-src', '--local', '--config', source]);
  writeFileSync(join(work, 'data.sql'), sql.join(';\n') + ';\n');
  wrangler(['d1', 'execute', 'drill-src', '--local', '--config', source, '--yes', '--file', join(work, 'data.sql')]);
  for (const [name, key] of Object.entries({...keys, ...excluded})) {
    writeFileSync(join(work, name), bytes(name));
    wrangler(['r2', 'object', 'put', 'drill-src/' + key, '--local', '--config', source, '--file', join(work, name)]);
  }
  const first = join(work, 'backup'), second = join(work, 'backup2');
  run('full-backup.mjs', '--local', '--config', source, '--out', first);
  // 非空 R2、空 D1：必須在任何 D1/R2 寫入前拒絕。
  const dirty = side('dirty', 3);
  wrangler(['r2', 'object', 'put', 'drill-dirty/existing.txt', '--local', '--config', dirty, '--file', join(work, 'front')]);
  assert.throws(() => run('restore.mjs', '--from', first, '--local', '--config', dirty, '--apply'), error => /R2 bucket 不是空的/.test(error.stderr));
  const existing = JSON.parse(wrangler(['d1', 'execute', 'drill-dirty', '--local', '--json', '--config', dirty,
    '--command', "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'"], { capture: true }));
  assert.equal(existing[0].results[0].n, 0, '不得先寫入 D1');
  console.log('通過：非空 R2 在任何 D1 寫入前拒絕');
  run('restore.mjs', '--from', first, '--local', '--config', target, '--apply');
  for (const key of Object.values(excluded)) {
    assert.throws(() => wrangler(['r2', 'object', 'get', 'drill-dst/' + key, '--local', '--config', target, '--file', join(work, 'unexpected')]));
  }
  run('full-backup.mjs', '--local', '--config', target, '--out', second);

  // 結構、欄位、索引、外鍵與每列資料逐一比對（登入階段與限流依設計不還原）。
  const describe = dir => {
    const db = openDump(join(dir, 'd1.sql'));
    const names = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '\\_cf%' ESCAPE '\\' ORDER BY name").all().map(row => row.name);
    return { db, names, tables: Object.fromEntries(names.map(name => [name, {
      columns: db.prepare(`PRAGMA table_info("${name}")`).all(),
      foreignKeys: db.prepare(`PRAGMA foreign_key_list("${name}")`).all(),
      indexes: db.prepare(`PRAGMA index_list("${name}")`).all().map(index => ({ name: index.name, unique: index.unique,
        columns: db.prepare(`PRAGMA index_xinfo("${index.name}")`).all(),
        sql: db.prepare('SELECT sql FROM sqlite_master WHERE name=?').get(index.name)?.sql ?? null }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      sql: db.prepare('SELECT sql FROM sqlite_master WHERE name=?').get(name).sql,
      rows: ['sessions', 'login_limits'].includes(name) ? [] : db.prepare(`SELECT * FROM "${name}"`).all().map(row => JSON.stringify(row)).sort(),
    }])) };
  };
  const a = describe(first), b = describe(second);
  assert.deepEqual(b.tables, a.tables);
  const empty = a.names.filter(name => !['sessions', 'login_limits'].includes(name) && !a.tables[name].rows.length);
  assert.deepEqual(empty, [], '演練資料未涵蓋：' + empty);
  assert.equal(b.db.prepare("SELECT password_hash FROM accounts WHERE id='a1'").get().password_hash, hash);
  const manifest = dir => JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  const objects = dir => manifest(dir).objects.map(item => [item.key, item.type, item.sha256]).sort();
  assert.deepEqual(objects(second), objects(first));
  assert.deepEqual(objects(first).map(item => item[0]), Object.values(keys).sort());
  assert.equal(referencedObjects(b.db).length, 6);
  assert.deepEqual(manifest(first).skipped.map(item => item.key).sort(), Object.values(excluded).sort());
  assert.deepEqual(manifest(first).missing, []);
  console.log(`通過：${a.names.length} 個資料表的欄位、索引、外鍵、資料列與 6 個附件往返一致，密碼雜湊保留。`);

  // 驗證必須能發現缺檔、毀損、不一致。
  const broken = (label, pattern, damage) => {
    const copy = join(work, 'broken');
    rmSync(copy, { recursive: true, force: true });
    cpSync(first, copy, { recursive: true });
    const data = manifest(copy);
    damage(copy, data);
    writeFileSync(join(copy, 'manifest.json'), JSON.stringify(data));
    assert.throws(() => run('restore.mjs', '--from', copy), error => pattern.test(error.stderr), label);
    console.log('通過：發現' + label);
  };
  broken('缺附件檔', /缺少檔案/, (dir, data) => rmSync(join(dir, data.objects[0].file)));
  broken('附件毀損', /校驗不符/, (dir, data) => writeFileSync(join(dir, data.objects[0].file), 'damaged'));
  broken('資料庫檔毀損', /校驗不符/, dir => writeFileSync(join(dir, 'd1.sql'), 'damaged', { flag: 'a' }));
  broken('缺資料庫檔', /缺少檔案/, dir => rmSync(join(dir, 'd1.sql')));
  broken('清單漏列附件', /不在備份中/, (dir, data) => data.objects.pop());
  broken('筆數不符', /筆數與清單不符/, (dir, data) => { data.d1.counts.accounts += 1; });
  assert.throws(() => run('restore.mjs', '--from', first, '--local', '--config', target, '--apply'), error => /不是空的/.test(error.stderr));
  console.log('通過：拒絕寫入非空資料庫');
} finally {
  rmSync(work, { recursive: true, force: true });
}
