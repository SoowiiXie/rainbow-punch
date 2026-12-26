// 每週自動 JSON 備份用的獨立 Worker（rainbow-punch-business-backup）。只讀 D1：不接受外部 SQL、不寫入、不碰 R2。
// 內容、部署方式與 Apps Script 的關係見 scripts/backup/README.md；欄位取捨由 tests/business-backup.mjs 檢查。
const tables = [
 ['notices','notices','id,title,body,category,publish_date,link_url,link_label,pinned,visible,created_at,created_by,updated_at,updated_by,viewer_scope,end_date','id'],
 ['cameras','river_cameras','id,location,name,source_name,source_code,provider,image_url,watch_url,backup_url,description,mode,sort_order,active,version','sort_order,id'],
 ['members','dispatch_members','id,serial_no,nickname,weight,preference,active,version,updated_at','id'],
 ['practices','dispatch_practices','id,date,venue,venue_key,starts,ends,notes,version','id'],
 ['boats','dispatch_boats','id,practice_id,name_key,details,seats,version,snapshot_id','id'],
 ['publications','dispatch_publications','id,boat_id,created_at,visible,data','id'],
 ['accounts','accounts','id,username,position,role,active,version,created_at,updated_at','id'],
 ['auditLog','audit_log','id,actor,occurred_at,action,target','id'],
 ['settings','site_settings','key,value','key',"key='dispatch.sheet' OR key GLOB 'dispatch.sheet.alt.*'"],
 ['feeItems','fee_items','id,name,default_amount,active,version,created_at,updated_at,fee_kind','id'],
 ['feeEntries','fee_entries','fee_id,member_id,amount_override,version,created_at,updated_at,paid_at,paid_amount,payment_method_id,payment_method_name,payment_note,bank_last5,review_reason','fee_id,member_id']
];
// v1 是 Apps Script 更新前的格式（前 9 張表）；確認 Apps Script 已改用 v2 後可刪。
const routes={'/api/service-backup.json':['rainbow-punch-business-safe-v1',tables.slice(0,9)],'/api/service-backup-v2.json':['rainbow-punch-business-safe-v2',tables]};
const pick=(obj,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(obj,k)).map(k=>[k,obj[k]]));
const boatFields='id practiceId snapshotId version name kind rows coach coachId helm helmId helmWeight helmPreference training warmup gatherAt warmupAt notes'.split(' ');
const seatFields='memberId name nameKey notes other paddler preference row side weight'.split(' ');
const practiceFields='id date venue venue_key starts ends notes version'.split(' ');
function object(x){const r=typeof x==='string'?JSON.parse(x):x;if(!r||typeof r!=='object'||Array.isArray(r))throw Error('Invalid record');return r;}
function seats(x){const r=typeof x==='string'?JSON.parse(x):x;if(!Array.isArray(r))throw Error('Invalid seats');return r.map(s=>pick(object(s),seatFields));}
function backupBoat(row){return {...pick(row,['id','practice_id','name_key','version','snapshot_id']),details:pick(object(row.details),boatFields),seats:seats(row.seats)};}
function backupPublication(row){const d=object(row.data), b=object(d.boat), p=object(d.practice);return {...pick(row,['id','boat_id','created_at','visible']),data:{boat:{...pick(b,boatFields),seats:seats(b.seats)},practice:pick(p,practiceFields)}};}
function backupSetting(row){return {key:row.key,value:pick(object(row.value),['id','range','label'])};}
function same(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==64||b.length!==64||!/^[a-f0-9]{64}$/.test(a)||!/^[a-f0-9]{64}$/.test(b))return false;let d=0;for(let i=0;i<64;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
async function validKey(key,expected){if(typeof key!=='string'||!(/^[a-f0-9]{64}$/).test(key)||typeof expected!=='string'||!(/^[a-f0-9]{64}$/).test(expected))return false;const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));const hash=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');return same(hash,expected);}
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export default {async fetch(request,env){
 const url=new URL(request.url);
 if(!Object.hasOwn(routes,url.pathname)||url.search)return json({error:'Not found'},404);
 if(!(await validKey(request.headers.get('x-rainbow-backup-key'),env.BACKUP_KEY_HASH)))return json({error:'Unauthorized'},401);
 if(request.method!=='GET')return json({error:'Method not allowed'},405);
 const [format,tables]=routes[url.pathname];
 try {
  const sql=tables.map(([,t,c,order,where])=>'SELECT '+c+' FROM '+t+(where?' WHERE '+where:'')+' ORDER BY '+order);
  const countSql=tables.map(([,t,,,where])=>'(SELECT COUNT(*) FROM '+t+(where?' WHERE '+where:'')+') AS '+t).join(',');
  const all=await env.DB.batch([...sql,'SELECT '+countSql].map(q=>env.DB.prepare(q)));
  if(all.length!==tables.length+1||all.some(r=>!r.success||!Array.isArray(r.results)))throw Error('Incomplete snapshot');
  const counts={},data={};
  for(let i=0;i<tables.length;i++){
   const [k,t,c]=tables[i],rows=all[i].results,n=all[tables.length].results[0]?.[t];
   if(!Number.isSafeInteger(n)||n!==rows.length)throw Error('Count mismatch');
   const safe=rows.map(r=>pick(r,c.split(',')));
   counts[k]=n;data[k]=safe.map(k==='boats'?backupBoat:k==='publications'?backupPublication:k==='settings'?backupSetting:x=>x);
  }
  return json({format,complete:true,counts,tables:data});
 }catch(e){return json({error:'Backup unavailable'},503);}
}};