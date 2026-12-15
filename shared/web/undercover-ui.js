function createUndercoverUI({ view, call, escape, flash, portrait, pageLayout, cards, profileFor, repaint }) {
  let game, lobby = true, busy = false, useModel = false;
  let invited = new Set(), query = '', speech = '', target = 0;
  const card = id => cards().find(c => c.id === id);
  const online = () => Boolean(profileFor() || [...invited].some(id => profileFor(card(id))));
  const button = (key, text, primary = false, disabled = false) =>
    `<button type="button" data-spy="${key}" ${primary ? 'class="primary"' : ''} ${busy || disabled ? 'disabled' : ''}>${text}</button>`;
  const rules = `<details><summary>玩法与保存</summary>
    <p>你是 1 号。五名平民拿到相同的词，一名卧底拿到近义或相关词。所有人都只知道自己的词。每轮各说一句线索，不能直接说出自己的词或重复发言。</p>
    <p>票数最高者出局。平票时由其他在场玩家在平票者中加投，仍平票或全员平票就抽签。投出卧底则平民胜，卧底留到最后三人则卧底胜。出局后可以继续观战。</p>
    <p>每一步自动保存在本机，返回应用广场后可继续。新局会替换上一局。</p></details>`;

  async function load() {
    if (busy) return;
    const saved = await call('loadUndercover');
    if (saved?.token !== game?.token) {
      lobby = !saved;
      speech = '';
      target = 0;
    }
    game = saved;
    invited = new Set([...invited].filter(card));
  }

  function header(subtitle) {
    return `<div><h1>谁是卧底</h1><p class="muted">${subtitle}</p></div>
      <div class="actions">${game ? button(lobby ? 'resume' : 'new', lobby ? '返回对局' : '重新组局') : ''}
      <button data-page="plaza">‹ 应用广场</button></div>`;
  }

  function choices() {
    const filter = query.trim().toLowerCase();
    const matches = cards().filter(c => [c.name, ...(c.tags || [])].some(s => s.toLowerCase().includes(filter)));
    return matches.map(c => {
      const selected = invited.has(c.id);
      return `<button type="button" class="wolf-card" data-spy="invite" data-id="${escape(c.id)}"
        aria-pressed="${selected}" ${busy || (!selected && invited.size >= 5) ? 'disabled' : ''}>
        ${portrait(c)}<span><strong>${escape(c.name)}</strong>
        <small>${escape(c.tags?.slice(0, 2).join(' · ') || c.description || '角色卡')}</small>
        <small>${escape(profileFor(c)?.name ?? '本地发言')}</small></span>
        <b aria-hidden="true">${selected ? '✓' : '＋'}</b></button>`;
    }).join('') || '<p class="muted">没有匹配的角色卡</p>';
  }

  function setup() {
    const available = online();
    const tools = `<div class="wolf-lobby">
      <div class="actions list-controls">
        ${cards().length ? `<input type="search" id="spy-search" placeholder="搜索角色名称或标签" aria-label="搜索角色名称或标签" value="${escape(query)}">
        ${button('random','随机邀请')}` : ''}
        ${button('start', game ? '开始新局' : '开始游戏', true)}
      </div>
      <div class="wolf-picks"><strong>已邀请 ${invited.size}/5</strong>
        ${[...invited].map(id => `<button data-spy="invite" data-id="${escape(id)}" title="取消邀请">${escape(card(id)?.name)} ×</button>`).join('')}
        ${!invited.size ? '<small>空位由系统角色补齐</small>' : ''}
      </div></div>`;
    return pageLayout(header('六人局 · 5 名平民 / 1 名卧底'), `
      <div class="wolf-body spy-body">
        <section class="wolf-banner">
          <div class="spy-intro"><div><h2>找出拿到不同词的人</h2>
            <p>每人一句线索，听完再投票。卧底留到最后三人就能获胜。</p></div>
            <div class="spy-deck" aria-hidden="true"><i>?</i><i>?</i><i>?</i></div>
          </div>
          <label class="check"><input id="spy-ai" type="checkbox" ${available && useModel ? 'checked' : ''} ${busy || !available ? 'disabled' : ''}>AI 发言与投票</label>
          <small>${available ? '开启后，每个角色每次发言或投票单独请求一次模型，格式错误最多追加一次修复。各自的模型会收到该角色的词语、部分设定、座位名单和公开记录。未指定模型时跟随全局配置，无法使用时由本机接替。'
            : '当前为离线模式。启用全局模型或邀请配置了模型的角色即可使用 AI。'}</small>
          ${game ? '<small>开始新局将替换上一局记录。</small>' : ''}
          ${rules}
        </section>
        ${cards().length ? '<div class="wolf-cards" id="spy-choices">' + choices() + '</div>'
          : '<p class="muted">可以直接开局，也可以先 <button data-action="role-new">创建角色卡</button> 或 <button data-action="role-import">导入角色卡</button></p>'}
      </div>`, { tools, headerClass: 'spy-header' });
  }

  function controls(me) {
    const { phase, winner, targets, runoff, players } = game;
    if (winner) {
      const spy = players.find(p => p.job === '卧底');
      const civilian = players.find(p => p.job === '平民');
      return `<h2>${winner}获胜 · 你${winner === me.job ? '赢了' : '落败了'}</h2>
        <div class="spy-word"><small>平民词</small><strong>${escape(civilian.word)}</strong>
        <small>卧底词</small><strong>${escape(spy.word)}</strong></div>
        <p>卧底是 ${spy.number} 号 · ${escape(spy.name)}</p>${button('new','再来一局',true)}`;
    }
    const speak = phase === 'speak';
    const hint = !me.alive ? '你已出局，可以继续观战。' : speak ? '轮到你了，用一句话描述这个词。'
      : !targets.length ? '你在平票名单中，本次由其他玩家加投。'
      : runoff.length ? '请在平票者中选择一人。' : '听完线索，点选座位或从下方选择投票对象。';
    const action = speak ? me.alive ? '发言并听取线索' : '听取线索' : targets.length ? '确认投票' : '查看投票';
    return `<div class="spy-word"><small>你的词语</small><strong>${escape(me.word)}</strong></div>
      <p>${hint}</p>
      ${speak && me.alive ? `<textarea id="spy-line" rows="3" maxlength="100" placeholder="别直接说出你的词…" aria-label="你的线索" ${busy ? 'disabled' : ''}>${escape(speech)}</textarea>` : ''}
      ${targets.length ? `<select id="spy-target" aria-label="投票对象" ${busy ? 'disabled' : ''}><option value="0">请选择投票对象</option>
        ${targets.map(n => `<option value="${n}" ${n === target ? 'selected' : ''}>${n} 号 · ${escape(players[n-1].name)}</option>`).join('')}</select>` : ''}
      ${button('next',busy ? (speak ? '正在收集线索…' : '正在统计选票…') : action,true,needsInput())}`;
  }

  function needsInput() {
    return game.phase === 'speak' ? game.players[0].alive && !speech.trim() : game.targets.length && !target;
  }

  function table() {
    const { players, log, phase, round, runoff, model } = game;
    const stage = phase === 'end' ? '揭晓' : phase === 'speak' ? '发言' : runoff.length ? '平票加投' : '投票';
    const seats = players.map(p => {
      const selectable = game.targets.includes(p.number);
      const tag = selectable ? 'button' : 'div';
      const attrs = selectable ? `type="button" data-spy="vote" data-seat="${p.number}" aria-pressed="${target === p.number}" ${busy ? 'disabled' : ''}` : '';
      return `<${tag} ${attrs} class="wolf-seat ${p.alive ? '' : 'out'}">
        ${portrait({name:p.name, cover:card(p.cardId)?.cover})}
        <span><strong>${p.number} 号 · ${escape(p.name)}</strong>
        <small>${p.job ? p.job + ' · ' + escape(p.word) : !p.alive ? '已出局' : runoff.includes(p.number) ? '平票候选' : '在场'}</small></span>
      </${tag}>`;
    }).join('');
    const lines = log.map(({round, speaker, text},i) =>
      `${round !== log[i-1]?.round ? '<h3>第 ' + round + ' 轮</h3>' : ''}
       <p class="${speaker ? 'spy-line' : 'spy-news'}"><strong>${speaker ? speaker + ' 号 · ' + escape(players[speaker-1].name) : '主持人'}</strong>${escape(text)}</p>`
    ).join('');
    return pageLayout(header(`第 ${round} 轮 · ${stage} · ${model ? 'AI 对局' : '离线对局'}`),
      `<div class="wolf-body spy-body"><div class="wolf-seats">${seats}</div>
        <div class="wolf-table">
          <section class="wolf-banner wolf-turn">${controls(players[0])}
            ${game.fallback ? '<small role="status">部分角色的模型不可用或回复不合规则，已由本机接替。</small>' : ''}
          </section>
          <section class="wolf-history" tabindex="0" aria-label="公开线索与投票">${lines || '<h3>公开线索</h3><p>你是 1 号，其他角色将在你发言后给出线索。</p>'}</section>
        </div>${rules}</div>`, {headerClass:'spy-header'});
  }

  function chooseVote(number) {
    target = number;
    view.querySelector('#spy-target').value = String(target);
    for (const seat of view.querySelectorAll('[data-spy="vote"]')) {
      seat.setAttribute('aria-pressed', String(Number(seat.dataset.seat) === target));
    }
    view.querySelector('[data-spy="next"]').disabled = busy || !target;
  }

  view.addEventListener('input', ({target: el}) => {
    if (el.id === 'spy-search') {
      query = el.value;
      view.querySelector('#spy-choices').innerHTML = choices();
      view.querySelector('.page-content').scrollTop = 0;
    }
    if (el.id === 'spy-ai') useModel = el.checked;
    if (el.id === 'spy-target') chooseVote(Number(el.value));
    if (el.id === 'spy-line') {
      speech = el.value;
      view.querySelector('[data-spy="next"]').disabled = busy || needsInput();
    }
  });

  view.addEventListener('click', async event => {
    const el = event.target.closest('[data-spy]');
    if (!el || busy || el.disabled) return;
    const {spy, id} = el.dataset;
    if (spy === 'vote') return chooseVote(Number(el.dataset.seat));
    if (spy === 'invite') {
      if (invited.has(id)) invited.delete(id);
      else if (invited.size < 5) invited.add(id);
      repaint(false);
      return;
    }
    if (spy === 'random') {
      const pool = cards().map(c => c.id);
      invited.clear();
      while (pool.length && invited.size < 5) invited.add(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
      query = '';
    } else if (spy === 'new') {
      invited = new Set(game.players.map(p => p.cardId).filter(id => id && card(id)));
      query = '';
      useModel = game.model;
      lobby = true;
    } else if (spy === 'resume') lobby = false;
    else {
      busy = true;
      repaint(false);
      try {
        game = spy === 'start'
          ? await call('startUndercover', [...invited], useModel && online(), game?.token ?? null)
          : await call('playUndercover', game.token, target, speech);
        lobby = false;
        speech = '';
        target = 0;
      } catch (error) { flash(error.message); }
      finally { busy = false; }
    }
    repaint(true);
  });

  function mount() {
    const history = view.querySelector('.wolf-history');
    if (history) {
      const headings = history.querySelectorAll('h3');
      const current = headings[headings.length - 1];
      if (current) history.scrollTop = game.phase === 'vote' && !game.runoff.length
        ? current.offsetTop - 12 : history.scrollHeight;
    }
  }
  return { load, mount, render: () => lobby ? setup() : table() };
}
