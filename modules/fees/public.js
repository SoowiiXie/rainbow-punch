'use strict';
(() => {
  const byId=id=>document.getElementById(id);
  const method=byId('fee-method');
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
  const money=n=>'NT$ '+Number(n).toLocaleString('en-US');
  let items=[], methods=[], registrationEnabled=false, submitting=false, replacing=false, chosen='';
  function options(select,placeholder,list,value,label){
    select.replaceChildren(new Option(placeholder,''));
    for(const entry of list) select.add(new Option(label(entry),String(value(entry))));
    select.disabled=!list.length;
  }
  // 只取得登入者本人的項目；隊員由伺服器依登入帳號判斷。
  async function get(){
    const response=await fetch('/api/fees'+(presetFee?'?fee='+encodeURIComponent(presetFee):''),{cache:'no-store'}).catch(()=>{throw new Error(t('common.cant_connect_try_again_later'));});
    const body=await response.json();
    if(response.status===401||response.status===403){
      byId('fee-login').hidden=false;
      const link=byId('fee-login').querySelector('a');
      if(response.status===401) link.href='/home?next='+encodeURIComponent(location.pathname+location.search);
      else link.textContent=t('common.go_member_home');
    }
    if(!response.ok) throw new Error(response.status===401?t('fees.log_in_then_come_back_page'):i18nError(body, t('fees.couldnt_get_data')));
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
      submitStatus.textContent=t('fees.proof_file_must_5_mb_smaller');
      return;
    }
    if(!['image/jpeg','image/png','application/pdf'].includes(chosen.type)){
      file.value='';
      submitStatus.textContent=t('fees.proof_must_jpg_png_pdf');
      return;
    }
    previewLabel.textContent=t('fees.selected_proof');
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
    byId('fee-instructions-text').textContent=selected.instructions || t('fees.no_payment_instructions_yet_ask_staff');
    instructions.hidden=false;
    other.hidden=selected.id!=='other';
    form.hidden=false;
    submit.disabled=!registrationEnabled;
    file.disabled=!registrationEnabled;
    const transfer=selected.id==='bank_transfer';
    last5Field.hidden=!transfer; last5.required=transfer&&registrationEnabled; last5.disabled=!transfer||!registrationEnabled;
    if(!registrationEnabled) submitStatus.textContent=t('fees.view_only_for_now_payment_reporting');
  }
  function showDifference(){
    const selected=items.find(f=>f.id===chosen);
    const actual=paidAmount.valueAsNumber;
    const delta=selected&&Number.isSafeInteger(actual)&&actual>=0?actual-selected.amount:0;
    difference.hidden=!delta;
    difference.textContent=delta?delta>0?t('fees.amount_more_than_amount_due_can', { amount: money(delta) }):t('fees.amount_less_than_amount_due_can', { amount: money(-delta) }):'';
  }
  paidAmount.addEventListener('input',showDifference);
  // 本人全部款項；合計與每項待繳金額由伺服器計算，與隊員首頁、LINE Bot 相同。
  const stateText=f=>f.due?(f.paid?t('fees.reported_due_still_due', { due: money(f.due) }):money(f.due))
    :f.review?t('fees.payment_reported_2'):!f.paid&&f.fee_kind==='voluntary'?money(f.amount):'';
  // 一項一列，點了在那一列下面展開繳費內容；再點一次收起。
  function feeRow(f){
    const row=document.createElement('li'), button=document.createElement('button'), name=document.createElement('strong'), state=document.createElement('span');
    button.type='button'; button.className='fee-row'; button.dataset.fee=f.id; button.setAttribute('aria-expanded','false'); name.textContent=f.name; state.textContent=stateText(f); state.dataset.due=f.due?'1':'0';
    button.append(name); if(state.textContent) button.append(state); row.append(button);
    button.addEventListener('click',()=>{if(submitting) return;chosen=chosen===f.id?'':f.id;selectItem();button.scrollIntoView({block:'nearest'});});
    return row;
  }
  // 依伺服器的 due、paid、review 分組；不把登記繳款當成已對帳。
  const historyPageSize=10;
  const groupPages=new Map(), groupOpen=new Map();
  function showSummary(summary){
    for(const group of summaryBox.querySelectorAll('[data-fee-group]')) groupOpen.set(group.dataset.feeGroup,group.open);
    itemsBox.append(details); // 清單重畫前先移出來，畫好再放回選中的那一列
    summaryBox.hidden=!items.length||Boolean(presetFee);
    if(summaryBox.hidden) return;
    const total=document.createElement('div');
    total.className='fee-total';
    total.innerHTML='<span>' + t('fees.total_unpaid') + '</span><strong></strong>';
    total.querySelector('strong').textContent=money(summary.total);
    summaryBox.replaceChildren(total);
    const due=items.filter(f=>f.due>0);
    const review=items.filter(f=>!f.due&&f.review);
    const optional=items.filter(f=>!f.due&&!f.review&&!f.paid&&f.fee_kind==='voluntary');
    const free=items.filter(f=>!f.due&&!f.review&&!f.paid&&f.fee_kind!=='voluntary');
    const paid=items.filter(f=>!f.due&&!f.review&&f.paid);
    addGroup('due', t('fees.payments_due_count_item', { count: due.length }), due, true);
    addGroup('review', t('fees.member_review_group', { count: review.length }), review, true);
    addGroup('optional', t('fees.member_optional_group', { count: optional.length }), optional, true);
    addGroup('paid', t('fees.paid_group', { count: paid.length }), paid, false, true);
    addGroup('free', t('fees.member_free_group', { count: free.length }), free, false, true);
  }
  function addGroup(key,label,rows,initiallyOpen,paged=false){
    if(!rows.length) return;
    const group=document.createElement('details'), heading=document.createElement('summary'), list=document.createElement('ul'), nav=document.createElement('div');
    const selectedIndex=rows.findIndex(f=>f.id===chosen);
    const pages=paged?Math.ceil(rows.length/historyPageSize):1;
    let page=selectedIndex>=0&&paged?Math.floor(selectedIndex/historyPageSize)+1:Math.min(groupPages.get(key)??1,pages);
    group.className='fee-done'; group.dataset.feeGroup=key; heading.textContent=label;
    group.open=selectedIndex>=0||(groupOpen.get(key)??initiallyOpen);
    nav.className='admin-actions member-page-controls';
    function draw(){
      groupPages.set(key,page);
      const visible=paged?rows.slice((page-1)*historyPageSize,page*historyPageSize):rows;
      list.replaceChildren(...visible.map(feeRow));
      // 只有這一組被換頁；其他收費項目的表單和預覽不重畫。
      if(pages>1){
        const prev=document.createElement('button'), next=document.createElement('button'), index=document.createElement('span');
        for(const button of [prev,next]){button.type='button';button.className='subtle';}
        prev.textContent=t('common.previous');prev.disabled=page===1;
        next.textContent=t('common.next');next.disabled=page===pages;
        index.setAttribute('role','status');index.textContent=t('common.page_page_pages',{page,pages});
        function go(step){
          if(submitting||page+step<1||page+step>pages) return;
          if(rows.some(f=>f.id===chosen)){
            itemsBox.append(details);chosen='';selectItem();
          }
          page+=step;draw();heading.focus({preventScroll:true});group.scrollIntoView({block:'start'});
        }
        prev.addEventListener('click',()=>go(-1));next.addEventListener('click',()=>go(1));
        nav.replaceChildren(prev,index,next);
      }
    }
    group.append(heading,list);
    if(pages>1) group.append(nav);
    draw();summaryBox.append(group);
  }
  function placeDetails(){
    for(const button of summaryBox.querySelectorAll('[data-fee]')){
      const open=button.dataset.fee===chosen;
      button.setAttribute('aria-expanded',String(open));
      if(open){button.after(details);const group=button.closest('details');if(group) group.open=true;}
    }
  }
  function selectItem({keepPreview=false}={}){
    replacing=false;
    replace.hidden=true;
    const selected=items.find(f=>f.id===chosen);
    details.hidden=!selected;
    placeDetails();
    options(method,methods.length?t('fees.choose_payment_method_2'):t('fees.no_active_payment_methods'),methods,m=>m.id,m=>m.name);
    clearMethod({keepPreview});
    if(!selected) return;
    byId('fee-amount').textContent='NT$ '+Number(selected.amount).toLocaleString('en-US');
    byId('fee-amount').parentElement.hidden=!presetFee&&!selected.paid; // 清單那一列已經有金額
    paidAmount.value=String(selected.amount);showDifference();
    sourceNote.hidden=!selected.note;
    sourceNote.textContent=selected.note?(selected.source==='season'?t('fees.calculation'):t('fees.option'))+selected.note:'';
    adjusted.hidden=!selected.adjusted;
    adjusted.textContent=selected.adjusted?t('fees.charge_changed_after_reported_payment_report_2')+(selected.due?t('fees.due_still_due', { due: money(selected.due) }):''):'';
    byId('fee-kind-note').hidden=selected.fee_kind!=='voluntary';
    byId('fee-already-paid').hidden=!selected.paid;
    byId('fee-already-paid').textContent=selected.fee_kind==='voluntary'?t('fees.paid_registered'):t('fees.payment_reported');
    byId('fee-unpaid').hidden=selected.paid;
    replace.hidden=!selected.paid||selected.adjusted;
    replace.disabled=!registrationEnabled||!methods.length;
    submit.textContent=selected.fee_kind==='voluntary'?t('fees.pay_register'):t('fees.report_payment');
  }
  replace.addEventListener('click',()=>{
    const selected=items.find(f=>f.id===chosen);
    if(submitting||!registrationEnabled||!selected?.paid) return;
    replacing=true;
    replace.hidden=true;
    byId('fee-unpaid').hidden=false;
    submit.textContent=t('fees.update_payment_details');
    method.focus();
  });
  async function load(){
    try{
      const data=await get();
      setRegistration(data.registration_enabled);
      items=data.items;methods=data.methods;
      status.textContent=items.length?'':presetFee?t('fees.arent_on_list_for_fee_item'):t('fees.theres_nothing_pay_right_now');
      itemsBox.hidden=!items.length;
      showSummary(data.summary);
      if(items.length===1&&(presetFee||items[0].due||items[0].review||(!items[0].paid&&items[0].fee_kind==='voluntary'))){chosen=items[0].id;selectItem();if(presetFee) byId('fee-title').textContent=items[0].name;}
    }catch(error){status.textContent=error.message;}
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(submitting||!registrationEnabled) return;
    const selected=items.find(f=>f.id===chosen);
    if(!selected||(selected.paid&&!replacing)||!method.value||!file.files[0]) return;
    if(file.files[0].size>5*1024*1024){submitStatus.textContent=t('fees.proof_file_must_5_mb_smaller');return;}
    if(method.value==='bank_transfer' && !/^[0-9]{5}$/.test(last5.value)){submitStatus.textContent=t('fees.for_bank_transfers_enter_last_5_2');return;}
    if(!Number.isSafeInteger(paidAmount.valueAsNumber)||paidAmount.valueAsNumber<0){submitStatus.textContent=t('fees.enter_amount_paid_whole_number_0');return;}
    const wasPaid=selected.paid;
    const payload=new FormData(form);
    payload.set('fee_id',selected.id);
    payload.set('method_id',method.value);
    payload.set('amount',String(selected.amount));
    payload.set('paid_amount',String(paidAmount.valueAsNumber));
    payload.set('note',otherNote.value);
    if(method.value==='bank_transfer') payload.set('bank_last5',last5.value);
    submitting=true;
    for(const control of [method,otherNote,last5,paidAmount,file,submit])control.disabled=true;
    submitStatus.textContent=t('fees.uploading_proof');
    try{
      const response=await fetch('/api/fees',{method:'POST',body:payload}).catch(()=>{throw new Error(t('common.cant_connect_try_again_later'));});
      const data=await response.json();
      if(!response.ok) throw new Error(i18nError(data, t('fees.couldnt_report_payment')));
      selected.paid=true;
      const latest=await get().catch(()=>null);
      if(latest){for(const f of latest.items) Object.assign(items.find(i=>i.id===f.id)??{},f);showSummary(latest.summary);}
      selectItem({keepPreview:true});
      // Keep only this local file preview visible after the successful submission.
      // It is never loaded from R2 or from another member's payment record.
      if(!preview.hidden){
        previewLabel.textContent=t('fees.proof_uploaded');
        byId('fee-unpaid').after(preview); // 登記後表單會收起，預覽要放在外面才看得到
      }
      status.textContent=wasPaid?t('fees.payment_details_updated'):selected.fee_kind==='voluntary'?t('fees.paid_registered_2'):t('fees.payment_reported_3');
    }catch(error){submitStatus.textContent=error.message;}
    finally{
      submitting=false;
      for(const control of [method,otherNote,paidAmount,file,submit])control.disabled=false;
      last5.disabled=last5Field.hidden;
    }
  });
  method.addEventListener('change',selectMethod);
  void load();
})();
