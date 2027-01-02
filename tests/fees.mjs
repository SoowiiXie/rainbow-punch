import { fixtureMcpHeaders } from './mcp-fixture.mjs';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createHash} from 'node:crypto';
import worker from '../dist/server/index.js';
import { browserI18n } from './i18n-context.mjs';

const sqlite = new DatabaseSync(':memory:');
sqlite.exec('PRAGMA foreign_keys=ON');
for(const file of readdirSync(new URL('../drizzle/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())
  sqlite.exec(readFileSync(new URL('../drizzle/'+file,import.meta.url),'utf8'));
function statement(query,args=[]){
  const run=()=>{
    const h=sqlite.prepare(query);
    const returns=h.columns().length>0;
    const result=returns?h.all(...args):h.run(...args);
    return {results:returns?result.map(row=>({...row})):[],meta:{changes:returns?0:Number(result.changes)}};
  };
  return {bind:(...v)=>statement(query,v),run,all:run,first:()=>run().results[0]??null};
}
const objects=new Map();
const env={ATTACHMENTS:{
  async put(key,bytes){objects.set(key,new Uint8Array(bytes));},
  async get(key){return objects.has(key)?{body:objects.get(key)}:null;},
  async delete(key){objects.delete(key);}
},DB:{prepare:statement,batch(queries){
  sqlite.exec('BEGIN');
  try{const r=queries.map(q=>q.run());sqlite.exec('COMMIT');return r;}
  catch(e){sqlite.exec('ROLLBACK');throw e;}
}}};
for(const [id,role,token] of [['super','super','a'.repeat(64)],['admin','admin','b'.repeat(64)]]){
  sqlite.prepare('INSERT INTO accounts(id,username,position,role,active,password_hash,must_change) VALUES (?,?,?,?,?,?,?)').run(id,id,id,role,1,'test',0);
  sqlite.prepare('INSERT INTO sessions VALUES (?,?,0,?)').run(createHash('sha256').update(token).digest('hex'),id,Date.now()+3600000);
}
for(const [id,active,serial] of [['m1',1,1],['m2',1,2],['m3',0,3]])
  sqlite.prepare('INSERT INTO dispatch_members(id,name,nickname,preference,active,serial_no) VALUES (?,?,?,?,?,?)').run(id,'合成'+id,'暱稱'+id,'',active,serial);
// 隊員帳號：繳費只看登入者本人。
const memberToken=n=>String(n).repeat(64);
for(const n of [1,2,3]){
  sqlite.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,'隊員','member',1,'test',0,?)").run('u'+n,'user-'+n,'m'+n);
  sqlite.prepare('INSERT INTO sessions VALUES (?,?,0,?)').run(createHash('sha256').update(memberToken(n)).digest('hex'),'u'+n,Date.now()+3600000);
}
async function call(path,method='GET',body,role='super',expected=200){
  const headers={'Content-Type':'application/json','Origin':'https://example.test'};
  if(role) headers.Cookie='__Host-rp_session='+ (role==='super'?'a':'b').repeat(64);
  const res=await worker.fetch(new Request('https://example.test/api/admin/fees'+path,{method,headers,...(method==='GET'?{}:{body:JSON.stringify(body??{})})}),env);
  const data=await res.json();
  assert.equal(res.status,expected,JSON.stringify(data));
  return data;
}
await call('','GET',null,null,401);
await call('','GET',null,'admin',403);
await call('/methods','GET',null,'admin',403);
await call('','POST',{name:'合成',default_amount:10,active:true},'admin',403);
assert.deepEqual((await call('/methods')).methods.map(m=>m.name),['銀行轉帳','LINE Pay','其他']);
const {id}=await call('','POST',{name:'合成隊費',default_amount:500,active:true},'super',201);
await call('','POST',{name:'錯誤',default_amount:1.5,active:true},'super',400);
const roster='/'+id+'/entries';
assert.deepEqual((await call(roster)).candidates.map(m=>m.id),['m1','m2']);
await call(roster,'POST',{member_ids:['m3']},'super',400);
assert.equal((await call(roster,'POST',{member_ids:['m1','m2','m1']},'super',201)).added,2);
assert.equal((await call(roster,'POST',{member_ids:['m1']},'super',201)).added,0);
await call(roster+'/m1','PATCH',{amount_override:650,version:1});
await call(roster+'/m1','PATCH',{amount_override:700,version:1},'super',409);
await call('/'+id,'PATCH',{name:'合成新隊費',default_amount:600,active:true,version:1});
assert.deepEqual((await call(roster)).entries.map(e=>e.amount),[650,600]);
assert.equal((await call('')).items[0].total_amount,1250);
await call(roster+'/m1','PATCH',{amount_override:null,version:2});
assert.deepEqual((await call(roster)).entries.map(e=>e.amount),[600,600]);
await call(roster+'/m2','DELETE',{version:1});
assert.deepEqual((await call(roster)).candidates.map(m=>m.id),['m2']);
await call('/methods/bank_transfer','PATCH',{name:'銀行轉帳',instructions:'合成帳號',active:true,version:1});
const custom=await call('/methods','POST',{name:'其他測試方式',instructions:'合成說明',active:true},'super',201);
assert.equal((await call('/methods')).methods.find(m=>m.id===custom.id).instructions,'合成說明');
assert.equal((await call('/methods')).methods.find(m=>m.id==='bank_transfer').instructions,'合成帳號');
await call('/methods/'+custom.id,'PATCH',{name:'其他測試方式',instructions:'',active:false,version:1});
assert.equal((await call('/methods')).methods.find(m=>m.id===custom.id).active,false);
assert.ok(sqlite.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action LIKE 'fee%'").get().n>=8);
assert.equal((await call('')).items[0].member_count,1);
console.log('PASS: fee API permissions, seed methods, create/edit, members/dedup, amount override/reset, removal, method settings, audit.');

async function publicCall(member,query='',method='GET',expected=200){
  const res=await worker.fetch(new Request('https://example.test/api/fees'+query,{method,headers:member?{Cookie:'__Host-rp_session='+memberToken(member)}:{}}),env);
  const data=await res.json();
  assert.equal(res.status,expected,JSON.stringify(data));
  assert.equal(res.headers.get('Cache-Control'),'no-store');
  return data;
}
// 未登入拿不到隊員清單或任何人的繳費資料；登入後指定他人編號也只回本人。
assert.deepEqual(Object.keys(await publicCall(null,'','GET',401)),['error','code']);
await publicCall(null,'?member=1','GET',401);
assert.deepEqual((await publicCall(1)).items,[{id,name:'合成新隊費',fee_kind:'required',amount:600,paid:false,due:600}]);
assert.deepEqual(await publicCall(2,'?member=1'),{member:{serial_no:2,nickname:'暱稱m2'},items:[],methods:[],registration_enabled:false,summary:{count:0,total:0}});
assert.equal((await publicCall(3)).registration_enabled,false,'停用隊員可看自己的紀錄');
await publicCall(1,'','POST',403);
const available=(await publicCall(1)).methods;
assert.deepEqual(available.map(m=>m.id),['bank_transfer','line_pay','other']);
assert.deepEqual(available[0],{id:'bank_transfer',name:'銀行轉帳',instructions:'合成帳號'});
await call(roster+'/m1','PATCH',{amount_override:0,version:3});
assert.equal((await publicCall(1)).items[0].amount,0);
await call('/'+id,'PATCH',{name:'合成新隊費',default_amount:600,active:false,version:2});
assert.deepEqual((await publicCall(1)).items,[]);
const page=await worker.fetch(new Request('https://example.test/fees'),env);
assert.equal(page.status,200);
const html=await page.text();
for(const name of ['fee-summary','fee-details','fee-closed','fee-login','fee-method','fee-amount','fee-other-note','fee-replace','fee-bank-last5','fee-paid-amount'])
  assert.ok(html.includes('id="'+name+'"'),name);
assert.match(html, /src="\/fees\.js\?v=[0-9a-f]{12}"/);
assert.ok(html.includes('尚未開放繳費登記及上傳證明'));
assert.ok(html.includes('type="file"'));assert.ok(html.includes('id="fee-payment-form"'));
assert.equal((await worker.fetch(new Request('https://example.test/fees.js'),env)).status,200);
console.log('PASS: public fee preview, active-only members/items/methods, per-member isolation, zero override, closed registration and no private member data, served page/script.');

const event=await call('','POST',{name:'合成尾牙',default_amount:900,active:true,fee_kind:'voluntary'},'super',201);
assert.equal((await call('')).items.find(i=>i.id===event.id).fee_kind,'voluntary');
assert.ok(!html.includes('fee-query'));
assert.deepEqual((await publicCall(1,'?fee='+event.id)).items,[]);
await call('/'+event.id+'/entries','POST',{member_ids:['m1','m2']},'super',201);
const preview=await publicCall(1,'?fee='+event.id);
assert.deepEqual(preview.items,[{id:event.id,name:'合成尾牙',fee_kind:'voluntary',amount:900,paid:false,due:0}]);
assert.equal(preview.registration_enabled,false);
const png=Uint8Array.of(0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,1);
async function payment({member='1',forged=null,fee=event.id,method='other',amount='900',paidAmount=null,bytes=png,type='image/png',last5='',origin='https://example.test'}={},expected=201){
  const form=new FormData();
  if(forged)form.set('member',forged);form.set('fee_id',fee);form.set('method_id',method);form.set('amount',amount);
  if(paidAmount!==null)form.set('paid_amount',paidAmount);
  form.set('note','合成說明');form.set('bank_last5',last5);if(bytes!==null)form.set('file',new File([bytes],'private-name.png',{type}));
  const res=await worker.fetch(new Request('https://example.test/api/fees',{method:'POST',headers:{Origin:origin,...(member?{Cookie:'__Host-rp_session='+memberToken(member)}:{})},body:form}),env);
  const data=await res.json();
  assert.equal(res.status,expected,JSON.stringify(data));
  return data;
}
await payment({},403);
await payment({member:null},401);
await call('/settings','PATCH',{registration_enabled:true},'admin',403);
await call('/settings','PATCH',{registration_enabled:true});
assert.equal((await publicCall(1)).registration_enabled,true);
await payment({forged:'2'},400);
await payment({origin:'https://elsewhere.test'},403);
await payment({member:'3'},404);
await payment({fee:id},404);
await payment({amount:'901'},409);
await payment({method:custom.id},400);
await payment({bytes:Uint8Array.of(1,2,3)},400);
await payment({bytes:null},400);
await payment({method:'bank_transfer',last5:'00123',bytes:null},400);
await payment({method:'bank_transfer'},400);
await payment({method:'bank_transfer',last5:'1234'},400);
await payment({method:'bank_transfer',last5:'12x45'},400);
await payment({type:'text/plain'},400);
await payment({bytes:new Uint8Array(5*1024*1024+1)},413);
assert.equal(objects.size,0);
assert.deepEqual(await payment(),{ok:true,paid:true});
assert.equal(objects.size,1);
const paid=sqlite.prepare('SELECT * FROM fee_entries WHERE fee_id=? AND member_id=?').get(event.id,'m1');
assert.equal(paid.paid_amount,900);
assert.equal(paid.payment_method_id,'other');
assert.equal(paid.payment_note,'合成說明');
assert.equal(paid.bank_last5,null);
assert.equal(paid.proof_filename,'payment-proof.png');
assert.ok(paid.proof_key.startsWith('fee-proofs/'));
assert.equal((await publicCall(1,'?fee='+event.id)).items[0].paid,true);
assert.equal((await publicCall(2,'?fee='+event.id)).items[0].paid,false);
assert.equal((await publicCall(1,'?fee='+event.id)).methods.length,3);
assert.ok(!JSON.stringify(await publicCall(1)).includes('proof'));
// An invalid replacement must not touch the original record or proof.
await payment({bytes:Uint8Array.of(1,2,3)},400);
assert.equal(objects.size,1);
assert.ok(objects.has(paid.proof_key));
const replacement=Uint8Array.of(...png,2);
assert.deepEqual(await payment({method:'bank_transfer',last5:'00123',bytes:replacement},200),{ok:true,paid:true});
const updated=sqlite.prepare('SELECT * FROM fee_entries WHERE fee_id=? AND member_id=?').get(event.id,'m1');
assert.equal(updated.paid_at,paid.paid_at);
assert.equal(updated.version,paid.version+1);
assert.equal(updated.payment_method_id,'bank_transfer');
assert.equal(updated.bank_last5,'00123');
assert.ok(!JSON.stringify(await publicCall(1)).includes('00123'));
assert.equal((await call('/'+event.id+'/entries')).entries.find(e=>e.member_id==='m1').bank_last5,'00123');
assert.notEqual(updated.proof_key,paid.proof_key);
assert.equal(objects.size,1);
assert.ok(!objects.has(paid.proof_key));
assert.deepEqual(objects.get(updated.proof_key),replacement);
assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM fee_entries WHERE fee_id=? AND member_id=?').get(event.id,'m1').n,1);
assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action='fee.payment_updated'").get().n,1);
// Simulate a concurrent row update after upload, before the guarded D1 write.
const originalPut=env.ATTACHMENTS.put;
env.ATTACHMENTS.put=async (key,bytes,meta)=>{
  await originalPut(key,bytes,meta);
  sqlite.prepare('UPDATE fee_entries SET version=version+1 WHERE fee_id=? AND member_id=?').run(event.id,'m1');
};
await payment({bytes:Uint8Array.of(...png,3)},409);
env.ATTACHMENTS.put=originalPut;
assert.equal(objects.size,1);
assert.ok(objects.has(updated.proof_key));
assert.equal(sqlite.prepare('SELECT proof_key FROM fee_entries WHERE fee_id=? AND member_id=?').get(event.id,'m1').proof_key,updated.proof_key);
await call('/'+event.id+'/entries/m1','DELETE',{version:updated.version+1},'super',409);
const proofURL='https://example.test/api/admin/fees/'+event.id+'/entries/m1/proof';
for(const [token,expected] of [['',401],['b'.repeat(64),403],['a'.repeat(64),200]]){
  const res=await worker.fetch(new Request(proofURL,{headers:{Cookie:token?'__Host-rp_session='+token:''}}),env);
  assert.equal(res.status,expected);
  if(expected===200){assert.deepEqual(new Uint8Array(await res.arrayBuffer()),replacement);assert.equal(res.headers.get('Content-Type'),'image/png');}
}
assert.equal((await call('/'+event.id+'/entries')).entries.find(e=>e.member_id==='m1').has_proof,1);
await payment({method:'line_pay',last5:'99999'},200);
const changed=sqlite.prepare('SELECT * FROM fee_entries WHERE fee_id=? AND member_id=?').get(event.id,'m1');
assert.equal(changed.bank_last5,null);
assert.equal(changed.payment_method_id,'line_pay');
assert.ok(!objects.has(updated.proof_key));
assert.ok(objects.has(changed.proof_key));
await call('/settings','PATCH',{registration_enabled:false});
await payment({member:'2'},403);
await payment({member:'1'},403);
assert.ok(objects.has(changed.proof_key));
assert.equal(objects.size,1);
console.log('PASS: voluntary registration, prefilling, launch switch, payment/proof, replacement and old proof deletion, invalid files, required transfer suffix/attachment, leading zero, non-transfer clearing, unauthorized proof and privacy.');

const paymentPath='/'+event.id+'/entries/m2/payment';
async function finance({version=1,amount='900',method='bank_transfer',last5='00123',bytes=png,type='image/png',role='super',origin='https://example.test'}={},expected=201){
  const form=new FormData();
  form.set('version',String(version));form.set('paid_amount',String(amount));
  form.set('method_id',method);form.set('bank_last5',last5);form.set('note','合成說明');
  if(bytes!==null)form.set('file',new File([bytes],'private-name.png',{type}));
  const headers={Origin:origin};
  if(role) headers.Cookie='__Host-rp_session='+ (role==='super'?'a':'b').repeat(64);
  const res=await worker.fetch(new Request('https://example.test/api/admin/fees'+paymentPath,{method:'POST',headers,body:form}),env);
  const data=await res.json();
  assert.equal(res.status,expected,JSON.stringify(data));
  return data;
}
await finance({role:null},401);
await finance({role:'admin'},403);
await finance({origin:'https://elsewhere.test'},403);
await finance({bytes:null},400);
await finance({last5:''},400);
await finance({amount:'-10'},400);
await finance({bytes:Uint8Array.of(1)},400);
assert.equal(objects.size,1);
// Finance can register closed public collection, with evidence and actual amount.
await finance({amount:'850'});
let manual=sqlite.prepare('SELECT * FROM fee_entries WHERE fee_id=? AND member_id=?').get(event.id,'m2');
assert.equal(manual.paid_amount,850);
assert.equal(manual.bank_last5,'00123');
assert.ok(objects.has(manual.proof_key));
assert.equal((await publicCall(2,'?fee='+event.id)).items[0].paid,true);
let totals=(await call('')).items.find(f=>f.id===event.id);
assert.equal(totals.paid_count,2);
assert.equal(totals.paid_total,1750);
assert.equal(totals.mismatch_count,1);
await finance({version:1,amount:'900',bytes:null},409);
await finance({version:manual.version,amount:'900',bytes:null},200);
let corrected=sqlite.prepare('SELECT * FROM fee_entries WHERE fee_id=? AND member_id=?').get(event.id,'m2');
assert.equal(corrected.paid_amount,900);
assert.equal(corrected.paid_at,manual.paid_at);
assert.equal(corrected.proof_key,manual.proof_key);
assert.equal((await call('')).items.find(f=>f.id===event.id).mismatch_count,0);
await call('/'+event.id+'/entries/m2','PATCH',{amount_override:950,version:corrected.version});
assert.equal((await call('')).items.find(f=>f.id===event.id).mismatch_count,1);
corrected=sqlite.prepare('SELECT * FROM fee_entries WHERE fee_id=? AND member_id=?').get(event.id,'m2');
await finance({version:corrected.version,amount:'950',method:'line_pay',bytes:replacement},200);
let switched=sqlite.prepare('SELECT * FROM fee_entries WHERE fee_id=? AND member_id=?').get(event.id,'m2');
assert.equal(switched.bank_last5,null);
assert.ok(!objects.has(corrected.proof_key));
assert.deepEqual(objects.get(switched.proof_key),replacement);
await call(paymentPath,'DELETE',{version:switched.version},'admin',403);
await call(paymentPath,'DELETE',{version:switched.version-1},'super',409);
await call(paymentPath,'DELETE',{version:switched.version});
const reset=sqlite.prepare('SELECT * FROM fee_entries WHERE fee_id=? AND member_id=?').get(event.id,'m2');
assert.equal(reset.paid_at,null);
assert.equal(reset.paid_amount,null);
assert.equal(reset.proof_key,null);
assert.equal(reset.amount_override,950);
assert.ok(!objects.has(switched.proof_key));
assert.equal(objects.size,1);
assert.equal((await publicCall(2,'?fee='+event.id)).items[0].paid,false);
assert.equal((await call('')).items.find(f=>f.id===event.id).paid_count,1);
assert.equal((await worker.fetch(new Request('https://example.test/api/admin/fees/'+event.id+'/entries/m2/proof',{headers:{Cookie:'__Host-rp_session='+'a'.repeat(64)}}),env)).status,404);
assert.ok(sqlite.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action IN ('fee.payment_manual','fee.payment_corrected','fee.payment_revoked')").get().n>=4);
console.log('PASS: finance authorization, required proof, manual registration, amount mismatch/totals, corrections retaining or replacing proof, stale version, revocation and proof removal.');

await call('/settings','PATCH',{registration_enabled:true});
await payment({member:'2',amount:'950',paidAmount:'-1'},400);
await payment({member:'2',amount:'950',paidAmount:'1.5'},400);
await payment({member:'2',amount:'950',paidAmount:''},400);
await payment({member:'2',amount:'900',paidAmount:'800'},409);
await payment({member:'2',amount:'950',paidAmount:'800',method:'bank_transfer',last5:'00123',bytes:null},400);
await payment({member:'2',amount:'950',paidAmount:'800',method:'bank_transfer',last5:'00123'});
const below=sqlite.prepare('SELECT * FROM fee_entries WHERE fee_id=? AND member_id=?').get(event.id,'m2');
assert.equal(below.amount_override,950);assert.equal(below.paid_amount,800);
assert.equal((await call('')).items.find(i=>i.id===event.id).mismatch_count,1);
await payment({member:'2',amount:'950',paidAmount:'1000',method:'bank_transfer',last5:'00123'},200);
const above=sqlite.prepare('SELECT * FROM fee_entries WHERE fee_id=? AND member_id=?').get(event.id,'m2');
assert.equal(above.paid_amount,1000);
assert.equal(above.amount_override,950);
assert.ok(!objects.has(below.proof_key));
assert.equal((await publicCall(2,'?fee='+event.id)).items[0].amount,950);
assert.ok(!JSON.stringify(await publicCall(2,'?fee='+event.id)).includes('paid_amount'));
const summary=(await call('')).items.find(i=>i.id===event.id);
assert.equal(summary.paid_total,1900);
assert.equal(summary.mismatch_count,1);
await call('/settings','PATCH',{registration_enabled:false});

// The same client-side filter/sort function, without launching a browser.
const adminSource=readFileSync(new URL('../modules/fees/admin.js',import.meta.url),'utf8');
const filter=runInNewContext(readFileSync(new URL('../shared/name-mask.js',import.meta.url),'utf8')+adminSource.slice(adminSource.indexOf('function feeFilterResult('),adminSource.indexOf('function filterFeeEntries('))+'\nfeeFilterResult');
const samples=[
 {dataset:{name:'#001 first',legalName:'王小明',serial:'1',status:'paid',mismatch:'0',method:'line_pay',last5:'',amount:'900',paidAmount:'900'}},
 {dataset:{name:'#002 second',legalName:'王大明',serial:'2',status:'paid',mismatch:'1',method:'bank_transfer',last5:'00123',amount:'950',paidAmount:'1000'}},
 {dataset:{name:'#003 third',legalName:'王明',serial:'3',status:'unpaid',mismatch:'0',method:'',last5:'',amount:'1000',paidAmount:''}},
 {dataset:{name:'#004 fourth',serial:'4',status:'paid',mismatch:'0',method:'line_pay',last5:'',amount:'1200',paidAmount:'1200'}},
];
const ids=result=>Array.from(result.visible,row=>row.dataset.serial);
const state={query:'',filter:'all',methodFilter:'all',sort:'paid_desc'};
assert.deepEqual(ids(filter(samples,state)),['4','2','1','3']);
assert.deepEqual(ids(filter(samples,{...state,sort:'paid_asc'})),['1','2','4','3']);
assert.deepEqual(ids(filter(samples,{...state,sort:'serial'})),['1','2','3','4']);
const line=filter(samples,{...state,methodFilter:'line_pay'});
assert.deepEqual(ids(line),['4','1']);assert.equal(line.total,2100);assert.equal(line.paidCount,2);
assert.deepEqual(ids(filter(samples,{...state,query:'00123'})),['2']);
assert.equal(filter(samples,{...state,filter:'mismatch',methodFilter:'bank_transfer'}).total,1000);
assert.equal(filter(samples,{...state,filter:'unpaid'}).total,0);
assert.equal(filter(samples,{...state,query:'does not match'}).visible.length,0);
for(const [query,expected] of [['王*明',['2','1']],['王＊明',['2','1']],['王○明',['2','1']],['陳*明',[]],['*',[]]]) assert.deepEqual(ids(filter(samples,{...state,query})),expected,query);
console.log('PASS: actual payment amount under/over, required proof, method/last-five filtering, amount sorting and filtered totals.');

// 後台對帳摘要與選人操作：收合不影響篩選資料、證明或編輯權限。
{
const memberSearch = {value:'王*明'}, memberPicker = {innerHTML:''}, memberSelected = {textContent:''};
const feeUI = {
  document: {querySelector: selector=>({'#fee-member-query':memberSearch,'#fee-member-picker':memberPicker,'#fee-member-selected':memberSelected}[selector]),querySelectorAll:()=>[]},
  esc: value=>String(value??'').replace(/[&<>"]/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[char])),
  adminFoldAttrs: key=>'data-admin-fold="'+key+'"'
};
const feesUI=runInNewContext(browserI18n()+readFileSync(new URL('../shared/name-mask.js',import.meta.url),'utf8')+adminSource+readFileSync(new URL('../modules/fees/admin-actions.js',import.meta.url),'utf8')+'\n({feeEntryRow,feeState,feesAdminClick,feeCandidateMatches})',feeUI);
const demoEntry={member_id:'m1',serial_no:1,nickname:'合成甲',name:'王小明',active:true,amount:1000,paid_amount:800,paid_at:'2027-01-01',version:1,payment_method_id:'bank_transfer',payment_method_name:'轉帳',bank_last5:'00123',has_proof:true,review_reason:'amount_changed'};
const entryHtml=feesUI.feeEntryRow(demoEntry,'fee1','required',[], 'activity');
const summary=entryHtml.match(/<summary>([\s\S]*?)<\/summary>/)[1];
assert.match(entryHtml, /<li data-fee-entry[^>]*data-mismatch="1"/);
assert.match(entryHtml, /<details class="admin-fold-row" data-admin-fold="fee-entry:fee1:m1">/);
assert.match(summary,/合成甲（王小明）/);
assert.match(summary,/待財務處理/);assert.match(summary,/1,000/);assert.match(summary,/800/);assert.match(summary,/00123/);
assert.doesNotMatch(summary,/查看證明|data-form|data-action/);
assert.match(entryHtml,/查看證明/);assert.match(entryHtml,/data-action="fee-reviewed"/);assert.match(entryHtml,/data-form="fee-finance"/);
assert.doesNotMatch(entryHtml,/data-form="fee-amount"/,'活動自動應收不開放手動修改');
const unpaidHtml=feesUI.feeEntryRow({...demoEntry,paid_at:null,review_reason:null},'fee2','required',[],null);
assert.match(unpaidHtml,/未繳費/);assert.match(unpaidHtml,/data-form="fee-amount"/);assert.match(unpaidHtml,/data-action="fee-member-remove"/);
feesUI.feeState.candidates=[{id:'a',serial_no:1,name:'王小明',nickname:'甲'},{id:'b',serial_no:2,name:'王大明',nickname:'乙'},{id:'c',serial_no:3,name:'陳小明',nickname:'丙'},{id:'d',serial_no:4,name:'李小明',nickname:'丁'}];
feesUI.feeState.selected.add('d');
await feesUI.feesAdminClick('fee-select-all');
assert.deepEqual([...feesUI.feeState.selected].sort(),['a','b','d'],'只加入搜尋結果，不誤選其他候選並保留先前勾選');
assert.equal(memberSelected.textContent,'已選 3 人');
memberSearch.value='陳*明';
await feesUI.feesAdminClick('fee-select-all');
assert.deepEqual([...feesUI.feeState.selected].sort(),['a','b','c','d']);
await feesUI.feesAdminClick('fee-select-none');
assert.equal(feesUI.feeState.selected.size,0);
assert.equal(memberSelected.textContent,'已選 0 人');
}



// P6: authorized CSV, exact five-digit text, spreadsheet injection mitigation.
sqlite.prepare('UPDATE dispatch_members SET nickname=? WHERE id=?').run('=1+1','m2');
const adminHeader=role=>role?{Cookie:'__Host-rp_session='+ (role==='super'?'a':'b').repeat(64)}:{};
async function exportFee(role) {
  return worker.fetch(new Request('https://example.test/api/admin/fees/'+event.id+'/export',{headers:adminHeader(role)}),env);
}
assert.equal((await exportFee(null)).status,401);
assert.equal((await exportFee('admin')).status,403);
const csvResponse=await exportFee('super');
assert.equal(csvResponse.status,200);
assert.equal(csvResponse.headers.get('Cache-Control'),'no-store');
assert.ok(csvResponse.headers.get('Content-Type').includes('text/csv'));
const csvBytes=new Uint8Array(await csvResponse.arrayBuffer());
assert.deepEqual([...csvBytes.slice(0,3)],[239,187,191]);
const csv=new TextDecoder().decode(csvBytes);
assert.ok(csv.includes('"00123"'));assert.ok(csv.includes('"\'=1+1"'));assert.ok(csv.includes('"950","1000","50"'));
assert.ok(!csv.includes('fee-proofs/'));assert.ok(!csv.includes(above.proof_key));
assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action='fee.exported'").get().n,1);
console.log('PASS: super-only finance CSV, BOM, exact last five, formula escaping, no attachment keys, audit.');

const mcpEnv=env;
async function rpc(method,params,auth='owner'){
  const headers={'Content-Type':'application/json'};
  if(auth==='owner') Object.assign(headers,fixtureMcpHeaders(sqlite,'super'));
  else if(auth) headers.Authorization='Bearer rpa_'+'0'.repeat(64);
  const res=await worker.fetch(new Request('https://example.test/mcp',{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}),mcpEnv);
  return {status:res.status,...await res.json()};
}
const mcp=async(name,args,expected=200)=>{
  const r=await rpc('tools/call',{name,arguments:args});
  const result=JSON.parse(r.result.content[0].text);
  assert.equal(r.result.isError?result.status:200,expected,JSON.stringify(result));
  return result;
};
assert.equal((await rpc('tools/call',{name:'fee_query',arguments:{section:'items'}},null)).status,401);
assert.equal((await rpc('tools/call',{name:'fee_query',arguments:{section:'items'}},'other')).status,401);
assert.ok((await rpc('tools/list')).result.tools.some(t=>t.name==='fee_manage'));
const q=await mcp('fee_query',{section:'entries',fee_id:event.id,status:'mismatch',method_id:'bank_transfer'});
assert.equal(q.total,1);assert.equal(q.items[0].member_id,'m2');assert.equal(q.summary.paid_total,1000);
assert.equal(q.items[0].has_proof,true);
assert.ok(!JSON.stringify(q).includes('00123'));
for(const key of ['name','bank_last5','proof_key','payment_note','proof_filename']) assert.ok(!Object.hasOwn(q.items[0],key));
assert.ok(!(await mcp('fee_query',{section:'methods'})).items.some(m=>Object.hasOwn(m,'instructions')));
await mcp('fee_query',{section:'entries'},400);
await mcp('fee_manage',{action:'remove_member',fee_id:event.id,member_id:'m2',version:above.version},409);
await mcp('fee_manage',{action:'create_item',name:'bad',default_amount:1,paid_amount:1},400);
const mcpItem=await mcp('fee_manage',{action:'create_item',name:'合成 MCP',default_amount:123});
await mcp('fee_manage',{action:'update_item',fee_id:mcpItem.id,version:1,name:'合成 MCP 2'});
await mcp('fee_manage',{action:'update_item',fee_id:mcpItem.id,version:1,name:'stale'},409);
assert.equal((await mcp('fee_manage',{action:'add_members',fee_id:mcpItem.id,member_ids:['m1','m2']})).added,2);
const first=await mcp('fee_query',{section:'entries',fee_id:mcpItem.id,limit:1});
assert.equal(first.nextOffset,1);
await mcp('fee_manage',{action:'set_amount',fee_id:mcpItem.id,member_id:'m1',version:1,amount_override:77});
assert.equal((await mcp('fee_query',{section:'entries',fee_id:mcpItem.id,q:'001'})).items[0].amount,77);
await mcp('fee_manage',{action:'remove_member',fee_id:mcpItem.id,member_id:'m1',version:2});
assert.equal((await mcp('fee_query',{section:'entries',fee_id:mcpItem.id})).total,1);
const business=await worker.fetch(new Request('https://example.test/api/admin/export',{headers:adminHeader('super')}),env);
assert.equal(business.status,200);
const businessData=await business.text();
const dispatch=await worker.fetch(new Request('https://example.test/api/dispatch'),env);
assert.equal(dispatch.status,401);
const mcpExport=await rpc('tools/call',{name:'site_export',arguments:{action:'download'}});
assert.ok(!mcpExport.result.isError);
for(const data of [businessData,await dispatch.text(),JSON.stringify(mcpExport.result),JSON.stringify(await publicCall(2,'?fee='+event.id))])
  for(const secret of ['fee-proofs/','bank_last5','proof_key','paid_amount','fee_entries','00123','合成尾牙'])
    if(secret!=='合成尾牙'||!data.includes('"registration_enabled"')) assert.ok(!data.includes(secret),secret);
console.log('PASS: MCP owner authorization, schema/versions, fee query/write, paid removal protected, private fields excluded from MCP/public dispatch/general backups.');
