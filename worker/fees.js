// P2: only super admins manage obligations and collection settings.
function feeAmount(value, optional = false) {
  if (optional && value === null) return null;
  requireValue(Number.isSafeInteger(value) && value >= 0, 400, '應繳金額須為非負整數（新台幣元）。');
  return value;
}
function feeActive(value) {
  requireValue(typeof value === 'boolean', 400, '請指定啟用狀態。');
  return Number(value);
}
function feeView(row) { return { ...row, active: Boolean(row.active) }; }
async function feeItem(db,id) {
  const item = await sql(db,'SELECT * FROM fee_items WHERE id=?',id).first();
  requireValue(item,404,'找不到收費項目。');
  return item;
}
async function feeManageApi(request,db,method,account,id,section,memberId) {
  requireValue(account.role === 'super',403,'僅超級管理員可管理繳費項目。');
  if (id === 'methods') {
    requireValue(!memberId && (!section || /^[a-zA-Z0-9_-]{1,60}$/.test(section)),400,'繳款方式格式有誤。');
    if (!section && method === 'GET') return json({ methods:(await sql(db,
      "SELECT * FROM fee_methods ORDER BY CASE id WHEN 'bank_transfer' THEN 0 WHEN 'line_pay' THEN 1 WHEN 'other' THEN 3 ELSE 2 END,name").all()).results.map(feeView) });
    if ((!section && method === 'POST') || (section && method === 'PATCH')) {
      const body = await bodyOf(request);
      const name = requiredText(body.name,80,'繳款方式');
      requireValue(typeof body.instructions === 'string' && body.instructions.length <= 1200,400,'收款資訊最多 1200 字。');
      const active = feeActive(body.active);
      requireValue(!await sql(db,'SELECT id FROM fee_methods WHERE name=? AND id<>?',name,section ?? '').first(),409,'已有相同的繳款方式。');
      if (!section) {
        const newId = crypto.randomUUID();
        await commitChange(db,sql(db,'INSERT INTO fee_methods (id,name,instructions,active) SELECT ?,?,?,? WHERE '+actorGuard,newId,name,body.instructions.trim(),active,...actorBindings(account)),account,['fee_method.created'],newId);
        return json({id:newId,version:1},201);
      }
      const prior = await sql(db,'SELECT version FROM fee_methods WHERE id=?',section).first();
      requireValue(prior,404,'找不到繳款方式。');
      requireValue(body.version === prior.version,409,'繳款方式已修改，請重新整理。');
      await commitChange(db,sql(db,'UPDATE fee_methods SET name=?,instructions=?,active=?,version=version+1 WHERE id=? AND version=? AND '+actorGuard,name,body.instructions.trim(),active,section,prior.version,...actorBindings(account)),account,['fee_method.updated'],section);
      return json({ok:true,version:prior.version+1});
    }
    throw new RequestError(405,'此操作不適用。');
  }
  if (!id && method === 'GET') {
    const rows = await sql(db,'SELECT f.*,COUNT(e.member_id) AS member_count,COALESCE(SUM(CASE WHEN e.member_id IS NOT NULL THEN COALESCE(e.amount_override,f.default_amount) ELSE 0 END),0) AS total_amount FROM fee_items f LEFT JOIN fee_entries e ON e.fee_id=f.id GROUP BY f.id ORDER BY f.active DESC,f.created_at DESC,f.id').all();
    return json({items:rows.results.map(feeView)});
  }
  if ((!id && method === 'POST') || (id && !section && method === 'PATCH')) {
    const body = await bodyOf(request);
    const name = requiredText(body.name,120,'收費項目');
    const amount = feeAmount(body.default_amount);
    const active = feeActive(body.active);
    const now = timestamp();
    if (!id) {
      const newId = crypto.randomUUID();
      await commitChange(db,sql(db,'INSERT INTO fee_items(id,name,default_amount,active,created_at,updated_at) SELECT ?,?,?,?,?,? WHERE '+actorGuard,newId,name,amount,active,now,now,...actorBindings(account)),account,['fee.created'],newId);
      return json({id:newId,version:1},201);
    }
    const prior = await feeItem(db,id);
    requireValue(body.version === prior.version,409,'收費項目已修改，請重新整理。');
    await commitChange(db,sql(db,'UPDATE fee_items SET name=?,default_amount=?,active=?,updated_at=?,version=version+1 WHERE id=? AND version=? AND '+actorGuard,name,amount,active,now,id,prior.version,...actorBindings(account)),account,['fee.updated'],id);
    return json({ok:true,version:prior.version+1});
  }
  if (id && section === 'entries') {
    const item = await feeItem(db,id);
    if (!memberId && method === 'GET') {
      const entries = await sql(db,'SELECT e.member_id,e.amount_override,COALESCE(e.amount_override,?) AS amount,e.version,m.serial_no,m.nickname,m.name,m.active FROM fee_entries e JOIN dispatch_members m ON m.id=e.member_id WHERE e.fee_id=? ORDER BY m.active DESC,m.serial_no,m.id',item.default_amount,id).all();
      const candidates = await sql(db,'SELECT id,serial_no,nickname,name FROM dispatch_members m WHERE active=1 AND NOT EXISTS(SELECT 1 FROM fee_entries e WHERE e.fee_id=? AND e.member_id=m.id) ORDER BY serial_no,id',id).all();
      return json({item:feeView(item),entries:entries.results,candidates:candidates.results});
    }
    if (!memberId && method === 'POST') {
      const body = await bodyOf(request,64000);
      requireValue(Array.isArray(body.member_ids) && body.member_ids.length>0 && body.member_ids.length<=500 && body.member_ids.every(v=>typeof v==='string' && v.length>0 && v.length<=160),400,'請勾選有效隊員。');
      const ids = [...new Set(body.member_ids)];
      const list = JSON.stringify(ids);
      const count = await sql(db,'SELECT count(*) AS n FROM dispatch_members WHERE active=1 AND id IN (SELECT value FROM json_each(?))',list).first();
      requireValue(count.n===ids.length,400,'名單包含不存在或已停用的隊員。');
      const now = timestamp();
      const [result] = await db.batch([
        sql(db,'INSERT OR IGNORE INTO fee_entries(fee_id,member_id,created_at,updated_at) SELECT ?,m.id,?,? FROM dispatch_members m WHERE m.active=1 AND m.id IN (SELECT value FROM json_each(?)) AND '+actorGuard,id,now,now,list,...actorBindings(account)),
        sql(db,"INSERT INTO audit_log(actor,occurred_at,action,target) SELECT ?,?,'fee_entry.added',? WHERE changes()>0",account.username,now,id)
      ]);
      return json({ok:true,added:result.meta.changes},201);
    }
    if (memberId && ['PATCH','DELETE'].includes(method)) {
      const body = await bodyOf(request);
      const prior = await sql(db,'SELECT version FROM fee_entries WHERE fee_id=? AND member_id=?',id,memberId).first();
      requireValue(prior,404,'找不到隊員應繳紀錄。');
      requireValue(body.version===prior.version,409,'應繳紀錄已修改，請重新整理。');
      const bindings = [id,memberId,prior.version,...actorBindings(account)];
      const write = method==='DELETE' ? sql(db,'DELETE FROM fee_entries WHERE fee_id=? AND member_id=? AND version=? AND '+actorGuard,...bindings)
        : sql(db,'UPDATE fee_entries SET amount_override=?,updated_at=?,version=version+1 WHERE fee_id=? AND member_id=? AND version=? AND '+actorGuard,feeAmount(body.amount_override,true),timestamp(),...bindings);
      await commitChange(db,write,account,[method==='DELETE'?'fee_entry.removed':'fee_entry.updated'],id);
      return json({ok:true});
    }
  }
  throw new RequestError(405,'此操作不適用。');
}

// P3: public read-only self-service. Identify members by their existing public serial and nickname.
async function publicFeeApi(db,url,method) {
  requireValue(method==='GET',405,'繳費登記尚未開放。');
  const serial=url.searchParams.get('member');
  if(serial===null) {
    const rows=await sql(db,'SELECT serial_no,nickname FROM dispatch_members WHERE active=1 AND serial_no IS NOT NULL ORDER BY serial_no').all();
    return json({members:rows.results});
  }
  requireValue(/^\d{1,15}$/.test(serial) && Number(serial)>0,400,'隊員編號有誤。');
  const member=await sql(db,'SELECT id FROM dispatch_members WHERE serial_no=? AND active=1',Number(serial)).first();
  requireValue(member,404,'找不到啟用中的隊員。');
  const {results:items}=await sql(db,'SELECT f.id,f.name,COALESCE(e.amount_override,f.default_amount) AS amount FROM fee_entries e JOIN fee_items f ON f.id=e.fee_id WHERE e.member_id=? AND f.active=1 ORDER BY f.created_at DESC,f.id',member.id).all();
  const methods=items.length ? (await sql(db,"SELECT id,name,instructions FROM fee_methods WHERE active=1 ORDER BY CASE id WHEN 'bank_transfer' THEN 0 WHEN 'line_pay' THEN 1 WHEN 'other' THEN 3 ELSE 2 END,name").all()).results : [];
  return json({items,methods});
}
