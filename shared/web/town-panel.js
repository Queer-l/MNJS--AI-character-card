window.createTownPanel = function (context) {
  'use strict';
  const {root,life,art,data,call,escape:esc,flash,go,on,resetInput,redraw}=context;
  const dlg=root.querySelector('.town-desk:not(.town-bulletin,.town-dining)'), map=window.townMap;
  const {world:w,members}=life;
  const get=s=>dlg.querySelector(s);
  const modes={local:'离线生活',manual:'仅玩家交谈时请求',auto:'自主规划与交谈'};
  const options=(pairs,value)=>pairs.map(([v,k])=>`<option value="${esc(v)}" ${v===value?'selected':''}>${esc(k)}</option>`).join('');
  const places=map.places.map(p=>[p.name,p.name]);
  const time=m=>'第 '+(1+Math.floor(m/1440))+' 天 '+String(Math.floor(m/60)%24).padStart(2,'0')+':'+String(Math.floor(m)%60).padStart(2,'0');
  const label=b=>b?.conflict?'有矛盾':b?.score>=45?'挚友':b?.score>=15?'朋友':b?.score>0?'相识':'初识';
  let selected, version=-1, approach, taskContent;
  const story=window.createTownStory(context,{time,label,details:a=>show('detail',a)});
  const names=['邀请','居民','任务','见闻','世界'];
  const tabs=['invite','people','tasks','log','world'];
  const btn=(action,title,id='',css='')=>`<button type="button" class="${css}" data-do="${action}" data-id="${esc(id)}">${esc(title)}</button>`;
  const mood=r=>r.mood>=80?'愉快':r.mood>=55?'舒畅':r.mood>=35?'平静':'低落';
  const need=r=>r.socialNeed>=80?'很想找人聊聊':r.socialNeed>=55?'想找个伴':r.socialNeed>=30?'随缘交谈':'享受独处';
  const badge=a=>life.atTable(a.id)?(a.walker.walking?'前往游戏小屋':'等待开局'):
    life.jobFor(a.id)?(life.jobFor(a.id).kind==='plant'?'种植委托中':'钓鱼委托中'):
    a.pending?'正在思考':a.r.inside?'在'+esc(a.r.inside):a.outing?esc(a.outing.label):a.walker.walking?'移动中':a.speech?.solo?'自言自语':a.speech?'交谈中':'休息中';
  function feelings(r) {
    return `<div class="town-feelings">
      <div><b>心情 · ${mood(r)}</b><span>${r.mood}</span><progress aria-label="心情" value="${r.mood}" max="100"></progress></div>
      <div><b>社交需求 · ${need(r)}</b><span>${r.socialNeed}</span><progress aria-label="社交需求" value="${r.socialNeed}" max="100"></progress></div>
    </div><small>独处久了会想找人聊天。交谈、赠礼、和好和一起玩游戏能改善心情，争执会让心情变差。</small>`;
  }
  function feed(list) {
    return list.map(e=>{
      const who=e.kind==='group'?esc(e.speaker)+' · '+esc(e.place)+'围聊':
        e.kind==='mutter'?esc(e.speaker)+' · 自言自语':e.speaker?esc(e.speaker)+' → '+esc(life.name(e.to)):'';
      return `<article><small>${time(e.at)} ${who}</small><div>${esc(e.line)}</div></article>`;
    }).join('')||'<p>暂时没有记录。</p>';
  }
  function newsTabs(publicView) {
    return `<div class="town-news-tabs">
      ${btn('log','全部见闻','',publicView?'':'active')}
      ${btn('public','公共动态','',publicView?'active':'')}
    </div>`;
  }
  function publicFeed(events) {
    return events.slice().reverse().map(e=>`<article>
      <small>${time(e.at)} · ${esc(e.kind)}${e.place?' · '+esc(e.place):''}</small>
      <div>${esc(e.line)}${e.times>1?'（共 '+e.times+' 次）':''}</div>
    </article>`).join('')||'<p>暂无公共动态。</p>';
  }
  function publicPage({shared,entries}) {
    const {activity,farm,tasks,shop,playerAssets,recentEvents,previousDays}=shared;
    const assets=playerAssets?`${playerAssets.coins} 金币 · ${esc(playerAssets.items.join('、')||'空背包')}`:'未公开';
    return newsTabs(true)+`<div class="town-news">
      <small>以下近况会随本世界的居民请求发送。私人对话原文、自言自语和个人记忆不进入公共动态。</small>
      <h3>小镇现状</h3>
      <dl><dt>居民</dt><dd>${esc(activity)}</dd><dt>农场</dt><dd>${esc(farm)}</dd>
        <dt>委托</dt><dd>待接单 ${tasks.pending} · 进行中 ${tasks.working} · 每日工钱为${esc(tasks.dailyPay)}
          ${tasks.listings.map(s=>'<small>'+esc(s)+'</small>').join('')}</dd>
        <dt>玩家财物</dt><dd>${assets}</dd></dl>
      <details><summary>${esc(shop.name)} · 公开价格</summary><small>${esc(shop.unit)}</small><p>${esc(shop.prices)}</p></details>
      ${previousDays.length?`<h3>往日简报</h3>${previousDays.map(s=>'<p>'+esc(s)+'</p>').join('')}` : ''}
      <h3>近期公共事件</h3>
      <small>取最近 48 个游戏小时内的最多 12 条，同类日常活动最多 2 条。</small>
      <div class="town-feed">${publicFeed(recentEvents)}</div>
      ${entries.length>recentEvents.length?`<details><summary>全部公共记录（${entries.length}）</summary>
        <div class="town-feed">${publicFeed(entries)}</div></details>`:''}
    </div>`;
  }
  function avatar(role) {
    return `<canvas width="36" height="36" data-face="${esc(role.id)}"></canvas>`;
  }
  function paint() {
    for(const c of dlg.querySelectorAll('[data-face]')) {
      const role=data.roles.find(r=>r.id===c.dataset.face);
      if(!role) continue;
      const look=life.actor(role.id)?.look||window.townPixels.appearance(role);
      const draw=()=>{
        const ctx=c.getContext('2d');
        ctx.clearRect(0,0,36,36);
        ctx.save();ctx.translate(18,29);
        window.townPixels.draw(ctx,art,look,'move','down',0);ctx.restore();
      };
      draw();
      if(look.img&&!look.img.complete) look.img.addEventListener('load',draw,{once:true});
    }
  }
  function invite() {
    if(!data.roles.length) return '<p>角色库还是空的。请先到应用广场导入 PNG 或 JSON 角色卡，再回来邀请。</p>'+btn('import','打开应用广场','','gold');
    const choices=data.roles.map(r=>{
      const resident=members.has(r.id);
      return `<label class="town-choice" data-search="${esc(r.name.toLowerCase())}">
        <input type="checkbox" name="guest" value="${esc(r.id)}" ${resident?'disabled checked':''}>
        ${avatar(r)}<span><b>${esc(r.name)}</b><small>${resident?'已入住':esc(r.description?.slice(0,56)||'点击选择')}</small></span></label>`;
    }).join('');
    return `<form data-form="invite"><p>邀请后出现在你身边，记忆从本世界开始。</p>
      <input type="search" placeholder="搜索角色卡" aria-label="搜索角色卡">
      <div class="town-list">${choices}</div><footer>${btn('import','导入新卡')}<button class="gold" type="submit" disabled>邀请入住</button></footer></form>`;
  }
  function graph(center=life.hero) {
    const all=[life.hero,...members.values()];
    const link=a=>center.r?.bonds.find(b=>b.id===a.id)||a.r?.bonds.find(b=>b.id===center.id);
    const nodes=all.filter(a=>a!==center).sort((a,b)=>Math.abs(link(b)?.score||0)-Math.abs(link(a)?.score||0)).slice(0,8);
    const points=nodes.map((a,i)=>{
      const angle=2*Math.PI*i/nodes.length-Math.PI/2;
      const b=link(a),color=b?.conflict?'#ff9678':b?.score>=15?'#ffda83':b?'#93ddbc':'#729386';
      return {a,x:50+38*Math.cos(angle),y:50+38*Math.sin(angle),b,color};
    });
    const node=(a,x,y,color)=>`<button data-do="graph" data-id="${esc(a.id)}" style="left:${x}%;top:${y}%;border-color:${color}">${esc(a.role.name)}</button>`;
    return `<div class="town-line">${btn('people','居民列表')}<b>关系图谱</b></div>
      <p>点击名字切换视角 · 每次显示最多八人</p>
      <select aria-label="关系图谱中心" data-center>${options(all.map(a=>[a.id,a.role.name]),center.id)}</select>
      <div class="town-graph"><svg viewBox="0 0 100 100" aria-hidden="true">${points.map(({x,y,b,color})=>
        `<path d="M50 50L${x} ${y}" stroke="${color}" stroke-width=".65" ${b?'':'stroke-dasharray="1 2"'}/>`).join('')}</svg>
        ${node(center,50,50,'#fff4ca')}${points.map(({a,x,y,color})=>node(a,x,y,color)).join('')}</div>
      ${points.map(({a,b,color})=>`<div class="town-row"><span style="color:${color}">◆ ${esc(a.role.name)}</span>${b?label(b)+' · '+b.score:'尚未结识'}${a.r?btn('detail','资料',a.id):''}</div>`).join('')}`;
  }
  on(dlg,'change',e=>{if(e.target.matches('[data-center]')) show('graph',life.actor(e.target.value));});
  function people() {
    if(!members.size) return '<p>还没有居民。邀请你喜欢的角色一起生活吧。</p>'+btn('invite','＋ 邀请角色','','gold');
    return btn('graph','关系图谱')+'<p>点击居民交谈或查看记忆。距离较远时可自动走到对方身边。</p>'+
      [...members.values()].map(a=>`<div class="town-row">${avatar(a.role)}
        <span><b>${esc(a.role.name)}</b><small>${badge(a)} · 相距 ${Math.ceil(life.distance(a))} 格 · ${esc(a.r.home)}</small>
          <small class="town-spirits">${mood(a.r)} · ${need(a.r)}</small></span>
        ${btn('detail','资料',a.id)}${btn('meet',life.distance(a)>6||!life.together(a)?'前往':'交谈',a.id,'gold')}</div>`).join('');
  }
  function plotFields(plot) {
    const styles=['治愈日常','慢热恋爱','轻松喜剧','悬疑推理','奇幻冒险'];
    const field=(name,title,limit,rows,value,example)=>`<label>${title}<span data-length="${name}">${value?.length||0} / ${limit}</span>
      <textarea name="${name}" rows="${rows}" maxlength="${limit}" placeholder="${example}">${esc(value||'')}</textarea></label>`;
    return `<section class="town-plot" aria-label="主线剧情引导">
      <h3><svg aria-hidden="true" width="23" height="20" viewBox="0 0 18 16" shape-rendering="crispEdges">
        <path fill="#9c603b" d="M0 3h18v12H0z"/><path fill="#ffe6b0" d="M1 1h6v1h2v12H7v-1H1zm16 0h-6v1H9v12h2v-1h6z"/>
        <path fill="#cc975e" d="M8 2h2v12H8zM3 5h4v1H3zm0 3h4v1H3zm8-3h4v1h-4z"/>
        <path fill="#ce6657" d="M12 7h3v8h-1v-1h-1v1h-1z"/></svg>主线剧情引导</h3>
      <small>写下想体验的故事。已解锁的目标会出现在「任务」里，居民会在日常交谈中演绎剧情。</small>
      <label>主线风格<input name="plotStyle" maxlength="120" value="${esc(plot?.style||'')}" placeholder="可自由组合，例如山间民俗、轻悬疑、慢节奏"></label>
      <div class="town-tones">${styles.map(s=>`<button type="button" data-tone="${s}">${s}</button>`).join('')}</div>
      ${field('plotDirection','想看的走向',1600,3,plot?.direction,'例如，想和苏清晏一起筹办夏日集市，从互相试探到逐渐信任。让居民也有自己的打算。')}
      ${field('plotAvoid','不想发生的情节',800,2,plot?.avoid,'例如，不要失忆、强制分离或突然离开小镇。')}
      <small class="town-plot-state"></small>
      <small>首次开启、修改引导和每 7 个游戏日会更新剧情。每期至少 10 个任务，前置条件满足后立即解锁。也可在「任务」中手动更新。每次更新计入模型请求上限，三项留空可关闭主线。</small>
    </section>`;
  }
  function plotState(form) {
    const {plotStyle,plotDirection,plotAvoid,mode,limit}=form.elements;
    const tones=plotStyle.value.split(/[、，,]/).map(s=>s.trim());
    for(const b of form.querySelectorAll('[data-tone]')) b.setAttribute('aria-pressed',String(tones.includes(b.dataset.tone)));
    for(const el of form.querySelectorAll('[data-length]')) {
      const input=form.elements.namedItem(el.dataset.length);
      el.textContent=input.value.length+' / '+input.maxLength;
    }
    const set=[plotStyle,plotDirection,plotAvoid].some(el=>el.value.trim());
    form.querySelector('.town-plot-state').textContent=!set?'未填写 · 居民自由生活':
      mode.value!=='auto'?'提示词可保存，切换为「自主规划与交谈」后生效':
      !Number(limit.value)?'请求上限为 0，主线暂停更新':'保存后生效 · 每个世界独立使用';
  }
  function settings(creating) {
    const x=creating?window.newTown():w;
    const style=data.general.prompt;
    const skillName=style ? data.general.promptPresets.find(p=>p.text===style)?.name || '自定义' : '已停用';
    const models=[['','跟随全局'],...data.profiles.map(p=>[p.id,p.name])];
    const personas=[['','跟随默认人设'],['none','旅行者'],...data.personas.map(p=>[p.id,p.name])];
    const num=(k,title,min,max)=>`<label>${title}<input name="${k}" type="number" value="${x[k]}" min="${min}" max="${max}" required></label>`;
    return `<form data-form="${creating?'new':'settings'}">
      ${creating?'<h3>新建独立世界</h3>':`<div class="town-line"><select aria-label="切换世界" data-switch>${options(data.towns.map(t=>[t.id,t.name]),w.id)}</select>
      ${btn('new','新建')}${btn('save','立即存档')}</div>
      <small>${time(w.minutes)} · ${members.size} 位居民 · ${(w.playerMoney??0).toLocaleString('zh-CN')} 金币 · 每 30 秒自动保存</small>`}
      <div class="town-columns"><label>世界名称<input name="name" maxlength="32" value="${esc(x.name)}" required></label>
      <label>玩家人设<select name="personaId">${options(personas,x.personaId)}</select></label></div>
      <div class="town-columns">
        <label>天气<select name="climate">${options(map.climates.map(v=>[v,v]),x.climate)}</select></label>
        ${creating?'<label>初始时间<input type="time" name="start" required value="08:00"></label>':''}
      </div>
      <small>自动天气每 6 个游戏小时更新。选「小雨」或「大雨」可让这个世界一直下雨。</small>
      <label>世界背景<textarea name="background" maxlength="4000" rows="3" placeholder="小镇的历史、风俗、最近发生的大事…">${esc(x.background)}</textarea></label>
      <label>世界规则<textarea name="rules" maxlength="2000" rows="2" placeholder="居民共同遵守的规则…">${esc(x.rules)}</textarea></label>
      <label>世界书 · 每行一条，按附近地点和对话匹配<textarea name="lore" rows="2" maxlength="8000" placeholder="喷泉广场，喷泉：每周日这里都有花市。">${esc(x.lore)}</textarea></label>
      <small>各世界独立记忆。居民只会向你主动赠礼、提出拜访或约会，也只会与你发展恋爱关系。居民之间仍可结伴、组局、争执与和好。</small>
      <h3>公共动态</h3>
      <small>居民共享小镇近况、农场、商店与委托进度。可在「见闻 → 公共动态」查看共享内容。</small>
      <label class="town-share-assets"><input type="checkbox" name="shareAssets" ${x.shareAssets?'checked':''}>向本世界所有居民公开玩家金币和背包明细</label>
      <h3>模型与消耗</h3>
      <small>文风 Skill 跟随全局设置 · ${esc(skillName)}。居民保留角色卡和主开场白中的身份、称呼与既有关系。</small>
      <div class="town-columns">
        <label>运行方式<select name="mode">${options(Object.entries(modes),x.mode)}</select></label>
        <label>模型配置<select name="profileId">${options(models,x.profileId)}</select></label>
        ${num('interval','自主规划间隔（现实秒）',10,3600)}
        ${num('limit','每小时请求上限',0,1000)}
        ${num('parallel','同时请求数',1,6)}
        ${num('turns','居民自动回应轮数',0,8)}
      </div>
      <small>开启 AI 后，每位居民单独请求所选模型，发送全局文风、本世界设定、本人角色卡（含主开场白和设定附件）、记忆、附近人物和相关玩家人设。重要事件可提前触发。上限设为 0 可停止请求。失败的请求也计入上限。</small>
      ${creating?'':`<p>近一小时已请求 ${life.usage()} 次 · 等待或处理中 ${life.busy} 次</p>`}
      ${plotFields(x.plot)}
      <footer>${!creating&&data.towns.length>1?btn('delete','删除世界','','warn'):''}
      <button type="submit" class="gold">${creating?'创建并进入':'保存设置'}</button></footer>
    </form>`;
  }
  function taskPage() {
    const {active,done,ready,nextDay}=life.tasks;
    const enabled=w.plot&&w.mode==='auto'&&life.profile()&&members.size>0;
    const cycle=ready?'下次自动更新 · 第 '+nextDay+' 天':nextDay?'已到剧情更新日':'首次生成剧情';
    const refresh=enabled?`<div class="town-plot-refresh">
      <div><strong>${cycle}</strong><small>每期至少 10 个任务，满足前置条件即可继续。</small></div>
      <button type="button" data-do="refresh-plot" ${life.checking?'disabled':''}>${life.checking?'更新中…':'更新剧情'}</button>
      <small>更新会请求一次模型，保留完成记录，替换未完成任务，并重新计算 7 天周期。</small>
      ${life.plotNotice?`<small role="status">${esc(life.plotNotice)}</small>`:''}
    </div>`:'';
    const empty=(message,action,title)=>`<div class="town-task-empty"><p>${message}</p>${action?btn(action,title,'','gold'):''}</div>`;
    function status() {
      if(!w.plot) return empty('在世界设置里写下想看的故事，开启主线任务。','guide','填写剧情引导');
      if(w.mode!=='auto'||!life.profile()) return empty('选择可用模型并开启「自主规划与交谈」后，主线才会推进。','world','世界设置');
      if(!members.size) return empty('邀请一位居民入住，一起开始故事。','invite','邀请居民');
      if(life.checking) return empty('正在准备小镇的故事…');
      if(ready) return empty('本期任务已完成。可以提前更新剧情，或等待下一期。');
      if(w.paused) return empty('游戏已暂停，继续游戏后会检查任务。');
      if(life.usage()>=w.limit) return empty('本世界的模型请求已达上限，主线暂缓更新。','world','世界设置');
      return empty('暂时没有新任务。');
    }
    const cards=active.map(t=>{
      const item=t.item&&data.townShop.items.find(i=>i.id===t.item);
      const held=w.inventory[t.item]||0;
      const room=t.action==='game'&&map.gameHouses.find(h=>h.door.name===t.place);
      let action='track',label='前往',step='到达指定地点',progress='';
      if(t.action==='talk') {label='约见';step='与'+life.name(t.actor)+'交谈一轮';}
      if(t.action==='fish') step='在此钓到一条鱼';
      if(room) {
        step='与 5 位居民新开一局'+room.title+'，不限胜负';
        label='去组局';
        if(members.size<5) {action='invite';label='邀请';step+=' · 还差 '+(5-members.size)+' 位居民';}
      }
      if(item) {
        const gift=t.action==='gift',enough=held>=t.count;
        step=gift?'向'+life.name(t.actor)+'赠送一件':'带到此处清点，物品保留';
        label=gift?'约见':'去清点';
        if(!enough) {
          action='supply';label=item.buy?'去购买':'去垂钓';
          step+=' · '+(item.buy?(item.category==='crop'?'可种植或购买':'杂货铺 '+item.buy+' 金币/件'):item.habitat);
        }
        progress=`<span class="town-task-item${enough?' ready':''}">${context.itemIcons[item.id]}
          ${esc(item.name)}<strong>${held} / ${t.count}</strong></span>`;
      }
      return `<article><div><small>${esc(t.place)}</small><b>${esc(t.objective)}</b>${progress}<small>${esc(step)}</small></div>
        ${btn(action,label,t.key,'gold')}</article>`;
    }).join('');
    return `<section class="town-quests">
      <h3>${context.itemIcons.tasks}主线任务<small>进行中 · ${active.length}</small></h3>
      ${refresh}
      ${cards||status()}
      ${done.length?`<details><summary>已完成 · ${done.length}</summary>${done.slice().reverse().map(t=>
        `<div><small>${time(t.doneAt)} · ${esc(t.place)}</small>${esc(t.objective)}</div>`).join('')}</details>`:''}
    </section>`;
  }
  function detail(a) {
    const g=life.routine.goal(a.r),progress=life.routine.progress(a.r);
    const bag=data.townShop.items.filter(i=>a.r.bag[i.id]).map(i=>i.name+' × '+a.r.bag[i.id]).join('、');
    const relations=a.r.bonds.map(b=>`<li>${esc(life.name(b.id))} · ${label(b)} · 好感 ${b.score}</li>`).join('');
    const next=life.atTable(a.id)?'在'+w.gathering.place+'等你入座':a.r.plan.map(s=>({
      move:'前往'+s.place,game:'在'+s.place+'组局',talk:'交谈',invite:'邀请同行',argue:'争执',
      reconcile:'和好',rest:'休息',accept:'同行',decline:'婉拒'
    }[s.action])).join(' → ')||'按日程自由活动';
    return `<div class="town-row">${avatar(a.role)}<span><b>${esc(a.role.name)}</b><small>${badge(a)} · ${esc(a.r.home)}</small></span>
      ${btn('meet',life.distance(a)>6||!life.together(a)?'前往':'交谈',a.id,'gold')}</div>
      ${a.error?'<p class="town-warning">'+esc(a.error)+'</p>':''}
      ${feelings(a.r)}
      <section class="town-living"><strong>${g.name} · 本周 ${g.job} ${Math.min(3,progress)} / 3</strong>
        <progress value="${Math.min(3,progress)}" max="3"></progress>
        <small>早晨去${g.place}${g.job}，午间选购礼物，空闲时参加活动，夜里回家。</small>
        <p>钱包 · ${a.r.coins} 金币</p>随身物品 · ${bag||'暂无'}</section>
      <label>住所<select data-home>${options(places.slice(1,9),a.r.home)}</select></label>
      ${w.plot&&w.mode==='auto'?'':'<h3>下一步</h3><p>'+esc(next)+'</p>'}
      <h3>人际关系</h3><ul>${relations||'<li>尚未结识其他人</li>'}</ul>
      <h3>个人记忆</h3><ul>${a.r.memory.slice().reverse().map(m=>'<li>'+esc(m)+'</li>').join('')||'<li>暂无重要经历</li>'}</ul>
      <h3>亲历事件</h3><div class="town-feed">${feed(a.r.history.slice().reverse())}</div>
      <footer>${btn('remove','移出本世界',a.id,'warn')}</footer>`;
  }
  function show(next,a) {
    if(w.room&&next!=='detail') context.exitRoom();
    resetInput();selected=a;
    const content=next==='invite'?invite():next==='people'?people():next==='tasks'?taskPage():
      next==='graph'?graph(a):next==='detail'?detail(a):next==='log'?newsTabs(false)+'<div class="town-feed">'+feed(w.events.slice().reverse())+'</div>':
      next==='remove'?'<p>移出 '+esc(a.role.name)+' 并清除其在此世界的个人记忆？原角色卡将保留。该居民参与的小屋对局也会清除。'+
        (life.jobFor(a.id)?'当前委托会结束，退还未结算天数的工钱和未播种的种子。':'')+'</p>'+btn('confirm-remove','确认移出',a.id,'warn'):
      next==='delete'?'<p>永久删除「'+esc(w.name)+'」的全部进度和居民记忆？</p>'+btn('confirm-delete','确认删除','','warn'):settings(next==='new');
    taskContent=next==='tasks'?content:null;
    dlg.innerHTML=`<header><strong>${esc(w.name)}</strong><small>${modes[w.mode]}</small>${btn('close','×')}</header>
      <nav>${tabs.map((t,i)=>btn(t,names[i],'',t===next||t==='people'&&['chat','detail','graph'].includes(next)?'active':'')).join('')}</nav>
      <div class="town-body">${content}</div><div class="town-warning" role="alert"></div>`;
    if(get('.town-plot')) plotState(get('form'));
    if(!dlg.open) dlg.showModal();
    version=life.version;
    paint();
  }
  function close() {
    if(story.open) return story.back();
    if(!dlg.open) return false;
    dlg.close();redraw();return true;
  }
  function meet(a) {
    if(life.atTable(a.id)){flash(a.role.name+' 正在参加小屋邀约，先赴约或婉拒吧。');return;}
    if(life.jobFor(a.id)){flash(a.role.name+' 正在执行委托，完成后可以交谈。');return;}
    if(w.paused){error(new Error('请先继续游戏'));return;}
    life.cancelTrack();
    if(life.distance(a)>6||!life.together(a)) {
      close();context.exitRoom();life.approach(a);approach=a;
      flash('正在前往 '+a.role.name);
    } else {
      if(dlg.open) dlg.close();
      story.start(a);
    }
  }
  function error(e) {
    if(dlg.open) dlg.lastElementChild.textContent=e.message;
    else flash(e.message);
  }
  on(dlg,'close',redraw);
  on(dlg,'click',async e=>{
    const tone=e.target.closest('[data-tone]');
    if(tone) {
      const input=tone.form.elements.plotStyle;
      const values=input.value.split(/[、，,]/).map(s=>s.trim()).filter(Boolean);
      const value=tone.dataset.tone;
      const next=values.includes(value)?values.filter(s=>s!==value).join('、'):
        [input.value.trim(),value].filter(Boolean).join('、');
      if(next.length>input.maxLength) return error(new Error('主线风格最多 120 字'));
      input.value=next;
      plotState(tone.form);
      return;
    }
    const b=e.target.closest('[data-do]');
    if(!b) return;
    const key=b.dataset.do, a=members.get(b.dataset.id);
    try {
      if(key==='close') return close();
      if(key==='graph') return show('graph',life.actor(b.dataset.id));
      if(key==='refresh-plot') {
        dlg.lastElementChild.textContent='';
        await life.refreshPlot();
        return;
      }
      if(key==='supply') {
        const task=life.tasks.active.find(t=>t.key===b.dataset.id);
        const item=data.townShop.items.find(i=>i.id===task?.item);
        if(!item) throw new Error('任务已更新，请重新选择');
        if(w.paused||w.room) throw new Error('请先返回小镇并继续游戏');
        approach=null;close();context.findSupply(item);return;
      }
      if(key==='track') {context.trackTask(b.dataset.id);approach=null;close();return;}
      if(key==='guide') {show('world');get('.town-plot').scrollIntoView({block:'start'});return;}
      if(key==='public') {
        b.disabled=true;
        try {
          await life.save();
          const info=await call('townPublicContext',w.id);
          if(dlg.open&&dlg.contains(b)) {
            const body=get('.town-body');
            body.innerHTML=publicPage(info);
            body.scrollTop=0;
          }
        } finally {b.disabled=false;}
        return;
      }
      if(key==='import'){close();go('plaza');return;}
      if(key==='meet') return meet(a);
      if(key==='save') {await life.save(); b.textContent='已存档';return;}
      if(key==='confirm-remove') {life.remove(a.id);show('people');return;}
      if(key==='confirm-delete') {await life.switchTo(data.towns.find(t=>t.id!==w.id),true);return;}
      show(key,a);
    }catch(err){error(err);}
  });
  on(dlg,'input',e=>{
    const target=e.target;
    if(target.form?.querySelector('.town-plot')) plotState(target.form);
    if(target.type==='search')for(const row of dlg.querySelectorAll('[data-search]')) row.hidden=!row.dataset.search.includes(target.value.toLowerCase());
    if(target.name==='guest'){
      const count=dlg.querySelectorAll('[name=guest]:checked:enabled').length;
      const b=get('button[type=submit]');
      b.disabled=!count;b.textContent=count?'邀请入住（'+count+'）':'邀请入住';
    }
  });
  on(dlg,'change',async e=>{
    const target=e.target;
    try {
      if(target.hasAttribute('data-switch')) await life.switchTo(data.towns.find(t=>t.id===target.value));
      if(target.hasAttribute('data-home')){selected.r.home=target.value;life.persist();}
    }catch(err){error(err);}
  });
  on(dlg,'submit',async e=>{
    e.preventDefault();
    const form=e.target, fd=new FormData(form), values=Object.fromEntries(fd);
    try {
      if(form.dataset.form==='invite'){
        const ids=fd.getAll('guest');
        if(!ids.length) return;
        life.invite(ids);close();flash('已邀请 '+ids.length+' 位居民，点击小人交谈');return;
      }
      for(const k of ['turns','limit','parallel','interval']) values[k]=Number(values[k]);
      const hints={style:values.plotStyle.trim(),direction:values.plotDirection.trim(),avoid:values.plotAvoid.trim()};
      values.plot=Object.values(hints).some(Boolean)?hints:null;
      delete values.plotStyle;delete values.plotDirection;delete values.plotAvoid;
      values.shareAssets=fd.has('shareAssets');
      values.name=values.name.trim();
      if(!values.name) throw new Error('请输入世界名称');
      if(values.mode!=='local'&&!data.profiles.some(p=>p.id===(values.profileId||data.activeId))) throw new Error('请先在设置中启用模型，或选择离线生活');
      if(form.dataset.form==='new') {
        const [hour,minute]=values.start.split(':').map(Number);
        values.minutes=hour*60+minute;
        delete values.start;
        await life.switchTo({...window.newTown(),...values});
      } else {life.configure(values);close();flash('世界设置已保存');}
    }catch(err){error(err);}
  });
  function tick() {
    if(life.tracking&&!dlg.open&&!story.open&&!w.paused&&!root.querySelector('dialog[open]')) {
      const guest=life.rendezvous();
      if(guest) story.start(guest);
    }
    if(approach&&!life.hero.walker.walking){
      const a=approach;approach=null;
      if(!dlg.open&&!story.open&&members.has(a.id)&&life.together(a)&&!life.atTable(a.id)&&life.distance(a)<=6) story.start(a);
    }
    if(version!==life.version) {
      version=life.version;story.update();redraw();
      if(dlg.open&&taskContent) {
        const body=get('.town-body'),expanded=get('details')?.open,top=body.scrollTop;
        const content=taskPage();
        if(taskContent!==content) {
          body.innerHTML=taskContent=content;
          if(expanded&&get('details')) get('details').open=true;
          body.scrollTop=top;
        }
      }
    }
  }
  return {show,close,tick,meet,get open(){return dlg.open||story.open;}};
};
