// 静态底图只生成一次。战术预览和实时观战共用障碍、路径与角色坐标。
window.createPixelField=function(art) {
  'use strict';
  const {W,H,point,sites,walls,ray,visible,alive,sight,plan,route,dist}=window.pixelMatch;
  const floor=document.createElement('canvas');
  floor.width=W;floor.height=H;
  const c=floor.getContext('2d');
  const colors={T:'#ff874d',CT:'#62d4ff'};
  const ink='#13242d',edge='#77422e',sand='#e4b579';
  let seed=114;
  const rand=n=>Math.floor((seed=seed*16807%2147483647)/2147483647*n);
  function box(x,y,w,h,color) {c.fillStyle=color;c.fillRect(x,y,w,h);}
  function frame(x,y,w,h,color,border=edge) {
    box(x,y,w,h,border);box(x+2,y+2,w-4,h-4,color);
  }
  function line(ctx,x,y,X,Y,color,width) {
    ctx.strokeStyle=color;ctx.lineWidth=width;
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(X,Y);ctx.stroke();
  }
  function disk(ctx,x,y,r,color) {
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
  }
  function palm(x,y) {
    box(x-11,y-5,25,12,'#5c322e66');box(x-6,y-20,10,23,edge);
    box(x-5,y-20,4,21,'#c28149');
    for(let i=0;i<6;i++) {
      const a=i*1.04;
      for(let j=0;j<7;j++) {
        const dx=x+Math.round(Math.cos(a)*j)*3,dy=y-21+Math.round(Math.sin(a)*j*2+j*(j-6)*.9);
        box(dx-4,dy,9,9,'#24513d');box(dx-3,dy,7,6,i%2?'#508443':'#76a442');
        box(dx-2,dy,3,3,'#a3bd56');
      }
    }
  }
  box(0,0,W,H,'#ca945e');
  for(let y=0;y<H;y+=24) for(let x=(y%48?-32:0);x<W;x+=64) {
    box(x,y,63,23,[sand,'#e8bb80','#e7b87c','#e0af76'][rand(4)]);
    box(x+2,y,60,1,'#f8cf92');
    for(let i=0;i<7;i++) box(x+rand(58),y+rand(22),1+rand(5),1,rand(2)?'#ecc78f':'#d7a26c');
  }
  // 连续铺装区分集市、拱廊和外侧大道。门扇收在墙内，留出的缝隙即实际通路。
  box(64,208,80,128,'#5c3b3445');box(144,256,256,80,'#5c3b3445');
  box(176,336,80,64,'#5c3b3445');
  for(const [x,y,w] of [[64,211,80],[176,368,80],[640,237,80]]) {
    for(let i=0;i<5;i++) {
      box(x,y+i*6,w,2,'#8e543b88');box(x,y+i*6+2,w,2,'#ffde9ba0');
    }
  }
  for(const [x,y,h] of [[837,224,137],[918,214,176],[436,241,89],[533,241,89]]) {
    box(x,y,3,h,'#eec789');
    for(let i=0;i<h;i+=16) box(x,y+i,3,7,'#ba764b');
  }
  for(const [id,p] of Object.entries(sites)) {
    c.strokeStyle='#be522f';c.lineWidth=3;c.setLineDash([9,5]);
    c.strokeRect(p.x-76,p.y-64,152,128);c.setLineDash([]);
    c.beginPath();c.arc(p.x,p.y,43,0,Math.PI*2);c.stroke();
    c.font='900 54px monospace';c.fillStyle='#ad4226';c.textAlign='center';c.fillText(id,p.x,p.y+18);
  }
  for(const [x,y,w,h] of walls) {
    box(x+7,y+9,w,h,'#783c284d');
    if(w===32&&h===32) {
      frame(x,y,w,h,'#f9bb64');frame(x+3,y+3,26,26,'#c5763d','#a4572e');
      for(let i=0;i<5;i++) box(x+4+i*5,y+4,1,24,'#9c5535');
      for(let i=4;i<27;i+=2) box(x+i,y+27-i,4,4,'#ffcf74');
      for(const a of [4,25]) for(const b of [4,25]) box(x+a,y+b,2,2,'#763d30');
      continue;
    }
    frame(x,y,w,h,'#a05b3d');
    for(let j=x+3;j<x+w-12;j+=15) box(j,y+h-8,13,5,rand(3)?'#d28e55':'#77534a');
    frame(x,y,w,h-8,'#ffdb95');frame(x+5,y+5,w-10,h-18,rand(2)?'#d8985a':'#edbf7d','#b87849');
    for(let i=0;i<w*h/160;i++) box(x+8+rand(w-19),y+8+rand(h-24),3,1,'#be824a66');
    if(h>=48&&w>=64) {
      frame(x+11,y+10,26,19,'#baba91','#926044');
      for(let i=0;i<4;i++) box(x+15,y+13+i*3,17,2,'#607b71');
    }
    if(w>=128&&y>32&&y<520) {
      const a=x+w-92;
      box(a,y+h-14,70,17,edge);
      for(let i=0;i<6;i++) {
        box(a+i*11+2,y+h-13,11,13,i%2?'#317e7b':'#fff1bf');
        box(a+i*11+2,y+h-5,11,5,'#752f292e');
      }
    }
  }
  for(const [x,y] of [[416,197],[512,197],[656,452],[752,452],[128,346],[256,346]]) {
    frame(x,y,16,36,'#ac6036','#673e33');
    for(let j=4;j<16;j+=4) box(x+j,y+2,1,32,'#e69e59');
    for(const j of [6,25]) {box(x+1,y+j,14,4,'#3b4950');box(x+6,y+j+1,3,2,'#f9c46a');}
  }
  for(const [x,y] of [[48,56],[912,68],[306,84],[650,70],[365,237],[573,243],[52,381],[295,430],[484,480],[744,331],[121,584],[848,540],[291,619],[688,619]]) palm(x,y);

  function tag(ctx,x,y,text,color='#ffedcc',size=13,bg='#15242cea') {
    ctx.font='bold '+size+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
    const w=Math.ceil(ctx.measureText(text).width/2)+6,h=Math.ceil(size/2)+3;
    ctx.fillStyle=bg;ctx.fillRect(x-w,y-h+2,2*w,2*h-4);ctx.fillRect(x-w+2,y-h,2*w-4,2*h);
    ctx.fillStyle=color;ctx.fillText(text,x,y);
  }
  function drawUnit(ctx,u,look,time,focused) {
    const color=colors[u.team],x=Math.round(u.x),y=Math.round(u.y);
    ctx.save();ctx.translate(x,y);
    ctx.save();ctx.scale(1,.36);disk(ctx,0,0,focused?21:17,ink);disk(ctx,0,0,focused?19:15,focused?'#fff195':color);disk(ctx,0,0,12,'#513e3a');ctx.restore();
    ctx.save();ctx.translate(0,-4);ctx.scale(1.35,1.35);
    const dir=Math.abs(Math.cos(u.angle))<.45?'down':Math.cos(u.angle)<0?'left':'right';
    window.townPixels.draw(ctx,art,look,u.moving?'move':'idle',dir,time);
    ctx.restore();
    const vertical=Math.sin(u.angle)<-.52;
    const grip=vertical?(Math.cos(u.angle)<0?-11:11):0;
    ctx.save();ctx.translate(grip,-10);ctx.rotate(u.angle);
    const len=u.kit.cost>=3000?23:15;
    ctx.fillStyle='#181d25';ctx.fillRect(1,-3,len,6);ctx.fillRect(len-4,-1,8,2);ctx.fillRect(7,0,4,7);
    ctx.fillStyle='#a36a40';ctx.fillRect(3,-2,len-6,2);ctx.fillStyle='#ffd49c';ctx.fillRect(3,0,5,4);
    ctx.restore();
    tag(ctx,0,-51,u.team+(u.i+1),color,11);
    ctx.fillStyle=ink;ctx.fillRect(-15,-42,30,5);
    ctx.fillStyle=color;ctx.fillRect(-14,-41,Math.ceil(28*u.hp/100),3);
    ctx.restore();
  }
  function paths(ctx,side,strategy,site) {
    for(let i=0;i<5;i++) {
      let a=point(376+i*48,(side==='T'?568:72)+(i%2?16:0));
      ctx.beginPath();ctx.moveTo(a.x,a.y);
      for(const p of plan(side,strategy,site,i)) {
        for(const v of route(a,p)) ctx.lineTo(v.x,v.y);
        a=p;
      }
      ctx.setLineDash([10,6]);ctx.lineWidth=5;ctx.strokeStyle=ink;ctx.stroke();
      ctx.lineWidth=3;ctx.strokeStyle=colors[side];ctx.stroke();ctx.setLineDash([]);
      disk(ctx,a.x,a.y,7,ink);disk(ctx,a.x,a.y,5,colors[side]);
    }
  }
  function vision(team,smokes) {
    const region=new Path2D();
    for(const u of team) {
      if(!alive(u)) continue;
      region.moveTo(u.x,u.y);
      for(let i=0;i<=192;i++) {
        const a=i*Math.PI/96,dx=Math.cos(a),dy=Math.sin(a);
        const d=ray(u,dx,dy,sight,smokes);
        region.lineTo(u.x+dx*d,u.y+dy*d);
      }
      region.closePath();
    }
    return region;
  }
  function paint(canvas,view,own,enemy,preview,r) {
    const ctx=canvas.getContext('2d'),dpr=Math.min(2,window.devicePixelRatio||1);
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h) return;
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)) {
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    }
    const fit=Math.min(w/W,h/H),scale=fit*view.zoom;
    view.scale=scale;
    const clamp=(v,size,span)=>span>size?size/2:Math.max(span/2,Math.min(size-span/2,v));
    const living=r?.allies.filter(alive);
    if(r&&view.follow!==null&&living.length) {
      const u=living.find(x=>x.i===view.follow);
      if(!u&&view.follow>=0) view.follow=-1;
      const contact=x=>r.foes.find(f=>alive(f)&&window.pixelMatch.sees(x,f,r.smokes));
      const lead=u||living.find(contact)||(r.carrier?.own&&alive(r.carrier)?r.carrier:living[0]);
      const opponent=!u&&contact(lead);
      const group=u?[u]:living.filter(x=>dist(x,lead)<220);
      const mean=k=>group.reduce((sum,v)=>sum+v[k],0)/group.length;
      const center=k=>opponent?(lead[k]+opponent[k])*.5:mean(k);
      const ease=view.snap ? 1 : opponent ? .2 : .105;
      view.x+=(center('x')-view.x)*ease;view.y+=(center('y')-22-view.y)*ease;view.snap=false;
    }
    view.x=clamp(view.x,W,w/scale);view.y=clamp(view.y,H,h/scale);
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
    ctx.translate(w/2,h/2);ctx.scale(scale,scale);ctx.translate(-view.x,-view.y);
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(floor,0,0);
    const region=r?vision(r.allies,r.smokes):null;
    if(r) {
      ctx.fillStyle='#11273988';ctx.fillRect(0,0,W,H);
      ctx.save();ctx.clip(region);ctx.drawImage(floor,0,0);ctx.restore();
    } else paths(ctx,preview.side,preview.strategy,preview.site);
    for(const [x,y,label] of [[(!r&&preview.side==='CT')?264:481,16,'CT 出生点'],[480,623,'T 出生点'],
      [266,79,'B 门'],[320,367,'下层通道'],[103,362,'上层通道'],[108,552,'西集市'],
      [388,213,'中门'],[480,425,'中路'],[600,187,'A 小道'],[759,254,'A 长道'],[610,428,'长门']])
      tag(ctx,x,y,label,'#ffedcc',14,'#513825dd');
    if(!r) {
      own.forEach((card,i)=>drawUnit(ctx,{x:376+i*48,y:(preview.side==='T'?568:72)+(i%2?16:0),
        angle:0,hp:100,i,team:preview.side,kit:preview.kit},card.look,0,false));
      return;
    }
    for(const s of r.smokes) {
      if(!visible(r.allies,s,[])&&!r.allies.some(u=>alive(u)&&dist(u,s)<s.r)) continue;
      for(let i=0;i<12;i++) {
        const a=i*2.4+r.time*.23;
        const x=s.x+Math.cos(a)*i*2.4,y=s.y+Math.sin(a)*i*2.4;
        disk(ctx,x,y,24,'#776e68');disk(ctx,x,y-4,22,i%2?'#c5bcb1':'#ddd4c1');
      }
    }
    const bomb=r.bomb||r.drop;
    if(bomb&&(r.mine==='T'||visible(r.allies,bomb,r.smokes))) {
      disk(ctx,bomb.x,bomb.y,13,ink);tag(ctx,bomb.x,bomb.y,'C4','#ffbb56');
    }
    for(const u of r.units.filter(alive).sort((a,b)=>a.y-b.y)) {
      if(!u.own&&!visible(r.allies,u,r.smokes)) continue;
      drawUnit(ctx,u,(u.own?own:enemy)[u.i].look,r.time,u.own&&u.i===view.follow);
      if(u===r.carrier) tag(ctx,u.x+21,u.y-29,'C4','#ffdf71',10);
    }
    ctx.save();ctx.clip(region);
    if(r.grenade) {
      const {from,to,time}=r.grenade,f=Math.min(1,(r.time-time)/.55);
      const x=from.x+(to.x-from.x)*f,y=from.y+(to.y-from.y)*f;
      const z=y-26*Math.sin(Math.PI*f);
      disk(ctx,x,y,4,'#543b3466');disk(ctx,x,z,6,ink);disk(ctx,x,z,4,'#acbc8a');
      line(ctx,x-3,z,x+3,z,'#fff5c8',2);
    }
    for(const s of r.shots) {
      const {from:a,end:b}=s;
      const dx=b.x-a.x,dy=b.y-a.y;
      const f=Math.min(.42,15/(Math.hypot(dx,dy)||1)),x=a.x+dx*f,y=a.y+dy*f;
      line(ctx,x,y,b.x,b.y,colors[s.team],3.5);
      line(ctx,x,y,b.x,b.y,'#fff9bf',1.5);disk(ctx,x,y,4,'#fff398');
      if(s.hit) for(let i=0;i<6;i++) {
        const angle=i*1.047+r.time*2;
        line(ctx,b.x,b.y,b.x+Math.cos(angle)*9,b.y+Math.sin(angle)*9,'#ffe271',2);
      }
    }
    ctx.restore();
    if(r.actor&&(r.actor.own||visible(r.allies,r.actor,r.smokes))) {
      const {x,y}=r.actor;
      tag(ctx,x,y+23,(r.bomb?'拆弹 ':'安装 ')+Math.floor(100*r.progress/(r.bomb?3:2))+'%','#ffe073');
    }
    // 无论地图缩放比例，气泡均以屏幕坐标排版。只为存活的己方角色显示。
    const radio=r.radio,speaker=radio&&r.allies[radio.slot];
    if(speaker&&alive(speaker)&&r.time-radio.at<2.6) {
      const x=w/2+(speaker.x-view.x)*scale,y=h/2+(speaker.y-view.y)*scale;
      if(x<0||y<0||x>w||y>h) return;
      ctx.save();ctx.setTransform(dpr,0,0,dpr,0,0);
      const size=w<600?13:15;
      ctx.font='bold '+size+'px system-ui';
      const half=Math.ceil(ctx.measureText(radio.text).width/2)+12;
      const cx=Math.max(half+5,Math.min(w-half-5,x));
      const above=y-62*scale>45,cy=above?y-62*scale-24:y+scale*9+22;
      const tip=Math.max(cx-half+8,Math.min(cx+half-8,x));
      const sign=above?1:-1;
      ctx.fillStyle='#fff5d7';ctx.strokeStyle=ink;ctx.lineWidth=2;
      ctx.beginPath();ctx.roundRect(cx-half,cy-16,2*half,32,6);ctx.fill();ctx.stroke();
      ctx.beginPath();ctx.moveTo(tip-6,cy+15*sign);ctx.lineTo(tip,cy+23*sign);
      ctx.lineTo(tip+6,cy+15*sign);ctx.fill();ctx.stroke();
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=ink;
      ctx.fillText(radio.text,cx,cy);ctx.restore();
    }
  }
  return {paint};
};
