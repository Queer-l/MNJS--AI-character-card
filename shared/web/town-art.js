// 原生像素坐标，一格 16 像素。地面和静态物件按需绘制到缓存，动态层按脚底深度排序。
window.createTownArt = function (map) {
  'use strict';
  const size = 16;
  let seed = 91, ctx;
  const rand = n => Math.floor((seed = seed * 16807 % 2147483647) / 2147483647 * n);
  function sheet(w,h) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    ctx = canvas.getContext('2d');
    return canvas;
  }
  function box(x,y,w,h,color) {
    ctx.fillStyle = color;
    ctx.fillRect(x,y,w,h);
  }
  function oval(x,y,w,h,color) {
    for (let i = -h; i <= h; i++) {
      const a = Math.round(Math.sqrt(1 - i*i / ((h+.25)**2)) * w);
      box(x-a,y+i,2*a+1,1,color);
    }
  }
  const shade = '#21413948', timber = '#653f37', wood = '#b77141', light = '#f6bd6a';
  const petals = ['#fff9ce','#ff9289','#ffdc51','#f18bbe','#d8baff'];
  function flower(x,y,color) {
    box(x,y,1,4,'#447345');
    box(x-1,y+2,3,1,'#639244');
    box(x-1,y-1,3,2,color);
    box(x,y,1,1,'#f59b45');
  }
  const floor = sheet(map.width*size,map.height*size);
  const ripples = [];
  for (let j = 0; j < map.height; j++) for (let i = 0; i < map.width; i++) {
    const t = map.tile(i,j);
    const x = i*size, y = j*size;
    ctx.save();
    ctx.translate(x,y);
    if (t === 'grass' || t === 'crops') {
      const lush = Math.sin(i*.54+j*.7)+Math.cos(j*.71-i*.3) > 0;
      box(0,0,16,16,lush ? '#97c95e' : '#a1d164');
      for (let k=0;k<12;k++) {
        const a=rand(15), b=rand(16);
        box(a,b,2,1,['#bcdd70','#83ba58','#acd965'][rand(3)]);
        if (!rand(4)) {
          box(a,b-1,1,2,'#75ac50');
          box(a+2,b-2,1,2,'#85ba51');
        }
      }
      if (!rand(6)) for (let n=0;n<3;n++) flower(2+rand(12),3+rand(10),petals[(i+j)%5]);
      if (t === 'crops') for (let a=0;a<16;a+=8) {
        box(a,0,7,16,'#a66841');
        box(a,0,5,16,'#c4864e');
        for (let b=3;b<16;b+=8) {
          oval(a+3,b+1,3,3,'#576e32');
          oval(a+2,b,2,2,'#86ab36');
          box(a+2,b-1,3,2,'#ffca46');
        }
      }
    } else if (t === 'water' || t === 'bridge') {
      box(0,0,16,16,'#4fadc0');
      for (let n=0;n<4;n++) box(rand(13),rand(16),3+rand(4),1,'#61bdc8');
      if (t === 'water') {
        if (!rand(3)) ripples.push([x+rand(13),y+rand(14)]);
        for (let d=0;d<4;d++) {
          ctx.save();
          ctx.translate(8,8); ctx.rotate(d*Math.PI/2); ctx.translate(-8,-8);
          const near = map.tile(i+[0,1,0,-1][d],j+[-1,0,1,0][d]);
          if (near && !['water','bridge'].includes(near)) {
            box(0,0,16,5,'#90d9c3');
            box(0,0,16,3,'#835339');
            box(0,0,16,1,'#699c49');
            for (let n=0;n<6;n++) box(rand(14),1,3,1,wood);
          }
          ctx.restore();
        }
        if (!rand(10)) {
          oval(8,8,5,3,'#317687'); oval(8,7,5,3,'#69ad64');
          box(7,4,3,3,'#ffa4bc'); box(6,6,5,1,'#ffdfd9');
        }
      } else {
        for (let a=0;a<16;a+=8) {
          box(a,0,8,16,timber); box(a,0,7,16,wood); box(a,0,2,16,'#da9552');
          box(a+4,rand(8),1,7,'#9c5e37');
        }
        if (j!==22 && j!==36) {
          const b = j===21 || j===35 ? 1 : 11;
          box(0,b,16,4,timber); box(0,b,16,2,light);
          box(4,b-1,5,6,timber); box(5,b-1,3,3,'#e4ac61');
        }
      }
    } else {
      const square = t === 'square';
      box(0,0,16,16,square ? '#cda979' : '#edc783');
      if (square) {
        for (let b=0;b<16;b+=4) for (let a=b%8;a<16;a+=8) {
          box(a,b,7,3,['#f3d79d','#e8c493','#f5d49a','#edcc97'][rand(4)]);
          box(a,b,5,1,'#ffe7b34f');
        }
        if (map.tile(i-1,j)!=='square') for (let b=4;b<16;b+=8) box(0,b,3,3,'#efce9f');
      } else {
        for (let k=0;k<8;k++) box(rand(14),rand(16),2+rand(3),1,rand(2)?'#d9ad72':'#ffe09c');
        for (let d=0;d<4;d++) {
          if (map.tile(i+[0,1,0,-1][d],j+[-1,0,1,0][d])!=='grass') continue;
          ctx.save(); ctx.translate(8,8); ctx.rotate(d*Math.PI/2); ctx.translate(-8,-8);
          for (let a=0;a<16;a+=2) {
            const b=rand(3);
            box(a,0,2,b+2,'#d3a96b'); box(a,0,2,b+1,'#afca62');
          }
          ctx.restore();
        }
      }
    }
    ctx.restore();
  }

  const palettes = [
    ['#275847','#378054','#55a64b','#85c34a','#b6dc56'],
    ['#26554c','#2b795d','#359467','#60b75c','#97d964'],
    ['#35563d','#628036','#94ae36','#c7cf40','#f4e366'],
    ['#714952','#bd6360','#e98579','#ffa597','#ffcab2']
  ];
  function drawTreeCrown(x,y,w,h,p) {
    oval(x,y,w,h,p[0]);
    oval(x,y-2,w-1,h-1,p[1]);
    for (let i=0;i<28;i++) {
      const angle=i*2.4, r=Math.sqrt(i/28);
      const a=x+Math.round(Math.cos(angle)*(w-3)*r);
      const b=y+Math.round(Math.sin(angle)*(h-3)*r);
      const c=b>y+2 ? 1 : a+b>x+y ? 2 : 3;
      oval(a,b,4,3,p[c]);
      box(a-2,b-2,3,1,p[c+1]); box(a+1,b-1,2,1,p[c+1]);
    }
  }
  function tree(variant) {
    oval(2,3,16,5,shade);
    box(-4,-24,9,27,timber); box(-3,-18,4,20,wood);
    box(-6,2,13,2,timber); box(-5,2,4,1,wood);
    const palette = palettes[variant % 4];
    if (variant === 4) {
      for (let i=0;i<3;i++) {
        const w=15-3*i, y=-10-i*11;
        for (let j=0;j<=w;j++) {
          box(-j,y-w+j,2*j+1,4,'#20554c');
          box(1-j,y-w+j,2*j,2,'#31805b');
          box(1-j,y-w+j,j,2,'#54a45a');
          if (j%3===0) box(-j,y-w+j,3,2,'#85c354');
        }
      }
    } else {
      drawTreeCrown(0,-19,17,12,palette);
      drawTreeCrown(-2,-30,13,10,palette);
      if (variant===0) for (const [x,y] of [[-8,-28],[8,-20],[-4,-14]]) {
        oval(x,y,2,2,'#bd4840'); box(x-1,y-1,2,1,'#ff9656');
      }
    }
  }
  function flowers() {
    oval(0,3,9,3,shade);
    box(-8,-4,16,8,timber); box(-7,-3,14,6,wood);
    box(-8,-3,16,2,light);
    for (let i=-6;i<=6;i+=3) flower(i,-5-rand(4),petals[rand(5)]);
  }
  function lamp() {
    oval(1,3,6,2,shade);
    box(-2,-23,5,26,'#43373b'); box(-1,-20,1,22,'#907061');
    for (const y of [-20,-5,1]) { box(-3,y,7,3,'#493535'); box(-2,y,5,1,light); }
    box(-5,-30,11,11,'#533d40'); box(-4,-29,9,8,'#f7ac49');
    box(-3,-28,6,6,'#fff1a0'); box(0,-29,1,8,'#c5793d');
    for (let i=0;i<4;i++) box(-2*i,-34+i,i*4+1,2,'#334047');
    box(-1,-36,3,3,light);
  }
  function fence() {
    box(-8,-7,16,4,timber); box(-8,-7,16,2,light);
    box(-8,-1,16,4,timber); box(-8,-1,16,2,wood);
    box(-3,-10,6,15,timber); box(-2,-10,4,13,wood);
    box(-2,-10,4,3,light);
  }
  function bench() {
    oval(1,5,21,4,shade);
    for (const x of [-16,13]) box(x,-11,4,18,'#523f39');
    for (const y of [-10,-5,0,3]) {
      box(-19,y,38,4,timber); box(-18,y,36,3,wood); box(-18,y,36,1,light);
    }
  }
  const roofs = {
    command:['#263442','#31495a','#476873','#86a498'],
    tavern:['#522736','#852e43','#ae4153','#ec8255'],
    bread:['#803b32','#bb4632','#e35f36','#ff9950'],
    coffee:['#205354','#217477','#389993','#76c5a6'],
    shop:['#643e59','#914c6b','#bf6181','#ed96a3'],
    home:['#384562','#49648a','#5d8caa','#98c3c9']
  };
  function house(style) {
    const colors = roofs[style] || ({farm:roofs.bread,cabin:roofs.coffee,library:roofs.shop,house:roofs.home})[style];
    const shop = ['coffee','bread','shop','tavern'].includes(style);
    const dark = '#543539';
    oval(3,1,57,9,shade);
    box(-52,-53,104,57,dark); box(-49,-48,98,48,'#eaa55e');
    for (let y=-43;y<-2;y+=5) {
      box(-49,y,98,4,'#ffe2a1');
      for (let i=0;i<5;i++) box(rand(94)-49,y+2,4,1,'#f5c681');
    }
    for (let x of [-50,-18,14,46]) {
      box(x,-44,5,45,timber); box(x+1,-44,2,44,wood);
    }
    box(-50,-5,100,7,timber);
    for (let x=-49;x<49;x+=10) {
      box(x,-4,9,5,'#95807a'); box(x,-4,8,1,'#ddc699');
    }
    for (const x of [-33,33]) {
      box(x-12,-30,24,21,dark); box(x-10,-28,20,17,'#537888');
      box(x-10,-27,19,4,'#83bac0'); box(x-9,-22,2,10,'#ffda89');
      box(x-1,-29,2,19,'#ffc676'); box(x-11,-22,22,2,'#ffc676');
      box(x-13,-11,26,4,timber);
      for (let a=-10;a<12;a+=3) flower(x+a,-11-rand(4),petals[rand(4)]);
    }
    box(-12,-29,24,32,dark); box(-10,-27,20,29,wood);
    for(let x=-9;x<10;x+=4) box(x,-26,3,28,'#985338');
    box(-7,-23,14,12,dark); box(-6,-22,12,10,'#ffdb7b');
    box(-1,-23,2,11,timber); box(-7,-18,14,2,timber);
    box(5,-8,3,3,'#ffdc66');
    box(-15,2,30,5,'#846156'); box(-14,2,28,3,'#dec695');
    // 烟囱、瓦片、檐口和山墙。
    box(29,-80,14,32,dark); box(31,-79,10,29,'#b76142');
    for(let y=-78;y<-56;y+=4) box(31,y,10,1,'#eda168');
    box(27,-82,18,6,dark); box(28,-81,16,3,'#d88957');
    box(-56,-44,112,9,dark); box(-53,-41,106,4,wood);
    for (let row=0;row<8;row++) {
      const w=45+row*2, y=-75+row*4;
      box(-w-1,y-1,2*w+2,8,dark);
      box(-w,y,2*w,6,colors[0]);
      for (let a=-w+1;a<w-3;a+=6) {
        box(a,y,5,5,colors[rand(4)?2:1]); box(a,y,5,1,colors[3]);
      }
    }
    box(-47,-77,94,4,colors[0]); box(-46,-77,92,2,colors[3]);
    for (let n=0;n<30;n++) {
      const w=Math.round(n*.92);
      box(-w,-76+n,w*2+1,7,dark);
      if (w>4) box(4-w,-74+n,2*w-7,4,'#ffdc8c');
      box(-w,-77+n,2,3,colors[3]); box(w-2,-77+n,2,3,colors[2]);
    }
    oval(0,-53,10,10,dark); oval(0,-53,8,8,'#ffe8ad');
    if (style==='bread') {
      oval(0,-53,7,4,'#c06d2f');
      for(let x=-4;x<6;x+=4) box(x,-56,2,4,'#ffc04f');
    } else if (style==='coffee') {
      oval(4,-52,3,3,timber); box(-5,-55,9,6,timber); box(-3,-60,1,4,wood); box(1,-59,1,3,wood);
    } else if (style==='tavern') {
      box(1,-56,6,7,dark);box(1,-54,4,3,'#ffe8ad');
      box(-5,-58,9,11,dark);box(-4,-56,7,8,'#e08a34');box(-2,-55,2,6,'#ffd76c');
      for(const x of [-4,-1,1]) oval(x,-57,2,2,'#fffad8');
    } else if (style==='command') {
      bullseye(0,-53);
      box(-36,-87,2,12,timber);box(-34,-86,13,7,'#ee6239');box(-32,-85,6,3,'#fff0bc');
      for(const d of [-1,1]) {
        const x=d*47;
        box(x-6,-38,12,23,dark);
        box(x-5,-37,10,20,d===1?'#267da4':'#e96035');
        for(let i=-4;i<=4;i++) box(x+i,-27-Math.abs(i),1,3,'#ffebae');
      }
    } else if (style==='library') {
      box(0,-60,1,8,dark); box(0,-53,5,1,dark);
    } else {
      oval(0,-53,7,7,'#55878c'); box(-7,-54,15,2,light); box(-1,-60,2,15,light);
    }
    if (shop) {
      box(-45,-38,90,11,dark);
      for(let i=-5;i<=5;i++) {
        const color=i%2 ? colors[2] : '#fff3cb';
        box(i*8-4,-38,8,9,color); oval(i*8,-29,4,3,dark); oval(i*8,-30,4,3,color);
        box(i*8-4,-38,8,2,i%2 ? colors[3] : '#ffe2a3');
      }
    } else {
      box(-17,-34,34,6,timber); box(-16,-34,32,3,colors[2]);
    }
  }
  function bullseye(x,y) {
    for(const [r,c] of [[9,'#522e34'],[7,'#fff4cb'],[6,'#e44f34'],[4,'#fff4cb'],[2,'#e44f34']]) oval(x,y,r,r,c);
  }
  function target() {
    oval(0,2,9,2,shade);
    for(let i=0;i<10;i++) for(const d of [-1,1]) box(d*Math.floor(i/2)-1,i-8,3,2,timber);
    bullseye(0,-14);
  }
  function fountain() {
    oval(1,6,27,16,shade);
    for (const [y,h,c] of [[4,16,'#59596a'],[3,15,'#8d8e94'],[0,15,'#575d70'],[-2,14,'#ffe6b8'],[-3,13,'#d0bc98']]) oval(0,y,24,h,c);
    oval(0,-3,20,11,'#446f87'); oval(0,-2,19,10,'#54c7d1');
    oval(-1,-2,14,7,'#a2eef1'); oval(0,-2,13,6,'#49aebf');
    oval(0,-3,9,5,'#686977'); oval(0,-5,9,4,'#e5d4ae');
    box(-5,-20,11,16,'#998788'); box(-4,-20,5,15,'#f2daab');
    oval(0,-17,13,6,'#71697a'); oval(0,-20,14,6,'#ffe5bb');
    oval(0,-21,11,4,'#55bfcd'); oval(0,-23,5,3,'#ede1bd');
  }
  const sprites = new Map();
  const spriteKey = object => object.style || object.type + (object.variant ?? '');
  for (const object of map.objects) {
    const key = spriteKey(object);
    if (sprites.has(key)) continue;
    const canvas = sheet(128,112);
    ctx.translate(64,88);
    ({ tree, house, lamp, bench, fence, flowers, fountain, target })[object.type](object.style ?? object.variant);
    sprites.set(key,canvas);
  }
  const colors={
    forest:['#754035','#28666c','#419c92','#ea5031'],
    lake:['#304265','#334776','#688dd8','#ffba4b'],
    sunset:['#8e362b','#a23b2e','#e67742','#fff1cb'],
    lilac:['#493053','#593674','#b18bd7','#ef6995']
  };
  function player(context,facing,frame,key,action) {
    ctx=context;
    const step = action==='move'?[0,2,0,-2][frame]:0;
    const [hair,coat,shirt,scarf]=Object.hasOwn(colors,key)?colors[key]:colors.forest;
    const side = facing==='right'||facing==='left', back = facing==='up';
    ctx.save();
    if (facing==='left') ctx.scale(-1,1);
    const ink='#422f39', skin='#ffcf94';
    oval(0,3,8,3,'#593b4259');
    for(const d of [-1,1]) {
      const x = side ? d*step-2 : d*3-2;
      const y = side ? 0 : Math.min(0,d*step);
      box(x,y-5,5,9,ink); box(x+1,y,3,2,'#9a5937');
    }
    if (action==='rest') ctx.translate(0,[1,2,2,1][frame]);
    else if (Math.abs(step)===2 || (action==='talk'&&frame===1)) ctx.translate(0,-1);
    box(-6,-11,13,11,ink); box(-5,-10,11,8,coat); box(-3,-10,6,8,shirt);
    for(const d of (side?[0]:[-1,1])) {
      const x = side ? -step-2 : d*6-2, y = side ? -5 : d*step-5;
      box(x,y-5,5,9,ink); box(x+1,y-4,3,5,'#82cec0'); box(x+1,y,3,2,skin);
    }
    box(-6,-12,13,5,ink); box(-5,-11,11,3,scarf); box(-5,-10,7,1,'#ff9854');
    box(-6,-23,13,15,ink); box(-8,-21,17,10,ink); box(-7,-22,15,10,hair);
    box(-5,-24,10,2,ink); box(-4,-23,8,3,hair);
    box(-5,-21,6,2,'#ac6341'); box(-6,-19,3,2,'#ac6341');
    if (!back) {
      const x=side?0:-5;
      box(x,-16,side?8:11,6,skin); box(x+1,-10,side?5:9,1,skin);
      box(x,-17,3,2,hair); box(x+4,-17,2,2,hair);
      for (const a of (side?[5]:[-3,3])) {
        box(a,-15,2,4,ink); box(a,-15,1,1,'#fff7d6');
        box(a-1,-11,2,1,'#f29370');
        if(action==='rest'&&frame===2) box(a,-15,2,3,skin);
      }
      if(action==='talk') box(side?6:0,-11,2,frame%2+1,'#ad4c3c');
    } else {
      box(-5,-9,11,8,ink); box(-4,-8,9,6,wood); box(-4,-8,9,3,light);
    }
    ctx.restore();
  }
  // 伞柄偏到手边，伞沿只覆盖发顶，保留角色的脸和表情。
  function makeUmbrellaSprite(light,base,shade) {
    const sprite=sheet(33,37), edge='#392d46';
    box(23,11,2,23,edge);box(23,14,1,17,'#fff2bd');
    box(21,34,4,2,edge);box(20,32,2,3,edge);
    box(15,0,3,4,edge);box(16,1,1,2,light);
    for(let x=-16;x<=16;x++) {
      const d=Math.abs(x),y=3+Math.round(11*(1-Math.sqrt(1-(d/16)**2)));
      const hem=Math.floor(17-Math.min(d%10,Math.abs(10-d))*.4);
      box(x+16,y,1,hem-y+1,edge);
      if(d<16) {
        box(x+16,y+1,1,hem-y-1,d<5?light:d<11?base:shade);
        box(x+16,hem-2,1,2,d<5?base:shade);
      }
    }
    box(9,6,4,1,'#fff5cf');box(7,7,2,2,'#fff5cf');
    return sprite;
  }
  const umbrellas=[
    makeUmbrellaSprite('#fff49e','#ffbe39','#e97a28'),makeUmbrellaSprite('#ffb497','#ff7669','#c13f5f'),
    makeUmbrellaSprite('#a2ffdf','#46cbb8','#208493'),makeUmbrellaSprite('#e4c2ff','#b496f2','#7553ad')
  ];
  function umbrella(c,id) {
    c.drawImage(umbrellas[id==='player'?0:1+id.charCodeAt(0)%3],-16,-39);
  }
  // 雨丝只在初始化时绘制，之后按不同速度平移两层可平铺的像素图。
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  function streaks(count,length) {
    const layer=sheet(256,256);
    for(let i=0;i<count;i++) {
      const x=rand(252)+3,y=rand(246);
      const color=['#bde6ff72','#d4f1ff96','#effcffb0'][rand(3)];
      for(let j=0;j<length;j++) box(x-j,y+j*3,1,3,color);
    }
    return layer;
  }
  const drizzle=streaks(84,2),downpour=streaks(124,3);
  function rain(c,left,top,w,h,clock,heavy) {
    c.fillStyle=heavy?'#142c5860':'#25467536';
    c.fillRect(left,top,w,h);
    const t=motion.matches?0:clock;
    function layer(sprite,speed) {
      const dx=Math.floor(-t*speed),dy=Math.floor(t*speed*3);
      const x0=dx+Math.floor((left-dx)/256)*256,y0=dy+Math.floor((top-dy)/256)*256;
      for(let y=y0;y<top+h;y+=256) for(let x=x0;x<left+w;x+=256) c.drawImage(sprite,x,y);
    }
    layer(drizzle,heavy?48:32);
    if(heavy) layer(downpour,72);
  }
  const drops=[];
  for(let j=0;j<map.height;j+=2) for(let i=0;i<map.width;i+=2) {
    const x=i*size+5+rand(22),y=j*size+3+rand(26);
    const tile=map.tile(x>>4,y>>4);
    drops.push({x,y,phase:rand(40),water:tile==='water',puddle:(tile==='path'||tile==='square')&&!rand(3)});
  }
  function splashes(c,left,top,w,h,clock,heavy) {
    const frame=motion.matches?0:Math.floor(clock*12);
    for(const {x,y,phase,water,puddle} of drops) {
      if(x<left-8||x>left+w+8||y<top-3||y>top+h+3) continue;
      if(puddle) {
        c.fillStyle='#609bb385';c.fillRect(x-6,y-1,12,3);c.fillRect(x-3,y+2,6,1);
        c.fillStyle='#e0faffb0';c.fillRect(x-4,y-1,5,1);
      }
      const r=(frame+phase)%(heavy?20:40);
      if(r>3) continue;
      c.fillStyle=r===3?'#cefbff75':'#e4ffffda';
      if(!r) c.fillRect(x,y-2,1,3);
      else {
        c.fillRect(x-r-1,y,2,1);c.fillRect(x+r,y,2,1);
        if(water||puddle) {
          c.fillRect(x-r+1,y-1,2*r-1,1);c.fillRect(x-r+1,y+1,2*r-1,1);
        }
      }
    }
  }
  return { floor, sprite: o => sprites.get(spriteKey(o)), player, ripples, size, umbrella, rain, splashes };
};
