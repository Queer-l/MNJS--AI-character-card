// 书签仅记录当前设备的消息/段落编号和相对偏移，不保存正文。
window.mnjsReading = (() => {
  const cache = new Map();
  const pageSize = 80;
  const key = (kind, id) => 'mnjs-reading-' + kind + '-' + id;
  function read(name) {
    if (!cache.has(name)) {
      try { cache.set(name, JSON.parse(localStorage.getItem(name))); } catch {}
    }
    return cache.get(name);
  }
  function save(name, mark) {
    cache.set(name, mark);
    try {
      if (mark) localStorage.setItem(name, JSON.stringify(mark));
      else localStorage.removeItem(name);
    } catch {}
  }

  function following(box) {
    return !box.hasMore && box.scrollHeight - box.clientHeight - box.scrollTop < 48;
  }

  function locate(box) {
    if (box.id === 'messages' && following(box)) return null;
    const top = box.getBoundingClientRect().top;
    const nodes = box.querySelectorAll('[data-anchor]');
    let lo = 0, hi = nodes.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (nodes[mid].getBoundingClientRect().bottom <= top) lo = mid + 1;
      else hi = mid;
    }
    const anchor = nodes[Math.min(lo, nodes.length - 1)];
    const rect = anchor?.getBoundingClientRect();
    return {
      index: anchor ? Number(anchor.dataset.anchor) : null,
      offset: rect ? top - rect.top : 0, height: rect?.height,
      scroll: box.scrollTop, chapter: box.chapter, unread: box.unread
    };
  }

  function restore(box, mark) {
    if (!mark) {
      box.scrollTop = box.id === 'messages' ? box.scrollHeight : 0;
      return;
    }
    const anchor = Number.isInteger(mark.index) && box.querySelector('[data-anchor="' + mark.index + '"]');
    if (!anchor || mark.scroll === 0 && box.id !== 'messages') {
      box.scrollTop = mark.scroll || 0;
      return;
    }
    const rect = anchor.getBoundingClientRect();
    const offset = mark.offset > 0 && mark.height ? mark.offset * rect.height / mark.height : mark.offset;
    box.scrollTop += rect.top - box.getBoundingClientRect().top + offset;
  }

  function remember(box) {
    if (!box?.readingKey || !box.isConnected) return;
    clearTimeout(box.saveTimer);
    save(box.readingKey, locate(box));
  }

  function attach(box, name) {
    box.readingKey = name;
    box.addEventListener('scroll', () => {
      clearTimeout(box.saveTimer);
      box.saveTimer = setTimeout(() => remember(box), 180);
    }, { passive: true });
  }

  function chapter(box, id, index) {
    const name = key('novel', id);
    const mark = read(name);
    box.chapter = index;
    attach(box, name);
    restore(box, mark?.chapter === index ? mark : null);
  }

  // 在两侧逐页装入历史。反向翻页时释放远端节点，保留屏幕内原有节点。
  function chat(box, session, renderMessage, renderPending) {
    const name = key('chat', session.id);
    const mark = read(name);
    attach(box, name);
    const jump = box.parentElement.querySelector('.jump-latest');
    let count = session.messages.length;
    let end = mark && Number.isInteger(mark.index) && mark.index < count - pageSize
      ? Math.min(count, Math.max(pageSize, mark.index + pageSize / 2)) : count;
    let start = Math.max(0, end - pageSize);
    box.unread = !!mark?.unread;
    function indicator() {
      jump.hidden = following(box);
      if (jump.hidden) box.unread = false;
      jump.textContent = box.unread ? '↓ 有新回复' : '↓ 最新消息';
    }

    function paint(position, changedFrom = Infinity) {
      box.hasMore = end < count;
      const first = start === 0 && session.character?.greeting ? -1 : start;
      for (const child of Array.from(box.children)) {
        const index = Number(child.dataset.anchor);
        if (!Number.isInteger(index) || index < first || index >= end || index >= changedFrom) child.remove();
      }
      const left = box.firstElementChild ? Number(box.firstElementChild.dataset.anchor) : end;
      const right = box.lastElementChild ? Number(box.lastElementChild.dataset.anchor) + 1 : end;
      let before = '', after = '';
      for (let i = first; i < left; i++) before += renderMessage(i);
      for (let i = right; i < end; i++) after += renderMessage(i);
      box.insertAdjacentHTML('afterbegin', before);
      box.insertAdjacentHTML('beforeend', after);
      if (start) box.insertAdjacentHTML('afterbegin', '<button class="history-page" data-older>加载更早的消息</button>');
      if (end < count) box.insertAdjacentHTML('beforeend', '<button class="history-page" data-newer>加载后续消息</button>');
      else box.insertAdjacentHTML('beforeend', renderPending());
      restore(box, position);
      indicator();
    }

    function more(older) {
      const position = locate(box);
      if (older && start) {
        start = Math.max(0, start - pageSize);
        end = Math.min(end, start + pageSize * 2);
      } else if (!older && end < count) {
        end = Math.min(count, end + pageSize);
        start = Math.max(start, end - pageSize * 2);
      } else return;
      paint(position);
    }

    box.addEventListener('click', event => {
      if (event.target.matches('[data-older]')) more(true);
      if (event.target.matches('[data-newer]')) more(false);
    });
    box.addEventListener('scroll', () => {
      indicator();
      if (box.scrollTop < 80 && start) more(true);
      else if (box.hasMore && box.scrollHeight - box.scrollTop - box.clientHeight < 80) more(false);
    }, { passive: true });
    jump.onclick = () => {
      end = count;
      start = Math.max(0, end - pageSize);
      paint(null);
      remember(box);
    };
    box.updateTail = (next, position, committed) => {
      const previousCount = count;
      count = next.messages.length;
      if (end === previousCount) end = count;
      if (position && committed) box.unread = true;
      if (!position) start = Math.max(0, count - pageSize);
      else if (end - start > pageSize * 2) {
        if (position.index >= end - pageSize) start = end - pageSize * 2;
        else end = start + pageSize * 2;
      }
      paint(position, committed ? count - 2 : Infinity);
      remember(box);
    };
    paint(mark);
  }

  const flush = () => remember(document.querySelector('#messages, .chapter-content'));
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  return { chat, chapter, remember, flush, following, locate, restore,
    forget: (kind, id) => save(key(kind, id), null),
    unread(id) {
      const name = key('chat', id);
      const mark = read(name);
      if (mark) save(name, { ...mark, unread: true });
    }
  };
})();
