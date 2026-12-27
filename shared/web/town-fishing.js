window.createTownFishing=function(context,shop) {
  'use strict';
  const {root,life,data,call,on,resetInput,redraw}=context;
  const {world,hero:{walker}}=life;
  const spot=()=>walker.walking?'':window.townMap.fishingSpot(walker.position);
  const dialog=root.querySelector('.town-fishing');
  const get=s=>dialog.querySelector(s);
  dialog.innerHTML=`
    <div class="fish-head"><b>水边垂钓</b><span></span><button data-fish="close" aria-label="结束钓鱼">×</button></div>
    <canvas width="280" height="90" aria-label="水面上的鱼漂"></canvas>
    <div class="fish-body">
      <div class="fish-info" aria-live="polite">
        <div><b></b><span></span></div><strong></strong>
      </div>
      <div class="fish-meter">
        <div class="fish-track"><div class="fish-zone"></div><i></i></div>
        <div class="fish-hints"><span>绿色区 · 1 条</span><span>金色区 · 2 条</span></div>
      </div>
      <div class="fish-catch" hidden></div>
      <div class="fish-actions">
        <button data-fish="bag" hidden>查看背包</button>
        <button data-fish="action">抛竿</button>
      </div>
    </div>`;
  const canvas=get('canvas'), ctx=canvas.getContext('2d');
  const track=get('.fish-track'), cursor=get('.fish-track i'), zone=get('.fish-zone');
  const title=get('.fish-info b'), hint=get('.fish-info span'), timer=get('.fish-info strong');
  const action=get('[data-fish=action]'), bag=get('[data-fish=bag]'), caught=get('.fish-catch');
  let state='idle',round,frame,started,elapsed,lastPaint,itemId,disposed=false;
  const busy=()=>state==='saving'||state==='landing';

  // 先画一层静态的山林和水面。每帧只补上波光、鱼影与鱼漂。
  const scene=document.createElement('canvas');
  scene.width=canvas.width;scene.height=canvas.height;
  const sky=scene.getContext('2d');
  function rect(c,color,x,y,w,h) {
    c.fillStyle=color;c.fillRect(Math.round(x),Math.round(y),w,h);
  }
  function landscape(name) {
    const river=name==='溪木河',pond=name==='西林塘';
    const fill=(...a)=>rect(sky,...a);
    const sun=pond?91:193;
    ['#89c6c4','#add8c1','#f8dda1','#ffbd83'].forEach((color,i)=>fill(color,0,i*11,280,11));
    for(let y=-11;y<=11;y++) {
      const half=Math.round(Math.sqrt(121-y*y));
      fill('#fff4b5',sun-half,20+y,half*2,1);
    }
    for(const [x,y] of [[17,11],[100,18],[211,13],[236,6]]) {
      fill('#ffedc3',x,y,31,2);fill('#ffedc3',x+5,y-2,18,2);fill('#fff5d3',x+9,y-4,9,2);
      fill('#ffdfab',x+4,y+2,35,1);
    }
    for(let x=0;x<280;x+=2) {
      const y=20+Math.round(Math.sin(x*.052)*6+Math.cos(x*.14)*2)+Math.floor(x/22);
      fill('#81afa1',x,y,2,44-y);
      const h=30+Math.round(4*Math.sin(x*.048+1)+2*Math.cos(x*.13));
      fill('#508b80',x,h,2,44-h);
    }
    function pine(x,y,h,color) {
      fill(color,x-1,y-h,2,h);
      for(let a=0;a<3;a++) for(let b=0;b<5;b++) {
        const k=1+Math.floor((b+a)*h/30);
        fill(color,x-k,y-h+Math.floor((a*4+b)*h/15),2*k+1,Math.ceil(h/15));
      }
    }
    for(let x=0;x<280;x+=5) pine(x,43,6+(x*13)%9,'#346e67');
    for(let i=0;i<4;i++) fill((pond?['#6bb59e','#489b88','#307a71','#185c5c']:
      ['#75caca','#4bafba','#358999','#246578'])[i],0,43+i*12,280,12);
    for(const side of [0,1]) {
      const length=side?river?85:60:pond?92:68;
      const x=side?280-length:0;
      fill('#326354',x,40,length,5);fill('#83b55c',x,42,length,2);fill('#284d4a',x,45,length,2);
      for(let i=0;i<length-5;i+=7) {
        const h=13+Math.floor((length-i)*.28)+i%9;
        pine(side?279-i:i,42,h,'#1c524b');
        pine(side?277-i:i+2,42,h-6,'#327659');
      }
      fill('#f3d887',x,47,length,1);
    }
    for(let x=2;x<280;x+=7) {
      const y=48+(x*17)%40;
      fill('#286c764f',x,y,x%12+5,1);
      fill('#bee3c9a6',x,y-3,x%8+2,1);
    }
    for(let i=0;i<11;i++) fill('#ffe791',sun-10+(i*13)%19,45+2*i,17-i,1);
    // 岸边木栈道与睡莲
    for(let i=0;i<5;i++) {
      fill('#523a38',i*12,75,12,16);fill('#bc7547',i*12,76,11,14);
      fill('#e6ad65',i*12,76,11,2);fill('#89482d',i*12+3,80+i%3,1,8);
    }
    for(const x of [6,48]) {
      fill('#4a3331',x,67,8,16);fill('#945533',x+1,68,6,13);fill('#f0b66a',x,67,8,3);
    }
    for(const [x,y] of [[230,79],[250,70],[216,69],[268,83],[242,86]]) {
      fill('#164d50',x-9,y,19,4);fill('#7fba5b',x-9,y-2,18,4);fill('#a5d56b',x-6,y-3,11,2);
      if(x%4!==0){fill('#ec7987',x-3,y-5,7,4);fill('#ffded3',x-1,y-7,3,4);fill('#ffde6a',x-1,y-4,3,2);}
    }
  }
  function paint(ms) {
    ctx.drawImage(scene,0,0);
    const fill=(...a)=>rect(ctx,...a);
    for(let i=0;i<17;i++){
      const x=(i*37+Math.floor(ms/260))%280;
      fill('#edffcc',x,50+i*17%34,2+i%6,1);
    }
    const bite=state==='bite',waiting=state==='waiting';
    const x=149+(bite?Math.round(Math.sin(ms/78)*2):0);
    const y=63+Math.round(Math.sin(ms/280)*1.5)+(bite?4:0);
    if(waiting||bite) {
      const a=bite?x+9+Math.round(8*Math.sin(ms/130)):x+60-Math.floor(48*elapsed/round.wait);
      fill('#144c59aa',a-7,70,14,4);fill('#144c59aa',a-4,69,8,6);
      fill('#144c59aa',a+7,69,3,6);
    }
    for(let i=0;i<76;i++) {
      const top=75-Math.round(.95*i-.0045*i*i);
      fill('#4c322e',30+i,top,2,i<22?4:2);fill('#edaf5d',30+i,top,2,1);
    }
    const ripple=7+Math.floor(ms/120)%10;
    fill('#c7f3dd',x-ripple,y,2*ripple,1);fill('#dbffeb',x-6,y+2,12,1);
    for(let i=0;i<=x-105;i++) fill('#fff7cf',105+i,30+(y-36)*i/(x-105)+Math.sin(i/(x-105)*Math.PI)*5,1,1);
    fill('#512d39',x-1,y-10,3,10);fill('#fc5b44',x-2,y-7,5,6);fill('#fff5cc',x-2,y-4,5,2);
    if(bite){
      fill('#572f29',x-3,y-28,7,11);fill('#ffdc61',x-2,y-27,5,9);
      fill('#572f29',x-2,y-16,5,5);fill('#fff1ae',x-1,y-15,3,3);
      for(const side of [-1,1]) fill('#efffdd',x+side*(ripple-3),y-4-ripple%3,2,3);
    }
  }
  function info(label,description,button) {
    title.textContent=label;hint.textContent=description;
    action.textContent=button;action.disabled=busy();
    get('[data-fish=close]').disabled=busy();
  }
  function meter(r) {
    zone.style.left=(r.center-r.width/2)*100+'%';
    zone.style.width=r.width*100+'%';
    cursor.style.left='0%';
    timer.textContent='';
    caught.hidden=true;bag.hidden=true;get('.fish-meter').hidden=false;
  }
  function show() {
    const location=spot();
    if(!location || dialog.open) return;
    resetInput();
    get('.fish-head span').textContent=location;
    landscape(location);state='idle';lastPaint=-100;
    meter({center:.57,width:.33});
    info('准备抛竿','鱼漂下沉后，瞄准绿色区域收竿。','抛竿');
    dialog.showModal();
    action.focus({preventScroll:true});
    tick(performance.now());
  }
  function tick(now) {
    if(!dialog.open || disposed) return;
    if(state==='waiting'||state==='bite') {
      elapsed=Math.max(0,now-started);
      const t=elapsed-round.wait;
      if(t>=round.duration) {
        miss('鱼儿挣脱了鱼钩');
      } else if(t>=0) {
        if(state==='waiting') {
          state='bite';
          info('咬钩了！','指针进入绿色区域时，点击收竿或按空格。','收竿');
        }
        const fraction=1-Math.abs(1-(t/round.crossing)%2);
        cursor.style.left=fraction*100+'%';
        timer.textContent=((round.duration-t)/1000).toFixed(1)+' 秒';
      }
    }
    if(now-lastPaint>=50) {paint(now);lastPaint=now;}
    frame=requestAnimationFrame(tick);
  }
  function miss(reason) {
    state='miss';timer.textContent='';
    info('这次没钓到',reason,'再抛一竿');
  }
  async function cast() {
    state='saving';meter({center:.57,width:.33});
    info('正在抛竿','鱼漂落水后，等鱼儿咬钩。','抛竿中…');
    await life.save();
    if(disposed) return;
    round=await call('castTown',world.id,life.fishTask()?.key);
    if(disposed) return;
    meter(round);elapsed=0;started=performance.now();state='waiting';
    info('等待咬钩…','等鱼漂下沉、指针开始移动后再收竿。','收竿');
  }
  async function reel() {
    state='landing';
    info('正在收线…','看看这次的收获。','收线中…');
    const reward=await call('reelTown',world.id,round.id,elapsed);
    if(reward.miss) {miss(reward.miss);return;}
    life.applyInventory(reward);
    if(disposed) return;
    redraw();state='caught';timer.textContent='';
    itemId=reward.itemId;
    const item=data.townShop.items.find(i=>i.id===itemId);
    info(reward.count===2?'完美收竿！':'钓到了！','鱼获已放入背包，可在花间杂货铺售卖。','再抛一竿');
    get('.fish-meter').hidden=true;
    caught.innerHTML=shop.icons[itemId]+'<div><small>'+item.rarity+' · '+item.habitat+'</small><b>'+item.name+
      ' × '+reward.count+'</b></div><span class="town-money">'+(reward.count*item.sell)+' 金币</span>';
    bag.hidden=false;caught.hidden=false;
  }
  function perform() {
    if(busy() || !dialog.open) return;
    const task=state==='waiting'||state==='bite'?reel():cast();
    task.catch(error=>{state='error';info('未能完成钓鱼',error.message,'重新抛竿');});
  }
  function close() {
    if(!dialog.open) return false;
    if(!busy()){cancelAnimationFrame(frame);dialog.close();resetInput();redraw();}
    return true;
  }
  on(dialog,'cancel',event=>{event.preventDefault();close();});
  on(get('[data-fish=close]'),'click',close);
  on(bag,'click',()=>{close();shop.showBackpack(itemId);});
  on(action,'click',perform);
  on(track,'click',()=>{if(state==='bite'||state==='waiting')perform();});
  on(window,'keydown',event=>{
    if(!dialog.open || event.code!=='Space' || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    if(!event.repeat) perform();
  });
  return {spot,show,close,get open(){return dialog.open;},dispose(){disposed=true;cancelAnimationFrame(frame);}};
};
