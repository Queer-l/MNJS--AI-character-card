// 经营规则和账本只在插件内运行，不依赖宿主存档。
const menu = [
  { name: '山泉龙井', cost: 2, price: 5 },
  { name: '桂花乌梅饮', cost: 3, price: 7 },
  { name: '松仁云片糕', cost: 4, price: 9 }
];
const days = [
  ['春渡初开', '第一班渡船靠岸，赶路的船客想喝一盏热茶。', [6, 3, 3]],
  ['桃花春集', '踏青的游人挤满了石桥，酸甜的梅饮最解渴。', [3, 7, 4]],
  ['书院散学', '学子们相约到江边读书，想带几份糕点回家。', [4, 3, 7]],
  ['江上烟雨', '雨打船篷，滞留的客人围炉烘衣，等着热茶。', [8, 2, 4]],
  ['龙舟试水', '午后有龙舟竞渡，岸边已经有人打听冰梅饮。', [3, 8, 5]],
  ['远帆归来', '商船归港，船家们都来买些茶点作伴手礼。', [5, 4, 7]],
  ['春江灯会', '渡口今夜放河灯，茶与糕点都会热卖。', [6, 6, 6]]
];
const styles = [
  { name: '惠客', diff: -1, traffic: 1, tip: '每份便宜 1 文，多得 1 点口碑' },
  { name: '平价', diff: 0, traffic: 0, tip: '原价出售，客流平稳' },
  { name: '雅席', diff: 2, traffic: -2, tip: '每份多收 2 文，每样少约 2 客' }
];
const gifts = [
  ['巧手', '云片糕每份少花 1 文', /厨|糕|烹|美食|甜品|点心|手艺|缝纫/],
  ['慧眼', '每日备货总价减 3 文', /经商|总裁|掌柜|商人|商会|经纪|理财|会计/],
  ['知味', '龙井每盏多卖 1 文', /学者|读书|书生|文学|图书|诗|琴|茶道/],
  ['健步', '每日可多备 1 份', /剑|武艺|骑士|奔跑|将军|运动|信使/],
  ['好客', '开局自带 2 点口碑', /温柔|活泼|亲切|体贴|温婉|善良/]
];
function talent(role) {
  for (const text of [role.tags?.join(' '), role.description, role.prompt]) {
    const index = gifts.findIndex(([, , pattern]) => pattern.test(text || ''));
    if (index >= 0) return index;
  }
  return [...role.name].reduce((n, c) => n + c.codePointAt(0), 0) % gifts.length;
}

export function start(role) {
  const gift = talent(role);
  return { gift, coins: 50, fame: gift === 4 ? 2 : 0, expanded: false, ledger: [] };
}

export function report(game) {
  const day = game.ledger.length;
  const [title, story, base] = days[day] ?? ['七日收官', '', []];
  const items = menu.map((item, i) => ({
    ...item, cost: item.cost - Number(i === 2 && game.gift === 0),
    price: item.price + Number(i === 0 && game.gift === 2)
  }));
  const plans = styles.map(({ name, diff, traffic, tip }) => ({
    name, tip, prices: items.map(item => item.price + diff),
    demand: base.map(n => Math.max(1, n + traffic + Math.floor(game.fame / 8)))
  }));
  return {
    ...game, title, story, items, plans, complete: day === days.length, duration: days.length,
    giftName: gifts[game.gift][0], giftText: gifts[game.gift][1],
    discount: game.gift === 1 ? 3 : 0, limit: 9 + Number(game.gift === 3) + (game.expanded ? 3 : 0),
    targetCoins: 320, targetFame: 12, expansionCost: 28, canExpand: !game.expanded && day >= 1 && day < days.length
  };
}

export function settleTeaDay(game, { stock, style, expand }, random = Math.random) {
  const info = report(game);
  if (info.complete) throw new Error('本轮已经结束');
  if (!Number.isInteger(style) || !info.plans[style] || typeof expand !== 'boolean' || (expand && !info.canExpand)) {
    throw new Error('请检查定价与扩建选项');
  }
  const limit = info.limit + (expand ? 3 : 0);
  if (!Array.isArray(stock) || stock.length !== menu.length ||
      menu.some((_, i) => !Number.isInteger(stock[i]) || stock[i] < 0 || stock[i] > limit)) throw new Error('备货数量无效');
  const sum = numbers => numbers.reduce((a, b) => a + b, 0);
  const total = sum(stock);
  if (!total || total > limit) throw new Error('请按容量备货');
  const cost = Math.max(0, sum(stock.map((n, i) => n * info.items[i].cost)) - info.discount);
  const expense = cost + (expand ? info.expansionCost : 0);
  if (expense > game.coins) throw new Error('铜钱不足');
  const plan = info.plans[style];
  const demand = plan.demand.map(n => Math.max(1, n + Math.floor(random() * 3) - 1));
  const sales = stock.map((n, i) => Math.min(n, demand[i]));
  const income = sum(sales.map((n, i) => n * plan.prices[i]));
  const points = sum(sales) < 6 ? 0 : 1 + Number(sales.every(n => n >= 2)) + Number(style === 0);
  const rolls = demand.map((n, i) => n - plan.demand[i] + 1);
  const code = [style, Number(expand), ...stock, ...rolls].map(n => n.toString(16)).join('');
  const entry = { title: info.title, style: plan.name, stock, sales, demand, expense, income, points, expand, code };
  return { ...game, coins: game.coins + income - expense, fame: game.fame + points,
    expanded: game.expanded || expand, ledger: [...game.ledger, entry] };
}

// 只编码每日选择和客流差值。读档时重算账目，不反序列化输入的 HTML 或金额。
function checksum(name, gift, records) {
  let n = 0;
  for (const char of name + ':' + gift + ':' + records) n = (n * 31 + char.codePointAt(0)) >>> 0;
  return n.toString(36);
}

export function saveCode(role, game) {
  const records = game.ledger.map(entry => entry.code).join('');
  return 'tea1-' + checksum(role.name, game.gift, records) + '-' + records;
}

export function restoreCode(role, input) {
  const code = input.trim().toLowerCase();
  const match = /^tea1-([a-z0-9]{1,7})-((?:[012][01][0-9a-d]{3}[012]{3}){0,7})$/.exec(code);
  if (!match) throw new Error('存档码格式不正确');
  let game = start(role);
  const records = match[2];
  if (match[1] !== checksum(role.name, game.gift, records)) throw new Error('请检查存档码和掌柜是否匹配');
  for (let i = 0; i < records.length; i += 8) {
    const [style, expand, x, y, z, ...rolls] = [...records.slice(i, i + 8)].map(c => parseInt(c, 16));
    game = settleTeaDay(game, { style, expand: Boolean(expand), stock: [x, y, z] }, () => (rolls.shift() + 0.5) / 3);
  }
  return game;
}
