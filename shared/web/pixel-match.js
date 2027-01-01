// 沙城驿站。所有判定均在地图坐标内进行，与摄像机、帧率和角色贴图无关。
(function () {
  'use strict';
  const W=960,H=640, sight=183, step=.05;
  const point=(x,y)=>({x,y});
  const sites={A:point(808,136),B:point(136,136)};
  const walls=[
    [0,0,960,32],[0,608,960,32],[0,32,32,576],[928,32,32,576],
    // 北侧回防走廊。B 门、中门和 A 连廊之间可横向转移。
    [256,32,80,64],[608,32,80,48],[208,192,192,64],[400,192,32,48],
    [512,192,32,48],[544,160,96,112],
    // 西集市接折弯通道，岔口往北到 B，向东通往中路。
    [32,208,32,128],[144,208,64,48],[32,336,144,64],
    [256,336,144,112],[256,448,96,48],[32,528,160,80],
    // 中路东侧分出短巷。整排院墙隔开长道，只在两端连通。
    [448,400,64,96],[544,352,128,112],[720,224,80,128],[672,320,48,48],
    [800,304,32,48],[752,448,176,160],[624,464,48,32],
    [80,96,32,32],[192,144,32,32],[48,432,32,32],[160,464,32,32],
    [320,128,32,32],[400,352,32,32],[480,256,32,32],[352,512,32,32],
    [688,96,32,32],[848,160,32,32],[896,256,32,32],[832,400,32,32]
  ];
  const gear=[
    {name:'全装',cost:5000,T:'AK',CT:'M4',damage:34,delay:.22,armor:.78},
    {name:'半装',cost:3000,T:'MAC-10',CT:'MP9',damage:21,delay:.20,armor:.89},
    {name:'以小博大',cost:1000,T:'TEC-9',CT:'FN57',damage:26,delay:.32,armor:1},
    {name:'ECO',cost:0,T:'格洛克',CT:'USP',damage:22,delay:.39,armor:1}
  ];
  // 图鉴与模拟共用基础数值，随机量取 [0, 1)，图鉴用 1 展示区间上界。
  const damage=(kit,defender,roll)=>Math.round(kit.damage*defender.armor*(.92+roll*.28));
  const interval=(kit,roll)=>kit.delay+roll*.12;
  const accuracy=(distance,guarded=false)=>distance>sight?0:(.85-distance*.0019)*(guarded ? .78 : 1);
  const tactics={
    T:[['运营进攻','两人佯攻另一侧，主力控中转点。'],['常规默认','两人走外侧，三人控中夹击包点。'],['爆弹一波','五人经外侧突进，投烟封锁回防路线。']],
    CT:[['激进前压','抢占通道岔口、中门和长道转角。'],['常规默认','两人守 A，两人守 B，一人看中门。'],['坚守后点','依托后场掩体，确认进攻方向再回防。']]
  };
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const alive=u=>u.hp>0;
  // 射线与墙体、烟幕的首次相交距离。方向为单位向量。
  function ray(a,dx,dy,limit,smokes=[],margin=0) {
    for(const [x,y,w,h] of walls) {
      const l=x-margin-a.x,r=x+w+margin-a.x,t=y-margin-a.y,b=y+h+margin-a.y;
      if((dx>=0? r<0:l>0)||(dy>=0? b<0:t>0)) continue;
      const u=dx||1e-10,v=dy||1e-10;
      const near=Math.max(0,(u>0?l:r)/u,(v>0?t:b)/v);
      if(near<limit && near<=Math.min((u>0?r:l)/u,(v>0?b:t)/v)) limit=near;
    }
    for(const s of smokes) {
      const x=s.x-a.x,y=s.y-a.y,d=x*dx+y*dy;
      const delta=s.r*s.r-(x*dy-y*dx)**2;
      if(delta<0) continue;
      const half=Math.sqrt(delta);
      if(d+half>=0) limit=Math.min(limit,Math.max(0,d-half));
    }
    return limit;
  }
  function clear(a,b,smokes=[],margin=0) {
    const d=dist(a,b);
    return !d||ray(a,(b.x-a.x)/d,(b.y-a.y)/d,d,smokes,margin)>=d;
  }
  const sees=(a,b,smokes)=>alive(a)&&dist(a,b)<=sight&&clear(a,b,smokes);
  const visible=(team,p,smokes)=>team.some(u=>sees(u,p,smokes));

  // 16 像素格寻路，拐点间按人物半径检查直线可达性。
  const cols=W/16,n=cols*H/16;
  const cell=p=>Math.floor(p.y/16)*cols+Math.floor(p.x/16);
  const center=i=>point(i%cols*16+8,Math.floor(i/cols)*16+8);
  const blocked=new Uint8Array(n);
  for(const [x,y,w,h] of walls) for(let j=y;j<y+h;j+=16)
    for(let i=x;i<x+w;i+=16) blocked[cell(point(i,j))]=1;
  function route(from,to) {
    if(clear(from,to,[],5)) return [to];
    const start=cell(from),end=cell(to);
    const prev=new Int16Array(n).fill(-1),queue=[start];
    prev[start]=start;
    for(let k=0;k<queue.length&&prev[end]<0;k++) {
      const i=queue[k];
      for(const j of [i+1,i-1,i+cols,i-cols]) if(!blocked[j]&&prev[j]===-1) {
        prev[j]=i;queue.push(j);
      }
    }
    if(prev[end]<0) throw Error('目标不可达 '+JSON.stringify(to));
    const path=[to];
    for(let i=end;i!==start;i=prev[i]) path.push(center(i));
    path.push(center(start));
    const result=[];
    let a=from;
    while(path.length) {
      let i=0;
      while(i<path.length-1&&!clear(a,path[i],[],5)) i++;
      a=path[i];result.push(a);path.length=i;
    }
    return result;
  }
  function order(u,...stops) {
    u.path=[];
    for(const p of stops) u.path.push(...route(u.path.at(-1)||u,p));
  }
  const posts={
    A:[[808,104],[760,184],[888,120],[856,72],[776,136]],
    B:[[136,104],[72,168],[232,104],[152,184],[152,136]]
  };
  const post=(site,i)=>point(...posts[site][i]);
  // 只根据固定入口和墙体选点，不读取回防者的位置。每次下包只计算一次。
  const approaches={
    A:[point(648,136),point(680,248),point(864,280)],
    B:[point(104,280),point(296,168),point(248,88)]
  };
  function guardSpots(site,bomb) {
    const spots=[];
    for(let i=0;i<n;i++) {
      if(blocked[i]) continue;
      const p=center(i),d=dist(p,bomb);
      if(d<32||d>120||dist(p,sites[site])>104||!clear(p,bomb)) continue;
      // 回防路线与站位之间有近处的实体遮挡，才算掩体。
      const cover=approaches[site].some(a=>{
        const length=dist(p,a),limit=Math.min(36,length);
        return length>0&&ray(p,(a.x-p.x)/length,(a.y-p.y)/length,limit)<limit;
      });
      spots.push({...p,cover});
    }
    return spots;
  }
  const areas={
    A点:sites.A,B点:sites.B,中门:point(464,208),中路:point(464,320),
    A长道:point(864,360),A小道:point(672,240),B通道:point(112,296)
  };
  function area(p) {
    if(p.y>475) return 'T 后场';
    if(p.y<120&&p.x>280&&p.x<650) return 'CT 后场';
    return Object.keys(areas).reduce((a,b)=>dist(p,areas[a])<=dist(p,areas[b])?a:b);
  }
  // 战术层只获得区域和可见接触。未下包时 CT 不知道进攻方的目的地。
  function situation(r,cards,event,actor) {
    const team=r.allies.filter(u=>alive(u)&&(actor===undefined||u.i+1===actor));
    const seen=r.foes.filter(f=>alive(f)&&visible(team,f,r.smokes));
    return {actor,event,round:r.number,side:r.mine,remaining:Math.ceil(r.remaining),
      strategy:tactics[r.mine][r.allies[0].tactic][0],weapon:r.allies[0].kit[r.mine],
      site:r.mine==='T'||r.bomb?r.site:null,planted:!!r.bomb,
      dropped:!!r.drop&&(r.mine==='T'||visible(team,r.drop,r.smokes)),
      team:team.map(u=>({slot:u.i+1,id:cards[u.i].id,name:cards[u.i].name,hp:u.hp,zone:area(u),
        contact:seen.some(f=>sees(u,f,r.smokes)),carrier:u===r.carrier,task:u.mission?.action||'执行'})),
      visible:seen.map(f=>({slot:f.i+1,zone:area(f)}))};
  }
  function plan(side,strategy,site,i) {
    const a=site==='A';
    if(side==='CT') {
      const positions=[
        [[104,296],[312,152],[456,312],[648,312],[864,384]],
        [[104,184],[248,152],[472,168],[680,184],[856,216]],
        [[56,88],[248,72],[456,104],[728,72],[888,88]]
      ];
      return [point(...positions[strategy][i])];
    }
    const goal=i===2?sites[site]:post(site,i);
    const offset=i%2?14:-14;
    const long=[point(712+offset,520),point(712+offset,392),point(872+offset,376),point(856+offset,208)];
    const tunnel=[point(216+offset,504),point(216+offset,296),point(104+offset,296),point(104+offset,184)];
    const mid=[point(424+offset,456),point(464+offset,304)];
    const short=[point(680+offset,304),point(680+offset,184)];
    const doors=[point(472+offset,216),point(440,152),point(264,152)];
    const lower=[point(296,296),point(104,296),point(104,184)];
    const flank=a?long:tunnel;
    if(strategy===2) return [...flank,goal];
    if(strategy===1&&i>=3) return [...flank,goal];
    if(strategy===0&&i<2) {
      const feint=a?[...tunnel.slice(0,2),point(328,296)]:[...long.slice(0,2),point(712,520),...mid];
      return [...feint,...(a?[point(464,304),...short]:lower),goal];
    }
    return [...mid,...(a?short:i===1?lower:doors),goal];
  }
  const teamSize=5,sideSwapRound=4;
  const economy={killTeamReward:300,plantReward:800};
  const income=(win,losses)=>win?3400:2000+1000*losses;
  const other=side=>side==='T'?'CT':'T';
  const wallet=()=>({money:0,losses:0,wins:0});
  function createMatch(first='T',adaptive=false,random=Math.random) {
    const player=wallet(),cpu=wallet();
    let round=null;
    const number=()=>player.wins+cpu.wins+1;
    const side=()=>number()<sideSwapRound?first:other(first);
    const over=()=>player.wins>=5||cpu.wins>=5;
    function begin(buy,strategy,target,mode=adaptive?'light':'local') {
      if(!['local','light','heavy'].includes(mode)) return false;
      if(over()||round&&!round.result||!gear[buy]||gear[buy].cost>player.money||
        !tactics[side()][strategy]||!sites[target]) return false;
      const mine=side(),cpuBuy=gear.findIndex(g=>g.cost<=cpu.money);
      const site=mine==='T'?target:random()<.5?'A':'B';
      const cpuStrategy=Math.floor(random()*3);
      player.money-=gear[buy].cost;cpu.money-=gear[cpuBuy].cost;
      const units=[];
      for(const team of ['T','CT']) for(let i=0;i<teamSize;i++) {
        const own=mine===team,attack=team==='T',tactic=own?strategy:cpuStrategy;
        const u={x:376+i*48,y:(attack?568:72)+(i%2?16:0),hp:100,team,own,i,tactic,
          kit:gear[own?buy:cpuBuy],cool:.2+random()*.35,angle:attack?-Math.PI/2:Math.PI/2,
          moving:false,speed:(tactic===(attack?2:0)?55:46)+random()*7-i*1.4};
        order(u,...plan(team,tactic,site,i));
        units.push(u);
      }
      round={mode,mine,site,number:number(),units,allies:units.filter(u=>u.own),foes:units.filter(u=>!u.own),
        time:0,remaining:60,smokes:[],shots:[],events:[],bomb:null,progress:0,actor:null,
        kills:{T:0,CT:0},
        carrier:units[2],drop:null,thrown:false,result:null,radio:null,chatter:[]};
      say(round.allies[2],mine==='T'?site+' 点，跟我走！':'注意两边！');
      return true;
    }
    function finish(team,reason) {
      for(const [account,squad] of [[player,round.allies],[cpu,round.foes]]) {
        const side=squad[0].team,won=side===team;
        const base=income(won,account.losses);
        const survivors=squad.filter(alive).length;
        const saveBonus=survivors/teamSize*squad[0].kit.cost;
        const kills=round.kills[side],killBonus=kills*economy.killTeamReward/teamSize;
        const plantBonus=side==='T'&&round.bomb?economy.plantReward:0;
        const reward=base+saveBonus+killBonus+plantBonus;
        account.money+=reward;account.losses=won?0:account.losses+1;
        if(won) account.wins++;
        if(account===player) round.result={won,reward,reason,base,survivors,saveBonus,kills,killBonus,plantBonus};
      }
    }
    function log(text) {
      round.events.unshift({text,time:round.time});round.events.length=Math.min(3,round.events.length);
    }
    function say(u,text,priority=false) {
      if(!u||!alive(u)||!u.own||!text||(!priority&&round.radio&&round.time-round.radio.at<4)) return;
      round.radio={slot:u.i,text,at:round.time};
    }
    function startPatrol(u) {
      u.path=[];
      u.mission={action:'巡逻',state:'巡逻'};
    }
    function patrol(u,team,engaged) {
      const r=round,m=u.mission;
      if(engaged) {m.state='交火';return;}
      if(u.path.length) {m.state='巡逻';return;}
      if(m.spot) {
        const sheltered=m.spot.cover&&dist(u,m.spot)<16;
        m.state=sheltered?'隐蔽':'警戒';
        u.angle=Math.atan2(r.bomb.y-u.y,r.bomb.x-u.x);
        m.leaveAt??=r.time+1.2+random()*1.6+(sheltered?(u.hp<=40?4:1.5):0);
        if(r.time<m.leaveAt||(r.remaining<4&&clear(u,r.bomb))) return;
      }
      let best=null,score=-Infinity;
      for(const p of r.guardSpots) {
        const d=dist(u,p);
        if(d<32||p===m.spot) continue;
        const taken=team.some(v=>v!==u&&dist(v.path.at(-1)||v,p)<48);
        // 优先在相邻掩体间短距离换位，避开队友已经选定的位置。
        const value=random()*36-Math.abs(d-56)-(taken?150:0)+
          (p.cover?(u.hp<=40?95:32):0)-(clear(u,p,[],5)?0:70);
        if(value>score) {score=value;best=p;}
      }
      if(!best) return;
      if(m.spot&&!r.patrolReported&&u.own&&(!r.radio||r.time-r.radio.at>=4)) {
        say(u,'我换个位置看包。');r.patrolReported=true;
      }
      m.spot=best;m.leaveAt=null;m.state='巡逻';
      order(u,best);
    }
    function resume(u) {
      const r=round;
      if(u.team==='T'&&r.bomb) return startPatrol(u);
      u.mission=null;
      if(u.team==='T') order(u,u===r.carrier?sites[r.site]:post(r.site,u.i));
      else if(r.bomb) order(u,r.located?r.bomb:sites[r.site]);
      else if(r.rotated) order(u,post(r.rotated,u.i));
      else order(u,...plan('CT',u.tactic,null,u.i));
    }
    // 模型只分配意图。目的地、时限、寻路和炸弹任务由本地决定。
    function applyTactics(decision,event,actor) {
      const r=round;
      if(!r||r.mode==='local'||r.result||!decision?.orders?.length) return;
      const solo=r.mode==='heavy';
      if(solo&&(decision.orders.length!==1||decision.orders[0].slot!==actor)) return;
      const team=r.allies.filter(alive);
      if(!team.length) return;
      if(!solo&&r.mine==='T'&&event!=='开局'&&!r.bomb&&!r.drop&&!r.actor&&r.remaining>20&&
        ['A','B'].includes(decision.site)&&decision.site!==r.site) {
        r.site=decision.site;
        for(const u of team) resume(u);
        log('小队转攻 '+r.site+' 点');
      }
      const contact=!solo&&team.find(u=>r.foes.some(f=>alive(f)&&sees(u,f,r.smokes)));
      const defuser=r.mine==='CT'&&r.bomb?team.reduce((a,b)=>{
        const dest=r.located?r.bomb:sites[r.site];
        return dist(a,dest)<dist(b,dest)?a:b;
      }):null;
      let spoke=false;
      for(const {slot,action,zone,say:line} of decision.orders) {
        const u=r.allies[slot-1];
        if(!u||!alive(u)) continue;
        if(action==='巡逻'&&(!r.bomb||u.team!=='T')) continue;
        if(line&&!spoke) {
          if(solo) r.chatter.push({u,line,expires:r.time+7});
          else say(u,line,true);
          spoke=true;
        }
        if(action==='执行'||u===r.actor||u===r.recovery||u===defuser) continue;
        if(action==='巡逻') {
          if(u.mission?.action!=='巡逻') startPatrol(u);
          continue;
        }
        if(u===r.carrier&&(!solo||action==='佯攻'||r.remaining<18||dist(u,sites[r.site])<60)) continue;
        if(r.bomb&&r.mine==='CT'&&r.remaining<10) continue;
        const back=point(376+u.i*48,u.team==='T'?568:72);
        let dest=zone==='后场'?back:areas[zone];
        if(action==='支援'&&contact&&contact!==u) dest=point(contact.x,contact.y);
        if(action==='撤退') dest=zone==='原位'||!dest?back:dest;
        if(action==='佯攻'&&(r.bomb||r.mine!=='T')) continue;
        if(action==='佯攻'&&!dest) dest=areas[r.site==='A'?'B通道':'A长道'];
        if(!dest&&action!=='架枪') continue;
        if(u===r.carrier&&dest&&dist(dest,sites[r.site])>dist(u,sites[r.site])) continue;
        if(dest) order(u,dest);else u.path=[];
        // 按实际路程留出移动时间，远侧架枪到位后仍能守住路口。
        const travel=u.path.reduce((sum,p,i)=>sum+dist(i?u.path[i-1]:u,p),0)/u.speed;
        const duration=action==='撤退'?3:Math.min(u===r.carrier?4:16,travel+(action==='架枪'?6:2));
        u.mission={action,until:r.time+duration};
      }
    }
    function advance(u) {
      const next=u.path[0];
      if(!next) return;
      const pace=u.mission?.action==='突进'?Math.max(55,u.speed):u.speed;
      const d=dist(u,next),amount=Math.min(d,pace*step);
      u.angle=Math.atan2(next.y-u.y,next.x-u.x);u.moving=true;
      if(d<=amount) {u.x=next.x;u.y=next.y;u.path.shift();}
      else {u.x+=amount*Math.cos(u.angle);u.y+=amount*Math.sin(u.angle);}
    }
    // 让相邻队员在通道内错身。只在下一段仍能直达时移动，不能挤进墙角或打断读条。
    function spread(team) {
      for(const u of team) {
        if(u===round.actor||u===round.recovery) continue;
        for(const p of team) {
          if(p===u||Math.abs(p.x-u.x)>38||Math.abs(p.y-u.y)>58) continue;
          const dx=u.x-p.x,dy=u.y-p.y,d=Math.hypot(dx,dy*.68);
          if(d>=38) continue;
          const k=Math.min(1.45,(38-d)/2)/(d||1);
          const next=point(u.x+(dx||((u.i<p.i?-1:1)*.5))*k,u.y+dy*k);
          if(clear(u,next,[],5)&&(!u.path.length||clear(next,u.path[0],[],5))) {
            u.x=next.x;u.y=next.y;
          }
        }
      }
    }
    function tick() {
      const r=round;
      if(!r||r.result) return;
      r.time+=step;r.remaining=Math.max(0,r.remaining-step);
      r.shots=r.shots.filter(s=>s.until>r.time);
      r.smokes=r.smokes.filter(s=>s.until>r.time);
      const living=r.units.filter(alive),ts=living.filter(u=>u.team==='T'),cts=living.filter(u=>u.team==='CT');
      const goal=sites[r.site];
      while(r.chatter.length&&(!r.radio||r.time-r.radio.at>=2.6||!alive(r.allies[r.radio.slot]))) {
        const {u,line,expires}=r.chatter.shift();
        if(expires>r.time) say(u,line,true);
      }
      if(!r.bomb&&!ts.length) return finish('CT','进攻方全灭');
      for(const u of living) {
        if(!u.mission||u.mission.action==='巡逻') continue;
        const urgent=(r.bomb&&u.team==='CT'&&(cts.length===1||r.remaining<10))||
          (u===r.carrier&&(r.remaining<18||dist(u,goal)<48));
        if(urgent||r.time>=u.mission.until||(!u.path.length&&u.mission.action!=='架枪')) resume(u);
      }
      if(!r.bomb) {
        if(!alive(r.carrier)&&!r.drop) {
          r.drop=point(r.carrier.x,r.carrier.y);
          if(r.mine==='T') log('炸弹掉落，队友前往接应');
        }
        if(r.drop) {
          if(!r.recovery||!alive(r.recovery)) {
            r.recovery=ts.reduce((a,b)=>dist(a,r.drop)<dist(b,r.drop)?a:b);
            r.recovery.mission=null;
            say(r.recovery,'我去接包！');
            order(r.recovery,r.drop);
          }
          if(dist(r.recovery,r.drop)<8) {
            r.carrier=r.recovery;r.drop=r.recovery=null;
            order(r.carrier,goal);
          }
        }
        const thrower=!r.thrown&&ts.find(u=>u.tactic===2&&dist(u,goal)<216);
        if(thrower) {
          r.thrown=true;
          say(thrower,'封烟了，跟上！');
          r.grenade={from:point(thrower.x,thrower.y),to:r.site==='A'?point(672,136):point(264,144),time:r.time};
        }
        if(r.grenade&&r.time-r.grenade.time>=.55) {
          const s={...r.grenade.to,r:47,until:r.time+4.5};
          r.grenade=null;
          r.smokes.push(s);
          if(visible(r.allies,s,[])) log('烟雾已散开');
        }
      }
      // 下包广播只提供包点。防守者必须亲眼看见炸弹才能定位拆除。
      if(r.bomb&&!r.located&&visible(cts,r.bomb,r.smokes)) {
        r.located=true;
        for(const u of cts) if(!u.mission) order(u,r.bomb);
      }
      spread(ts);spread(cts);
      // 感知先于射击，双方同一时刻选择目标。AI 只对当下可见的接触作出响应。
      const targets=new Map();
      for(const u of living) {
        const seen=(u.team==='T'?cts:ts).filter(v=>sees(u,v,r.smokes));
        seen.sort((a,b)=>dist(u,a)-dist(u,b));
        if(seen.length) {
          targets.set(u,seen[0]);
          u.contact=true;
          if(u.own&&!r.contact) {r.contact=true;say(u,area(seen[0])+' 有人！');}
        }
      }
      // 重度模式下己方守卫独立判断，不能由一人的目击触发全队回防。
      if(!r.bomb&&!r.rotated&&!(r.mode==='heavy'&&r.mine==='CT')) {
        const threat=cts.map(u=>targets.get(u)).find(v=>v&&Math.min(dist(v,sites.A),dist(v,sites.B))<205);
        if(threat) {
          r.rotated=dist(threat,sites.A)<dist(threat,sites.B)?'A':'B';
          for(const u of cts) if(!u.mission&&!targets.has(u)&&dist(u,sites[r.rotated])>178) order(u,post(r.rotated,u.i));
          if(r.mine==='CT') log('发现进攻，回防 '+r.rotated+' 点');
        }
      }
      for(const team of [ts,cts]) {
        if(!team[0]?.own||r.mode!=='light'||r.modelActive||r.bomb||r.supportAt>r.time) continue;
        const contact=team.find(u=>targets.has(u));
        if(!contact) continue;
        const foe=targets.get(contact);
        for(const u of team) {
          if(targets.has(u)||u===r.carrier||u===r.recovery||u.support>r.time) continue;
          if(dist(u,foe)>360&&team.length>3) continue;
          u.support=r.time+4;r.supportAt=r.time+1.4;
          const back=post(r.site,u.i);
          order(u,point(foe.x,foe.y),...(u.team==='T'?[back]:[]));
          log('队员 '+(u.i+1)+' 转向支援');break;
        }
      }
      if(r.bomb) {
        r.guardSpots??=guardSpots(r.site,r.bomb);
        for(const u of ts) {
          if(!u.mission) startPatrol(u);
          if(u.mission.action==='巡逻') patrol(u,ts,targets.has(u));
        }
      }
      // 分散队形，同一条通道内避免五人完全重叠。
      for(const u of living) {
        u.cool-=step;u.moving=false;
        if(u.mission?.action==='撤退'&&u.path.length) {advance(u);continue;}
        const v=targets.get(u);
        if(v) {
          u.angle=Math.atan2(v.y-u.y,v.x-u.x);
          if(u.cool>0) continue;
          const guarded=v.team==='CT'&&!v.path.length&&!r.bomb;
          const hit=random()<accuracy(dist(u,v),guarded);
          u.cool=interval(u.kit,random());
          const len=dist(u,v);
          const angle=u.angle+(hit?0:(random()-.5)*.52);
          const dx=Math.cos(angle),dy=Math.sin(angle);
          const length=hit?len:ray(u,dx,dy,len+28,r.smokes);
          const end=point(u.x+dx*length,u.y+dy*length);
          r.shots.push({from:point(u.x,u.y),end,team:u.team,hit,until:r.time+.16});
          if(hit&&alive(v)) {
            v.hp=Math.max(0,v.hp-damage(u.kit,v.kit,random()));
            if(!alive(v)) {
              r.kills[u.team]++;
              log((v.own?'己方 ':'敌方 ')+v.team+(v.i+1)+' 阵亡');
              say(v.own?r.allies.find(alive):u,v.own?'队友倒了，补位！':'拿下一个！');
            }
          }
        } else if((u===r.carrier&&!r.bomb&&dist(u,goal)<48&&!r.drop) ||
          (r.located&&u.team==='CT'&&dist(u,r.bomb)<16)) {
          // 原地安装或拆除。
        } else if(u.path.length) {
          const peers=u.team==='T'?ts:cts;
          const queued=peers.some(p=>p!==u&&dist(u,p)<27&&p.path.length&&
            dist(p,u.path[0])+4<dist(u,u.path[0])&&dist(p,p.path[0])>3&&
            (u.path[0]===p.path[0]||Math.cos(u.angle-p.angle)>.6));
          if(!queued||u.wait>.2) {advance(u);u.wait=0;}
          else u.wait=(u.wait||0)+step;
        }
      }
      const t=ts.filter(alive),ct=cts.filter(alive);
      if(!ct.length) return finish('T','防守方全灭');
      if(!r.bomb&&!t.length) return finish('CT','进攻方全灭');
      if(!r.bomb&&r.remaining<=0) return finish('CT','进攻超时');
      if(r.bomb&&r.remaining<=0) return finish('T',r.site+' 点爆破成功');
      const actor=r.bomb?ct.find(u=>r.located&&dist(u,r.bomb)<16&&!targets.has(u)):
        !r.drop&&alive(r.carrier)&&dist(r.carrier,goal)<48&&!targets.has(r.carrier)?r.carrier:null;
      if(!actor||actor!==r.actor) r.progress=0;
      r.actor=actor;
      if(!actor) return;
      r.progress+=step;
      if(r.bomb&&r.progress>=3) return finish('CT','炸弹已拆除');
      if(!r.bomb&&r.progress>=2) {
        r.bomb=point(actor.x,actor.y);r.remaining=24;r.progress=0;r.actor=r.carrier=null;
        log(r.site+' 点已下包');
        r.chatter.length=0;
        say(actor.own?actor:r.allies.find(alive),actor.own?'包已下，守住！':r.site+' 点，回防！',true);
        for(const u of ct) {u.mission=null;order(u,goal);}
        for(const u of t) startPatrol(u);
      }
    }
    return {player,cpu,number,side,over,begin,tick,applyTactics,get round(){return round;}};
  }
  const api={W,H,step,sight,walls,sites,gear,damage,interval,accuracy,tactics,economy,teamSize,sideSwapRound,point,dist,ray,sees,visible,alive,plan,route,situation,createMatch};
  if(typeof module!=='undefined') module.exports=api;
  else window.pixelMatch=api;
})();
