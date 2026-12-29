import { finishTask } from './town-plot.mjs';

// 广场和每个世界各保留一局。完整底牌只写入本机，界面总是通过 publicGame 读取。
export function registerTable(handle, { store, townMap }, type, { publicGame, start, play }) {
  const busy = new Set();
  const key = type.toLowerCase();
  const read = worldId => worldId === null ? store['get' + type]() : store.getTownGame(worldId, type);

  function save(worldId, game, starting=false) {
    game.token = store.newId();
    let completed=false;
    store.update(next => {
      if (worldId === null) next[key] = game;
      else {
        next.townGames = (next.townGames || []).filter(t => t.worldId !== worldId || t.type !== type);
        next.townGames.push({ worldId, type, game });
        if(starting) {
          const w=next.towns.find(w=>w.id===worldId);
          const plan=next.townPlots?.find(p=>p.worldId===worldId);
          completed=finishTask(w,plan,townMap,'game');
        }
      }
    });
    const view=publicGame(game);
    if(completed) view.taskCompleted=true;
    return view;
  }
  function current(worldId, token) {
    const game = read(worldId);
    if (busy.has(worldId) || (game?.token ?? null) !== token) throw new Error('对局已更新，请重新进入');
    return game;
  }
  function begin(worldId, ids, model, token, mode) {
    const previous = current(worldId, token);
    return save(worldId, start(ids, model, mode, previous),true);
  }
  async function advance(worldId, token, target, speech = '') {
    const game = structuredClone(current(worldId, token));
    if (!game || game.winner) throw new Error('当前没有进行中的对局');
    busy.add(worldId);
    try {
      game.fallback = false;
      await play(game, target, speech);
      // 联网期间可能已移除居民、删除世界或恢复备份。
      if (read(worldId)?.token !== token) throw new Error('对局已重置');
      return save(worldId, game);
    } finally { busy.delete(worldId); }
  }
  handle('load' + type, () => publicGame(read(null)));
  handle('start' + type, (...args) => begin(null, ...args));
  handle('play' + type, (...args) => advance(null, ...args));
  handle('town' + type, (worldId, action, ...args) => {
    const world = store.snapshot().towns.find(w => w.id === worldId);
    const house=world&&townMap?.gameAt(world.player);
    if (house?.type!==type || (world.room && world.room.name!==house.door.name)) throw new Error('请先前往对应的游戏小屋');
    if (action === 'load') return publicGame(read(worldId));
    if (action === 'start') {
      const ids = args[0];
      const residents = new Set(world.residents.map(r => r.id));
      if (!Array.isArray(ids) || ids.length !== 5 || new Set(ids).size !== 5 || !ids.every(id => residents.has(id))) {
        throw new Error('请邀请当前世界的 5 位不同居民');
      }
      return begin(worldId, ...args);
    }
    if (action === 'play') return advance(worldId, ...args);
    throw new Error('无效的游戏操作');
  });
}
