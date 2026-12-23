const feeState = {items:[],methods:[],current:null,selected:new Set(),candidates:[],query:'',filter:'all',methodFilter:'all',sort:'serial'};
const feeMemberLabel = m => '#'+String(m.serial_no ?? '').padStart(3,'0')+' '+[m.nickname,m.name].filter(Boolean).join('／');
const feeKindLabel = kind=>kind==='voluntary'?'自願報名':'應繳款項';
function feeShareLink(id){const url=new URL('/fees',location.origin);url.searchParams.set('fee',id);return url.href;}
const feeMoney = n => 'NT$ '+Number(n).toLocaleString('zh-TW');
const feeSourceLabel = {activity:'活動報名自動計費',season:'練習意願自動計費（暫定）'};
const feeReviewLabel = {cancelled:'登記後已取消，待財務處理',amount_changed:'登記後應繳金額有變動，待財務處理'};
const feeReasonLabel = {registration:'報名異動',activity_status:'活動取消或恢復',confirmed:'幹部確認計費',intention:'練習意願異動',practice_day:'練習取消或恢復',season_rule:'練習費設定'};
// 賽季練習費：沒有設定的賽季不計費。欄位不預填金額，避免把展示用的數字套到正式賽季。
function feeSeasonCard(s) {
  return `<details class="member-optional"><summary>${esc(s.name)}｜${{draft:'草稿',active:'進行中',closed:'已結束'}[s.status]}｜${!s.version?'未設定':s.active?'每日 '+feeMoney(s.daily_rate)+'，上限 '+feeMoney(s.season_cap)+'｜'+s.member_count+' 人，應收 '+feeMoney(s.total_amount):'已停用'}</summary>
<form class="admin-form" data-form="fee-season" data-id="${esc(s.id)}" data-version="${esc(s.version)}"><div class="form-grid"><label>每日費率（元）<input type="number" name="daily_rate" min="0" step="1" required value="${esc(s.daily_rate)}"></label><label>本季上限（元）<input type="number" name="season_cap" min="0" step="1" required value="${esc(s.season_cap)}"></label></div>
<label class="check"><input type="checkbox" name="active" ${!s.version||s.active?'checked':''}>啟用計費</label><div class="admin-actions"><button>預覽並儲存</button></div></form></details>`;
}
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
  const [{items,registration_enabled},{methods},{seasons}] = await Promise.all([api('/admin/fees'),api('/admin/fees/methods'),api('/admin/fees/seasons')]);
  if (!panel.isConnected || session.tab !== 'fees') return;
  Object.assign(feeState,{items,methods,current:null,candidates:[],selected:new Set(),query:'',filter:'all',methodFilter:'all',sort:'serial'});
  panel.innerHTML = `<section class="admin-card"><h2>公開繳費登記</h2><p>${registration_enabled?'已開放繳費登記':'尚未開放（僅查詢預覽）'}</p><button class="subtle" data-action="fee-registration" data-id="${registration_enabled?'0':'1'}">${registration_enabled?'關閉繳費登記':'開放繳費登記'}</button></section>
<section class="admin-card"><h2>賽季練習費（暫定規則）</h2><p>應繳＝填「參加」且未取消的練習日數 × 每日費率，最多到本季上限；同一天只算一次，與實際出席無關。正式收費政策由財務另定。</p>${seasons.length?seasons.map(feeSeasonCard).join(''):'<p>還沒有賽季。</p>'}</section>
<section class="admin-card" id="fee-editor"><h2>新增收費項目</h2>${feeItemForm()}</section>
<section class="admin-card"><h2>收費項目</h2>${items.length ? items.map(f=>`<div class="admin-list"><strong>${esc(f.name)}</strong>${f.source?` <span class="admin-tag">${feeSourceLabel[f.source]}</span>`:''}${f.review_count?` <span class="admin-tag">待財務處理 ${f.review_count} 人</span>`:''}<p>${f.active ? '啟用' : '停用'}｜${feeKindLabel(f.fee_kind)}｜${f.source?'':'預設 '+feeMoney(f.default_amount)+'｜'}${f.fee_kind==='voluntary'?'可報名 '+f.member_count+' 人':f.member_count+' 人｜應收 '+feeMoney(f.total_amount)}｜${f.fee_kind==='voluntary'?'已報名':'已繳費'} ${f.paid_count} 人｜已登記 ${feeMoney(f.paid_total)}${f.mismatch_count?'｜金額不符 '+f.mismatch_count+' 人':''}</p><div class="admin-actions">${f.source?'':`<button class="subtle" data-action="fee-edit" data-id="${esc(f.id)}">編輯</button>`}<button data-action="fee-roster" data-id="${esc(f.id)}">應繳名單</button><button class="subtle" data-action="fee-share" data-id="${esc(f.id)}">複製收費連結</button></div></div>`).join('') : '<p>尚未新增收費項目。</p>'}</section>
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
function feeEntryRow(e,id,kind,methods,source){
  const paid=Boolean(e.paid_at), mismatch=paid&&e.paid_amount!==e.amount;
  const proof='/api/admin/fees/'+encodeURIComponent(id)+'/entries/'+encodeURIComponent(e.member_id)+'/proof';
  return `<article class="admin-card" data-fee-entry data-name="${esc(feeMemberLabel(e).toLowerCase())}" data-status="${paid?'paid':'unpaid'}" data-mismatch="${mismatch?'1':'0'}" data-review="${e.review_reason?'1':'0'}" data-method="${esc(e.payment_method_id)}" data-last5="${esc(e.bank_last5)}" data-serial="${esc(e.serial_no)}" data-amount="${esc(e.amount)}" data-paid-amount="${paid?esc(e.paid_amount):''}">
<strong>${esc(feeMemberLabel(e))}${e.active?'':'（停用）'}｜${paid?(kind==='voluntary'?'已報名':'已繳費'):(kind==='voluntary'?'未報名':'未繳費')}</strong>
<p>應繳 ${feeMoney(e.amount)}${paid?'｜已登記 '+feeMoney(e.paid_amount):''}${mismatch?'｜金額不符（'+(e.paid_amount<e.amount?'少 '+feeMoney(e.amount-e.paid_amount):'多 '+feeMoney(e.paid_amount-e.amount))+'）':''}</p>
${e.review_reason?`<p><strong>${feeReviewLabel[e.review_reason]}</strong></p><div class="admin-actions"><button type="button" class="subtle" data-action="fee-reviewed" data-id="${esc(e.member_id)}" data-version="${esc(e.version)}">標示已處理</button></div>`:''}
${paid?`<p>${esc(e.payment_method_name)}${e.bank_last5?'｜末五碼 '+esc(e.bank_last5):''}${e.payment_note?'｜'+esc(e.payment_note):''}｜更新 ${esc(e.payment_updated_at?new Date(e.payment_updated_at).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'}):'')}${e.has_proof?`｜<a href="${esc(proof)}" target="_blank" rel="noopener">查看證明</a>`:'｜<span class="proof-placeholder">尚無繳款證明</span>'}</p>`:''}
<details><summary>${paid?'更正繳費資料':'手動登記繳費'}</summary>${feePaymentForm(e,methods)}</details>
${source?'':`<details><summary>調整應繳金額${paid?'':'／移出名單'}</summary><form class="admin-form" data-form="fee-amount" data-id="${esc(e.member_id)}" data-version="${esc(e.version)}">
<label>個別金額（元，留空沿用預設）<input type="number" min="0" step="1" name="amount_override" value="${esc(e.amount_override)}"></label>
<div class="admin-actions"><button class="subtle">儲存金額</button>${paid?'':`<button type="button" class="subtle" data-action="fee-member-remove" data-id="${esc(e.member_id)}" data-version="${esc(e.version)}">移出名單</button>`}</div></form></details>`}
</article>`;
}
function feeFilterResult(rows,state){
  const q=state.query.trim().toLowerCase().replace(/^#/,'');
  const visible=rows.filter(row=>{
    const d=row.dataset;
    return (!q||d.name.includes(q)||Boolean(d.last5&&d.last5.includes(q))) &&
      (state.filter==='all'||state.filter===d.status||(state.filter==='mismatch'&&d.mismatch==='1')||(state.filter==='review'&&d.review==='1')) &&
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
  const [{item,entries,candidates,changes},{methods}]=await Promise.all([api('/admin/fees/'+encodeURIComponent(id)+'/entries'),api('/admin/fees/methods')]);
  if(!panel.isConnected||session.tab!=='fees') return;
  if(feeState.current!==id){feeState.query='';feeState.filter='all';feeState.methodFilter='all';feeState.sort='serial';}
  if(feeState.methodFilter!=='all'&&!methods.some(m=>m.id===feeState.methodFilter&&(m.active||entries.some(e=>e.payment_method_id===m.id)))) feeState.methodFilter='all';
  Object.assign(feeState,{current:id,candidates,methods,selected:new Set()});
  const voluntary=item.fee_kind==='voluntary', paid=entries.filter(e=>e.paid_at), unpaid=entries.filter(e=>!e.paid_at), mismatched=paid.filter(e=>e.paid_amount!==e.amount);
  const total=paid.reduce((sum,e)=>sum+e.paid_amount,0);
  panel.innerHTML=`<section class="admin-card"><button class="subtle" data-action="fee-back">返回收費項目</button><h2>${esc(item.name)}｜財務對帳</h2><div class="admin-actions"><button class="subtle" data-action="fee-share" data-id="${esc(id)}">複製收費連結</button><a class="button subtle" href="/api/admin/fees/${esc(id)}/export" download>匯出完整名單 CSV</a></div>
<p>${item.source?feeSourceLabel[item.source]:'預設 '+feeMoney(item.default_amount)}｜${feeKindLabel(item.fee_kind)}｜名單 ${entries.length} 人</p>
<p>${voluntary?'已報名':'已繳費'} ${paid.length} 人｜${voluntary?'未報名':'未繳費'} ${unpaid.length} 人｜已登記 ${feeMoney(total)}｜金額不符 ${mismatched.length} 人</p>
${item.source==='season'||item.source==='activity'?`<p>已登記者待補差額 ${feeMoney(paid.reduce((sum,e)=>sum+Math.max(0,e.amount-e.paid_amount),0))}｜待財務處理 ${entries.filter(e=>e.review_reason).length} 人</p>`:''}
${voluntary?'':`<p>應收合計 ${feeMoney(entries.reduce((sum,e)=>sum+e.amount,0))}｜未繳應收 ${feeMoney(unpaid.reduce((sum,e)=>sum+e.amount,0))}</p>`}
<div class="admin-form"><div class="form-grid"><label>搜尋名單<input id="fee-entry-query" type="search" placeholder="編號、綽號、姓名或末五碼" value="${esc(feeState.query)}"></label><label>篩選<select id="fee-entry-filter">${[['all','全部'],['paid',voluntary?'已報名':'已繳費'],['unpaid',voluntary?'未報名':'未繳費'],['mismatch','金額不符'],...(item.source?[['review','待財務處理']]:[])].map(([key,label])=>`<option value="${key}" ${feeState.filter===key?'selected':''}>${label}</option>`).join('')}</select></label>
<label>繳款方式<select id="fee-method-filter"><option value="all">全部方式</option>${methods.filter(m=>m.active||entries.some(e=>e.payment_method_id===m.id)).map(m=>`<option value="${esc(m.id)}" ${feeState.methodFilter===m.id?'selected':''}>${esc(m.name)}${m.active?'':'（停用）'}</option>`).join('')}</select></label>
<label>排序<select id="fee-sort">${[['serial','流水號'],['paid_desc','登記金額（高到低）'],['paid_asc','登記金額（低到高）'],['amount_desc','應繳金額（高到低）'],['amount_asc','應繳金額（低到高）']].map(([key,label])=>`<option value="${key}" ${feeState.sort===key?'selected':''}>${label}</option>`).join('')}</select></label></div></div>
<p id="fee-filter-count" role="status"></p>
</section><div id="fee-entry-list">${entries.map(e=>feeEntryRow(e,id,item.fee_kind,methods,item.source)).join('')}</div>
${item.source?`<section class="admin-card"><h2>應收異動紀錄</h2><p>名單與金額由${item.source==='season'?'練習意願':'活動報名'}自動計算，不能在這裡增減。最多顯示最近 200 筆。</p>${changes.length?`<ul class="admin-list">${changes.map(c=>`<li>${esc(feeMemberLabel(c))}：${feeMoney(c.previous_amount)} → ${feeMoney(c.next_amount)}${c.paid?'（當時已登記繳款）':''}<p>${[feeReasonLabel[c.reason]??esc(c.reason),c.detail&&esc(c.detail),new Date(c.changed_at).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})].filter(Boolean).join('｜')}</p></li>`).join('')}</ul>`:'<p>還沒有異動。</p>'}</section>`:`<section class="admin-card"><h2>加入隊員</h2><form class="admin-form" data-form="fee-add"><label>搜尋隊員<input id="fee-member-query" type="search" placeholder="編號、綽號或姓名"></label><div class="admin-actions"><button class="subtle" type="button" data-action="fee-select-all">勾選所有候選</button><button class="subtle" type="button" data-action="fee-select-none">取消全部勾選</button></div><div id="fee-member-picker">${feeCandidateRows()}</div><div class="admin-actions"><button>加入應繳名單</button></div></form></section>`}`;
  filterFeeEntries();
}
