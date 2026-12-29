import {finishTask,taskBoard} from './town-plot.mjs';

export const dishes=[
  ['bakedApple','炉烤苹果',{apple:1},4,'把红苹果慢烤到果皮卷起，果肉软得能用勺子舀。'],
  ['honeyToast','蜂蜜厚吐司',{bread:1,honey:1},14,'把面包切成厚片，烤至金黄再淋上野花蜜。'],
  ['gardenSoup','田园浓汤',{tomato:1,radish:1},38,'番茄与萝卜切丁，小火煨出清甜的汤。'],
  ['pumpkinPie','金秋南瓜派',{wheat:1,pumpkin:1},59,'将蒸熟的南瓜泥铺满麦香酥皮，烤到边缘微焦。'],
  ['fishPlate','香煎河鲜',{fish:1},6,'挑一条背包里的鱼煎至外酥里嫩。']
].map(([id,name,needs,sell,description])=>({id,name,needs,sell,description,category:'dish'}));

export const kitchens=['我的小屋','麦香面包坊','青叶咖啡馆','琥珀酒馆','风谷农舍','河畔民居'];

// 菜品由存档端按配方制作。开席时再次核对房间、在场者和库存。
export function registerDining(handle,store,map,fish) {
  handle('townDining',(worldId,op,dishId,options={})=>store.update(next=>{
    const w=next.towns.find(t=>t.id===worldId),room=w?.room?.name;
    const door=w&&map.buildingAt(w.player);
    if(!room||w.paused||door?.name!==room) throw new Error('请先进屋并继续游戏');
    const dish=dishes.find(d=>d.id===dishId);
    if(!dish) throw new Error('找不到这道菜');
    const inventory=w.inventory,plan=next.townPlots?.find(p=>p.worldId===worldId);
    let line,guests=[];
    function take(id,count) {
      if(!(inventory[id]>=count)) throw new Error('背包里的食材或菜品不足');
      inventory[id]-=count;
      if(!inventory[id]) delete inventory[id];
    }
    if(op==='cook') {
      if(!kitchens.includes(room)) throw new Error('这里没有可用的厨房');
      const count=(inventory[dishId]||0)+1;
      if(!Number.isSafeInteger(count)) throw new Error('背包已满');
      for(const [id,n] of Object.entries(dish.needs)) {
        if(id==='fish'&&!fish.some(i=>i.id===options.fish)) throw new Error('请选择一条鱼');
        take(id==='fish'?options.fish:id,n);
      }
      inventory[dishId]=count;
      finishTask(w,plan,map,'collect',{gained:[dishId]});
      line='在'+room+'做了一份'+dish.name+'，已放进背包。';
    } else if(op==='serve') {
      const ids=options.ids;
      if(!Array.isArray(ids)||!ids.length||ids.length>5||new Set(ids).size!==ids.length) throw new Error('请选择 1 至 5 位居民');
      guests=ids.map(id=>w.residents.find(r=>r.id===id));
      if(guests.some(r=>!r||r.inside!==room||r.destination||Math.hypot(r.x-door.x,r.y-door.y)>4||
        w.gathering?.ids.includes(r.id)||w.farm.jobs.some(j=>j.worker===r.id&&j.state==='working')))
        throw new Error('请等同桌居民都入座');
      take(dishId,1);
      const names=guests.map(r=>next.roles.find(a=>a.id===r.id).name);
      line='你和'+names.join('、')+'在'+room+'分享了'+dish.name+'。';
      for(const r of guests) {
        r.mood=Math.min(100,r.mood+8);
        r.socialNeed=Math.max(0,r.socialNeed-15);
        const others=['player',...ids.filter(id=>id!==r.id)];
        for(const id of others) {
          let b=r.bonds.find(b=>b.id===id);
          if(!b) {b={id,score:0,conflict:false};r.bonds.push(b);}
          b.score=Math.min(100,b.score+(id==='player'?2:1));
        }
        const company=['玩家',...names.filter((_,i)=>ids[i]!==r.id)].join('、');
        r.memory=[...r.memory,'第 '+(1+Math.floor(w.minutes/1440))+' 天，在'+room+'和'+company+'分享了'+dish.name+'。'].slice(-24);
      }
    } else throw new Error('未知餐桌操作');
    const entry={kind:op,at:w.minutes,place:room,line};
    w.events=[...w.events,entry].slice(-120);
    return structuredClone({entry,inventory,guests:guests.map(({id,mood,socialNeed,bonds,memory})=>
      ({id,mood,socialNeed,bonds,memory})),tasks:taskBoard(w,plan)});
  }));
}
