// 行情跨过报价时刻才刷新。买卖时由存档端复核报价和数量。
window.createTownMarket=function(context,dialog) {
  'use strict';
  const {call,on,life,redraw}=context;
  const {world}=life;
  let root,view,selected,loading=false,busy=false,side='buy',days=1,lastMinute=-1;
  const get=s=>root.querySelector(s);
  const fmt=n=>n.toLocaleString('zh-CN',{maximumFractionDigits:2});
  const sign=n=>(n>0?'+':'')+fmt(n);
  const tone=n=>n>0?'rise':n<0?'fall':'flat';
  const change=g=>(g.price-g.previous)*100/g.previous;
  const position=g=>view.market.positions[g.id]||{count:0,cost:0};
  const max=()=>side==='buy'?Math.floor(world.playerMoney/selected.price):position(selected).count;
  const stamp=m=>{
    if(m<0) return '开局前 '+fmt(-m/60)+' 小时';
    const pad=v=>String(v).padStart(2,'0');
    return '第 '+(Math.floor(m/1440)+1)+' 天 '+pad(Math.floor(m/60)%24)+':'+pad(m%60);
  };
  function mount() {
    root=dialog.querySelector('.market');
    lastMinute=-1;view=null;side='buy';
    root.innerHTML=`
      <div class="market-time"><strong>${context.escape(world.name)}交易所</strong><span></span></div>
      <div class="market-portfolio"></div>
      <div class="market-body">
        <div class="market-list"></div>
        <section class="market-focus"></section>
        <section class="market-order">
          <div class="market-sides"><button data-side="buy">买入</button><button data-side="sell">卖出</button></div>
          <div class="market-position"></div>
          <div class="market-units">
            <button data-amount="less" aria-label="减少一份">−</button>
            <input type="number" inputmode="numeric" min="1" step="1" value="1" aria-label="交易份数">
            <button data-amount="more" aria-label="增加一份">＋</button>
          </div>
          <div class="market-limits"><button data-amount="half">半仓</button><button data-amount="all">最大</button></div>
          <div class="market-amount"></div>
          <button data-order class="shop-primary" disabled>读取行情…</button>
        </section>
      </div>
      <div class="market-notice" role="status"></div>
      <details class="market-history"><summary>成交记录 · 最近 50 笔</summary><div></div></details>
      <small class="market-note">本页游戏时间继续流动，每 30 分钟更新，涨跌幅对比 24 小时前。持仓独立于背包，按现价成交，无手续费。开局前的曲线为模拟历史。</small>`;
    load();
  }
  async function load() {
    const target=root;
    loading=true;
    get('[data-order]').disabled=true;
    try {
      const result=await call('townMarket',world.id,Math.floor(world.minutes));
      if(root!==target||!target.isConnected) return;
      view=result;
      selected=view.items.find(g=>g.id===selected?.id)||view.items[0];
      loading=false;
      paint();
    } catch(e) {
      if(root!==target||!target.isConnected) return;
      loading=false;view=null;
      get('.market-notice').textContent=e.message;
      get('[data-order]').textContent='重新读取行情';
      get('[data-order]').disabled=false;
    }
  }
  function clock() {
    const m=Math.floor(world.minutes);
    lastMinute=m;
    get('.market-time span').textContent=stamp(m)+' · '+(world.paused?'已暂停':
      world.speed+'× · '+(view.interval-m%view.interval)+' 分钟后更新');
  }
  function tick() {
    if(!view||busy||loading||!root.isConnected) return;
    const m=Math.floor(world.minutes);
    if(lastMinute!==m) clock();
    if(Math.floor(m/view.interval)!==view.tick) load();
  }
  function graph(prices,mini=false) {
    const low=Math.min(...prices),high=Math.max(...prices);
    const pts=prices.map((p,i)=>[(i*400/(prices.length-1)).toFixed(2),high===low?76:Math.round(140-(p-low)*128/(high-low))]);
    const line=pts.map(p=>p.join(',')).join(' ');
    return `<svg viewBox="0 0 400 152" preserveAspectRatio="none" aria-hidden="true">
      ${mini?'':`<path stroke="#ffffff24" stroke-dasharray="3 4" d="M0 12H400M0 76H400M0 140H400"/>
        <polygon points="0,152 ${line} 400,152" fill="currentColor" opacity=".12"/>`}
      <polyline points="${line}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
      ${mini?'':`<circle cx="398" cy="${pts.at(-1)[1]}" r="4" fill="currentColor"/>`}
    </svg>`;
  }
  const dataPoints=()=>selected.prices.slice(-1-days*1440/view.interval);
  function chart() {
    const prices=dataPoints(),g=selected,p=position(g);
    const low=Math.min(...prices),high=Math.max(...prices),average=p.count?p.cost/p.count:null;
    const costY=high===low?50:(140-(average-low)*128/(high-low))/152*100;
    get('.market-focus').innerHTML=`
      <div class="market-header"><strong>${g.name}</strong>
        <b class="${tone(change(g))}">${fmt(g.price)} <small>金币/份 · ${sign(change(g))}%</small></b></div>
      <p>${g.description}</p>
      <div class="market-range">${[1,3,7].map(n=>`<button data-days="${n}" aria-pressed="${n===days}">${n} 天</button>`).join('')}
        <small>低 ${low}　高 ${high}</small></div>
      <div class="market-chart ${tone(g.price-prices[0])}" role="img" aria-label="${g.name}近${days}天走势，从${prices[0]}到${g.price}金币">
        ${graph(prices)}
        ${average!==null&&average>=low&&average<=high?`<span class="market-cost" style="top:${costY}%">成本 ${fmt(average)}</span>`:''}
        <i hidden></i></div>
      <div class="market-axis"><span>${days} 天前</span><output>点按查看历史价格</output><span>现在</span></div>`;
  }
  function inspect(e) {
    if(!view) return;
    const box=e.target.closest('.market-chart');
    if(!box) return;
    const rect=box.getBoundingClientRect(),prices=dataPoints();
    const index=Math.round(Math.min(1,Math.max(0,(e.clientX-rect.left)/rect.width))*(prices.length-1));
    const marker=box.querySelector('i');
    marker.hidden=false;marker.style.left=(index*100/(prices.length-1))+'%';
    get('.market-axis output').textContent=stamp((view.tick-prices.length+1+index)*view.interval)+' · '+prices[index]+' 金币';
  }
  function paint() {
    clock();
    dialog.querySelector('.shop-heading .town-money').textContent=fmt(world.playerMoney)+' 金币';
    let value=0,cost=0;
    const list=get('.market-list'),scroll=list.scrollLeft;
    list.innerHTML=view.items.map(g=>{
      const p=position(g);
      value+=p.count*g.price;cost+=p.cost;
      return `<button data-good="${g.id}" aria-pressed="${g===selected}">
        <span>${g.name}<small>${p.count?'持有 '+fmt(p.count)+' 份':'未持有'}</small></span>
        <span class="${tone(change(g))}">${graph(g.prices.slice(-49),true)}</span>
        <span>${g.price}<small class="${tone(change(g))}">${sign(change(g))}%</small></span></button>`;
    }).join('');
    list.scrollLeft=scroll;
    get('.market-portfolio').innerHTML=`<span>持仓市值<b>${fmt(value)}</b></span>
      <span>浮动盈亏<b class="${tone(value-cost)}">${sign(value-cost)}</b></span>
      <span>已实现盈亏<b class="${tone(view.market.realized)}">${sign(view.market.realized)}</b></span>`;
    get('.market-history div').innerHTML=view.market.trades.map(t=>`<div>
      <small>${stamp(t.at)}</small><b>${view.items.find(g=>g.id===t.id).name}</b>
      <span>${t.side==='buy'?'买入':'卖出'} ${fmt(t.count)} × ${t.price}</span>
      <span>${fmt(t.count*t.price)} 金币</span><span class="${tone(t.profit)}">${t.side==='sell'?'盈亏 '+sign(t.profit):''}</span></div>`).join('')||'暂无成交';
    chart();ticket();
  }
  function ticket() {
    const p=position(selected),limit=max(),profit=p.count*selected.price-p.cost;
    const input=get('.market-units input'),n=input.valueAsNumber,buy=side==='buy';
    const valid=Number.isSafeInteger(n)&&n>=1;
    input.max=limit;
    for(const b of root.querySelectorAll('[data-side]')) b.setAttribute('aria-pressed',String(b.dataset.side===side));
    get('.market-position').innerHTML=`<span>持有份数<b>${fmt(p.count)}</b></span>
      <span>成本均价<b>${p.count?fmt(p.cost/p.count):'—'}</b></span>
      <span>浮动盈亏<b class="${tone(profit)}">${sign(profit)}</b></span>
      <span>可${buy?'买':'卖'}份数<b>${fmt(limit)}</b></span>`;
    get('.market-amount').textContent=(buy?'支付 ':'收入 ')+(valid&&Number.isSafeInteger(n*selected.price)?fmt(n*selected.price):'—')+' 金币';
    const button=get('[data-order]');
    button.disabled=busy||loading||!valid||n>limit;
    button.textContent=busy?'结算中…':!valid?'请输入正整数':n>limit?(buy?'金币不足':'持仓不足'):(buy?'确认买入':'确认卖出');
    get('[data-amount=less]').disabled=!valid||n<=1;
    get('[data-amount=more]').disabled=n>=limit;
    get('[data-amount=half]').disabled=get('[data-amount=all]').disabled=!limit;
  }
  async function trade() {
    const count=get('.market-units input').valueAsNumber;
    if(!Number.isSafeInteger(count)||count<1||count>max()) return;
    const notice=get('.market-notice');
    busy=true;ticket();
    get('.market-units input').disabled=true;
    try {
      await life.save();
      const result=await call('tradeTown',world.id,side,selected.id,count,view.tick);
      world.market=view.market=result.market;
      life.applyInventory({inventory:world.inventory,playerMoney:result.playerMoney});
      const cached=context.data.towns.find(t=>t.id===world.id);
      if(cached) cached.market=structuredClone(result.market);
      notice.textContent='已'+(side==='buy'?'买入':'卖出')+selected.name+' × '+fmt(count)+'，成交 '+fmt(result.total)+' 金币'+
        (side==='sell'?'，本次盈亏 '+sign(result.profit):'');
      get('.market-units input').value=1;
      redraw();
    } catch(e) {
      notice.textContent=e.message;
      await load();
    } finally {
      busy=false;
      get('.market-units input').disabled=false;
      if(view) paint();
    }
  }
  on(dialog,'pointermove',inspect);
  on(dialog,'pointerdown',inspect);
  on(dialog,'input',e=>{if(view&&e.target.matches('.market-units input')) ticket();});
  on(dialog,'click',e=>{
    const b=e.target.closest('button');
    if(!b||!root?.contains(b)||busy||loading) return;
    if(!view) {load();return;}
    const d=b.dataset,input=get('.market-units input');
    if(d.days) {days=Number(d.days);chart();return;}
    if(d.order!==undefined) {trade();return;}
    if(d.amount) {
      const current=input.valueAsNumber||0;
      input.value=Math.max(1,Math.min(max(),d.amount==='half'?Math.floor(max()/2):d.amount==='all'?max():current+(d.amount==='less'?-1:1)));
      ticket();return;
    }
    if(d.good) selected=view.items.find(g=>g.id===d.good);
    if(d.side) side=d.side;
    input.value=1;
    get('.market-notice').textContent='';
    paint();
  });
  return {mount,tick,get busy(){return busy;}};
};
