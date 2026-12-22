'use strict';
(() => {
  const byId=id=>document.getElementById(id);
  const query=byId('fee-query'), member=byId('fee-member'), item=byId('fee-item'), method=byId('fee-method');
  const status=byId('fee-status'), itemsBox=byId('fee-items'), details=byId('fee-details');
  const instructions=byId('fee-instructions'), other=byId('fee-other'), otherNote=byId('fee-other-note');
  const replace=byId('fee-replace');
  const last5Field=byId('fee-bank-last5-field'), last5=byId('fee-bank-last5');
  const paidAmount=byId('fee-paid-amount'), difference=byId('fee-amount-difference');
  const form=byId('fee-payment-form'), file=byId('fee-file'), submit=byId('fee-submit'), submitStatus=byId('fee-submit-status');
  const preview=byId('fee-file-preview'), previewImage=byId('fee-preview-image'), previewLabel=byId('fee-preview-label'), previewName=byId('fee-preview-name');
  let previewUrl=null;
  const params=new URLSearchParams(location.search), presetFee=params.get('fee'), presetMember=params.get('member');
  let members=[], items=[], methods=[], generation=0, registrationEnabled=false, submitting=false, replacing=false;
  const serialLabel=n=>String(n).padStart(3,'0');
  const memberLabel=m=>'#'+serialLabel(m.serial_no)+' '+(m.nickname || '隊員');
  function options(select,placeholder,list,value,label){
    select.replaceChildren(new Option(placeholder,''));
    for(const entry of list) select.add(new Option(label(entry),String(value(entry))));
    select.disabled=!list.length;
  }
  async function get(serial){
    const search=new URLSearchParams();
    if(serial) search.set('member',serial);
    if(presetFee) search.set('fee',presetFee);
    const response=await fetch('/api/fees?'+search,{cache:'no-store'});
    const body=await response.json();
    if(!response.ok) throw new Error(body.error || '無法取得資料。');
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
    byId('fee-kind-note').hidden=selected.fee_kind!=='voluntary';
    byId('fee-already-paid').hidden=!selected.paid;
    byId('fee-already-paid').textContent=selected.fee_kind==='voluntary'?'✓ 已繳費，報名成功。':'✓ 已登記繳費。';
    byId('fee-unpaid').hidden=selected.paid;
    replace.hidden=!selected.paid;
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
  async function selectMember(){
    const current=++generation;
    items=[]; methods=[]; itemsBox.hidden=true; details.hidden=true; clearMethod();
    if(!member.value){status.textContent='';return;}
    status.textContent='正在取得應繳項目…';
    try{
      const data=await get(member.value);
      if(current!==generation) return;
      setRegistration(data.registration_enabled);
      items=data.items;methods=data.methods;
      options(item,'請選擇應繳項目',items,f=>f.id,f=>f.name+(f.paid?'（已繳費）':''));
      status.textContent=items.length?'':presetFee?'這個隊員不在此收費項目的名單內。':'目前沒有啟用中的應繳項目。';
      itemsBox.hidden=!items.length;
      if(items.length===1){item.value=items[0].id;selectItem();}
    }catch(error){if(current===generation) status.textContent=error.message;}
  }
  function filterMembers(){
    const previous=member.value;
    const q=query.value.trim().toLowerCase().replace(/^#/,'');
    const filtered=members.filter(m=>!q || String(m.serial_no).includes(q) || serialLabel(m.serial_no).includes(q) || (m.nickname||'').toLowerCase().includes(q));
    options(member,filtered.length?'請選擇隊員':'找不到符合的隊員',filtered,m=>m.serial_no,memberLabel);
    if(filtered.some(m=>String(m.serial_no)===previous)) member.value=previous;
    if(previous!==member.value) void selectMember();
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
    payload.set('member',member.value);
    payload.set('fee_id',selected.id);
    payload.set('method_id',method.value);
    payload.set('amount',String(selected.amount));
    payload.set('paid_amount',String(paidAmount.valueAsNumber));
    payload.set('note',otherNote.value);
    if(method.value==='bank_transfer') payload.set('bank_last5',last5.value);
    submitting=true;
    for(const control of [query,member,item,method,otherNote,last5,paidAmount,file,submit])control.disabled=true;
    submitStatus.textContent='正在上傳證明…';
    try{
      const response=await fetch('/api/fees',{method:'POST',body:payload});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error||'登記失敗。');
      selected.paid=true;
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
      for(const control of [query,member,item,method,otherNote,paidAmount,file,submit])control.disabled=false;
      last5.disabled=last5Field.hidden;
    }
  });
  query.addEventListener('input',filterMembers);
  member.addEventListener('change',selectMember);
  item.addEventListener('change',selectItem);
  method.addEventListener('change',selectMethod);
  get().then(data=>{
    members=data.members;setRegistration(data.registration_enabled);
    if(data.fee) byId('fee-title').textContent=data.fee.name;
    filterMembers();
    if(presetMember && /^\d{1,15}$/.test(presetMember) && members.some(m=>String(m.serial_no)===String(Number(presetMember)))){
      member.value=String(Number(presetMember));void selectMember();
    }
  }).catch(error=>{
    status.textContent=error.message;
    options(member,'無法載入隊員',[],()=>'',()=> '');
  });
})();
