window.createTownFarm=function(context,shop,navigate) {
  'use strict';
  const {root,life,data,escape:esc,on,redraw,resetInput}=context;
  const {world:w}=life, {icons}=shop;
  const cfg=data.townShop.farmRules;
  const {crops,rates,size}=cfg;
  const dlg=root.querySelector('.town-farm');
  const get=selector=>dlg.querySelector(selector);
  const cropOf=id=>crops.find(c=>c.id===id);
  const owned=c=>w.inventory[c.seed]||0;
  const active=j=>j.state==='working'||j.state==='pending';
  const reserved=i=>w.farm.jobs.find(j=>active(j)&&j.cells.includes(i));
  const readyAt=p=>p.planted+cropOf(p.crop).days*1440;
  const mature=p=>p?.crop && readyAt(p)<=w.minutes;
  const freeCount=()=>w.farm.plots.filter((p,i)=>p&&!p.crop&&!reserved(i)).length;
  const amount=n=>n.toLocaleString('zh-CN')+' 金币';
  const timeLeft=target=>{
    const t=Math.max(0,Math.ceil(target-w.minutes));
    return (t>=1440?Math.floor(t/1440)+' 天 ':'')+(t%1440>=60?Math.floor(t%1440/60)+' 小时 ':'')+t%60+' 分';
  };
  const lock='<svg class="farm-lock" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M5 8V5a3 3 0 1 1 6 0v3" stroke="currentColor" stroke-width="2"/><rect x="3" y="7" width="10" height="8" rx="2" fill="currentColor"/><path d="M8 10v3" stroke="#3c503b" stroke-width="2"/></svg>';
  const tabNames={publish:'发布委托',jobs:'委托记录'};
  const near=()=>!life.hero.walker.walking && window.townMap.nearFarm(life.hero.walker.position);
  const kinds={plant:'种植',fish:'钓鱼'};
  let tab='field',cell=cfg.initial[0],seed=crops[0].id,kind='plant',days=1,count=1,busy=false;
  const button=(action,text,disabled=false)=>`<button data-farm="${action}" ${disabled?'disabled':''}>${text}</button>`;
  function detail() {
    const p=w.farm.plots[cell],j=reserved(cell);
    const head='<div class="farm-location">第 '+(Math.floor(cell/size)+1)+' 行 · 第 '+(cell%size+1)+' 列</div>';
    if(!p) return head+lock+'<b>尚未开垦</b><p>解锁后可反复种植。每格独立购买，不用按顺序开垦。</p>'+
      button('unlock',w.playerMoney<cfg.unlock?'还差 '+amount(cfg.unlock-w.playerMoney):amount(cfg.unlock)+' 解锁',w.playerMoney<cfg.unlock);
    if(j) return head+icons[j.crop]+'<b>'+esc(j.name||'等待接单')+' · '+cropOf(j.crop).name+'</b><p>这格已为种植委托 #'+j.id+
      ' 预留，居民会自动播种和收获。</p>'+button('jobs','查看委托');
    if(p.crop) {
      const c=cropOf(p.crop),ready=mature(p);
      return head+icons[ready?c.id:'sprout']+'<b>'+c.name+(ready?' · 已成熟':' · 生长中')+'</b>'+
        '<p>出售单价 '+amount(c.sell)+'</p><progress max="'+c.days*1440+'" value="'+Math.max(0,w.minutes-p.planted)+'"></progress>'+
        (ready?button('harvest','收获 '+c.name):'<small>还需 '+timeLeft(readyAt(p))+'</small>');
    }
    return head+'<b>选择种子</b><div class="farm-seeds">'+crops.map(c=>
      `<button data-seed="${c.id}" aria-pressed="${c.id===seed}">${icons[c.seed]}<span>${c.name}<small>${c.days} 天成熟 · 售 ${c.sell} 金币</small></span><strong>×${owned(c)}</strong></button>`).join('')+
      '</div>'+(owned(cropOf(seed))?button('plant','播种 · 消耗 1 袋'):button('shop','前往商店购买种子'));
  }
  function field() {
    const plots=w.farm.plots;
    const ready=plots.filter((p,i)=>mature(p)&&!reserved(i)).length;
    const tiles=plots.map((p,i)=>{
      const j=reserved(i);
      const state=!p?'locked':j?'assigned':mature(p)?'ripe':p.crop?'growing':'soil';
      const label=!p?'未解锁':j?'已委托':p.crop?cropOf(p.crop).name+(mature(p)?'已成熟':'生长中'):'空地';
      const symbol=!p?lock:p.crop?icons[mature(p)?p.crop:'sprout']:j?icons[j.crop+'Seed']:'＋';
      return `<button data-cell="${i}" class="${state}" aria-pressed="${cell===i}" title="${label}"
        aria-label="第 ${i+1} 格，${label}">${symbol}${j?'<small>托</small>':''}</button>`;
    }).join('');
    return `<div class="farm-layout">
      <div><div class="farm-summary"><b>已开垦 ${plots.filter(Boolean).length} / ${plots.length} 格</b><span>成熟 ${ready} 格</span></div>
        <div class="farm-field">${tiles}</div>
        <div class="farm-foot">${button('shop','种子商店')}${button('all','全部收获 · '+ready,!ready)}</div>
      </div>
      <div class="farm-paper">${detail()}</div></div>`;
  }
  function stepper(key,n,max,unit) {
    return `<div class="farm-step">${button(key+'-','−',n<=1)}<b>${n} ${unit}</b>${button(key+'+','＋',n>=max)}</div>`;
  }
  function publish() {
    const planting=kind==='plant',c=cropOf(seed);
    const cost=days*rates[kind],need=Math.ceil(days/c.days)*count,free=freeCount();
    const error=planting&&free<count?'空闲地块不足':planting&&owned(c)<need?'还缺 '+(need-owned(c))+' 袋种子':
      cost>w.playerMoney?'还差 '+amount(cost-w.playerMoney):'';
    return `<div class="farm-layout">
      <div class="farm-form">
        <div class="farm-kinds">${Object.keys(kinds).map(k=>`
          <button data-kind="${k}" aria-pressed="${k===kind}">${icons[k==='plant'?'radish':'carp']}
            <span>${kinds[k]}委托<small>${rates[k]} 金币 / 天</small></span></button>`).join('')}</div>
        <div class="farm-line">委托天数${stepper('days',days,cfg.maxDays,'天')}</div>
        ${planting?`<div class="farm-line">种植面积${stepper('count',count,cfg.maxPlots,'格')}</div>
        <div class="farm-pick">${crops.map(i=>`<button data-seed="${i.id}" aria-pressed="${i.id===seed}">
          ${icons[i.id]}<span>${i.name}</span><small>有 ${owned(i)} 袋</small></button>`).join('')}</div>
        <p>空闲 ${free} 格。每 ${c.days} 天收一次，到期时未成熟的作物会留在地里，之后可自行收获。</p>`:
        `<p>居民会前往东木桥，每工作满 1 天送回 ${cfg.fishCount} 条常见或少见的河鱼。鱼获直接存入你的背包。</p>`}
      </div>
      <div class="farm-paper">
        <div class="farm-location">委托清单</div><b>${kinds[kind]}委托 · ${days} 天</b>
        <span>每日工钱 ${rates[kind]} 金币</span>
        ${planting?`<span>预留 ${count} 格 · ${c.name}种子 × ${need}</span>`:`<span>预计交付 ${cfg.fishCount*days} 条鱼</span>`}
        <strong>合计 ${amount(cost)}</strong>
        <p>发布时预付。每单由一位空闲居民承接，从接单起计算游戏日。接单前撤回全额退还。</p>
        <small>当前空闲 ${life.idleResidents().length} 人 · ${w.paused?'已暂停，继续后接单':'无人空闲时自动排队'}</small>
        ${button('post',error||'确认发布',!!error)}
        ${planting&&owned(c)<need?button('shop','前往种子商店'):''}
      </div>
    </div>`;
  }
  function jobs() {
    const jobs=[...w.farm.jobs].reverse().sort((a,b)=>Number(active(b))-Number(active(a)));
    if(!jobs.length) return '<div class="farm-empty">'+icons.sprout+'<b>还没有委托</b><p>发布种植或钓鱼委托，空闲的居民会自动接单。</p>'+button('publish','发布委托')+'</div>';
    return '<div class="farm-jobs">'+jobs.map(j=>{
      const plant=j.kind==='plant',running=j.state==='working';
      const suffix={pending:'等待接单',working:'进行中',done:'已完成',ended:'居民离开 · 已退余款'}[j.state];
      const progress=running?Math.max(0,w.minutes-j.start)/1440:j.done;
      return `<div class="farm-job">${icons[plant?j.crop:'carp']}<div>
        <b>#${j.id} ${kinds[j.kind]} · ${plant?cropOf(j.crop).name+' '+j.cells.length+' 格 · ':''}${j.days} 天</b>
        <span>${esc(j.name||'待接单')} · ${suffix} · ${amount(rates[j.kind]*j.days)}</span>
        ${running?`<progress max="${j.days}" value="${progress}"></progress><small>剩余 ${timeLeft(j.start+j.days*1440)}</small>`:''}
        <small>已交付 ${j.amount} ${plant?'份作物':'条鱼'}</small>
      </div>${j.state==='pending'?'<button data-cancel="'+j.id+'">撤回</button>':''}</div>`;
    }).join('')+'</div>';
  }
  function render(message='') {
    const fieldView=tab==='field';
    const title=fieldView?'风谷农场':'委托';
    dlg.setAttribute('aria-label',title);
    dlg.innerHTML=`<div class="farm-head">${fieldView?icons.wheat:icons.book}<b>${title}</b><span class="town-money">${amount(w.playerMoney)}</span>
      <button data-farm="close" aria-label="关闭${title}">×</button></div>
      ${fieldView?'':`<div class="shop-tabs">${Object.entries(tabNames).map(([id,name])=>`<button data-farm="${id}" aria-pressed="${id===tab}">${name}</button>`).join('')}</div>`}
      ${tab==='field'?field():tab==='publish'?publish():jobs()}
      <div class="farm-notice" role="status"></div>`;
    get('.farm-notice').textContent=message;
  }
  function show(view='field') {
    if(life.farmBusy || dlg.open || (view==='field'&&!near())) return;
    resetInput();tab=view;seed=(crops.find(owned)||crops[0]).id;
    render();dlg.showModal();dlg.scrollTop=0;
  }
  function close() {
    if(!dlg.open) return false;
    if(!busy) dlg.close();
    return true;
  }
  on(dlg,'cancel',e=>{if(busy)e.preventDefault();});
  on(dlg,'close',redraw);
  on(dlg,'click',async e=>{
    const btn=e.target.closest('button');
    if(!btn||busy) return;
    const {farm:action,cell:index,seed:id,kind:type,cancel}=btn.dataset;
    let op,args={};
    if(index!==undefined) cell=Number(index);
    else if(id) seed=id;
    else if(type) kind=type;
    else if(cancel) {op='cancel';args.id=Number(cancel);}
    else if(action==='close') {close();return;}
    else if(action==='shop') {
      close();
      if(shop.near()) shop.show('seed');else navigate(data.townShop,'seed');
      return;
    }
    else if(action in tabNames) tab=action;
    else if(action==='days-'||action==='days+') days+=action==='days+'?1:-1;
    else if(action==='count-'||action==='count+') count+=action==='count+'?1:-1;
    else if(action==='post') {op='publish';args={kind,days,count,crop:seed};}
    else if(action==='all') op='harvest';
    else {op=action;args={cell,crop:seed};}
    if(!op) {render();return;}
    busy=true;
    dlg.querySelectorAll('button').forEach(b=>b.disabled=true);
    try {
      const message=await life.farmAction(op,args);
      if(op==='publish') tab='jobs';
      render(message);redraw();
    } catch(err) {render(err.message);}
    finally {busy=false;}
  });
  // 地图上的田块与管理页共用同一组格子。原有农田范围为 10 × 5 个地图格。
  function paint(ctx) {
    const rect=(x,y,width,height,color)=>{ctx.fillStyle=color;ctx.fillRect(x,y,width,height);};
    rect(224,80,160,80,'#945731');
    const colors={radish:'#ff6a74',wheat:'#ffdc63',tomato:'#ff453b',pumpkin:'#ff9a32'};
    w.farm.plots.forEach((p,i)=>{
      const x=226+i%6*26,y=81+Math.floor(i/6)*13;
      rect(x,y,25,12,p?'#d58b4e':'#9caa58');
      for(const dx of [3,11,19]) {
        rect(x+dx-1,y+2,5,9,p?'#ab6435':'#889949');
        if(!p?.crop) continue;
        rect(x+dx,y+3,4,4,'#487538');rect(x+dx-1,y+2,3,2,'#a7df57');
        if(mature(p)) rect(x+dx,y+6,4,4,colors[p.crop]);
      }
    });
  }
  return {show,near,showTasks:()=>show(w.farm.jobs.some(active)?'jobs':'publish'),close,paint,get open(){return dlg.open;}};
};
