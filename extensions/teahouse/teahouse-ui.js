function runTeaHouse(card) {
  const view = document.querySelector('main');
  const editor = document.querySelector('dialog');
  const escape = text => String(text).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
  const portrait = role => `<span class="portrait">${role.portrait
    ? `<img class="portrait-image" alt="" src="${escape(role.portrait)}">` : escape([...role.name][0])}</span>`;
  function openDialog(html) {
    editor.innerHTML = html;
    editor.showModal();
    editor.querySelector('[data-action="dialog-close"]').onclick = () => editor.close();
  }
  let state = start(card);
  let game = report(state), order, receipt = false;
  const sum = numbers => numbers.reduce((a, b) => a + b, 0);
  const signed = n => (n > 0 ? '+' : '') + n;
  const button = (action, label, cls = '', attrs = '') =>
    `<button type="button" class="${cls}" data-tea="${action}" ${attrs}>${label}</button>`;

  function resetOrder() {
    order = { stock: [3, 3, 3], style: 1, expand: false };
  }
  function show(next, settled = false) {
    state = next;
    game = report(state);
    receipt = settled;
    resetOrder();
    repaint(true);
  }

  function archive() {
    openDialog(`<section class="tea-help"><h2>茶寮账本</h2>
      <p>关闭窗口前复制存档码。下次选同一张卡，粘贴存档码即可继续。只记录已结算的日子。</p>
      <label>当前存档码<input readonly id="code" value="${saveCode(card, state)}"></label>
      <button id="copy">复制存档码</button>
      <label>恢复进度<input id="restore" autocomplete="off" placeholder="粘贴之前的存档码" maxlength="100"></label>
      <p role="status"></p><footer><button data-action="dialog-close">返回</button>
        <button id="resume">读取并替换本局</button></footer></section>`);
    const status = editor.querySelector('[role=status]');
    const code = editor.querySelector('#code');
    code.onclick = () => code.select();
    editor.querySelector('#copy').onclick = () => {
      code.focus();
      code.select();
      status.textContent = document.execCommand('copy') ? '已复制' : '请手动复制已选中的存档码。';
    };
    editor.querySelector('#resume').onclick = () => {
      try {
        const restored = restoreCode(card, editor.querySelector('#restore').value);
        editor.close();
        show(restored);
      } catch (error) { status.textContent = error.message; }
    };
  }

  function product(i) {
    const paths = [
      '<path fill="#bedfc7" d="M5 20h38c-1 13-9 17-19 17S7 33 5 20"/><ellipse cx="24" cy="20" rx="19" ry="6" fill="#f0ebd0"/><ellipse cx="24" cy="21" rx="16" ry="4" fill="#90b467"/><path d="M21 21Q17 5 35 6Q31 20 21 21" fill="#477353"/><path d="M12 38q12 5 24 0" stroke="#8eb499" fill="none" stroke-width="3"/>',
      '<path fill="#f5d097" d="M13 9h22l-2 8q13 25-9 25T15 17Z"/><path fill="#ad5040" d="M13 23h22q8 17-11 17T13 23Z"/><ellipse cx="24" cy="23" rx="11" ry="3" fill="#dc8160"/><circle fill="#fff2aa" cx="19" cy="23" r="2.5"/><circle fill="#efbc5c" cx="25" cy="20" r="2.5"/><path stroke="#804d3b" stroke-width="2" d="M27 22 38 3"/>',
      '<ellipse cx="24" cy="35" rx="22" ry="7" fill="#88a69c"/><path fill="#ce9256" d="M5 21 22 13 42 22v10l-17 6-20-8Z"/><path fill="#f5d48f" d="M5 21 22 13 42 22l-17 7Z"/><path fill="#efb872" d="M11 14 24 8l14 6v7l-15 5-12-6Z"/><path fill="#ffe8b7" d="M11 14 24 8l14 6-15 6Z"/><path stroke="#ab672f" stroke-width="2" d="m20 13 4 2m2-3 3 2"/>'
    ];
    return `<svg viewBox="0 0 48 48" aria-hidden="true">${paths[i]}</svg>`;
  }

  function banner(card) {
    const day = Math.min(game.duration, game.ledger.length + (receipt ? 0 : 1));
    const title = game.complete ? '七日收官' : receipt ? '今日打烊' : game.title;
    return `<div class="tea-banner"><small>西陵渡　·　第 ${day} / ${game.duration} 日</small>
      <h2>${title}</h2><p>${game.complete ? '灯火沿江而下，七日的账也该合上了。' : receipt ? '收好今日的账，看看明日要备些什么。' : game.story}</p></div>
      <div class="tea-account">
        <div class="tea-owner">${portrait(card)}<div><strong>${escape(card.name)}</strong>
          <p><b>${game.giftName}</b> · ${game.giftText}</p></div></div>
        <div class="tea-meters">${[['铜钱', game.coins, game.targetCoins], ['口碑', game.fame, game.targetFame]].map(([name, n, max]) =>
          `<div>${name} <strong>${n}</strong> / ${max}<progress value="${Math.min(n,max)}" max="${max}"></progress></div>`).join('')}</div>
      </div>`;
  }

  function setup() {
    const plan = game.plans[order.style];
    const total = sum(order.stock);
    const limit = game.limit + (order.expand ? 3 : 0);
    const cost = Math.max(0, sum(order.stock.map((n, i) => n * game.items[i].cost)) - game.discount);
    const expense = cost + (order.expand ? game.expansionCost : 0);
    const gain = sum(order.stock.map((n, i) => Math.min(n, plan.demand[i]) * plan.prices[i])) - expense;
    const issue = !total ? '请先备货' : total > limit ? '请减少备货' : expense > game.coins ? '铜钱不足' : '';
    const rows = game.items.map((item, i) => {
      const n = order.stock[i], d = plan.demand[i];
      const step = (op, disabled) => button(op, op === 'add' ? '＋' : '−', '', `data-index="${i}" aria-label="${op === 'add' ? '增加' : '减少'}${item.name}" ${disabled ? 'disabled' : ''}`);
      return `<div class="tea-row">${product(i)}<div><strong>${item.name}</strong><p>进 ${item.cost} 文 · 售 ${plan.prices[i]} 文</p></div>
        <span class="tea-demand">约 ${d} 份</span><div class="tea-qty">${step('sub', !n)}<b>${n}</b>${step('add', total >= limit)}</div></div>`;
    }).join('');
    return `<div class="tea-grid"><section><div class="tea-line"><h3>今日备货</h3><span>已备 ${total} / ${limit} 份</span></div>
      ${rows}<p class="tea-note">预计需求上下浮动 1 份，余货当日清空。</p></section>
      <section><div class="tea-line"><h3>挂牌定价</h3>${button('suggest', '按客流配货', 'tea-link')}</div>
        <div class="tea-styles">${game.plans.map((p, i) => button('price', p.name, '', `data-index="${i}" aria-pressed="${order.style === i}"`)).join('')}</div>
        <p>${plan.tip}</p>
        ${game.canExpand ? `<label><input type="checkbox" data-expand ${order.expand ? 'checked' : ''}> 扩建茶棚 · ${game.expansionCost} 文，之后每天多备 3 份</label>`
          : `<p class="tea-note">${game.expanded ? '茶棚已扩建，每日容量 +3' : '明日起可扩建茶棚，增加每日容量。'}</p>`}
        <div class="tea-line tea-bill"><span>支出 ${expense} 文</span><b>预计净赚 ${signed(gain)} 文</b></div>
        ${button('sell', issue || '开门迎客　→', 'tea-gold', issue ? 'disabled' : '')}
      </section></div>`;
  }

  function suggest() {
    const stock = [0, 0, 0];
    const plan = game.plans[order.style];
    const limit = game.limit + (order.expand ? 3 : 0);
    let budget = game.coins + game.discount - (order.expand ? game.expansionCost : 0);
    for (let n = 0; n < limit; n++) {
      const choices = [0, 1, 2].filter(i => game.items[i].cost <= budget && stock[i] < plan.demand[i]);
      if (!choices.length) break;
      const score = i => (stock[i] < 2 ? 20 : 0) + plan.demand[i] - stock[i] + i * 0.2;
      const i = choices.sort((a, b) => score(b) - score(a))[0];
      stock[i]++;
      budget -= game.items[i].cost;
    }
    order.stock = stock;
  }
  function accounts() {
    const last = game.ledger.at(-1);
    const won = game.coins >= game.targetCoins && game.fame >= game.targetFame;
    const title = game.complete ? (won ? '名满西陵渡' : '小店初成') : last.title + ' · 日结';
    return `<section class="tea-result"><div class="tea-line"><h3>${title}</h3>
      <b>今日 ${signed(last.income-last.expense)} 文 · 口碑 +${last.points}</b></div>
      <div class="tea-sales">${game.items.map((item, i) => `<div>${product(i)}<strong>${item.name}</strong>
        <p>售出 ${last.sales[i]} / ${last.stock[i]} 份 · 需求 ${last.demand[i]}</p></div>`).join('')}</div>
      <div class="tea-line"><span>${game.complete ? `累计售出 ${sum(game.ledger.map(e => sum(e.sales)))} 份 · ${won ? '两项目标已达成' : '未同时达成两项目标'}`
        : `收入 ${last.income} 文 · 支出 ${last.expense} 文 · 明日${game.title}`}</span>
      ${game.complete ? button('restart', '再开七日', 'tea-gold') : button('next', '次日开市　→', 'tea-gold')}</div></section>`;
  }

  function details(restart) {
    const ledger = game?.ledger ?? [];
    const help = `<h2>经营手记</h2><p>七天内将本金 50 文增至至少 320 文，口碑达到 12 点。</p>
      <p>每份备货都要付成本。预计需求最多相差 1 份，未售出不能隔夜。第二天起可花 28 文扩建一次，当天起每天多备 3 份。</p>
      <p>每天售出至少 6 份，口碑 +1。三样各卖出至少 2 份，再 +1。惠客价卖够 6 份，额外 +1。每满 8 点口碑，每种茶点多约 1 位客人。</p>
      <p>掌柜的特长根据标签、简介、设定中的关键词匹配，未命中时按名字分配。关闭前请复制存档码。重新打开插件可以换掌柜。</p>
      ${ledger.length ? '<h3>往日账目</h3>' : ''}
      ${ledger.map(e => `<p>${e.title} · ${e.style} · 售 ${sum(e.sales)} 份 · ${signed(e.income-e.expense)} 文 · 口碑 +${e.points}${e.expand ? ' · 已扩建' : ''}</p>`).join('')}`;
    openDialog(`<section class="tea-help">${restart ? '<h2>重新开张？</h2><p>这位掌柜的本轮账目会被替换，其他掌柜的进度不变。</p>' : help}
      <footer><button data-action="dialog-close">${restart ? '取消' : '知道了'}</button>
      ${restart ? '<button class="primary" data-tea-confirm>重新开张</button>' : ''}</footer></section>`);
    editor.querySelector('[data-tea-confirm]')?.addEventListener('click', () => {
      editor.close();
      show(start(card));
    });
  }
  function repaint(top) {
    view.innerHTML = `<header class="tea-header"><h1>渡口茶寮</h1>
      <div class="actions">${!game.complete ? button('restart', '重开') : ''}${button('help', '手记')}${button('archive', '存档码')}</div></header>
      <div class="tea">${banner(card)}${game.complete || receipt ? accounts() : setup()}</div>
      <p class="notice">退出前请保存「存档码」 · 重新打开插件可换掌柜</p>`;
    mount();
    if (top) window.scrollTo(0, 0);
  }
  function mount() {
    view.querySelector('[data-expand]')?.addEventListener('change', event => {
      order.expand = event.target.checked;
      repaint(false);
    });
    for (const el of view.querySelectorAll('[data-tea]')) el.addEventListener('click', () => {
      const { tea, index } = el.dataset;
      if (tea === 'archive') return archive();
      if (tea === 'help' || tea === 'restart') return details(tea === 'restart');
      if (tea === 'sell') return show(settleTeaDay(state, order), true);
      if (tea === 'next') { receipt = false; resetOrder(); }
      if (tea === 'price') order.style = Number(index);
      if (tea === 'suggest') suggest();
      if (tea === 'add' || tea === 'sub') order.stock[index] += tea === 'add' ? 1 : -1;
      repaint(tea === 'next');
    });
  }
  show(state);
}

const selected = document.getElementById('mnjs-role');
if (selected) runTeaHouse(JSON.parse(selected.textContent));
else {
  document.querySelector('main').innerHTML = '<h1>渡口茶寮</h1><p>当前版本未提供角色卡选择器。请使用支持单卡选择的 MNJS 打开，或先体验示例掌柜。</p><button>试用示例掌柜</button>';
  document.querySelector('main button').onclick = () => runTeaHouse({name:'云岚', prompt:'琴师'});
}
