// 同一世界、同一游戏时刻总是得到相同报价。跨天时直接定位到新时刻，不逐笔补算。
export const interval=30;
const perDay=1440/interval;
const goods=[
  ['tea','雾谷茶叶',18,.17,'晨雾里采摘的嫩芽，茶馆常年收购。供货稳定，价格起伏较小。'],
  ['timber','松林原木',36,.25,'木匠铺用来做家具的松木，修缮旺季需求集中。'],
  ['silk','彩霞绸缎',68,.34,'染坊用花汁染出的绸缎，节庆订单让价格时涨时落。'],
  ['silver','月光银矿',110,.46,'北山矿场的银矿石，矿脉产量不定，价格波动较大。'],
  ['pearl','深湖珍珠',185,.60,'潜水人从湖底带回的珍珠，产出稀少，行情最难捉摸。']
].map(([id,name,base,swing,description])=>({id,name,base,swing,description}));
const valid=n=>Number.isSafeInteger(n)&&n>=0;
const known=id=>goods.some(g=>g.id===id);
export function readMarket(raw) {
  const positions={};
  for(const {id} of goods) {
    const p=raw?.positions?.[id];
    if(valid(p?.count)&&p.count>0&&valid(p.cost)) positions[id]={count:p.count,cost:p.cost};
  }
  const trades=Array.isArray(raw?.trades)?raw.trades.slice(0,50).filter(t=>
    known(t?.id)&&valid(t.at)&&['buy','sell'].includes(t.side)&&valid(t.price)&&valid(t.count)&&Number.isSafeInteger(t.profit))
    .map(({id,at,side,price,count,profit})=>({id,at,side,price,count,profit})):[];
  return {positions,trades,realized:Number.isSafeInteger(raw?.realized)?raw.realized:0};
}

function series(worldId,good) {
  let seed=0;
  for(const ch of worldId+'/'+good.id) seed=(Math.imul(seed,31)+ch.codePointAt(0))|0;
  const value=(step,salt)=>{
    let n=seed^Math.imul(step,374761393)^salt;
    n=Math.imul(n^(n>>>13),1274126177);
    return ((n^(n>>>16))>>>0)/2147483648-1;
  };
  function trend(t,span) {
    const i=Math.floor(t/span);
    return value(i,span*3571)*(1-(t/span-i))+value(i+1,span*3571)*(t/span-i);
  }
  return t=>{
    const change=.56*trend(t,32)+.32*trend(t,7)+.12*value(t,117);
    return Math.max(1,Math.round(good.base*(1+good.swing*change)));
  };
}
export function marketPrices(w) {
  const tick=Math.floor(w.minutes/interval);
  return goods.map(g=>g.name+' '+series(w.id,g)(tick)).join('，');
}
export function marketView(w,minutes) {
  const tick=Math.floor(minutes/interval);
  const items=goods.map(g=>{
    const price=series(w.id,g);
    const prices=Array.from({length:7*perDay+1},(_,i)=>price(tick-7*perDay+i));
    return {id:g.id,name:g.name,description:g.description,prices,price:prices.at(-1),previous:prices.at(-1-perDay)};
  });
  return {items,tick,interval,market:w.market,playerMoney:w.playerMoney};
}

export function tradeMarket(w,side,id,count,tick) {
  const good=goods.find(g=>g.id===id);
  if(!good || !['buy','sell'].includes(side) || !valid(count) || count<1) throw new Error('请选择商品并输入正整数份数');
  if(tick!==Math.floor(w.minutes/interval)) throw new Error('行情已更新，请核对新价格后再下单');
  const price=series(w.id,good)(tick), total=price*count;
  const {positions,trades}=w.market;
  const old=positions[id]??{count:0,cost:0};
  const buy=side==='buy';
  if(buy && total>w.playerMoney) throw new Error('金币不足');
  if(!buy && count>old.count) throw new Error('持仓不足');
  const balance=w.playerMoney+(buy?-total:total);
  const remaining=old.count+(buy?count:-count);
  // 部分卖出按加权成本结转，最后一份带走全部尾差。
  const soldCost=buy?0:count===old.count?old.cost:Math.round(old.cost*(count/old.count));
  const cost=buy?old.cost+total:old.cost-soldCost;
  const profit=buy?0:total-soldCost;
  const realized=w.market.realized+profit;
  if(![total,balance,remaining,cost].every(valid)||!Number.isSafeInteger(realized)) throw new Error('交易数量过大');
  w.playerMoney=balance;
  if(remaining) positions[id]={count:remaining,cost};
  else delete positions[id];
  w.market.realized=realized;
  trades.unshift({at:Math.floor(w.minutes),id,side,count,price,profit});
  trades.length=Math.min(50,trades.length);
  return {market:w.market,playerMoney:balance,price,total,profit};
}
