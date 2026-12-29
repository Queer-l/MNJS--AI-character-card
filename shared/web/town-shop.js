window.createTownShop = function (context,navigate) {
  'use strict';
  const {root,life,data,on,call,escape:esc,resetInput,redraw}=context;
  const dialog=root.querySelector('.town-shop'), backpack=root.querySelector('.town-backpack');
  const {world,hero:{walker}}=life;
  const shop=data.townShop;
  const near=()=>!walker.walking && Math.hypot(walker.position.x-shop.x,walker.position.y-shop.y)<=shop.radius;
  const owned=item=>world.inventory?.[item.id]??0;
  const fmt=n=>n.toLocaleString('zh-CN');
  const market=window.createTownMarket(context,dialog);
  const categories={buy:'杂货',seed:'种子',crop:'作物',gift:'礼物',sell:'售卖'};
  const typeOf=i=>i.category==='dish'?'料理 · 室内聚餐时可上菜':i.habitat?i.rarity+'鱼获 · '+i.habitat:i.affinity?'好感礼物 · 好感 +'+i.affinity:
    i.category?categories[i.category]+' · 风谷农场':'杂货 · 花间杂货铺';
  let mode,selected,quantity,busy=false,category='';
  const packSlots=Math.ceil(shop.items.length/6)*6;
  let packSelected=null;

  // 图标按 16 格绘制，大小图共用同一份像素。
  const palette={x:'492d34',b:'8d4731',c:'c87637',o:'f3a23d',y:'ffdb76',w:'fff5cb',
    r:'df4041',p:'ff8775',d:'a42639',g:'3c7454',l:'8dca55',s:'99f5ed',a:'42c0df',u:'3670b9',v:'453f89'};
  const tiles={
    bakedApple:['.........xx','.......xxlgx','.......xgxx','....xxxgxxx','...xppyrrrdx','..xpwyoorrddx','..xpyooyyrddx','..xryoooyrddx','...xdrrrrddx','..xxxddddxxx','xwwwwxxxxwwwwwx','xsssswwwwwssssx','.xuuusssssuuux','..xxxxxxxxxxx'],
    honeyToast:['','......xxxx','...xxxyywwxx','..xywwyyyyyox','.xyyyyooyoyox','xcoooooyyyocxx','xbooyyoyyycxox','xbooyyyocccxyx','xccooyoocxoyox','xwxcocccxyyocxw','xwwxxxxxxcccxwsx','.xsswwwwwwwwssx','..xuuusssssuux','...xxxxxxxxxx'],
    gardenSoup:['....w...w','.....w.w','....w...w...xx','...........xux','....xxxxxxxux','..xxryolryyuxx','.xyoorygoyoryox','xwooylolrooyoywx','xwwwwwwwwwwwwwwx','.xssssssssssssx','.xwwssssssssuux','..xswwssssuuux','...xssssuuuux','....xxxxxxxx','.....xwwwwx'],
    pumpkinPie:['','......xxxx','....xxyyyoxx','..xxyyocoyyoxx','.xyyocowyocoyox','xyoocowyocoyoycx','xcocowyocoyoyccx','xcoyoyocoyoyccbx','xbcyyoyoyoccbbbx','xbbcccccccbbbcbx','xwbbccbbbbbccxwx','.xwwxxxxxxxxwwx','..xssssssssssx','...xxxxxxxxxx'],
    fishPlate:['','...........xxx','........xxxyoyx','..xxxxxxxxoyyyx','.xcoycycocxxxgx','xoyxcoycoycxggx','xoycoycoyoccyyx','.xcoycoycccxyyx','xwxxxxxxxxxwwwwx','xwwwwwwwwwwwwwsx','.xssssssssssuux','..xxxxxxxxxxxx'],
    // 大世界工具栏与背包共用 16 像素网格和描边色。
    invite:[
      '...........xxx','..........xwlx','..........xllx','..xxxxxxxxxllxxx',
      '.xwwwwwwxwlllllx','xoywwwwwxllllllx','xwcoywwyxxxllxxx','xwwcoyyoowxllxwx',
      'xwwwcxxcwwwxxxwx','xwwoxprrxowwwwyx','xwcoxrrdxocwwyyx','xocwwxxdwwcoyyyx',
      'xcwwwwwwwwycooyx','xyyyyyyyyyyyyyox','.xxxxxxxxxxxxxx'
    ],
    people:[
      '.........xxxx','........xoyyox','...xxxx.xyyyoox','..xcoycxxobboox',
      '.xcooocbxwwywyx','.xoccccbxwxwxyx','.xcwwwwbxywwyyx','.xwxwwxyxbppbx',
      '.xbwwyybxaaaaax','..xbyybxussaaaux','..xxxxxusasaauux','.xgrwwrgxasavuux',
      'xglrrrrlgxxxxxx','xglgrrglgx','xggggggggx','.xxxxxxxx'
    ],
    commissions:[
      '..xxxxxxxxxxx','.xwwwwwwwwwyox','xwyxxxxxxxxyoox','xwxywwwwwwwyxxx',
      '.xxwwwwwwwwyx','..xwwwwwcgwyx','..xwwwwwglxyx','..xwgwwglgwyx',
      '..xwlgglgwwyx','..xwwglgwwwyx','..xwwwgwwwwyx','..xywwwwwwwyxx',
      '.xxxxxxxxxxxwox','xwyyyyyyyyxwyox','xcooooooooccox','.xxxxxxxxxxxx'
    ],
    tasks:[
      '..xxx','.xwyoxxxxx','.xyoxpprrrxxx','..xyxprrrrrrrxxx',
      '..xyxrrwwrrrrrdx','..xyxrwyywrrrdx','..xyxrrwwrrrdx','..xyxrrrdddrrdx',
      '..xyxdddxxxddrdx','..xyxxxx...xxxxx','..xyx','..xyx',
      '..xox...xxxx','..xox.xxwyyox','.xxx.xlyooocgx','xgggggggggggggx'
    ],
    log:[
      '.............xx','............xwx','...xxxx....xwsx','..xprrrxxxwwsax',
      '.xprrrrdxwwsax','.xpryyrrxwsax','.xpryyrxwsax','.xprrrxssaxrx',
      '.xprrxsaxrrrx','.xprxaxrrrrrx','.xrdxxrrrrrdx','.xdxxxxxxxxxx',
      '.xxwwwwwwwyyx','.xyyyyyyyyyyx','..xdddddddddx','...xxxxxxxxx'
    ],
    world:[
      '.....xxxxxx','...xxssaallxx','..xssaaallllgx','.xswsaaglllllgx',
      '.xsaallggglggax','xsaallllgaagaaux','xaalllllggaaaaax','xaalgggllgaalaax',
      'xaaaaugllgaaagux','xuaaaaglguaaauux','.xualagguauuuux','.xuulguuuuuvvvx',
      '..xuvuuuvvvvux','...xxvvvvvvxx','.....xxxxxx'
    ],
    map:[
      '..........xxxx','.........xprrrx','...xxx..xprrrrdx','.xxwwyxxxrrwwrdx',
      'xwwllyywxrrwwrdx','xwllgyywwxrrrdxx','xwlggyyaawxrdxwx','xwwwaaaaywwxwllx',
      'xwaaayyswwwwllgx','xaswwyywbbwwggyx','xswbwyybwwwwywyx','xwwbwybwwyywwyyx',
      'xwwwwbywwyywwyxx','xyyxxxwwwyyxxx','.xx...xxxyx'
    ],
    cookie:['','.....xxxxx','...xxwwyyyxx','..xwyyoooyyox','.xwyoooowooocx','.xyowooowooocx','xyowwwoowooobx','xyooooowwwoocbx','xyooowoooooocbx','xyooowoooyoccbx','.xcowwwoooocbx','.xbccoooooccbx','..xbbcccccbbx','...xxbbbbbxx','.....xxxxx'],
    scarf:['','...xxxxxxxxx','..xprrprrrprx','.xprrprrrprrdx','.xrrrrrrrrrrdx','..xdddddddddx','...xxrrrrrxx','....xrrdrrdx','....xwwdwwdx','....xrrdrrdx','...xrrrdrrdx','...xwwwdwwdx','...xrrrdrrdx','....xxxrxxx','....r.r.r.r'],
    watch:['......xxxx','.....xywwyx','......xoxx','....xxxxxxxx','...xoyyyyyyox','..xyxwwwwwwxyx','.xyxwwwxwwwwxyx','.xyxwwwxwwwwxyx','.xyxwwwxxxxwxyx','.xyxwwwwwwwwxyx','..xyxwwwwwwxyx','...xoyyyyyyox','....xoooooox','.....xxxxxx'],
    radish:['....xx...xxx','...xllx.xglx','...xglxxllgx','....xglglgx','.....xxgxx','....xppprrx','...xpwprrrdx','..xpwwrrrrrdx','..xprrrrrrddx','..xrrrprrdddx','...xrppppddx','....xwwwwwx','.....xwwxx','......xx','.....x'],
    wheat:['.......x','......xyx','....xxxyxxx','...xyxxoxyyx','...xoyxoxox','....xxoxxx','...xyxxoxyyx','...xoyxoyox','....xxoxxx','...xyxxoxyyx','...xoyxoxox','....xxoxxx','......xox','......xox','.......x'],
    tomato:['......xx','......xlx','...xxxlgxxxx','...xgllglgxx','...xrggggrrx','..xprrgrrrrdx','.xpwprrrrrrrdx','.xpprrrrrrrrdx','.xprrrrrrrrddx','.xrrrrrrrrrddx','..xrrrrrrrddx','...xrddddddx','....xxxxxxx'],
    pumpkin:['........xx','......xxggx','.....xlggx','.....xggx','...xxxccxxxx','..xoyoyyyooox','.xoycoyyyoocox','xoyocoyyooococx','xooocoyoooococx','xooocoooooccocx','.xococcooococx','..xcccbcccbcx','...xxxxxxxxx'],
    sprout:['','','','','..xxxx....xxx','..xlllx..xlllx','..xglllxlllgx','...xxggxggxx','.....xxgxx','.......gx','......xgx','....xxxbxxx','...xcooocccx','..xxxxxxxxxxx'],
    bag:[
      '......xxxx','.....xbbbbx','....xxxwwxxx','...xcoooooocx','..xoyyyyyyyocx','..xoyooooooocx',
      '.xxxxccccccxxxx','.xcxbxxxxxxbxox','.xoxoxyyyyxoxcx','.xcxoxobbxocxbx',
      '.xbxcxxxxxxcxbx','.xbxyyyyyyyyxbx','.xxxcoccccccxxx','...xbbbbbbbbx','....xxxxxxxx'
    ],
    apple:[
      '.........xx','....xxxxxbx','....xllxbx','.....xgxbx','...xxxxbxxxx','..xppprrrrprx',
      '.xpwprrrrrrrdx','.xwwrrrrrrrrdx','.xprrrrrrrrddx','.xrrrrrrrrrddx','..xrrrrrrrddx',
      '..xrrrrrrdddx','...xrddddddx','....xxx.xxx'
    ],
    bread:[
      '','', '.....xxxxxx','....xwyyyyox','..xxxoyooocxxx','.xyyoxooocxyyox','.xyocxcccxxoocx',
      'xoxocxxxxxcccxyx','xybxx......xxcox','xocx........xbox','.xcx........xcx',
      '.xbx........xbx','..x..........x'
    ],
    flowers:[
      '.......xx','...xx.xppx.xx','..xwwxpyppxwwx','..xwyxxppxxwyx','...xxwwxxwwxx',
      '.xx.xwywwywx.xx','.xlxgxxppxxgxlx','..xlgxpyppxglx','...xggxppxggx','....xyyxxwwx',
      '.....xywwyx','....xppxxppx','.....xxggxx','......xglx','.......xx'
    ],
    honey:[
      '','.....xxxxxx','....xbccccbx','....xxxxxxxx','...xwsssssswx','..xwwwyyyyyyax',
      '..xwywwoyyoocx','..xywoyyyyyocx','..xwoywwwwyycx','..xoywwbbwwycx','..xoywwwwwwocx',
      '..xcooyyyyoccx','..xsccccccccux','...xssssssaax','....xxxxxxxx'
    ],
    book:[
      '','.....xxxxxxxx','....xssaaaaax','...xguuuuuuxx','..xwxxxxxxxax','..xxurrrrrrux',
      '..xauyryyyrux','..xauyywyyrux','..xauryyyrdux','..xaurryrrdux',
      '..xauddddddux','..xauxxxxxxux','..xuxwwwwwyx','...xxxxxxxx'
    ],
    gem:[
      '','', '....xxxxxxxx','...xswxssxasx','..xswwxssxaaax','.xwwwxssaaxaaux',
      '.xxxxwwaaaaxxxx','..xasxaaaaxuux','...xauxaaxuux','....xuxaaxvx','.....xuxxvx',
      '......xavx','.......xx'
    ]
  };
  const shapes={
    slim:['......xxx','.....xdddx....xx','..xxxxaaaxxx.xdx','.xwaaaaabbbxxdax','xwxwaabbbbbbaabx','xwwwbbbbccbxxdbx','.xxwwccccxx..xxx','...xxxxxx'],
    round:['.....xxxx','...xxddddxx','..xaaaaaaadx..xx','.xaababbabadxxdx','xwwxabbbabbbxdax','xwwwabbbbbbbbcbx','xwbwbbddbbbbxcdx','.xwwbccdbbcx.xxx','..xwwwccccx','...xxxddxx','......xx'],
    long:['......xxx.......','.....xdddx....xx','..xxxxaaaxxxxxdx','.xaaxababbababad','xwwwwbbbbbbbbccx','..xxwwwcccccxxdx','....xxxdxxxx..xx','......xx']
  };
  const fishArt={
    minnow:['slim','uswa'],crucian:['round','glsg'],carp:['round','oywr'],
    dace:['slim','vpwr'],trout:['slim','gpwp'],sturgeon:['long','uvsa'],
    perch:['round','gywc'],bream:['round','uswa'],sapphire:['slim','vasu'],
    loach:['long','bcoy'],sunfish:['round','royd'],koi:['round','rwpr']
  };
  for(const [id,[shape,tints]] of Object.entries(fishArt)) {
    const rows=shapes[shape].map(row=>row.replace(/[abcd]/g,c=>tints['abcd'.indexOf(c)]));
    tiles[id]=Array(Math.floor((16-rows.length)/2)).fill('').concat(rows);
  }
  function pixels(key) {
    const paths={};
    tiles[key].forEach((row,y)=>[...row].forEach((ink,x)=>{
      if(palette[ink]) paths[ink]=(paths[ink]||'')+'M'+x+' '+y+'h1v1h-1z';
    }));
    return Object.entries(paths).map(([ink,d])=>'<path fill="#'+palette[ink]+'" d="'+d+'"/>').join('');
  }
  const icon=key=>'<svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">'+pixels(key)+'</svg>';
  const icons=Object.fromEntries(Object.keys(tiles).map(key=>[key,icon(key)]));
  // 餐桌与背包共用菜品像素，避免每帧重新绘制每个色块。
  const plates={};
  function plate(key) {
    if(!plates[key]) {
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=16;
      const ctx=canvas.getContext('2d');
      tiles[key].forEach((row,y)=>[...row].forEach((ink,x)=>{
        if(palette[ink]) {ctx.fillStyle='#'+palette[ink];ctx.fillRect(x,y,1,1);}
      }));
      plates[key]=canvas;
    }
    return plates[key];
  }
  for(const c of shop.farmRules.crops) {
    icons[c.seed]='<svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">'+
      '<path fill="#573336" d="M2 0h12v16H2z"/><path fill="#d79954" d="M3 1h10v14H3z"/>'+
      '<path fill="#fff2c4" d="M3 3h10v10H3z"/><path fill="#9a6138" d="M4 1h8v1H4zM4 14h8v1H4z"/>'+
      '<g transform="translate(3 3) scale(.64)">'+pixels(c.id)+'</g></svg>';
  }
  const price=item=>mode==='buy'?item.buy:item.sell;
  const maxCount=()=>mode==='buy'?Math.floor(world.playerMoney/selected.buy):owned(selected);

  function detail() {
    if(!selected) return '';
    const item=selected;
    const goals=life.tasks.active.filter(t=>t.item===item.id);
    const needed=Math.max(goals.filter(t=>t.action==='gift').length,...goals.map(t=>t.count));
    const missing=needed-owned(item);
    const goal=needed?(missing>0?' · 主线还差 '+missing+' 件':' · 主线已备齐'):'';
    return `<div class="shop-detail">
      <div class="shop-preview">${icons[item.id]}<div><small>${typeOf(item)}</small><b>${item.name}</b><small>持有 ${fmt(owned(item))} 件${goal}</small></div></div>
      <div class="shop-desc">${item.description}${item.affinity?' 在交谈界面或背包中送给附近居民。':''}
        <div class="shop-prices">${item.buy?'买入 '+item.buy+' · ':''}卖出 ${item.sell} 金币</div></div>
      <div class="shop-step">
        <button data-shop="less" aria-label="减少数量">−</button>
        <strong></strong>
        <button data-shop="more" aria-label="增加数量">＋</button>
        <button data-shop="max">最大</button>
      </div>
      <div class="shop-sum">${mode==='buy'?'合计支付':'合计收入'}<b></b></div>
      <button class="shop-primary" data-shop="trade"></button>
    </div>`;
  }
  function updateTotal() {
    if(!selected) return;
    const max=maxCount();
    dialog.querySelector('.shop-step strong').textContent=fmt(quantity);
    dialog.querySelector('[data-shop="less"]').disabled=quantity<=1;
    dialog.querySelector('[data-shop="more"]').disabled=quantity>=max;
    dialog.querySelector('[data-shop="max"]').disabled=quantity>=max;
    dialog.querySelector('.shop-sum b').textContent=fmt(price(selected)*quantity)+' 金币';
    const submit=dialog.querySelector('[data-shop="trade"]');
    submit.disabled=quantity>max;
    submit.textContent=quantity>max?'金币不足':mode==='buy'?'确认购买':'确认售卖';
  }
  function draw(message='') {
    const floating=mode==='market';
    const items=floating?[]:shop.items.filter(i=>mode==='buy'?i.buy&&(i.category||'')===category:owned(i));
    if(!items.includes(selected)) selected=items[0];
    quantity=1;
    dialog.setAttribute('aria-label',shop.name);
    dialog.classList.toggle('shop-trading',floating);
    dialog.innerHTML=`
      <div class="shop-heading"><b>${shop.name}</b>
        <span class="town-money">${fmt(world.playerMoney)} 金币</span>
        <button data-shop="exit" aria-label="关闭">×</button>
      </div>
      <div class="shop-tabs shop-sections">
        <button data-shop="buy" aria-pressed="${!floating}">普通商品</button>
        <button data-shop="market" aria-pressed="${floating}">浮动商品</button>
      </div>
      ${floating?'<section class="market"></section>':`
      <div class="shop-tabs shop-categories">
        ${Object.entries(categories).map(([id,label])=>`<button data-shop="${id}" aria-pressed="${(category||mode)===id}">${label}</button>`).join('')}
      </div>
      ${items.length?`<div class="shop-body">
        <div class="shop-shelf">${items.map(i=>`
          <button data-item="${i.id}" aria-pressed="${i===selected}">
            ${icons[i.id]}<b>${i.name}</b>
            <span class="town-money">${fmt(price(i))}</span>
            ${mode==='sell'?`<small>×${fmt(owned(i))}</small>`:i.affinity?`<small>好感 +${i.affinity}</small>`:''}
          </button>`).join('')}
        </div>
        ${detail()}
      </div>`:`<div class="shop-empty">${icons.bag}
        <b>没有可售卖的物品</b>
        <span>到水边钓鱼，带着鱼获回来换金币。</span>
      </div>`}
      <div class="shop-result" role="status">${esc(message)}</div>`}`;
    if(floating) {market.mount();return;}
    updateTotal();
  }
  function show(tab) {
    const requested=shop.items.find(i=>i.id===tab&&i.buy);
    if(requested) tab=requested.category||'buy';
    if(!(Object.hasOwn(categories,tab)||tab==='market') || !near() || market.busy) return;
    resetInput();
    category=['seed','crop','gift'].includes(tab)?tab:'';
    mode=tab==='sell'||tab==='market'?tab:'buy';
    selected=requested||null;
    draw();
    if(!dialog.open) dialog.showModal();
  }
  function close() {
    if(backpack.open) return closeBackpack();
    if(!dialog.open) return false;
    if(!busy&&!market.busy) dialog.close();
    return true;
  }
  async function trade() {
    if(!near() || !selected || quantity>maxCount()) return;
    busy=true;
    dialog.querySelectorAll('button').forEach(b=>b.disabled=true);
    const total=price(selected)*quantity;
    try {
      // 先保存刚到达的门口位置，再由存档端按实际余额和持有量结算。
      await life.save();
      const result=await call('tradeTown',world.id,mode,selected.id,quantity);
      life.applyInventory(result);
      redraw();
      draw((mode==='buy'?'已购买 ':'已售卖 ')+selected.name+' × '+fmt(quantity)+'，'+
        (mode==='buy'?'支付 ':'获得 ')+fmt(total)+' 金币');
    } catch(error) {
      draw(error.message);
    } finally {busy=false;}
  }
  on(dialog,'cancel',e=>{if(busy||market.busy) e.preventDefault();});
  on(dialog,'close',redraw);
  on(dialog,'click',e=>{
    const button=e.target.closest('button');
    if(!button || busy) return;
    const {item,shop:action}=button.dataset;
    if(item) {
      const scroll=dialog.querySelector('.shop-shelf').scrollTop;
      selected=shop.items.find(i=>i.id===item);
      draw();
      dialog.querySelector('.shop-shelf').scrollTop=scroll;
      return;
    }
    switch(action) {
      case 'exit':close();break;
      case 'buy':case 'sell':case 'seed':case 'crop':case 'market':case 'gift':show(action);break;
      case 'less':case 'more':case 'max':
        quantity=action==='max'?maxCount():quantity+(action==='less'?-1:1);
        updateTotal();break;
      case 'trade':trade();break;
    }
  });

  function giftControls() {
    const nearby=[...life.members.values()].filter(a=>life.distance(a)<=6);
    return `<div class="pack-gift">${nearby.length?`<select aria-label="收礼居民">
      ${nearby.map(a=>`<option value="${esc(a.id)}">${esc(a.role.name)} · 好感 ${a.r.bonds.find(b=>b.id==='player')?.score||0}</option>`).join('')}
      </select><button class="pack-go" data-pack="give">赠送一件</button>`:'走近居民后可以赠送这份礼物。'}</div>`;
  }
  function packDetail() {
    const item=shop.items.find(i=>i.id===packSelected && owned(i)>0);
    if(!item) return `<div class="pack-detail is-empty">
      <span class="pack-detail-empty">${icons.bag}</span>
      <div><b>背包还是空的</b><small>到东木桥或南岸湖畔钓鱼，鱼获会自动放进背包。</small></div>
    </div>`;
    return `<div class="pack-detail" aria-live="polite">
      <div class="pack-item-title"><span class="pack-detail-icon">${icons[item.id]}</span>
        <div><small>${typeOf(item)}</small>
        <b>${esc(item.name)}</b></div></div>
      <p>${esc(item.description)}</p>
      <dl>
        <div><dt>持有数量</dt><dd>${fmt(owned(item))} ${item.habitat?'条':'件'}</dd></div>
        <div><dt>出售单价</dt><dd>${fmt(item.sell)} 金币</dd></div>
        <div><dt>全部售出</dt><dd class="town-money">${fmt(owned(item)*item.sell)} 金币</dd></div>
      </dl>
      ${item.affinity?giftControls():''}
    </div>`;
  }
  function paintPack() {
    const face=backpack.querySelector('.pack-avatar');
    if(!face) return;
    const paint=()=>{
      const ctx=face.getContext('2d');
      ctx.clearRect(0,0,face.width,face.height);
      ctx.save();
      ctx.translate(face.width/2,face.height-11);
      ctx.scale(1.7,1.7);
      window.townPixels.draw(ctx,context.art,life.hero.look,'move','down',0);
      ctx.restore();
    };
    paint();
    if(life.hero.look.img && !life.hero.look.img.complete) life.hero.look.img.addEventListener('load',paint,{once:true});
  }
  function drawBackpack() {
    const items=shop.items.filter(i=>owned(i)>0);
    if(!items.some(i=>i.id===packSelected)) packSelected=items[0]?.id||null;
    const slots=[];
    for(let i=0;i<packSlots;i++) {
      const item=items[i];
      if(item) slots.push(`<button type="button" class="pack-slot filled" data-pack-item="${item.id}" aria-pressed="${packSelected===item.id}" aria-label="${esc(item.name)}，持有 ${fmt(owned(item))} 件">${icons[item.id]}<span class="pack-count">×${fmt(owned(item))}</span><small>${esc(item.name)}</small></button>`);
      else slots.push('<span class="pack-slot empty" aria-hidden="true"></span>');
    }
    const role=life.hero.role;
    const bio=(role.description||'').trim() || '还没有填写人设设定，可在「设置 → 用户人设」中补充。';
    backpack.innerHTML=`
      <header class="pack-heading">
        <div><small>旅人行囊</small><h2>我的背包</h2></div>
        <span class="town-money" aria-label="金币余额">${fmt(world.playerMoney??0)} 金币</span>
        <button type="button" class="pack-close" data-pack="close" aria-label="关闭我的背包">×</button>
      </header>
      <section class="pack-profile" aria-label="用户信息">
        <canvas class="pack-avatar" width="72" height="84" role="img" aria-label="${esc(role.name)}的像素形象"></canvas>
        <div class="pack-about">
          <small>当前用户人设</small>
          <h3>${esc(role.name)}</h3>
          <p class="pack-bio" title="${esc(bio)}">${esc(bio)}</p>
        </div>
      </section>
      <div class="pack-content">
      <section class="pack-section" aria-label="背包物品">
        <div class="pack-section-head"><h3>背包格子</h3><span>${items.length} / ${packSlots} 格已使用</span></div>
        <div class="pack-grid" role="group" aria-label="物品格">${slots.join('')}</div>
      </section>
      ${packDetail()}
      </div>
      <footer class="pack-footer">
        <small>${items.length?'点选物品查看详情，前往杂货铺可售卖。':'鱼获和购买的物品会按种类叠放。'}</small>
        <button type="button" class="pack-go" data-pack="shop">${near()?'进入花间杂货铺':'前往花间杂货铺'}</button>
      </footer>`;
    paintPack();
  }
  function showBackpack(itemId=null) {
    resetInput();
    packSelected=itemId;
    drawBackpack();
    if(!backpack.open) backpack.showModal();
  }
  function closeBackpack() {
    if(!backpack.open) return false;
    if(busy) return true;
    backpack.close();
    return true;
  }
  on(backpack,'close',redraw);
  on(backpack,'cancel',event=>{if(busy) event.preventDefault();});
  on(backpack,'click',async event=>{
    const button=event.target.closest('button');
    if(!button||busy) return;
    if(button.dataset.packItem) {
      packSelected=button.dataset.packItem;
      backpack.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed','false');
      button.setAttribute('aria-pressed','true');
      backpack.querySelector('.pack-detail').outerHTML=packDetail();
      return;
    }
    if(button.dataset.pack==='give') {
      const id=backpack.querySelector('.pack-gift select').value;
      busy=true;
      let message;
      try {
        message=await life.give(life.members.get(id),packSelected);
        drawBackpack();
        const select=backpack.querySelector('.pack-gift select');
        if(select) select.value=id;
      } catch(err) {message=err.message;}
      finally {busy=false;}
      backpack.querySelector('.pack-footer small').textContent=message;
    }
    else if(button.dataset.pack==='close') closeBackpack();
    else if(button.dataset.pack==='shop') {
      closeBackpack();
      if(near()) show('buy'); else navigate(shop);
    }
  });

  return {near,show,close,showBackpack,icons,plate,tick:market.tick,
    get live(){return dialog.open&&mode==='market'&&!market.busy;},
    get open(){return dialog.open||backpack.open;}};
};
