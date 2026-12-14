function openWheelTree(template, dialog, escape, save) {
  const width = 176;
  const height = 72;
  const gap = 82;
  let zoom = 1;
  let selected = 0;
  let drag;
  const history = [];
  let nodes = template.stages.map((stage, index) => ({
    name: stage.name,
    options: stage.options.length ? [...stage.options] : ['', ''],
    next: stage.next ? [...stage.next] : Array(stage.options.length || 2).fill(index + 1 < template.stages.length ? index + 1 : null),
    position: stage.position && { ...stage.position }
  }));

  const form = dialog(template.builtin ? '复制并编辑轮盘树' : '编辑轮盘树', `
    <div class="tree-toolbar">
      <input name="name" maxlength="80" required aria-label="轮盘组名称" placeholder="轮盘组名称" value="${escape(template.name)}">
      <button type="button" data-tree="undo" disabled>撤销</button>
      <button type="button" data-tree="arrange">自动排列</button>
      <button type="button" data-tree="locate">定位</button>
      <div class="tree-zoom">
        <button type="button" data-tree="out" aria-label="缩小">−</button>
        <output>100%</output>
        <button type="button" data-tree="in" aria-label="放大">＋</button>
      </div>
    </div>
    <div class="tree-workspace">
      <div class="tree-viewport" tabindex="0" aria-label="轮盘树，拖动节点移动，滚动查看分支">
        <div class="tree-area"><div class="tree-map"></div></div>
      </div>
      <aside class="tree-fields"></aside>
    </div>`, '保存轮盘', async () => {
      for (const [index, node] of nodes.entries()) {
        const options = node.options.map(value => value.trim());
        if (!node.name.trim() || options.includes('') || new Set(options).size !== options.length) {
          selectNode(index, true);
          throw new Error('请填写节点名称和每个选项，选项不能重复。');
        }
      }
      const stages = nodes.map((node, index) => {
        const stage = { name: node.name, options: node.options, position: node.position };
        const following = index + 1 < nodes.length ? index + 1 : null;
        if (!node.next.every(target => target === following)) stage.next = node.next;
        return stage;
      });
      await save({ name: form.elements.name.value, stages });
    });
  form.classList.add('tree-editor');
  const viewport = form.querySelector('.tree-viewport');
  const area = form.querySelector('.tree-area');
  const map = form.querySelector('.tree-map');
  const fields = form.querySelector('.tree-fields');
  const error = form.querySelector('.form-error');
  const modes = document.createElement('div');
  modes.className = 'tree-modes';
  modes.setAttribute('role', 'group');
  modes.setAttribute('aria-label', '画布模式');
  modes.innerHTML = `
    <button type="button" data-mode="select" aria-label="选择模式" title="选择模式：选中或移动节点" aria-pressed="true">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 3l16 10-7 1-4 7Z"/></svg>
    </button>
    <button type="button" data-mode="view" aria-label="查看模式" title="查看模式：拖动画布" aria-pressed="false">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M8 12V5.5a1.5 1.5 0 0 1 3 0V11m0-5.5v-2a1.5 1.5 0 0 1 3 0V11m0-5.5a1.5 1.5 0 0 1 3 0V12m0-4.5a1.5 1.5 0 0 1 3 0V15a7 7 0 0 1-7 7h-1c-2.3 0-4.1-1.2-5.5-3.2L3 13.5c-1.2-2 1-3.5 2.5-2L8 14v-2"/>
      </svg>
    </button>`;
  form.querySelector('h2').after(modes);
  modes.addEventListener('click', event => {
    const button = event.target.closest('[data-mode]');
    if (!button) return;
    drag = null;
    for (const mode of modes.children) mode.setAttribute('aria-pressed', String(mode === button));
    const viewing = button.dataset.mode === 'view';
    map.inert = viewing;
    viewport.classList.toggle('tree-viewing', viewing);
    viewport.setAttribute('aria-label', viewing ? '轮盘树，拖动画布查看分支' : '轮盘树，拖动节点移动，滚动查看分支');
  });
  const title = index => nodes[index].name.trim() || '未命名轮盘';

  function remember() {
    history.push({ selected, nodes: structuredClone(nodes) });
    if (history.length > 30) history.shift();
    form.querySelector('[data-tree="undo"]').disabled = false;
    error.textContent = '';
  }

  function arrange() {
    const depth = nodes.map(() => 0);
    const incoming = nodes.map(() => 0);
    for (const node of nodes) {
      for (const target of node.next) if (target !== null) incoming[target]++;
    }
    const queue = nodes.map((node, index) => index).filter(index => !incoming[index]);
    for (const index of queue) {
      for (const target of nodes[index].next) {
        if (target === null) continue;
        depth[target] = Math.max(depth[target], depth[index] + 1);
        if (--incoming[target] === 0) queue.push(target);
      }
    }
    const columns = [];
    for (const index of queue) (columns[depth[index]] ??= []).push(index);
    const rows = Math.max(...columns.map(column => column.length));
    columns.forEach((column, level) => column.forEach((index, row) => {
      nodes[index].position = {
        left: 32 + level * (width + gap),
        top: 32 + (row + (rows - column.length) / 2) * (height + 24)
      };
    }));
  }

  function reachable(start) {
    const result = new Set([start]);
    for (const index of result) {
      for (const target of nodes[index].next) if (target !== null) result.add(target);
    }
    return result;
  }

  function drawLinks() {
    const mapWidth = Math.max(...nodes.map(node => node.position.left)) + width + 80;
    const mapHeight = Math.max(...nodes.map(node => node.position.top)) + height + 80;
    area.style.width = Math.ceil(mapWidth * zoom) + 'px';
    area.style.height = Math.ceil(mapHeight * zoom) + 'px';
    map.style.width = mapWidth + 'px';
    map.style.height = mapHeight + 'px';
    map.style.transform = 'scale(' + zoom + ')';
    const paths = [];
    const focused = [];
    nodes.forEach((node, index) => {
      const edges = new Map();
      node.next.forEach((target, option) => {
        if (target === null) return;
        if (!edges.has(target)) edges.set(target, []);
        edges.get(target).push(node.options[option]);
      });
      for (const [target, options] of edges) {
        const start = node.position;
        const end = nodes[target].position;
        const active = selected === index || selected === target;
        const forward = start.left <= end.left;
        const from = start.left + (forward ? width : 0);
        const to = end.left + (forward ? 0 : width);
        const bend = Math.max(36, Math.abs(to - from) / 2) * (forward ? 1 : -1);
        const startY = start.top + height / 2;
        const endY = end.top + height / 2;
        const curve = `M${from} ${startY} C${from + bend} ${startY},${to - bend} ${endY},${to} ${endY}`;
        const line = `<path d="${curve}"><title>${escape(options.join('、'))}</title></path>`;
        (active ? focused : paths).push(line);
      }
    });
    map.querySelector('svg').innerHTML = `<g>${paths.join('')}</g><g class="tree-highlight">${focused.join('')}</g>`;
  }

  function drawMap() {
    const connected = reachable(0);
    map.innerHTML = '<svg width="100%" height="100%" aria-hidden="true"></svg>' + nodes.map((node, index) => {
      const { left, top } = node.position;
      const targets = new Set(node.next.filter(target => target !== null));
      const state = !connected.has(index) ? '未连接' : index === 0 ? '起点' : targets.size ? targets.size + ' 个去向' : '终点';
      return `<button type="button" data-node="${index}" class="tree-node" aria-pressed="${index === selected}"
        style="left:${left}px;top:${top}px;width:${width}px;height:${height}px" title="${escape(title(index))}">
        <strong>${escape(title(index))}</strong><small>${state} · ${node.options.length} 个选项</small>
      </button>`;
    }).join('');
    drawLinks();
  }

  function locate() {
    const point = nodes[selected].position;
    viewport.scrollLeft = (point.left + width / 2) * zoom - viewport.clientWidth / 2;
    viewport.scrollTop = (point.top + height / 2) * zoom - viewport.clientHeight / 2;
  }

  function showFields() {
    const node = nodes[selected];
    const forbidden = new Set();
    nodes.forEach((item, index) => {
      if (reachable(index).has(selected)) forbidden.add(index);
    });
    const limit = nodes.length >= 120 ? 'disabled' : '';
    fields.innerHTML = `
      <div class="tree-row"><strong>${selected === 0 ? '起始轮盘' : '当前轮盘'}</strong>
        <button type="button" data-tree="before" ${limit}>向前插入</button>
      </div>
      <label>节点名称<input data-label maxlength="60" value="${escape(node.name)}" placeholder="填写轮盘名"></label>
      <div class="tree-row"><strong>选项与去向</strong>
        <button type="button" data-tree="add" ${node.options.length >= 48 ? 'disabled' : ''}>＋ 选项</button>
      </div>
      ${node.options.map((option, position) => {
        const target = node.next[position];
        return `<div class="tree-option" data-slot="${position}">
          <div class="tree-row">
            <input maxlength="60" data-choice aria-label="选项 ${position + 1}" placeholder="选项名称" value="${escape(option)}">
            <button class="danger" type="button" data-tree="remove-option" aria-label="删除选项" ${node.options.length <= 2 ? 'disabled' : ''}>×</button>
          </div>
          <div class="tree-row">
            <select aria-label="下一轮">
              <option value="">结束模拟</option>
              ${nodes.map((item, index) => forbidden.has(index) ? '' :
                `<option value="${index}" ${target === index ? 'selected' : ''}>${index + 1} · ${escape(title(index))}</option>`).join('')}
            </select>
            <button type="button" data-tree="go" ${target === null ? 'disabled' : ''} aria-label="定位下一轮">↗</button>
            <button type="button" data-tree="insert" ${limit}>${target === null ? '新建' : '插入'}</button>
          </div>
        </div>`;
      }).join('')}
      <button type="button" class="danger" data-tree="delete" ${nodes.length === 1 ? 'disabled' : ''}>删除此节点</button>`;
  }

  function selectNode(index, center = false) {
    selected = index;
    drawMap();
    showFields();
    fields.scrollTop = 0;
    if (center) locate();
  }

  function insert(position) {
    const before = position === undefined;
    const target = before ? selected : nodes[selected].next[position];
    const index = nodes.length;
    const anchor = nodes[selected].position;
    let left = anchor.left + (before ? -1 : 1) * (width + gap);
    if (left < 0) {
      for (const node of nodes) node.position.left += width + gap;
      left += width + gap;
    }
    let top = anchor.top;
    while (nodes.some(node => Math.abs(node.position.left - left) < width + 16 &&
      Math.abs(node.position.top - top) < height + 16)) top += height + 24;
    const added = { name: '', options: ['', ''], next: [target, target], position: { left, top } };
    if (before && selected === 0) {
      for (const node of nodes) node.next = node.next.map(link => link === null ? null : link + 1);
      added.next = [1, 1];
      nodes.unshift(added);
    } else {
      if (before) {
        for (const node of nodes) node.next = node.next.map(link => link === selected ? index : link);
      } else {
        nodes[selected].next[position] = index;
      }
      nodes.push(added);
      selected = index;
    }
    selectNode(selected, true);
    fields.querySelector('[data-label]').focus();
  }

  function removeNode() {
    const targets = new Set(nodes[selected].next);
    const successor = targets.size === 1 ? nodes[selected].next[0] : null;
    if (selected === 0 && successor === null) {
      error.textContent = '删除起点前，请先将它的选项指向同一个后续节点。';
      return;
    }
    const removed = selected;
    const order = nodes.map((node, index) => index).filter(index => index !== removed);
    if (removed === 0) order.unshift(...order.splice(order.indexOf(successor), 1));
    nodes = order.map(index => nodes[index]);
    for (const node of nodes) {
      node.next = node.next.map(target => {
        const link = target === removed ? successor : target;
        return link === null ? null : order.indexOf(link);
      });
    }
    selected = successor === null ? 0 : order.indexOf(successor);
    selectNode(selected, true);
  }

  fields.addEventListener('focusout', event => { delete event.target.dataset.editing; });
  fields.addEventListener('input', event => {
    const field = event.target;
    if (field.matches('input') && !field.dataset.editing) {
      remember();
      field.dataset.editing = 'true';
    }
    if (field.matches('[data-label]')) {
      nodes[selected].name = field.value;
      const button = map.querySelector('[aria-pressed="true"]');
      button.title = title(selected);
      button.querySelector('strong').textContent = title(selected);
    }
    if (field.matches('[data-choice]')) {
      nodes[selected].options[field.closest('[data-slot]').dataset.slot] = field.value;
    }
  });
  fields.addEventListener('change', event => {
    const field = event.target;
    if (!field.matches('select')) return;
    remember();
    nodes[selected].next[field.closest('[data-slot]').dataset.slot] = field.value === '' ? null : Number(field.value);
    drawMap();
    showFields();
  });

  form.addEventListener('click', event => {
    const button = event.target.closest('[data-tree]');
    if (!button || button.disabled) return;
    const action = button.dataset.tree;
    const slot = button.closest('[data-slot]')?.dataset.slot;
    const node = nodes[selected];
    if (action === 'go') return selectNode(node.next[slot], true);
    if (action === 'locate') return locate();
    if (action === 'in' || action === 'out') {
      zoom = Math.max(0.35, Math.min(1.75, zoom + (action === 'in' ? 0.15 : -0.15)));
      form.querySelector('output').textContent = Math.round(zoom * 100) + '%';
      drawLinks();
      return locate();
    }
    if (action === 'undo') {
      const previous = history.pop();
      if (!previous) return;
      nodes = previous.nodes;
      selected = previous.selected;
      button.disabled = !history.length;
      error.textContent = '';
      return selectNode(selected, true);
    }
    remember();
    if (action === 'before') return insert();
    if (action === 'insert') return insert(Number(slot));
    if (action === 'delete') return removeNode();
    if (action === 'arrange') {
      arrange();
      drawMap();
      return locate();
    }
    if (action === 'add') {
      node.options.push('');
      node.next.push(null);
    } else if (action === 'remove-option') {
      node.options.splice(slot, 1);
      node.next.splice(slot, 1);
    }
    drawMap();
    showFields();
    if (action === 'add') fields.querySelectorAll('[data-choice]')[node.options.length - 1].focus();
  });

  viewport.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || drag) return;
    if (map.inert) {
      const bounds = viewport.getBoundingClientRect();
      if (event.clientX >= bounds.left + viewport.clientWidth || event.clientY >= bounds.top + viewport.clientHeight) return;
      drag = { pointer: event.pointerId, startX: event.clientX, startY: event.clientY,
        left: viewport.scrollLeft, top: viewport.scrollTop };
      viewport.setPointerCapture(event.pointerId);
      return;
    }
    const button = event.target.closest('[data-node]');
    if (!button) return;
    const index = Number(button.dataset.node);
    drag = { button, index, pointer: event.pointerId, startX: event.clientX, startY: event.clientY,
      ...nodes[index].position, moved: false };
    button.setPointerCapture(event.pointerId);
  });
  viewport.addEventListener('pointermove', event => {
    if (!drag || drag.pointer !== event.pointerId) return;
    const horizontal = event.clientX - drag.startX;
    const vertical = event.clientY - drag.startY;
    if (map.inert) {
      viewport.scrollLeft = drag.left - horizontal;
      viewport.scrollTop = drag.top - vertical;
      return;
    }
    if (!drag.moved) {
      if (Math.hypot(horizontal, vertical) < 5) return;
      remember();
      drag.moved = true;
    }
    const left = Math.min(40000, Math.max(0, Math.round(drag.left + horizontal / zoom)));
    const top = Math.min(40000, Math.max(0, Math.round(drag.top + vertical / zoom)));
    nodes[drag.index].position = { left, top };
    drag.button.style.left = left + 'px';
    drag.button.style.top = top + 'px';
    drawLinks();
  });
  function endDrag(event) {
    if (!drag || event.pointerId !== drag.pointer) return;
    const index = drag.index;
    drag = null;
    if (event.type !== 'pointercancel' && index !== undefined && selected !== index) selectNode(index);
  }
  viewport.addEventListener('pointerup', endDrag);
  viewport.addEventListener('pointercancel', endDrag);
  viewport.addEventListener('lostpointercapture', endDrag);
  map.addEventListener('click', event => {
    const button = event.target.closest('[data-node]');
    if (button && event.detail === 0) selectNode(Number(button.dataset.node));
  });

  if (nodes.some(node => !node.position)) arrange();
  selectNode(0);
  const observer = new ResizeObserver(locate);
  observer.observe(viewport);
  form.closest('dialog').addEventListener('close', () => observer.disconnect(), { once: true });
}
