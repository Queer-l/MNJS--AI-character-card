function createWerewolfUI({ view, call, escape, flash, portrait, pageLayout, cards, profileFor, repaint }) {
  let game;
  let choosing = true;
  let invited = new Set();
  let search = '';
  let useModel = true;
  let mode = 'economy';
  const modes = {
    economy: ['经济模式', '每轮讨论按 AI 配置分组，每组通常请求一次，格式错误时最多追加一次修复。夜间行动和投票由本机决定。'],
    immersive: ['沉浸模式', '每个角色单独请求，按座位依次发言，独立投票并决定夜间行动。每次只提供该角色的设定、身份、私有线索和公开信息。格式错误时每次最多追加一次修复。']
  };
  let busy = false;
  let draft = '';
  let number = '';
  const phaseNames = { night: '夜晚', speak: '发言', vote: '投票', end: '结算' };
  const cardFor = id => cards().find(card => card.id === id);
  const online = () => Boolean(profileFor() || [...invited].some(id => profileFor(cardFor(id))));
  const name = p => p.number + ' 号 · ' + escape(p.name);
  const button = (action, text, primary = false, disabled = false) =>
    `<button type="button" data-wolf="${action}" class="${primary ? 'primary' : ''}" ${disabled || busy ? 'disabled' : ''}>${text}</button>`;

  async function load() {
    if (busy) return;
    const saved = await call('loadWerewolf');
    if (saved?.token !== game?.token) {
      draft = number = '';
      choosing = !saved;
    }
    game = saved;
    invited = new Set([...invited].filter(cardFor));
  }

  function choices() {
    const query = search.trim().toLowerCase();
    const matches = cards().filter(c => [c.name, ...(c.tags || [])].some(s => s.toLowerCase().includes(query)));
    if (!cards().length) return `<div class="empty">先创建或导入一张角色卡，再邀请好友入座。
      <button data-action="role-new">创建角色卡</button> <button data-action="role-import">导入角色卡</button></div>`;
    if (!matches.length) return '<div class="empty">没有匹配的角色卡，试试其他名称或标签。</div>';
    return `<div class="wolf-cards">${matches.map(card => {
      const selected = invited.has(card.id);
      return `<button type="button" class="wolf-card" data-wolf="invite" data-id="${escape(card.id)}"
        aria-pressed="${selected}" ${busy || (!selected && invited.size >= 5) ? 'disabled' : ''}>
        ${portrait(card)}<span><strong>${escape(card.name)}</strong>
        <small>${escape(card.tags?.slice(0, 2).join(' · ') || card.description || '角色卡')}</small>
        <small>AI · ${escape(profileFor(card)?.name ?? '离线')}</small></span>
        <b aria-hidden="true">${selected ? '✓' : '＋'}</b></button>`;
    }).join('')}</div>`;
  }

  function lobby() {
    const tools = `<div class="wolf-lobby">
      <div class="actions list-controls">
        <input id="wolf-search" type="search" aria-label="搜索角色名称或标签" placeholder="搜索角色名称或标签" value="${escape(search)}">
        ${button('random', '随机邀请', false, !cards().length)}
        ${button('start', game ? '开始新局' : '开始游戏', true, !invited.size)}
      </div>
      <div class="wolf-picks"><strong>已邀请 ${invited.size}/5</strong>
        ${[...invited].map(id => `<button data-wolf="invite" data-id="${escape(id)}" title="取消邀请">${escape(cardFor(id).name)} ×</button>`).join('')}
        ${!invited.size ? '<small>点选角色卡，空位由村庄居民补齐。</small>' : ''}
      </div></div>`;
    const content = `<div class="wolf-body">
      <div class="wolf-banner">
        <div><h2>月夜集会</h2><p>六人局 · 2 狼人 / 1 预言家 / 1 守卫 / 2 平民</p></div>
        <label class="check"><input id="wolf-ai" type="checkbox" ${online() && useModel ? 'checked' : ''} ${!online() || busy ? 'disabled' : ''}>
          ${online() ? 'AI 角色发言' : '离线发言 · 邀请已配置 AI 的角色或启用全局模型'}</label>
        <fieldset class="wolf-modes" ${!online() || !useModel || busy ? 'disabled' : ''}>
          <legend>AI 模式</legend>
          ${Object.entries(modes).map(([key, [title, description]]) => `<label>
            <input type="radio" name="wolf-mode" value="${key}" ${mode === key ? 'checked' : ''}>
            <span><strong>${title}</strong><small>${description}</small></span>
          </label>`).join('')}
        </fieldset>
        <small id="wolf-disclosure">${disclosure()}</small>
        ${game ? '<small>开始新局会替换上一局的本机记录。</small>' : ''}
      </div>
      <div id="wolf-choices">${choices()}</div>
    </div>`;
    return pageLayout(header('邀请 1 至 5 张角色卡与你同桌'), content, { tools });
  }

  function disclosure() {
    if (!online() || !useModel) return '离线对局使用本地发言和决策，不调用模型。';
    return '每位角色优先使用自己的 AI 配置，未指定时跟随全局。各模型会收到对应角色的部分设定和公开记录，沉浸模式还会发送该角色的私有信息。无可用配置时由本机补齐。';
  }

  function header(subtitle) {
    return `<div><h1>狼人杀</h1><p class="muted">${subtitle}</p></div><div class="actions">
      ${game ? button(choosing ? 'resume' : 'new', choosing ? '返回对局' : '重新组局') : ''}
      <button data-page="plaza">‹ 应用广场</button></div>`;
  }

  function controls(me) {
    const { phase, targets, players, winner } = game;
    if (winner) {
      const won = (me.job === '狼人') === (winner === '狼人');
      return `<h2>${winner === '平局' ? '十轮结束 · 平局' : winner + '阵营获胜 · 你' + (won ? '赢了' : '落败了')}</h2>
        <p>所有身份已公开，可以回看完整记录。</p><div class="actions">${button('new', '再来一局', true)}</div>`;
    }
    const night = phase === 'night';
    const speak = phase === 'speak';
    const hints = { 狼人: '替狼队选择一名好人出局。', 预言家: '查验一人的阵营，结果仅你可见。',
      守卫: '守护一人，可守自己，不能连续两夜守同一人。', 平民: '今晚无需行动，等待天亮。' };
    const prompt = !me.alive ? '你已出局，继续观战至结算。' : night ? hints[me.job]
      : speak ? '轮到你发言。标记怀疑对象会影响其他人的判断。' : '看完发言后，投给一名在场玩家或弃票。';
    const action = night ? '进入白天' : speak ? (me.alive ? '发言并听取讨论' : '听取讨论') : (me.alive ? '确认投票' : '查看投票');
    const options = targets.map(n => `<option value="${n}" ${number === String(n) ? 'selected' : ''}>${name(players[n - 1])}</option>`).join('');
    return `<p>${prompt}</p>
      ${speak && me.alive ? `<textarea id="wolf-speech" maxlength="500" rows="3" aria-label="你的发言" placeholder="说说你的判断，或留空跳过…" ${busy ? 'disabled' : ''}>${escape(draft)}</textarea>` : ''}
      <div class="actions">
      ${options ? `<select id="wolf-target" aria-label="${night ? '夜间目标' : speak ? '怀疑对象' : '投票对象'}" ${busy ? 'disabled' : ''}>
        <option value="">${night ? '请选择行动目标' : speak ? '暂不指认' : '弃票'}</option>${options}</select>` : ''}
      ${button('next', busy ? '正在处理…' : action, true, night && targets.length && !number)}</div>`;
  }

  function table() {
    const { day, phase, players, log, model } = game;
    const me = players[0];
    const people = players.map(p => `<div class="wolf-seat ${p.alive ? '' : 'out'}">
      ${portrait({ name: p.name, cover: cardFor(p.cardId)?.cover })}
      <span><strong title="${name(p)}">${name(p)}</strong><small>${p.job || '身份未知'} · ${p.alive ? '在场' : '出局'}</small></span>
    </div>`).join('');
    const lines = log.map((entry, i) => `${entry.day !== log[i-1]?.day ? '<h3>第 ' + entry.day + ' 轮</h3>' : ''}
      <p class="${entry.privateNote ? 'private' : ''}"><strong>${entry.speaker ? name(players[entry.speaker - 1]) : entry.privateNote ? '仅你可见' : '主持人'}</strong>${escape(entry.text)}</p>`).join('');
    return pageLayout(header(`第 ${day} 轮 · ${phaseNames[phase]} · ${model ? modes[game.mode ?? 'economy'][0] : '离线发言'}`),
      `<div class="wolf-body"><div class="wolf-seats">${people}</div>
        <div class="wolf-table">
          <section class="wolf-turn wolf-banner ${phase === 'night' ? 'night' : ''}">
            <h3>你的身份 · ${me.job}</h3>${controls(me)}
            ${game.fallback ? '<small role="status">上一步有模型回复不可用，已由本机补齐。</small>' : ''}
          </section>
          <section class="wolf-history" aria-label="对局记录" tabindex="0">${lines || '<p>天黑请闭眼。第一夜开始，身份仅自己和狼队友可见。</p>'}</section>
        </div>
        <details class="character-setting"><summary>本局规则与保存</summary>
          <p>平票无人出局。狼人全部出局则好人胜，狼人达到在场人数的一半则狼人胜。第十轮投票后仍未分胜负则平局。每次行动后自动保存到本机，只保留最近一局。</p>
        </details></div>`);
  }

  function mount() {
    const history = view.querySelector('.wolf-history');
    if (history) history.scrollTop = history.scrollHeight;
  }

  view.addEventListener('input', event => {
    const el = event.target;
    if (el.id === 'wolf-search') {
      search = el.value;
      view.querySelector('#wolf-choices').innerHTML = choices();
      view.querySelector('.page-content').scrollTop = 0;
    }
    if (el.id === 'wolf-ai') {
      useModel = el.checked;
      view.querySelector('.wolf-modes').disabled = !useModel || !online();
      view.querySelector('#wolf-disclosure').textContent = disclosure();
    }
    if (el.name === 'wolf-mode' && el.checked) mode = el.value;
    if (el.id === 'wolf-speech') draft = el.value;
    if (el.id === 'wolf-target') {
      number = el.value;
      view.querySelector('[data-wolf="next"]').disabled = game.phase === 'night' && !number;
    }
  });

  view.addEventListener('click', async event => {
    const el = event.target.closest('[data-wolf]');
    if (!el || busy || el.disabled) return;
    const { wolf, id } = el.dataset;
    if (wolf === 'invite') {
      if (invited.has(id)) invited.delete(id);
      else if (invited.size < 5) invited.add(id);
      repaint(false);
      return;
    }
    if (wolf === 'random') {
      const pool = cards().map(c => c.id);
      invited.clear();
      while (pool.length && invited.size < 5) invited.add(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
      search = '';
    } else if (wolf === 'new') {
      invited = new Set(game.players.map(p => p.cardId).filter(id => id && cardFor(id)));
      search = '';
      useModel = true;
      mode = game.mode ?? 'economy';
      choosing = true;
    } else if (wolf === 'resume') choosing = false;
    else {
      busy = true;
      repaint(false);
      try {
        game = wolf === 'start'
          ? await call('startWerewolf', [...invited], online() && useModel, game?.token ?? null, mode)
          : await call('playWerewolf', game.token, Number(number), draft);
        draft = number = '';
        choosing = false;
      } catch (error) { flash(error.message); }
      finally { busy = false; }
    }
    repaint(true);
  });
  return { load, mount, render: () => choosing ? lobby() : table() };
}
