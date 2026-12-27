// 室内使用独立的格子坐标。镇上的行走器留在门口，出门时继续使用。
window.createTownHome=function(map,art,world,hero) {
  'use strict';
  const door=map.places.find(p=>p.name==='我的小屋');
  const entry={x:7,y:9}, bedside={x:3,y:7};
  let walker, left, top, scale, backdrop, lighting;
  const near=()=>Math.hypot(hero.walker.position.x-door.x,hero.walker.position.y-door.y)<=1.5;
  function clear(x,y) {
    if(!Number.isInteger(x)||!Number.isInteger(y)||x<1||x>13||y<4||y>10) return false;
    if(x<=4&&y<=6 || x===5&&y===4) return false; // 床与床头柜
    if(x>=10&&y<=5 || x===11&&y===6) return false; // 书桌与凳子
    if(y>=8&&(x<=2||x>=11)&&y<=9) return false; // 盆栽与收纳箱
    return true;
  }
  function enter(saved) {
    walker=map.createWalker(saved&&clear(saved.x,saved.y)?saved:entry,clear);
    world.room=walker.cell;
  }
  if(world.room) enter(world.room);
  function leave() {walker=null;world.room=null;}
  function byBed() {
    if(!walker) return false;
    const {x,y}=walker.position;
    return Math.hypot(Math.max(0,x-3.8),Math.max(0,y-6))<=1.55;
  }
  function click(x,y) {
    const a=(x-left)/scale,b=(y-top)/scale;
    if(a>=96&&a<144&&b>=154&&b<188) return 'leave';
    const bed=a>=20&&a<74&&b>=39&&b<=113;
    return walker.navigate(bed?bedside:{x:Math.floor(a/16),y:Math.floor(b/16)})?'walk':'blocked';
  }

  function furnish(night) {
    const sheet=document.createElement('canvas');
    sheet.width=240;sheet.height=192;
    const c=sheet.getContext('2d');
    const ink='#472e36', dark='#754038', wood='#af633d', honey='#e19a53', gold='#ffd783', ivory='#fff0c4';
    const shadow='#612d384f', green='#21615b', teal='#368c7b', mint='#8cc58c';
    function box(x,y,w,h,color) {c.fillStyle=color;c.fillRect(x,y,w,h);}
    function panel(x,y,w,h,edge,face,light) {
      box(x,y,w,h,edge);box(x+2,y+2,w-4,h-4,face);
      if(light) box(x+2,y+2,w-4,2,light);
    }
    function diamond(x,y,r,color) {
      for(let i=-r;i<=r;i++) box(x-r+Math.abs(i),y+i,2*(r-Math.abs(i))+1,1,color);
    }
    function plant(x,y) {
      box(x-10,y,22,3,shadow);
      panel(x-7,y-10,14,12,dark,'#ce6947',honey);
      panel(x-9,y-13,18,6,dark,'#ffac5c');
      for(const [dx,dy] of [[-7,-16],[6,-18],[0,-24],[-4,-20],[3,-15]]) {
        diamond(x+dx,y+dy,6,green);diamond(x+dx-1,y+dy-2,4,'#5a994b');
        box(x+dx-3,y+dy-4,4,2,'#b9d76a');
      }
    }
    // 木梁、墙裙、错缝地板
    box(6,13,228,178,'#0a1820');panel(5,5,230,182,ink,dark,wood);
    panel(10,9,220,174,ink,honey,gold);
    box(15,14,210,45,'#f2bf7c');
    for(let x=17;x<225;x+=10) {
      box(x,14,2,40,'#ebb173');box(x+2,14,1,40,'#ffd491');
    }
    for(let j=0;j<15;j++) {
      const y=56+j*8;
      box(15,y,210,8,'#9e5438');
      for(let i=-1;i<6;i++) {
        const a=15+i*42+(j%3)*14, x=Math.max(a,15), w=Math.min(225,a+41)-x;
        if(w<1) continue;
        box(x,y,w,7,['#d78c52','#e09a5b','#d48a4d','#e7a15f'][(i+1+j*3)%4]);
        box(x,y,w,1,'#ffc373');
        if(w>23) {
          box(x+4,y+3,10,1,'#f7ad65');box(x+w-11,y+5,7,1,'#bd7044');
          box(x+1,y+4,1,1,dark);
        }
      }
    }
    box(15,56,210,7,shadow);box(15,56,4,120,shadow);
    for(const x of [9,222]) panel(x,10,9,171,ink,wood,honey);
    panel(12,49,216,10,dark,wood,honey);panel(9,7,222,9,ink,wood,honey);
    for(const x of [12,138]) panel(x,174,90,10,ink,wood,honey);
    panel(101,174,38,10,dark,honey,gold);
    // 带窗格的窗户和束起的帘子
    panel(90,16,60,36,dark,honey,gold);
    box(94,19,52,29,night?'#38517c':'#8ed6dc');
    if(night) {
      diamond(131,26,5,ivory);diamond(133,24,4,'#38517c');
      for(const x of [100,109,124,139]) box(x,22+x%7,1,2,ivory);
    } else {
      box(100,26,16,3,ivory);box(105,24,6,2,ivory);box(128,24,12,2,ivory);
    }
    for(let i=0;i<52;i++) {
      const h=5+Math.round(Math.sin(i*.21)*3+Math.cos(i*.52)*2);
      box(94+i,48-h,1,h,night?'#203858':'#6ca36b');
    }
    box(119,18,3,31,wood);box(93,32,54,3,wood);box(93,32,54,1,gold);
    panel(85,48,70,6,dark,honey,ivory);
    for(let i=0;i<33;i++) {
      const w=6+Math.floor(Math.abs(19-i)*.46);
      for(const x of [87,153-w]) {
        box(x,16+i,w,1,green);box(x+2,16+i,w-4,1,teal);box(x+3,16+i,2,1,mint);
      }
    }
    for(const x of [86,146]) box(x,34,8,3,gold);
    panel(82,13,76,5,dark,honey);
    // 菱纹地毯和门垫
    for(let x=78;x<164;x+=4) box(x,91,2,57,ivory);
    panel(75,93,90,53,dark,'#bd5442');
    panel(79,97,82,45,gold,'#a34240');
    for(let x=85;x<=155;x+=10) for(const y of [102,136]) diamond(x,y,2,'#ee9160');
    for(const x of [98,120,142]) {
      diamond(x,119,x===120?15:9,gold);diamond(x,119,x===120?12:7,green);
      diamond(x,119,x===120?7:3,'#f18a56');diamond(x,119,2,ivory);
    }
    panel(98,157,44,15,dark,green,teal);
    for(let y=0;y<4;y++) box(113+y*2,161+y*2,14-y*4,2,ivory);
    // 单人床、折边被子、枕头、床头灯
    box(23,62,52,53,shadow);
    panel(23,42,48,67,ink,wood,honey);panel(28,46,38,12,dark,honey,gold);
    panel(25,55,44,50,dark,'#ebb477',ivory);
    panel(31,57,32,13,'#bf8357',ivory,'#fffbe0');box(35,66,24,2,'#f1d598');
    panel(25,69,44,34,green,teal,mint);box(29,73,2,27,'#70b895');box(63,73,3,27,green);
    box(26,71,42,5,ivory);box(28,76,38,2,'#e6bf7a');
    for(const x of [36,47,58]) for(const y of [83,94]) diamond(x,y,2,x===47?gold:mint);
    panel(23,99,48,11,ink,wood,honey);
    for(const x of [22,65]) {panel(x,96,7,16,ink,honey,gold);panel(x,40,7,16,ink,honey,gold);}
    panel(73,55,20,20,dark,wood,honey);panel(75,62,16,10,dark,honey);box(81,65,4,2,gold);
    box(78,55,10,3,dark);box(82,43,3,13,dark);
    for(let i=0;i<10;i++) box(79-(i>>1),39+i,8+2*(i>>1),1,i===9?wood:i<3?gold:ivory);
    // 书架、书桌、摊开的手记
    panel(165,37,49,6,dark,wood,gold);
    for(let i=0;i<7;i++) {
      const x=169+i*5,h=9+(i*7)%8;
      box(x,37-h,5,h,ink);box(x+1,38-h,3,h-1,[teal,'#ad4840',honey,'#546384'][i%4]);box(x+1,33,3,1,ivory);
    }
    box(161,73,59,25,shadow);
    for(const x of [164,211]) panel(x,77,7,19,ink,wood);
    panel(161,61,59,24,ink,wood,honey);panel(161,61,59,18,dark,honey,gold);
    for(const x of [173,184]) {box(x,66,11,10,wood);box(x,65,10,10,ivory);for(const y of [68,71]) box(x+2,y,6,1,'#c19272');}
    plant(209,70);
    panel(175,89,20,17,dark,wood);panel(174,87,22,13,ink,honey,gold);
    plant(34,149);
    box(178,139,42,16,shadow);
    panel(179,130,39,23,ink,wood,honey);panel(179,127,39,14,ink,honey,gold);
    for(const x of [184,209]) box(x,129,3,22,dark);
    panel(194,137,9,9,dark,gold);
    if(night) box(0,0,240,192,'#25224d60');
    else for(let i=0;i<65;i++) for(const x of [99,122]) box(x-(i>>1),59+i,18,1,'#fff5b92a');
    const glow=c.createRadialGradient(83,45,2,83,45,night?49:21);
    glow.addColorStop(0,'#fff8bcdb');glow.addColorStop(1,'#ffad3800');box(30,0,105,99,glow);
    return sheet;
  }
  function draw(ctx,width,height,clock) {
    const night=world.minutes%1440<360||world.minutes%1440>=1080;
    if(lighting!==night) {backdrop=furnish(night);lighting=night;}
    const padding=Math.min(72,height*.15);
    scale=Math.min((width-12)/240,(height-padding*2)/192);
    left=(width-scale*240)/2;top=(height-scale*192)/2;
    ctx.setTransform(ctx.canvas.width/width,0,0,ctx.canvas.height/height,0,0);
    ctx.fillStyle='#152b30';ctx.fillRect(0,0,width,height);
    ctx.imageSmoothingEnabled=false;
    ctx.translate(left,top);ctx.scale(scale,scale);
    ctx.drawImage(backdrop,0,0);
    ctx.fillStyle='#fff3b2';
    for(const p of walker.path) ctx.fillRect(p.x*16+7,p.y*16+7,3,3);
    const p=walker.position;
    const x=Math.round(p.x*16)+8,y=Math.round(p.y*16)+8;
    ctx.translate(x,y);
    window.townPixels.draw(ctx,art,hero.look,walker.walking?'move':'rest',walker.facing,clock);
    return {x:left+x*scale,y:top+y*scale,scale};
  }
  return {door,near,byBed,enter,leave,click,draw,get walker(){return walker;}};
};
