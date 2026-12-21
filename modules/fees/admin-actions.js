
async function feesAdminSubmit(form, data, id, feedback) {
  switch (form.dataset.form) {
      case 'fee-item':
      case 'fee-method': {
        const isMethod = form.dataset.form === 'fee-method';
        const payload = {name:data.name,active:form.elements.active.checked};
        if(isMethod) payload.instructions=data.instructions;
        else {payload.default_amount=Number(data.default_amount);payload.fee_kind=data.fee_kind;}
        if(id) payload.version=Number(form.dataset.version);
        await api('/admin/fees'+(isMethod?'/methods':'')+(id?'/'+encodeURIComponent(id):''),id?'PATCH':'POST',payload);
        await showFees(); message('已儲存。'); break;
      }
      case 'fee-add':
        syncFeeSelection();
        if(!feeState.selected.size) {message('請先勾選隊員。',true,feedback);break;}
        await api('/admin/fees/'+feeState.current+'/entries','POST',{member_ids:[...feeState.selected]});
        await showFeeEntries(); message('應繳名單已新增。'); break;
      case 'fee-finance': {
        const formData=new FormData(form);
        await apiForm(feePaymentPath(feeState.current,id),formData);
        await showFeeEntries();message('繳費資料已儲存。');break;
      }
      case 'fee-amount':
        await api('/admin/fees/'+feeState.current+'/entries/'+encodeURIComponent(id),'PATCH',{amount_override:data.amount_override.trim()===''?null:Number(data.amount_override),version:Number(form.dataset.version)});
        await showFeeEntries(); message('個別金額已儲存。'); break;

  }
}

async function feesAdminClick(action, id, button) {
  switch (action) {
      case 'fee-registration':
        if(id==='1'&&!confirm('確認已可正式收集繳款證明？'))break;
        await api('/admin/fees/settings','PATCH',{registration_enabled:id==='1'});
        await showFees();message('公開繳費登記設定已更新。');break;
      case 'fee-share': {
        const link=feeShareLink(id,button.dataset.serial);
        try{await navigator.clipboard.writeText(link);message('已複製繳費連結。');}catch{prompt('複製繳費連結',link);}
        break;
      }
      case 'fee-edit': editFee(feeState.items.find(f=>f.id===id)); break;
      case 'fee-clear': editFee(); break;
      case 'fee-method-edit': editFeeMethod(feeState.methods.find(m=>m.id===id)); break;
      case 'fee-method-clear': editFeeMethod(); break;
      case 'fee-roster': await showFeeEntries(id); break;
      case 'fee-back': await showFees(); break;
      case 'fee-select-all':
      case 'fee-select-none':
        feeState.selected=new Set(action==='fee-select-all'?feeState.candidates.map(m=>m.id):[]);
        document.querySelector('#fee-member-picker').innerHTML=feeCandidateRows(document.querySelector('#fee-member-query').value); break;
      case 'fee-payment-revoke':
        if(confirm('確定撤銷這筆繳費登記？目前證明也會刪除，隊員可重新登記。')){
          await api(feePaymentPath(feeState.current,id),'DELETE',{version:Number(button.dataset.version)});
          await showFeeEntries();message('已撤銷繳費登記。');
        }
        break;
      case 'fee-member-remove':
        if(confirm('確定移出這名隊員？')) {
          await api('/admin/fees/'+feeState.current+'/entries/'+encodeURIComponent(id),'DELETE',{version:Number(button.dataset.version)});
          await showFeeEntries(); message('已移出名單。');
        }
        break;

  }
}
