// 每次进入世界都创建独立的行走器、事件队列与请求队列。存档中只保留可序列化的状态。
window.createTownLife = function (context,world,player) {
  'use strict';
  const {data,call,flash,render}=context;
  const map=window.townMap;
  world.farm??=structuredClone(data.townShop.emptyFarm);
  const members=new Map(), queue=[], running=new Set();
  const persona=data.personas?.find(p=>p.id===(world.personaId||data.activePersonaId))||{name:'旅行者'};
  const hero={id:'player',role:persona,walker:player,look:window.townPixels.appearance(persona)};
  const actor=id=>id==='player'?hero:members.get(id);
  const name=id=>actor(id)?.role.name||'已离开的居民';
  const time=()=>Math.floor(world.minutes);
  const distance=(a,b)=>Math.hypot(a.walker.position.x-b.walker.position.x,a.walker.position.y-b.walker.position.y);
  const place=name=>map.places.find(p=>p.name===name);
  const now=()=>Date.now();
  let open=true, lastSave=now(), version=0, focus='', serial=0, suspended=false;
  let tasks={active:[],done:[],ready:false}, tracking=null, checking=false,plotNotice='';
  let lastStop=player.cell, selectedTask='';
  const onTask=id=>tracking?.actor===id;
  let farmBusy=false, retryFarm=0;
  const jobFor=id=>world.farm.jobs.find(j=>j.state==='working'&&j.worker===id);
  const atTable=id=>!!world.gathering?.ids.includes(id);
  const idleResidents=()=>[...members.values()].filter(a=>!onTask(a.id)&&!atTable(a.id)&&!a.pending&&!a.speech&&!a.meeting&&focus!==a.id&&
    !a.walker.walking&&!a.r.destination&&!a.r.invitation&&!a.r.plan.length&&a.r.wait<=time()&&!jobFor(a.id)).map(a=>a.id);
  const usage=()=> (data.townUsage||[]).filter(v=>v.id===world.id&&v.time>now()-3600000).length;
  const profile=()=>data.profiles.find(p=>p.id===(world.profileId||data.activeId));
  function attach(r) {
    const role=data.roles.find(c=>c.id===r.id);
    if(!role) return;
    r.mood??=65;
    r.socialNeed??=45;
    r.needsAt??=time();
    const a={id:r.id,r,role,walker:map.createWalker(r),look:window.townPixels.appearance(role),
      next:now()+2000+members.size*1200,localAt:0, lastMeet:0};
    if(r.destination) {
      a.walker.navigate(r.destination);
      if(!a.walker.walking) r.destination=null;
    }
    members.set(r.id,a);
  }
  world.residents.forEach(attach);
  function snapshot() {
    world.player={...player.cell};
    world.residents=[...members.values()].map(a=>Object.assign(a.r,a.walker.cell));
    return structuredClone(world);
  }
  function updateTasks(board) {
    if(!board||!open) return;
    const finished=board.done.at(-1);
    if(finished && tasks.nextDay && JSON.stringify(finished)!==JSON.stringify(tasks.done.at(-1))) {
      flash('任务完成 · '+finished.objective);
    } else {
      const added=board.active.find(t=>!tasks.active.some(old=>old.key===t.key));
      if(added) flash('新任务 · '+added.objective);
    }
    if(selectedTask&&!board.active.some(t=>t.key===selectedTask)) cancelTrack();
    if(JSON.stringify(tasks)!==JSON.stringify(board)) { tasks=board; version++; }
  }
  function save(event) {
    if(!open) return Promise.resolve();
    const copy=snapshot();
    data.towns=[copy,...(data.towns||[]).filter(w=>w.id!==world.id)];
    lastSave=now();
    return call('saveTown',copy,event).then(updateTasks);
  }
  function persist(event) {save(event?.key?event:undefined).catch(e=>flash('世界保存失败，'+e.message));}
  let checkedPlotDay=0;
  // 自动更新只在周期到期或配置变化后请求。玩家可在任务面板提前开启下一期。
  function checkPlot(manual=false) {
    if(!world.plot||world.mode!=='auto'||!members.size||document.hidden||(!manual&&world.paused)||checking) return;
    const day=Math.floor(time()/1440)+1;
    if(!manual&&checkedPlotDay&&(checkedPlotDay===day||day<tasks.nextDay)) return;
    if(running.size>=world.parallel) {
      if(manual) throw new Error('居民正在思考，请稍后再更新。');
      return;
    }
    checkedPlotDay=day;
    return requestPlot(manual);
  }
  async function requestPlot(manual) {
    checking=true;plotNotice='';version++;
    const task={epoch:serial};
    running.add(task);
    const current=()=>open&&serial===task.epoch;
    try {
      await save();
      if(!current()) return;
      if(!manual&&tasks.ready) return;
      if(!profile()||usage()>=world.limit) {
        plotNotice=!profile()?'请在世界设置中选择可用模型。':'已达到本世界每小时请求上限，请稍后更新。';
        return;
      }
      const result=await call('townPlot',world.id,manual?'manual':'auto');
      if(!current()) return;
      if(result.requestedAt) {
        data.townUsage=(data.townUsage||[]).filter(v=>v.time>now()-3600000);
        data.townUsage.push({id:world.id,time:result.requestedAt});
      }
      if(result.tasks) {
        updateTasks(result.tasks);
        if(manual) plotNotice='剧情已更新，完成记录已保留。';
      } else if(result.failed||manual) {
        plotNotice=result.changed?'任务进度已变化，本次未替换剧情。请重新更新。':'剧情更新失败，原进度已保留，可稍后重试。';
      }
    } catch {
      if(current()) plotNotice='主线暂时无法更新，原进度已保留。';
    } finally {
      checking=false;version++;running.delete(task);
      if(current()) {
        if(!manual&&plotNotice) flash(plotNotice);
        pump();
      }
    }
  }
  function applyInventory({inventory,playerMoney=world.playerMoney,tasks:board}) {
    updateTasks(board);
    world.inventory=inventory;
    world.playerMoney=playerMoney;
    const cached=data.towns.find(w=>w.id===world.id);
    if(cached) Object.assign(cached,{inventory,playerMoney});
  }
  async function farmAction(op,args={}) {
    if(farmBusy) throw new Error('正在结算上次农场操作，请稍候');
    farmBusy=true;
    try {
      await save();
      if(!open) return;
      const result=await call('townFarm',world.id,op,{...args,idle:idleResidents()});
      applyInventory(result);
      world.farm=result.farm;
      const cached=data.towns.find(w=>w.id===world.id);
      if(cached) cached.farm=structuredClone(result.farm);
      if(open) {
        for(const message of result.notices) note(message);
        if(result.notices.length) {
          persist();
          if(op==='work') flash(result.notices.join(' '));
        }
        version++;
      }
      return result.message;
    } finally {farmBusy=false;}
  }
  function syncJobs() {
    if(farmBusy || !world.farm.jobs.length || now()<retryFarm) return;
    const needsWork=world.farm.jobs.some(j=>j.state==='working'&&
      (!members.has(j.worker)||time()>=j.start+1440*(j.done+1)));
    if(!needsWork&&!(world.farm.jobs.some(j=>j.state==='pending')&&idleResidents().length)) return;
    farmAction('work').catch(e=>{retryFarm=now()+5000;flash('委托结算失败，'+e.message);});
  }
  const stopJobs=()=>{
    serial++;
    queue.length=0;
    if(running.size) call('cancelTown',world.id).catch(()=>{});
    for(const a of members.values()) a.pending=false;
  };
  function close(doSave=true) {
    if(!open) return;
    stopJobs();
    if(doSave) persist();
    open=false;
  }
  async function switchTo(w,remove=false) {
    if(suspended || !open || !w) return;
    suspended=true;
    try {
      stopJobs();
      if(!remove) await save();
      if(!open) return;
      await call('saveTown',w);
      if(remove) await call('deleteTown',world.id);
      if(!open) return;
      data.towns=[w,...data.towns.filter(t=>t.id!==w.id&&(!remove||t.id!==world.id))];
      close(false);
      render();
    } finally {suspended=false;}
  }
  function note(line) {
    world.events.push({at:time(),line,kind:'notice'});
    world.events=world.events.slice(-120);
    version++;
  }
  function freeNear(cell,except) {
    const used=[hero,...members.values()].filter(a=>a!==except).map(a=>a.r?.destination||a.walker.cell);
    for(let radius=1;radius<=12;radius++) for(let y=-radius;y<=radius;y++) for(let x=-radius;x<=radius;x++) {
      if(Math.max(Math.abs(x),Math.abs(y))!==radius) continue;
      const p={x:cell.x+x,y:cell.y+y};
      if(map.clear(p.x,p.y)&&!used.some(u=>u.x===p.x&&u.y===p.y)&&map.route(cell,p)) return p;
    }
    return map.spawn;
  }
  function invite(ids) {
    for(const id of ids) {
      if(members.has(id)) continue;
      const role=data.roles.find(c=>c.id===id);
      if(!role) continue;
      const r={id,...freeNear(player.cell),home:['河畔民居','松林木屋','风谷农舍'][members.size%3],
        plan:[],memory:[],history:[],bonds:[],wait:time()+4};
      attach(r);
      note(role.name+' 入住了'+world.name+'。');
    }
    persist();
  }
  function remove(id) {
    const a=members.get(id);
    if(!a) return;
    if(atTable(id)) disband('有居民离开，小屋邀约已取消。');
    if(a.pending) call('cancelTown',world.id,id).catch(()=>{});
    members.delete(id);
    checkedPlotDay=0;
    for(const other of members.values()){
      other.r.bonds=other.r.bonds.filter(b=>b.id!==id);
      other.r.plan=other.r.plan.filter(s=>s.target!==id);
    }
    note(a.role.name+' 已离开小镇。');
    persist();
  }
  function bond(a,id) {
    let b=a.r.bonds.find(v=>v.id===id);
    if(!b){b={id,score:0,conflict:false};a.r.bonds.push(b);}
    return b;
  }
  function remember(a,line) {
    if(!line||!a?.r) return;
    a.r.memory.push(line);
    a.r.memory=a.r.memory.slice(-24);
  }
  const clamp=value=>Math.min(100,Math.max(0,value));
  function feel(r,mood,need) {
    r.mood=clamp(r.mood+mood);
    r.socialNeed=clamp(r.socialNeed+need);
  }
  // 每 15 个游戏分钟结算一次，和帧率、现实时间无关。
  function updateNeeds(r) {
    const steps=Math.floor((time()-r.needsAt)/15);
    if(steps<=0) return;
    for(let i=0;i<Math.min(steps,96);i++) {
      r.socialNeed=clamp(r.socialNeed+4);
      const baseline=r.socialNeed>=85?38:65;
      r.mood+=Math.sign(baseline-r.mood);
    }
    r.needsAt+=steps*15;
    version++;
  }
  let gifting=false;
  async function give(a,itemId) {
    if(gifting || farmBusy || a?.pending) throw new Error('正在处理其他互动，请稍后再送');
    if(!a || members.get(a.id)!==a || distance(hero,a)>6 || world.room) throw new Error('请先走到居民身边');
    gifting=true;
    try {
      await save();
      if(!open) return;
      const result=await call('giftTown',world.id,a.id,itemId,giftTask(a,itemId)?.key);
      applyInventory(result);
      bond(a,'player').score=result.score;
      feel(a.r,8,-10);
      remember(a,result.memory);
      a.r.history=[...a.r.history,result.entry].slice(-48);
      world.events=[...world.events,result.entry].slice(-120);
      version++;
      const cached=data.towns.find(w=>w.id===world.id);
      if(cached) Object.assign(cached,snapshot());
      return (result.completed?'任务完成 · ':'')+a.role.name+(result.gain?' 的好感 +'+result.gain+'，当前 '+result.score:' 收下了礼物，好感已满');
    } finally {gifting=false;}
  }
  // 只显示公开台词。按标点分页，长句不挤占姓名牌，也不截断原始对话。
  function speak(a,line,solo=false) {
    if(!a.r || !line) return;
    const spoken=line.replace(/（[^（）]*）|\([^()]*\)|\*[^*\n]+\*/g,'').replace(/\s+/g,' ').trim();
    if(!spoken) return;
    const chars=Array.from(spoken), pages=[];
    while(chars.length) {
      let end=Math.min(36,chars.length);
      if(end<chars.length) {
        for(let i=end-1;i>=15;i--) {
          if(/[。！？…，、；.!?,]/.test(chars[i])) {end=i+1;break;}
        }
      }
      const body=chars.splice(0,end).join('').trim();
      if(body) pages.push({body,seconds:Math.max(3,1.5+Array.from(body).length*.14)});
    }
    a.speech={pages,solo,elapsed:0};
    if(!solo) return;
    const event={at:time(),from:a.id,to:'',speaker:a.role.name,line:spoken,kind:'mutter'};
    a.r.history.push(event);a.r.history=a.r.history.slice(-48);
    world.events.push(event);world.events=world.events.slice(-120);
    version++;
  }
  function advanceSpeech(a,dt) {
    const s=a.speech;
    if(!s) return;
    s.elapsed+=dt;
    if(s.elapsed>=s.pages[0].seconds) {
      s.pages.shift();s.elapsed=0;
      if(!s.pages.length) a.speech=null;
    }
  }
  function record(a,b,s) {
    const e={at:time(),from:a.id,to:b.id,speaker:a.role.name,line:s.line,kind:s.action,place:s.place||''};
    for(const person of [a,b]) {
      if(!person.r) continue;
      person.r.history.push(e);
      person.r.history=person.r.history.slice(-48);
      const other=person===a?b:a;
      const rel=bond(person,other.id);
      if(s.action==='argue') rel.conflict=true;
      if(s.action==='reconcile') rel.conflict=false;
      const change={argue:-12,reconcile:8,accept:5,decline:0,invite:2,talk:1}[s.action]??0;
      rel.score=Math.max(-100,Math.min(100,rel.score+change));
      const [mood,need]={argue:[-18,6],reconcile:[12,-12],accept:[6,-14],decline:[person===b?-3:0,0],
        invite:[2,-4],talk:[3,-9]}[s.action]||[0,0];
      feel(person.r,mood,need);
      if(['invite','accept','argue','reconcile'].includes(s.action)) remember(person,e.speaker+' 对 '+name(e.to)+' 说：“'+e.line.slice(0,112)+'”');
    }
    speak(a,s.line);
    world.events.push(e);world.events=world.events.slice(-120);
    version++;
    return e;
  }
  function move(a,p) {
    if(!p) return;
    const occupied=[hero,...members.values()].some(n=>{
      const goal=n.r?.destination||n.walker.cell;
      return n!==a && goal.x===p.x && goal.y===p.y;
    });
    const dest=occupied?freeNear(p,a):{x:p.x,y:p.y};
    a.r.destination=a.walker.navigate(dest)&&a.walker.walking?dest:null;
  }
  function pauseActor(a) {
    if(!a?.r) return;
    a.walker.stop();a.r.destination=null;
    a.r.wait=time()+6;
  }
  function nearGoal(walker,goal,radius=2) {
    return Math.hypot(walker.position.x-goal.x,walker.position.y-goal.y)<=radius;
  }
  function cancelTrack() {
    tracking=null;selectedTask='';
  }
  function localTask(action,a,item) {
    const matches=tasks.active.filter(t=>t.action===action&&nearGoal(player,place(t.place))&&
      (!item||t.item===item)&&
      (!a||t.actor===a.id&&nearGoal(a.walker,place(t.place),4)));
    return matches.find(t=>t.key===selectedTask)||matches[0];
  }
  const talkTask=a=>localTask('talk',a);
  const giftTask=(a,item)=>localTask('gift',a,item);
  function trackTask(key) {
    const task=tasks.active.find(t=>t.key===key);
    if(!task) throw new Error('任务已更新，请重新选择');
    if(world.paused||world.room) throw new Error('请先返回小镇并继续游戏');
    if(task.item&&(world.inventory[task.item]||0)<task.count) throw new Error('背包里的任务物品还不够');
    const a=task.actor&&members.get(task.actor);
    if(task.actor&&(!a||a.pending||jobFor(a.id)||atTable(a.id))) throw new Error('这位居民正在忙，请稍后再约');
    const goal=place(task.place);
    if(!goal||!player.navigate(goal)) throw new Error('暂时无法前往这个地点');
    tracking=task;selectedTask=key;lastStop=null;
    if(a) {
      a.r.plan=[];
      move(a,freeNear(goal,a));
      speak(a,'在'+task.place+'见。');
    }
    return task;
  }
  function rendezvous() {
    if(!tracking||player.walking) return;
    const goal=place(tracking.place);
    if(world.room||!nearGoal(player,goal)) {tracking=null;return;}
    if(tracking.action==='fish') {
      tracking=null;
      flash('已到钓点 · 钓到一条鱼即可完成任务');
      return;
    }
    if(tracking.action!=='talk'&&tracking.action!=='gift') return;
    const a=members.get(tracking.actor);
    if(a?.walker.walking||a?.pending) return;
    tracking=null;
    if(a&&nearGoal(a.walker,goal,4)&&!jobFor(a.id)&&!atTable(a.id)) return a;
    flash('居民未能到达，请重新约见');
  }
  function checkArrival() {
    if(player.walking||world.room) return;
    // 发布时已在目的地，需要主动点击前往或重新走到这里。一次停步只处理一个节点。
    if(lastStop===player.cell) return;
    lastStop=player.cell;
    if(!tasks.active.length) return;
    const task=tasks.active.find(t=>(t.action==='visit'||t.action==='collect'&&(world.inventory[t.item]||0)>=t.count)&&nearGoal(player,place(t.place))&&
      (!tracking||tracking.key===t.key));
    if(!task) return;
    persist({action:task.action,key:task.key});
  }
  function disband(reason) {
    const party=world.gathering;
    if(!party) return;
    for(const id of party.ids) pauseActor(members.get(id));
    world.gathering=null;
    if(reason) note(reason);
    version++;
  }
  function canGather(a) {
    return !onTask(a.id)&&!jobFor(a.id)&&!a.r.invitation&&!a.meeting&&focus!==a.id&&a.r.mood>=22;
  }
  function gather(host,room,line) {
    if(!room||world.gathering||world.room||time()<(world.nextGameAt||0)||!canGather(host)||farmBusy) return false;
    // 先邀请愿意社交、与发起人相熟的居民。即使是 AI 组局，名单也只能由本世界产生。
    const candidates=[];
    for(const a of members.values()) {
      if(a===host||a.pending||!canGather(a)) continue;
      const relation=a.r.bonds.find(b=>b.id===host.id);
      if(relation?.conflict) continue;
      candidates.push({a,score:a.r.socialNeed+a.r.mood/2+(relation?.score||0)-distance(a,host)/4});
    }
    if(candidates.length<4) return false;
    const group=[host,...candidates.sort((a,b)=>b.score-a.score).slice(0,4).map(item=>item.a)];
    const place=room.door.name;
    const message=(line||'去'+place+'玩'+room.title+'吧，给你留了座！').slice(0,100);
    world.gathering={ids:group.map(a=>a.id),place,until:time()+240,joined:false,line:message};
    world.nextGameAt=time()+480;
    world.lastGamePlace=place;
    for(const a of group) {
      a.r.plan=[];
      move(a,room.door);
    }
    speak(group[1],'好，'+place+'见！');
    speak(host,message);
    note(host.role.name+' 发起了'+room.title+'邀约，'+group.slice(1).map(a=>a.role.name).join('、')+' 应邀前往'+place+'，等你入座。');
    return true;
  }
  function answerGame(join) {
    const party=world.gathering;
    if(!party) return;
    if(join) {
      party.joined=true;
      version++;
    } else disband('你婉拒了这次小屋邀约，居民们各自去忙了。');
    persist();
  }
  function gameStarted(room,ids) {
    if(world.gathering?.place===room.door.name || ids.some(atTable)) disband();
    for(const id of ids) {
      const a=members.get(id);
      if(!a) continue;
      feel(a.r,12,-55);
      const friends=ids.filter(key=>key!==id).map(name).join('、');
      remember(a,('第 '+(Math.floor(time()/1440)+1)+' 天，我在'+room.door.name+'玩'+room.title+'，同桌有玩家和'+friends+'。').slice(0,180));
    }
    world.nextGameAt=time()+480;
    world.lastGamePlace=room.door.name;
    note('你和'+ids.map(name).join('、')+'在'+room.door.name+'开始了一局'+room.title+'。');
    persist();
  }
  let checkedAt=-1;
  function checkGathering() {
    const party=world.gathering;
    if(party) {
      if(time()>=party.until||party.ids.some(id=>!members.has(id)||jobFor(id))) {
        disband('小屋邀约已结束，居民们回到了各自的日程。');
        persist();
      }
      return;
    }
    if(checkedAt===time()||world.room||members.size<5||time()<(world.nextGameAt||0)) return;
    checkedAt=time();
    const hour=Math.floor(time()/60)%24;
    if(hour<9||hour>=21) return;
    const auto=world.mode==='auto'&&profile()&&usage()<world.limit;
    const hosts=[...members.values()].filter(a=>!a.pending&&!a.speech&&!a.r.plan.length&&canGather(a)&&
      a.r.socialNeed>=(auto?85:60)&&a.r.mood>=35).sort((a,b)=>b.r.socialNeed-a.r.socialNeed||b.r.mood-a.r.mood);
    if(!hosts.length) return;
    const room=world.lastGamePlace ? map.gameHouses.find(h=>h.door.name!==world.lastGamePlace)
      : map.gameHouses.find(h=>h.type===(hour<16?'Undercover':'Werewolf'));
    if(hosts.some(host=>gather(host,room))) persist();
  }
  function enact(a,s,depth=0) {
    if(s.action==='game') {
      gather(a,map.gameHouses.find(h=>h.door.name===s.place),s.line);
      return;
    }
    if(s.action==='move'||s.action==='rest') speak(a,s.line,true);
    if(s.action==='move') {move(a,place(s.place));return;}
    if(s.action==='rest') {a.r.wait=time()+s.duration;return;}
    const b=actor(s.target);
    if(!b||a===b||(b===hero && world.room)||distance(a,b)>6||jobFor(b.id)||atTable(b.id)||onTask(b.id)) return;
    if(b===hero && s.action==='invite') a.r.invitation=s;
    if(b!==hero && b.pending && s.action==='invite') return;
    pauseActor(a);
    const event=record(a,b,s);
    if(s.action==='accept' && place(s.place)) {
      if(b.r) {pauseActor(b);b.r.plan=[]; move(b,place(s.place));}
      else player.navigate(freeNear(place(s.place),hero));
      if(a.r) {a.r.plan=[];move(a,place(s.place));}
      else player.navigate(freeNear(place(s.place),hero));
    } else if(b.r && !b.pending && depth<world.turns && !['accept','decline','reconcile'].includes(s.action)) {
      pauseActor(b);
      enqueue(b,event,depth+1);
    }
  }
  function localReply(a,event,depth) {
    const kind=event.kind;
    const target=event.from;
    const [action,line]=kind==='invite'?['accept','好呀，一起去'+event.place+'吧！']:
      kind==='argue'||kind==='reconcile'?['reconcile','我们先冷静一下，好好聊聊吧。']:
      ['talk',event.from==='player'?'你好，'+hero.role.name+'！今天也去镇上走走吗？':'好呀，回头见！'];
    enact(a,{action,line,place:event.place,target},depth);
  }
  function enqueue(a,event={},depth=0) {
    if(a.pending || !members.has(a.id)) return;
    a.next=now()+world.interval*1000;
    const enabled=world.mode==='auto'||(world.mode==='manual'&&event.from==='player');
    if(!enabled) {
      if(event.from) localReply(a,event,depth);
      return;
    }
    a.pending=true; a.error='';
    const task={a,event,depth,epoch:serial};
    if(event.from==='player') queue.unshift(task); else queue.push(task);
    version++;
    pump();
  }
  function pump() {
    if(!open || suspended || document.hidden || world.paused) return;
    while(queue.length && running.size<world.parallel) {
      const task=queue.shift();
      if(members.get(task.a.id)!==task.a || task.epoch!==serial) continue;
      running.add(task);
      decide(task).finally(()=>{
        running.delete(task);
        if(open && task.epoch===serial) {task.a.pending=false;version++;pump();}
      });
    }
  }
  async function decide({a,event,depth,epoch}) {
    const current=()=>open&&epoch===serial&&members.get(a.id)===a;
    try {
      if(!profile()) throw new Error('请在世界设置中选择可用模型');
      if(usage()>=world.limit) throw new Error('本世界近一小时的请求已达上限');
      await save();
      if(!current()) return;
      if(document.hidden || world.paused) return;
      if(usage()>=world.limit) throw new Error('本世界近一小时的请求已达上限');
      data.townUsage=(data.townUsage||[]).filter(v=>v.time>now()-3600000);
      data.townUsage.push({id:world.id,time:now()});
      const distanceTo=p=>Math.hypot(p.x-a.walker.cell.x,p.y-a.walker.cell.y);
      const nearest=map.places.reduce((best,p)=>distanceTo(p)<distanceTo(best)?p:best);
      const talk=event.from==='player'&&event.kind==='talk'&&talkTask(a);
      const result=await call('townDecision',world.id,a.id,{...event,kind:event.kind||'自主规划',
        nearest:nearest.name,taskKey:talk?.key});
      if(!current()) return;
      remember(a,result.memory);
      a.r.plan=result.plan;
      a.r.wait=0;
      a.next=now()+world.interval*1000;
      if(!world.paused) enact(a,a.r.plan.shift(),depth);
      persist(talk?{action:'talk',key:talk.key}:undefined);
    } catch(e) {
      if(!current()) return;
      a.error=e.message;a.next=now()+world.interval*1000;
      if(event.from==='player') flash(a.role.name+' · '+a.error);
      version++;
    }
  }
  function send(a,action,line,destination) {
    if(world.paused) throw new Error('请先继续游戏');
    if(distance(a,hero)>6) throw new Error('请先走到居民身边');
    if(a.pending) throw new Error('请等对方回复');
    if(!line.trim()) return;
    pauseActor(a);a.r.plan=[];a.r.invitation=null;
    const s={action,line:line.trim().slice(0,400),target:a.id,place:destination};
    if(action==='accept'||action==='decline') enact(hero,s,world.turns);
    else enqueue(a,record(hero,a,s));
    persist();
  }
  function localSchedule(a) {
    const hour=Math.floor(time()/60)%24;
    let goal;
    if(hour>=21||hour<6||a.r.mood<30) goal=place(a.r.home);
    else if(a.r.socialNeed>=60) goal=place('喷泉广场');
    else {
      const spots=[0,1,2,4,5,6,9,10,11];
      goal=map.places[spots[Math.floor(Math.random()*spots.length)]];
    }
    const going=Math.hypot(goal.x-a.walker.cell.x,goal.y-a.walker.cell.y)>2;
    if(going) move(a,goal);
    if(world.mode!=='auto' && !a.speech && now()>=(a.nextRemark||0)) {
      a.nextRemark=now()+60000+Math.random()*60000;
      const remarks=hour>=21||hour<6?['夜深了，早点休息吧。','今晚真安静……']:
        world.weather==='小雨'?['雨点打在屋檐上，还挺好听的。','出门忘带伞了……']:
        world.weather==='薄雾'?['雾真大，慢点走。','等雾散了再去湖边吧。']:
        ['风吹过来，正好。','好像闻到面包的香味了。','今天的云真好看。'];
      if(going) remarks.push('去'+goal.name+'看看吧。');
      if(Math.random()<.5) speak(a,remarks[Math.floor(Math.random()*remarks.length)],true);
    }
    a.r.wait=time()+20+Math.floor(Math.random()*25);
    a.localAt=now()+9000;
  }
  function wakeUp() {
    // 丢弃跨夜前还在等待的模型回复，按新时间恢复日程和委托。
    stopJobs();
    cancelTrack();
    checkedPlotDay=0;
    disband('天亮了，昨天的小屋邀约已结束。');
    for(const a of members.values()) {
      feel(a.r,8,12);
      a.r.needsAt=time();
      a.speech=null;
      a.r.plan=[];
      a.localAt=0;
    }
    persist();
    syncJobs();
    version++;
  }
  function tick(dt) {
    if(suspended) return;
    checkPlot();
    checkArrival();
    pump();
    syncJobs();
    if(farmBusy) return;
    for(const a of members.values()) updateNeeds(a.r);
    checkGathering();
    for(const a of members.values()) {
      const r=a.r;
      advanceSpeech(a,dt);
      if(a.pending || focus===a.id || a.meeting && player.walking) continue;
      a.meeting=false;
      if(a.walker.walking) {
        a.walker.advance(dt,0,0,2.6);
        if(!a.walker.walking) {
          r.destination=null;
          r.wait=Math.max(r.wait,time()+2);
          version++;
        }
        continue;
      }
      const job=jobFor(a.id);
      if(job) {
        if(a.jobId!==job.id) {
          a.jobId=job.id;
          const planting=job.kind==='plant';
          move(a,place(planting?'风谷农场':'东木桥'));
          speak(a,planting?'我去农场照看庄稼。':'去木桥钓鱼啦。',true);
        }
        continue;
      }
      if(onTask(a.id)||atTable(a.id)||r.wait>time() || a.speech) continue;
      if(r.plan.length) {enact(a,r.plan.shift());version++;continue;}
      const friend=[...members.values()].find(b=>b!==a&&!onTask(b.id)&&!atTable(b.id)&&!b.pending&&!jobFor(b.id)&&b.id!==focus&&!b.walker.walking&&
        distance(a,b)<4&&now()-b.lastMeet>60000);
      if(world.mode==='auto' && a.next<=now() && usage()<world.limit && profile()) {
        const encounter=friend && now()-a.lastMeet>60000;
        if(encounter) a.lastMeet=friend.lastMeet=now();
        enqueue(a,{kind:encounter?'附近遇到'+friend.role.name+'，可以主动邀请或交谈':'计划完成，重新安排活动'});
        continue;
      }
      if(now()<a.localAt) continue;
      if(friend && now()-a.lastMeet>60000 && world.turns && world.mode!=='auto') {
        a.lastMeet=friend.lastMeet=now();
        const conflict=bond(a,friend.id).conflict;
        enact(a,{action:conflict?'reconcile':'invite',target:friend.id,place:'南岸湖畔',
          line:conflict?'上次是我太急了，我们和好吧。':'一起去湖边散散步吗？'});
      } else localSchedule(a);
    }
    if(now()-lastSave>30000) persist();
  }
  return {
    trackTask,talkTask,giftTask,fishTask:()=>localTask('fish'),rendezvous,cancelTrack,
    get selectedTask(){return selectedTask;},
    get tracking(){return !!tracking;},get tasks(){return tasks;},
    get checking(){return checking;},get plotNotice(){return plotNotice;},refreshPlot:()=>checkPlot(true),
    hero,members,world,actor,name,usage,profile,tick,wakeUp,invite,remove,send,save,persist,close,switchTo,
    applyInventory,give,farmAction,jobFor,idleResidents,atTable,answerGame,gameStarted,get farmBusy(){return farmBusy;},
    get version(){return version;}, get busy(){return running.size+queue.length;},
    focus(a){focus=a?.id||'';if(a) {pauseActor(a);player.stop();}},
    distance:a=>distance(a,hero),
    approach(a){pauseActor(a);a.meeting=true;player.navigate(freeNear(a.walker.cell,hero));},
    configure(changes){
      stopJobs();
      plotNotice='';
      checkedPlotDay=0;
      cancelTrack();
      Object.assign(world,changes);
      const persona=data.personas?.find(p=>p.id===(world.personaId||data.activePersonaId));
      hero.role=persona||{name:'旅行者'};
      hero.look=window.townPixels.appearance(hero.role);
      for(const a of members.values()) {
        a.next=now()+2000;a.error='';
        if(world.mode==='auto'&&!a.r.plan.length) a.r.wait=0;
      }
      version++;
      persist();
    }
  };
};
