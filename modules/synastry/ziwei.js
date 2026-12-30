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
    const starLabel = s => escape(matchResult ? localized[s.id] : s.name) + (mutations[s.mutagen] ? ' <span class="ziwei-mutation ziwei-mut-'+s.mutagen+'">'+mutations[s.mutagen][0]+'</span>' : '');
    const fullStar = s => starLabel(s)+(s.brightness?' ('+escape(s.brightness)+')':'');
    const mainStars = (p,full=false) => p.major.length ? p.major.map(full ? fullStar : starLabel).join(' · ') : t('synastry.zi_empty');
    const details = (title,content) => '<details class="admin-card synastry-result-fold"><summary>'+title+'</summary>'+content+'</details>';
    const describe = group => group.stars.map(s=>starLabel(s)+' <small>'+escape(themes[s.id]||'')+'</small>').join(' · ')+(group.borrowed?' <small>('+t('synastry.zi_borrowed')+')</small>':'');
    const chart = (c,title) => {
      const board = '<div class="ziwei-grid">'+c.palaces.map(p=>'<div class="ziwei-cell ziwei-p'+p.index+(p.key==='soul'?' ziwei-soul':'')+'"><small>'+escape(p.branch)+'</small><strong>'+names[p.key]+(p.body?' · '+t('synastry.zi_body'):'')+'</strong><span>'+mainStars(p)+'</span></div>').join('')+'<div class="ziwei-center"><strong>'+title+'</strong><span>'+escape(c.element)+'</span><small>'+escape(c.lunar)+' · '+escape(c.time)+'</small></div></div>';
      const natal = p => '<p>'+escape(areas[p.key])+'</p><p>'+describe(major(c,p.key))+'</p>'+c.stars.filter(s=>s.palace===p.key&&mutations[s.mutagen]).map(s=>'<p><strong>'+starLabel(s)+'</strong> · '+escape(themes[s.id]||'')+'<br>'+escape(natalNote(s.mutagen,areas[p.key]))+'</p>').join('');
      const list = '<div class="ziwei-details">'+c.palaces.map(p=>'<div><h3>'+names[p.key]+' · '+escape(p.branch)+'</h3><p>'+mainStars(p,true)+'</p>'+natal(p)+'<small>'+[...p.minor,...p.misc].map(fullStar).join(' · ')+'</small></div>').join('')+'</div>';
      return '<section class="admin-card ziwei-chart"><h2>'+title+'</h2>'+board+'</section>'+details(title+' · '+t('synastry.zi_details'),list);
    };
    if (!b && !matchResult) return '<section class="synastry-sky ziwei-intro"><strong>'+t('synastry.zi_title')+'</strong></section>'+chart(a,t('synastry.natal'));
    const {topics,ab,ba}=matchResult || compare(a,b);
    const paired = topics.map(x=>'<article class="ziwei-comparison"><h3>'+names[x.left]+' ('+escape(labelA)+') × '+names[x.right]+' ('+escape(labelB)+')</h3><p><b>'+escape(labelA)+'</b> · '+describe(x.a)+'</p><p><b>'+escape(labelB)+'</b> · '+describe(x.b)+'</p><p>'+meanings[x.key]+'</p>'+(x.shared.length?'<small>'+t('synastry.zi_shared')+' '+x.shared.map(starLabel).join(' · ')+'</small>':'')+'</article>').join('');
    const incoming = (rows,from,to) => rows.map(row=>'<article class="ziwei-comparison"><strong>'+escape(matchResult ? localized[row.star] : row.star)+' · '+mutations[row.kind][0]+' → '+names[row.palace]+'</strong><p>'+escape(themes[row.id||row.star]||'')+'</p><p>'+escape(pairNote(row.kind,areas[row.palace],from,to))+' '+escape(examples[row.palace])+'</p></article>').join('');
    // Embedded results already have a collapsible parent; use plain content without an admin card.
    const comparisonSection = matchResult ? (title,content) => '<section class="match-astro-section"><h4>'+title+'</h4>'+content+'</section>' : details;
    const sections=comparisonSection(t('synastry.zi_pair'),paired)+comparisonSection(t('synastry.zi_mutual')+' ('+escape(labelA)+' → '+escape(labelB)+')',incoming(ab,labelA,labelB))+comparisonSection(t('synastry.zi_mutual')+' ('+escape(labelB)+' → '+escape(labelA)+')',incoming(ba,labelB,labelA));
    return matchResult ? sections : '<section class="synastry-sky ziwei-intro"><strong>'+t('synastry.zi_title')+'</strong></section>'+sections+chart(a,t('synastry.person_a'))+chart(b,t('synastry.person_b'));
  }
  return {calculate,compare,major,render,cache,validCache,fromCache,renderMatch:(result,t,labels)=>render(null,null,t,result,labels)};
})();
