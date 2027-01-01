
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
        await showFees(); message(t('common.saved')); break;
      }
      case 'fee-add':
        syncFeeSelection();
        if(!feeState.selected.size) {message(t('fees.tick_members_first'),true,feedback);break;}
        await api('/admin/fees/'+feeState.current+'/entries','POST',{member_ids:[...feeState.selected]});
        await showFeeEntries(); message(t('fees.added_payment_list')); break;
      case 'fee-finance': {
        const formData=new FormData(form);
        await apiForm(feePaymentPath(feeState.current,id),formData);
        await showFeeEntries();message(t('fees.payment_details_saved'));break;
      }
      case 'fee-season': {
        const path='/admin/fees/seasons/'+encodeURIComponent(id), payload={daily_rate:Number(data.daily_rate),season_cap:Number(data.season_cap),active:form.elements.active.checked,version:Number(form.dataset.version)};
        const {effect}=await api(path,'PUT',{...payload,preview:true});
        if(!confirm((payload.active?t('fees.after_saving_members_member_owes_practice', { members: effect.members, total: feeMoney(effect.total) }):t('fees.if_turn_off_unpaid_practice_fees')) + (effect.paid_changed?t('fees.changes_changed_member_whom_paid_changed_already', { changed: effect.changed, paid_changed: effect.paid_changed }):t('fees.changes_changed_member', { changed: effect.changed })) + t('fees.save')))break;
        await api(path,'PUT',payload);
        await showFees();message(t('fees.practice_fee_settings_saved'));break;
      }
      case 'fee-amount':
        await api('/admin/fees/'+feeState.current+'/entries/'+encodeURIComponent(id),'PATCH',{amount_override:data.amount_override.trim()===''?null:Number(data.amount_override),version:Number(form.dataset.version)});
        await showFeeEntries(); message(t('fees.individual_amount_saved')); break;

  }
}

async function feesAdminClick(action, id, button) {
  switch (action) {
      case 'fee-filter':
        feeState.filter=feeState.filter===id?'all':id;
        document.querySelector('#fee-entry-filter').value=feeState.filter;
        filterFeeEntries(); break;
      case 'fee-registration':
        if(id==='1'&&!confirm(t('fees.ready_start_collecting_proof_payment_for')))break;
        await api('/admin/fees/settings','PATCH',{registration_enabled:id==='1'});
        await showFees();message(t('fees.payment_reporting_setting_updated'));break;
      case 'fee-share': {
        const link=feeShareLink(id);
        try{await navigator.clipboard.writeText(link);message(t('fees.payment_link_copied'));}catch{prompt(t('fees.copy_payment_link_2'),link);}
        break;
      }
      case 'fee-item-page':
        feeState.itemPages[button.dataset.group] = Number(button.dataset.page);
        adminFoldState.set('fees:items:' + button.dataset.group, true);
        renderFeeItems();
        break;
      case 'fee-history-page':
        feeState.historyPage = Number(button.dataset.page);
        renderFeeHistory();
        break;
      case 'fee-entry-page':
        feeState.entryPage = Number(button.dataset.page);
        filterFeeEntries(false);
        break;
      case 'fee-edit': editFee(feeState.items.find(f=>f.id===id)); break;
      case 'fee-clear': editFee(); break;
      case 'fee-method-edit': editFeeMethod(feeState.methods.find(m=>m.id===id)); break;
      case 'fee-method-clear': editFeeMethod(); break;
      case 'fee-roster': await showFeeEntries(id); break;
      case 'fee-back': await showFees(); break;
      case 'fee-select-all':
      case 'fee-select-none':
        syncFeeSelection();
        if(action==='fee-select-all') {
          for(const member of feeCandidateMatches(document.querySelector('#fee-member-query').value)) feeState.selected.add(member.id);
        } else feeState.selected.clear();
        document.querySelector('#fee-member-picker').innerHTML=feeCandidateRows(document.querySelector('#fee-member-query').value);
        showFeeSelectionCount(); break;
      case 'fee-payment-revoke':
        if(confirm(t('fees.withdraw_payment_record_current_proof_deleted'))){
          await api(feePaymentPath(feeState.current,id),'DELETE',{version:Number(button.dataset.version)});
          await showFeeEntries();message(t('fees.payment_record_withdrawn'));
        }
        break;
      case 'fee-reviewed':
        if(confirm(t('fees.mark_change_as_handled_only_removes'))){
          await api(feePaymentPath(feeState.current,id),'PATCH',{version:Number(button.dataset.version),reviewed:true});
          await showFeeEntries();message(t('fees.marked_as_handled'));
        }
        break;
      case 'fee-member-remove':
        if(confirm(t('fees.remove_member'))) {
          await api('/admin/fees/'+feeState.current+'/entries/'+encodeURIComponent(id),'DELETE',{version:Number(button.dataset.version)});
          await showFeeEntries(); message(t('common.removed_from_list'));
        }
        break;

  }
}
