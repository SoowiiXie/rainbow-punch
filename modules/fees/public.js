'use strict';
(() => {
  const byId=id=>document.getElementById(id);
  const item=byId('fee-item'), method=byId('fee-method');
  const status=byId('fee-status'), itemsBox=byId('fee-items'), details=byId('fee-details');
  const instructions=byId('fee-instructions'), other=byId('fee-other'), otherNote=byId('fee-other-note');
  const replace=byId('fee-replace');
  const last5Field=byId('fee-bank-last5-field'), last5=byId('fee-bank-last5');
  const paidAmount=byId('fee-paid-amount'), difference=byId('fee-amount-difference');
  const form=byId('fee-payment-form'), file=byId('fee-file'), submit=byId('fee-submit'), submitStatus=byId('fee-submit-status');
  const preview=byId('fee-file-preview'), previewImage=byId('fee-preview-image'), previewLabel=byId('fee-preview-label'), previewName=byId('fee-preview-name');
  let previewUrl=null;
  const params=new URLSearchParams(location.search), presetFee=params.get('fee');
  const summaryBox=byId('fee-summary'), sourceNote=byId('fee-source-note'), adjusted=byId('fee-adjusted');
  const money=n=>'NT$ '+Number(n).toLocaleString('zh-TW');
  let items=[], methods=[], registrationEnabled=false, submitting=false, replacing=false;
  function options(select,placeholder,list,value,label){
    select.replaceChildren(new Option(placeholder,''));
    for(const entry of list) select.add(new Option(label(entry),String(value(entry))));
    select.disabled=!list.length;
  }
  // 只取得登入者本人的項目；隊員由伺服器依登入帳號判斷。
  async function get(){
    const response=await fetch('/api/fees'+(presetFee?'?fee='+encodeURIComponent(presetFee):''),{cache:'no-store'});
    const body=await response.json();
    if(response.status===401||response.status===403){
      byId('fee-login').hidden=false;
      const link=byId('fee-login').querySelector('a');
      if(response.status===401) link.href='/home?next='+encodeURIComponent(location.pathname+location.search);
      else link.textContent='前往隊員首頁';
    }
    if(!response.ok) throw new Error(response.status===401?'請先登入，再回到這個頁面查看自己的繳費項目。':body.error || '無法取得資料。');
    return body;
  }
  function setRegistration(value){
    registrationEnabled=value===true;
    byId('fee-closed').hidden=registrationEnabled;
  }
  function clearPreview(){
    if(previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl=null;
    preview.hidden=true;
    previewImage.hidden=true;
    previewImage.removeAttribute('src');
    previewLabel.textContent='';
    previewName.textContent='';
    submit.before(preview);
  }
  file.addEventListener('change',()=>{
    clearPreview();
    submitStatus.textContent='';
    const chosen=file.files[0];
    if(!chosen) return;
    if(chosen.size>5*1024*1024){
      file.value='';
      submitStatus.textContent='證明檔案須在 5MB 以內。';
      return;
    }
    if(!['image/jpeg','image/png','application/pdf'].includes(chosen.type)){
      file.value='';
      submitStatus.textContent='證明只接受 JPG、PNG 或 PDF。';
      return;
    }
    previewLabel.textContent='本次選擇的證明';
    previewName.textContent=chosen.name;
    if(chosen.type.startsWith('image/')){
      previewUrl=URL.createObjectURL(chosen);
      previewImage.src=previewUrl;
      previewImage.hidden=false;
    }
    preview.hidden=false;
  });
  function clearMethod({keepPreview=false}={}){
    if(!keepPreview) clearPreview();
    instructions.hidden=true; other.hidden=true; otherNote.value=''; file.value='';
    last5Field.hidden=true; last5.value=''; last5.required=false; last5.disabled=true;
    form.hidden=true; submitStatus.textContent='';
  }
  function selectMethod(){
    clearMethod();
    const selected=methods.find(m=>m.id===method.value);
    if(!selected) return;
    byId('fee-instructions-text').textContent=selected.instructions || '尚未設定收款資訊，請洽幹部。';
    instructions.hidden=false;
    other.hidden=selected.id!=='other';
    form.hidden=false;
    submit.disabled=!registrationEnabled;
    file.disabled=!registrationEnabled;
    const transfer=selected.id==='bank_transfer';
    last5Field.hidden=!transfer; last5.required=transfer&&registrationEnabled; last5.disabled=!transfer||!registrationEnabled;
    if(!registrationEnabled) submitStatus.textContent='目前僅供查詢，尚未開放繳費登記或上傳證明。';
  }
  function showDifference(){
    const selected=items.find(f=>f.id===item.value);
    const actual=paidAmount.valueAsNumber;
    const delta=selected&&Number.isSafeInteger(actual)&&actual>=0?actual-selected.amount:0;
    difference.hidden=!delta;
    difference.textContent=delta?'與應繳金額相差 '+(delta>0?'多繳 ':'少繳 ')+'NT$ '+Math.abs(delta).toLocaleString('zh-TW')+'，仍可登記。':'';
  }
  paidAmount.addEventListener('input',showDifference);
  // 本人全部款項；合計與每項待繳金額由伺服器計算，與隊員首頁、LINE Bot 相同。
  const stateText=f=>f.review&&!f.due?'已登記繳款，待財務處理':f.paid&&f.due?'已登記，尚差 '+money(f.due):f.paid?'已登記繳費':f.due?'待繳 '+money(f.due):f.fee_kind==='voluntary'?'自願報名':'免繳';
  function showSummary(summary){
    summaryBox.hidden=!items.length||Boolean(presetFee);
    if(summaryBox.hidden) return;
    const total=document.createElement('div'), list=document.createElement('ul');
    total.className='fee-amount';
    total.innerHTML='<span>未繳合計</span><strong></strong>';
    total.querySelector('strong').textContent=money(summary.total);
    for(const f of items){
      const row=document.createElement('li'), button=document.createElement('button'), name=document.createElement('strong'), state=document.createElement('span');
      button.type='button'; button.className='subtle'; name.textContent=f.name; state.textContent=stateText(f); state.dataset.due=f.due?'1':'0';
      button.append(name,state); row.append(button); list.append(row);
      button.addEventListener('click',()=>{if(submitting) return;item.value=f.id;selectItem();details.scrollIntoView({block:'nearest'});});
    }
    summaryBox.replaceChildren(total,list);
  }
  function selectItem({keepPreview=false}={}){
    replacing=false;
    replace.hidden=true;
    const selected=items.find(f=>f.id===item.value);
    details.hidden=!selected;
    options(method,methods.length?'請選擇繳款方式':'尚無啟用的繳款方式',methods,m=>m.id,m=>m.name);
    clearMethod({keepPreview});
    if(!selected) return;
    byId('fee-amount').textContent='NT$ '+Number(selected.amount).toLocaleString('zh-TW');
    paidAmount.value=String(selected.amount);showDifference();
    sourceNote.hidden=!selected.note;
    sourceNote.textContent=selected.note?(selected.source==='season'?'計算：':'方案：')+selected.note:'';
    adjusted.hidden=!selected.adjusted;
    adjusted.textContent=selected.adjusted?'這筆款項在你登記後有變動。原本的登記與證明已保留'+(selected.due?'，尚差 '+money(selected.due):'')+'，請聯絡財務處理，不用重新上傳。':'';
    byId('fee-kind-note').hidden=selected.fee_kind!=='voluntary';
    byId('fee-already-paid').hidden=!selected.paid;
    byId('fee-already-paid').textContent=selected.fee_kind==='voluntary'?'✓ 已繳費，報名成功。':'✓ 已登記繳費。';
    byId('fee-unpaid').hidden=selected.paid;
    replace.hidden=!selected.paid||selected.adjusted;
    replace.disabled=!registrationEnabled||!methods.length;
    submit.textContent=selected.fee_kind==='voluntary'?'完成繳費及報名':'登記已繳費';
  }
  replace.addEventListener('click',()=>{
    const selected=items.find(f=>f.id===item.value);
    if(submitting||!registrationEnabled||!selected?.paid) return;
    replacing=true;
    replace.hidden=true;
    byId('fee-unpaid').hidden=false;
    submit.textContent='更新繳費資料';
    method.focus();
  });
  async function load(){
    try{
      const data=await get();
      byId('fee-member').textContent='#'+String(data.member.serial_no).padStart(3,'0')+' '+(data.member.nickname || '隊員');
      setRegistration(data.registration_enabled);
      items=data.items;methods=data.methods;
      options(item,'請選擇應繳項目',items,f=>f.id,f=>f.name+(f.paid?'（已繳費）':''));
      status.textContent=items.length?'':presetFee?'你不在此收費項目的名單內。':'目前沒有啟用中的應繳項目。';
      itemsBox.hidden=!items.length;
      showSummary(data.summary);
      if(items.length===1){item.value=items[0].id;selectItem();if(presetFee) byId('fee-title').textContent=items[0].name;}
    }catch(error){status.textContent=error.message;}
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(submitting||!registrationEnabled) return;
    const selected=items.find(f=>f.id===item.value);
    if(!selected||(selected.paid&&!replacing)||!method.value||!file.files[0]) return;
    if(file.files[0].size>5*1024*1024){submitStatus.textContent='證明檔案須在 5MB 以內。';return;}
    if(method.value==='bank_transfer' && !/^[0-9]{5}$/.test(last5.value)){submitStatus.textContent='銀行轉帳必須填寫帳號末五碼。';return;}
    if(!Number.isSafeInteger(paidAmount.valueAsNumber)||paidAmount.valueAsNumber<0){submitStatus.textContent='請填寫實際繳款金額（非負整數）。';return;}
    const wasPaid=selected.paid;
    const payload=new FormData(form);
    payload.set('fee_id',selected.id);
    payload.set('method_id',method.value);
    payload.set('amount',String(selected.amount));
    payload.set('paid_amount',String(paidAmount.valueAsNumber));
    payload.set('note',otherNote.value);
    if(method.value==='bank_transfer') payload.set('bank_last5',last5.value);
    submitting=true;
    for(const control of [item,method,otherNote,last5,paidAmount,file,submit])control.disabled=true;
    submitStatus.textContent='正在上傳證明…';
    try{
      const response=await fetch('/api/fees',{method:'POST',body:payload});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error||'登記失敗。');
      selected.paid=true;
      const latest=await get().catch(()=>null);
      if(latest){for(const f of latest.items) Object.assign(items.find(i=>i.id===f.id)??{},f);showSummary(latest.summary);}
      selectItem({keepPreview:true});
      // Keep only this local file preview visible after the successful submission.
      // It is never loaded from R2 or from another member's payment record.
      if(!preview.hidden){
        previewLabel.textContent='✓ 本次已上傳的證明';
        form.after(preview);
      }
      status.textContent=wasPaid?'✓ 繳費資料已更新。':selected.fee_kind==='voluntary'?'✓ 繳費成功，報名完成。':'✓ 繳費登記成功。';
      item.options[item.selectedIndex].textContent=selected.name+'（已繳費）';
    }catch(error){submitStatus.textContent=error.message;}
    finally{
      submitting=false;
      for(const control of [item,method,otherNote,paidAmount,file,submit])control.disabled=false;
      last5.disabled=last5Field.hidden;
    }
  });
  item.addEventListener('change',selectItem);
  method.addEventListener('change',selectMethod);
  void load();
})();
