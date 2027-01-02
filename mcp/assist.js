// AI 輔助只做試算與摘要，不寫資料。實際儲存仍經 dispatch_import / dispatch_manage 驗權與版本守衛。
async function mcpPlanningBoats(db, date) {
  const [draft, published] = await db.batch([
    sql(db, 'SELECT b.*,p.date,p.venue,p.starts,p.ends,p.venue_key,p.notes AS practice_notes,pub.visible AS public_visible,pub.data AS public_data FROM dispatch_boats b JOIN dispatch_practices p ON p.id=b.practice_id LEFT JOIN dispatch_publications pub ON pub.id=b.snapshot_id WHERE p.date=? ORDER BY p.starts,b.name_key', date),
    sql(db, 'SELECT b.id,p.data FROM ' + effectivePublication + ' WHERE ' + publicationDate + '=?', date),
  ]);
  return { drafts: draft.results.map(row => ({ row, boat:parseBoat(row), practice:row })),
    published: published.results.map(row => ({ id:row.id, ...readPublication(row.data) })) };
}
// 文字姓名可能是外援，不強制連結；明確列出以免 AI 誤認已有主檔。
const mcpUnlinkedSlots = (boat, candidates = null) => {
  const slots = [...boat.seats.filter(seat=>seat.name&&!seat.memberId).map(seat=>({slot:seat.side+seat.row,name:seat.name,other:Boolean(seat.other)})),
    ...['coach','helm'].filter(slot=>boat[slot]&&!boat[slot+'Id']).map(slot=>({slot,name:boat[slot]}))];
  return slots.map(slot=>({...slot,...(candidates ? {candidates:candidates.find(item=>item.slot===slot.slot)?.candidates??[]} : {})}));
};
const mcpPlannerPerson = row => ({ member_id:row.id ?? row.member_id, serial_no:row.serial_no, name:row.nickname || row.name });
const mcpPlannerWeight = seat => validDisplayWeight(seat.weight) ? Math.round(Number(seat.weight)*1000) : 0;
const mcpPlannerHard = (person, side) => ['L','R'].includes(person.preference) && person.preference !== side ? 1 : 0;
const mcpPlannerSoft = (person, side) => ['L>R','R>L'].includes(person.preference) && person.preference[0] !== side ? 1 : 0;
const mcpPlannerCompare = (a,b) => {
  for (let i=0;i<a.length;i++) if (a[i] !== b[i]) return a[i]-b[i];
  return 0;
};
const mcpPlannerSeat = (person, side, row) => ({ side,row,name:person.nickname || person.name,memberId:person.id,weight:person.weight,preference:person.preference ?? '' });

// 固定座位不移動。先讓單側槳手入座，再依同船標籤、左右人數與已知重量分配；
// 最後只交換自動安排的左右槳手以降低總差重（不提高單側／偏好不符數）。不是全域最佳解或教練能力判斷。
function mcpSuggestSeats(boats, candidates, tags, keepTags) {
  const states = boats.map(({ details, seats }) => {
    const sides = { L:{ n:0,w:0 }, R:{ n:0,w:0 } }, ownTags = new Map(), occupied = new Set();
    for (const seat of seats) {
      sides[seat.side].n++; sides[seat.side].w += mcpPlannerWeight(seat); occupied.add(seat.side+seat.row);
      for (const tag of tags.get(seat.memberId) ?? []) ownTags.set(tag,(ownTags.get(tag) ?? 0)+1);
    }
    return { details,seats,sides,ownTags,occupied,generated:[] };
  });
  const priority = p => ['L','R'].includes(p.preference) ? 0 : ['L>R','R>L'].includes(p.preference) ? 1 : 2;
  const waiting = [...candidates].sort((a,b)=>priority(a)-priority(b) || mcpPlannerWeight(b)-mcpPlannerWeight(a) || a.serial_no-b.serial_no || a.id.localeCompare(b.id));
  const unplaced = [];
  for (const person of waiting) {
    let choice = null;
    const personTags = keepTags ? tags.get(person.id) ?? [] : [];
    for (const state of states) for (const side of ['L','R']) {
      const own=state.sides[side], other=state.sides[side==='L'?'R':'L'];
      if (own.n>=state.details.rows) continue;
      const weight=mcpPlannerWeight(person);
      const score=[mcpPlannerHard(person,side), Math.abs(own.n+1-other.n)-Math.abs(own.n-other.n),
        -personTags.reduce((sum,tag)=>sum+(state.ownTags.get(tag) ?? 0),0),
        (own.n+other.n)/state.details.rows, Math.abs(own.w+weight-other.w)-Math.abs(own.w-other.w), mcpPlannerSoft(person,side)];
      if (!choice || mcpPlannerCompare(score,choice.score)<0) choice={state,side,score};
    }
    if (!choice) { unplaced.push(person); continue; }
    const { state,side }=choice;
    let row=1; while (state.occupied.has(side+row)) row++;
    const seat=mcpPlannerSeat(person,side,row);
    state.seats.push(seat); state.generated.push(seat); state.occupied.add(side+row);
    state.sides[side].n++; state.sides[side].w+=mcpPlannerWeight(seat);
    for (const tag of personTags) state.ownTags.set(tag,(state.ownTags.get(tag) ?? 0)+1);
  }
  for (const state of states) {
    // 用整數克比較；未知重量不亂估，不與有重量的人交換來製造假平衡。
    for (let pass=0;pass<2;pass++) for (const left of state.generated.filter(s=>s.side==='L')) {
      for (const right of state.generated.filter(s=>s.side==='R')) {
        if (left.side!=='L' || !validDisplayWeight(left.weight) || !validDisplayWeight(right.weight)) continue;
        const hard=mcpPlannerHard(left,'R')+mcpPlannerHard(right,'L')-mcpPlannerHard(left,'L')-mcpPlannerHard(right,'R');
        const soft=mcpPlannerSoft(left,'R')+mcpPlannerSoft(right,'L')-mcpPlannerSoft(left,'L')-mcpPlannerSoft(right,'R');
        const delta=mcpPlannerWeight(right)-mcpPlannerWeight(left), diff=state.sides.L.w-state.sides.R.w;
        if (hard>0 || soft>0 || Math.abs(diff+2*delta)>=Math.abs(diff)) continue;
        [left.side,right.side]=[right.side,left.side]; [left.row,right.row]=[right.row,left.row];
        state.sides.L.w+=delta; state.sides.R.w-=delta;
        break;
      }
    }
  }
  return unplaced;
}

async function siteMcpLineupPlan(db, args, actor) {
  requirePermission(actor,'dispatch');
  mcpNeed(args,'plan_boats');
  requireValue(Boolean(args.practiceId)!==Boolean(args.practice),400,'請指定 practiceId 或 practice（日期、地點、開始及結束），擇一。');
  const requested = args.practiceId ? null : practiceData(args.practice);
  const existingPractice = args.practiceId ? await sql(db,'SELECT * FROM dispatch_practices WHERE id=?',args.practiceId).first() : await matchingPractice(db,requested);
  requireValue(!args.practiceId || existingPractice,404,'找不到指定場次。');
  const practice=existingPractice ?? requested;
  const day=await sql(db,'SELECT id,status FROM practice_days WHERE practice_date=?',practice.date).first();
  const [members,{ drafts,published },tagged]=await Promise.all([
    practiceCandidates(db,day?.id ?? ''),
    mcpPlanningBoats(db,practice.date), memberTagMap(db),
  ]);
  const people=members.map(({member_id,...row})=>({...row,id:member_id}));
  // 既有草稿可含停用隊員，讀主檔只取排船原本可見的欄位。
  const all=(await sql(db,'SELECT id,serial_no,name,nickname,weight,preference,active FROM dispatch_members').all()).results;
  const byId=new Map(all.map(row=>[row.id,row]));
  const plans=[], selected=new Set(), names=new Set();
  for (const spec of args.plan_boats) {
    const prior=spec.id ? drafts.find(item=>item.boat.id===spec.id) : null;
    requireValue(!spec.id || prior && prior.row.practice_id===existingPractice?.id,404,'指定的船次不在這個場次。');
    requireValue(!prior || spec.version===undefined || spec.version===prior.boat.version,409,'船次版本已變更，請重新查詢。');
    requireValue(!prior || Object.keys(spec).every(key=>['id','version'].includes(key)),400,'既有船次只需 id、version；會保留原本座位與船次設定。');
    requireValue(!prior || !selected.has(spec.id),400,'請勿重複指定相同船次。');
    if (prior) selected.add(spec.id);
    const body=prior ? { ...prior.boat, seats:mcpSeats(prior.boat.seats) } : { ...spec, seats:spec.seats ?? [] };
    // 已知隊員的固定座位使用主檔預設（明確提供的值不覆寫）。
    if (!prior) {
      body.seats=body.seats.map(seat=>({ ...seat, weight:seat.weight===undefined?byId.get(seat.memberId)?.weight:seat.weight, preference:seat.preference===undefined?byId.get(seat.memberId)?.preference:seat.preference }));
      const helm=byId.get(body.helmId);
      if (helm) { body.helmWeight=body.helmWeight ?? helm.weight; body.helmPreference=body.helmPreference ?? helm.preference; }
    }
    const checked=boatData(body,all,new Set(prior ? boatMemberIds({boat:prior.boat}) : []));
    const key=normalizeName(checked.details.name);
    requireValue(!names.has(key),409,'同一場次有重複船名：'+checked.details.name);
    names.add(key);
    requireValue(!drafts.some(item=>item.row.practice_id===existingPractice?.id && item.row.name_key===key && item.boat.id!==prior?.boat.id),409,'同場次已有同名船次，請以 id 指定：'+checked.details.name);
    plans.push({...checked,seats:mcpSeats(checked.seats),prior});
  }
  const occupied=[...drafts.filter(item=>!selected.has(item.boat.id)),...published.filter(item=>!selected.has(item.id))].flatMap(item=>boatOccupants(item.boat,item.practice));
  for (const plan of plans) {
    const fixed=boatOccupants({...plan.details,seats:plan.seats},practice);
    const clash=boatClash(fixed,occupied);
    requireValue(!clash,409,'固定座位或舵手已在重疊時段排入其他船：'+clash?.name);
    occupied.push(...fixed);
  }
  const included=args.member_ids ? new Set(args.member_ids) : null;
  if (included) for (const id of included) requireValue(byId.get(id)?.active,400,'指定隊員不存在或已停用：'+id);
  const excluded=new Set(args.exclude_member_ids ?? []);
  const intended=people.filter(row=>row.active && (included ? included.has(row.id) : row.response==='yes' || args.include_maybe && row.response==='maybe'));
  const already=[], candidates=[];
  for (const row of intended) {
    if (excluded.has(row.id)) continue;
    const seat=mcpPlannerSeat(row,'L',1);
    if (boatClash(boatOccupants({seats:[seat]},practice),occupied)) already.push(row); else candidates.push(row);
  }
  const before=plans.reduce((n,plan)=>n+plan.seats.length,0);
  const waiting=mcpSuggestSeats(plans,candidates,tagged.members,args.keep_tags===true);
  const items=plans.map(plan=>{
    const { details, seats, prior }=plan;
    const fields={...details,seats:seats.sort((a,b)=>a.row-b.row || a.side.localeCompare(b.side)),...(existingPractice?{practiceId:existingPractice.id}:{practice:mcpPick(practice,['date','venue','starts','ends','notes'])})};
    return {...fields,...(prior?{id:prior.boat.id,version:prior.boat.version}:{})};
  });
  const result=items.map((item,index)=>{
    const weights=weightSummary(item.seats,item.helmWeight);
    const {warnings,unlinked}=boatData(item,all,new Set(plans[index].prior?boatMemberIds({boat:plans[index].prior.boat}):[]));
    return { name:item.name, id:item.id, version:item.version, occupied:item.seats.length, capacity:item.rows*2, weights, warnings, unlinked:mcpUnlinkedSlots(item,unlinked), chart:mcpLineupChart({...item,weights},practice) };
  });
  return { preview:true, date:practice.date, starts:practice.starts, ends:practice.ends, cancelled:day?.status==='cancelled',
    source:included?'指定隊員':args.include_maybe?'參加及尚未確定':'已填參加',
    counts:{ eligible:intended.length, excluded:intended.filter(row=>excluded.has(row.id)).length, already_assigned:already.length, fixed_seats:before, newly_seated:candidates.length-waiting.length, unseated:waiting.length, unlinked:result.reduce((sum,boat)=>sum+boat.unlinked.length,0) },
    already_assigned:already.map(mcpPlannerPerson), unseated:waiting.map(mcpPlannerPerson), boats:result, import_items:items,
    notes:['這是唯讀試算，不會儲存或公布。現有船次只填空位，固定座位與舵手不移動；不自行選教練或舵手。','意願以日期為單位，不確定或未填不當成已確認參加；同一天其他不重疊時段仍可安排。','unlinked 為只有文字姓名、未連結隊員主檔的位置，可能是外援；不要自行猜或連結。','配重只計已知體重，不估算；槳側不符或仍有空位會列出，不保證全域最佳。'+(args.keep_tags?' 同標籤盡量同船，沒有綁定規則。':''), '確認後可把 import_items 原樣交給 dispatch_import 的 structured/save；寫入及公布仍須通過原本檢查。',...(!intended.length?['沒有符合意願的啟用隊員；若要排其他人，請指定 member_ids 或 include_maybe。']:[])] };
}

// 幹部只查一處就知道練習準備缺口；不把意願當成出席，不因 AI 改變排船或通知。
async function siteMcpTrainingPreparation(db, date, actor) {
  requireValue(can(actor,'training','dispatch'),403,'需要訓練或排船權限。');
  const { id }=await mcpPracticeDay(db,date);
  const day=await trainingDay(db,id);
  const candidates=(await practiceCandidates(db,id)).filter(row=>row.active);
  const counts={yes:0,maybe:0,no:0,none:0};
  for (const row of candidates) counts[row.response ?? 'none']++;
  const result={ day:mcpDayView({...day,state:trainingDayState(day,timestamp())}), counts,
    nonresponses:candidates.filter(row=>!row.response).map(mcpPlannerPerson), uncertain:candidates.filter(row=>row.response==='maybe').map(mcpPlannerPerson) };
  if (!can(actor,'dispatch')) return {...result,lineups_unavailable:'需要排船權限才能查船次與公布狀況。'};
  const {drafts,published}=await mcpPlanningBoats(db,date);
  const crew=boat=>[boat.coachId,boat.helmId,...boat.seats.map(seat=>seat.memberId)].filter(Boolean);
  const placed=new Set(drafts.flatMap(item=>crew(item.boat))), visible=new Set(published.flatMap(item=>crew(item.boat)));
  const report=drafts.map(({row,boat,practice})=>({ id:boat.id,name:boat.name,starts:practice.starts,ends:practice.ends,capacity:boat.rows*2,seated:boat.seats.length,
    empty_seats:boat.rows*2-boat.seats.length,unlinked:mcpUnlinkedSlots(boat),has_helm:Boolean(boat.helm),has_coach:Boolean(boat.coach),publication:row.public_visible?'published':'not_published',changed:Boolean(row.public_data) && publicationContent(JSON.parse(row.public_data))!==publicationContent({boat,practice:{...practice,notes:row.practice_notes}}) }));
  return {...result,boats:report, going_without_draft:candidates.filter(row=>row.response==='yes'&&!placed.has(row.member_id)).map(mcpPlannerPerson),
    going_without_publication:candidates.filter(row=>row.response==='yes'&&!visible.has(row.member_id)).map(mcpPlannerPerson),
    assigned_without_yes:candidates.filter(row=>row.response!=='yes'&&placed.has(row.member_id)).map(row=>({...mcpPlannerPerson(row),response:row.response??'none'})),
    note:'意願是整天，不是各船時段；已排船不代表已出席，未填意願仍可由教練排船。unlinked 是只有文字姓名的座位或教練、舵手，可能是外援。每艘船的座位與公布狀態分開看，不將多時段的座位相加當成人數。' };
}
