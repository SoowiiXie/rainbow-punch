// 後台繳費功能需要 finance 權限；唯一例外是 /status，全體幹部都能讀取誰還沒繳（阿水 2026/12/27 決定）；目前刻意不做介面，留給日後適合展示的地方。
function feeAmount(value, optional = false) {
  if (optional && value === null) return null;
  requireValue(Number.isSafeInteger(value) && value >= 0, 400, msg('fees.amount_due_must_whole_number_nt'));
  return value;
}
function feeActive(value) {
  requireValue(typeof value === 'boolean', 400, msg('common.specify_whether_active_2'));
  return Number(value);
}
function feeView(row) { return { ...row, active: Boolean(row.active) }; }
async function feeItem(db,id) {
  const item = await sql(db,'SELECT * FROM fee_items WHERE id=?',id).first();
  requireValue(item,404,msg('fees.fee_item_not_found'));
  return item;
}
// 自動項目的名單與金額由報名或練習意願計算，不能手動修改；繳款登記、更正與撤銷不受影響。
async function requireManualFee(db,id) {
  const {source}=await sql(db,'SELECT '+feeSourceColumn+' FROM fee_items f WHERE f.id=?',id).first();
  requireValue(!source,409,source==='season'?msg('fees.practice_fees_calculated_from_practice_answers'):msg('fees.charge_comes_from_activity_registration_change'));
}
async function feeManageApi(request,env,method,account,id,section,memberId) {
  const db=env.DB;
  if (id === 'status' && !section && !memberId) {
    requireValue(method==='GET',405,msg('common.action_isnt_available_here'));
    requireStaff(account);
    return json({items:await feeStatus(db)});
  }
  requirePermission(account,'finance');
  if (id === 'seasons') return seasonFeeApi(request,db,method,account,memberId ? '' : section);
  if (id === 'settings' && !section && !memberId) {
    if(method==='GET') return json({registration_enabled:await feeRegistrationEnabled(db)});
    if(method==='PATCH') {
      const body=await bodyOf(request);
      const enabled=feeActive(body.registration_enabled);
      await commitChange(db,sql(db,"INSERT INTO site_settings(key,value) SELECT 'fee_registration_enabled',? WHERE "+actorGuard+" ON CONFLICT(key) DO UPDATE SET value=excluded.value",String(enabled),...actorBindings(account)),account,['fee.settings_updated'],'fee_registration_enabled');
      return json({registration_enabled:Boolean(enabled)});
    }
    throw new RequestError(405,msg('common.action_isnt_available_here'));
  }
  if (id === 'methods') {
    requireValue(!memberId && (!section || /^[a-zA-Z0-9_-]{1,60}$/.test(section)),400,msg('fees.invalid_payment_method'));
    if (!section && method === 'GET') return json({ methods:(await sql(db,
      "SELECT * FROM fee_methods ORDER BY CASE id WHEN 'bank_transfer' THEN 0 WHEN 'line_pay' THEN 1 WHEN 'other' THEN 3 ELSE 2 END,name").all()).results.map(feeView) });
    if ((!section && method === 'POST') || (section && method === 'PATCH')) {
      const body = await bodyOf(request);
      const name = requiredText(body.name,80,msg('fees.payment_method'));
      requireValue(typeof body.instructions === 'string' && body.instructions.length <= 1200,400,msg('fees.payment_instructions_can_up_1200_characters'));
      const active = feeActive(body.active);
      requireValue(!await sql(db,'SELECT id FROM fee_methods WHERE name=? AND id<>?',name,section ?? '').first(),409,msg('fees.payment_method_already_exists'));
      if (!section) {
        const newId = crypto.randomUUID();
        await commitChange(db,sql(db,'INSERT INTO fee_methods (id,name,instructions,active) SELECT ?,?,?,? WHERE '+actorGuard,newId,name,body.instructions.trim(),active,...actorBindings(account)),account,['fee_method.created'],newId);
        return json({id:newId,version:1},201);
      }
      const prior = await sql(db,'SELECT version FROM fee_methods WHERE id=?',section).first();
      requireValue(prior,404,msg('fees.payment_method_not_found'));
      requireValue(body.version === prior.version,409,msg('fees.payment_method_has_been_changed_refresh'));
      await commitChange(db,sql(db,'UPDATE fee_methods SET name=?,instructions=?,active=?,version=version+1 WHERE id=? AND version=? AND '+actorGuard,name,body.instructions.trim(),active,section,prior.version,...actorBindings(account)),account,['fee_method.updated'],section);
      return json({ok:true,version:prior.version+1});
    }
    throw new RequestError(405,msg('common.action_isnt_available_here'));
  }
  if (!id && method === 'GET') {
    const rows = await sql(db,'SELECT f.*,COUNT(e.member_id) AS member_count,COALESCE(SUM(CASE WHEN e.member_id IS NOT NULL THEN COALESCE(e.amount_override,f.default_amount) ELSE 0 END),0) AS total_amount,COUNT(e.paid_at) AS paid_count,COALESCE(SUM(CASE WHEN e.paid_at IS NOT NULL THEN e.paid_amount ELSE 0 END),0) AS paid_total,COALESCE(SUM(CASE WHEN e.paid_at IS NOT NULL AND e.paid_amount<>COALESCE(e.amount_override,f.default_amount) THEN 1 ELSE 0 END),0) AS mismatch_count,COUNT(e.review_reason) AS review_count,'+feeSourceColumn+' FROM fee_items f LEFT JOIN fee_entries e ON e.fee_id=f.id GROUP BY f.id ORDER BY f.active DESC,f.created_at DESC,f.id').all();
    return json({items:rows.results.map(feeView),registration_enabled:await feeRegistrationEnabled(db)});
  }
  if ((!id && method === 'POST') || (id && !section && method === 'PATCH')) {
    const body = await bodyOf(request);
    const name = requiredText(body.name,120,msg('fees.fee_item'));
    const amount = feeAmount(body.default_amount);
    const kind=body.fee_kind ?? (id ? (await feeItem(db,id)).fee_kind : 'required');
    requireValue(['required','voluntary'].includes(kind),400,msg('fees.choose_fee_type'));
    const active = feeActive(body.active);
    const now = timestamp();
    if (!id) {
      const newId = crypto.randomUUID();
      await commitChange(db,sql(db,'INSERT INTO fee_items(id,name,default_amount,active,created_at,updated_at,fee_kind) SELECT ?,?,?,?,?,?,? WHERE '+actorGuard,newId,name,amount,active,now,now,kind,...actorBindings(account)),account,['fee.created'],newId);
      return json({id:newId,version:1},201);
    }
    const prior = await feeItem(db,id);
    requireValue(body.version === prior.version,409,msg('fees.fee_item_has_been_changed_refresh'));
    if (name !== prior.name || amount !== prior.default_amount || kind !== prior.fee_kind) await requireManualFee(db,id);
    await commitChange(db,sql(db,'UPDATE fee_items SET name=?,default_amount=?,active=?,updated_at=?,fee_kind=?,version=version+1 WHERE id=? AND version=? AND '+actorGuard,name,amount,active,now,kind,id,prior.version,...actorBindings(account)),account,['fee.updated'],id);
    return json({ok:true,version:prior.version+1});
  }
  if (id && section === 'entries') {
    const item = await feeItem(db,id);
    if (method !== 'GET') await requireManualFee(db,id);
    if (!memberId && method === 'GET') {
      const entries = await sql(db,'SELECT e.member_id,e.amount_override,COALESCE(e.amount_override,?) AS amount,e.version,e.paid_at,e.updated_at AS payment_updated_at,e.paid_amount,e.payment_method_id,e.payment_method_name,e.payment_note,e.bank_last5,(e.proof_key IS NOT NULL) AS has_proof,e.review_reason,m.serial_no,m.nickname,m.name,m.active FROM fee_entries e JOIN dispatch_members m ON m.id=e.member_id WHERE e.fee_id=? ORDER BY m.active DESC,m.serial_no,m.id',item.default_amount,id).all();
      const candidates = await sql(db,'SELECT id,serial_no,nickname,name FROM dispatch_members m WHERE active=1 AND NOT EXISTS(SELECT 1 FROM fee_entries e WHERE e.fee_id=? AND e.member_id=m.id) ORDER BY serial_no,id',id).all();
      const {source}=await sql(db,'SELECT '+feeSourceColumn+' FROM fee_items f WHERE f.id=?',id).first();
      return json({item:{...feeView(item),source},entries:entries.results,candidates:source?[]:candidates.results,changes:source?await feeEntryChanges(db,id):[]});
    }
    if (!memberId && method === 'POST') {
      const body = await bodyOf(request,64000);
      requireValue(Array.isArray(body.member_ids) && body.member_ids.length>0 && body.member_ids.length<=500 && body.member_ids.every(v=>typeof v==='string' && v.length>0 && v.length<=160),400,msg('fees.tick_valid_members'));
      const ids = [...new Set(body.member_ids)];
      const list = JSON.stringify(ids);
      const count = await sql(db,'SELECT count(*) AS n FROM dispatch_members WHERE active=1 AND id IN (SELECT value FROM json_each(?))',list).first();
      requireValue(count.n===ids.length,400,msg('fees.list_includes_members_who_dont_exist'));
      const now = timestamp();
      const [result] = await db.batch([
        sql(db,'INSERT OR IGNORE INTO fee_entries(fee_id,member_id,created_at,updated_at) SELECT ?,m.id,?,? FROM dispatch_members m WHERE m.active=1 AND m.id IN (SELECT value FROM json_each(?)) AND '+actorGuard,id,now,now,list,...actorBindings(account)),
        sql(db,"INSERT INTO audit_log(actor,occurred_at,action,target) SELECT ?,?,'fee_entry.added',? WHERE changes()>0",account.username,now,id)
      ]);
      return json({ok:true,added:result.meta.changes},201);
    }
    if (memberId && ['PATCH','DELETE'].includes(method)) {
      const body = await bodyOf(request);
      const prior = await sql(db,'SELECT version,paid_at FROM fee_entries WHERE fee_id=? AND member_id=?',id,memberId).first();
      requireValue(prior,404,msg('fees.payment_entry_not_found'));
      requireValue(body.version===prior.version,409,msg('fees.payment_entry_has_been_changed_refresh'));
      if(method==='DELETE') requireValue(!prior.paid_at,409,msg('fees.paid_entries_cant_removed_directly_withdraw'));
      const bindings = [id,memberId,prior.version,...actorBindings(account)];
      const write = method==='DELETE' ? sql(db,'DELETE FROM fee_entries WHERE fee_id=? AND member_id=? AND version=? AND '+actorGuard,...bindings)
        : sql(db,'UPDATE fee_entries SET amount_override=?,updated_at=?,version=version+1 WHERE fee_id=? AND member_id=? AND version=? AND '+actorGuard,feeAmount(body.amount_override,true),timestamp(),...bindings);
      await commitChange(db,write,account,[method==='DELETE'?'fee_entry.removed':'fee_entry.updated'],id);
      return json({ok:true});
    }
  }
  throw new RequestError(405,msg('common.action_isnt_available_here'));
}

// 本人繳費：隊員取自登入帳號，不接受前端指定編號，也不提供隊員清單。
async function feeRegistrationEnabled(db) {
  const row=await sql(db,"SELECT value FROM site_settings WHERE key='fee_registration_enabled'").first();
  return row?.value==='1';
}
function feeIdValid(id) {return typeof id==='string' && /^[a-f0-9-]{36}$/.test(id);}
// 本人項目：網站繳費頁、首頁提醒與 LINE Bot 共用；不含繳款方式、末五碼、備註與證明。
async function memberFees(db,memberId,feeId=null) {
  const {results}=await sql(db,'SELECT f.id,f.name,f.fee_kind,COALESCE(e.amount_override,f.default_amount) AS amount,(e.paid_at IS NOT NULL) AS paid,e.paid_amount,e.review_reason,'+feeSourceColumn+',EXISTS(SELECT 1 FROM fee_entry_changes h WHERE h.fee_id=e.fee_id AND h.member_id=e.member_id AND h.paid=1) AS adjusted,'+
    '(SELECT g.fee_option_name FROM fee_activities a JOIN activity_registrations g ON g.activity_id=a.activity_id WHERE a.fee_id=f.id AND g.member_id=e.member_id) AS option_name,'+
    'CASE WHEN s.season_id IS NOT NULL THEN '+seasonFeeDays('s.season_id','e.member_id')+' END AS days,s.daily_rate,s.season_cap FROM fee_entries e JOIN fee_items f ON f.id=e.fee_id LEFT JOIN fee_seasons s ON s.fee_id=f.id WHERE e.member_id=? AND f.active=1 AND (? IS NULL OR f.id=?) ORDER BY f.created_at DESC,f.id',memberId,feeId,feeId).all();
  return results.map(({id,name,fee_kind,amount,paid,paid_amount,review_reason,source,adjusted,option_name,days,daily_rate,season_cap})=>{
    const item={id,name,fee_kind,amount,paid:Boolean(paid)};
    return {...item,due:feeDue({...item,paid_amount,source}),...(source?{source,review:Boolean(review_reason),adjusted:Boolean(adjusted),
      note:source==='season'?msg('fees.days_day_nt_rate_capped_at',{days,rate:daily_rate,cap:season_cap.toLocaleString('en-US')}):option_name}:{})};
  });
}
// 目前還要繳多少。未登記的必繳項目為全額；自動應收在登記後增加時為差額。
// 手動建立的項目維持原規則：登記過就不再列為待繳，金額不符由財務對帳。自願報名不算欠費。
const feeDue=({fee_kind,paid,amount,paid_amount,source})=>fee_kind!=='required'?0:!paid?amount:source?Math.max(0,amount-paid_amount):0;
const feeOwed=item=>item.due>0;
const feeTotals=items=>({count:items.filter(feeOwed).length,total:items.reduce((sum,item)=>sum+item.due,0)});
// 全體幹部的唯讀繳費狀況：每個必繳項目還有誰沒繳、差多少。不含繳款方式、末五碼、備註與證明。
async function feeStatus(db) {
  const {results}=await sql(db,'SELECT f.id,f.name,f.fee_kind,COALESCE(e.amount_override,f.default_amount) AS amount,(e.paid_at IS NOT NULL) AS paid,e.paid_amount,'+feeSourceColumn+',m.id AS member_id,m.serial_no,m.nickname,m.name AS member_name FROM fee_items f JOIN fee_entries e ON e.fee_id=f.id JOIN dispatch_members m ON m.id=e.member_id '+
    "WHERE f.active=1 AND f.fee_kind='required' ORDER BY f.created_at DESC,f.id,m.serial_no").all();
  const items=new Map();
  for(const row of results) {
    if(!items.has(row.id)) items.set(row.id,{id:row.id,name:row.name,member_count:0,unpaid:[]});
    const item=items.get(row.id),due=feeDue(row);
    item.member_count++;
    if(due>0) item.unpaid.push({member_id:row.member_id,serial_no:row.serial_no,nickname:row.nickname,name:row.member_name,due});
  }
  return [...items.values()];
}
async function memberFeeApi(request,env,url,method,account) {
  const db=env.DB;
  const memberId=requireMemberId(account);
  if(method==='POST') return submitFeePayment(request,env,account,memberId);
  requireValue(method==='GET',405,msg('common.action_isnt_available_here'));
  const feeId=url.searchParams.get('fee');
  if(feeId!==null) requireValue(feeIdValid(feeId),400,msg('fees.invalid_fee_item'));
  const member=await currentMember(db,account);
  // 停用的隊員仍可查看自己的紀錄，但不能登記。
  const registration_enabled=Boolean(member.active) && await feeRegistrationEnabled(db);
  const items=await memberFees(db,memberId,feeId);
  const methods=items.length ? (await sql(db,"SELECT id,name,instructions FROM fee_methods WHERE active=1 ORDER BY CASE id WHEN 'bank_transfer' THEN 0 WHEN 'line_pay' THEN 1 WHEN 'other' THEN 3 ELSE 2 END,name").all()).results : [];
  return json({member:{serial_no:member.serial_no,nickname:member.nickname},items,methods,registration_enabled,summary:feeTotals(items)});
}
// 本人待繳合計；隊員首頁使用，判斷與提醒相同。
async function feeSummary(db,memberId) {
  return feeTotals(await memberFees(db,memberId));
}
// 幹部直接指定應繳、本人還沒登記的款項（隊費、裝備等），首頁做成圖卡。活動與練習費各有自己的位置，不列。
async function memberDues(db,memberId) {
  return (await memberFees(db,memberId)).filter(item=>feeOwed(item)&&!item.source).map(({id,name,due})=>({id,name,due}));
}
async function feeReminder(db,memberId) {
  const items=(await memberFees(db,memberId)).filter(feeOwed);
  if(!items.length) return null;
  const shown=items.slice(0,3).map(i=>i.paid?msg('fees.name_nt_due_difference_contact_finance',{name:i.name,due:i.due.toLocaleString('en-US')}):msg('fees.name_nt_due',{name:i.name,due:i.due.toLocaleString('en-US')}));
  return {key:'fees',title:msg('fees.payments_due_count_item',{count:items.length}),items:items.length>3?[...shown,msg('fees.count_more',{count:items.length-3})]:shown,action:{label:msg('fees.go_payments'),url:'/fees'}};
}
// 只在「未登記→已登記」時通知；重新上傳證明或財務更正不重複通知。登記不等於財務核對入帳，文字須說清楚。
const feeRegisteredNotice=(env,feeId,memberId,name,now,byStaff)=>notify(env,{members:[memberId],type:'fee.registered',
  title:byStaff?'財務已為你登記繳費':'繳費登記已完成',body:'「'+name+'」。這是登記紀錄，不代表財務已核對入帳。',url:'/fees?fee='+feeId,key:'fee.registered:'+feeId+':'+now});
async function submitFeePayment(request,env,account,memberId) {
  const db=env.DB;
  requireSameOrigin(request);
  requireValue(await feeRegistrationEnabled(db),403,msg('fees.payment_reporting_isnt_open_yet'));
  requireValue(request.headers.get('Content-Type')?.split(';')[0]==='multipart/form-data',415,msg('fees.upload_proof_payment'));
  requireDeclaredLength(request,raceAttachmentMaxSize+32768,msg('fees.proof_file_must_5_mb_smaller'));
  let form;
  try{form=await request.formData();}catch{throw new RequestError(400,msg('common.invalid_upload_format'));}
  requireValue(!form.has('member'),400,msg('fees.payments_page_has_been_updated_refresh'));
  const feeId=form.get('fee_id'),methodId=form.get('method_id');
  requireValue(feeIdValid(feeId) && typeof methodId==='string' && methodId.length<=60,400,msg('fees.invalid_fee_item_payment_method'));
  const amountText=form.get('amount');
  requireValue(typeof amountText==='string' && /^\d+$/.test(amountText),400,msg('fees.invalid_amount'));
  const amount=feeAmount(Number(amountText)); // expected amount displayed on the page
  // Older clients omit paid_amount; their registration still defaults to the expected amount.
  const paidText=form.get('paid_amount')??amountText;
  requireValue(typeof paidText==='string' && /^\d+$/.test(paidText),400,msg('fees.amount_paid_must_whole_number_0'));
  const paidAmount=feeAmount(Number(paidText));
  const note=form.get('note')??'';
  requireValue(typeof note==='string' && note.length<=200,400,msg('fees.description_another_method_can_up_200'));
  const entry=await sql(db,'SELECT f.name,e.member_id,e.version,e.paid_at,e.proof_key,COALESCE(e.amount_override,f.default_amount) AS amount,EXISTS(SELECT 1 FROM fee_entry_changes h WHERE h.fee_id=e.fee_id AND h.member_id=e.member_id AND h.paid=1) AS adjusted FROM fee_entries e JOIN fee_items f ON f.id=e.fee_id JOIN dispatch_members m ON m.id=e.member_id WHERE f.id=? AND f.active=1 AND m.active=1 AND m.id=?',feeId,memberId).first();
  requireValue(entry,404,msg('fees.no_matching_fee_item_was_found'));
  requireValue(amount===entry.amount,409,msg('fees.amount_due_has_changed_reload_page'));
  // 每筆應收只存一次繳款登記；登記後應收又變動時，重新上傳會蓋掉原本的金額與證明，改由財務處理。
  requireValue(!entry.paid_at || !entry.adjusted,409,msg('fees.charge_changed_after_reported_payment_report'));
  const paymentMethod=await sql(db,'SELECT id,name,version FROM fee_methods WHERE id=? AND active=1',methodId).first();
  requireValue(paymentMethod,400,msg('fees.choose_active_payment_method'));
  const rawLast5=form.get('bank_last5');
  const bankLast5=methodId==='bank_transfer' && typeof rawLast5==='string' ? rawLast5.trim() : null;
  if(methodId==='bank_transfer') requireValue(bankLast5 && /^[0-9]{5}$/.test(bankLast5),400,msg('fees.for_bank_transfers_enter_last_5'));
  const upload=await feeProofUpload(form.get('file'),env);
  const {bucket,key,filename,contentType,size}=upload;
  const now=timestamp();
  try {
    const [result]=await db.batch([
      sql(db,"UPDATE fee_entries SET paid_at=COALESCE(paid_at,?),paid_amount=?,payment_method_id=?,payment_method_name=?,payment_note=?,bank_last5=?,proof_key=?,proof_filename=?,proof_content_type=?,proof_size=?,updated_at=?,version=version+1 WHERE fee_id=? AND member_id=? AND version=? AND EXISTS(SELECT 1 FROM site_settings WHERE key='fee_registration_enabled' AND value='1') AND EXISTS(SELECT 1 FROM fee_items f WHERE f.id=fee_entries.fee_id AND f.active=1 AND COALESCE(fee_entries.amount_override,f.default_amount)=?) AND EXISTS(SELECT 1 FROM dispatch_members m WHERE m.id=fee_entries.member_id AND m.active=1) AND EXISTS(SELECT 1 FROM fee_methods WHERE id=? AND active=1 AND version=?)",now,paidAmount,methodId,paymentMethod.name,methodId==='other'?note.trim():'',bankLast5,key,filename,contentType,size,now,feeId,entry.member_id,entry.version,amount,methodId,paymentMethod.version),
      sql(db,"INSERT INTO audit_log(actor,occurred_at,action,target) SELECT ?,?,?,? WHERE changes()=1",account.username,now,entry.paid_at?'fee.payment_updated':'fee.payment_submitted',feeId)
    ]);
    requireValue(result.meta.changes===1,409,msg('fees.payment_data_has_changed_reload'));
  }catch(error){
    await feeDiscardUpload(db,upload);
    throw error;
  }
  if(!entry.paid_at) await feeRegisteredNotice(env,feeId,memberId,entry.name,now,false);
  await feeRetireProof(bucket,entry.proof_key,key);
  return json({ok:true,paid:true},entry.paid_at?200:201);
}
async function feeProofApi(request,env,account,method,id,memberId) {
  requirePermission(account,'finance');
  requireValue(method==='GET',405,msg('common.action_isnt_available_here'));
  const row=await sql(env.DB,'SELECT proof_key,proof_filename,proof_content_type,proof_size FROM fee_entries WHERE fee_id=? AND member_id=? AND paid_at IS NOT NULL',id,memberId).first();
  requireValue(row?.proof_key,404,msg('fees.proof_payment_not_found'));
  requireValue(env.ATTACHMENTS,503,msg('fees.proof_payment_storage_isnt_set_up'));
  const obj=await env.ATTACHMENTS.get(row.proof_key);
  requireValue(obj,404,msg('fees.proof_payment_file_not_found'));
  return new Response(obj.body,{headers:{...privateHeaders,'Content-Type':row.proof_content_type,'Content-Length':String(row.proof_size),'Content-Security-Policy':'sandbox','Content-Disposition':(row.proof_content_type.startsWith('image/')?'inline':'attachment')+"; filename*=UTF-8''"+encodeURIComponent(row.proof_filename)}});
}

async function feeProofUpload(file,env) {
  requireValue(file && typeof file.arrayBuffer==='function' && typeof file.size==='number',400,msg('fees.choose_proof_payment'));
  const type=Object.hasOwn(raceAttachmentTypes,file.type)?raceAttachmentTypes[file.type]:null;
  requireValue(type,400,msg('fees.proof_payment_must_jpg_png_pdf'));
  requireValue(file.size>=1 && file.size<=raceAttachmentMaxSize,413,msg('fees.proof_file_must_5_mb_smaller'));
  const bytes=new Uint8Array(await file.arrayBuffer());
  requireValue(bytes.length===file.size && type.magic.every((byte,i)=>bytes[i]===byte),400,msg('fees.proofs_content_doesnt_match_file_type'));
  const filename='payment-proof.'+type.extension;
  const bucket=env.ATTACHMENTS;
  requireValue(bucket && typeof bucket.put==='function' && typeof bucket.get==='function' && typeof bucket.delete==='function',503,msg('fees.proof_payment_storage_isnt_set_up'));
  const key='fee-proofs/'+crypto.randomUUID()+'.'+type.extension;
  await bucket.put(key,bytes,{httpMetadata:{contentType:file.type}});
  return {bucket,key,filename,contentType:file.type,size:bytes.length};
}
async function feeRetireProof(bucket,oldKey,newKey=null) {
  if(!oldKey || oldKey===newKey) return;
  try {await bucket.delete(oldKey);}
  catch {
    try {await bucket.delete(oldKey);}
    catch {console.warn('Unable to remove replaced or revoked fee proof',oldKey);}
  }
}
async function feeDiscardUpload(db,upload) {
  if(!upload) return;
  let retained=true;
  try{retained=Boolean(await sql(db,'SELECT 1 FROM fee_entries WHERE proof_key=?',upload.key).first());}catch{}
  if(!retained) await feeRetireProof(upload.bucket,upload.key);
}

// P5: finance staff correct the same obligation row; there is no approval queue.
async function feeFinanceApi(request,env,account,method,id,memberId) {
  requirePermission(account,'finance');
  const db=env.DB;
  requireValue(['POST','DELETE','PATCH'].includes(method),405,msg('common.action_isnt_available_here'));
  const entry=await sql(db,'SELECT * FROM fee_entries WHERE fee_id=? AND member_id=?',id,memberId).first();
  requireValue(entry,404,msg('fees.payment_entry_not_found'));
  const now=timestamp();
  // 財務看過登記後變動的款項；只取消標記，不改應繳或繳款資料，也不代表已退款或補繳。
  if(method==='PATCH') {
    const body=await bodyOf(request);
    requireValue(body.version===entry.version && body.reviewed===true,409,msg('fees.payment_data_has_changed_refresh'));
    requireValue(entry.review_reason,409,msg('fees.charge_isnt_marked_for_review'));
    await commitChange(db,sql(db,'UPDATE fee_entries SET review_reason=NULL,version=version+1 WHERE fee_id=? AND member_id=? AND version=? AND '+actorGuard,id,memberId,entry.version,...actorBindings(account)),account,['fee.reviewed'],id);
    return json({ok:true});
  }
  if(method==='DELETE') {
    const body=await bodyOf(request);
    requireValue(body.version===entry.version,409,msg('fees.payment_data_has_changed_refresh'));
    requireValue(entry.paid_at,409,msg('fees.theres_no_payment_record'));
    if(entry.proof_key) requireValue(env.ATTACHMENTS && typeof env.ATTACHMENTS.delete==='function',503,msg('fees.proof_payment_storage_isnt_set_up'));
    await commitChange(db,sql(db,'UPDATE fee_entries SET paid_at=NULL,paid_amount=NULL,payment_method_id=NULL,payment_method_name=NULL,payment_note=NULL,bank_last5=NULL,proof_key=NULL,proof_filename=NULL,proof_content_type=NULL,proof_size=NULL,review_reason=NULL,updated_at=?,version=version+1 WHERE fee_id=? AND member_id=? AND version=? AND '+actorGuard,now,id,memberId,entry.version,...actorBindings(account)),account,['fee.payment_revoked'],id,undefined,
      // 已取消報名或取消參加的自動應收，撤銷繳款後就沒有款項可列。
      [sql(db,'DELETE FROM fee_entries WHERE fee_id=? AND member_id=? AND paid_at IS NULL AND amount_override=0 AND (EXISTS(SELECT 1 FROM fee_activities x WHERE x.fee_id=fee_entries.fee_id) OR EXISTS(SELECT 1 FROM fee_seasons x WHERE x.fee_id=fee_entries.fee_id))',id,memberId)]);
    await feeRetireProof(env.ATTACHMENTS,entry.proof_key);
    return json({ok:true,paid:false});
  }
  requireSameOrigin(request);
  requireValue(request.headers.get('Content-Type')?.split(';')[0]==='multipart/form-data',415,msg('fees.payment_form_required'));
  requireDeclaredLength(request,raceAttachmentMaxSize+32768,msg('fees.proof_file_must_5_mb_smaller'));
  let form;
  try{form=await request.formData();}catch{throw new RequestError(400,msg('common.invalid_upload_format'));}
  const version=form.get('version');
  requireValue(typeof version==='string' && /^\d+$/.test(version) && Number(version)===entry.version,409,msg('fees.payment_data_has_changed_refresh'));
  const amountText=form.get('paid_amount');
  requireValue(typeof amountText==='string' && /^\d+$/.test(amountText),400,msg('fees.enter_whole_number_0_more'));
  const amount=feeAmount(Number(amountText));
  const methodId=form.get('method_id');
  requireValue(typeof methodId==='string' && methodId.length<=60,400,msg('fees.choose_payment_method'));
  const chosen=await sql(db,'SELECT id,name,active,version FROM fee_methods WHERE id=?',methodId).first();
  requireValue(chosen && (chosen.active || methodId===entry.payment_method_id),400,msg('fees.choose_active_payment_method'));
  const note=form.get('note')??'';
  requireValue(typeof note==='string' && note.length<=200,400,msg('fees.description_another_method_can_up_200'));
  const raw=form.get('bank_last5');
  const last5=methodId==='bank_transfer' && typeof raw==='string'?raw.trim():null;
  if(methodId==='bank_transfer') requireValue(last5 && /^[0-9]{5}$/.test(last5),400,msg('fees.for_bank_transfers_enter_last_5'));
  const file=form.get('file');
  const hasFile=file && typeof file.arrayBuffer==='function' && (file.size>0 || Boolean(file.name));
  requireValue(hasFile || entry.proof_key,400,msg('fees.choose_proof_payment'));
  const upload=hasFile?await feeProofUpload(file,env):null;
  try {
    await commitChange(db,sql(db,"UPDATE fee_entries SET paid_at=COALESCE(paid_at,?),paid_amount=?,payment_method_id=?,payment_method_name=?,payment_note=?,bank_last5=?,proof_key=?,proof_filename=?,proof_content_type=?,proof_size=?,review_reason=CASE WHEN COALESCE(amount_override,?)=? THEN NULL ELSE review_reason END,updated_at=?,version=version+1 WHERE fee_id=? AND member_id=? AND version=? AND EXISTS(SELECT 1 FROM fee_methods WHERE id=? AND version=? AND (active=1 OR id=fee_entries.payment_method_id)) AND "+actorGuard,now,amount,methodId,chosen.name,methodId==='other'?note.trim():'',last5,upload?.key??entry.proof_key,upload?.filename??entry.proof_filename,upload?.contentType??entry.proof_content_type,upload?.size??entry.proof_size,0,amount,now,id,memberId,entry.version,methodId,chosen.version,...actorBindings(account)),account,[entry.paid_at?'fee.payment_corrected':'fee.payment_manual'],id);
  }catch(error){
    await feeDiscardUpload(db,upload);
    throw error;
  }
  if(!entry.paid_at) await feeRegisteredNotice(env,id,memberId,(await feeItem(db,id)).name,now,true);
  if(upload) await feeRetireProof(upload.bucket,entry.proof_key,upload.key);
  return json({ok:true,paid:true},entry.paid_at?200:201);
}


// Dedicated finance export: never include R2 keys, proof URLs or file contents.
function feeCsvCell(value) {
  let text = String(value ?? '');
  if (typeof value !== 'number' && (/^[\s]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text))) text = "'" + text;
  return '"' + text.replaceAll('"','""') + '"';
}
async function feeCsvExport(env,account,method,id) {
  requirePermission(account,'finance');
  requireValue(method==='GET',405,msg('common.action_isnt_available_here'));
  const {item,entries}=await mcpResponse(await feeManageApi(null,env,'GET',account,id,'entries'));
  const rows=[['流水號','綽號','姓名','狀態','應繳金額','登記金額','差額（登記－應繳）','繳款方式','帳號末五碼','其他說明','更新時間','有證明','待財務處理']];
  for(const e of entries) rows.push([
    e.serial_no,e.nickname,e.name,e.paid_at?(item.fee_kind==='voluntary'?'已報名':'已繳費'):(item.fee_kind==='voluntary'?'未報名':'未繳費'),
    e.amount,e.paid_at?e.paid_amount:null,e.paid_at?e.paid_amount-e.amount:null,e.payment_method_name,e.bank_last5,e.payment_note,e.payment_updated_at,e.has_proof?'是':'否',{cancelled:'登記後取消',amount_changed:'登記後金額變動'}[e.review_reason]??''
  ]);
  await audit(env.DB,account.username,'fee.exported',id).run();
  return new Response('\uFEFF'+rows.map(row=>row.map(feeCsvCell).join(',')).join('\r\n')+'\r\n',{
    headers:{...privateHeaders,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="fee-'+id+'.csv"'}
  });
}
