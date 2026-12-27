// 地图坐标使用格子中心。绘制、键盘行走与寻路共享同一份地形和障碍物。
(function () {
  'use strict';
  const width = 64, height = 48;
  const spawn = { x: 29, y: 24 };
  const index = (x, y) => y * width + x;
  const inside = (x, y) => x >= 0 && y >= 0 && x < width && y < height;
  const tiles = [];
  const objects = [];
  const blocked = new Set();
  const houses = [
    [20, 19, '麦香面包坊', 'bread'], [38, 19, '青叶咖啡馆', 'coffee'],
    [23, 33, '我的小屋', 'home'], [37, 34, '花间杂货铺', 'shop'],
    [10, 10, '风谷农舍', 'farm'], [31, 8, '钟楼书屋', 'library'],
    [55, 17, '松林木屋', 'cabin'], [9, 32, '河畔民居', 'house']
  ];
  const places = [
    { x: 29, y: 24, name: '喷泉广场' },
    ...houses.map(([x, y, name]) => ({ x, y: y + 1, name })),
    { x: 45, y: 22, name: '东木桥' }, { x: 32, y: 39, name: '南岸湖畔' },
    { x: 55, y: 30, name: '松林花园' }
  ];
  const gameHouses = [
    { type:'Werewolf', title:'狼人杀', door:places.find(p=>p.name==='松林木屋') },
    { type:'Undercover', title:'谁是卧底', door:places.find(p=>p.name==='钟楼书屋') }
  ];
  const gameAt = ({x,y}) => gameHouses.find(({door})=>Math.hypot(x-door.x,y-door.y)<=1.5);
  const river = y => 46 + Math.round(1.5 * Math.sin(y * .23));
  function terrain(x, y) {
    const bank = Math.abs(x - river(y));
    if (bank <= 2) return Math.abs(y - 22) <= 1 || Math.abs(y - 36) <= 1 ? 'bridge' : 'water';
    if (((x - 33) / 11) ** 2 + ((y - 46) / 6) ** 2 <= 1 ||
        ((x - 4) / 6) ** 2 + ((y - 39) / 4) ** 2 <= 1) return 'water';
    if (Math.hypot(x - 29, y - 21) <= 5.7) return 'square';
    if ((Math.abs(y - 22) <= 1 && x >= 6 && x <= 57) ||
        (Math.abs(x - 29) <= 1 && y >= 10 && y <= 39) ||
        (Math.abs(y - 36) <= 1 && x >= 8 && x <= 55) ||
        (Math.abs(y - 11) <= 1 && x >= 9 && x <= 37) ||
        (Math.abs(x - 10) <= 1 && y >= 11 && y <= 24) ||
        (Math.abs(x - 55) <= 1 && y >= 18 && y <= 36) ||
        houses.some(([hx, hy]) => Math.abs(hx-x) <= 1 && y > hy && y <= hy + 3)) return 'path';
    if (x >= 14 && x <= 23 && y >= 5 && y <= 9) return 'crops';
    return 'grass';
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const tile = terrain(x, y);
    tiles.push(tile);
    if (tile === 'water' || tile === 'crops' || !x || !y || x === width-1 || y === height-1) blocked.add(index(x, y));
  }
  function add(type, x, y, halfWidth = 0, depth = 1, extra = {}) {
    for (let j = y - depth + 1; j <= y; j++) {
      for (let i = x - halfWidth; i <= x + halfWidth; i++) blocked.add(index(i, j));
    }
    objects.push({ type, x, y, ...extra });
  }
  for (const [x, y, name, style] of houses) add('house', x, y, 3, 4, { name, style });
  add('fountain', 29, 22, 1, 3);
  for (const x of [25, 33]) {
    for (const y of [18, 25]) add('lamp', x, y);
    for (const y of [19, 24]) add('flowers', x, y);
  }
  for (const [x,y] of [[21,25],[37,25],[31,38],[51,25],[16,13]]) add('bench',x,y,1);
  for (const [x,y] of [[14,20],[40,26],[12,24],[26,35],[52,20],[34,12],[18,34],[34,34]]) add('lamp',x,y);
  for (const [start,end,y] of [[14,23,4],[15,18,26],[39,41,26],[7,12,26],[31,35,28],[20,25,14],[53,58,32],[5,7,34],[12,16,34]]) {
    for (let x = start; x <= end; x++) add('fence', x, y);
  }
  for (const [x,y] of [[16,19],[24,19],[34,19],[42,19],[19,33],[27,33],[33,34],[41,34],[52,31],[54,31],[56,31],[58,31],[17,25],[39,25],[11,25]]) add('flowers',x,y);
  const clear = (x, y) => Number.isInteger(x) && Number.isInteger(y) && inside(x, y) && !blocked.has(index(x, y));
  const tile = (x,y) => inside(x,y) ? tiles[index(x,y)] : null;
  // 只检索实际水面，桥上和离岸两格内均可抛竿。
  function fishingSpot({x,y}) {
    if(!clear(x,y)) return '';
    let closest=5, spot='';
    for(let dx=-2;dx<=2;dx++) for(let dy=-2;dy<=2;dy++) {
      const d=dx*dx+dy*dy;
      if(d>=closest || tile(x+dx,y+dy)!=='water') continue;
      closest=d;
      spot=Math.abs(x+dx-river(y+dy))<=2?'溪木河':x+dx<12?'西林塘':'南岸湖';
    }
    return spot;
  }
  // 固定种子生成林带，保留通往门口、桥梁与湖边的小径。
  let seed = 452;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let y = 0; y < height; y++) for (let x = y % 2; x < width; x += 2) {
    if (tile(x,y) !== 'grass' || (x > 1 && x < 62 && y > 1 && y < 46 && !clear(x,y))) continue;
    const edge = x < 4 || y < 4 || x > 59 || y > 43;
    const grove = x < 8 || x > 49 || y < 9 || y > 38;
    if (!edge && (random() > (grove ? .33 : .095) ||
        houses.some(([a,b]) => Math.abs(a-x) <= 4 && y >= b-4 && y <= b+2) ||
        objects.some(o => Math.abs(o.x-x) < 2 && Math.abs(o.y-y) < 2) ||
        places.some(p => Math.hypot(p.x-x,p.y-y) < 3))) continue;
    add('tree',x,y,0,1,{ variant: Math.floor(random()*5) });
  }
  objects.sort((a,b) => a.y - b.y);
  // 复用已有的岸边空地，不改变旧世界按种子生成的林带。
  places.push({x:10,y:36,name:'西林塘'});
  const farmGate={x:19,y:10,name:'风谷农场'};
  places.push(farmGate);
  function nearFarm({x,y}) {
    return clear(x,y) && directions.some(([dx,dy])=>tile(x+dx,y+dy)==='crops');
  }
  const directions = [[0,1],[1,0],[0,-1],[-1,0],[1,1],[1,-1],[-1,1],[-1,-1]];
  function canStep(x,y,dx,dy,passable=clear) {
    return passable(x+dx,y+dy) && (!dx || !dy || (passable(x+dx,y) && passable(x,y+dy)));
  }
  // 每次点击仅搜索一次。斜向移动需要两侧都可通行，避免穿过墙角。
  function route(from, to, passable=clear) {
    if (!passable(to.x,to.y) || !passable(from.x,from.y)) return null;
    const start = index(from.x, from.y), end = index(to.x, to.y);
    const previous = new Int32Array(tiles.length).fill(-1);
    const queue = [start];
    previous[start] = start;
    for (let i = 0; i < queue.length; i++) {
      const id = queue[i], x = id % width, y = Math.floor(id / width);
      if (id === end) {
        const path = [];
        for (let j = end; j !== start; j = previous[j]) path.push({ x: j % width, y: Math.floor(j / width) });
        return path.reverse();
      }
      for (const [dx,dy] of directions) {
        const next = index(x+dx,y+dy);
        if (previous[next] !== -1 || !canStep(x,y,dx,dy,passable)) continue;
        previous[next] = id;
        queue.push(next);
      }
    }
    return null;
  }

  function createWalker(origin = spawn, passable=clear) {
    let position = passable(origin.x,origin.y) ? {x:origin.x,y:origin.y} : { ...spawn };
    let target = null, path = [], facing = 'down', stride = 0;
    function navigate(point) {
      const next = route(target || position, point, passable);
      path = next || [];
      return next !== null;
    }
    function advance(seconds, dx=0, dy=0, pace=4.5) {
      let distance = seconds * pace;
      if (dx || dy) path = [];
      while (distance > 0) {
        const {x,y} = position;
        if (!target) {
          if (dx || dy) {
            facing = dy ? (dy > 0 ? 'down' : 'up') : (dx > 0 ? 'right' : 'left');
            if (canStep(x,y,dx,dy,passable)) target = { x: x+dx, y: y+dy };
            else if (dx && dy) {
              // 斜推时一侧被挡，沿可走的一侧滑行。两边都被挡时仍禁止穿角。
              const horizontal=passable(x+dx,y), vertical=passable(x,y+dy);
              if (horizontal!==vertical) target=horizontal ? {x:x+dx,y} : {x,y:y+dy};
            }
          } else target = path.shift();
          if (!target) break;
        }
        const a = target.x-x, b = target.y-y, remaining = Math.hypot(a,b);
        facing = Math.abs(a) > Math.abs(b) ? (a > 0 ? 'right' : 'left') : (b > 0 ? 'down' : 'up');
        stride += Math.min(distance,remaining);
        if (remaining <= distance) {
          position = target;
          target = null;
        } else {
          position = { x: x + a * distance / remaining, y: y + b * distance / remaining };
        }
        distance -= remaining;
      }
    }
    return {
      get position() { return position; }, get facing() { return facing; },
      get cell() { return target || position; },
      get walking() { return Boolean(target || path.length); },
      get stride() { return target ? stride : 0; }, get path() { return path; },
      navigate, advance, stop() { path = []; }
    };
  }
  const api = { width, height, spawn, places, tile, objects, clear, canStep, route, createWalker, fishingSpot, farmGate, nearFarm, gameHouses, gameAt };
  if (typeof module !== 'undefined') module.exports = api;
  else window.townMap = api;
})();
