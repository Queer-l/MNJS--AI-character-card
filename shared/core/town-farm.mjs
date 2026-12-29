import { recordPublic } from './town-context.mjs';
import { finishTask, taskBoard } from './town-plot.mjs';

const crops=[
  ['radish','樱桃萝卜',1,3,9,'薄薄的红皮下是清脆多汁的白瓤。'],
  ['wheat','金穗小麦',1,5,13,'晒干后磨成面粉，适合做小镇的牛角面包。'],
  ['tomato','红番茄',2,8,24,'在藤上熟透的番茄，酸甜里带着阳光的气息。'],
  ['pumpkin','蜜糖南瓜',3,12,42,'金黄厚实的果肉，烘烤后散发蜂蜜香味。']
].map(([id,name,days,cost,sell,description])=>({id,name,days,cost,sell,description,seed:id+'Seed'}));

export const farmGoods=crops.flatMap(c=>[
  {id:c.seed,name:c.name+'种子',category:'seed',buy:c.cost,sell:Math.floor(c.cost/2),
    description:'每格播种 1 袋，'+c.days+' 天后收获 1 份'+c.name+'，可售 '+c.sell+' 金币。'},
  {id:c.id,name:c.name,category:'crop',buy:2*c.sell,sell:c.sell,description:c.description}
]);
const day=1440;
const config={size:6,initial:[14,15,20,21],unlock:100,rates:{plant:8,fish:12},maxDays:30,maxPlots:4,fishCount:3,crops};
export const farmRules=config;
const cropOf=id=>crops.find(c=>c.id===id);
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const tasks={plant:'种植',fish:'钓鱼'};
const active=j=>j.state==='working'||j.state==='pending';
function taskEvent(w,j,kind,line) {
  const job='#'+j.id+' '+tasks[j.kind]+'委托';
  recordPublic(w,kind,j.kind==='plant'?'风谷农场':'东木桥',job+' · '+line);
}

export function readFarm(input) {
  const plots=Array.from({length:config.size**2},(_,i)=>{
    const p=input?.plots?.[i];
    if(!config.initial.includes(i) && (!p || typeof p!=='object')) return null;
    return cropOf(p?.crop)&&integer(p.planted,0,1e9)?{crop:p.crop,planted:p.planted}:{};
  });
  const jobs=[],assigned=new Set(),reserved=new Set(),ids=new Set();
  for(const j of Array.isArray(input?.jobs)?input.jobs:[]) {
    if(!j || !integer(j.id,1,Number.MAX_SAFE_INTEGER) || ids.has(j.id) ||
      !['pending','working','done','ended'].includes(j.state) || !['plant','fish'].includes(j.kind) ||
      !integer(j.days,1,config.maxDays) || !integer(j.done,0,j.days)) continue;
    const crop=cropOf(j.crop);
    const cells=j.kind==='plant'?j.cells:[];
    if(!Array.isArray(cells) || cells.length>config.maxPlots || new Set(cells).size!==cells.length ||
      (j.kind==='plant' && (!crop || !cells.length)) ||
      cells.some(i=>!integer(i,0,plots.length-1)|| !plots[i] || (active(j)&&reserved.has(i)))) continue;
    const worker=typeof j.worker==='string'?j.worker.slice(0,100):'';
    if(j.state==='working' && (!worker || assigned.has(worker) || !integer(j.start,0,1e9))) continue;
    if(j.state==='working') assigned.add(worker);
    if(active(j)) cells.forEach(i=>reserved.add(i));
    ids.add(j.id);
    jobs.push({id:j.id,kind:j.kind,state:j.state,days:j.days,done:j.done,cells:[...cells],
      crop:crop?.id||'',worker:j.state==='pending'?'':worker,start:j.start||0,
      name:typeof j.name==='string'?j.name.slice(0,80):'',seeds:integer(j.seeds,0,config.maxDays*cells.length)?j.seeds:0,
      amount:integer(j.amount,0,config.maxDays*config.maxPlots)?j.amount:0});
  }
  return {plots,jobs,serial:Math.max(integer(input?.serial,0,1e9)?input.serial:0,0,...ids)};
}

function change(w,id,delta) {
  const value=(w.inventory[id]||0)+delta;
  if(value<0) throw new Error('背包中的种子不足');
  if(!Number.isSafeInteger(value)) throw new Error('物品数量超过上限');
  if(value) w.inventory[id]=value;
  else delete w.inventory[id];
}
function charge(w,cost) {
  if(w.playerMoney<cost) throw new Error('金币不足');
  if(!Number.isSafeInteger(w.playerMoney-cost)) throw new Error('余额超过上限');
  w.playerMoney-=cost;
}
function harvest(w,cell,at) {
  const p=w.farm.plots[cell],c=cropOf(p?.crop);
  if(!c || at<p.planted+c.days*day) return false;
  change(w,c.id,1);
  w.farm.plots[cell]={};
  return true;
}
function plantJob(w,job,at) {
  for(const cell of job.cells) {
    if(w.farm.plots[cell].crop || !job.seeds) continue;
    w.farm.plots[cell]={crop:job.crop,planted:at};
    job.seeds--;
  }
}
function refund(w,job) {
  charge(w,-config.rates[job.kind]*(job.days-job.done));
  if(job.seeds) change(w,cropOf(job.crop).seed,job.seeds);
  job.seeds=0;
  job.state='ended';
}

// 每单只在 pending → working 时写入承接人，按已结算天数推进，重复同步不会重复发放。
function advance(w,roles,idle,fish,notices) {
  const now=Math.floor(w.minutes),jobs=w.farm.jobs;
  for(const j of jobs) {
    if(j.state!=='working') continue;
    const worker=w.residents.find(r=>r.id===j.worker);
    if(!worker) {
      refund(w,j);
      taskEvent(w,j,'终止',j.name+' 离开，委托结束。');
      notices.push(j.name+' 已离开，未执行的工钱和剩余种子已退回。');
      continue;
    }
    while(j.done<j.days && j.start+(j.done+1)*day<=now) {
      j.done++;
      worker.coins=Math.min(100000,(worker.coins??12)+config.rates[j.kind]);
      if(j.kind==='plant') {
        const at=j.start+j.done*day;
        for(const i of j.cells) if(harvest(w,i,at)) j.amount++;
        if(j.done<j.days) plantJob(w,j,at);
      } else {
        const pool=fish.filter(i=>i.tier<2 && (i.habitat==='全水域'||i.habitat==='溪木河'));
        for(let n=0;n<config.fishCount;n++) change(w,pool[Math.floor(Math.random()*pool.length)].id,1);
        j.amount+=config.fishCount;
      }
      if(j.done===j.days) j.state='done';
      taskEvent(w,j,j.state==='done'?'完成':'交付',j.name+(j.state==='done'?' 已完成':' 工作第 '+j.done+' 天')+
        '，累计交付 '+j.amount+(j.kind==='fish'?' 条鱼。':' 份'+cropOf(j.crop).name+'。'));
      notices.push(j.name+' 的'+tasks[j.kind]+'委托'+(j.state==='done'?'已完成':'进度 '+j.done+'/'+j.days+' 天')+
        '，共交付 '+j.amount+(j.kind==='fish'?' 条鱼。':' 份作物。'));
    }
  }
  const busy=new Set(jobs.filter(j=>j.state==='working').map(j=>j.worker));
  const available=w.residents.filter(r=>idle.includes(r.id)&&!w.gathering?.ids.includes(r.id)&&
    !r.destination&&!r.plan.length&&!r.invitation&&r.wait<=now);
  for(const j of jobs) {
    if(j.state!=='pending') continue;
    const r=available.find(a=>!busy.has(a.id));
    if(!r) break;
    const role=roles.find(role=>role.id===r.id);
    if(!role) continue;
    Object.assign(j,{state:'working',worker:r.id,name:role.name,start:now});
    busy.add(r.id);
    if(j.kind==='plant') plantJob(w,j,now);
    taskEvent(w,j,'接单',role.name+' 已接单，工期 '+j.days+' 天。');
    notices.push(role.name+' 接下了 '+j.days+' 天的'+tasks[j.kind]+'委托。');
  }
}

export function registerFarm(handle,store,fish,townMap) {
  handle('townFarm',(worldId,op,args={})=>store.update(next=>{
    const w=next.towns.find(t=>t.id===worldId);
    if(!w) throw new Error('找不到这个世界');
    if(['unlock','plant','harvest'].includes(op) && !townMap.nearFarm(w.player))
      throw new Error('请走到风谷农场旁再管理田地');
    const farm=w.farm, {jobs,plots}=farm;
    const before={...w.inventory};
    const locked=new Set(jobs.filter(active).flatMap(j=>j.cells));
    const cell=args.cell, now=Math.floor(w.minutes);
    const idle=Array.isArray(args.idle)&&!w.paused?args.idle:[];
    let message='';
    const notices=[];
    if(op==='unlock'||op==='plant') {
      if(!integer(cell,0,plots.length-1)) throw new Error('请选择农田格子');
      if(op==='unlock') {
        if(plots[cell]) throw new Error('土地已解锁');
        charge(w,config.unlock);plots[cell]={};message='已解锁 1 格土地';
        recordPublic(w,'开垦','风谷农场','新增一格耕地。');
      } else {
        const crop=cropOf(args.crop);
        if(!crop||!plots[cell]||plots[cell].crop||locked.has(cell)) throw new Error('此处无法播种');
        change(w,crop.seed,-1);
        plots[cell]={crop:crop.id,planted:now};
        recordPublic(w,'播种','风谷农场','农场种下了'+crop.name+'。');
        message='已种下'+crop.name;
      }
    } else if(op==='harvest') {
      const goods=[];
      for(let i=0;i<plots.length;i++) {
        if((cell!==undefined&&i!==cell)||locked.has(i)) continue;
        const crop=cropOf(plots[i]?.crop);
        if(harvest(w,i,now)) goods.push(crop.name);
      }
      if(!goods.length) throw new Error('还没有成熟的作物');
      recordPublic(w,'收获','风谷农场','收获了'+[...new Set(goods)].join('、')+'，共 '+goods.length+' 份。');
      message='已收获 '+goods.length+' 份作物，已放入背包';
    } else if(op==='publish') {
      const {kind,days,count}=args;
      if(!['plant','fish'].includes(kind)||!integer(days,1,config.maxDays)) throw new Error('请填写有效的委托和天数');
      const job={id:++farm.serial,kind,days,state:'pending',worker:'',name:'',start:0,done:0,amount:0,cells:[],crop:'',seeds:0};
      if(kind==='plant') {
        const crop=cropOf(args.crop);
        if(!crop||!integer(count,1,config.maxPlots)) throw new Error('请选择作物和种植面积');
        for(let i=0;i<plots.length&&job.cells.length<count;i++) {
          if(plots[i]&&!plots[i].crop&&!locked.has(i)) job.cells.push(i);
        }
        if(job.cells.length<count) throw new Error('空闲土地不足');
        job.crop=crop.id;job.seeds=count*Math.ceil(days/crop.days);
        change(w,crop.seed,-job.seeds);
      }
      charge(w,config.rates[kind]*days);
      jobs.push(job);
      taskEvent(w,job,'发布','发布了 '+days+' 天的委托'+(kind==='plant'?'，种植'+cropOf(job.crop).name+' '+count+' 格':'')+'。');
      message='委托已发布，等待空闲居民接单';
      advance(w,next.roles,idle,fish,notices);
      if(job.worker) message=job.name+' 已接单';
    } else if(op==='cancel') {
      const job=jobs.find(j=>j.id===args.id&&j.state==='pending');
      if(!job) throw new Error('仅待接单的委托可以撤回');
      refund(w,job);
      taskEvent(w,job,'撤回','委托已撤回。');
      farm.jobs=jobs.filter(j=>j!==job);
      message='已撤回，工钱和种子已退回';
    } else if(op==='work') {
      advance(w,next.roles,idle,fish,notices);
    } else throw new Error('未知农场操作');
    const recent=farm.jobs.filter(j=>!active(j)).slice(-12);
    farm.jobs=farm.jobs.filter(j=>active(j)||recent.includes(j));
    const plan=next.townPlots?.find(p=>p.worldId===worldId);
    const gained=Object.keys(w.inventory).filter(id=>w.inventory[id]>(before[id]||0));
    if(gained.length) finishTask(w,plan,townMap,'collect',{gained});
    const wallets=w.residents.map(({id,coins})=>({id,coins}));
    return structuredClone({farm,wallets,inventory:w.inventory,playerMoney:w.playerMoney,message,notices,tasks:taskBoard(w,plan)});
  }));
}
