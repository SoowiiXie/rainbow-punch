import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import worker from '../dist/server/index.js';

const sqlite = new DatabaseSync(':memory:');
sqlite.exec('PRAGMA foreign_keys=ON');
for(const file of ['0000_foundation','0001_dispatch','0003_account_metadata','0011_member_serial','0021_fee_management'])
  sqlite.exec(readFileSync(new URL('../drizzle/'+file+'.sql',import.meta.url),'utf8'));
function statement(query,args=[]){
  const run=()=>{
    const h=sqlite.prepare(query);
    const returns=h.columns().length>0;
    const result=returns?h.all(...args):h.run(...args);
    return {results:returns?result.map(row=>({...row})):[],meta:{changes:returns?0:Number(result.changes)}};
  };
  return {bind:(...v)=>statement(query,v),run,all:run,first:()=>run().results[0]??null};
}
const env={DB:{prepare:statement,batch(queries){
  sqlite.exec('BEGIN');
  try{const r=queries.map(q=>q.run());sqlite.exec('COMMIT');return r;}
  catch(e){sqlite.exec('ROLLBACK');throw e;}
}}};
for(const [id,role,token] of [['super','super','a'.repeat(64)],['admin','admin','b'.repeat(64)]]){
  sqlite.prepare('INSERT INTO accounts(id,username,position,role,active,password_hash,must_change) VALUES (?,?,?,?,?,?,?)').run(id,id,id,role,1,'test',0);
  sqlite.prepare('INSERT INTO sessions VALUES (?,?,0,?)').run(createHash('sha256').update(token).digest('hex'),id,Date.now()+3600000);
}
for(const [id,active,serial] of [['m1',1,1],['m2',1,2],['m3',0,3]])
  sqlite.prepare('INSERT INTO dispatch_members(id,name,nickname,preference,active,notes,serial_no) VALUES (?,?,?,?,?,?,?)').run(id,'合成'+id,'暱稱'+id,'',active,'',serial);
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
