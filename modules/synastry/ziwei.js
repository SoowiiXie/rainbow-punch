// 固定採 iztro 三合盤、生年四化；本命及合盤解讀只使用固定規則，不上傳生日。
var rpZiwei = (() => {
  const palaceKeys = ['soul','parents','spirit','property','career','friends','surface','health','wealth','children','spouse','siblings'];
  function calculate(birth, language = 'zh-TW') {
    const {date, time, gender} = birth;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || !['male','female'].includes(gender)) throw new RangeError('birth');
    const day = new Date(date + 'T00:00:00Z');
    if (!Number.isFinite(+day) || day.toISOString().slice(0,10) !== date) throw new RangeError('date');
    const locale = {'zh-TW':'zh-TW', en:'en-US', ja:'ja-JP', ko:'ko-KR', th:'zh-TW'}[language] || 'zh-TW';
    const index = iztro.util.timeToIndex(Number(time.slice(0,2)));
    // 英語作為固定識別資料；其他語言的星名只作顯示，絕不參與比對。
    const base = iztro.astro.bySolar(date,index,gender,true,'en-US');
    const shown = locale === 'en-US' ? base : iztro.astro.bySolar(date,index,gender,true,locale);
    const soulIndex = base.palaces.findIndex(p => p.earthlyBranch === base.earthlyBranchOfSoulPalace);
    const stars = [];
    const palaces = base.palaces.map((p,i) => {
      const q = shown.palaces[i], key = palaceKeys[(i-soulIndex+12)%12];
      const convert = (items,display) => items.map((s,j) => {
        const out = {id:s.name, name:display[j].name, brightness:display[j].brightness, mutagen:s.mutagen || '', palace:key};
        stars.push(out);
        return out;
      });
      return {key,index:i,branch:q.heavenlyStem+q.earthlyBranch,body:q.isBodyPalace,major:convert(p.majorStars,q.majorStars),minor:convert(p.minorStars,q.minorStars),misc:convert(p.adjectiveStars,q.adjectiveStars)};
    });
    return {palaces,stars,element:shown.fiveElementsClass,lunar:shown.lunarDate,time:shown.time};
  }
  // 固定順序：十四主星及可能生年四化的四顆輔星。只儲存落宮索引和四化星曜索引。
  const ids = ['emperor','advisor','sun','warrior','fortunate','judge','empress','moon','wolf','advocator','minister','sage','marshal','rebel','scholar','artist','officer','helper'];
  const kinds = ['A','B','C','D'];
  function validCache(value) {
    return !!value && Array.isArray(value.p) && value.p.length === ids.length && value.p.every(n=>Number.isInteger(n)&&n>=0&&n<12)
      && Array.isArray(value.m) && value.m.length === kinds.length && value.m.every(n=>Number.isInteger(n)&&n>=0&&n<ids.length)
      && new Set(value.m).size === kinds.length;
  }
  function cache(chart) {
    const p=ids.map(id=>palaceKeys.indexOf(chart.stars.find(s=>s.id===id)?.palace));
    const m=kinds.map(kind=>ids.indexOf(chart.stars.find(s=>s.mutagen===kind)?.id));
    const value={p,m};
    if (!validCache(value)) throw new RangeError('ziwei cache');
    return value;
  }
  function fromCache(value) {
    if (!validCache(value)) return null;
    const stars=ids.map((id,i)=>({id,name:id,palace:palaceKeys[value.p[i]],mutagen:kinds[value.m.indexOf(i)]||''}));
    const palaces=palaceKeys.map((key,index)=>({key,index,major:stars.slice(0,14).filter(s=>s.palace===key)}));
    return {stars,palaces};
  }
  const palace = (chart,key) => chart.palaces.find(p=>p.key===key);
  function major(chart,key) {
    const p = palace(chart,key);
    return p.major.length ? {stars:p.major,borrowed:false} : {stars:chart.palaces[(p.index+6)%12].major,borrowed:true};
  }
  const comparisons = [
    ['personality','soul','soul'], ['relationship','soul','spouse'], ['relationship','spouse','soul'],
    ['spirit','spirit','spirit'], ['money','wealth','wealth'], ['home','property','property'], ['social','friends','friends']
  ];
  function compare(a,b) {
    const topics = comparisons.map(([key,left,right]) => {
      const x=major(a,left),y=major(b,right);
      return {key,left,right,a:x,b:y,shared:x.stars.filter(s=>y.stars.some(q=>q.id===s.id))};
    });
    const changes = (from,to) => from.stars.filter(s=>['A','B','C','D'].includes(s.mutagen)).map(s=>{
      const target=to.stars.find(v=>v.id===s.id);
      return {kind:s.mutagen,star:s.name,id:s.id,palace:target?.palace};
    }).filter(s=>s.palace).sort((x,y)=>x.kind.localeCompare(y.kind));
    return {topics,ab:changes(a,b),ba:changes(b,a)};
  }
  const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // Unordered major-star pairs: fourteen stars, including identical pairs (105).
  function majorInterpretations(t) {
    return {
      'emperor:emperor': [t('synastry.zi_combo_emperor_emperor'),'roles'],
      'emperor:advisor': [t('synastry.zi_combo_emperor_advisor'),'plan'],
      'emperor:sun': [t('synastry.zi_combo_emperor_sun'),'roles'],
      'emperor:warrior': [t('synastry.zi_combo_emperor_warrior'),'plan'],
      'emperor:fortunate': [t('synastry.zi_combo_emperor_fortunate'),'pace'],
      'emperor:judge': [t('synastry.zi_combo_emperor_judge'),'boundary'],
      'emperor:empress': [t('synastry.zi_combo_emperor_empress'),'roles'],
      'emperor:moon': [t('synastry.zi_combo_emperor_moon'),'care'],
      'emperor:wolf': [t('synastry.zi_combo_emperor_wolf'),'space'],
      'emperor:advocator': [t('synastry.zi_combo_emperor_advocator'),'listen'],
      'emperor:minister': [t('synastry.zi_combo_emperor_minister'),'roles'],
      'emperor:sage': [t('synastry.zi_combo_emperor_sage'),'boundary'],
      'emperor:marshal': [t('synastry.zi_combo_emperor_marshal'),'roles'],
      'emperor:rebel': [t('synastry.zi_combo_emperor_rebel'),'change'],
      'advisor:advisor': [t('synastry.zi_combo_advisor_advisor'),'plan'],
      'advisor:sun': [t('synastry.zi_combo_advisor_sun'),'pace'],
      'advisor:warrior': [t('synastry.zi_combo_advisor_warrior'),'plan'],
      'advisor:fortunate': [t('synastry.zi_combo_advisor_fortunate'),'pace'],
      'advisor:judge': [t('synastry.zi_combo_advisor_judge'),'boundary'],
      'advisor:empress': [t('synastry.zi_combo_advisor_empress'),'plan'],
      'advisor:moon': [t('synastry.zi_combo_advisor_moon'),'care'],
      'advisor:wolf': [t('synastry.zi_combo_advisor_wolf'),'space'],
      'advisor:advocator': [t('synastry.zi_combo_advisor_advocator'),'listen'],
      'advisor:minister': [t('synastry.zi_combo_advisor_minister'),'roles'],
      'advisor:sage': [t('synastry.zi_combo_advisor_sage'),'boundary'],
      'advisor:marshal': [t('synastry.zi_combo_advisor_marshal'),'pace'],
      'advisor:rebel': [t('synastry.zi_combo_advisor_rebel'),'change'],
      'sun:sun': [t('synastry.zi_combo_sun_sun'),'care'],
      'sun:warrior': [t('synastry.zi_combo_sun_warrior'),'roles'],
      'sun:fortunate': [t('synastry.zi_combo_sun_fortunate'),'pace'],
      'sun:judge': [t('synastry.zi_combo_sun_judge'),'boundary'],
      'sun:empress': [t('synastry.zi_combo_sun_empress'),'roles'],
      'sun:moon': [t('synastry.zi_combo_sun_moon'),'care'],
      'sun:wolf': [t('synastry.zi_combo_sun_wolf'),'space'],
      'sun:advocator': [t('synastry.zi_combo_sun_advocator'),'listen'],
      'sun:minister': [t('synastry.zi_combo_sun_minister'),'roles'],
      'sun:sage': [t('synastry.zi_combo_sun_sage'),'care'],
      'sun:marshal': [t('synastry.zi_combo_sun_marshal'),'pace'],
      'sun:rebel': [t('synastry.zi_combo_sun_rebel'),'change'],
      'warrior:warrior': [t('synastry.zi_combo_warrior_warrior'),'plan'],
      'warrior:fortunate': [t('synastry.zi_combo_warrior_fortunate'),'pace'],
      'warrior:judge': [t('synastry.zi_combo_warrior_judge'),'boundary'],
      'warrior:empress': [t('synastry.zi_combo_warrior_empress'),'plan'],
      'warrior:moon': [t('synastry.zi_combo_warrior_moon'),'care'],
      'warrior:wolf': [t('synastry.zi_combo_warrior_wolf'),'plan'],
      'warrior:advocator': [t('synastry.zi_combo_warrior_advocator'),'listen'],
      'warrior:minister': [t('synastry.zi_combo_warrior_minister'),'roles'],
      'warrior:sage': [t('synastry.zi_combo_warrior_sage'),'boundary'],
      'warrior:marshal': [t('synastry.zi_combo_warrior_marshal'),'pace'],
      'warrior:rebel': [t('synastry.zi_combo_warrior_rebel'),'change'],
      'fortunate:fortunate': [t('synastry.zi_combo_fortunate_fortunate'),'care'],
      'fortunate:judge': [t('synastry.zi_combo_fortunate_judge'),'boundary'],
      'fortunate:empress': [t('synastry.zi_combo_fortunate_empress'),'care'],
      'fortunate:moon': [t('synastry.zi_combo_fortunate_moon'),'care'],
      'fortunate:wolf': [t('synastry.zi_combo_fortunate_wolf'),'space'],
      'fortunate:advocator': [t('synastry.zi_combo_fortunate_advocator'),'listen'],
      'fortunate:minister': [t('synastry.zi_combo_fortunate_minister'),'roles'],
      'fortunate:sage': [t('synastry.zi_combo_fortunate_sage'),'care'],
      'fortunate:marshal': [t('synastry.zi_combo_fortunate_marshal'),'pace'],
      'fortunate:rebel': [t('synastry.zi_combo_fortunate_rebel'),'change'],
      'judge:judge': [t('synastry.zi_combo_judge_judge'),'boundary'],
      'judge:empress': [t('synastry.zi_combo_judge_empress'),'roles'],
      'judge:moon': [t('synastry.zi_combo_judge_moon'),'care'],
      'judge:wolf': [t('synastry.zi_combo_judge_wolf'),'boundary'],
      'judge:advocator': [t('synastry.zi_combo_judge_advocator'),'listen'],
      'judge:minister': [t('synastry.zi_combo_judge_minister'),'roles'],
      'judge:sage': [t('synastry.zi_combo_judge_sage'),'boundary'],
      'judge:marshal': [t('synastry.zi_combo_judge_marshal'),'roles'],
      'judge:rebel': [t('synastry.zi_combo_judge_rebel'),'change'],
      'empress:empress': [t('synastry.zi_combo_empress_empress'),'plan'],
      'empress:moon': [t('synastry.zi_combo_empress_moon'),'care'],
      'empress:wolf': [t('synastry.zi_combo_empress_wolf'),'plan'],
      'empress:advocator': [t('synastry.zi_combo_empress_advocator'),'listen'],
      'empress:minister': [t('synastry.zi_combo_empress_minister'),'roles'],
      'empress:sage': [t('synastry.zi_combo_empress_sage'),'care'],
      'empress:marshal': [t('synastry.zi_combo_empress_marshal'),'pace'],
      'empress:rebel': [t('synastry.zi_combo_empress_rebel'),'change'],
      'moon:moon': [t('synastry.zi_combo_moon_moon'),'care'],
      'moon:wolf': [t('synastry.zi_combo_moon_wolf'),'space'],
      'moon:advocator': [t('synastry.zi_combo_moon_advocator'),'listen'],
      'moon:minister': [t('synastry.zi_combo_moon_minister'),'care'],
      'moon:sage': [t('synastry.zi_combo_moon_sage'),'care'],
      'moon:marshal': [t('synastry.zi_combo_moon_marshal'),'pace'],
      'moon:rebel': [t('synastry.zi_combo_moon_rebel'),'change'],
      'wolf:wolf': [t('synastry.zi_combo_wolf_wolf'),'space'],
      'wolf:advocator': [t('synastry.zi_combo_wolf_advocator'),'listen'],
      'wolf:minister': [t('synastry.zi_combo_wolf_minister'),'space'],
      'wolf:sage': [t('synastry.zi_combo_wolf_sage'),'boundary'],
      'wolf:marshal': [t('synastry.zi_combo_wolf_marshal'),'pace'],
      'wolf:rebel': [t('synastry.zi_combo_wolf_rebel'),'change'],
      'advocator:advocator': [t('synastry.zi_combo_advocator_advocator'),'listen'],
      'advocator:minister': [t('synastry.zi_combo_advocator_minister'),'listen'],
      'advocator:sage': [t('synastry.zi_combo_advocator_sage'),'boundary'],
      'advocator:marshal': [t('synastry.zi_combo_advocator_marshal'),'pace'],
      'advocator:rebel': [t('synastry.zi_combo_advocator_rebel'),'change'],
      'minister:minister': [t('synastry.zi_combo_minister_minister'),'roles'],
      'minister:sage': [t('synastry.zi_combo_minister_sage'),'boundary'],
      'minister:marshal': [t('synastry.zi_combo_minister_marshal'),'roles'],
      'minister:rebel': [t('synastry.zi_combo_minister_rebel'),'change'],
      'sage:sage': [t('synastry.zi_combo_sage_sage'),'care'],
      'sage:marshal': [t('synastry.zi_combo_sage_marshal'),'boundary'],
      'sage:rebel': [t('synastry.zi_combo_sage_rebel'),'change'],
      'marshal:marshal': [t('synastry.zi_combo_marshal_marshal'),'roles'],
      'marshal:rebel': [t('synastry.zi_combo_marshal_rebel'),'change'],
      'rebel:rebel': [t('synastry.zi_combo_rebel_rebel'),'change'],
    };
  }
  function render(a,b,t,matchResult,labels = ['A','B']) {
    const names = {soul:t('synastry.zi_soul'),parents:t('synastry.zi_parents'),spirit:t('synastry.zi_spirit'),property:t('synastry.zi_property'),career:t('synastry.zi_career'),friends:t('synastry.zi_friends'),surface:t('synastry.zi_surface'),health:t('synastry.zi_health'),wealth:t('synastry.zi_wealth'),children:t('synastry.zi_children'),spouse:t('synastry.zi_spouse'),siblings:t('synastry.zi_siblings')};
    const meanings = {personality:t('synastry.zi_personality_note'),relationship:t('synastry.zi_relationship_note'),spirit:t('synastry.zi_spirit_note'),money:t('synastry.zi_money_note'),home:t('synastry.zi_home_note'),social:t('synastry.zi_social_note')};
    const themes = {emperor:t('synastry.zi_emperor'),advisor:t('synastry.zi_advisor'),sun:t('synastry.zi_sun'),warrior:t('synastry.zi_warrior'),fortunate:t('synastry.zi_fortunate'),judge:t('synastry.zi_judge'),empress:t('synastry.zi_empress'),moon:t('synastry.zi_moon'),wolf:t('synastry.zi_wolf'),advocator:t('synastry.zi_advocator'),minister:t('synastry.zi_minister'),sage:t('synastry.zi_sage'),marshal:t('synastry.zi_marshal'),rebel:t('synastry.zi_rebel'),scholar:t('synastry.zi_scholar'),artist:t('synastry.zi_artist'),officer:t('synastry.zi_officer'),helper:t('synastry.zi_helper')};
    const mutations = {A:[t('synastry.zi_lu')],B:[t('synastry.zi_quan')],C:[t('synastry.zi_ke')],D:[t('synastry.zi_ji')]};
    const areas = {soul:t('synastry.zi_area_soul'),parents:t('synastry.zi_area_parents'),spirit:t('synastry.zi_area_spirit'),property:t('synastry.zi_area_property'),career:t('synastry.zi_area_career'),friends:t('synastry.zi_area_friends'),surface:t('synastry.zi_area_surface'),health:t('synastry.zi_area_health'),wealth:t('synastry.zi_area_wealth'),children:t('synastry.zi_area_children'),spouse:t('synastry.zi_area_spouse'),siblings:t('synastry.zi_area_siblings')};
    const examples = {soul:t('synastry.zi_example_soul'),parents:t('synastry.zi_example_parents'),spirit:t('synastry.zi_example_spirit'),property:t('synastry.zi_example_property'),career:t('synastry.zi_example_career'),friends:t('synastry.zi_example_friends'),surface:t('synastry.zi_example_surface'),health:t('synastry.zi_example_health'),wealth:t('synastry.zi_example_wealth'),children:t('synastry.zi_example_children'),spouse:t('synastry.zi_example_spouse'),siblings:t('synastry.zi_example_siblings')};
    const natalNote = (kind,area) => ({A:t('synastry.zi_lu_note',{area}),B:t('synastry.zi_quan_note',{area}),C:t('synastry.zi_ke_note',{area}),D:t('synastry.zi_ji_note',{area})})[kind];
    const pairNote = (kind,area,from,to) => ({A:t('synastry.zi_pair_lu',{area,from,to}),B:t('synastry.zi_pair_quan',{area,from,to}),C:t('synastry.zi_pair_ke',{area,from,to}),D:t('synastry.zi_pair_ji',{area,from,to})})[kind];
    const [labelA,labelB] = labels;
    const localized = {emperor:t('synastry.zi_star_emperor'),advisor:t('synastry.zi_star_advisor'),sun:t('synastry.zi_star_sun'),warrior:t('synastry.zi_star_warrior'),fortunate:t('synastry.zi_star_fortunate'),judge:t('synastry.zi_star_judge'),empress:t('synastry.zi_star_empress'),moon:t('synastry.zi_star_moon'),wolf:t('synastry.zi_star_wolf'),advocator:t('synastry.zi_star_advocator'),minister:t('synastry.zi_star_minister'),sage:t('synastry.zi_star_sage'),marshal:t('synastry.zi_star_marshal'),rebel:t('synastry.zi_star_rebel'),scholar:t('synastry.zi_star_scholar'),artist:t('synastry.zi_star_artist'),officer:t('synastry.zi_star_officer'),helper:t('synastry.zi_star_helper')};
    const starMark = rpAstroIcons.ziweiStar();
    const starLabel = s => starMark+escape(matchResult ? localized[s.id] : s.name) + (mutations[s.mutagen] ? ' <span class="ziwei-mutation ziwei-mut-'+s.mutagen+'">'+mutations[s.mutagen][0]+'</span>' : '');
    const fullStar = s => starLabel(s)+(s.brightness?' ('+escape(s.brightness)+')':'');
    const mainStars = (p,full=false) => p.major.length ? p.major.map(full ? fullStar : starLabel).join(' · ') : t('synastry.zi_empty');
    const details = (title,content) => '<details class="admin-card synastry-result-fold"><summary>'+title+'</summary>'+content+'</details>';
    const describe = group => group.stars.map(s=>starLabel(s)+' <small>'+escape(themes[s.id]||'')+'</small>').join(' · ')+(group.borrowed?' <small>('+t('synastry.zi_borrowed')+')</small>':'');
    const palaceLabel = key => '<span class="ziwei-palace-label">'+rpAstroIcons.ziwei(key)+'<span>'+escape(names[key])+'</span></span>';
    const starHeading = t('synastry.zi_star_reading'), lifeHeading = t('synastry.zi_life_reading');
    const reading = (kind,heading,content) => '<div class="ziwei-reading ziwei-reading-'+kind+'">'+rpAstroIcons.ziwei(kind)+'<div><strong>'+escape(heading)+'</strong><p>'+escape(content)+'</p></div></div>';
    const chart = (c,title,fold=false) => {
      const board = '<div class="ziwei-grid">'+c.palaces.map(p=>'<div class="ziwei-cell ziwei-p'+p.index+(p.key==='soul'?' ziwei-soul':'')+'"><small>'+escape(p.branch)+'</small><strong>'+palaceLabel(p.key)+(p.body?' · '+t('synastry.zi_body'):'')+'</strong><span>'+mainStars(p)+'</span></div>').join('')+'<div class="ziwei-center"><strong>'+title+'</strong><span>'+escape(c.element)+'</span><small>'+escape(c.lunar)+' · '+escape(c.time)+'</small></div></div>';
      const natal = p => reading('stars',starHeading,areas[p.key])+'<p>'+describe(major(c,p.key))+'</p>'+c.stars.filter(s=>s.palace===p.key&&mutations[s.mutagen]).map(s=>'<p><strong>'+starLabel(s)+'</strong> · '+escape(themes[s.id]||'')+'<br>'+escape(natalNote(s.mutagen,areas[p.key]))+'</p>').join('');
      const list = '<div class="ziwei-details">'+c.palaces.map(p=>'<details class="ziwei-palace"'+(p.key==='soul'?' open':'')+'><summary><h3>'+palaceLabel(p.key)+' · '+escape(p.branch)+'</h3><span>'+mainStars(p,true)+'</span></summary>'+natal(p)+'<small>'+[...p.minor,...p.misc].map(fullStar).join(' · ')+'</small></details>').join('')+'</div>';
      return (fold ? details(title,board) : '<section class="admin-card ziwei-chart"><h2>'+title+'</h2>'+board+'</section>')+details(title+' · '+t('synastry.zi_details'),list);
    };
    if (!b && !matchResult) return '<section class="synastry-sky ziwei-intro"><strong>'+t('synastry.zi_title')+'</strong></section>'+chart(a,t('synastry.natal'));
    const {topics,ab,ba}=matchResult || compare(a,b);
    const combos = majorInterpretations(t);
    const advice = {roles:t('synastry.zi_advice_roles'),plan:t('synastry.zi_advice_plan'),pace:t('synastry.zi_advice_pace'),boundary:t('synastry.zi_advice_boundary'),care:t('synastry.zi_advice_care'),space:t('synastry.zi_advice_space'),listen:t('synastry.zi_advice_listen'),change:t('synastry.zi_advice_change')};
    const chevron = '<svg class="ziwei-group-chevron" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="m5 8 5 5 5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    function pairInterpretations(x) {
      const pairs = new Map();
      for (const a of x.a.stars) for (const b of x.b.stars) {
        const i=ids.indexOf(a.id), j=ids.indexOf(b.id);
        if (i<0 || j<0 || i>=14 || j>=14) continue;
        const key=i<=j ? a.id+':'+b.id : b.id+':'+a.id;
        if (!pairs.has(key)) pairs.set(key,{a,b,value:combos[key]});
      }
      const pairName = (a,b) => escape(localized[a.id])+' × '+escape(localized[b.id]);
      const groups = new Map();
      // Group within this palace comparison by stable advice ID, not translated text.
      for (const {a,b,value} of pairs.values()) {
        const key=value[1];
        if (!groups.has(key)) groups.set(key,[]);
        groups.get(key).push({label:pairName(a,b),text:value[0]});
      }
      return [...groups].map(([key,items]) =>
        '<details class="ziwei-advice-group"><summary><span class="ziwei-group-labels">'+
          items.map(item=>'<span>'+starMark+item.label+'</span>').join('')+'</span>'+chevron+'</summary>'+
        '<div class="ziwei-group-body"><div class="ziwei-reading ziwei-reading-stars">'+rpAstroIcons.ziwei('stars')+'<div><strong>'+escape(starHeading)+'</strong>'+
          items.map(item=>'<div class="ziwei-combo">'+(items.length>1?'<small>'+item.label+'</small>':'')+'<p>'+escape(item.text)+'</p></div>').join('')+'</div></div>'+
        reading('life',lifeHeading,advice[key])+'</div></details>'
      ).join('');
    }
    const personPalace = (key,label,group) =>
      '<div class="ziwei-person"><div class="ziwei-person-heading">'+rpAstroIcons.ziwei(key)+'<strong>'+escape(names[key])+'</strong><span>'+escape(label)+'</span></div>'+
      '<div class="ziwei-person-stars">'+(group.stars.length?group.stars.map(s=>'<div><b>'+starLabel(s)+'</b><small>'+escape(themes[s.id]||'')+'</small></div>').join(''):escape(t('synastry.zi_empty')))+(group.borrowed?'<small>'+escape(t('synastry.zi_borrowed'))+'</small>':'')+'</div></div>';
    const paired = topics.map(x=>'<article class="ziwei-comparison"><div class="ziwei-pair-heading">'+personPalace(x.left,labelA,x.a)+'<span class="ziwei-pair-cross" aria-hidden="true">×</span>'+personPalace(x.right,labelB,x.b)+'</div><p class="ziwei-context">'+escape(meanings[x.key])+'</p>'+pairInterpretations(x)+(x.shared.length?'<small>'+t('synastry.zi_shared')+' '+x.shared.map(starLabel).join(' · ')+'</small>':'')+'</article>').join('');
    const incoming = (rows,from,to) => rows.map(row=>'<details class="ziwei-advice-group ziwei-incoming-group"><summary><span class="ziwei-incoming-heading">'+rpAstroIcons.ziwei(row.palace)+'<span><strong>'+starMark+escape(matchResult ? localized[row.star] : row.star)+' · '+mutations[row.kind][0]+' → '+escape(names[row.palace])+'</strong><span class="ziwei-incoming-theme">'+escape(themes[row.id||row.star]||'')+'</span></span></span>'+chevron+'</summary><div class="ziwei-group-body">'+reading('stars',starHeading,pairNote(row.kind,areas[row.palace],from,to))+reading('life',lifeHeading,examples[row.palace])+'</div></details>').join('');
    // Embedded results already have a collapsible parent; use plain content without an admin card.
    const comparisonSection = matchResult ? (title,content) => '<section class="match-astro-section"><h4>'+title+'</h4>'+content+'</section>' : (title,content) => '<section class="admin-card ziwei-comparison-section"><h2>'+title+'</h2>'+content+'</section>';
    const direction = (from,to) => t('synastry.zi_mutual')+'<span class="ziwei-direction">('+escape(from)+' → '+escape(to)+')</span>';
    const sections=comparisonSection(t('synastry.zi_pair'),paired)+comparisonSection(direction(labelA,labelB),incoming(ab,labelA,labelB))+comparisonSection(direction(labelB,labelA),incoming(ba,labelB,labelA));
    return matchResult ? sections : '<section class="synastry-sky ziwei-intro"><strong>'+t('synastry.zi_title')+'</strong></section>'+sections+chart(a,t('synastry.person_a'),true)+chart(b,t('synastry.person_b'),true);
  }
  return {calculate,compare,major,render,cache,validCache,fromCache,renderMatch:(result,t,labels)=>render(null,null,t,result,labels)};
})();
