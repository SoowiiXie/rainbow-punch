'use strict';
(() => {
  const byId=id=>document.getElementById(id);
  const query=byId('fee-query'), member=byId('fee-member'), item=byId('fee-item'), method=byId('fee-method');
  const status=byId('fee-status'), itemsBox=byId('fee-items'), details=byId('fee-details');
  const instructions=byId('fee-instructions'), other=byId('fee-other'), otherNote=byId('fee-other-note');
  let members=[], items=[], methods=[], generation=0;
  const serialLabel=n=>String(n).padStart(3,'0');
  const memberLabel=m=>'#'+serialLabel(m.serial_no)+' '+(m.nickname || '隊員');
  function options(select,placeholder,list,value,label){
    select.replaceChildren(new Option(placeholder,''));
    for(const entry of list) select.add(new Option(label(entry),String(value(entry))));
    select.disabled=!list.length;
  }
  async function get(params=''){
    const response=await fetch('/api/fees'+params,{cache:'no-store'});
    const body=await response.json();
    if(!response.ok) throw new Error(body.error || '無法取得資料。');
    return body;
  }
  function clearMethod(){
    instructions.hidden=true;
    other.hidden=true;
    otherNote.value='';
  }
  function selectMethod(){
    clearMethod();
    const selected=methods.find(m=>m.id===method.value);
    if(!selected) return;
    byId('fee-instructions-text').textContent=selected.instructions || '尚未設定收款資訊，請洽幹部。';
    instructions.hidden=false;
    other.hidden=selected.id!=='other';
  }
  function selectItem(){
    const selected=items.find(f=>f.id===item.value);
    details.hidden=!selected;
    options(method,methods.length?'請選擇繳款方式':'尚無啟用的繳款方式',methods,m=>m.id,m=>m.name);
    clearMethod();
    if(!selected) return;
    byId('fee-amount').textContent='NT$ '+Number(selected.amount).toLocaleString('zh-TW');
  }
  async function selectMember(){
    const current=++generation;
    items=[]; methods=[]; itemsBox.hidden=true; details.hidden=true; clearMethod();
    if(!member.value){status.textContent='';return;}
    status.textContent='正在取得應繳項目…';
    try{
      const data=await get('?member='+encodeURIComponent(member.value));
      if(current!==generation) return;
      items=data.items;methods=data.methods;
      options(item,'請選擇應繳項目',items,f=>f.id,f=>f.name);
      status.textContent=items.length?'':'目前沒有啟用中的應繳項目。';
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
  query.addEventListener('input',filterMembers);
  member.addEventListener('change',selectMember);
  item.addEventListener('change',selectItem);
  method.addEventListener('change',selectMethod);
  get().then(data=>{members=data.members;filterMembers();}).catch(error=>{
    status.textContent=error.message;
    options(member,'無法載入隊員',[],()=>'',()=> '');
  });
})();
