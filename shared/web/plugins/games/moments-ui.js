function createMomentsUI({ call, escape, portrait, cards, profileFor, pageLayout, repaint, view }) {
  const pageSize = 5;
  let batch, offset = 0, busy = false, error = '', version = 0;
  const role = id => cards().find(card => card.id === id);

  function invalidate() {
    version++;
    batch = undefined;
    offset = 0;
    busy = false;
    error = '';
  }

  function expired() {
    return batch && (new Date(batch.date + 'T12:00').toDateString() !== new Date().toDateString() ||
      !batch.roleIds.every(role));
  }

  async function next() {
    if (busy) return;
    if (expired()) invalidate();
    if (batch && offset + pageSize < batch.posts.length) {
      offset += pageSize;
      repaint(true);
      return;
    }
    if (!cards().length || !profileFor()) {
      repaint(true);
      return;
    }
    const request = ++version;
    busy = true;
    error = '';
    repaint(true);
    try {
      const result = await call('generateMoments');
      if (version !== request) return;
      batch = result;
      offset = 0;
      if (expired()) {
        batch = undefined;
        error = '日期或角色卡已变化，请重新生成。';
      }
    } catch (cause) {
      if (version === request) error = cause.message;
    } finally {
      if (version === request) {
        busy = false;
        repaint(true);
      }
    }
  }

  function load() {
    if (expired()) invalidate();
    if (!batch && !busy && !error) void next();
  }

  function cover() {
    const ids = batch?.roleIds ?? [];
    const end = offset + pageSize;
    const count = batch?.posts.length ?? 20;
    const hint = busy ? '正在生成 20 条今日动态…'
      : !batch ? '每轮随机选取最多 5 张角色卡'
      : end === count ? '本轮已看完，下次刷新将由 AI 生成 20 条新动态'
      : '刷新查看下 5 条，无需调用 AI';
    return `<div class="moments-cover">
      <div><h1>次元朋友圈</h1>看看大家今天在做什么</div>
      <div class="moments-info">
        ${batch ? `<div class="moments-friends">${ids.map(id => portrait(role(id))).join('')}
          <span>本轮 ${ids.length} 位好友</span></div>
          <div class="moments-row">第 ${offset / pageSize + 1} / ${count / pageSize} 组
            <span>第 ${offset + 1}–${end} 条，共 ${count} 条</span></div>` : ''}
        <div class="moments-progress" aria-hidden="true">${Array.from({ length: count / pageSize }, (_, i) =>
          `<i class="${batch && i * pageSize <= offset ? 'seen' : ''}"></i>`).join('')}</div>
        <div class="moments-hint">${hint}</div>
      </div>
    </div>`;
  }

  function post({ characterId, time, content }) {
    const card = role(characterId);
    return `<article>${portrait(card)}
      <div><div class="moments-row"><strong>${escape(card?.name || '已删除角色')}</strong>
        <time>${escape(time)}</time></div><p>${escape(content)}</p></div>
    </article>`;
  }

  function render() {
    const date = new Date().toLocaleDateString('zh-CN', {
      year: 'numeric', month: 'long', day: 'numeric', weekday: 'long'
    });
    const needsModel = !batch || offset + pageSize === batch.posts.length;
    const missing = !cards().length ? 'cards' : needsModel && !profileFor() ? 'model' : '';
    const help = missing === 'cards' ? '请先在应用广场创建或导入角色卡。'
      : missing ? '请先在设置中启用全局模型。' : '';
    const label = busy ? '生成中…' : error ? '重试' : '刷新';
    const button = missing
      ? `<button data-page="${missing === 'cards' ? 'plaza' : 'mine'}">${missing === 'cards' ? '应用广场' : '去设置'}</button>`
      : `<button class="primary" type="button" data-moments-refresh ${busy ? 'disabled' : ''}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
            stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 4v6h-6M3 20v-6h6M3.5 9A9 9 0 0 1 21 10M20.5 15A9 9 0 0 1 3 14"/></svg>
          ${label}</button>`;
    return pageLayout(`<button data-page="plaza">‹ 应用广场</button><time class="muted">${date}</time>`,
      `<div class="moments">${cover()}
        <section class="moments-feed" aria-busy="${busy}">
          <div class="moments-row"><h2>今日动态</h2>${button}</div>
          ${help || error ? `<p role="alert">${escape(help || error)}</p>` : ''}
          ${busy ? '<p role="status">正在用全局模型为好友生成动态，请稍候…</p>' : ''}
          ${batch ? batch.posts.slice(offset, offset + pageSize).map(post).join('') : ''}
        </section>
      </div>`, { headerClass: 'moments-header' });
  }

  function mount() {
    view.querySelector('[data-moments-refresh]')?.addEventListener('click', next);
  }
  return { load, render, mount, invalidate };
}
