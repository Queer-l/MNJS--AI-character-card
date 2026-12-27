// 木屋与书屋共用座位坐标。房间按原始像素绘制，小人沿用居民的精灵图。
window.createTownGames = function (context) {
  'use strict';
  const {root, life, art, escape:esc, data, call, on, resetInput}=context;
  const dlg=root.querySelector('.town-games');
  const get=selector=>dlg.querySelector(selector);
  const near=()=>window.townMap.gameAt(life.hero.walker.position);
  const gathering=()=>life.world.gathering?.place===house.door.name?life.world.gathering:null;
  const mission=()=>life.tasks.active.find(t=>t.action==='game'&&t.place===house.door.name);
  const seats=[[120,183],[50,173],[50,70],[120,62],[190,70],[190,173]];
  const sprite=id=>`<canvas data-actor="${esc(id)}" width="36" height="36" aria-hidden="true"></canvas>`;
  let house, wolf, game, lobby, invited, busy=false, target=0, draft='', mode='local';
  let loop, timer, serial=0, line=-1;

  function furnish(canvas) {
    const c=canvas.getContext('2d');
    const ink='#372638', wood='#99503a', honey='#df9451', gold='#ffda81', dark='#613336';
    const felt=wolf?'#553561':'#215654', trim=wolf?'#a06581':'#4e9580';
    const night=wolf && (lobby || game.phase==='night');
    function box(x,y,w,h,color) { c.fillStyle=color; c.fillRect(x,y,w,h); }
    function frame(x,y,w,h,edge,face) {
      box(x,y,w,h,edge); box(x+2,y+2,w-4,h-4,face);
    }
    function oval(x,y,w,h,color) {
      for(let i=-h;i<=h;i++) {
        const r=Math.round(Math.sqrt(1-i*i/(h*h))*w);
        box(x-r,y+i,r*2+1,1,color);
      }
    }
    function glow(x,y,r) {
      const gradient=c.createRadialGradient(x,y,1,x,y,r);
      gradient.addColorStop(0,'#fff29499');gradient.addColorStop(1,'#ffad3100');
      box(x-r,y-r,r*2,r*2,gradient);
    }
    box(0,0,240,216,ink);
    for(let y=0;y<216;y+=9) {
      for(let x=-(y%4)*14;x<240;x+=56) {
        box(x,y,55,8,y<45?dark:['#ac6045','#95513e','#a85b42','#b36948'][(y+x)&3]);
        box(x+1,y,53,1,y<45?wood:'#cb8050');
        box(x+3,y+4,1,1,dark); box(x+20,y+5,16,1,'#60253140');
      }
    }
    frame(0,40,240,8,ink,wood); box(0,42,240,1,honey);
    // 窗外的月色、山影和钟楼的挂钟。
    frame(84,-4,72,43,ink,honey);
    frame(88,-2,64,38,dark,night?'#343667':'#70bdd3');
    if(night) {
      for(let x=92;x<150;x+=7) box(x,(x*11)%17+2,1,1,'#fffcd5');
      oval(134,11,7,7,'#ffefac'); oval(131,8,6,6,'#343667');
    } else {
      box(92,10,18,3,'#fff3cc'); box(99,8,6,2,'#fff3cc'); box(128,15,22,3,'#fff3cc');
    }
    for(let x=90;x<150;x+=5) {
      const h=x%13+7;
      for(let j=0;j<h;j++) {
        const d=Math.floor(j/3);
        box(x-d,34-h+j,d*2+1,1,night?'#1e2445':'#326867');
      }
    }
    box(118,0,4,35,dark);box(88,20,64,2,dark);frame(81,35,78,6,ink,honey);
    if(!wolf) {
      oval(120,17,15,15,ink);oval(120,17,13,13,honey);oval(120,17,11,11,'#ffedbb');
      for(const [x,y] of [[119,7],[119,25],[110,16],[128,16]]) box(x,y,2,2,dark);
      box(119,10,2,9,ink);for(let i=0;i<6;i++) box(120+i,17+i,2,2,ink);
    }
    for(const x of [5,185]) {
      if(wolf) {
        // 松林木屋挂着绣有爪印的燕尾旗。
        box(x+2,3,46,4,ink);box(x+3,4,44,2,honey);
        for(let i=0;i<34;i++) {
          const h=36-Math.floor(Math.min(i,33-i)/2);
          box(x+8+i,4,1,h,ink);
          if(i>0&&i<33) box(x+8+i,5,1,h-3,i===2||i===31?gold:felt);
        }
        for(const [dx,y] of [[17,18],[22,13],[28,13],[33,18]]) oval(x+dx,y,2,3,gold);
        oval(x+25,22,5,4,gold);oval(x+21,24,3,2,gold);oval(x+29,24,3,2,gold);
        continue;
      }
      frame(x,0,50,49,ink,wood);
      for(const y of [3,23]) {
        frame(x+3,y,44,20,dark,ink);
        for(let i=0;i<7;i++) {
          const h=10+(i*x+y)%6;
          box(x+5+i*6,y+18-h,5,h,[felt,'#af4e42','#50867b','#ba7944','#49507b'][(x+y+i)%5]);
          box(x+6+i*6,y+20-h,3,1,gold);
        }
        box(x+2,y+20,46,1,honey);
      }
    }
    for(const x of [69,171]) {
      box(x-1,0,3,14,ink);frame(x-7,12,15,19,ink,'#d17138');
      box(x-4,16,9,11,gold); box(x-2,18,5,7,'#fff6c9'); box(x-4,31,9,2,honey);
    }
    frame(20,58,200,145,ink,felt); frame(24,62,192,137,trim,felt);
    frame(28,66,184,129,gold,felt);
    for(let x=35;x<210;x+=10) for(const y of [72,188]) {
      box(x-2,y,5,1,trim);box(x,y-2,1,5,trim);
    }
    for(const [x,y] of seats) {
      frame(x-13,y-15,26,22,ink,wood); frame(x-11,y-13,22,13,honey,dark);
      frame(x-14,y-1,28,9,ink,honey);
    }
    oval(120,125,98,42,ink); oval(120,123,96,41,dark);
    oval(120,118,98,42,ink); oval(120,118,96,40,honey);
    oval(120,118,94,38,wood); oval(120,118,89,35,ink);
    oval(120,118,87,33,trim); oval(120,118,85,31,felt);
    for(const x of [96,110,124,138]) {
      frame(x,110,11,16,ink,'#ffdf96');box(x+3,113,5,10,trim);
    }
    if(night) box(0,0,240,216,'#231c5759');
    for(const x of [69,171]) glow(x,21,34);
    for(const x of [39,201]) {
      oval(x,122,6,3,ink);box(x-4,120,9,2,honey);box(x-2,111,5,9,'#ffedc2');
      oval(x,107,2,4,'#ff973c');box(x,106,1,4,'#fffaaa');glow(x,107,21);
    }
  }
  const btn=(action,title,css='',disabled=false)=>`<button type="button" data-game="${action}" class="${css}" ${disabled?'disabled':''}>${title}</button>`;
  const phase=()=>game.runoff?.length?'平票加投':({night:'夜晚',speak:'发言',vote:'投票',end:'揭晓'})[game.phase];
  const rules=()=>wolf?'2 狼人、1 预言家、1 守卫、2 平民。狼人达到在场人数的一半即获胜，全部出局则好人胜。平票无人出局，第十轮投票后仍未分胜负则平局。':
    '5 位平民拿到同一个词，1 位卧底拿到另一个词。每人用一句话描述自己的词，不能直接说出原词。投出卧底则平民获胜，卧底留到最后三人即获胜。';
  function scene() {
    const ids=['player',...(lobby?[...invited]:game.players.slice(1).map(p=>p.cardId))];
    return `<div class="tg-room">
      <canvas class="tg-floor" width="240" height="216" aria-hidden="true"></canvas>
      ${seats.map(([x,y],i)=>{
        const id=ids[i], p=lobby?null:game.players[i], n=i+1;
        const name=i===0?'你':id?life.name(id):'空位';
        const active=lobby?i>0 && id:game.targets.includes(n);
        const tag=active?'button':'div';
        const attrs=active?(lobby?`data-game="invite" data-id="${esc(id)}"`:
          `data-game="target" aria-pressed="${target===n}"`):'';
        const info=p && [!p.alive?'出局':'',p.job].filter(Boolean).join(' · ');
        return `<${tag} class="tg-seat ${p&&!p.alive?'tg-out':''}" data-seat="${n}" ${attrs}
          style="left:${x/2.4}%;top:${y/2.16}%" title="${active&&lobby?'取消邀请 · ':''}${esc(id?life.name(id):name)}">
          ${id?sprite(id):'<i>＋</i>'}<span>${n} · ${esc(name)}</span>${info?`<small>${esc(info)}</small>`:''}
        </${tag}>`;
      }).join('')}
      <div class="tg-bubble" aria-live="polite"></div>
    </div>`;
  }
  function animate() {
    clearInterval(loop);
    const actors=Array.from(dlg.querySelectorAll('[data-actor]'),canvas=>({
      ctx:canvas.getContext('2d'),look:life.actor(canvas.dataset.actor).look,seat:canvas.closest('[data-seat]')
    }));
    const draw=()=>{
      if(!dlg.open || document.hidden) return;
      for(const {ctx,look,seat} of actors) {
        if(!seat && ctx.canvas.dataset.ready) continue;
        const talking=seat?.classList.contains('tg-talking');
        ctx.save();ctx.clearRect(0,0,36,36);ctx.translate(18,28);
        window.townPixels.draw(ctx,art,look,talking?'talk':'rest','down',performance.now()/1000);
        ctx.restore();
        if(!seat && (!look.img || look.img.complete)) ctx.canvas.dataset.ready='1';
      }
    };
    draw();loop=setInterval(draw,150);
  }
  function bubble(index, auto=false) {
    clearTimeout(timer);
    line=index;
    const entry=!lobby && game.log[index];
    const who=entry?.speaker;
    const el=get('.tg-bubble');
    dlg.querySelectorAll('[data-seat]').forEach(s=>s.classList.toggle('tg-talking',Number(s.dataset.seat)===who));
    const heading=who?who+' 号 · '+game.players[who-1].name:entry?.privateNote?'仅你可见':house.title;
    const message=lobby?(invited.size===5?'都到齐了，开局吧！':'还差 '+(5-invited.size)+' 位居民入座'):
      entry?.text || (wolf?'天黑了，请闭眼。':'拿好你的词，别说漏了！');
    el.className='tg-bubble'+(who?(who>=3 && who<=5?' tg-up':' tg-down'):'');
    if(who) el.style.setProperty('--speaker-x',({1:50,2:7,3:7,4:50,5:93,6:93})[who]+'%');
    const more=entry && index+1<game.log.length;
    el.innerHTML=`<b>${esc(heading)}</b><span>${esc(message)}</span>${more?'<button data-game="next" aria-label="下一句" title="下一句">▶</button>':''}`;
    if(more) el.dataset.game='next';
    else delete el.dataset.game;
    if(!lobby) {
      get('.tg-current')?.classList.remove('tg-current');
      const item=get('[data-line="'+index+'"]');
      if(item) {
        item.classList.add('tg-current');
        const list=get('.tg-log');
        list.scrollTop=item.offsetTop+item.offsetHeight-list.clientHeight;
      }
      if(auto && more) timer=setTimeout(()=>bubble(index+1,true),Math.min(8500,1500+message.length*85));
    }
  }
  function choices() {
    const count=life.members.size;
    const online=[...invited].some(id=>data.profiles.some(p=>p.id===(life.actor(id).role.profileId||data.activeId)));
    if(!online) mode='local';
    const party=gathering();
    const task=mission();
    return `${task?`<div class="tg-host"><strong>主线 · ${esc(task.objective)}</strong><span>新开一局即可完成，继续旧对局不计入。</span></div>`:''}
      ${party?`<div class="tg-host"><strong>${esc(life.name(party.ids[0]))} 发起的邀约</strong><span>${esc(party.line)}</span></div>`:''}
      <div class="tg-row"><strong>邀请居民 · ${invited.size}/5</strong>${btn('random','随机邀请','',count<5)}</div>
      ${count<5?`<p>镇上还差 ${5-count} 位居民。出门后点顶部的「邀请」，让新居民入住再来吧。</p>`:''}
      <div class="tg-roster">${[...life.members.values()].map(a=>{
        const selected=invited.has(a.id);
        return `<button data-game="invite" data-id="${esc(a.id)}" title="${esc(a.role.name)}" aria-pressed="${selected}"
          ${!selected&&invited.size===5?'disabled':''}>${sprite(a.id)}<span>${esc(a.role.name)}</span><b>${selected?'✓':'＋'}</b></button>`;
      }).join('')||'<div class="tg-empty">还没有居民入住</div>'}</div>
      <select aria-label="发言模式" ${online?'':'disabled'}>
        <option value="local">离线对局 · 本地发言与投票</option>
        ${(wolf?[['economy','AI 经济模式 · 分组发言'],['immersive','AI 沉浸模式 · 独立行动']]:[['ai','AI 发言与投票']])
          .map(([v,t])=>`<option value="${v}" ${v===mode?'selected':''}>${t}</option>`).join('')}
      </select>
      <small class="tg-note">${mode==='local'?'仅限当前世界居民。每次行动后自动保存，参局居民离开世界后本局结束。'+(!online&&invited.size===5?'启用全局或居民的 AI 配置后可选 AI 模式。':''):
        '使用角色或全局模型，发送部分设定、公开记录'+(mode==='economy'?'和发言意向。':'及自己的私密信息。')+'模型不可用时由本机接替。'}</small>
      ${game?'<small>开始新局会替换本屋的上一局记录。</small>':''}
      ${btn('start',game?'开始新局':'开始游戏','tg-main',invited.size!==5)}`;
  }
  function history() {
    let last=0;
    return `<div class="tg-log" aria-label="对局记录">${game.log.map((entry,i)=>{
      const round=entry.day||entry.round;
      const title=last===round?'':`<div>第 ${round} 轮</div>`;
      last=round;
      const speaker=entry.speaker?entry.speaker+' 号 · '+game.players[entry.speaker-1].name:entry.privateNote?'仅你可见':'主持人';
      return title+`<button data-game="line" data-line="${i}" class="${entry.privateNote?'tg-private':''}"><b>${esc(speaker)}</b> ${esc(entry.text)}</button>`;
    }).join('')||`<p>${rules()}</p>`}</div>`;
  }
  function controls() {
    const {players,targets,winner,phase,runoff}=game;
    const me=players[0];
    if(winner) {
      const spy=players.find(p=>p.job==='卧底');
      const result=winner==='平局'?'十轮结束 · 平局':winner+'获胜';
      return `<strong>${result}</strong>${history()}
        <p>${wolf?'所有身份已揭晓。':`卧底是 ${spy.number} 号 · ${esc(spy.name)}<br>平民词「${esc(players.find(p=>p.job==='平民').word)}」 · 卧底词「${esc(spy.word)}」`}</p>
        ${btn('new','再来一局','tg-main')}`;
    }
    const speak=phase==='speak', night=phase==='night';
    const hints={狼人:'点选一人作为狼队目标',预言家:'点选一人查验阵营',守卫:'点选守护对象，可自守，不能连守',平民:'今晚无需行动，等待天亮'};
    const hint=!me.alive?'你已出局，可以继续观战':night?hints[me.job]:
      speak?(wolf?'可点选一名你怀疑的居民':'请描述你的词，不能直接说出原词'):
      !targets.length?'你在平票名单中，等待其他人加投':runoff?.length?'点选平票者加投':'点选座位投票'+(wolf?'，也可弃票':'');
    const action=night?'进入白天':speak?(me.alive?'发言':'听取发言'):!targets.length?'查看投票':wolf&&!target?'弃票':'确认投票';
    return `<div class="tg-secret">${wolf?'你的身份':'你的词语'}<strong>${esc(me.job||me.word)}</strong>
        <small>${game.model?game.mode==='economy'?'AI 经济':game.mode==='immersive'?'AI 沉浸':'AI 对局':'离线'}</small></div>
      ${history()}
      ${game.fallback?'<small>部分模型回复不可用，已由本机补齐。</small>':''}
      <div class="tg-hint">${hint}</div>
      ${speak && me.alive?`<textarea rows="2" aria-label="你的发言" maxlength="${wolf?500:100}" placeholder="${wolf?'说说你的判断，或留空跳过…':'用一句话提供线索…'}">${esc(draft)}</textarea>`:''}
      <div class="tg-row">
        ${targets.length?`<select aria-label="选择目标">
          <option value="0">${night?'选择目标':speak?'暂不指认':wolf?'弃票':'选择投票对象'}</option>
          ${targets.map(n=>`<option value="${n}" ${target===n?'selected':''}>${n} · ${esc(players[n-1].name)}</option>`).join('')}
        </select>`:''}
        ${btn('play',action,'tg-main',targets.length && !target && (night||!wolf) || !wolf && speak && me.alive && !draft.trim())}
      </div>`;
  }
  function render(first) {
    const scroll=get('.tg-roster')?.scrollTop||0;
    dlg.innerHTML=`<div class="tg-head">
      <div><small>${house.door.name}</small><strong>${house.title}</strong></div>
      <b>${lobby?'六人局':'第 '+(game.day||game.round)+' 轮 · '+phase()}</b>
      ${game?btn(lobby?'resume':'new',lobby?'返回对局':'重新组局'):''}
      <button data-game="close" aria-label="出门">×</button>
    </div>
    <div class="tg-body">${scene()}
      <div class="tg-panel">${!lobby&&game?.taskCompleted?'<div class="tg-host" role="status">已入座 · 主线任务完成</div>':''}
        ${lobby?choices():controls()}<div role="alert"></div></div>
    </div>
    <details><summary>玩法说明</summary>${rules()} 点击记录可回看发言。小屋和应用广场分别保存进度。</details>`;
    furnish(get('.tg-floor'));
    if(lobby) get('.tg-roster').scrollTop=scroll;
    bubble(lobby?-1:first??game.log.length-1,first!==undefined);
    animate();
  }
  // 关闭小屋后，上一轮的异步响应不能覆盖新打开的房间。
  async function request(action,...args) {
    const version=serial;
    const first=action==='play'?game.log.length:undefined;
    const api='town'+house.type;
    busy=true;
    clearTimeout(timer);
    get('[role=alert]').textContent=action==='load'?'正在入座…':action==='start'?'正在发牌…':'等待其他人行动…';
    if(action==='play') {
      get('.tg-bubble').className='tg-bubble tg-waiting';
      get('.tg-bubble').innerHTML='<b>'+phase()+'</b><span>等待其他人行动…</span>';
      get('.tg-talking')?.classList.remove('tg-talking');
    }
    dlg.querySelectorAll('button:not([data-game=close]),select,textarea').forEach(el=>el.disabled=true);
    try {
      if(action==='load') await life.save();
      if(!dlg.open || version!==serial) return;
      const result=await call(api,life.world.id,action,...args);
      if(!dlg.open || version!==serial) return;
      game=result; draft=''; target=0;
      const party=action==='load'&&gathering();
      lobby=!game||!!party||action==='load'&&!!mission();
      if(party) invited=new Set(party.ids);
      else if(game) invited=new Set(game.players.slice(1).map(p=>p.cardId));
      if(action==='start') life.gameStarted(house,[...invited]);
      render(first);
    } catch(e) {
      if(!dlg.open || version!==serial) return;
      if(action!=='load') render();
      get('[role=alert]').textContent=e.message;
    } finally { if(version===serial) busy=false; }
  }
  function show() {
    const room=near();
    if(!room || dlg.open) return;
    house=room;wolf=house.type==='Werewolf';
    resetInput();life.hero.walker.stop();
    game=null;invited=new Set();mode='local';serial++;
    dlg.dataset.kind=house.type;
    dlg.setAttribute('aria-label',house.door.name+' · '+house.title);
    dlg.innerHTML='<div class="tg-head"><div role="alert"></div>'+btn('close','出门')+'</div>';
    dlg.showModal();
    request('load');
  }
  function dispose() {
    serial++;busy=false;
    clearInterval(loop);clearTimeout(timer);
  }
  function close() {
    if(!dlg.open) return false;
    dispose();dlg.close();resetInput();
    return true;
  }
  on(dlg,'cancel',e=>{e.preventDefault();close();});
  on(dlg,'scroll',e=>{
    if(e.target.matches?.('.tg-bubble span')) clearTimeout(timer);
  },{capture:true});
  on(dlg,'input',e=>{
    if(e.target.tagName!=='TEXTAREA') return;
    draft=e.target.value;
    if(!wolf) get('[data-game=play]').disabled=!draft.trim();
  });
  function selectTarget(number) {
    target=number;
    get('select').value=String(number);
    for(const seat of dlg.querySelectorAll('[data-game=target]')) {
      seat.setAttribute('aria-pressed',String(Number(seat.dataset.seat)===target));
    }
    const play=get('[data-game=play]');
    play.disabled=!target && (game.phase==='night'||!wolf);
    if(game.phase==='vote') play.textContent=wolf&&!target?'弃票':'确认投票';
  }
  on(dlg,'change',e=>{
    if(e.target.tagName!=='SELECT') return;
    if(lobby) {mode=e.target.value;render();}
    else selectTarget(Number(e.target.value));
  });
  on(dlg,'click',e=>{
    const item=e.target.closest('[data-game]');
    if(!item || item.disabled) return;
    const {game:action,id,seat}=item.dataset;
    if(action==='close') return close();
    if(busy) return;
    switch(action) {
      case 'new': lobby=true;render();break;
      case 'resume': lobby=false;render();break;
      case 'line': bubble(Number(item.dataset.line));break;
      case 'next': bubble(line+1,true);break;
      case 'invite':
        if(invited.has(id)) invited.delete(id);
        else if(life.members.has(id) && invited.size<5) invited.add(id);
        render();break;
      case 'random': {
        const pool=[...life.members.keys()];
        invited.clear();
        while(invited.size<5 && pool.length) invited.add(pool.splice(Math.floor(Math.random()*pool.length),1)[0]);
        render();break;
      }
      case 'start': request('start',[...invited],mode!=='local',game?.token??null,mode==='immersive'?mode:'economy');break;
      case 'target': selectTarget(target===Number(seat)?0:Number(seat));break;
      case 'play': request('play',game.token,target,draft);break;
    }
  });
  return {near,show,close,dispose,get open(){return dlg.open;}};
};

