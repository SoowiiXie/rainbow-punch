function campaignHome(notices, viewer) {
  const achievements = [
    ['輝達', 'nvidia-policy.webp', '積極爭取輝達進駐彩虹重擊，全面提升龍舟運算效能。至於進駐哪一艘船，將由智慧交通局進一步安排。'],
    ['牛奶', 'milk-policy.webp', '推動「槳槳喝鮮奶」，讓每一位隊員划得更遠、肌肉更強。全脂或低脂，由隊員自主決定。'],
    ['大巨蛋', 'dome-policy.webp', '大巨蛋能辦演唱會，龍舟也要有大場面。雨天練習備案已正式列入議程，場地仍在評估，熱身已經開始。'],
  ];
  const team = [
    {
      name: '起步槳', job: '競選發言人', image: 'campaign-spokesperson-start-paddle.webp?v=2', width: 800, height: 1200,
      copy: '負責對外發言、精神喊話及全隊起步氣勢。無論記者提出什麼問題，都會積極向大家說明彩虹重擊的三大政績。',
    },
    {
      name: '中長槳', job: '競選總幹事', image: 'campaign-manager-middle-paddle.webp', width: 800, height: 1200,
      copy: '負責統籌競選行程、隊務規劃及全船節奏。起步可以很快，但一場選戰，還是要靠穩定的中長槳。',
    },
    {
      name: '力量槳', job: '競選組織部主任', image: 'campaign-organizer-power-paddle.webp', width: 523, height: 817,
      copy: '負責組織動員、體能訓練及隊伍戰力。堅持每一分支持都要化為實際的推進力。',
    },
  ];
  return `<main id="main">
<section class="hero" aria-labelledby="campaign-title"><div class="wrap hero-grid">
<div class="hero-copy">
<p class="candidate-label"><span>5</span>號練習生</p>
<h1 id="campaign-title"><span class="hero-intro">我的隊長，</span><span class="hero-name">槳晚安。</span></h1>
<p class="candidate-aside">（唯一姓槳的候選人）</p>
<picture class="campaign-logo">
<source srcset="/campaign/rainbow-encore-logo.svg" type="image/svg+xml">
<img src="/campaign/rainbow-encore-logo.png" width="1840" height="780" alt="彩虹安可 Rainbow Encore">
</picture>
</div>
<div class="hero-portrait"><img src="/campaign/jiang-wan-an.webp?v=2" width="800" height="1200" alt="槳晚安，胸前佩戴彩虹拳隊徽" fetchpriority="high"></div>
<div class="actions hero-actions"><a class="button primary" href="#notices">看最新公告</a><a class="button outline" href="#team-links">隊務入口</a></div>
</div></section>
${noticeSection(notices)}
${serviceSection('campaign', viewer)}
<section class="achievements section"><div class="wrap">
<div class="about"><div><p class="kicker">候選人介紹</p><h2>全隊上船，<br>一起喊安可。</h2></div>
<p>槳晚安是一支銀白色頭髮的擬人化龍舟槳，也是彩虹重擊的 5 號練習生。舞台在河道上，出道條件是大家划在同一拍。</p></div>
<h2>三大政績</h2><p>關於彩虹重擊的未來，我們始終有三個答案。</p>
<div class="three-grid">${achievements.map(([name, image, copy]) => `<article class="achievement">
<img src="/campaign/${image}" width="640" height="640" alt="" loading="lazy">
<div class="achievement-copy"><h3>${name}</h3><p>${copy}</p></div></article>`).join('')}</div>
<p class="campaign-note">競選政績為虛構迷因，與實際合作、福利或場地使用承諾無關。</p></div></section>

<section class="future-policy section" aria-labelledby="airport-title"><div class="wrap">
<p class="kicker">重大未來政見</p><h2 id="airport-title">松山機場遷建，改蓋龍舟基地。</h2>
<p class="policy-slogan">讓飛機起飛，讓龍舟起航！</p>
<img class="campaign-wide-image" src="/campaign/airport-dragon-boat-base.webp" width="1440" height="810" alt="松山機場改建龍舟基地的競選海報" loading="lazy">
<p class="policy-copy">全面釋放松山機場的龍舟運動潛力，規劃將跑道轉型為國際級競速水道、航廈轉型為龍舟船庫，打造集訓練、賽事與隊員交流於一體的國際龍舟基地。</p>
<p><strong>讓世界看見台北，讓台北看見彩虹重擊。</strong></p>
<p class="campaign-note">此為虛構政見，與實際都市建設計畫無關。</p>
</div></section>

<section class="wrap section" aria-labelledby="crew-title"><h2 id="crew-title">競選團隊</h2>
<div class="crew-grid">${team.map(({ name, job, image, width, height, copy }) => `<article class="crew">
<div class="crew-art"><img src="/campaign/${image}" width="${width}" height="${height}" alt="" loading="lazy"></div>
<div class="crew-copy"><p class="crew-job">${job}</p><h3>${name}</h3><p>${copy}</p></div></article>`).join('')}</div>
${teamPhoto('槳晚安、起步槳、中長槳與力量槳的競選團隊合照')}</section>

<section class="recruit section"><div class="wrap">
<p class="kicker">彩虹重擊龍舟隊</p><h2>練習生招募暨入黨申請</h2>
<p>不論你是第一次拿槳，還是已經在河道上征戰多年，都歡迎加入彩虹重擊。</p>
<p>一起訓練、一起比賽、一起喊安可。</p>
</div></section>
</main>`;
}

