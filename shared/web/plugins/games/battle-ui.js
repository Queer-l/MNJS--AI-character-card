function createBattleUI({view,call,escape,flash,portrait,pageLayout,cards,profileFor,repaint}) {
  let game, busy = false;
  let failure = '', repairing = false;
  const ids = [];
  const cardFor = id => cards().find(c => c.id === id);
  const sides = ['我方','人机'];

  function setup() {
    if (!cards().length) return '<div class="empty">请先创建或导入角色卡 <button data-page="roles">前往角色卡</button></div>';
    sides.forEach((_,i) => {
      if (!cardFor(ids[i])) ids[i] = (cards()[i] || cards()[0]).id;
    });
    const profile = profileFor(cardFor(ids[0]));
    return `<div class="duel-grid duel-pair">${sides.map((side,i) => {
      const card = cardFor(ids[i]);
      return `<section class="duel-card"><span class="duel-side">${side}</span>${portrait(card)}
        <strong>${escape(card.name)}</strong>
        <small>${escape(card.description || '暂无简介')}</small>
        <button data-side="${i}" aria-label="搜索并更换${side}角色卡" ${busy?'disabled':''}>搜索角色卡</button></section>`;
    }).join('')}</div>
    <div class="duel-start">${profile ? `<div><strong>生成模型 · ${escape(profile.name)}</strong>
      <small>开局发送双方名称、简介、标签和设定。格式异常时最多追加一次模型修复，战斗在本地运行。</small></div>
      <button class="primary" data-duel="start" aria-live="polite" ${busy?'disabled':''}>${busy ? (repairing?'正在修复技能数据…':'正在生成双方技能…') : failure?'重新生成':'开始对战'}</button>`
      : '<p>请先在设置中启用全局模型。</p><button data-page="mine">前往设置</button>'}</div>
      ${failure || !profile ? `<div class="duel-start">
        <div role="status">${escape(failure)}<small>本地模式不调用模型，双方使用相同的预设属性和技能。</small></div>
        <button data-duel="local" ${busy?'disabled':''}>使用本地技能</button></div>` : ''}`;
  }

  function choose(root,side) {
    const picker = document.createElement('dialog');
    picker.className = 'duel-picker';
    picker.setAttribute('aria-labelledby','duel-title');
    picker.innerHTML = `<header><h2 id="duel-title">选择${sides[side]}角色</h2>
      <button aria-label="关闭">关闭</button></header>
      <input type="search" autofocus aria-label="搜索角色卡" placeholder="搜索名称、标签或简介">
      <small role="status"></small><div class="duel-results"></div>`;
    root.append(picker);
    const input = picker.querySelector('input');
    const results = picker.querySelector('.duel-results');
    function filter() {
      const words = input.value.trim().toLowerCase().split(/\s+/);
      const matches = cards().filter(card => {
        const text = [card.name,...(card.tags || []),card.description].join(' ').toLowerCase();
        return words.every(word => text.includes(word));
      });
      picker.querySelector('small').textContent = matches.length ? `共 ${matches.length} 张角色卡` : '未找到角色卡，请更换关键词';
      results.innerHTML = matches.map(c => `<button data-card="${escape(c.id)}" aria-pressed="${c.id === ids[side]}">
        ${portrait(c)}<span><strong>${escape(c.name)}</strong>
        <small>${escape(c.tags?.join(' · ') || c.description || '暂无简介')}</small></span>
        ${c.id === ids[side] ? '<b>已选</b>' : ''}</button>`).join('');
      results.scrollTop = 0;
    }
    input.oninput = filter;
    input.onkeydown = e => {
      if (e.key === 'Enter' && !e.isComposing) results.querySelector('button')?.click();
    };
    picker.querySelector('header button').onclick = () => picker.close();
    picker.onclose = () => picker.remove();
    results.onclick = e => {
      const button = e.target.closest('[data-card]');
      if (!button) return;
      ids[side] = button.dataset.card;
      failure = '';
      picker.close();
      repaint();
      view.querySelector(`[data-side="${side}"]`)?.focus({preventScroll:true});
    };
    filter();
    picker.showModal();
  }

  const rules = '速度高的一方先行动，同速随机。技能冷却从下一回合开始计算。属性变化持续到本局结束，60 回合未分胜负则平局。';
  const symbols = {
    strike: 'M13 2 3 14h7l-1 8 12-13h-8z',
    focus: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 1v6m0 10v6M1 12h6m10 0h6M12 11v2',
    heal: 'M12 21C8 18 2 14 2 8a5 5 0 0 1 10-1 5 5 0 0 1 10 1c0 6-6 10-10 13ZM9 12h6m-3-3v6',
    guard: 'M12 2 3 6v5q1 7 9 11 8-4 9-11V6zM8 12l3 3 5-6',
    boost: 'M4 13l8-8 8 8M4 20l8-8 8 8',
    burst: 'M12 2q1 9 10 10-9 1-10 10-1-9-10-10 9-1 10-10ZM19 2v5m-2.5-2.5h5M4 17v4m-2-2h4'
  };

  function skillButton(s,i) {
    const ids = s.effects.map(([id]) => id);
    const icon = ids.includes(2) || ids.includes(10) ? 'heal'
      : ids.includes(11) || ids.includes(3) ? 'guard'
      : ids.includes(9) || i === 3 ? 'burst'
      : ids.includes(4) || ids.includes(5) ? 'boost' : i ? 'focus' : 'strike';
    const left = Math.max(0,s.ready-game.round);
    const cooldown = left ? '还需 '+left+' 回合' : s.cooldown ? '冷却 '+s.cooldown+' 回合' : '无冷却';
    return `<button data-duel="${i}" ${left || busy?'disabled':''} title="${escape(s.name+' · '+s.description)}">
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="${symbols[icon]}"/></svg>
      <strong>${escape(s.name)}</strong><span>${cooldown}</span>
      <small>${escape(s.description)}</small></button>`;
  }

  function fighter(f,i) {
    const name = escape(f.name);
    return `<section class="duel-fighter ${i?'duel-cpu':'duel-player'}">
      <div class="duel-hud">
        <div><strong title="${name}">${sides[i]} · ${name}</strong><b>${f.hp} / ${f.maxHp}</b></div>
        <progress aria-label="${sides[i]}生命" max="${f.maxHp}" value="${f.hp}"></progress>
        <div class="duel-stats"><span data-stat="attack">攻击 ${f.attack}</span><span data-stat="defense">防御 ${f.defense}</span><span data-stat="speed">速度 ${f.speed}</span><span data-stat="shield">护盾 ${f.shield}</span></div>
      </div>
      <div class="duel-unit ${!f.hp?'duel-out':''}">
        <div class="duel-art">${portrait(cardFor(f.id) || f)}</div>
      </div>
    </section>`;
  }

  function arena() {
    const first = '请选择技能，速度高的一方先行动。';
    const recent = game.log.slice(-2).filter(line => !/^第 \d+ 回合$/.test(line));
    return `<div class="duel duel-active">
      <header class="duel-bar">
        <div><button data-page="plaza">‹ 应用广场</button><h1>角色卡对战</h1></div>
        <h2 role="status">${game.end ? game.end+' · ':''}第 ${game.round} 回合</h2>
        <div><button data-duel="rules">对战规则</button>
        <button data-duel="reset">${game.end?'重新选卡':'结束对局'}</button></div>
      </header>
      <div class="duel-field">${game.team.map(fighter).join('')}</div>
      <button class="duel-report" data-duel="history"><span aria-live="polite">${escape(recent.join('　/　') || first)}</span><b>战斗日志 ›</b></button>
      ${game.end ? '' : `<div class="duel-grid duel-skills">${game.team[0].skills.map(skillButton).join('')}</div>`}
    </div>`;
  }

  function render() {
    if (game) return arena();
    return pageLayout('<button data-page="plaza">‹ 应用广场</button><h1>角色卡对战</h1>',
      `<div class="duel">${setup()}<details><summary>对战规则</summary>${rules}</details></div>`,
      {headerClass:'duel-header'});
  }

  function showInfo(root,history) {
    const dialog = document.createElement('dialog');
    dialog.className = 'duel-info';
    dialog.setAttribute('aria-labelledby','duel-info-title');
    dialog.innerHTML = `<header><h2 id="duel-info-title">${history?'战斗日志':'对战规则'}</h2><button>关闭</button></header>
      <div>${history ? game.log.map(line => `<p>${escape(line)}</p>`).join('') || '尚未行动' : rules}</div>`;
    root.append(dialog);
    dialog.querySelector('button').onclick = () => dialog.close();
    dialog.onclose = () => dialog.remove();
    dialog.showModal();
    const content = dialog.querySelector('div');
    content.scrollTop = content.scrollHeight;
  }

  function mount() {
    const root = view.querySelector('.duel');
    root.onclick = async e => {
      const side = e.target.closest('[data-side]')?.dataset.side;
      if (!busy && side != null) return choose(root,Number(side));
      const action = e.target.closest('[data-duel]')?.dataset.duel;
      if (busy || action == null) return;
      if (action === 'history' || action === 'rules') return showInfo(root,action === 'history');
      busy = true;
      try {
        if (action === 'reset') {
          game = null;
        } else if (action === 'start' || action === 'local') {
          failure = '';
          repairing = false;
          repaint();
          game = await call('startBattle',...ids,action === 'local');
        } else {
          root.querySelectorAll('[data-duel]').forEach(button => { button.disabled = true; });
          game = await call('playBattle',game.token,game.round,Number(action));
          if (root.isConnected) await playBattleActions(root,game.actions,sides);
        }
      } catch (error) {
        if (action === 'start') failure = error.message;
        else flash(error.message);
      } finally {
        busy = false;
        repaint();
      }
    };
  }
  function showRepair() {
    if (!busy || game) return;
    repairing = true;
    repaint();
  }
  return {render,mount,showRepair,inGame:()=>Boolean(game)};
}

// 只播放本地引擎给出的结算事件。跳过或离开页面均不影响已经完成的回合。
async function playBattleActions(root, actions, sides) {
  if (!actions?.length) return;
  const field = root.querySelector('.duel-field');
  const fighters = field.querySelectorAll('.duel-fighter');
  const report = root.querySelector('.duel-report');
  const message = report.querySelector('span');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stats = { attack:'攻击', defense:'防御', speed:'速度', shield:'护盾' };
  const banner = document.createElement('div');
  banner.className = 'duel-cast';
  banner.innerHTML = '<small></small><strong></strong>';
  field.append(banner);
  let skipped = false, finishWait;
  report.disabled = false;
  report.removeAttribute('data-duel');
  report.querySelector('b').textContent = '跳过动画 ›';
  report.onclick = () => {
    skipped = true;
    finishWait?.();
  };
  const pause = ms => new Promise(resolve => {
    const timer = setTimeout(resolve,ms);
    finishWait = () => { clearTimeout(timer); resolve(); };
  });
  const stopped = () => skipped || !root.isConnected;

  function center(node) {
    const rect = node.getBoundingClientRect();
    return { x:rect.left + rect.width/2, y:rect.top + rect.height/2 };
  }

  async function launch(source,destination,kind) {
    const start = center(source.querySelector('.duel-art'));
    const end = center(destination.querySelector('.duel-art'));
    const bounds = field.getBoundingClientRect();
    const dx = end.x-start.x, dy = end.y-start.y;
    const angle = Math.atan2(dy,dx);
    const bolt = document.createElement('i');
    bolt.className = 'duel-bolt fx-'+kind;
    bolt.style.left = start.x-bounds.left+'px';
    bolt.style.top = start.y-bounds.top+'px';
    field.append(bolt);
    const flight = (t,scale) => `translate(${dx*t}px,${dy*t}px) rotate(${angle}rad) scaleX(${scale})`;
    bolt.animate([
      {transform:flight(0,.2),opacity:0},
      {transform:flight(.24,1),opacity:1,offset:.32},
      {transform:flight(1,1.25),opacity:1}
    ],{duration:260,easing:'ease-in',fill:'forwards'});
    await pause(260);
    bolt.remove();
  }

  function applyStep(step) {
    const target = fighters[step.target];
    const unit = target.querySelector('.duel-unit');
    const {kind,amount,blocked,stat} = step;
    const damage = kind === 'hit' || kind === 'true-hit';
    const healing = kind === 'heal' || kind === 'drain';
    const key = stat || 'shield';
    if (step.hp != null) {
      const bar = target.querySelector('progress');
      bar.value = step.hp;
      target.querySelector('.duel-hud b').textContent = step.hp+' / '+bar.max;
      if (!step.hp) unit.classList.add('duel-out');
    }
    if (stat || step.shield != null) {
      const label = target.querySelector('[data-stat="'+key+'"]');
      label.textContent = stats[key]+' '+(step.value ?? step.shield);
      if (!reduced && (stat || blocked || kind === 'shield')) {
        label.animate([{background:'#ffda72',color:'#243227'},{background:'transparent'}],500);
      }
    }
    let text;
    if (damage) text = (kind === 'true-hit'?'真伤 ':'')+(amount ? '−'+amount : '')+(blocked?' 格挡 '+blocked:'');
    else if (healing) text = (kind === 'drain'?'吸血 ':'治疗 ')+'+'+amount;
    else text = stats[key]+(amount < 0?' −':' +')+Math.abs(amount);
    const effect = document.createElement('div');
    effect.className = 'duel-effect fx-'+kind;
    const label = document.createElement('b');
    label.textContent = text;
    effect.append(label);
    if (!reduced) {
      if (damage && amount) {
        const art = target.querySelector('.duel-art');
        const dx = step.target ? 1 : -1;
        art.animate([
          {transform:'translateX(0)'}, {transform:'translateX('+dx*12+'px)',filter:'brightness(1.9) sepia(1) saturate(5) hue-rotate(-45deg)'},
          {transform:'translateX('+-dx*6+'px)'}, {transform:'translateX(0)'}
        ],320);
      }
      const glyph = healing ? '+' : kind === 'buff' ? '↑' : kind === 'debuff' ? '↓' : '';
      for (let i=0; i<(glyph ? 5 : 8); i++) {
        const spark = document.createElement('i');
        spark.textContent = glyph;
        spark.style.setProperty('--n',i);
        effect.append(spark);
      }
    }
    unit.append(effect);
    setTimeout(() => effect.remove(),720);
  }

  for (const action of actions) {
    if (stopped()) return;
    const source = fighters[action.side];
    const attack = action.steps.some(s => s.target !== action.side);
    source.classList.add('duel-acting');
    banner.dataset.side = action.side;
    banner.querySelector('small').textContent = sides[action.side]+'出招';
    banner.querySelector('strong').textContent = action.skill;
    message.textContent = source.querySelector('.duel-hud strong').textContent+' 使出「'+action.skill+'」';
    if (!reduced) {
      banner.animate([{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],180);
      const direction = action.side ? -1 : 1;
      const pose = t => attack ? `translate(${direction*t*18}%,${-direction*t*7}%)` : `translateY(${-t*5}%) scale(${1+t*.06})`;
      source.querySelector('.duel-art').animate([
        {transform:pose(0)}, {transform:pose(-.28),offset:.26},
        {transform:pose(1),filter:'brightness(1.4)',offset:.56}, {transform:pose(0)}
      ],{duration:590,easing:'ease-in-out'});
    }
    await pause(reduced ? 240 : 350);
    for (const [index,step] of action.steps.entries()) {
      if (stopped()) return;
      if (!reduced && step.target !== action.side) await launch(source,fighters[step.target],step.kind);
      if (stopped()) return;
      applyStep(step);
      if (index === action.steps.length-1) message.textContent = action.line;
      await pause(index === action.steps.length-1 ? 720 : 390);
    }
    source.classList.remove('duel-acting');
  }
}
