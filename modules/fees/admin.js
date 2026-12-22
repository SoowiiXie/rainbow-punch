const feeState = {items:[],methods:[],current:null,selected:new Set(),candidates:[],query:'',filter:'all',methodFilter:'all',sort:'serial'};
const feeMemberLabel = m => '#'+String(m.serial_no ?? '').padStart(3,'0')+' '+[m.nickname,m.name].filter(Boolean).join('／');
const feeKindLabel = kind=>kind==='voluntary'?'自願報名':'應繳款項';
function feeShareLink(id,serial){const url=new URL('/fees',location.origin);url.searchParams.set('fee',id);if(serial)url.searchParams.set('member',serial);return url.href;}
const feeMoney = n => 'NT$ '+Number(n).toLocaleString('zh-TW');
function feeItemForm(f={}) {
  return `<form class="admin-form" data-form="fee-item" data-id="${esc(f.id)}" data-version="${esc(f.version)}">
<label>收費項目<input name="name" maxlength="120" required value="${esc(f.name)}"></label>
<label>收費類型<select name="fee_kind"><option value="required" ${f.fee_kind!=='voluntary'?'selected':''}>應繳款項（未繳需提醒）</option><option value="voluntary" ${f.fee_kind==='voluntary'?'selected':''}>自願報名（有繳才算報名）</option></select></label>
<label>預設應繳金額（元）<input type="number" name="default_amount" min="0" step="1" required value="${esc(f.default_amount ?? '')}"></label>
<label class="check"><input type="checkbox" name="active" ${f.active !== false ? 'checked' : ''}>啟用</label>
<div class="admin-actions"><button>${f.id ? '儲存變更' : '新增收費項目'}</button>${f.id ? '<button type="button" class="subtle" data-action="fee-clear">取消編輯</button>' : ''}</div></form>`;
}
function feeMethodForm(m={}) {
  return `<form class="admin-form" data-form="fee-method" data-id="${esc(m.id)}" data-version="${esc(m.version)}">
<label>繳款方式<input name="name" maxlength="80" required value="${esc(m.name)}"></label>
<label>收款資訊<textarea name="instructions" maxlength="1200" rows="3">${esc(m.instructions)}</textarea></label>
<label class="check"><input type="checkbox" name="active" ${m.active !== false ? 'checked' : ''}>啟用</label>
<div class="admin-actions"><button>${m.id ? '儲存變更' : '新增方式'}</button>${m.id ? '<button type="button" class="subtle" data-action="fee-method-clear">取消編輯</button>' : ''}</div></form>`;
}
function editFee(f={}) {
  const target = document.querySelector('#fee-editor');
  if (target) target.innerHTML = '<h2>'+(f.id ? '編輯收費項目' : '新增收費項目')+'</h2>'+feeItemForm(f);
  target?.scrollIntoView({block:'nearest'});
}
function editFeeMethod(m={}) {
  const target = document.querySelector('#fee-method-editor');
  if (target) target.innerHTML = '<h2>'+(m.id ? '編輯繳款方式' : '新增繳款方式')+'</h2>'+feeMethodForm(m);
  target?.scrollIntoView({block:'nearest'});
}
async function showFees() {
  const panel = document.querySelector('#panel');
  const [{items,registration_enabled},{methods}] = await Promise.all([api('/admin/fees'),api('/admin/fees/methods')]);
  if (!panel.isConnected || session.tab !== 'fees') return;
  Object.assign(feeState,{items,methods,current:null,candidates:[],selected:new Set(),query:'',filter:'all',methodFilter:'all',sort:'serial'});
  panel.innerHTML = `<section class="admin-card"><h2>公開繳費登記</h2><p>${registration_enabled?'已開放繳費登記':'尚未開放（僅查詢預覽）'}</p><button class="subtle" data-action="fee-registration" data-id="${registration_enabled?'0':'1'}">${registration_enabled?'關閉繳費登記':'開放繳費登記'}</button></section>
<section class="admin-card" id="fee-editor"><h2>新增收費項目</h2>${feeItemForm()}</section>
<section class="admin-card"><h2>收費項目</h2>${items.length ? items.map(f=>`<div class="admin-list"><strong>${esc(f.name)}</strong><p>${f.active ? '啟用' : '停用'}｜${feeKindLabel(f.fee_kind)}｜預設 ${feeMoney(f.default_amount)}｜${f.fee_kind==='voluntary'?'可報名 '+f.member_count+' 人':f.member_count+' 人｜應收 '+feeMoney(f.total_amount)}｜${f.fee_kind==='voluntary'?'已報名':'已繳費'} ${f.paid_count} 人｜已登記 ${feeMoney(f.paid_total)}${f.mismatch_count?'｜金額不符 '+f.mismatch_count+' 人':''}</p><div class="admin-actions"><button class="subtle" data-action="fee-edit" data-id="${esc(f.id)}">編輯</button><button data-action="fee-roster" data-id="${esc(f.id)}">應繳名單</button><button class="subtle" data-action="fee-share" data-id="${esc(f.id)}">複製收費連結</button></div></div>`).join('') : '<p>尚未新增收費項目。</p>'}</section>
<section class="admin-card"><h2>繳款方式</h2>${methods.map(m=>`<div class="admin-list"><strong>${esc(m.name)}｜${m.active ? '啟用' : '停用'}</strong><p style="white-space:pre-wrap">${esc(m.instructions || '尚未填寫收款資訊')}</p><button class="subtle" data-action="fee-method-edit" data-id="${esc(m.id)}">編輯</button></div>`).join('')}</section>
<section class="admin-card" id="fee-method-editor"><h2>新增繳款方式</h2>${feeMethodForm()}</section>`;
}
function feeCandidateRows(query='') {
  const q=query.trim().toLowerCase().replace(/^#/,'');
  const matches=feeState.candidates.filter(m=>!q||feeMemberLabel(m).toLowerCase().includes(q));
  return matches.length ? matches.map(m=>`<label class="check"><input type="checkbox" name="fee_member_ids" value="${esc(m.id)}" ${feeState.selected.has(m.id)?'checked':''}>${esc(feeMemberLabel(m))}</label>`).join('') : '<p>沒有符合的候選隊員。</p>';
}
function syncFeeSelection() {
  for(const input of document.querySelectorAll('input[name="fee_member_ids"]')) {
    if(input.checked) feeState.selected.add(input.value); else feeState.selected.delete(input.value);
  }
}

function feePaymentPath(id,memberId){return '/admin/fees/'+encodeURIComponent(id)+'/entries/'+encodeURIComponent(memberId)+'/payment';}
function feePaymentForm(e,methods){
  const choices=methods.filter(m=>m.active||m.id===e.payment_method_id);
  const transfer=e.payment_method_id==='bank_transfer', other=e.payment_method_id==='other';
  return `<form class="admin-form" data-form="fee-finance" data-id="${esc(e.member_id)}" enctype="multipart/form-data">
<input type="hidden" name="version" value="${esc(e.version)}">
<label>實際登記金額（元）<input type="number" name="paid_amount" min="0" step="1" value="${esc(e.paid_amount??e.amount)}" required></label>
<label>繳款方式<select name="method_id" required><option value="">請選擇</option>${choices.map(m=>`<option value="${esc(m.id)}"${m.id===e.payment_method_id?' selected':''}>${esc(m.name)}${m.active?'':'（停用）'}</option>`).join('')}</select></label>
<div data-fee-bank ${transfer?'':'hidden'}><label>轉帳帳號末五碼<input name="bank_last5" type="text" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" value="${esc(e.bank_last5)}" ${transfer?'required':'disabled'}></label></div>
<div data-fee-other ${other?'':'hidden'}><label>其他方式說明<input name="note" maxlength="200" value="${esc(e.payment_note)}" ${other?'':'disabled'}></label></div>
<label>${e.has_proof?'更換證明（不選即保留原檔）':'繳款證明（必傳）'}<input type="file" name="file" accept="image/jpeg,image/png,application/pdf" ${e.has_proof?'':'required'}></label><small>JPG、PNG、PDF，5MB 以內。</small>
<div class="admin-actions"><button>${e.paid_at?'儲存更正':'登記已繳費'}</button>${e.paid_at?`<button type="button" class="danger" data-action="fee-payment-revoke" data-id="${esc(e.member_id)}" data-version="${esc(e.version)}">撤銷繳費</button>`:''}</div></form>`;
}
function feeEntryRow(e,id,kind,methods){
  const paid=Boolean(e.paid_at), mismatch=paid&&e.paid_amount!==e.amount;
  const proof='/api/admin/fees/'+encodeURIComponent(id)+'/entries/'+encodeURIComponent(e.member_id)+'/proof';
  return `<article class="admin-card" data-fee-entry data-name="${esc(feeMemberLabel(e).toLowerCase())}" data-status="${paid?'paid':'unpaid'}" data-mismatch="${mismatch?'1':'0'}" data-method="${esc(e.payment_method_id)}" data-last5="${esc(e.bank_last5)}" data-serial="${esc(e.serial_no)}" data-amount="${esc(e.amount)}" data-paid-amount="${paid?esc(e.paid_amount):''}">
<strong>${esc(feeMemberLabel(e))}${e.active?'':'（停用）'}｜${paid?(kind==='voluntary'?'已報名':'已繳費'):(kind==='voluntary'?'未報名':'未繳費')}</strong>
<p>應繳 ${feeMoney(e.amount)}${paid?'｜已登記 '+feeMoney(e.paid_amount):''}${mismatch?'｜金額不符（'+(e.paid_amount<e.amount?'少 '+feeMoney(e.amount-e.paid_amount):'多 '+feeMoney(e.paid_amount-e.amount))+'）':''}</p>
${paid?`<p>${esc(e.payment_method_name)}${e.bank_last5?'｜末五碼 '+esc(e.bank_last5):''}${e.payment_note?'｜'+esc(e.payment_note):''}｜更新 ${esc(e.payment_updated_at?new Date(e.payment_updated_at).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'}):'')}${e.has_proof?`｜<a href="${esc(proof)}" target="_blank" rel="noopener">查看證明</a>`:'｜<span class="proof-placeholder">尚無繳款證明</span>'}</p>`:''}
<div class="admin-actions"><button type="button" class="subtle" data-action="fee-share" data-id="${esc(id)}" data-serial="${esc(e.serial_no)}">複製個人繳費連結</button></div>
<details><summary>${paid?'更正繳費資料':'手動登記繳費'}</summary>${feePaymentForm(e,methods)}</details>
<details><summary>調整應繳金額${paid?'':'／移出名單'}</summary><form class="admin-form" data-form="fee-amount" data-id="${esc(e.member_id)}" data-version="${esc(e.version)}">
<label>個別金額（元，留空沿用預設）<input type="number" min="0" step="1" name="amount_override" value="${esc(e.amount_override)}"></label>
<div class="admin-actions"><button class="subtle">儲存金額</button>${paid?'':`<button type="button" class="subtle" data-action="fee-member-remove" data-id="${esc(e.member_id)}" data-version="${esc(e.version)}">移出名單</button>`}</div></form></details>
</article>`;
}
function feeFilterResult(rows,state){
  const q=state.query.trim().toLowerCase().replace(/^#/,'');
  const visible=rows.filter(row=>{
    const d=row.dataset;
    return (!q||d.name.includes(q)||Boolean(d.last5&&d.last5.includes(q))) &&
      (state.filter==='all'||state.filter===d.status||(state.filter==='mismatch'&&d.mismatch==='1')) &&
      (state.methodFilter==='all'||d.method===state.methodFilter);
  });
  const bySerial=(a,b)=>Number(a.dataset.serial)-Number(b.dataset.serial);
  const mode=state.sort;
  visible.sort((a,b)=>{
    if(mode==='serial') return bySerial(a,b);
    const paid=mode.startsWith('paid_'), key=paid?'paidAmount':'amount';
    if(paid && (a.dataset[key]===''||b.dataset[key]==='')){
      if(a.dataset[key]===b.dataset[key])return bySerial(a,b);
      return a.dataset[key]===''?1:-1;
    }
    const delta=Number(a.dataset[key])-Number(b.dataset[key]);
    return (mode.endsWith('_desc')?-delta:delta)||bySerial(a,b);
  });
  return {visible,paidCount:visible.filter(row=>row.dataset.status==='paid').length,
    total:visible.reduce((sum,row)=>sum+(row.dataset.status==='paid'?Number(row.dataset.paidAmount):0),0)};
}
function filterFeeEntries(){
  const list=document.querySelector('#fee-entry-list');
  if(!list)return;
  const rows=Array.from(list.querySelectorAll('[data-fee-entry]'));
  const {visible,paidCount,total}=feeFilterResult(rows,feeState);
  const matches=new Set(visible);
  for(const row of rows)row.hidden=!matches.has(row);
  for(const row of visible)list.append(row);
  const result=document.querySelector('#fee-filter-count');
  if(result)result.textContent=visible.length?'篩選後 '+visible.length+' 人（已登記 '+paidCount+' 人）｜金額合計 '+feeMoney(total):'沒有符合的隊員｜金額合計 '+feeMoney(0);
}
async function showFeeEntries(id=feeState.current){
  const panel=document.querySelector('#panel');
  const [{item,entries,candidates},{methods}]=await Promise.all([api('/admin/fees/'+encodeURIComponent(id)+'/entries'),api('/admin/fees/methods')]);
  if(!panel.isConnected||session.tab!=='fees') return;
  if(feeState.current!==id){feeState.query='';feeState.filter='all';feeState.methodFilter='all';feeState.sort='serial';}
  if(feeState.methodFilter!=='all'&&!methods.some(m=>m.id===feeState.methodFilter&&(m.active||entries.some(e=>e.payment_method_id===m.id)))) feeState.methodFilter='all';
  Object.assign(feeState,{current:id,candidates,methods,selected:new Set()});
  const voluntary=item.fee_kind==='voluntary', paid=entries.filter(e=>e.paid_at), unpaid=entries.filter(e=>!e.paid_at), mismatched=paid.filter(e=>e.paid_amount!==e.amount);
  const total=paid.reduce((sum,e)=>sum+e.paid_amount,0);
  panel.innerHTML=`<section class="admin-card"><button class="subtle" data-action="fee-back">返回收費項目</button><h2>${esc(item.name)}｜財務對帳</h2><div class="admin-actions"><button class="subtle" data-action="fee-share" data-id="${esc(id)}">複製收費連結</button><a class="button subtle" href="/api/admin/fees/${esc(id)}/export" download>匯出完整名單 CSV</a></div>
<p>預設 ${feeMoney(item.default_amount)}｜${feeKindLabel(item.fee_kind)}｜名單 ${entries.length} 人</p>
<p>${voluntary?'已報名':'已繳費'} ${paid.length} 人｜${voluntary?'未報名':'未繳費'} ${unpaid.length} 人｜已登記 ${feeMoney(total)}｜金額不符 ${mismatched.length} 人</p>
${voluntary?'':`<p>應收合計 ${feeMoney(entries.reduce((sum,e)=>sum+e.amount,0))}｜未繳應收 ${feeMoney(unpaid.reduce((sum,e)=>sum+e.amount,0))}</p>`}
<div class="admin-form"><div class="form-grid"><label>搜尋名單<input id="fee-entry-query" type="search" placeholder="編號、綽號、姓名或末五碼" value="${esc(feeState.query)}"></label><label>篩選<select id="fee-entry-filter">${[['all','全部'],['paid',voluntary?'已報名':'已繳費'],['unpaid',voluntary?'未報名':'未繳費'],['mismatch','金額不符']].map(([key,label])=>`<option value="${key}" ${feeState.filter===key?'selected':''}>${label}</option>`).join('')}</select></label>
<label>繳款方式<select id="fee-method-filter"><option value="all">全部方式</option>${methods.filter(m=>m.active||entries.some(e=>e.payment_method_id===m.id)).map(m=>`<option value="${esc(m.id)}" ${feeState.methodFilter===m.id?'selected':''}>${esc(m.name)}${m.active?'':'（停用）'}</option>`).join('')}</select></label>
<label>排序<select id="fee-sort">${[['serial','流水號'],['paid_desc','登記金額（高到低）'],['paid_asc','登記金額（低到高）'],['amount_desc','應繳金額（高到低）'],['amount_asc','應繳金額（低到高）']].map(([key,label])=>`<option value="${key}" ${feeState.sort===key?'selected':''}>${label}</option>`).join('')}</select></label></div></div>
<p id="fee-filter-count" role="status"></p>
</section><div id="fee-entry-list">${entries.map(e=>feeEntryRow(e,id,item.fee_kind,methods)).join('')}</div>
<section class="admin-card"><h2>加入隊員</h2><form class="admin-form" data-form="fee-add"><label>搜尋隊員<input id="fee-member-query" type="search" placeholder="編號、綽號或姓名"></label><div class="admin-actions"><button class="subtle" type="button" data-action="fee-select-all">勾選所有候選</button><button class="subtle" type="button" data-action="fee-select-none">取消全部勾選</button></div><div id="fee-member-picker">${feeCandidateRows()}</div><div class="admin-actions"><button>加入應繳名單</button></div></form></section>`;
  filterFeeEntries();
}
