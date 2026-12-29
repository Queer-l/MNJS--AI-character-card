// 室内餐桌与多人对话。选座和烹饪用弹窗，交谈时继续渲染房间与气泡。
window.createTownTable=function({root,life,data,on,resetInput,redraw,escape:esc,flash,art},icons) {
  const {world:w,members}=life;
  const dlg=root.querySelector('.town-dining'),dock=root.querySelector('.town-table-tools');
  const chat=root.querySelector('.town-circle');
  const shop=data.townShop,dishes=shop.items.filter(i=>i.category==='dish');
  const kitchen=()=>shop.kitchens.includes(w.room?.name);
  const held=id=>w.inventory[id]||0;
  const get=id=>shop.items.find(i=>i.id===id);
  const resident=a=>a.r.home===w.room?.name;
  const residence=()=>[...members.values()].some(resident);
  const visitors=()=>[...members.values()].filter(a=>life.together(a));
  const count=()=>dishes.reduce((n,d)=>n+held(d.id),0);
  const btn=(id,title,icon='',cls='')=>`<button type="button" data-table="${id}" class="${cls}">${icons[icon]||''}${title}</button>`;
  let selected=new Set(),mode,busy=false,lastRoom='',lastCircle,shown=0;
  const active=()=>life.circle?.speaker||life.circle?.turns.length;
  function refresh() {
    const room=w.room?.name||'';
    if(room!==lastRoom) {
      lastRoom=room;
      dock.innerHTML=room?btn('guests',residence()?'敲门':'围聊','people')+
        (kitchen()?btn('cook','烹饪','gardenSoup'):'')+btn('serve','聚餐','fishPlate'):'';
    }
    const c=life.circle;
    if(c!==lastCircle) {
      lastCircle=c;shown=0;
      delete chat.dataset.seats;
      root.classList.toggle('at-dinner',!!c);
      chat.hidden=!c;
      chat.replaceChildren();
      if(c) chat.innerHTML=`<header><strong>${esc(c.place)} · 围聊</strong>${btn('end','散席')}</header>
        <div class="tc-seats"></div><div class="tc-log" role="log" aria-live="polite"></div>
        <div class="tc-bar"><small></small>${kitchen()?btn('cook','烹饪','gardenSoup'):''}${btn('serve','上菜','fishPlate')}</div>
        <form><input aria-label="向同桌发言" placeholder="和大家说点什么…" maxlength="400" autocomplete="off"><button type="submit">发送</button></form>`;
    }
    if(!c) return;
    const seats=c.ids.map(id=>life.together(members.get(id)));
    const key=seats.join()+'-'+c.speaker?.id;
    if(chat.dataset.seats!==key) {
      chat.dataset.seats=key;
      chat.querySelector('.tc-seats').innerHTML=c.ids.map((id,i)=>
        `<span class="${seats[i]?'here':''}">${esc(life.name(id))}${seats[i]?c.speaker?.id===id?' …':'':' · 在路上'}</span>`).join('');
    }
    const log=chat.querySelector('.tc-log');
    while(shown<c.log.length) {
      const e=c.log[shown++];
      const row=document.createElement('div');
      row.className=e.kind==='group'?e.from==='player'?'mine':'other':'notice';
      if(e.speaker) {
        const b=document.createElement('b');b.textContent=e.speaker;row.append(b);
      }
      row.append(document.createTextNode(e.line));
      log.append(row);log.scrollTop=log.scrollHeight;
    }
    const status=!c.ready?'等候入座':active()?'轮流发言中':w.mode==='local'?'离线围聊':'每轮最多 '+c.ids.length+' 次请求';
    const hint=chat.querySelector('small');
    if(hint.textContent!==status) hint.textContent=status;
    chat.querySelector('form button').disabled=!!(w.paused||!c.ready||active());
    for(const b of chat.querySelectorAll('.tc-bar button')) b.disabled=!!(w.paused||active()||(!c.ready&&b.dataset.table==='serve'));
  }
  function guestList() {
    const order=a=>resident(a)?0:life.together(a)?1:2;
    const people=[...members.values()].sort((a,b)=>order(a)-order(b));
    if(!people.length) return '<p>小镇里还没有居民。出门后点「邀请」，让角色入住。</p>';
    return `<p>${residence()?'住户排在前面。选中住户敲门，或邀请其他居民来围聊。':'选择想一起聊天或聚餐的居民，等他们走进房间。'}</p>
      <div class="td-guests">${people.map(a=>{
        const status=life.jobFor(a.id)?'委托中':life.atTable(a.id)?'游戏中':!life.canJoin(a)?'忙碌中':
          life.together(a)?'已在屋内':resident(a)?'等候敲门':'可邀请';
        return `<button type="button" data-guest="${esc(a.id)}" aria-pressed="${selected.has(a.id)}" ${life.canJoin(a)?'':'disabled'}>
          <canvas width="40" height="40"></canvas><span><b>${esc(a.role.name)}</b><small>${resident(a)?'住户 · ':''}${status}</small></span><i></i></button>`;
      }).join('')}</div>
      <small>${w.mode==='local'?'离线模式使用本地短句。':'每次发言会依次请求所选居民，每人一次，共用世界用量上限。'}</small>`;
  }
  function recipe(d,serve) {
    const fish=shop.items.filter(i=>i.habitat&&held(i.id)).sort((a,b)=>a.sell-b.sell);
    const ready=serve?held(d.id)>0:Object.entries(d.needs).every(([id,n])=>id==='fish'?fish.length:held(id)>=n);
    const ingredients=Object.entries(d.needs).map(([id,n])=>id==='fish'?
      fish.length?`<select aria-label="选择鱼获" data-fish>${fish.map(i=>`<option value="${i.id}">${i.name} · 持有 ${held(i.id)}</option>`).join('')}</select>`:
        '<span class="missing">任意鱼获 0/1</span>':
      `<span class="${held(id)<n?'missing':''}">${icons[id]}${get(id).name} ${held(id)}/${n}</span>`).join('');
    return `<article><div class="td-plate">${icons[d.id]}</div><div><b>${d.name}</b> <small>已有 ${held(d.id)} 份</small>
      <div class="td-needs">${serve?d.description:ingredients}</div></div>
      <button class="${ready?'gold':''}" data-dish="${d.id}" ${ready?'':'disabled'}>${serve?'上菜':ready?'制作':'缺料'}</button></article>`;
  }
  function draw(message='') {
    const invite=mode==='guests',serve=mode==='serve';
    const available=dishes.filter(d=>!serve||held(d.id));
    const body=invite?guestList():`<p>${serve?'消耗一份成品，全桌分享。用餐会改善心情、降低社交需求并增进关系。':'每次制作一份，完成后放进背包。食材可通过种植、钓鱼或杂货铺获得。'}</p>
      ${available.map(d=>recipe(d,serve)).join('')||'<p>还没有做好的菜。先去厨房做一道吧。</p>'}`;
    const top=dlg.querySelector('.town-body')?.scrollTop||0;
    dlg.innerHTML=`<header><strong>${esc(w.room.name)}</strong>${invite?'邀请入座':serve?'共享餐桌':'今日食谱'}${btn('close','×')}</header>
      <div class="town-body">${body}</div>
      <footer><span role="status">${esc(message)}</span>${invite?btn('start','邀请入座','','gold'):
        serve?kitchen()?btn('cook','去烹饪','gardenSoup'):'':btn('serve','聚餐 · '+count(),'fishPlate')}</footer>`;
    dlg.querySelector('.town-body').scrollTop=top;
    for(const b of dlg.querySelectorAll('[data-guest]')) {
      const a=members.get(b.dataset.guest),c=b.querySelector('canvas').getContext('2d');
      c.imageSmoothingEnabled=false;c.translate(20,34);c.scale(1.18,1.18);
      window.townPixels.draw(c,art,a.look,'rest','down',0);
    }
    if(invite) updateSelection();
  }
  function updateSelection() {
    const start=dlg.querySelector('[data-table=start]');
    start.disabled=!selected.size;
    start.textContent=([...selected].some(id=>resident(members.get(id)))?'敲门邀约':'邀请入座')+' · '+selected.size+'/5';
    for(const b of dlg.querySelectorAll('[data-guest]')) b.setAttribute('aria-pressed',String(selected.has(b.dataset.guest)));
  }
  function show(key) {
    if(!w.room||busy||active()) return;
    if(w.paused) {flash('请先继续游戏');return;}
    if(key==='serve'&&!count()&&!kitchen()) {flash('请先在小屋、咖啡馆或酒馆做好菜，再带来聚餐。');return;}
    if(key==='serve'&&!life.circle) key='guests';
    mode=key;
    if(key==='guests') selected=new Set(visitors().filter(life.canJoin).slice(0,5).map(a=>a.id));
    resetInput();draw();
    if(!dlg.open) dlg.showModal();
    dlg.querySelector('.town-body').scrollTop=0;
  }
  function finish() {
    life.endCircle();resetInput();refresh();redraw();
  }
  function close() {
    if(dlg.open) {if(!busy)dlg.close();return true;}
    if(life.circle) {finish();return true;}
    return false;
  }
  on(dlg,'cancel',e=>{if(busy)e.preventDefault();});
  on(chat,'submit',e=>{
    e.preventDefault();
    const input=chat.querySelector('input');
    if(life.sendCircle(input.value)) {input.value='';refresh();}
  });
  on(root,'click',async e=>{
    const b=e.target.closest('[data-table],[data-guest],[data-dish]');
    if(!b||busy) return;
    const {table,guest,dish}=b.dataset;
    try {
      if(table==='close'||table==='end') return close();
      if(guest) {
        if(selected.has(guest)) selected.delete(guest);
        else if(selected.size<5) selected.add(guest);
        else throw new Error('最多邀请五位居民');
        dlg.querySelector('[role=status]').textContent='';
        return updateSelection();
      }
      if(table==='start') {
        life.startCircle([...selected]);dlg.close();resetInput();refresh();redraw();return;
      }
      if(dish) {
        busy=true;
        b.disabled=true;
        const text=await life.dine(mode,dish,dlg.querySelector('[data-fish]')?.value);
        if(mode==='serve') {dlg.close();refresh();}
        else draw(text);
        redraw();return;
      }
      show(table);
    } catch(err) {
      if(dlg.open) {dlg.querySelector('[role=status]').textContent=err.message;b.disabled=false;}
      else flash(err.message);
    } finally {busy=false;}
  });
  function resize() {
    const log=chat.querySelector('.tc-log');
    if(log) log.scrollTop=log.scrollHeight;
  }
  return {show,refresh,resize,close,finish,get open(){return dlg.open;}};
};
