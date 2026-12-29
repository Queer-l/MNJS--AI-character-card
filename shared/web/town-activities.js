'use strict';
// 日程只接管空闲时段。交谈、委托、主线约见和游戏小屋始终优先。
window.createTownRoutine=function({world:w,members,place,board,move,feel,bond,remember,speak,note,persist,free,items}) {
  const map=window.townMap;
  const day=()=>Math.floor(w.minutes/1440);
  const clock=()=>Math.floor(w.minutes%1440);
  const index=id=>Array.from(members.keys()).indexOf(id);
  let cachedKey,cached;
  function schedule() {
    const featured=board().day===day()+1?board().featured:'';
    const key=Math.floor(w.minutes)+w.climate+featured;
    if(key!==cachedKey) {cachedKey=key;cached=map.calendar(w,featured);}
    return cached;
  }
  const active=()=>schedule().find(f=>f.active);
  const goal=r=>map.ambition(r,w.minutes,board().goals?.find(g=>g.id===r.id)?.goal);
  const progress=r=>r.shifts.filter(s=>Math.floor(s/7)===Math.floor(day()/7)).length;
  const visitor=()=>w.visit?.target==='player'&&w.visit.day===day()&&clock()<1260&&
    ['waiting','accepted'].includes(w.visit.status)?members.get(w.visit.id):null;
  const reserved=a=>a&&visitor()===a&&w.visit.status==='accepted';
  const ready=()=>!!w.room&&w.visit?.status==='accepted'&&w.visit.place===w.room.name&&visitor()?.r.inside===w.room.name;
  let minute=-1,festival;
  function tick() {
    if(minute===Math.floor(w.minutes)&&festival?.title===active()?.title) return;
    minute=Math.floor(w.minutes);
    const f=active(),cat=map.stray(w);
    if(cat&&clock()===(cat.end-3)*60&&!w.events.some(e=>e.at===minute&&e.line.includes('橘猫')))
      note(cat.name+'发现一只迷路的橘猫，看看它的项圈吧。');
    if(f&&(!festival||f.key!==festival.key||f.title!==festival.title)) {
      const line=f.title+'开始了，去'+f.place+'看看吧！';
      if(!w.events.some(e=>e.line===line&&Math.floor(e.at/1440)===day())) note(line);
    }
    festival=f;
    if(w.visit&&!visitor()&&['waiting','accepted'].includes(w.visit.status)) {
      note('今天的见面时间已过。');
      w.visit.status='declined';
    }
    if(w.visit?.day===day()||clock()<840||clock()>=1170||w.gathering) return;
    const choices=[...members.values()].filter(a=>a.id!=='player'&&free(a)&&a.r.mood>=32&&
      !a.r.bonds.some(b=>b.id==='player'&&b.conflict));
    choices.sort((a,b)=>b.r.socialNeed-a.r.socialNeed);
    if(!choices.length) return;
    const a=choices[day()%Math.min(3,choices.length)];
    const date=a.r.bonds.some(b=>b.id==='player'&&b.score>=15);
    const favorite=goal(a.r).item;
    const gift=a.r.bag[favorite]?favorite:items.find(i=>a.r.bag[i.id])?.id||'';
    w.visit={day:day(),id:a.id,target:'player',gift,place:date?'青叶咖啡馆':'我的小屋',status:'waiting'};
    note(a.role.name+(date?' 邀你去青叶咖啡馆约会。':' 想来你家做客。'));
    persist();
  }
  function answer(yes) {
    const a=visitor();
    if(!a) return;
    if(yes&&!free(a)) throw new Error('对方正在忙，稍后再试');
    w.visit.status=yes?'accepted':'declined';
    if(yes) {
      a.r.wait=0;a.r.plan=[];a.outing=null;
      if(a.r.inside!==w.visit.place) move(a,place(w.visit.place));
      note('和'+a.role.name+'约好在'+w.visit.place+'见。');
    } else note('你婉拒了'+a.role.name+'的邀请。');
    persist();
  }
  function daily(a) {
    const r=a.r,t=clock();
    if(reserved(a)) return ['visit',w.visit.place,'等你见面'];
    if(t>=1260||t<360) return ['rest',r.home,'回家休息'];
    const g=goal(r),i=index(a.id);
    if(t>=420+i%4*18&&t<700&&!r.shifts.includes(day())) return ['work',g.place,g.job];
    if(t>=720&&t<840&&r.bought!==day()&&r.coins>=items.find(n=>n.id===g.item).buy)
      return ['buy','花间杂货铺','挑选礼物'];
    if(festival&&r.attended!==festival.key&&(i+day())%Math.max(1,members.size)<3&&t<festival.end*60-10)
      return ['festival',festival.place,festival.title];
    if(t>=900&&t<990&&r.socialNeed>=40) return ['rest','青叶咖啡馆','下午茶'];
    if(t>=1110&&t<1200&&r.socialNeed>=40) return ['rest','琥珀酒馆','晚间小聚'];
    if(w.weather==='大雨'&&w.mode!=='auto'&&(i+day())%3!==0)
      return ['rest',i%2?'青叶咖啡馆':'钟楼书屋','避雨'];
    return null;
  }
  function act(a) {
    const r=a.r;
    if(!reserved(a)&&clock()>=360&&clock()<1260&&(r.wait>Math.floor(w.minutes)||a.speech||r.plan.length)) return false;
    const task=daily(a);
    if(!task) {a.outing=null;return false;}
    const [kind,name,label]=task,p=place(name);
    if(r.inside===name&&(kind==='rest'||kind==='visit')) return true;
    if(Math.hypot(a.walker.cell.x-p.x,a.walker.cell.y-p.y)>3.5) {
      if(a.outing?.retry>Math.floor(w.minutes)) return false;
      move(a,p);
      a.outing={label,retry:Math.floor(w.minutes)+6};
      return true;
    }
    a.outing=null;
    r.inside=map.doors.includes(p)?name:'';
    if(kind==='visit'||kind==='rest') return true;
    r.wait=Math.floor(w.minutes)+35;
    if(kind==='work') {
      r.shifts=[...r.shifts,day()].slice(-7);
      const milestone=progress(r)===3;
      r.coins=Math.min(100000,r.coins+(milestone?30:14));
      note(a.role.name+'在'+name+label+(milestone?'，完成了这周的目标！':'，赚了 14 金币。'));
      if(milestone) {remember(a,'这周第三次在'+name+label+'，完成了自己的目标。');feel(r,12,0);}
    } else if(kind==='buy') {
      const item=items.find(n=>n.id===goal(r).item);
      r.bought=day();r.coins-=item.buy;
      r.bag[item.id]=Math.min(Number.MAX_SAFE_INTEGER,(r.bag[item.id]||0)+1);
      note(a.role.name+'在杂货铺买了'+item.name+'。');
    } else {
      r.attended=festival.key;
      feel(r,5,-12);
      const friend=[...members.values()].find(b=>b!==a&&free(b)&&!b.walker.walking&&
        b.r.attended===festival.key&&b.r.inside===r.inside&&Math.hypot(b.walker.cell.x-p.x,b.walker.cell.y-p.y)<=3.5);
      if(friend) {
        for(const [person,other] of [[a,friend],[friend,a]]) {
          const rel=bond(person,other.id);
          rel.score=Math.min(100,rel.score+2);
          remember(person,'第 '+(day()+1)+' 天，在'+name+'和'+other.role.name+'一起参加了「'+label+'」。');
        }
        speak(a,friend.role.name+'，你也来啦！');
        if(!friend.speech) speak(friend,festival.line);
      } else speak(a,festival.line,true);
      note(a.role.name+'来到了「'+label+'」。');
    }
    changed=true;
    return true;
  }
  // 一批居民同时到场时，只写一次世界快照。
  let changed=false;
  function flush() {if(changed) {changed=false;persist();}}
  return {tick,act,flush,answer,visitor,ready,reserved,schedule,active,goal,progress};
};

// 告示牌只提供今天可见的场次，参与和礼物领取都在存档端结算。
window.createTownBulletin=function(context,icons,go) {
  const {on,root,life,escape:esc,data,resetInput,redraw,flash}=context;
  const {world:w,routine}=life,map=window.townMap;
  const dlg=root.querySelector('.town-bulletin'),chip=root.querySelector('.town-today');
  const item=id=>data.townShop.items.find(i=>i.id===id);
  const near=f=>{
    const p=map.places.find(p=>p.name===f.place),pos=life.hero.walker.position;
    return f.indoor?w.room?.name===p.name:!w.room&&Math.hypot(pos.x-p.x,pos.y-p.y)<=2;
  };
  const done=key=>w.stamps?.includes(key);
  const action=(key,label,cls='gold')=>`<button class="${cls}" data-choice="${key}">${label}</button>`;
  let busy=false,previous='';
  function update() {
    const f=routine.active(),v=routine.visitor();
    const title=v?(w.visit.status==='waiting'?'收到邀约':'见面约定'):f?f.title:'今日活动';
    const cat=map.stray(w);
    const text=(cat&&!v?'寻猫启事':title)+(v||cat?' ›':f&&done(f.key)?' ✓':' ›');
    if(previous===text) return;
    previous=text;
    chip.innerHTML=(icons[v?'invite':cat?'log':f?.reward||'log']||'')+'<span>'+text+'</span>';
  }
  function show() {
    resetInput();
    const day=Math.floor(w.minutes/1440)+1;
    const visitor=routine.visitor(),v=w.visit;
    const waiting=v?.status==='waiting';
    const atHome=v&&w.room?.name===v.place;
    let message='';
    if(visitor) {
      const date=v.place==='青叶咖啡馆';
      const gift=item(v.gift);
      message=`<article class="current"><strong>${esc(visitor.role.name)} · ${date?'咖啡馆约会':'上门做客'}</strong>
        <p>${waiting?(date?'今天想单独和你喝杯咖啡，有空吗？':'我想来你的小屋坐坐，可以吗？'):'约在'+v.place+'见面。'} 21:00 前</p>
        ${gift?`<div class="town-visit-gift">${icons[gift.id]||''}给你准备了${esc(gift.name)} × 1 · 见面时送出</div>`:''}
        <footer>${action('pass',waiting?'婉拒':'取消约定','')}${waiting?action('yes','答应'):
          !atHome?action('route','前往'+v.place):visitor.r.inside===v.place?action('visit','一起坐坐'):action('close','返回场景等候')}</footer></article>`;
    }
    const cat=map.stray(w);
    if(cat) message+=`<article class="current"><small>临时事件 · ${cat.end}:00 前</small><strong>迷路的小橘猫</strong>
      <p>${cat.name}有只橘猫一直在叫，项圈上好像写着地址。</p>
      <footer>${icons.flowers}野花束 × 1${catNear()?action('cat','送它回家'):action('find','去找小猫')}</footer></article>`;
    const rows=routine.schedule().map(f=>{
      const finished=done(f.key),here=near(f);
      const state=finished?'已参加':f.ended?'已结束':!f.active?'未开始':here?'正在现场':'进行中';
      const time=n=>String(n).padStart(2,'0')+':00';
      return `<article class="${f.active?'current':''}"><small>${time(f.start)} – ${time(f.end)} · ${state}</small>
        <strong>${f.title}</strong>　${f.place}${f.indoor?' · 室内':''}<p>${f.story}</p>
        <footer>${icons[f.reward]||''}<span>${item(f.reward).name} × 1</span>
        ${f.active&&!finished?action(here?'play':'go',here?f.verb:'前往活动'):''}</footer></article>`;
    }).join('');
    dlg.innerHTML=`<header><strong>小镇告示</strong> 第 ${day} 天 ${action('close','×','')}</header>
      <div class="town-body">${message}${rows}</div>`;
    if(!dlg.open) dlg.showModal();
  }
  async function settle(kind,title) {
    if(busy) return;
    busy=true;
    try {
      const line=await life.participate(kind,title);
      dlg.close();if(line) flash(line);
    } catch(e){flash(e.message);dlg.close();}
    finally {busy=false;redraw();}
  }
  function play(f) {
    const prompts=['摘下三朵野花','给三只面包刷蜂蜜','找到三罐蜂蜜','摆好三份饼干','挑出三份茶点','选出三个红苹果','点亮三盏星灯','翻开三本手记','接住三颗星星'];
    const reward=f.reward,targets=[true,true,true,false,false,false];
    for(let i=5;i>0;i--){const j=Math.floor(Math.random()*(i+1));[targets[i],targets[j]]=[targets[j],targets[i]];}
    const light='<svg viewBox="0 0 16 16" aria-hidden="true" shape-rendering="crispEdges"><path fill="#573336" d="M7 0h2v2h3v2h2v8h-3v2H9v2H7v-2H5v-2H2V4h2V2h3z"/><path fill="#e85b40" d="M3 5h10v6H3z"/><path fill="#ffce63" d="M5 3h6v1H5zM5 12h6v1H5zM6 5h4v6H6z"/><path fill="#fff7b0" d="M7 6h2v4H7z"/></svg>';
    const mark=f.index===6?light:f.index===8?'✦':icons[reward];
    dlg.querySelector('.town-body').scrollTop=0;
    dlg.querySelector('.town-body').innerHTML=`<article class="current"><strong>${f.title}</strong>
      <p>${prompts[f.index]} · <output>0 / 3</output></p>
      <div class="town-picks">${targets.map((hit,i)=>`<button aria-label="${hit?'选择目标':'其他物品'}" data-pick="${i}">${hit?mark:icons[['bread','flowers','apple','book'].filter(id=>id!==reward)[i%3]]}</button>`).join('')}</div>
      <small>选对三次即可完成，参与活动的居民也会记住这次相聚。</small></article>`;
    let count=0;
    const grid=dlg.querySelector('.town-picks');
    grid.onclick=e=>{
      const b=e.target.closest('button');
      if(!b||b.disabled||busy) return;
      if(!targets[b.dataset.pick]) {b.classList.add('miss');return;}
      b.disabled=true;
      dlg.querySelector('output').textContent=++count+' / 3';
      if(count===3) settle('festival',f.title);
    };
  }
  function close(){if(!dlg.open)return false;if(!busy)dlg.close();return true;}
  on(dlg,'cancel',e=>{if(busy)e.preventDefault();});
  on(dlg,'click',e=>{
    const key=e.target.closest('[data-choice]')?.dataset.choice;
    if(!key||busy) return;
    if(key==='close') return close();
    if(w.paused) {close();flash('请先继续游戏');return;}
    try {
      if(key==='pass') {routine.answer(false);show();return;}
      if(key==='find') {close();go(map.stray(w));return;}
      if(key==='cat') {settle('cat');return;}
      if(key==='visit') {settle('visit');return;}
      if(key==='play') {play(routine.active());return;}
      if(key==='yes') routine.answer(true);
      const p=key==='go'?routine.active().place:w.visit.place;
      close();
      if(w.room?.name!==p) go(map.places.find(d=>d.name===p));
    } catch(err){close();flash(err.message);}
  });
  function catNear() {
    const cat=map.stray(w),p=life.hero.walker.position;
    return cat&&!w.room&&Math.hypot(cat.x-p.x,cat.y-p.y)<=2;
  }
  function paintCat(c,coord,clock) {
    const cat=map.stray(w);
    if(!cat) return;
    c.save();c.translate(coord(cat.x),coord(cat.y));
    const sprite=['.xx.....xx.','.xox...xox.','.xooxxxoox.','xooobobooox','xoxoooooxox','xoxowwwoxox','.xwwwbwwwx.','..xrrrrrx..','..xoowwox..','..xoowwox..','.xoowwwoox.','.xxxxxxxxx.'];
    const colors={x:'#452832',o:'#ffa747',r:'#de4851',w:'#fff1cc',b:'#ad5929'};
    c.fillStyle='#482d4066';c.fillRect(-7,0,16,3);
    for(let i=0;i<7;i++) {
      c.fillStyle=colors.x;c.fillRect(3+i,-1-(i>>1)+Math.round(Math.sin(clock*5+i*.5)),3,3);
      c.fillStyle=colors.o;c.fillRect(4+i,-(i>>1)+Math.round(Math.sin(clock*5+i*.5)),2,1);
    }
    sprite.forEach((row,j)=>[...row].forEach((v,i)=>{if(colors[v]){c.fillStyle=colors[v];c.fillRect(i-5,j-10,1,1);}}));
    c.translate(0,Math.round(Math.sin(clock*4)));
    c.fillStyle=colors.x;c.fillRect(-2,-23,5,10);c.fillStyle='#ffdc68';c.fillRect(-1,-22,3,5);c.fillRect(-1,-16,3,2);
    c.restore();
  }
  function paint(c,coord,clock) {
    const f=routine.active();
    if(!f) return;
    const p=map.places.find(p=>p.name===f.place);
    c.save();c.translate(coord(p.x),coord(p.y));
    const box=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
    const night=f.start===18;
    for(const side of [-1,1]) {
      const x=side*27;
      box(x-2,-27,4,29,'#522e32');box(x-1,-26,2,26,'#df9854');
      box(x-6,-30,12,11,'#703939');box(x-5,-29,10,8,night?'#ffa748':'#e45b49');
      box(x-3,-29,5,7,'#fff0a2');box(x-2,-32,4,2,'#6c4133');
      for(let i=0;i<6;i++) {
        const y=Math.floor((i*11+clock*8)%46);
        box(side*(16+i*5),-40+y,2,2,i%2?'#ffdd78':'#fff5c5');
      }
    }
    for(let i=-26;i<27;i++) box(i,-26-Math.round(i*i/160),1,1,'#713b30');
    for(let i=-20;i<=20;i+=8) for(let j=0;j<5;j++)
      box(i-2+(j>>1),-26-Math.round(i*i/160)+j,5-2*(j>>1),1,['#ffdb65','#fa795a','#59cca5'][(i+20)/8%3]);
    if(f.index===8) for(let i=0;i<4;i++) for(let k=0;k<9;k++){
      const t=(clock*50+i*37)%145;
      box(Math.round(80-t+k),Math.round(t/2-120+i*12-k/2),2,1,k<3?'#fff7bf':'#b1e3eb88');
    }
    c.restore();
  }
  const onSite=()=>{const f=routine.active();return f&&near(f)&&!done(f.key)?f:null;};
  return {update,show,close,paint,paintCat,catNear,onSite,visit:()=>settle('visit'),service:()=>settle('service'),get open(){return dlg.open||busy;}};
};
