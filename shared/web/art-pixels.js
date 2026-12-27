// 模型返回的原图留在画廊。只在预览时切片，应用与下载共用同一份透明 PNG。
window.artPixels = (() => {
  'use strict';
  const cell=192, width=cell*4, height=cell*6, tile=48;
  const labels=['向下','向左','向右','向上','交谈','休息'];
  function canvas(w,h) {
    const node=document.createElement('canvas');
    node.width=w; node.height=h;
    return node.getContext('2d');
  }

  function removeMatte(data) {
    // 取边缘最常见的底色。兼容模型返回透明图、白底图以及有压缩色差的洋红底图。
    const colors=new Map();
    function sample(i) {
      const color=data[i+3]<100 ? -1 : (data[i]>>4)*256+(data[i+1]>>4)*16+(data[i+2]>>4);
      colors.set(color,(colors.get(color)||0)+1);
    }
    for(let x=0;x<width;x+=4) {sample(x*4);sample(((height-1)*width+x)*4);}
    for(let y=0;y<height;y+=4) {sample(y*width*4);sample((y*width+width-1)*4);}
    const [key]=[...colors].sort((a,b)=>b[1]-a[1])[0];
    const red=(key>>8)*16+8, green=((key>>4)&15)*16+8, blue=(key&15)*16+8;
    const pink=red>175 && green<100 && blue>175;
    const queue=new Int32Array(width*height);
    let count=0;
    for(let i=0;i<data.length;i+=4) {
      const r=data[i],g=data[i+1],b=data[i+2];
      if(data[i+3]<128 || (pink && Math.min(r,b)-g>112 && Math.abs(r-b)<76)) {
        data[i+3]=0;
      } else if(key>=0 && Math.abs(r-red)+Math.abs(g-green)+Math.abs(b-blue)<90) {
        data[i+3]=1;
      } else data[i+3]=255;
    }
    // 白色等普通底色只去掉与画布外沿连通的区域，保留头发、服饰内部的同色像素。
    function visit(n) {
      const i=n*4+3;
      if(data[i]!==1) return;
      data[i]=0; queue[count++]=n;
    }
    for(let x=0;x<width;x++) {visit(x);visit((height-1)*width+x);}
    for(let y=0;y<height;y++) {visit(y*width);visit((y+1)*width-1);}
    for(let j=0;j<count;j++) {
      const n=queue[j];
      if(n%width) visit(n-1);
      if(n%width!==width-1) visit(n+1);
      if(n>=width) visit(n-width);
      if(n<width*(height-1)) visit(n+width);
    }
    for(let i=3;i<data.length;i+=4) if(data[i]===1) data[i]=255;
  }

  // 在理论分界线附近找连续的空隙，允许模型输出的行距、列距略有偏差。
  function cuts(histogram) {
    const result=[0];
    for(let center=cell;center<histogram.length;center+=cell) {
      let best=center, cost=Infinity;
      for(let i=center-64;i<=center+64;i++) {
        let score=Math.abs(i-center)/cell;
        for(let k=-3;k<=3;k++) score+=histogram[i+k];
        if(score<cost) {cost=score;best=i;}
      }
      result.push(best);
    }
    return [...result,histogram.length];
  }

  function frames(data) {
    const rows=new Uint16Array(height), boxes=[];
    for(let i=3;i<data.length;i+=4) if(data[i]) rows[Math.floor(i/4/width)]++;
    const ys=cuts(rows);
    for(let row=0;row<6;row++) {
      const columns=new Uint16Array(width);
      for(let y=ys[row];y<ys[row+1];y++) {
        for(let x=0;x<width;x++) if(data[(y*width+x)*4+3]) columns[x]++;
      }
      const xs=cuts(columns);
      for(let col=0;col<4;col++) {
        let left=width,right=-1,top=height,bottom=-1;
        for(let x=xs[col]+2;x<xs[col+1]-2;x++) {
          if(columns[x]<4) continue;
          left=Math.min(left,x);right=x;
        }
        for(let y=ys[row]+2;y<ys[row+1]-2;y++) {
          let pixels=0;
          for(let x=left;x<=right;x++) if(data[(y*width+x)*4+3]) pixels++;
          if(pixels>=4) {top=Math.min(top,y);bottom=y;}
        }
        const w=right-left+1,h=bottom-top+1;
        if(w<20 || h<40 || (w>xs[col+1]-xs[col]-7 && h>ys[row+1]-ys[row]-7)) {
          throw new Error('第 '+(row+1)+' 行第 '+(col+1)+' 帧未识别到独立小人。请查看原图是否为纯色底、4 列 × 6 行，可复用描述重新生成。');
        }
        boxes.push({left,top,w,h});
      }
    }
    return boxes;
  }

  async function prepare(source) {
    const image=new Image();
    image.src=source;
    await image.decode();
    const input=canvas(width,height), output=canvas(tile*4,tile*6);
    input.drawImage(image,0,0,width,height);
    const pixels=input.getImageData(0,0,width,height);
    removeMatte(pixels.data);
    const boxes=frames(pixels.data);
    input.putImageData(pixels,0,0);
    // 同一行共用缩放比例，保留呼吸和迈步的高度变化，脚底对齐小镇的落脚点。
    for(let row=0;row<6;row++) {
      const group=boxes.slice(row*4,row*4+4);
      const scale=Math.min(44/Math.max(...group.map(b=>b.w)),39/Math.max(...group.map(b=>b.h)));
      group.forEach(({left,top,w,h},col)=>{
        const dw=Math.round(w*scale),dh=Math.round(h*scale);
        output.drawImage(input.canvas,left,top,w,h,col*tile+Math.floor((tile-dw)/2),row*tile+42-dh,dw,dh);
      });
    }
    const sprite=output.getImageData(0,0,tile*4,tile*6);
    for(let i=3;i<sprite.data.length;i+=4) sprite.data[i]=sprite.data[i]<128?0:255;
    output.putImageData(sprite,0,0);
    return output.canvas.toDataURL('image/png');
  }

  async function preview(root,sheet) {
    const look=window.townPixels.appearance({pixel:sheet});
    await look.img.decode();
    if(!root.isConnected) return;
    root.innerHTML=labels.map(label=>'<div><canvas width="40" height="40"></canvas><small>'+label+'</small></div>').join('');
    const contexts=Array.from(root.querySelectorAll('canvas'),node=>node.getContext('2d'));
    function paint() {
      if(!root.isConnected || !root.closest('dialog')?.open) {clearInterval(timer);return;}
      const t=performance.now()/1000;
      contexts.forEach((ctx,row)=>{
        ctx.clearRect(0,0,40,40);
        ctx.save();ctx.translate(20,30);
        window.townPixels.draw(ctx,null,look,row<4?'move':row===4?'talk':'rest',['down','left','right','up'][row]||'down',t);
        ctx.restore();
      });
    }
    const timer=setInterval(paint,62);
    paint();
  }
  return {prepare,preview};
})();
