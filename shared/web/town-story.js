// 居民交谈独立于管理窗口。所有互动仍交给当前世界处理，浏览台词不会发起请求。
window.createTownStory = function (context, helpers) {
  'use strict';
  const {root,life,roleImage,art,on,escape:esc,location,resetInput,redraw}=context;
  const {time,label,details}=helpers;
  const {hero,world}=life;
  const map=window.townMap;
  const dlg=root.querySelector('.town-story');
  const find=s=>dlg.querySelector(s);
  const actions={talk:'对话',invite:'邀约',gift:'赠礼'};
  const icons={
    back:'M20 12H4m7-7-7 7 7 7',
    book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
    image:'M3 4h18v16H3zM3 16l6-6 5 5 3-3 4 4M16 8h.5',
    user:'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21a8 8 0 0 1 16 0',
    talk:'M20 4H4q-2 0-2 2v10q0 2 2 2h3v4l5-4h8q2 0 2-2V6q0-2-2-2M7 9h10M7 13h6',
    invite:'M2 5h20v14H2zM2 6l10 8L22 6',
    gift:'M3 9h18v4H3zM5 13v8h14v-8M12 9v12M12 9C3 9 4 3 7 3q3 0 5 6C21 9 20 3 17 3q-3 0-5 6',
    send:'m3 4 19 8-19 8 3-8zm3 8h16',
    close:'M6 6l12 12M6 18 18 6',
    prev:'m15 5-7 7 7 7',next:'m9 5 7 7-7 7'
  };
  const icon=k=>`<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[k]}"/></svg>`;
  const control=(key,title,picture=key)=>`<button type="button" data-story="${key}" aria-label="${title}" title="${title}">${icon(picture)}<span>${title}</span></button>`;
  let actor, lines=[], cursor=-1, mode='talk', sheet='', lastEvent, activeInvite, giving=false;
  const history=()=>actor.r.history.filter(e=>e.kind!=='group'&&(e.from==='player'||e.to==='player'));
  const current=()=>lines[cursor];
  const dialogue=e=>context.data.general?.semanticRendering===false ? esc(e.line)
    : window.mnjsDialogue.render(e.line,esc,{town:true,infer:e.from!=='player'});
  function start(a) {
    resetInput();life.focus(a);
    actor=a;mode='talk';sheet='';cursor=-1;lastEvent=null;lines=[];activeInvite=null;
    const cover=roleImage(a.role.cover,'story-portrait');
    dlg.classList.remove('story-clean');
    dlg.setAttribute('aria-label','与'+a.role.name+'交谈');
    dlg.innerHTML=`
      <div class="story-stage">
        ${roleImage(a.role.background||a.role.cover,'story-scenery')}
        ${cover}
        <canvas width="42" height="42" class="story-fallback" hidden></canvas>
      </div>
      <div class="story-top">
        ${control('back','返回小镇')}
        <div class="story-where"><b>${esc(location())}</b><span>${time(world.minutes)}　${esc(world.weather)}</span></div>
        <div class="story-tools">${control('user','资料')}${control('book','回顾')}${control('image','看立绘')}</div>
      </div>
      <div class="story-bottom">
        <div class="story-box">
          <div class="story-ribbon"><strong></strong><span class="story-bond"></span></div>
          <div class="story-pages">${control('prev','上一句')}<span></span>${control('next','下一句')}</div>
          <div class="story-line" aria-live="polite" tabindex="0"></div>
          <div class="story-notice" role="status"></div>
          <div class="story-reply"></div>
        </div>
        <form class="story-compose">
          <div class="story-modes" aria-label="互动方式">${Object.entries(actions).map(([k,t])=>control(k,t)).join('')}</div>
          <div class="story-field"><input aria-label="发言" name="line" maxlength="400" autocomplete="off">
            <button class="story-primary" type="submit">发送 ${icon('send')}</button></div>
        </form>
      </div>
      <div class="story-side" hidden></div>`;
    window.mnjsRoleCss.apply(dlg,window.mnjsRoleCss.resolve(a.role.chatTheme,context.data.general),'town');
    const photo=find('.story-portrait'),fallback=find('.story-fallback');
    function usePixel() {
      if(photo) photo.hidden=true;
      fallback.hidden=false;
      const ctx=fallback.getContext('2d');
      const paint=()=>{
        ctx.clearRect(0,0,42,42);ctx.save();ctx.translate(21,34);
        window.townPixels.draw(ctx,art,a.look,'move','down',0);ctx.restore();
      };
      paint();
      if(a.look.img&&!a.look.img.complete) a.look.img.addEventListener('load',paint,{once:true});
    }
    if(!photo||photo.complete&&!photo.naturalWidth) usePixel();
    else {
      photo.alt=a.role.name+'的角色卡立绘';
      const fit=()=>photo.classList.toggle('story-wide',photo.naturalWidth>photo.naturalHeight);
      if(photo.complete) fit();
      else photo.addEventListener('load',fit,{once:true});
      photo.addEventListener('error',usePixel,{once:true});
    }
    const scenery=find('.story-scenery');
    if(scenery) scenery.addEventListener('error',()=>scenery.remove(),{once:true});
    dlg.showModal();
    choose('talk');update();
    const gift=life.giftTask(a);
    if(gift&&gift.key===life.selectedTask&&world.inventory[gift.item]) showSide('gift');
  }
  function choose(key) {
    mode=key;
    for(const b of dlg.querySelectorAll('.story-modes button')) b.setAttribute('aria-pressed',String(b.dataset.story===key));
    find('.story-field input').placeholder='想对'+actor.role.name+'说什么？';
  }
  function renderLine() {
    const e=current();
    const who=e?.speaker||actor.role.name;
    find('.story-ribbon strong').textContent=who;
    const line=find('.story-line');
    if(e?.line) line.innerHTML=dialogue(e);
    else line.textContent='你和'+actor.role.name+'在'+location()+'相遇了。';
    line.scrollTop=0;
    const pages=find('.story-pages');
    pages.hidden=lines.length<2;
    pages.querySelector(':scope > span').textContent=(cursor+1)+' / '+lines.length;
    find('[data-story=prev]').disabled=cursor<=0;
    find('[data-story=next]').disabled=cursor>=lines.length-1;
  }
  function update() {
    if(!dlg.open) return;
    lines=history();
    const last=lines.at(-1);
    if(last!==lastEvent) {
      lastEvent=last;
      cursor=lines.length-1;
      renderLine();
    }
    const bond=actor.r.bonds.find(b=>b.id==='player');
    find('.story-bond').textContent=label(bond)+' · 好感 '+(bond?.score||0);
    const state=find('.story-notice');
    const gift=life.giftTask(actor);
    const task=gift?.key===life.selectedTask?gift:life.talkTask(actor)||gift;
    state.textContent=actor.pending?actor.role.name+' 正在思考…':actor.error||(task?'主线任务 · '+task.objective:'');
    const reply=find('.story-reply');
    if(actor.r.invitation && !actor.pending){
      reply.innerHTML=`<span>邀你前往<strong>${esc(actor.r.invitation.place)}</strong></span>
        <button data-story="decline">下次吧</button><button class="story-primary" data-story="accept">一起出发</button>`;
    }else if(last?.kind==='accept' && (hero.walker.walking||actor.walker.walking)) {
      reply.innerHTML=`<button class="story-primary" data-story="depart">出发去${esc(last.place)} ${icon('next')}</button>`;
    }else reply.replaceChildren();
    for(const b of dlg.querySelectorAll('.story-compose button[type=submit], [data-story=invite], [data-story=gift], .story-invite button[type=submit]')) b.disabled=!!actor.pending;
    if(world.room) find('[data-story=invite]').disabled=true;
    if(sheet==='book') renderHistory();
  }
  function renderHistory() {
    const list=find('.story-past');
    list.innerHTML=lines.map((e,i)=>`<button type="button" data-index="${i}" class="${e.from==='player'?'mine':''}">
      <b>${esc(e.speaker)}</b><small>${time(e.at)}</small><span>${dialogue(e)}</span></button>`).join('')||'<p>还没有对话记录。</p>';
    list.scrollTop=list.scrollHeight;
  }
  // 邀约缩略图取自小镇的实际地形和建筑，地图重绘时无需另存图片。
  function preview(canvas,p) {
    const ctx=canvas.getContext('2d');
    const house=map.objects.find(o=>o.name===p.name);
    const x=(p.x+.5)*art.size-canvas.width/2;
    const y=(p.y+.5)*art.size-(house||p.name==='喷泉广场'?102:60);
    ctx.drawImage(art.floor,-x,-y);
    for(const o of map.objects) {
      const left=(o.x+.5)*art.size-x, foot=(o.y+.5)*art.size-y;
      if(left<-64||left>canvas.width+64||foot<-24||foot>canvas.height+88) continue;
      ctx.drawImage(art.sprite(o),left-64,foot-88);
    }
  }
  function giftList() {
    const goal=life.giftTask(actor)?.item;
    const gifts=context.data.townShop.items.filter(i=>i.affinity && world.inventory[i.id])
      .sort((a,b)=>Number(b.id===goal)-Number(a.id===goal));
    const score=actor.r.bonds.find(b=>b.id==='player')?.score||0;
    return `<div class="story-gifts"><p>当前好感 ${score} / 100 · 每次送出一件</p>
      ${gifts.map(i=>{
        const task=life.giftTask(actor,i.id);
        return `<button type="button" data-give="${i.id}" ${score>=100&&!task?'disabled':''}>
          ${context.itemIcons[i.id]}<span>${task?'<b>主线 · </b>':''}${i.name} × ${world.inventory[i.id]}<small>${i.description}</small></span>
          <b>${score>=100?(task?'赠送一件':'好感已满'):'赠送 +'+Math.min(100-score,i.affinity)}</b></button>`;
      }).join('')||'<p>还没有礼物。去花间杂货铺的「普通商品 → 礼物」挑一份吧。</p>'}
      <div class="story-issue" role="alert"></div></div>`;
  }
  function showSide(key) {
    const side=find('.story-side');
    sheet=key;
    const invite=key==='invite';
    side.hidden=false;
    find('.story-bottom').inert=true;
    find('.story-top').inert=true;
    const title=invite?'邀请 '+esc(actor.role.name)+' 同行':key==='gift'?'送给 '+esc(actor.role.name):'对话回顾';
    side.innerHTML=`<section aria-label="${title}">
      <div class="story-heading"><strong>${title}</strong>${control('dismiss','关闭','close')}</div>
      ${invite?`<form class="story-invite">
        <div class="story-spots">${map.places.map((p,i)=>`<label><input type="radio" name="place" value="${i}" ${i===2?'checked':''}>
          <canvas width="172" height="112"></canvas><span>${esc(p.name)}</span></label>`).join('')}</div>
        <div class="story-destination"></div>
        <input name="note" aria-label="邀请语" autocomplete="off" maxlength="400">
        <div class="story-issue" role="alert"></div>
        <button type="submit" class="story-primary">${icon('invite')}发出邀约</button>
      </form>`:key==='gift'?giftList():'<div class="story-past"></div>'}
    </section>`;
    if(invite) {
      for(const [i,c] of side.querySelectorAll('canvas').entries()) preview(c,map.places[i]);
      find('[name=note]').value=find('.story-field input').value;
      destination();
    }else if(key==='book') renderHistory();
    find('[data-story=dismiss]').focus({preventScroll:true});
  }
  function destination() {
    activeInvite=map.places[Number(find('[name=place]:checked').value)];
    find('.story-destination').textContent='目的地 · '+activeInvite.name;
    find('[name=note]').placeholder='一起去'+activeInvite.name+'吧？';
  }
  function dismiss() {
    const key=sheet;
    sheet='';
    const side=find('.story-side');
    side.hidden=true;side.replaceChildren();
    find('.story-bottom').inert=false;find('.story-top').inert=false;
    find('[data-story='+key+']')?.focus({preventScroll:true});
  }
  function finish() {
    life.focus(null);
    resetInput();dlg.close();dlg.replaceChildren();actor=null;sheet='';redraw();
  }
  function back() {
    if(!dlg.open) return false;
    if(giving) return true;
    if(sheet) dismiss();
    else if(dlg.classList.contains('story-clean')) dlg.classList.remove('story-clean');
    else finish();
    return true;
  }
  function issue(e) {
    find(sheet==='invite'?'.story-issue':'.story-notice').textContent=e.message;
  }
  on(dlg,'cancel',e=>{e.preventDefault();back();});
  on(dlg,'change',e=>{if(e.target.name==='place') destination();});
  on(dlg,'click',async e=>{
    if(giving) return;
    const b=e.target.closest('button');
    if(e.target===find('.story-side')) {dismiss();return;}
    if(dlg.classList.contains('story-clean')) {back();return;}
    if(!b) return;
    if(b.dataset.give) {
      giving=true;
      try {
        const message=await life.give(actor,b.dataset.give);
        dismiss();update();find('.story-notice').textContent=message;
      } catch(err) {find('.story-issue').textContent=err.message;}
      finally {giving=false;}
      return;
    }
    const key=b.dataset.story;
    if(b.dataset.index!==undefined) {
      cursor=Number(b.dataset.index);dismiss();renderLine();return;
    }
    try {
      if(key==='back'||key==='dismiss') back();
      else if(key==='depart') finish();
      else if(key==='user') {const person=actor;finish();details(person);}
      else if(key==='image') dlg.classList.add('story-clean');
      else if(key==='book'||key==='invite'||key==='gift') showSide(key);
      else if(key==='prev'||key==='next') {cursor+=key==='prev'?-1:1;renderLine();}
      else if(key==='accept'||key==='decline') {
        life.send(actor,key,key==='accept'?'好，一起去！':'下次吧。',actor.r.invitation.place);
        if(key==='accept') finish();else update();
      }else if(Object.hasOwn(actions,key)) choose(key);
    }catch(err){issue(err);}
  });
  on(dlg,'submit',e=>{
    e.preventDefault();
    const invite=e.target.classList.contains('story-invite');
    const input=find('.story-field input');
    const line=invite?(find('[name=note]').value.trim()||find('[name=note]').placeholder):input.value.trim();
    if(!line){input.focus();return;}
    try {
      life.send(actor,invite?'invite':mode,line,invite?activeInvite.name:'');
      if(invite) dismiss();
      input.value='';choose('talk');update();
    }catch(err){issue(err);}
  });
  return {get open(){return dlg.open;},start,back,update};
};
