window.newTown = () => ({
  id:crypto.randomUUID(), name:'溪木镇', background:'河流穿过这座安静的林间小镇。居民常在广场喷泉边会面。',rules:'',
  lore:'',climate:'自动',weather:'晴',mode:'local',profileId:'',personaId:'',interval:180,limit:30,parallel:2,turns:2,
  player:{...window.townMap.spawn},playerMoney:0,inventory:{},minutes:480,speed:1,zoom:1,paused:false,residents:[],events:[]
});
window.mnjsTown = (() => {
  'use strict';
  const map = window.townMap;
  const speeds = [1, 2, 4, 8];
  let dialog, panel, shop, fishing, farm, games, command, bulletin, table, leaveHome;
  const gameTitle=name=>name===map.commandDoor.name?'5v5 爆破':map.gameHouses.find(h=>h.door.name===name)?.title;
  const icon = path => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${path}"/></svg>`;
  const pin = icon('M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0 M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0');
  const pause = icon('M9 6v12M15 6v12'), play = icon('M7 5l11 7-11 7z');
  const toolsKey='mnjs-town-tools-collapsed';
  function render() {
    return `<section class="town" aria-label="大世界 · 溪木镇">
      <canvas class="town-scene" tabindex="0" aria-label="溪木镇，使用方向键或 WASD 移动，点击地图自动寻路"></canvas>
      <div class="town-hud">
        <button class="town-panel town-place" data-town="map" title="打开小镇地图" aria-label="打开小镇地图">${pin}<b>溪木镇</b><span></span></button>
        <div class="town-panel town-zoom" role="group" aria-label="地图缩放">
          <button data-town="out" aria-label="缩小地图">−</button><button data-town="in" aria-label="放大地图">＋</button>
        </div>
        <div class="town-panel town-time">
          <i></i><span></span><strong></strong>
          <button data-town="pause"></button><button data-town="speed" title="切换时间流速"></button>
        </div>
      </div>
      <div class="town-labels"></div>
      <div class="town-actors"></div>
      <div class="town-stick"><div></div></div>
      <div class="town-tools" role="group" aria-label="大世界工具栏">
        <div class="town-shortcuts" id="town-shortcuts">
          <button class="town-panel town-square" data-town="invite" title="邀请角色" aria-label="邀请角色">邀请</button>
          <button class="town-panel town-square" data-town="people">居民<span class="town-count">0</span></button>
          <button class="town-panel town-square" data-town="commissions">委托</button>
          <button class="town-panel town-square" data-town="tasks">任务<span class="town-count town-task-count" hidden>0</span></button>
          <button class="town-panel town-square" data-town="log">见闻</button>
          <button class="town-panel town-square" data-town="world">世界</button>
          <button class="town-panel town-square" data-town="map">地图</button>
          <button class="town-panel town-square" data-town="backpack" type="button" aria-label="打开我的背包">背包</button>
        </div>
        <button type="button" class="town-panel town-square town-fold" data-town="fold" aria-controls="town-shortcuts" aria-expanded="true">
          <svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true" fill="currentColor">
            <path class="town-fold-arrows" d="M2 3h3v2h2v2h2v2H7v2H5v2H2v-2h2V9h2V7H4V5H2zM8 3h3v2h2v2h2v2h-2v2h-2v2H8v-2h2V9h2V7h-2V5H8z"/>
            <path class="town-fold-grid" d="M2 2h5v5H2zM9 2h5v5H9zM2 9h5v5H2zM9 9h5v5H9z"/>
          </svg><span>收起</span>
        </button>
      </div>
      <button class="town-panel town-today" data-town="today" aria-label="今日活动与邀约"></button>
      <aside class="town-panel town-party" hidden aria-label="小屋邀约">
        <svg viewBox="0 0 20 18" width="36" height="34" shape-rendering="crispEdges" aria-hidden="true">
          <path fill="#122f2d" d="M0 4h20v14H0z"/><path fill="#ffeac3" d="M1 5h18v12H1z"/>
          <path fill="#dc9249" d="M1 6h2v2h3v2h3v2h2v-2h3V8h3V6h2v11H1z"/>
          <path fill="#ffd985" d="M1 16h2v-2h3v-2h8v2h3v2h2v1H1z"/>
          <path fill="#ed7368" d="M6 1h3v2h2V1h3v1h1v4h-2v2h-2v2H9V8H7V6H5V2h1z"/>
        </svg>
        <div><strong aria-live="polite"></strong><span></span><small></small></div>
        <button data-town="party-join">赴约</button><button data-town="party-pass">婉拒</button>
      </aside>
      <button class="town-panel town-leave" data-town="leave">出门</button>
      <div class="town-panel town-table-tools" role="group" aria-label="室内活动"></div>
      <aside class="town-panel town-circle" hidden aria-label="同桌围聊"></aside>
      <button class="town-panel town-status" hidden data-town="stop"></button>
      <dialog class="town-guide" aria-label="小镇地图">
        <header><b>溪木镇</b><span>选择地点自动前往</span><button data-town="close" aria-label="关闭地图">×</button></header>
        <canvas width="${map.width*16}" height="${map.height*16}" aria-label="小镇全图，红点表示当前位置"></canvas>
        <div>${map.places.map((p,i)=>`<button data-place="${i}">${p.name}${gameTitle(p.name)?'<small>'+gameTitle(p.name)+'</small>':map.fishingSpot(p)?'<small>钓鱼</small>':''}</button>`).join('')}</div>
      </dialog>
      <dialog class="town-desk" aria-label="大世界管理"></dialog>
      <dialog class="town-desk town-dining" aria-label="围聊与聚餐"></dialog>
      <dialog class="town-desk town-bulletin" aria-label="今日活动"></dialog>
      <dialog class="town-story" aria-label="居民交谈与邀约"></dialog>
      <dialog class="town-shop" aria-label="花间杂货铺"></dialog>
      <dialog class="town-backpack" aria-label="我的背包"></dialog>
      <dialog class="town-fishing" aria-label="钓鱼"></dialog>
      <dialog class="town-farm" aria-label="风谷农场"></dialog>
      <dialog class="town-games"></dialog>
      <dialog class="pc-game" aria-label="战术小屋 · 5v5 爆破"></dialog>
    </section>`;
  }
  function closeMap() {
    if(command?.close()) return true;
    if(table?.close()) return true;
    if(bulletin?.close()) return true;
    if(games?.close()) return true;
    if(farm?.close()) return true;
    if(fishing?.close()) return true;
    if(shop?.close()) return true;
    if(panel?.close()) return true;
    if (!dialog?.open) return leaveHome?.() || false;
    dialog.close();
    return true;
  }
  function mount(view,context) {
    const {data}=context;
    const world=structuredClone(data.towns?.[0]||window.newTown());
    const walker=map.createWalker(world.player);
    const life=window.createTownLife(context,world,walker);
    let {minutes,speed,paused,zoom}=world;
    const root = view.querySelector('.town');
    const get = s => root.querySelector(s);
    const scene = get('.town-scene'), ctx = scene.getContext('2d', { alpha:false });
    const art = window.createTownArt(map), tile = art.size;
    const home=window.createTownHome(map,art,world,life.hero);
    const activeWalker=()=>home.walker||walker;
    const coord = x => x*tile + tile/2;
    const status = get('.town-status'), stick = get('.town-stick'), tools = get('.town-tools'), hud=get('.town-hud');
    const shortcuts=get('.town-shortcuts');
    function hudBottom(right) {
      let edge=hud.offsetTop+hud.offsetHeight;
      if(!home.walker && right>=tools.offsetLeft-8) {
        edge=Math.max(edge,tools.offsetTop+tools.offsetHeight);
      }
      return edge+8;
    }
    const button = id => get('[data-town="'+id+'"]');
    dialog = get('.town-guide');
    let previousLook;
    function refreshIdentity() {
      const {hero}=life;
      button('backpack').title=hero.role.name+'的背包 · '+(world.playerMoney??0).toLocaleString('zh-CN')+' 金币';
      get('.town-place b').textContent=world.name;
      get('.town-guide header b').textContent=world.name;
      button('people').querySelector('.town-count').textContent=life.members.size;
      if(previousLook===hero.look) return;
      previousLook=hero.look;
      hero.look.img?.addEventListener('load',()=>{dirty=true;},{once:true});
    }
    const labels = map.objects.filter(o=>o.name).map(o=>{
      const el = document.createElement('button');
      el.textContent = gameTitle(o.name) ? o.name+' · '+gameTitle(o.name) : o.name;
      el.dataset.place = map.places.findIndex(p=>p.name===o.name);
      el.title = '前往'+o.name;
      get('.town-labels').append(el);
      return {o,el};
    });
    let width, height, scale, cx, cy, frame, last, clock = 0, noticeUntil = 0;
    let contact=null, axisX=0, axisY=0, dirty=true;
    const keys = new Set();
    const controller = new AbortController();
    function on(target, event, fn, options) {
      target.addEventListener(event,fn,{...options,signal:controller.signal});
    }
    const controlsContext={...context,root,life,art,on,location,resetInput,redraw:()=>{dirty=true;refreshIdentity();}};
    shop=window.createTownShop(controlsContext,navigate);
    table=window.createTownTable(controlsContext,shop.icons);
    bulletin=window.createTownBulletin(controlsContext,shop.icons,p=>{leaveHome();navigate(p);});
    panel=window.createTownPanel({...controlsContext,exitRoom:()=>leaveHome(),itemIcons:shop.icons,trackTask(key){
      const task=life.trackTask(key);
      visit=task.action==='game'?games:null;noticeUntil=0;dirty=true;
    },findSupply(item){
      if(item.buy) navigate(data.townShop,item.id);
      else {
        const spot=map.places.find(p=>map.fishingSpot(p)&&
          (item.habitat==='全水域'||map.fishingSpot(p)===item.habitat));
        navigate(spot);
        context.flash('前往'+spot.name+' · 垂钓'+item.name);
      }
    }});
    for(const tool of shortcuts.querySelectorAll('.town-square')) {
      const key=tool.dataset.town;
      tool.insertAdjacentHTML('afterbegin',shop.icons[key==='backpack'?'bag':key]);
    }
    fishing=window.createTownFishing(controlsContext,shop);
    farm=window.createTownFarm(controlsContext,shop,navigate);
    games=window.createTownGames(controlsContext);
    command=window.createPixelCommand(controlsContext);
    function foldTools(collapsed) {
      const toggle=button('fold');
      shortcuts.hidden=collapsed;
      toggle.setAttribute('aria-expanded',String(!collapsed));
      toggle.title=collapsed?'展开工具栏':'收起工具栏';
      toggle.setAttribute('aria-label',toggle.title);
      toggle.querySelector('span').textContent=collapsed?'菜单':'收起';
      dirty=true;
    }
    let collapsed=false;
    try { collapsed=localStorage.getItem(toolsKey)==='1'; } catch {}
    foldTools(collapsed);
    let visit=null,shopTab='buy',balance=world.playerMoney,wakeUntil=0;
    function syncRoom() {
      const inside=!!home.walker;
      root.classList.toggle('indoors',inside);
      table.refresh();
      const place=get('.town-place');
      place.title=inside?'出门返回小镇':'打开小镇地图';
      place.setAttribute('aria-label',place.title);
      scene.setAttribute('aria-label',inside?home.door.name+'，点击地面移动，点击桌子互动，点击门垫出门':'溪木镇，使用方向键或 WASD 移动，点击地图自动寻路');
      resetInput();
      visit=null;noticeUntil=0;wakeUntil=0;dirty=true;
    }
    function enterHome() {
      if(paused || home.walker || walker.walking || !home.near()) return;
      walker.stop();life.cancelTrack();
      if(home.near()===map.commandDoor) {
        visit=null;resetInput();life.persist();command.show();return;
      }
      home.enter();syncRoom();life.persist();
    }
    leaveHome=()=>{
      if(!home.walker) return false;
      if(life.circle) table.finish();
      home.leave();syncRoom();life.persist();
      return true;
    };
    function sleep() {
      if(paused || !home.byBed() || performance.now()<wakeUntil) return;
      resetInput();
      home.walker.stop();
      minutes=(Math.floor(minutes/1440)+1)*1440+7*60;
      world.minutes=minutes;
      world.weather=map.weatherAt(world);
      wakeUntil=performance.now()+1500;
      if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        scene.animate([{opacity:0},{opacity:1}],{duration:900,easing:'ease-out'});
      }
      life.wakeUp();
      dirty=true;
    }
    syncRoom();
    refreshIdentity();
    if(!data.towns?.length) life.persist();
    function resize() {
      width=scene.clientWidth; height=scene.clientHeight;
      if(life.circle) table.resize();
      const dpr = Math.min(2,window.devicePixelRatio || 1);
      scene.width=Math.round(width*dpr); scene.height=Math.round(height*dpr);
      scale=Math.max(width/art.floor.width,height/art.floor.height,
        Math.min(3.5,Math.max(1.5,Math.min(width/480,height/320))) * zoom);
      dirty=true;
    }
    const observer=new ResizeObserver(resize);
    observer.observe(scene);
    function controls() {
      Object.assign(world,{speed,paused,zoom});
      button('pause').innerHTML=paused?play:pause;
      const label=paused?'继续游戏':'暂停游戏';
      button('pause').title=label;
      button('pause').setAttribute('aria-label',label);
      button('speed').textContent=speed+'×';
      button('speed').setAttribute('aria-label','时间流速 '+speed+' 倍，点击切换');
      button('out').disabled=zoom<=.75;
      button('in').disabled=zoom>=2;
      dirty=true;
    }
    function location() {
      if(home.walker) return home.door.name;
      const {x,y}=walker.position;
      let nearest='镇间小径', dist=5;
      for (const p of map.places) {
        const d=Math.hypot(x-p.x,y-p.y);
        if (d<dist) { dist=d; nearest=p.name; }
      }
      if (Math.hypot(x-29,y-21)<5.8) nearest='喷泉广场';
      if (map.tile(Math.round(x),Math.round(y))==='bridge') nearest=y<28?'东木桥':'南木桥';
      return nearest;
    }
    // 小镇与室内都以小人的落脚点定位，使用画布显示尺寸，不受设备像素比影响。
    function placeInteraction({x,y,scale}) {
      const w=status.offsetWidth,h=status.offsetHeight,margin=8;
      const gap=11*scale+6;
      let left=x+gap, top=y-24*scale-h*.7;
      if(left+w>width-margin) {
        left=x-gap-w;
        if(left<margin) {
          left=x-w/2;
          top=y-36*scale-h-margin;
        }
      }
      left=Math.max(margin,Math.min(width-w-margin,left));
      const safeTop=hudBottom(left+w);
      if(top<safeTop && left<x+gap && left+w>x-gap) top=y+6*scale+margin;
      top=Math.min(height-h-margin,Math.max(safeTop,top));
      if(stick.offsetWidth && left<stick.offsetLeft+stick.offsetWidth+12 && top+h>stick.offsetTop-12) {
        const above=stick.offsetTop-12-h;
        if(above<safeTop) left=Math.min(width-w-margin,stick.offsetLeft+stick.offsetWidth+12);
        else top=above;
      }
      if(home.walker) {
        const leave=button('leave');
        if(left+w>leave.offsetLeft-margin) top=Math.min(top,leave.offsetTop-h-margin);
      }
      status.style.setProperty('--near-x',Math.round(left)+'px');
      status.style.setProperty('--near-y',Math.round(top)+'px');
    }
    const partyCard=get('.town-party');
    let lastParty;
    function updateInvite() {
      const party=world.gathering;
      partyCard.hidden=!party||!!home.walker||paused;
      if(partyCard.hidden) return;
      if(party!==lastParty||partyCard.dataset.joined!==String(party.joined)) {
        lastParty=party;
        partyCard.dataset.joined=String(party.joined);
        const title=gameTitle(party.place);
        partyCard.querySelector('strong').textContent=life.name(party.ids[0])+' 邀你玩'+title;
        partyCard.querySelector('span').textContent=party.line;
        const deadline=[Math.floor(party.until/60)%24,party.until%60].map(n=>String(n).padStart(2,'0')).join(':');
        partyCard.querySelector('small').textContent=party.place+' · 5 人等你 · '+deadline+' 前';
        partyCard.title=party.line+'\n同行居民：'+party.ids.map(life.name).join('、');
        button('party-join').textContent=party.joined?'带路':'赴约';
        button('party-pass').textContent=party.joined?'取消':'婉拒';
      }
    }
    function roomAction() {
      if(!home.walker) return '';
      const name=home.door.name;
      if(life.routine.ready()) return 'visit';
      if(name==='琥珀酒馆') return 'tavern';
      if(name==='我的小屋') return home.byBed()?'sleep':'';
      if(name===data.townShop.name) return 'enter';
      if(gameTitle(name)) return 'game';
      return map.services[name]&&!world.stamps?.includes(Math.floor(minutes/1440)+'-'+name)?'service':'';
    }
    function useRoom() {
      if(paused) return;
      switch(roomAction()) {
        case 'tavern': table.show('guests');break;
        case 'visit': bulletin.visit();break;
        case 'sleep': sleep();break;
        case 'enter': shop.show(shopTab);break;
        case 'game': games.show();break;
        case 'service': bulletin.service();break;
        default: if(home.door.name!=='我的小屋') context.flash('今天已经体验过了，明天再来吧');
      }
    }
    function updateHud(anchor) {
      bulletin.update();
      updateInvite();
      if(balance!==world.playerMoney) {balance=world.playerMoney;refreshIdentity();}
      const m=Math.floor(minutes);
      const time = n=>String(n).padStart(2,'0');
      const set=(selector,value)=>{
        const el=get(selector);
        if(el.textContent!==value) el.textContent=value;
      };
      const rainy=map.isRain(world.weather);
      get('.town-time i').classList.toggle('raining',rainy);
      set('.town-time i',rainy?world.weather:m%1440>=360&&m%1440<1080?'☀':'☾');
      set('.town-time span','第 '+(Math.floor(m/1440)+1)+' 天');
      set('.town-time strong',time(Math.floor(m/60)%24)+':'+time(m%60));
      set('.town-place span',location());
      const count=life.tasks.active.length;
      get('.town-task-count').hidden=!count;
      set('.town-task-count',String(count));
      const now=performance.now(),blocked=noticeUntil>now, waking=now<wakeUntil;
      const event=bulletin.onSite();
      const walking=activeWalker().walking;
      const nearby=!paused&&!blocked&&!waking&&!walking&&(home.walker ? roomAction() :
        home.near()?'home':bulletin.catNear()?'cat':farm.near()?'field':fishing.spot()?'fish':event?'festival':'');
      status.hidden=!(paused || blocked || walking || nearby || waking);
      status.disabled=waking&&!paused;
      status.classList.toggle('nearby',!!nearby);
      if(status.hidden) return;
      if(status.dataset.town!==(nearby||'stop')) status.dataset.town=nearby||'stop';
      if (paused) set('.town-status',walking?'已规划路线 · 继续':'已暂停 · 点击继续');
      else if(waking) set('.town-status','早安 · 第 '+(Math.floor(m/1440)+1)+' 天 07:00');
      else if (blocked) set('.town-status','这里无法通行');
      else if(nearby==='visit') set('.town-status','一起坐坐');
      else if(nearby==='tavern') set('.town-status','邀请入座');
      else if(nearby==='cat') set('.town-status','查看小猫');
      else if(nearby==='festival') set('.town-status','参加'+event.title);
      else if(nearby==='game') set('.town-status','玩'+gameTitle(home.door.name));
      else if(nearby==='service') set('.town-status',map.services[home.door.name][0]);
      else if(nearby==='home') set('.town-status','进入'+home.near().name);
      else set('.town-status',({home:'进入我的小屋',sleep:'休息至次日 07:00',enter:'进入商店',field:'管理农田',fish:'钓鱼'})[nearby]||'自动行走中 · 停止');
      if(nearby) placeInteraction(anchor);
    }
    function object(context,o) {
      const sprite=art.sprite(o);
      context.drawImage(sprite,coord(o.x)-64,coord(o.y)-88);
    }
    function overview() {
      const overview=get('.town-guide canvas').getContext('2d');
      overview.drawImage(art.floor,0,0);
      farm.paint(overview);
      bulletin.paint(overview,coord,clock);
      for(const o of map.objects) object(overview,o);
      bulletin.paintCat(overview,coord,clock);
      for(const a of life.members.values()) {
        const {x,y}=a.walker.position;
        overview.fillStyle='#162b32';overview.fillRect(coord(x)-10,coord(y)-10,20,20);
        overview.fillStyle='#ffdf78';overview.fillRect(coord(x)-7,coord(y)-7,14,14);
      }
      for(const [r,c] of [[17,'white'],[12,'#de4530']]) {
        overview.beginPath();
        overview.arc(coord(walker.position.x),coord(walker.position.y),r,0,2*Math.PI);
        overview.fillStyle=c;
        overview.fill();
      }
      dialog.showModal();
      resetInput();
    }
    const tags=new Map(), usedBubbles=[];
    const actorsLayer=get('.town-actors');
    function drawBubble(entry,speech,x,head,feet) {
      const {bubble}=entry;
      bubble.hidden=!speech;
      if(!speech) return;
      const page=speech.pages[0];
      if(entry.page!==page || entry.viewWidth!==width) {
        entry.page=page;entry.viewWidth=width;
        bubble.classList.toggle('solo',speech.solo);
        bubble.textContent=page.body;
        entry.w=bubble.offsetWidth;entry.h=bubble.offsetHeight;
      }
      const {w,h}=entry;
      // 优先在头顶显示。靠近边缘时移动气泡并让尖角始终指向说话者。
      const margin=8;
      const leftAt=left=>Math.round(Math.max(margin,Math.min(width-w-margin,left)));
      const above=head-h-34, below=feet+10, topLimit=hudBottom(x+w/2);
      const rows=above>=topLimit?[above,below]:[below,above];
      const candidates=[x-w/2,x-w+18,x-18].map(leftAt);
      let best, min=Infinity;
      for(const y of rows) for(const left of candidates) {
        const top=Math.round(Math.max(margin,Math.min(height-h-margin,y)));
        const right=left+w,bottom=top+h;
        let cost=top<topLimit?1:0;
        for(const other of usedBubbles) {
          const overlapX=Math.min(right,other.right)-Math.max(left,other.left)+5;
          const overlapY=Math.min(bottom,other.bottom)-Math.max(top,other.top)+8;
          if(overlapX>0&&overlapY>0) cost+=overlapX*overlapY;
        }
        if(cost<min) {min=cost;best={left,top,right,bottom,below:y===below};}
      }
      usedBubbles.push(best);
      bubble.classList.toggle('below',best.below);
      bubble.style.setProperty('--tip',Math.round(Math.max(15,Math.min(w-15,x-best.left)))+'px');
      bubble.style.transform='translate('+best.left+'px,'+best.top+'px)';
      const fade=speech.pages.length===1?(page.seconds-speech.elapsed)/.42:1;
      bubble.style.opacity=String(Math.min(1,fade,speech.elapsed/.14));
    }
    function actorLabel(a,seat) {
      let entry=tags.get(a);
      if(!entry) {
        const tag=document.createElement('button');
        tag.type='button';
        tag.addEventListener('click',()=>{if(!life.circle)panel.meet(a);});
        const bubble=document.createElement('div');
        bubble.className='town-bubble';
        bubble.hidden=true;
        bubble.setAttribute('role','status');
        bubble.setAttribute('aria-label',a.role.name);
        actorsLayer.append(tag,bubble);
        entry={tag,bubble};
        tags.set(a,entry);
      }
      const {tag,bubble}=entry;
      const {x,y}=a.walker.position;
      const left=seat?seat.x:(coord(x)-cx)*scale,top=seat?seat.y-29*seat.scale:(coord(y)-cy-(map.isRain(world.weather)?41:29))*scale;
      const feet=seat?seat.y+5*seat.scale:(coord(y)-cy+5)*scale;
      const outside=left<0||left>width||feet<0||top>height;
      tag.hidden=outside||top<35;
      if(outside) {bubble.hidden=true;return;}
      const job=life.jobFor(a.id);
      const label=(a.pending?'… ':a.r.invitation||life.atTable(a.id)?'✉ ':'')+a.role.name+(job?(job.kind==='plant'?' · 种植':' · 钓鱼'):'');
      if(tag.textContent!==label) tag.textContent=label;
      tag.style.transform='translate('+Math.round(left)+'px,'+Math.round(top)+'px) translate(-50%,-100%)';
      drawBubble(entry,a.speech,left,top,feet);
    }
    function draw() {
      const present=life.circle?life.circle.ids.map(life.actor).filter(life.together):[...life.members.values()].filter(life.together);
      for(const [a,{tag,bubble}] of tags) {
        if(life.members.get(a.id)!==a){tag.remove();bubble.remove();tags.delete(a);}
        else if(!life.together(a)||life.circle&&!life.seated(a.id)||home.walker&&present.length>5) {tag.hidden=true;bubble.hidden=true;}
      }
      if(home.walker) {
        usedBubbles.length=0;
        present.sort((a,b)=>Number(life.routine.reserved(b))-Number(life.routine.reserved(a)));
        table.refresh();
        const plate=life.circle?.dish&&shop.plate(life.circle.dish);
        updateHud(home.draw(ctx,width,height,clock,present,actorLabel,life.circle,plate));
        return;
      }
      const p=walker.position, x=coord(p.x), y=coord(p.y);
      const w=width/scale,h=height/scale;
      cx=Math.min(art.floor.width-w, Math.max(0,x-w/2));
      cy=Math.min(art.floor.height-h, Math.max(0,y-h*.57));
      ctx.setTransform(scene.width/w,0,0,scene.height/h,0,0);
      ctx.imageSmoothingEnabled=false;
      ctx.translate(-cx,-cy);
      ctx.drawImage(art.floor,0,0);
      if(cy<160) farm.paint(ctx);
      bulletin.paint(ctx,coord,clock);
      const step=Math.floor(clock*5);
      for(const [a,b] of art.ripples) {
        ctx.fillStyle='#c1f5ec';
        ctx.fillRect(a+(step+b)%5,b,4,1);
      }
      const rainy=map.isRain(world.weather),heavy=world.weather==='大雨';
      if(rainy) art.splashes(ctx,cx,cy,w,h,clock,heavy);
      for (const point of walker.path) {
        ctx.fillStyle='#826440'; ctx.fillRect(coord(point.x)-2,coord(point.y)-2,5,5);
        ctx.fillStyle='#fff7b0'; ctx.fillRect(coord(point.x)-1,coord(point.y)-1,3,3);
      }
      const visible=map.objects.filter(o=>coord(o.x)>cx-64 && coord(o.x)<cx+w+64 && coord(o.y)>cy-24 && coord(o.y)<cy+h+88);
      usedBubbles.length=0;
      const people=[...present,life.hero].sort((a,b)=>a.walker.position.y-b.walker.position.y);
      let i=0;
      function drawUntil(row) {
        while(i<people.length && people[i].walker.position.y<row) {
          const a=people[i++],pos=a.walker.position;
          if(a!==life.hero) actorLabel(a);
          const action=a.walker.walking?'move':a.speech?'talk':'rest';
          ctx.save();ctx.translate(Math.round(coord(pos.x)),Math.round(coord(pos.y)));
          window.townPixels.draw(ctx,art,a.look,action,action==='talk'?'down':a.walker.facing,clock);
          if(rainy) art.umbrella(ctx,a.id);
          ctx.restore();
        }
      }
      for(const o of visible) {
        drawUntil(o.y);
        const dx=coord(o.x)-x,dy=coord(o.y)-y;
        if(dy>0 && ((o.type==='tree'&&dy<55&&Math.abs(dx)<22) ||
          (o.type==='house'&&dy<88&&Math.abs(dx)<61) ||
          (o.type==='lamp'&&dy<40&&Math.abs(dx)<11))) ctx.globalAlpha=.45;
        object(ctx,o);
        ctx.globalAlpha=1;
        if(o.type==='fountain') {
          const fx=coord(o.x), fy=coord(o.y);
          for(let i=-1;i<=1;i+=2) {
            for(let a=0;a<16;a++) {
              ctx.fillStyle=(a+step)%4===0?'#edfff7':'#87e5e9';
              ctx.fillRect(fx+i*a,fy-23-Math.round(a*(11-a)*.24),2,2);
              if(a<10) ctx.fillRect(fx+i*10,fy-19+a*2,2,2);
            }
          }
        }
      }
      drawUntil(Infinity);
      bulletin.paintCat(ctx,coord,clock);
      const hour=(minutes/60)%24;
      const night=Math.min(1,Math.max(0,Math.abs(hour-12)-5)/2);
      if(night) {
        ctx.fillStyle='rgba(26,28,78,'+(night*.56)+')';
        ctx.fillRect(cx,cy,w,h);
        for(const o of visible) if(o.type==='lamp'||o.type==='house') {
          for(const offset of o.type==='lamp'?[0]:[-33,33]) {
            const a=coord(o.x)+offset,b=coord(o.y)-(offset?21:25);
            const glow=ctx.createRadialGradient(a,b,1,a,b,28);
            glow.addColorStop(0,'rgba(255,210,96,'+night*.88+')');
            glow.addColorStop(1,'#ffc95a00');
            ctx.fillStyle=glow;ctx.fillRect(a-28,b-28,56,56);
          }
        }
      }
      if(rainy) art.rain(ctx,cx,cy,w,h,clock,heavy);
      ctx.fillStyle='#503831';
      const top=Math.round(y)-(rainy?48:35)+Math.round(Math.sin(clock*3));
      for(let i=0;i<=5;i++) ctx.fillRect(Math.round(x)-5+i,top+i,11-2*i,1);
      ctx.fillStyle='#ffe277';
      for(let i=0;i<=3;i++) ctx.fillRect(Math.round(x)-3+i,top+i+1,7-2*i,1);
      for(const {o,el} of labels) {
        const a=(coord(o.x)-cx)*scale,b=(coord(o.y)-cy-84)*scale;
        el.hidden=a<48||a>width-48||b<96||b>height-42||Math.hypot(a-width/2,b-height*.57)<68;
        if(!el.hidden) el.style.transform='translate('+Math.round(a)+'px,'+Math.round(b)+'px) translate(-50%,-100%)';
      }
      updateHud({x:(Math.round(x)-cx)*scale,y:(Math.round(y)-cy)*scale,scale});
    }
    function arrive() {
      const target=visit;
      visit=null;
      if(!target?.near()) return;
      if(target===home) enterHome();
      else if(target===shop) shop.show(shopTab);
      else if(target===games) {life.cancelTrack();games.show();}
      else farm.show();
    }
    function navigate(point,tab='buy') {
      life.cancelTrack();
      if(map.tile(point.x,point.y)==='crops') point=map.farmGate;
      shopTab=tab;
      const house=map.objects.find(o=>o.type==='house' && Math.abs(o.x-point.x)<=3 && point.y>=o.y-5 && point.y<=o.y);
      if (house) point={x:house.x,y:house.y+1};
      const door=map.doors.find(p=>p.x===point.x&&p.y===point.y);
      visit=door?(door.name===data.townShop.name&&tab!=='buy'?shop:
        world.gathering?.joined&&world.gathering.place===door.name?games:home):point===map.farmGate?farm:null;
      if(!walker.walking&&visit?.near()&&(visit!==home||home.near()===door)) {arrive();return;}
      noticeUntil=walker.navigate(point)?0:performance.now()+1300;
      if(noticeUntil) visit=null;
      dirty=true;
    }
    function clickMap(event,overview) {
      if(life.circle) return;
      const rect=event.currentTarget.getBoundingClientRect();
      const a=(event.clientX-rect.left)/rect.width,b=(event.clientY-rect.top)/rect.height;
      if(home.walker) {
        const result=home.click(a*width,b*height);
        if(result==='cook') {table.show('cook');return;}
        if(result==='service') {useRoom();return;}
        if(result?.r) {panel.meet(result);return;}
        if(result==='leave') {leaveHome();return;}
        noticeUntil=result==='blocked'?performance.now()+1000:0;
        dirty=true;
        return;
      }
      if(overview) closeMap();
      if(!overview) {
        const x=cx+a*width/scale,y=cy+b*height/scale;
        const cat=map.stray(world);
        if(cat&&Math.abs(coord(cat.x)-x)<12&&Math.abs(coord(cat.y)-y-8)<16) {
          if(bulletin.catNear()) bulletin.show();else navigate(cat);
          return;
        }
        const resident=[...life.members.values()].find(r=>!r.r.inside&&Math.abs(coord(r.walker.position.x)-x)<12 &&
          y>=coord(r.walker.position.y)-27 && y<=coord(r.walker.position.y)+6);
        if(resident) {panel.meet(resident);return;}
      }
      navigate({x:Math.floor((overview?a*art.floor.width:cx+a*width/scale)/tile),
                y:Math.floor((overview?b*art.floor.height:cy+b*height/scale)/tile)});
    }
    function releaseStick() {
      const previous=contact;
      contact=null;axisX=axisY=0;
      stick.firstElementChild.style.transform='';
      if(previous && !previous.touch && stick.hasPointerCapture?.(previous.id)) {
        stick.releasePointerCapture(previous.id);
      }
    }
    function resetInput() {
      keys.clear();
      releaseStick();
      last=undefined;
    }
    function togglePause() {
      paused=!paused;
      resetInput(); controls();
      life.persist();
    }
    function changeZoom(delta) {
      if(home.walker) return;
      zoom=Math.max(.75,Math.min(2,zoom+delta));
      resize(); controls();
    }
    on(root,'click',event=>{
      const item=event.target.closest('button');
      if(!item) return;
      if(item.dataset.place!==undefined) {
        closeMap(); navigate(map.places[Number(item.dataset.place)]); return;
      }
      switch(item.dataset.town) {
        case 'party-join': {
          const room=map.gameHouses.find(h=>h.door.name===world.gathering?.place);
          if(!room||paused||home.walker) break;
          resetInput();
          life.answerGame(true);
          navigate(room.door);
          break;
        }
        case 'party-pass':
          if(world.gathering?.joined&&visit===games) {visit=null;walker.stop();}
          life.answerGame(false);
          dirty=true;
          break;
        case 'fold':
          foldTools(!shortcuts.hidden);
          try { localStorage.setItem(toolsKey,shortcuts.hidden?'1':'0'); } catch {}
          break;
        case 'invite':case 'people':case 'tasks':case 'log':case 'world':panel.show(item.dataset.town);break;
        case 'pause': togglePause(); break;
        case 'speed': speed=speeds[(speeds.indexOf(speed)+1)%speeds.length]; controls(); break;
        case 'in': changeZoom(.25); break;
        case 'out': changeZoom(-.25); break;
        case 'map': if(!leaveHome()) overview(); break;
        case 'cat': case 'festival': case 'today': bulletin.show();break;
        case 'tavern': case 'visit': case 'service': useRoom();break;
        case 'home': enterHome(); break;
        case 'leave': leaveHome(); break;
        case 'sleep': sleep(); break;
        case 'backpack': shop.showBackpack(); break;
        case 'commissions': farm.showTasks(); break;
        case 'field': farm.show(); break;
        case 'game': if(!paused) games.show(); break;
        case 'fish': fishing.show(); break;
        case 'enter': shop.show('buy'); break;
        case 'close': closeMap(); break;
        case 'stop':
          if(paused) togglePause();
          else {life.cancelTrack();visit=null;activeWalker().stop();noticeUntil=0;}
          break;
      }
    });
    on(scene,'click',e=>clickMap(e,false));
    on(get('.town-guide canvas'),'click',e=>clickMap(e,true));
    on(scene,'wheel',e=>{e.preventDefault(); changeZoom(e.deltaY>0?-.25:.25);});
    on(window,'blur',resetInput);
    on(window,'orientationchange',resetInput);
    on(document,'visibilitychange',()=>{resetInput();if(document.hidden) life.persist();});
    on(window,'pagehide',life.persist);
    on(window,'keydown',e=>{
      if (dialog.open || document.querySelector('dialog[open]') || e.altKey || e.ctrlKey || e.metaKey) return;
      if(life.circle) {if(e.code==='Escape') table.close();return;}
      if (e.code==='Escape') { if(!leaveHome()) {life.cancelTrack();visit=null;walker.stop();} return; }
      if (e.code==='KeyE' && (home.walker || home.near())) {
        if(!e.repeat) {if(home.walker) useRoom();else enterHome();}
        return;
      }
      if(e.code==='KeyE'&&!paused&&!e.repeat&&(bulletin.catNear()||bulletin.onSite())) {bulletin.show();return;}
      if (e.code==='KeyF' && !home.walker && !paused && !e.repeat) {fishing.show();return;}
      if (e.code==='KeyE' && shop.near()) {shop.show('buy');return;}
      if (e.code==='KeyE' && farm.near()) {farm.show();return;}
      if (e.code==='KeyE' && !paused && games.near()) {games.show();return;}
      if(!['KeyA','KeyS','KeyD','KeyW','ArrowDown','ArrowUp','ArrowLeft','ArrowRight'].includes(e.code)) return;
      e.preventDefault(); if(!paused) keys.add(e.code);
    });
    on(window,'keyup',e=>keys.delete(e.code));
    function steer(point) {
      const r=stick.getBoundingClientRect();
      const a=point.clientX-r.left-r.width/2,b=point.clientY-r.top-r.height/2;
      const length=Math.hypot(a,b), reach=r.width*.29;
      const f=Math.min(1,reach/(length||1));
      const dead=length<7;
      axisX=dead?0:Math.round(a/length);
      axisY=dead?0:Math.round(b/length);
      stick.firstElementChild.style.transform=dead?'':'translate('+a*f+'px,'+b*f+'px)';
    }
    function startStick(id,touch,point) {
      contact={id,touch};
      life.cancelTrack();visit=null;noticeUntil=0;activeWalker().stop();
      steer(point);
    }
    // WebView 的触摸序列会持续发往最初按下的元素，拖出圆盘也能跟踪同一根手指。
    const directTouch='ontouchstart' in window || window.desk?.pluginPlatform==='android';
    if(directTouch) {
      const findContact=list=>contact?.touch && Array.from(list).find(t=>t.identifier===contact.id);
      on(stick,'touchstart',e=>{
        e.preventDefault();
        if(paused || findContact(e.touches)) return;
        const point=e.changedTouches[0];
        if(point) startStick(point.identifier,true,point);
      },{passive:false});
      on(stick,'touchmove',e=>{
        e.preventDefault();
        const point=findContact(e.changedTouches);
        if(point) steer(point);
      },{passive:false});
      for(const type of ['touchend','touchcancel']) on(stick,type,e=>{
        if(contact?.touch && !findContact(e.touches)) releaseStick();
      });
    }
    on(stick,'contextmenu',e=>e.preventDefault());
    // 鼠标、触控笔及仅支持 PointerEvent 的环境。捕获失败时仍可在窗口内跟踪。
    const ownsPointer=e=>contact && !contact.touch && contact.id===e.pointerId;
    on(stick,'pointerdown',e=>{
      if(paused || contact || (directTouch && e.pointerType==='touch') || e.button!==0) return;
      e.preventDefault();
      startStick(e.pointerId,false,e);
      try {stick.setPointerCapture(e.pointerId);} catch { /* 窗口监听继续工作 */ }
    });
    on(window,'pointermove',e=>{if(ownsPointer(e)) steer(e);});
    const endPointer=e=>{if(ownsPointer(e)) releaseStick();};
    on(window,'pointerup',endPointer);
    on(window,'pointercancel',endPointer);
    on(stick,'lostpointercapture',endPointer);
    const held=(a,b)=>Number(keys.has(a)||keys.has(b));
    function tick(now) {
      frame=requestAnimationFrame(tick);
      if (dialog.open || command.open || table.open || bulletin.open || (shop.open&&!shop.live) || fishing.open || farm.open || games.open || document.hidden || !width || !height) { last=undefined; return; }
      panel.tick();
      if(panel.open){last=undefined;return;}
      const dt=last===undefined?0:Math.min(.1,(now-last)/1000);
      if(!dirty && (paused || dt<1/30-.001)) return;
      last=now;
      if(!paused && now>=wakeUntil) {
        clock+=dt;
        minutes+=dt*speed;
        world.minutes=minutes;
        world.weather=map.weatherAt(world);
        const dx=axisX || held('KeyD','ArrowRight')-held('KeyA','ArrowLeft');
        const dy=axisY || held('KeyS','ArrowDown')-held('KeyW','ArrowUp');
        if(dx||dy) {life.cancelTrack();noticeUntil=0;visit=null;}
        if(!life.circle) activeWalker().advance(dt,dx,dy);
        if(home.walker) home.update();
        life.tick(dt);
        if(visit && !walker.walking) arrive();
      }
      if(shop.live) shop.tick();
      draw(); dirty=false;
    }
    controls(); resize(); frame=requestAnimationFrame(tick);
    return ()=>{
      cancelAnimationFrame(frame);
      releaseStick();
      fishing.dispose();
      command.dispose();command=null;
      games.dispose(); games=null;bulletin=null;table=null;
      life.endCircle();
      life.close();
      controller.abort(); observer.disconnect(); walker.stop(); dialog=null;panel=null;shop=null;fishing=null;farm=null;leaveHome=null;
    };
  }
  return { render, mount, closeMap };
})();
