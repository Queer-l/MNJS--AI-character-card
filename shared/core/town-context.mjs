import { marketPrices } from './town-market.mjs';
// 公共记录由世界事件生成。只接收简短事实，不复制聊天正文、角色设定或私人记忆。
const dayLength=1440;
const dayOf=at=>Math.floor(at/dayLength)+1;
const text=(s,n)=>typeof s==='string'?s.trim().slice(0,n):'';
const list=v=>Array.isArray(v)?v:[];
const kinds=['活动','入住','离开','天气','交谈','结伴','争执','和好','开垦','播种','成熟','收获','垂钓','交易','发布','接单','撤回','交付','完成','终止'];
const routine=new Set(['交谈','交易','垂钓','播种','收获']);
const highlights=new Set(['入住','离开','结伴','争执','和好','完成','终止']);
const limit=120;

export function readJournal(input) {
  const entries=[];
  for(const e of list(input?.entries).slice(-limit)) {
    if(!kinds.includes(e?.kind)||!Number.isSafeInteger(e.at)||e.at<0||e.at>1e9||!text(e.line,120)) continue;
    entries.push({at:e.at,kind:e.kind,place:text(e.place,30),line:text(e.line,120),
      times:Number.isSafeInteger(e.times)&&e.times>0?Math.min(99999,e.times):1});
  }
  const days=[];
  for(const d of list(input?.days).slice(-8)) {
    if(!Number.isSafeInteger(d?.day)||d.day<1||d.day>dayOf(1e9)) continue;
    const counts={};
    for(const k of kinds) if(Number.isSafeInteger(d.counts?.[k])&&d.counts[k]>0) counts[k]=Math.min(99999,d.counts[k]);
    days.push({day:d.day,counts,highlights:list(d.highlights).slice(-2).map(s=>text(s,120)).filter(Boolean)});
  }
  return {entries,days};
}

export function recordPublic(w,kind,place,line,at=Math.floor(w.minutes)) {
  const journal=w.journal??=readJournal();
  const day=dayOf(at);
  line=text(line,120);
  if(!kinds.includes(kind)||!line) return;
  let summary=journal.days.find(d=>d.day===day);
  if(!summary) {
    summary={day,counts:{},highlights:[]};
    journal.days.push(summary);
    journal.days=journal.days.filter(d=>d.day>day-8).sort((a,b)=>a.day-b.day).slice(-8);
  }
  summary.counts[kind]=(summary.counts[kind]||0)+1;
  if(highlights.has(kind)) summary.highlights=[...summary.highlights.filter(s=>s!==line),line].slice(-2);
  // 短时间内重复的同类事件合并显示，实际次数仍纳入当日统计。
  const prior=routine.has(kind)?journal.entries.findIndex(e=>e.kind===kind&&e.line===line&&e.place===place&&
    dayOf(e.at)===day&&at>=e.at&&at-e.at<=30):-1;
  let times=1;
  if(prior>=0) times+=journal.entries.splice(prior,1)[0].times;
  journal.entries.push({at,kind,place,line,times});
  if(journal.entries.length>1&&journal.entries[journal.entries.length-2].at>at) journal.entries.sort((a,b)=>a.at-b.at);
  if(journal.entries.length>limit) journal.entries.shift();
}

const social={talk:'交谈',accept:'结伴',argue:'争执',reconcile:'和好'};
const eventKey=e=>JSON.stringify([e.at,e.from,e.to,e.kind,e.place]);
export function syncPublic(previous,w,roles,places,crops) {
  // 前端可能持有交易前的旧快照，公共记录始终沿用存档端最新的版本。
  w.journal=previous?.journal??readJournal();
  const names=new Map(roles.map(r=>[r.id,text(r.name,32)]));
  const before=new Set(previous?.residents.map(r=>r.id));
  const current=new Set(w.residents.map(r=>r.id));
  for(const id of current) if(!before.has(id)) recordPublic(w,'入住','',names.get(id)+' 入住了小镇。');
  if(!previous) return;
  for(const id of before) if(!current.has(id)) recordPublic(w,'离开','',(names.get(id)||'一位居民')+' 离开了小镇。');
  if(previous.weather!==w.weather) recordPublic(w,'天气','','天气从'+previous.weather+'转为'+w.weather+'。');

  const seen=new Set(previous.events.map(eventKey));
  for(const e of w.events) {
    if(!Object.hasOwn(social,e.kind)||e.from==='player'||e.to==='player'||
      !current.has(e.from)||!current.has(e.to)||e.at<previous.minutes||e.at>w.minutes) continue;
    const key=eventKey(e);
    if(seen.has(key)) continue;
    seen.add(key);
    const who=names.get(e.from)+' 和 '+names.get(e.to);
    const action={talk:'交谈了。',accept:'约好一起活动。',argue:'发生了争执。',reconcile:'和好了。'}[e.kind];
    recordPublic(w,social[e.kind],e.kind==='accept'&&places.includes(e.place)?e.place:'',who+action,e.at);
  }
  for(const c of crops) {
    const ripe=w.farm.plots.filter(p=>p?.crop===c.id&&previous.minutes<p.planted+c.days*dayLength&&
      p.planted+c.days*dayLength<=w.minutes).length;
    if(ripe) recordPublic(w,'成熟','风谷农场',ripe+' 格'+c.name+'已成熟。');
  }
}

function describeFarm(w,crops) {
  const open=w.farm.plots.filter(Boolean);
  const reserved=new Set(w.farm.jobs.filter(j=>j.state==='working'||j.state==='pending').flatMap(j=>j.cells));
  const free=w.farm.plots.filter((p,i)=>p&&!p.crop&&!reserved.has(i)).length;
  const parts=['已开垦 '+open.length+' 格','可播种 '+free+' 格','委托占用 '+reserved.size+' 格'];
  for(const c of crops) {
    const planted=open.filter(p=>p.crop===c.id);
    if(!planted.length) continue;
    const ripe=planted.filter(p=>p.planted+c.days*dayLength<=w.minutes).length;
    parts.push(c.name+' '+planted.length+' 格（已成熟 '+ripe+' 格）');
  }
  return parts.join('，');
}

function describeTasks(w,crops) {
  const active=w.farm.jobs.filter(j=>j.state==='working'||j.state==='pending');
  const pending=active.filter(j=>j.state==='pending').length;
  const listings=active.slice(0,10).map(j=>{
    const type=j.kind==='plant'?'种植'+crops.find(c=>c.id===j.crop).name+' '+j.cells.length+' 格':'钓鱼';
    return '#'+j.id+' '+type+' · '+j.days+' 天 · '+(j.state==='pending'?'待接单':text(j.name,32)+' 已完成 '+j.done+' 天');
  });
  return {pending,working:active.length-pending,listings};
}

function describeActivity(w,map) {
  const areas=new Map();
  let moving=0;
  for(const r of w.residents) {
    if(r.destination) {moving++;continue;}
    const place=map?.places.find(p=>Math.hypot(r.x-p.x,r.y-p.y)<=3);
    if(place) areas.set(place.name,(areas.get(place.name)||0)+1);
  }
  const groups=[...areas].sort((a,b)=>b[1]-a[1]).slice(0,6).map(([place,n])=>place+'附近 '+n+' 人');
  return ['居民 '+w.residents.length+' 人','在路上 '+moving+' 人',...groups].join('，');
}

// 请求与「见闻」预览走同一个入口。只按世界取数据，不使用接收角色的身份。
export function publicContext(w,shop,map) {
  const day=dayOf(w.minutes),journal=w.journal??readJournal();
  const recentEvents=[],counts={};
  for(let i=journal.entries.length-1;i>=0&&recentEvents.length<12;i--) {
    const e=journal.entries[i];
    if(e.at>w.minutes||w.minutes-e.at>dayLength*2) continue;
    counts[e.kind]=(counts[e.kind]||0)+1;
    if(routine.has(e.kind)&&counts[e.kind]>2) continue;
    recentEvents.unshift(e);
  }
  const previousDays=journal.days.filter(d=>d.day<day&&d.day>=day-7).slice(-3).map(d=>{
    const stats=Object.entries(d.counts).map(([k,n])=>k+' '+n+' 次').join('，');
    return '第 '+d.day+' 天 · '+stats+'。'+d.highlights.join('');
  });
  const {crops,rates}=shop.farmRules;
  const context={
    activity:describeActivity(w,map),farm:describeFarm(w,crops),
    tasks:{...describeTasks(w,crops),dailyPay:'种植 '+rates.plant+' 金币，钓鱼 '+rates.fish+' 金币'},
    shop:{name:shop.name,prices:shop.items.map(i=>i.name+' '+(i.buy??'—')+'/'+i.sell).join('，')+'。浮动商品现价（金币/份） '+marketPrices(w),unit:'买入价/卖出价，单位金币，— 表示仅收购'},
    previousDays,recentEvents
  };
  if(w.shareAssets) context.playerAssets={
    coins:w.playerMoney,items:shop.items.filter(i=>w.inventory[i.id]).map(i=>i.name+' × '+w.inventory[i.id])
  };
  return context;
}
