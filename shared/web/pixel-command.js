window.createPixelCommand=function(context) {
  'use strict';
  const {root,data,art,on,escape:esc,resetInput,call,life}=context;
  const {gear,tactics,economy,teamSize,sideSwapRound,createMatch,step,alive,damage,accuracy,interval,sight,situation}=window.pixelMatch;
  const dlg=root.querySelector('.pc-game');
  const get=s=>dlg.querySelector(s);
  const money=n=>'$'+n.toLocaleString('en-US');
  const modelName=()=>life.profile()?.model||'未配置模型';
  const price=(g,side)=>g.name+' · '+g[side];
  const choice=(key,v)=>'aria-pressed="'+(key===v)+'"';
  const icon='<i class="pc-target" aria-hidden="true"></i>';
  const exit='<button data-pc="exit" aria-label="离开战术小屋" title="离开战术小屋">×</button>';
  const guideButton='<button class="pc-guide-btn" data-pc="guide">枪械图鉴</button>';
  const guide=document.createElement('dialog');
  guide.className='pc-guide';
  guide.setAttribute('aria-label','枪械图鉴');
  const percent=n=>Number((n*100).toFixed(1))+'%';
  // 像素侧影只负责区分武器，性能参数统一取自回合模拟。
  function weaponArt(tier,side) {
    const t=side==='T',accent=t?'#f39b57':'#79cce9';
    const block=(x,y,w,h,fill='#9eb3bc')=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+fill+'"/>';
    let art='';
    if(tier===0) {
      art=block(1,7,10,5,t?'#ac6237':'#597385')+block(8,6,12,3)+block(15,5,14,5,'#667c88')+
        block(28,5,12,4,t?'#c47946':'#557384')+block(40,6,9,2)+block(46,5,4,3)+block(38,3,2,3)+
        block(16,10,4,5)+block(24,10,5,4)+block(t?26:24,14,5,2)+block(15,5,21,1,accent);
      if(!t) art+=block(19,2,9,1)+block(19,3,2,2)+block(26,3,2,2);
    } else if(tier===1) {
      art=block(7,7,11,1)+block(7,7,2,5)+block(17,4,18,6,'#637f8b')+block(18,4,16,1,accent)+
        block(35,6,t?5:9,2)+block(21,10,5,6)+block(19,3,2,1)+block(32,2,2,2);
      if(!t) art+=block(30,10,3,4)+block(26,2,4,2);
    } else {
      const len=tier===2?19:16;
      art=block(15,4,len,4,t?'#bd8c67':'#839ba8')+block(15,4,len,1,accent)+block(16,8,12,1)+
        block(17,9,5,4,'#6a808c')+block(16,13,5,2)+block(22,11,4,1)+block(25,9,1,2)+block(16,3,2,1);
      if(t&&tier===2) art+=block(29,8,3,8)+block(35,5,4,2);
      if(!t&&tier===3) art+=block(31,5,9,3,'#67818d');
    }
    return '<svg viewBox="0 0 52 18" shape-rendering="crispEdges" aria-hidden="true">'+art+'</svg>';
  }
  function showGuide() {
    const classes=['步枪','冲锋枪','强化手枪','初始手枪'];
    const tips=['单发伤害最高，套装含全甲。','开火间隔最短，套装含轻甲。','低预算提升伤害和射速。','无需花费，适合存钱或手枪局。'];
    guide.innerHTML=`<div class="pc-guide-title"><b>枪械图鉴</b><span>8 款武器　/　4 档起装</span>
        <button data-pc="back">返回</button></div>
      <div class="pc-range">
        <label>目标装备<select aria-label="目标装备">${gear.map((g,i)=>`<option value="${i}" ${i===3?'selected':''}>${g.name} · 减伤 ${percent(1-g.armor)}</option>`).join('')}</select></label>
        <label>交火距离　<output></output><input aria-label="交火距离" type="range" min="1" max="${sight}" value="100"></label>
        <div>普通命中率<b></b></div><div>对守点 CT<b></b></div>
      </div>
      <div class="pc-index">${gear.map((g,i)=>`<article>
        <div class="pc-pair">${['T','CT'].map(side=>`<div><small>${side}　${classes[i]}</small>${weaponArt(i,side)}<b>${g[side]}</b></div>`).join('')}</div>
        <div class="pc-spec"><b>${g.name}　<em>${money(g.cost)} / 人</em></b><small>${tips[i]}</small></div>
        <div class="pc-stat"><small>基础伤害</small><b>${g.damage}</b></div>
        <div class="pc-stat"><small>射击间隔 / 秒</small><b>${interval(g,0).toFixed(2)}–${interval(g,1).toFixed(2)}</b></div>
        <div class="pc-stat"><small>实际伤害</small><b data-damage></b></div>
        <div class="pc-stat"><small>击倒 100 HP</small><b data-hits></b></div>
      </article>`).join('')}</div>
      <small class="pc-footnote">同档两把枪的数值相同。切换目标装备查看每发伤害和所需命中数。距离影响命中率，全员视距为 ${sight} 地图像素。下包前，已到达防守位置的 CT 更难命中。射击间隔含随机浮动，实际开火按 ${step} 秒步长结算。</small>`;
    dlg.append(guide);updateGuide();guide.showModal();
  }
  function updateGuide() {
    const target=gear[guide.querySelector('select').value],distance=+guide.querySelector('input').value;
    guide.querySelector('output').textContent=distance+' 地图像素';
    guide.querySelectorAll('.pc-range b').forEach((el,i)=>el.textContent=percent(accuracy(distance,i===1)));
    guide.querySelectorAll('article').forEach((el,i)=>{
      const min=damage(gear[i],target,0),max=damage(gear[i],target,1);
      const lo=Math.ceil(100/max),hi=Math.ceil(100/min);
      el.querySelector('[data-damage]').textContent=min+'–'+max;
      el.querySelector('[data-hits]').textContent=(lo===hi?lo:lo+'–'+hi)+' 发';
    });
  }
  on(guide,'input',updateGuide);
  const pointers=new Map();
  let field,cards,selected,enemy,own,match,view,canvas,frame,last,elapsed,speed;
  let mode='local',first='T',strategy=1,site='A',buy=3,phase='';
  let coach;
  const modes=[
    ['local','离线执行','预设路线 · 不调用模型'],
    ['light','轻度 AI','指挥官统一下令 · 每回合最多 4 次'],
    ['heavy','重度 AI','角色独立决策 · 每人每回合最多 4 次']
  ];
  const available=()=>!!life.profile()&&life.usage()<life.world.limit;
  const modeTitle=()=>mode==='local'?'离线执行 · 本地':(mode==='heavy'?'重度':'轻度')+' · '+modelName();
  function modePicker() {
    const enabled=available();
    if(!enabled) mode='local';
    return `<div class="pc-modes" role="group" aria-label="战术执行模式">
      <div>${modes.map(([value,title,info])=>`<button data-pc="mode" value="${value}" title="${info}"
        ${choice(mode,value)} ${value!=='local'&&!enabled?'disabled':''}>${title}</button>`).join('')}</div>
      <small class="pc-mode-note"></small></div>`;
  }
  function modelStatus(state) {
    const label=get('.pc-model');
    if(!label) return;
    label.textContent=state;
    label.title=state;
  }
  function showMode() {
    const note=get('.pc-mode-note');
    const info=modes.find(([value])=>value===mode)[2];
    const unavailable=life.profile()?'本世界请求已达上限':'请在世界或全局设置中选择模型';
    note.textContent=!available()?unavailable:mode==='local'?info:
      (phase==='lobby'?modelName()+' · ':'')+info+(mode==='heavy'?'，全队最多 20 次':'');
    note.title=note.textContent;
    modelStatus(modeTitle());
  }
  function cancelChannel(channel) {
    if(!channel.token||channel.cancelled) return;
    channel.cancelled=true;
    call('cancelTown',life.world.id,channel.token).catch(()=>{});
  }
  function stopCoach() {
    if(coach) coach.channels.forEach(cancelChannel);
    coach=null;
  }
  function startCoach(r) {
    if(r.mode==='local') return;
    if(!available()) {
      modelStatus((life.profile()?'请求已达上限':'未配置模型')+' · 本地接管');
      return;
    }
    r.modelActive=true;
    const units=r.mode==='heavy'?r.allies:[null];
    coach={round:r,profile:life.profile(),living:r.allies.length,channels:units.map(unit=>({
      unit,actor:unit?unit.i+1:undefined,count:0,next:0,alive:5,token:null
    }))};
    updateCoach();
  }
  function refreshCoach(job) {
    const active=job.channels.filter(c=>!c.unit||alive(c.unit));
    const pending=active.filter(c=>c.token).length;
    const failed=active.filter(c=>c.failure);
    const single=job.round.mode==='light';
    const state=pending?(single?active[0].event+'研判中':pending+' 人研判中'):
      failed.length===active.length&&failed.length?failed[0].failure+' · 本地接管':
      failed.length?failed.length+' 人本地接管':single?(active[0].state||'等待指令'):'独立行动';
    modelStatus(modeTitle()+' · '+state);
  }
  // 轻度只有一个整队通道。重度每人独立计数、超时和接收响应，不等待队友完成。
  async function requestPlan(job,c,event,living) {
    const r=job.round,worldId=life.world.id,sent=r.time;
    const input=situation(r,own,event,c.actor);
    c.event=event;c.alive=living;c.contact=c.unit?c.unit.contact:r.contact;
    c.dropped=input.dropped;c.planted=input.planted;c.hurt=c.unit?.hp<=40;
    c.count++;c.next=sent+3;
    c.token='pixel-'+crypto.randomUUID();
    refreshCoach(job);
    try {
      const reply=await call('pixelTactics',worldId,job.profile.id,c.token,input);
      if(reply?.started) {
        data.townUsage=(data.townUsage||[]).filter(v=>v.time>Date.now()-3600000);
        data.townUsage.push({id:worldId,time:reply.started});
      }
      if(coach!==job||r.result||c.cancelled||(c.unit&&!alive(c.unit))) return;
      if(!reply?.plan) {
        c.failure=reply?.reason||'模型不可用';
      } else if(input.planted!==!!r.bomb||r.time-sent>(event==='开局'?5:8)) {
        c.state='沿用当前战术';
      } else {
        match.applyTactics(reply.plan,event,c.actor);
        c.state='已下令';
      }
    } catch {
      c.failure='模型连接失败';
    } finally {
      c.token=null;
      if(coach===job&&!r.result) {
        if(c.failure&&!c.unit) r.modelActive=false;
        refreshCoach(job);
      }
    }
  }
  function updateCoach() {
    const job=coach;
    if(!job||job.round.result) return;
    const r=job.round,living=r.allies.filter(alive).length;
    if(living!==job.living) {
      job.living=living;
      refreshCoach(job);
    }
    let slots=(life.world.parallel||1)-job.channels.filter(c=>c.token).length;
    const ready=[];
    for(const c of job.channels) {
      if(c.unit&&!alive(c.unit)) {cancelChannel(c);continue;}
      if(!living||r.remaining<3||c.token||c.failure||c.count>=4||r.time<c.next) continue;
      if(!r.bomb&&c.count>=3) continue;
      const contact=c.unit?c.unit.contact:r.contact;
      const event=r.bomb&&!c.planted?'已下包':
        !c.count?(r.time>5?'战况更新':'开局'):
        r.mine==='T'&&r.drop&&!c.dropped?'炸弹掉落':
        c.unit&&c.unit.hp<=40&&!c.hurt?'血量危急':
        living<c.alive?'队友阵亡':contact&&!c.contact?'首次接敌':'';
      if(event) ready.push({c,event});
    }
    // 先让尚未决策的角色获得机会；每次真正发出请求时重新采集个人视野。
    ready.sort((a,b)=>a.c.count-b.c.count);
    for(const {c,event} of ready) {
      if(slots<=0) break;
      slots--;
      requestPlan(job,c,event,living);
    }
  }
  function drawPortrait(canvas,look) {
    const draw=()=>{
      const c=canvas.getContext('2d');
      c.clearRect(0,0,36,36);c.save();c.translate(18,28);
      window.townPixels.draw(c,art,look,'idle','down',0);c.restore();
    };
    draw();
    if(look.img&&!look.img.complete) look.img.addEventListener('load',draw,{once:true});
  }
  function cardCanvas(i) {
    return '<canvas data-card="'+i+'" width="36" height="36" aria-hidden="true"></canvas>';
  }
  function portraits(container) {
    for(const el of get(container).querySelectorAll('[data-card]')) drawPortrait(el,cards[+el.dataset.card].look);
  }
  function opponents() {
    const pool=cards.filter(c=>!selected.includes(c));
    enemy=[];
    while(enemy.length<5) enemy.push(pool.splice(Math.floor(Math.random()*pool.length),1)[0]);
    get('.pc-enemy').innerHTML='<div><b>电脑阵容</b><small>随机抽取 5 人</small></div>'+enemy.map(c=>
      '<div>'+cardCanvas(cards.indexOf(c))+'<strong>'+esc(c.name)+'</strong></div>').join('');
    portraits('.pc-enemy');
  }
  function pick() {
    get('.pc-count').textContent=selected.length+' / 5';
    for(const el of dlg.querySelectorAll('[data-pc="pick"]')) {
      const i=selected.indexOf(cards[+el.value]);
      el.setAttribute('aria-pressed',i>=0);
      el.querySelector('i').textContent=i<0?'+':'0'+(i+1);
    }
    get('[data-pc="start"]').disabled=selected.length!==5;
    opponents();
  }
  function lineup() {
    phase='lobby';
    const picker=modePicker();
    dlg.innerHTML=`<div class="pc-head"><div>${icon}战术小屋 <em>5v5 爆破</em></div>
      <span>沙城驿站　 /　9 局 5 胜</span>${guideButton}${exit}</div>
      <section class="pc-lobby">
      <div class="pc-intro"><b>选择出战角色　<em class="pc-count"></em></b><span>每回合开局下令一次，交战时自动执行。</span></div>
      <div class="pc-cards">${cards.slice(0,Math.max(7,data.roles.length)).map((c,i)=>
        `<button data-pc="pick" value="${i}" title="${esc(c.name)}"><i></i>${cardCanvas(i)}<strong>${esc(c.name)}</strong></button>`).join('')}</div>
      <div class="pc-enemy"></div>
      <div class="pc-options">
        <div><b>开局阵营</b><small>第 ${sideSwapRound} 回合换边</small><div class="pc-side">
        <button data-pc="side" value="T" ${choice(first,'T')}>T 进攻</button>
        <button data-pc="side" value="CT" ${choice(first,'CT')}>CT 防守</button></div></div>
        ${picker}
        <button class="pc-primary" data-pc="start">进入手枪局　›</button>
      </div></section>`;
    showMode();portraits('.pc-cards');
    pick();
  }
  function header(live) {
    const mine=live?match.round.mine:match.side(),t=mine==='T';
    return `<div class="pc-head"><div>${icon}沙城驿站 <em>5v5 爆破</em></div>
      <div class="pc-score"><strong>T ${t?'己方':'对手'}　<b>${(t?match.player:match.cpu).wins}</b></strong>
      <div><b class="pc-clock">${live?'01:00':match.number()===1?'手枪局':'准备阶段'}</b>
      <small>第 ${match.number()} 局 / 9 局 5 胜</small></div>
      <strong><b>${(t?match.cpu:match.player).wins}</b>　${t?'对手':'己方'} CT</strong></div>
      <span class="pc-model" role="status">${esc(modeTitle())}</span>${exit}</div>`;
  }
  const board='<div class="pc-board"><canvas aria-label="沙城驿站战场"></canvas></div>';
  function prepare() {
    phase='prepare';strategy=1;site=Math.random()<.5?'A':'B';
    buy=gear.findIndex(g=>g.cost<=match.player.money);
    view={x:480,y:320,zoom:1,follow:null};
    const side=match.side(),attack=side==='T',pistol=match.number()===1;
    const picker=modePicker();
    dlg.innerHTML=header(false)+`<div class="pc-prep">${board}
      <section class="pc-orders">
        <div class="pc-row"><b>${attack?'T　进攻指挥':'CT　防守指挥'}</b><em>人均 ${money(match.player.money)}</em></div>
        <div class="pc-row">起装策略<small>${pistol?'手枪局锁定':'每人预算'}</small>${guideButton}</div>
        <div class="pc-kits">${gear.map((g,i)=>`<button data-pc="buy" value="${i}" ${choice(i,buy)} ${g.cost>match.player.money?'disabled':''}>
          <b>${g.name}</b><span>${money(g.cost)}</span><b>${g[side]}</b></button>`).join('')}</div>
        <div class="pc-row">指挥策略 ${attack?`<div class="pc-side">${['A','B'].map(v=>`<button data-pc="site" value="${v}" ${choice(site,v)}>${v} 点</button>`).join('')}</div>`:'<small>分区防守</small>'}</div>
        <div class="pc-strats">${tactics[side].map(([name],i)=>`<button data-pc="strategy" value="${i}" ${choice(strategy,i)}>${name}</button>`).join('')}</div>
        <small class="pc-desc"></small>
        ${picker}
        <button class="pc-primary" data-pc="go">下达指令　›</button>
      </section></div>
      <div class="pc-pay"><b>人均回合结算</b><strong>获胜　+$3,400</strong><strong>首败　+$2,000</strong><span>每多连败一局加 $1,000</span>
        <span>保枪返现＝存活人数 ÷ ${teamSize} × 本轮人均起装花费</span>
        <span>每次击杀人均 +${money(economy.killTeamReward/teamSize)}</span>
        <span>进攻方成功下包人均 +${money(economy.plantReward)}，胜负均发放</span></div>`;
    canvas=get('.pc-board canvas');showMode();
    preview();
  }
  function preview() {
    const side=match.side();
    get('.pc-desc').textContent=tactics[side][strategy][1];
    field.paint(canvas,view,own,enemy,{side,strategy,site,kit:gear[buy]});
  }
  function execute() {
    if(!match.begin(buy,strategy,site,mode)) return;
    phase='live';pointers.clear();
    const r=match.round;
    dlg.innerHTML=header(true)+`<div class="pc-live">${board}
      <div class="pc-info"><b></b><span>${esc(price(gear[buy],r.mine))}</span></div>
      <div class="pc-feed" aria-live="polite"></div>
      <div class="pc-tools">
        <button data-pc="zoom" value="1.25" aria-label="放大">＋</button>
        <button data-pc="zoom" value="0.8" aria-label="缩小">−</button>
        <button data-pc="all">全图</button><button data-pc="follow">跟随</button>
        <button data-pc="speed">${speed}×</button>
      </div>
      <div class="pc-team">${own.map((c,i)=>`<button data-pc="focus" value="${i}" title="跟随 ${esc(c.name)}">
        ${cardCanvas(cards.indexOf(c))}<div><strong>${i+1}　${esc(c.name)}</strong><small></small><i></i></div></button>`).join('')}</div></div>`;
    portraits('.pc-team');canvas=get('.pc-board canvas');
    view={x:480,y:320,zoom:defaultZoom(),follow:-1,snap:true};
    startCoach(r);
    elapsed=0;last=undefined;frame=requestAnimationFrame(loop);
  }
  function setText(el,value) {if(el.textContent!==value) el.textContent=value;}
  function loop(now) {
    if(phase!=='live'||!dlg.open) return;
    const dt=last===undefined?0:Math.min(.15,(now-last)/1000);last=now;
    elapsed+=dt*speed;
    const r=match.round;
    while(elapsed>=step&&!r.result) {match.tick();elapsed-=step;}
    updateCoach();
    field.paint(canvas,view,own,enemy,null,r);
    const sec=Math.ceil(r.remaining);
    setText(get('.pc-clock'),(r.bomb?r.site+' 点  ':'')+String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0'));
    get('.pc-clock').classList.toggle('pc-hot',!!r.bomb);
    setText(get('.pc-info b'),r.allies.filter(alive).length+'　VS　'+r.foes.filter(alive).length);
    setText(get('.pc-feed'),r.events.filter(e=>r.time-e.time<3.5).map(e=>e.text).join('\n'));
    for(const el of dlg.querySelectorAll('[data-pc="focus"]')) {
      const u=r.allies[+el.value];
      el.disabled=!alive(u);
      if(el.getAttribute('aria-pressed')!==String(view.follow===u.i)) el.setAttribute('aria-pressed',view.follow===u.i);
      const channel=r.mode==='heavy'?coach?.channels[u.i]:null;
      const task=u===r.carrier?'C4':u===r.recovery?'接包':
        u.mission?.state||(channel?.token?'研判':channel?.failure?'本地':u.mission?.action);
      setText(el.querySelector('small'),!alive(u)?'阵亡':(task?task+' ':'')+u.hp+' HP');
      el.querySelector('i').style.width=u.hp+'%';
    }
    if(r.result) return settle();
    frame=requestAnimationFrame(loop);
  }
  function settle() {
    stopCoach();
    phase='result';pointers.clear();
    const {won,reward,reason,base,survivors,saveBonus,kills,killBonus,plantBonus}=match.round.result,done=match.over();
    const msg=done?(won?'整场胜利':'整场落败'):(won?'回合胜利':'回合落败');
    get('.pc-head').remove();
    for(const el of dlg.querySelectorAll('.pc-live button')) el.disabled=true;
    get('.pc-live').insertAdjacentHTML('beforeend',`<div class="pc-cover"><section class="pc-result">
      <small>沙城驿站　 /　第 ${match.round.number} 回合</small>
      <b>${msg}</b><strong>己方　${match.player.wins}　∶　${match.cpu.wins}　对手</strong>
      <span>${reason}　·　人均 <em>+${money(reward)}</em></span>
      <small>基础 +${money(base)}　·　保枪 ${survivors}/${teamSize} +${money(saveBonus)}<br>击杀 ${kills} 人 +${money(killBonus)}　·　下包 +${money(plantBonus)}</small>
      <small>人均余额 ${money(match.player.money)}${!done&&match.number()===sideSwapRound?'　·　下回合攻守互换':''}</small>
      <button class="pc-primary" data-pc="${done?'again':'next'}">${done?'重新组队':'下一回合'}　›</button>
      <button data-pc="exit">返回小镇</button></section></div>`);
    get('.pc-cover .pc-primary').focus();
  }
  const defaultZoom=()=>Math.max(1.65,Math.min(3.2,canvas.clientHeight/canvas.clientWidth*2.2));
  function zoom(factor,x,y) {
    const scale=view.scale,z=view.zoom;
    view.zoom=Math.max(1,Math.min(6,z*factor));
    if(x!==undefined) {
      view.follow=null;
      const rect=canvas.getBoundingClientRect(),shift=(1-z/view.zoom)/scale;
      view.x+=(x-rect.left-rect.width/2)*shift;view.y+=(y-rect.top-rect.height/2)*shift;
    }
  }
  on(dlg,'wheel',e=>{
    if(phase!=='live'||e.target!==canvas) return;
    e.preventDefault();zoom(e.deltaY>0 ? .85 : 1.18,e.clientX,e.clientY);
  },{passive:false});
  on(dlg,'pointerdown',e=>{
    if(phase!=='live'||e.target!==canvas||pointers.size>=2) return;
    canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  });
  on(dlg,'pointermove',e=>{
    const p=pointers.get(e.pointerId);
    if(!p||phase!=='live'||!view.scale) return;
    const q=[...pointers.values()].find(v=>v!==p),dx=e.clientX-p.x,dy=e.clientY-p.y;
    view.follow=null;
    if(q) {
      const d=Math.hypot(p.x-q.x,p.y-q.y);
      if(d>4) zoom(Math.hypot(e.clientX-q.x,e.clientY-q.y)/d,(p.x+q.x)/2,(p.y+q.y)/2);
    }
    view.x-=dx/view.scale/pointers.size;view.y-=dy/view.scale/pointers.size;
    p.x=e.clientX;p.y=e.clientY;
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture']) on(dlg,event,e=>pointers.delete(e.pointerId));
  on(dlg,'click',e=>{
    const btn=e.target.closest('[data-pc]');
    if(!btn||btn.disabled) return;
    const key=btn.dataset.pc,v=btn.value;
    if(key==='guide') return showGuide();
    if(key==='back') return guide.close();
    if(key==='exit') return close();
    if(key==='mode'&&(phase==='lobby'||phase==='prepare')) {
      mode=v;showMode();
    }
    if(phase==='lobby') {
      if(key==='pick') {
        const i=selected.indexOf(cards[+v]);
        if(i>=0) selected.splice(i,1);
        else if(selected.length<5) selected.push(cards[+v]);
        else return;
        pick();
      }
      if(key==='side') first=v;
      if(key==='start'&&selected.length===5) {
        own=selected.slice();match=createMatch(first);speed=1;prepare();return;
      }
    } else if(phase==='prepare') {
      if(key==='buy') buy=+v;
      if(key==='strategy') strategy=+v;
      if(key==='site') site=v;
      if(key==='go') return execute();
      preview();
    } else if(phase==='live') {
      if(key==='speed') {speed=speed===4?1:speed*2;btn.textContent=speed+'×';}
      if(key==='zoom') zoom(+v);
      if(key==='all') {view.zoom=1;view.follow=null;}
      if(key==='follow'||key==='focus') {
        view.follow=key==='follow'?-1:+v;view.zoom=Math.max(view.zoom,defaultZoom());view.snap=true;
      }
    } else if(phase==='result') {
      if(key==='next'&&!match.over()) prepare();
      if(key==='again') lineup();
    }
    if(['mode','side','buy','strategy','site'].includes(key)) {
      for(const el of dlg.querySelectorAll('[data-pc="'+key+'"]')) el.setAttribute('aria-pressed',el===btn);
    }
  });
  const observer=new ResizeObserver(()=>{if(phase==='prepare') preview();});
  on(dlg,'cancel',e=>{if(e.target===dlg){e.preventDefault();close();}});
  function show() {
    if(dlg.open) return;
    field??=window.createPixelField(art);
    const pool=data.roles.slice();
    for(const [name,pixel] of [['青林旅人','forest'],['紫藤旅人','lilac'],['蓝湖旅人','lake'],['落日旅人','sunset'],
      ['阿棠','forest'],['小满','lilac'],['陆遥','lake'],['初夏','sunset'],['林川','forest'],['小禾','lilac']]) {
      if(pool.length>=10) break;
      pool.push({name,pixel});
    }
    cards=pool.map(c=>({id:c.id,name:c.name,look:window.townPixels.appearance(c)}));
    selected=cards.slice(0,5);
    lineup();dlg.showModal();observer.observe(dlg);
  }
  function close() {
    if(guide.open) {guide.close();return true;}
    if(!dlg.open) return false;
    stopCoach();
    phase='';cancelAnimationFrame(frame);pointers.clear();observer.disconnect();
    dlg.close();dlg.replaceChildren();resetInput();
    match=own=enemy=selected=cards=canvas=null;
    return true;
  }
  return {show,close,get open(){return dlg.open;},dispose(){if(guide.open) guide.close();close();}};
};
