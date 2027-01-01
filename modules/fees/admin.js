const feeState = {items:[],methods:[],current:null,selected:new Set(),candidates:[],query:'',filter:'all',methodFilter:'all',sort:'serial',itemPages:{},entryPage:1,historyPage:1,history:[]};
const feeMemberLabel = m => '#'+String(m.serial_no ?? '').padStart(3,'0')+' '+(m.nickname && m.name ? m.nickname+punct.open+m.name+punct.close : m.nickname || m.name || '');
const feeKindLabel = kind=>kind==='voluntary'?t('fees.optional_registration'):t('fees.required_payment');
function feeShareLink(id){const url=new URL('/fees',location.origin);url.searchParams.set('fee',id);return url.href;}
const feeMoney = n => 'NT$ '+Number(n).toLocaleString('en-US');
const feeSourceLabel = {activity:t('fees.charged_by_activity_registration'),season:t('fees.charged_by_practice_answers_provisional')};
const feeReviewLabel = {cancelled:t('fees.cancelled_after_payment_was_reported_needs'),amount_changed:t('fees.amount_changed_after_payment_was_reported')};
const feeReasonLabel = {registration:t('fees.registration_changed'),activity_status:t('fees.activity_cancelled_restored'),confirmed:t('fees.charge_confirmed_by_staff'),intention:t('fees.practice_answer_changed'),practice_day:t('fees.practice_cancelled_restored'),season_rule:t('fees.practice_fee_settings'),fee_mode:t('fees.activity_fee_settings_changed')};
// 賽季練習費：沒有設定的賽季不計費。欄位不預填金額，避免把展示用的數字套到正式賽季。
function feeSeasonCard(s) {
  return `<details class="member-optional"><summary>${esc(s.name)}${punct.pipe}${{draft:t('common.draft'),active:t('common.in_progress'),closed:t('common.ended')}[s.status]}${punct.pipe}${!s.version?t('common.not_set'):s.active?t('fees.daily_rate_day_capped_at_season_cap_member_count', { daily_rate: feeMoney(s.daily_rate), season_cap: feeMoney(s.season_cap), member_count: s.member_count, total_amount: feeMoney(s.total_amount) }):t('common.inactive')}</summary>
<form class="admin-form" data-form="fee-season" data-id="${esc(s.id)}" data-version="${esc(s.version)}"><div class="form-grid"><label>${t('fees.daily_rate_nt')}<input type="number" name="daily_rate" min="0" step="1" required value="${esc(s.daily_rate)}"></label><label>${t('fees.season_cap_nt')}<input type="number" name="season_cap" min="0" step="1" required value="${esc(s.season_cap)}"></label></div>
<label class="check"><input type="checkbox" name="active" ${!s.version||s.active?'checked':''}>${t('fees.charge_for_season')}</label><div class="admin-actions"><button>${t('fees.preview_save')}</button></div></form></details>`;
}
function feeItemForm(f={}) {
  return `<form class="admin-form" data-form="fee-item" data-id="${esc(f.id)}" data-version="${esc(f.version)}">
<label>${t('fees.fee_item')}<input name="name" maxlength="120" required value="${esc(f.name)}"></label>
<label>${t('fees.fee_type')}<select name="fee_kind"><option value="required" ${f.fee_kind!=='voluntary'?'selected':''}>${t('fees.required_reminds_members_who_havent_paid')}</option><option value="voluntary" ${f.fee_kind==='voluntary'?'selected':''}>${t('fees.optional_registered_only_once_paid')}</option></select></label>
<label>${t('fees.default_amount_nt')}<input type="number" name="default_amount" min="0" step="1" required value="${esc(f.default_amount ?? '')}"></label>
<label class="check"><input type="checkbox" name="active" ${f.active !== false ? 'checked' : ''}>${t('common.active')}</label>
<div class="admin-actions"><button>${f.id ? t('common.save_changes') : t('common.add_fee_item')}</button>${f.id ? '<button type="button" class="subtle" data-action="fee-clear">' + t('common.cancel_editing') + '</button>' : ''}</div></form>`;
}
function feeMethodForm(m={}) {
  return `<form class="admin-form" data-form="fee-method" data-id="${esc(m.id)}" data-version="${esc(m.version)}">
<label>${t('fees.payment_method')}<input name="name" maxlength="80" required value="${esc(m.name)}"></label>
<label>${t('fees.how_pay')}<textarea name="instructions" maxlength="1200" rows="3">${esc(m.instructions)}</textarea></label>
<label class="check"><input type="checkbox" name="active" ${m.active !== false ? 'checked' : ''}>${t('common.active')}</label>
<div class="admin-actions"><button>${m.id ? t('common.save_changes') : t('fees.add_method')}</button>${m.id ? '<button type="button" class="subtle" data-action="fee-method-clear">' + t('common.cancel_editing') + '</button>' : ''}</div></form>`;
}
function editFee(f={}) {
  const target = document.querySelector('#fee-editor');
  if (target) target.innerHTML = f.id ? '<h2>' + t('fees.edit_fee_item') + '</h2>' + feeItemForm(f) : adminAdd(t('common.add_fee_item'), feeItemForm());
  target?.scrollIntoView({block:'nearest'});
}
function editFeeMethod(m={}) {
  const target = document.querySelector('#fee-method-editor');
  if (target) target.innerHTML = m.id ? '<h2>' + t('fees.edit_payment_method') + '</h2>' + feeMethodForm(m) : adminAdd(t('common.add_payment_method'), feeMethodForm());
  target?.scrollIntoView({block:'nearest'});
}
function feeItemRow(f) {
  // 摘要保留財務待辦與金額，來源、預設金額及操作展開再看。
  const facts = f.fee_kind === 'voluntary' ? [t('fees.paid_count_registered', { paid_count: f.paid_count })]
    : [t('fees.total_amount_due', { total_amount: feeMoney(f.total_amount) }), t('fees.paid_count_paid', { paid_count: f.paid_count })];
  facts.push(t('fees.paid_total_reported', { paid_total: feeMoney(f.paid_total) }));
  if (f.mismatch_count) facts.push(t('fees.mismatch_count_amount_doesnt_match', { mismatch_count: f.mismatch_count }));
  const detail = [feeKindLabel(f.fee_kind), f.source ? feeSourceLabel[f.source] : t('fees.default_default_amount', { default_amount: feeMoney(f.default_amount) }),
    f.fee_kind === 'voluntary' ? t('fees.member_count_can_register', { member_count: f.member_count }) : t('fees.member_count_member', { member_count: f.member_count })];
  return `<li><details class="admin-fold-row" ${adminFoldAttrs('fee-item:' + f.id)}><summary><strong>${esc(f.name)}</strong>${f.review_count ? ` <span class="admin-tag" data-tone="warning">${t('fees.review_count_need_finance', { review_count: f.review_count })}</span>` : ''}<span class="admin-fold-meta">${facts.join(punct.pipe)}</span></summary><div class="admin-fold-body"><p>${detail.join(punct.pipe)}</p><div class="admin-actions">${f.source ? '' : `<button class="subtle" data-action="fee-edit" data-id="${esc(f.id)}">${t('common.edit')}</button>`}<button class="subtle" data-action="fee-roster" data-id="${esc(f.id)}">${t('fees.payment_list')}</button><button class="subtle" data-action="fee-share" data-id="${esc(f.id)}">${t('fees.copy_payment_link')}</button></div></div></details></li>`;
}

function feeItemGroups(items) {
  return [[true, 'active', t('common.active')], [false, 'inactive', t('common.inactive_2')]].map(([active,key,label]) => {
    const group = items.filter(f => Boolean(f.active) === active);
    const {items:rows,page,pages,total} = paginateMembers(group, feeState.itemPages[key] ?? 1);
    feeState.itemPages[key] = page;
    return total ? adminFoldGroup('fees:items:' + key, label + punct.open + total + punct.close,
      '<ul class="admin-list admin-fold-list">' + rows.map(feeItemRow).join('') + '</ul>' + adminPageControls('fee-item-page',key,page,pages), active) : '';
  }).join('') || '<p>' + t('fees.no_fee_items_yet') + '</p>';
}

function renderFeeItems() {
  const target = document.querySelector('#fee-items');
  if (target) target.innerHTML = feeItemGroups(feeState.items);
}

async function showFees() {
  const panel = document.querySelector('#panel');
  const [{items,registration_enabled},{methods},{seasons}] = await Promise.all([api('/admin/fees'),api('/admin/fees/methods'),api('/admin/fees/seasons')]);
  if (!panel.isConnected || session.tab !== 'fees') return;
  Object.assign(feeState,{items,methods,current:null,candidates:[],selected:new Set(),query:'',filter:'all',methodFilter:'all',sort:'serial'});
  const reporting = registration_enabled ? t('fees.payment_reporting_open') : t('fees.not_open_yet_view_only');
  panel.innerHTML = `<section class="admin-card" id="fee-editor">${adminAdd(t('common.add_fee_item'), feeItemForm())}</section>
<section class="admin-card"><h2>${t('fees.fee_item')}</h2><div id="fee-items">${feeItemGroups(items)}</div></section>
<section class="admin-card">${adminFoldGroup('fees:reporting', t('fees.payment_reporting_for_members') + punct.pipe + reporting, `<div class="admin-actions"><button class="subtle" data-action="fee-registration" data-id="${registration_enabled?'0':'1'}">${registration_enabled?t('fees.close_payment_reporting'):t('fees.open_payment_reporting')}</button></div>`)}</section>
<section class="admin-card">${adminFoldGroup('fees:season-settings', t('fees.season_practice_fees_provisional_rule'), '<p>' + t('fees.amount_due_days_answered_going_not') + '</p>' + (seasons.length ? seasons.map(feeSeasonCard).join('') : '<p>' + t('fees.no_seasons_yet') + '</p>'))}</section>
<section class="admin-card" id="fee-method-editor">${adminAdd(t('common.add_payment_method'), feeMethodForm())}</section>
<section class="admin-card">${adminFoldGroup('fees:methods', t('fees.payment_method') + punct.open + methods.length + punct.close, methods.map(m=>`<div class="admin-list"><strong>${esc(m.name)}${m.active ? '' : punct.pipe + t('common.inactive_2')}</strong><p class="pre-wrap">${esc(m.instructions || t('fees.no_payment_instructions_yet'))}</p><button class="subtle" data-action="fee-method-edit" data-id="${esc(m.id)}">${t('common.edit')}</button></div>`).join(''))}</section>`;
}
function feeCandidateMatches(query='', candidates=feeState.candidates) {
  const q=query.trim().toLowerCase().replace(/^#/,'');
  const masked=maskedName(q);
  return candidates.filter(m=>!q||(masked?masked(m.name??''):feeMemberLabel(m).toLowerCase().includes(q)));
}
function feeCandidateRows(query='') {
  const matches=feeCandidateMatches(query);
  return matches.length ? matches.map(m=>`<label class="check"><input type="checkbox" name="fee_member_ids" value="${esc(m.id)}" ${feeState.selected.has(m.id)?'checked':''}>${esc(feeMemberLabel(m))}</label>`).join('') : '<p>' + t('fees.no_matching_members_add') + '</p>';
}
function showFeeSelectionCount() {
  const count=document.querySelector('#fee-member-selected');
  if(count) count.textContent=t('fees.members_selected_count', { count: feeState.selected.size });
}
function syncFeeSelection() {
  for(const input of document.querySelectorAll('input[name="fee_member_ids"]')) {
    if(input.checked) feeState.selected.add(input.value); else feeState.selected.delete(input.value);
  }
  showFeeSelectionCount();
}

function feePaymentPath(id,memberId){return '/admin/fees/'+encodeURIComponent(id)+'/entries/'+encodeURIComponent(memberId)+'/payment';}
function feePaymentForm(e,methods){
  const choices=methods.filter(m=>m.active||m.id===e.payment_method_id);
  const transfer=e.payment_method_id==='bank_transfer', other=e.payment_method_id==='other';
  return `<form class="admin-form" data-form="fee-finance" data-id="${esc(e.member_id)}" enctype="multipart/form-data">
<input type="hidden" name="version" value="${esc(e.version)}">
<label>${t('fees.amount_recorded_nt')}<input type="number" name="paid_amount" min="0" step="1" value="${esc(e.paid_amount??e.amount)}" required></label>
<label>${t('fees.payment_method')}<select name="method_id" required><option value="">${t('common.select')}</option>${choices.map(m=>`<option value="${esc(m.id)}"${m.id===e.payment_method_id?' selected':''}>${esc(m.name)}${m.active?'':t('common.inactive_3')}</option>`).join('')}</select></label>
<div data-fee-bank ${transfer?'':'hidden'}><label>${t('fees.last_5_digits_bank_account')}<input name="bank_last5" type="text" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" value="${esc(e.bank_last5)}" ${transfer?'required':'disabled'}></label></div>
<div data-fee-other ${other?'':'hidden'}><label>${t('fees.describe_other_method')}<input name="note" maxlength="200" value="${esc(e.payment_note)}" ${other?'':'disabled'}></label></div>
<label>${e.has_proof?t('fees.replace_proof_leave_empty_keep_current'):t('fees.proof_payment_required')}<input type="file" name="file" accept="image/jpeg,image/png,application/pdf" ${e.has_proof?'':'required'}></label><small>${t('fees.jpg_png_pdf_up_5_mb_2')}</small>
<div class="admin-actions"><button>${e.paid_at?t('common.save_correction'):t('fees.report_payment')}</button>${e.paid_at?`<button type="button" class="danger" data-action="fee-payment-revoke" data-id="${esc(e.member_id)}" data-version="${esc(e.version)}">${t('fees.withdraw_payment')}</button>`:''}</div></form>`;
}
function feeEntryRow(e,id,kind,methods,source){
  const paid=Boolean(e.paid_at), mismatch=paid&&e.paid_amount!==e.amount;
  const proof='/api/admin/fees/'+encodeURIComponent(id)+'/entries/'+encodeURIComponent(e.member_id)+'/proof';
  return `<li data-fee-entry data-name="${esc(feeMemberLabel(e).toLowerCase())}" data-legal-name="${esc(e.name)}" data-status="${paid?'paid':'unpaid'}" data-mismatch="${mismatch?'1':'0'}" data-review="${e.review_reason?'1':'0'}" data-method="${esc(e.payment_method_id)}" data-last5="${esc(e.bank_last5)}" data-serial="${esc(e.serial_no)}" data-amount="${esc(e.amount)}" data-paid-amount="${paid?esc(e.paid_amount):''}">
<details class="admin-fold-row" ${adminFoldAttrs('fee-entry:'+id+':'+e.member_id)}><summary><strong>${esc(feeMemberLabel(e))}${e.active?'':t('common.inactive_3')}</strong> <span class="admin-tag" data-tone="${paid?'success':'warning'}">${paid?(kind==='voluntary'?t('common.registered'):t('fees.paid')):(kind==='voluntary'?t('fees.not_registered'):t('fees.unpaid'))}</span>${e.review_reason?` <span class="admin-tag" data-tone="warning">${t('fees.needs_finance')}</span>`:''}
<span class="admin-fold-meta">${[paid&&!mismatch?feeMoney(e.amount):t('fees.due_amount',{amount:feeMoney(e.amount)}),mismatch?t('fees.reported_paid_amount',{paid_amount:feeMoney(e.paid_amount)}):'',mismatch?(e.paid_amount<e.amount?t('fees.amount_doesnt_match_amount_short',{amount:feeMoney(e.amount-e.paid_amount)}):t('fees.amount_doesnt_match_amount_over',{amount:feeMoney(e.paid_amount-e.amount)})):'',paid&&e.payment_method_name?esc(e.payment_method_name):'',paid&&e.bank_last5?t('fees.last_5_digits_bank_last5',{bank_last5:esc(e.bank_last5)}):''].filter(Boolean).join(punct.pipe)}</span></summary><div class="admin-fold-body">
${e.review_reason?`<p><strong>${feeReviewLabel[e.review_reason]}</strong></p><div class="admin-actions"><button type="button" class="subtle" data-action="fee-reviewed" data-id="${esc(e.member_id)}" data-version="${esc(e.version)}">${t('fees.mark_as_handled')}</button></div>`:''}
${paid?`<p>${[e.payment_note?esc(e.payment_note):'',e.payment_updated_at?t('fees.updated_time',{time:esc(i18nDateTime(e.payment_updated_at,'medium'))}):'',e.has_proof?`<a href="${esc(proof)}" target="_blank" rel="noopener">${t('fees.view_proof')}</a>`:'<span class="proof-placeholder">'+t('fees.no_proof_yet')+'</span>'].filter(Boolean).join(punct.pipe)}</p>`:''}
<details class="fee-edit"><summary>${paid?t('fees.correct_payment_details'):t('fees.record_payment_manually')}</summary>${feePaymentForm(e,methods)}</details>
${source?'':`<details class="fee-edit"><summary>${paid?t('fees.adjust_amount_due'):t('fees.adjust_amount_due_remove_from_list')}</summary><form class="admin-form" data-form="fee-amount" data-id="${esc(e.member_id)}" data-version="${esc(e.version)}">
<label>${t('fees.individual_amount_nt_blank_for_default')}<input type="number" min="0" step="1" name="amount_override" value="${esc(e.amount_override)}"></label>
<div class="admin-actions"><button class="subtle">${t('fees.save_amount')}</button>${paid?'':`<button type="button" class="subtle" data-action="fee-member-remove" data-id="${esc(e.member_id)}" data-version="${esc(e.version)}">${t('common.remove_from_list')}</button>`}</div></form></details>`}
</div></details></li>`;
}
function feeFilterResult(rows,state){
  const q=state.query.trim().toLowerCase().replace(/^#/,''), masked=maskedName(q); // LINE Pay 的「王*明」比對證件姓名
  const visible=rows.filter(row=>{
    const d=row.dataset;
    return (!q||(masked?masked(d.legalName??''):d.name.includes(q)||Boolean(d.last5&&d.last5.includes(q)))) &&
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
function filterFeeEntries(resetPage = true){
  const list=document.querySelector('#fee-entry-list');
  if(!list)return;
  const rows=Array.from(list.querySelectorAll('[data-fee-entry]'));
  const {visible,paidCount,total}=feeFilterResult(rows,feeState);
  if (resetPage) feeState.entryPage = 1;
  const {items,page,pages} = paginateMembers(visible, feeState.entryPage ?? 1);
  feeState.entryPage = page;
  const matches=new Set(items);
  const controls=document.querySelector('#fee-entry-pages');
  list.closest('section').hidden=!visible.length;
  if(controls)controls.innerHTML=adminPageControls('fee-entry-page','entries',page,pages);
  for(const row of rows)row.hidden=!matches.has(row);
  for(const row of visible)list.append(row);
  for(const button of document.querySelectorAll('[data-action="fee-filter"]'))button.setAttribute('aria-pressed',String(button.dataset.id===feeState.filter));
  const result=document.querySelector('#fee-filter-count');
  if(result)result.textContent=visible.length?t('fees.count_member_after_filtering_paid_count_reported', { count: visible.length, paid_count: paidCount, total: feeMoney(total) }):t('fees.no_matching_members_total_total', { total: feeMoney(0) });
}
function feeHistoryRows(changes = feeState.history) {
  const {items,page,pages} = paginateMembers(changes,feeState.historyPage);
  feeState.historyPage = page;
  return items.length ? `<ul class="admin-list">${items.map(c=>`<li>${esc(feeMemberLabel(c))}${punct.colon}${feeMoney(c.previous_amount)} → ${feeMoney(c.next_amount)}${c.paid?t('fees.payment_already_reported_at_time'):''}<p>${[feeReasonLabel[c.reason]??esc(c.reason),c.detail&&esc(c.detail),i18nDateTime(c.changed_at, 'medium')].filter(Boolean).join(punct.pipe)}</p></li>`).join('')}</ul>${adminPageControls('fee-history-page','history',page,pages)}` : '<p>' + t('fees.no_changes_yet') + '</p>';
}
function renderFeeHistory(){
  const target=document.querySelector('#fee-history-list');
  if(target)target.innerHTML=feeHistoryRows();
}
async function showFeeEntries(id=feeState.current){
  const panel=document.querySelector('#panel');
  const [{item,entries,candidates,changes},{methods}]=await Promise.all([api('/admin/fees/'+encodeURIComponent(id)+'/entries'),api('/admin/fees/methods')]);
  if(!panel.isConnected||session.tab!=='fees') return;
  if(feeState.current!==id){feeState.query='';feeState.filter='all';feeState.methodFilter='all';feeState.sort='serial';feeState.entryPage=1;feeState.historyPage=1;}
  if(feeState.methodFilter!=='all'&&!methods.some(m=>m.id===feeState.methodFilter&&(m.active||entries.some(e=>e.payment_method_id===m.id)))) feeState.methodFilter='all';
  Object.assign(feeState,{current:id,candidates,methods,selected:new Set(),history:changes});
  const voluntary=item.fee_kind==='voluntary', paid=entries.filter(e=>e.paid_at), unpaid=entries.filter(e=>!e.paid_at), mismatched=paid.filter(e=>e.paid_amount!==e.amount);
  const total=paid.reduce((sum,e)=>sum+e.paid_amount,0);
  // 點已繳費／未繳費直接篩選名單，再點一次看全部。
  const tile=(key,label,count,amount)=>`<button type="button" class="subtle" data-action="fee-filter" data-id="${key}" aria-pressed="${feeState.filter===key}"><span>${label}</span><strong>${t('common.count_person',{count})}</strong>${amount===null?'':`<span>${feeMoney(amount)}</span>`}</button>`;
  const difference=paid.reduce((sum,e)=>sum+Math.max(0,e.amount-e.paid_amount),0), reviews=entries.filter(e=>e.review_reason).length;
  const notes=[voluntary?'':t('fees.total_due',{total:feeMoney(entries.reduce((sum,e)=>sum+e.amount,0))}),mismatched.length?t('fees.mismatch_count_amount_doesnt_match',{mismatch_count:mismatched.length}):'',
    (item.source==='season'||item.source==='activity')&&(difference||reviews)?t('fees.difference_still_due_from_reported_payments',{difference:feeMoney(difference),count:reviews}):''].filter(Boolean);
  panel.innerHTML=`<section class="admin-card"><p><button class="subtle" data-action="fee-back">← ${t('fees.back_fee_items')}</button></p><h2>${t('fees.name_reconciliation', { name: esc(item.name) })}</h2><div class="admin-actions"><button class="subtle" data-action="fee-share" data-id="${esc(id)}">${t('fees.copy_payment_link')}</button><a class="button subtle" href="/api/admin/fees/${esc(id)}/export" download>${t('fees.export_full_list_csv')}</a></div>
<p>${item.source?feeSourceLabel[item.source]:t('fees.default_default_amount', { default_amount: feeMoney(item.default_amount) })}${t('fees.fee_kind_label_count_member', { fee_kind_label: feeKindLabel(item.fee_kind), count: entries.length })}</p>
<div class="fee-tiles">${tile('paid',voluntary?t('common.registered'):t('fees.paid'),paid.length,total)}${tile('unpaid',voluntary?t('fees.not_registered'):t('fees.unpaid'),unpaid.length,voluntary?null:unpaid.reduce((sum,e)=>sum+e.amount,0))}</div>
${notes.length?`<p>${notes.join(punct.pipe)}</p>`:''}
<div class="admin-form form-pair"><label>${t('fees.search_list')}<input id="fee-entry-query" type="search" placeholder="${t('fees.number_nickname_name_last_5_digits')}" value="${esc(feeState.query)}"></label><label>${t('fees.filter')}<select id="fee-entry-filter">${[['all',t('common.all')],['paid',voluntary?t('common.registered'):t('fees.paid')],['unpaid',voluntary?t('fees.not_registered'):t('fees.unpaid')],['mismatch',t('fees.amount_doesnt_match')],...(item.source?[['review',t('fees.needs_finance')]]:[])].map(([key,label])=>`<option value="${key}" ${feeState.filter===key?'selected':''}>${label}</option>`).join('')}</select></label>
<label>${t('fees.payment_method')}<select id="fee-method-filter"><option value="all">${t('fees.all_methods')}</option>${methods.filter(m=>m.active||entries.some(e=>e.payment_method_id===m.id)).map(m=>`<option value="${esc(m.id)}" ${feeState.methodFilter===m.id?'selected':''}>${esc(m.name)}${m.active?'':t('common.inactive_3')}</option>`).join('')}</select></label>
<label>${t('common.order')}<select id="fee-sort">${[['serial',t('fees.number')],['paid_desc',t('fees.amount_reported_high_low')],['paid_asc',t('fees.amount_reported_low_high')],['amount_desc',t('fees.amount_due_high_low')],['amount_asc',t('fees.amount_due_low_high')]].map(([key,label])=>`<option value="${key}" ${feeState.sort===key?'selected':''}>${label}</option>`).join('')}</select></label></div>
<p id="fee-filter-count" role="status"></p>
</section><section class="admin-card"><ul id="fee-entry-list" class="admin-list admin-fold-list">${entries.map(e=>feeEntryRow(e,id,item.fee_kind,methods,item.source)).join('')}</ul><div id="fee-entry-pages"></div></section>
${item.source?`<section class="admin-card">${adminFoldGroup('fees:history:'+id,t('fees.charge_history')+punct.open+changes.length+punct.close,`<p>${item.source==='season'?t('fees.list_amounts_calculated_from_practice_answers'):t('fees.list_amounts_calculated_from_activity_registrati')}</p><div id="fee-history-list">${feeHistoryRows()}</div>`)}</section>`:`<section class="admin-card"><details class="admin-add" ${adminFoldAttrs('fees:add:'+id)}><summary>＋ ${t('fees.add_members')}</summary><form class="admin-form" data-form="fee-add"><label>${t('common.search_members')}<input id="fee-member-query" type="search" placeholder="${t('common.no_nickname_name')}"></label><div class="admin-actions"><button class="subtle" type="button" data-action="fee-select-all">${t('fees.select_everyone_shown')}</button><button class="subtle" type="button" data-action="fee-select-none">${t('fees.clear_all')}</button><span id="fee-member-selected" role="status">${t('fees.members_selected_count',{count:0})}</span></div><div id="fee-member-picker">${feeCandidateRows()}</div><div class="admin-actions"><button>${t('common.add_payment_list')}</button></div></form></details></section>`}`;
  document.querySelector('#fee-member-picker')?.addEventListener('change',syncFeeSelection);
  filterFeeEntries(false);
}
