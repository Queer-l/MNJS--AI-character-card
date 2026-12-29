window.townPixels = (() => {
  'use strict';
  const choices = {
    auto:'自动匹配', forest:'青林旅人', lake:'蓝湖旅人', sunset:'落日旅人', lilac:'紫藤旅人',
    clemensa:'克莱门莎', angelina:'予愿安洁莉娜', zhuang:'庄方宜'
  };
  const sheets=['clemensa','angelina','zhuang'];
  const colors=['forest','lake','sunset','lilac'];
  const prefix='data:image/png;base64,';
  function appearance(person) {
    let key=person.pixel||'auto';
    if (key==='auto') key=sheets.find(s=>choices[s]===person.name) ||
      colors[Array.from(person.name||'').reduce((n,c)=>n+c.codePointAt(0),0)%colors.length];
    const src=sheets.includes(key)?'town-sprites/'+key+'.png':
      typeof key==='string' && key.startsWith(prefix) && key.length<=350000 ? key : null;
    const img=src?new Image():null;
    if(img) img.src=src;
    return {key,img};
  }
  function draw(ctx,art,look,action,direction,clock) {
    const moving=action==='move', talking=action==='talk';
    const idle=action==='idle';
    const frame=idle?0:Math.floor(clock*(moving?8:talking?6:2.5))%4;
    const {img,key}=look;
    if(img?.naturalWidth) {
      const size=img.naturalWidth/4;
      const row=moving||idle?['down','left','right','up'].indexOf(direction):talking?4:5;
      ctx.fillStyle='#28333255';
      ctx.fillRect(-7,2,15,3);
      ctx.imageSmoothingEnabled=false;
      ctx.drawImage(img,frame*size,row*size,size,size,-16,-26,32,32);
    } else art.player(ctx,direction,frame,key,action);
  }
  const markup = `<fieldset class="pixel-field"><legend>大世界 · 像素形象</legend>
    <div><canvas width="36" height="36"></canvas><div>
      <select aria-label="像素形象" data-look>${Object.entries(choices).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}<option value="custom" hidden>已导入的形象</option></select>
      <select aria-label="动作预览" data-preview><option value="move">移动</option><option value="talk">交谈</option><option value="rest">休息</option></select>
    </div></div>
    <label>导入 PNG 精灵图<input type="file" accept=".png,image/png"></label>
    <small>4 列 × 6 行，每行动画 4 帧。依次为向下、向左、向右、向上、交谈和休息。每格为 8–128 像素的正方形，文件最多 256 KB。</small>
    <output role="alert"></output></fieldset>`;
  let previewArt;
  function editor(form,person) {
    const field=form.querySelector('.pixel-field');
    const pick=field.querySelector('[data-look]'), action=field.querySelector('[data-preview]');
    const file=field.querySelector('input'), error=field.querySelector('output');
    const ctx=field.querySelector('canvas').getContext('2d');
    let custom=person.pixel?.startsWith?.(prefix)?person.pixel:'';
    const customOption=pick.querySelector('[value="custom"]');
    customOption.hidden=!custom;
    pick.value=custom?'custom':Object.hasOwn(choices,person.pixel)?person.pixel:'auto';
    let look;
    const change=()=>{
      form.pixelValue=pick.value==='custom'?custom:pick.value;
      look=appearance({pixel:form.pixelValue,name:form.elements.name.value});
      error.textContent='';
    };
    change();
    pick.onchange=change;
    form.elements.name.addEventListener('input',change);
    file.onchange=async()=>{
      const input=file.files[0];
      if(!input) return;
      form.pixelPending=true;
      try {
        if(input.size>256*1024) throw new Error('PNG 文件不能超过 256 KB');
        const bytes=new Uint8Array(await input.arrayBuffer());
        if (bytes[0]!==137 || bytes[1]!==80 || bytes[2]!==78 || bytes[3]!==71) throw new Error('请选择 PNG 文件');
        const header=new DataView(bytes.buffer);
        const size=header.getUint32(16)/4;
        if(!Number.isInteger(size)||size<8||size>128||header.getUint32(20)!==size*6) throw new Error('尺寸应为 4 列 × 6 行，例如 192 × 288');
        let binary='';
        for(let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
        const img=new Image();
        img.src=prefix+btoa(binary);
        await img.decode();
        custom=img.src;
        customOption.hidden=false;
        pick.value='custom'; change();
      }catch(e){error.textContent='导入失败，保留原形象。'+e.message;}
      finally {form.pixelPending=false;file.value='';}
    };
    const timer=setInterval(()=>{
      if(!form.isConnected||!form.closest('dialog')?.open) {clearInterval(timer);return;}
      if(!field.offsetWidth) return;
      previewArt??=window.createTownArt(window.townMap);
      ctx.clearRect(0,0,36,36);
      ctx.save();ctx.translate(18,29);
      const t=performance.now()/1000;
      draw(ctx,previewArt,look,action.value,action.value==='move'?['down','left','up','right'][Math.floor(t/1.5)%4]:'down',t);
      ctx.restore();
    },100);
  }
  return { markup, editor, appearance, draw };
})();
