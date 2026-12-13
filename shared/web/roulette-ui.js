function createRouletteUI({ view, call, escape, flash, openDialog, editor, canGenerate, repaint, refresh, hasBook, openShelf }) {
  let library;
  let simulation;
  let busy = false;
  let draftNote = '';
  let picked = '';
  let recordQuery = '';
  let characterName = '';
  const colors = ['#4338ca', '#8a2872', '#ad3e2f', '#956014', '#226650', '#186080', '#5544a1', '#86385b'];
  const stamp = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short' });
  const confirmed = () => simulation?.rounds.filter(round => round.result).length ?? 0;
  const stage = () => (simulation ? simulation.template.stages[confirmed()] : library?.template.stages[0]);
  const currentRound = () => simulation?.rounds[confirmed()];
  const control = (action, label, extra = '') => '<button type="button" data-wheel-action="' + action + '" ' + extra + '>' + label + '</button>';

  async function load() {
    if (!library) library = await call('loadRoulette');
  }

  function useSimulation(value) {
    simulation = value;
    picked = value.rounds[confirmed()]?.attempts.at(-1) ?? '';
    draftNote = '';
  }

  function recordList() {
    const query = recordQuery.trim().toLowerCase();
    const records = library.simulations.filter(item =>
      [item.name, item.templateName].some(name => name.toLowerCase().includes(query)));
    if (!records.length) return '<p class="muted" role="status">' +
      (query ? '没有匹配的模拟存档。' : '开始模拟后，存档会显示在这里。') + '</p>';
    return records.map(item => {
      const id = ' data-id="' + escape(item.id) + '"';
      return '<div class="wheel-record-row">' +
        control('open', '<strong>' + escape(item.name) + '</strong><small>' + escape(item.templateName) + ' · ' +
          escape(stamp.format(item.createdAt)) + ' · ' + (item.finished ? '已结束' : '进行中') +
          ' · ' + item.completed + '/' + item.total + '</small>', 'class="wheel-record"' + id) +
        control('delete-record', '删除', 'class="danger" aria-label="删除存档 ' + escape(item.name) + '"' + id) + '</div>';
    }).join('');
  }

  function libraryPage() {
    const { template, choices } = library;
    const group = (label, builtin) => '<optgroup label="' + label + '">' + choices.filter(item => item.builtin === builtin)
      .map(item => '<option value="' + escape(item.id) + '"' + (template.id === item.id ? ' selected' : '') +
        '>' + escape(item.name) + '</option>').join('') + '</optgroup>';
    return '<div class="wheel-layout">' +
      '<section class="wheel-panel"><div class="wheel-visual"><canvas width="720" height="720" aria-label="轮盘预览"></canvas><span class="wheel-pointer" aria-hidden="true"></span></div>' +
      '<p class="muted">' + escape(stage().name) + ' · ' + stage().options.length + ' 个选项</p></section>' +
      '<section class="wheel-panel wheel-stack"><label>选择轮盘<select id="wheel-template">' + group('内置模板', true) +
      (choices.some(item => !item.builtin) ? group('自创轮盘', false) : '') + '</select><small class="muted">' +
      template.stages.length + ' 个轮盘</small></label>' +
      '<div class="actions">' + control('edit', template.builtin ? '复制并编辑' : '编辑轮盘') + control('new-template', '新建自创轮盘') +
      (template.builtin ? '' : control('delete-template', '删除轮盘', 'class="danger"')) +
      control('import', '导入 PNG') + control('export', '导出 PNG') + '</div>' +
      '<form class="wheel-stack" data-wheel-form="start"><label>转生角色名称<input id="wheel-character" name="name" maxlength="80" required placeholder="输入主角名称" value="' +
      escape(characterName) + '"></label><div><button class="primary" type="submit">开始模拟</button></div></form>' +
      '<section class="wheel-stack"><h2>模拟存档</h2><input type="search" id="wheel-record-search" aria-label="搜索角色名或轮盘名" placeholder="搜索角色名或轮盘名" value="' +
      escape(recordQuery) + '"><div class="wheel-stack" id="wheel-record-results">' + recordList() + '</div></section></section></div>';
  }

  function roundPage() {
    const current = stage();
    if (!current) return '';
    const attempts = currentRound()?.attempts ?? [];
    return '<div class="wheel-layout"><section class="wheel-panel"><div class="wheel-visual"><canvas width="720" height="720" aria-label="当前轮盘"></canvas><span class="wheel-pointer" aria-hidden="true"></span></div>' +
      '<p class="wheel-result" role="status">' + (attempts.length ? '抽中：' + escape(attempts.at(-1)) : '转动轮盘抽取结果') + '</p></section>' +
      '<section class="wheel-panel wheel-stack"><div><h2>' + escape(current.name) + '</h2><p class="muted">第 ' +
      (confirmed() + 1) + ' / ' + simulation.template.stages.length + ' 轮</p></div>' +
      '<form class="wheel-stack" data-wheel-form="round"><div class="actions">' + control('spin', attempts.length ? '重抽' : '转动轮盘', 'class="primary"') + '</div>' +
      '<label>自选结果<select name="result" required><option value="">选择结果</option>' +
      current.options.map(option => '<option value="' + escape(option) + '"' + (option === picked ? ' selected' : '') + '>' + escape(option) + '</option>').join('') +
      '</select></label><label>情节备注（可选）<textarea name="note" rows="3" maxlength="1500">' + escape(draftNote) + '</textarea></label>' +
      '<div class="actions"><button class="primary" type="submit">确认结果</button>' +
      (confirmed() && !attempts.length ? control('finish', '提前结束模拟') : '') + '</div></form>' +
      (attempts.length ? '<details><summary>本轮抽取记录（' + attempts.length + ' 次）</summary><p class="muted">' +
       escape(attempts.join(' → ')) + '</p></details>' : '') + '</section></div>';
  }

  function storyPage() {
    const finished = simulation.finished;
    const rounds = simulation.rounds.filter(round => round.result);
    if (!rounds.length) return '';
    return '<section class="wheel-panel wheel-stack"><div class="wheel-heading"><h2>' + (finished ? '故事线与章节大纲' : '已确认的故事线') +
      '</h2>' + (finished ? control('book', hasBook(simulation.bookId) ? '查看书架' : '新建书') : '') + '</div>' +
      '<ol class="wheel-story">' + rounds.map((round, index) => {
        const label = simulation.template.stages[index].name;
        return '<li><div class="wheel-heading"><div><h3>' + (index + 1) + '. ' + escape(label) + '</h3><p>' +
          escape(round.result) + '</p></div>' +
          (finished ? control('expand', round.chapter ? '重新扩写' : 'AI 扩写', 'data-index="' + index + '"' +
            (!canGenerate() ? ' disabled title="请先启用模型"' : '')) : '') + '</div>' +
          (round.note ? '<p class="muted wheel-notes">' + escape(round.note) + '</p>' : '') +
          (round.attempts.length ? '<details><summary>抽取记录（' + round.attempts.length + ' 次）</summary><p class="muted">' +
            escape(round.attempts.join(' → ')) + '</p></details>' : '') +
          (round.chapter ? '<details><summary>' + escape(round.chapter.title) + '</summary><p class="wheel-notes">' + escape(round.chapter.text) + '</p></details>' : '') + '</li>';
      }).join('') + '</ol></section>';
  }

  function render() {
    return '<header class="page-header wheel-header"><div class="actions">' +
      (simulation
        ? control('library', '‹ 返回模拟存档') +
          control('delete-record', '删除存档', 'class="danger" data-id="' + escape(simulation.id) + '"')
        : '<button type="button" data-page="plaza">‹ 返回应用广场</button>') +
      '</div><div><h1>随机转生</h1>' + (simulation ? '<p class="muted">' + escape(simulation.name) + ' · ' +
      escape(simulation.template.name) + ' · ' + (simulation.finished ? '已结束' : '已自动保存') + '</p>' : '') +
      '</div></header><div class="roulette-content">' +
      (!library ? '<p class="muted">正在加载轮盘…</p>' : simulation ? (simulation.finished ? '' : roundPage()) + storyPage() : libraryPage()) + '</div>';
  }

  function draw(canvas, wheel) {
    const ctx = canvas.getContext('2d');
    const radius = canvas.width / 2;
    const step = 2 * Math.PI / wheel.options.length;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(radius, radius);
    wheel.options.forEach((label, index) => {
      const center = -Math.PI / 2 + step * index;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, radius - 9, center - step / 2, center + step / 2);
      ctx.closePath();
      ctx.fillStyle = colors[index % colors.length];
      ctx.fill();
      ctx.strokeStyle = '#ffffff72';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.save();
      const upsideDown = Math.cos(center) < -0.01;
      ctx.rotate(center);
      ctx.translate(radius * 0.72, 0);
      if (upsideDown) ctx.rotate(Math.PI);
      ctx.fillStyle = '#fff';
      const fontSize = Math.max(13, Math.min(30, 420 / wheel.options.length));
      ctx.font = '700 ' + fontSize + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const chars = Array.from(label);
      ctx.fillText(chars.length > 15 ? chars.slice(0, 14).join('') + '…' : label, 0, 0, radius * 0.46);
      ctx.restore();
    });
    ctx.beginPath();
    ctx.arc(0, 0, radius - 7, 0, 2 * Math.PI);
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#f2e5c6';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.115, 0, 2 * Math.PI);
    ctx.fillStyle = '#f2e5c6';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.071, 0, 2 * Math.PI);
    ctx.fillStyle = '#25233a';
    ctx.fill();
    ctx.restore();
  }

  function rotation(wheel, result) {
    return (360 - 360 * wheel.options.indexOf(result) / wheel.options.length) % 360;
  }

  function mount() {
    const canvas = view.querySelector('.wheel-visual canvas');
    if (!canvas || !stage()) return;
    draw(canvas, stage());
    const last = currentRound()?.attempts.at(-1);
    if (last) canvas.style.transform = 'rotate(' + rotation(stage(), last) + 'deg)';
  }

  function dialog(title, body, submitLabel, submit) {
    openDialog('<form class="wheel-dialog"><h2>' + title + '</h2>' + body +
      '<div class="form-error" role="alert"></div><footer><button type="button" data-action="dialog-close">取消</button><button class="primary" type="submit">' +
      submitLabel + '</button></footer></form>');
    const form = editor.querySelector('form');
    form.addEventListener('submit', async event => {
      event.preventDefault();
      event.stopPropagation();
      const button = form.querySelector('button[type="submit"]');
      if (button.disabled) return;
      button.disabled = true;
      form.querySelector('.form-error').textContent = '';
      try {
        await submit(form);
        if (editor.contains(form)) editor.close();
      } catch (error) {
        form.querySelector('.form-error').textContent = error.message;
      } finally {
        button.disabled = false;
      }
    });
    return form;
  }

  function editTemplate(template) {
    const form = dialog('编辑轮盘组', '<label>轮盘组名称<input name="name" required maxlength="80" value="' + escape(template.name) +
      '"></label><div class="wheel-stage-editor"></div><button type="button" data-edit-wheel="add">添加轮盘</button>', '保存轮盘', async () => {
      await call('saveRouletteTemplate', { name: form.elements.name.value, stages: readStages() }, template.builtin ? null : template.id ?? null);
      library = await call('loadRoulette');
      repaint();
    });
    const container = form.querySelector('.wheel-stage-editor');
    const readStages = () => Array.from(container.querySelectorAll('fieldset'), row => ({
      name: row.querySelector('input').value, options: row.querySelector('textarea').value.split(/\r?\n/)
    }));
    function renderStages(stages) {
      container.innerHTML = stages.map((item, index) =>
        '<fieldset><legend>第 ' + (index + 1) + ' 个轮盘</legend><label>名称<input required maxlength="60" value="' + escape(item.name) +
        '"></label><label>选项（每行一个）<textarea rows="4" required maxlength="3200">' + escape(item.options.join('\n')) +
        '</textarea></label><div class="actions"><button type="button" data-edit-wheel="up" data-index="' + index + '"' +
        (!index ? ' disabled' : '') + '>上移</button><button type="button" data-edit-wheel="down" data-index="' + index + '"' +
        (index === stages.length - 1 ? ' disabled' : '') + '>下移</button><button type="button" data-edit-wheel="remove" data-index="' + index +
        '"' + (stages.length === 1 ? ' disabled' : '') + '>移除</button></div></fieldset>').join('');
      form.querySelector('[data-edit-wheel="add"]').disabled = stages.length >= 40;
    }
    renderStages(template.stages);
    form.addEventListener('click', event => {
      const button = event.target.closest('[data-edit-wheel]');
      if (!button || button.disabled) return;
      const stages = readStages();
      const index = Number(button.dataset.index);
      switch (button.dataset.editWheel) {
        case 'add': stages.push({ name: '', options: [] }); break;
        case 'remove': stages.splice(index, 1); break;
        case 'up': [stages[index - 1], stages[index]] = [stages[index], stages[index - 1]]; break;
        case 'down': [stages[index], stages[index + 1]] = [stages[index + 1], stages[index]]; break;
      }
      renderStages(stages);
      (container.children[Math.max(0, Math.min(index || 0, stages.length - 1))]?.querySelector('input'))?.focus();
    });
  }

  async function spin(button) {
    const wheel = stage();
    const form = button.form;
    const canvas = view.querySelector('canvas');
    const previous = currentRound()?.attempts.at(-1);
    draftNote = form.elements.note.value;
    simulation = await call('playRoulette', simulation.id, confirmed(), 'spin');
    const drawn = currentRound().attempts.at(-1);
    picked = drawn;
    if (canvas?.isConnected && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const status = view.querySelector('.wheel-result');
      status.textContent = '转动中…';
      for (const control of form.elements) control.disabled = true;
      const start = previous ? rotation(wheel, previous) : 0;
      const end = rotation(wheel, drawn) + 360 * 5;
      const animation = canvas.animate([{ transform: 'rotate(' + start + 'deg)' }, { transform: 'rotate(' + end + 'deg)' }],
        { duration: 2100, easing: 'cubic-bezier(.13,.62,.12,1)', fill: 'forwards' });
      await animation.finished.catch(() => {});
    }
  }

  const actions = {
    library: async () => { library = await call('loadRoulette'); simulation = null; },
    open: async button => useSimulation(await call('openRoulette', button.dataset.id)),
    edit: () => editTemplate(library.template),
    'new-template': () => editTemplate({ name: '', stages: [{ name: '', options: [] }] }),
    'delete-template': () => {
      const { id, name } = library.template;
      return dialog('删除轮盘', '<p>确定删除「' + escape(name) + '」？已有模拟仍可继续或查看。</p>', '确认删除', async () => {
        await call('deleteRouletteTemplate', id);
        library = await call('loadRoulette');
        repaint();
      });
    },
    'delete-record': button => {
      const { id } = button.dataset;
      const record = simulation?.id === id ? simulation : library.simulations.find(item => item.id === id);
      if (!record) return;
      return dialog('删除模拟存档', '<p>确定删除「' + escape(record.name) + '」的模拟存档？已加入书架的小说会保留。</p>', '确认删除', async () => {
        await call('deleteRouletteSimulation', id);
        library.simulations = library.simulations.filter(item => item.id !== id);
        if (simulation?.id === id) simulation = null;
        repaint();
        flash('模拟存档已删除');
      });
    },
    import: () => dialog('导入轮盘 PNG', '<label>轮盘图片<input name="file" type="file" accept=".png,image/png" required></label>' +
      '<p class="muted">选择带 MNJS 轮盘数据的 PNG。导入后会添加到自创轮盘。</p>', '导入', async form => {
      const file = form.elements.file.files[0];
      if (!file || file.size > 8 * 1024 * 1024) throw new Error('请选择 8 MB 以内的 PNG 轮盘');
      await call('importRoulettePng', { bytes: await file.arrayBuffer() });
      library = await call('loadRoulette');
      repaint();
    }),
    export: async () => {
      const canvas = view.querySelector('canvas');
      const cover = canvas ? await new Promise(resolve => canvas.toBlob(resolve, 'image/png')) : null;
      if (await call('exportRoulettePng', cover ? await cover.arrayBuffer() : null)) flash('轮盘 PNG 已保存');
    },
    spin,
    finish: () => dialog('结束模拟', '<p class="muted">已确认的轮次将生成章节大纲。</p>', '确认结束', async () => {
      simulation = await call('playRoulette', simulation.id, confirmed(), 'finish');
      repaint();
    }),
    book: () => {
      if (hasBook(simulation.bookId)) { openShelf(); return; }
      const id = simulation.id;
      dialog('新建书', '<label>书名<input name="name" required maxlength="80" value="' +
        escape(Array.from(simulation.name + '的转生记').slice(0, 80).join('')) + '"></label>' +
        '<p class="muted">每个已确认轮次对应一章。后续扩写会更新书架中对应的章节。</p>', '保存到书架', async form => {
        simulation = await call('publishRouletteBook', id, form.elements.name.value);
        await refresh();
        repaint();
        flash('小说已保存到书架');
      });
    },
    expand: button => {
      const id = simulation.id;
      const index = Number(button.dataset.index);
      const round = simulation.rounds[index];
      const form = dialog('确认扩写第 ' + (index + 1) + ' 章',
        '<p class="wheel-notes">' + escape(simulation.template.stages[index].name + '：' + round.result + (round.note ? '\n' + round.note : '')) +
        '</p><label>扩写要求（可选）<textarea name="guidance" rows="4" maxlength="1500"></textarea></label>' +
        (round.chapter ? '<p class="muted">生成成功后会替换此章已有的扩写正文。</p>' : ''), '确认并生成', async form => {
          form.querySelector('[data-action="dialog-close"]').disabled = true;
          try {
            const result = await call('expandRouletteChapter', id, index, { guidance: form.elements.guidance.value });
            if (simulation?.id === id) simulation = result;
            await refresh();
            repaint();
            flash('第 ' + (index + 1) + ' 章已生成');
          } finally {
            form.querySelector('[data-action="dialog-close"]').disabled = false;
          }
        });
      form.addEventListener('keydown', event => {
        if (event.key === 'Escape' && form.querySelector('button[type="submit"]').disabled) event.preventDefault();
      });
    }
  };

  view.addEventListener('click', async event => {
    const button = event.target.closest('[data-wheel-action]');
    if (!button || button.disabled || busy) return;
    const action = actions[button.dataset.wheelAction];
    if (!action) return;
    busy = true;
    button.disabled = true;
    try { await action(button); }
    catch (error) { flash(error.message); }
    finally { busy = false; button.disabled = false; repaint(); }
  });

  view.addEventListener('input', event => {
    if (event.target.id === 'wheel-character') characterName = event.target.value;
    if (event.target.id !== 'wheel-record-search') return;
    recordQuery = event.target.value;
    view.querySelector('#wheel-record-results').innerHTML = recordList();
  });

  view.addEventListener('change', async event => {
    const select = event.target;
    if (select.id !== 'wheel-template') return;
    if (busy) {
      select.value = library.template.id;
      return;
    }
    busy = true;
    select.disabled = true;
    try {
      await call('selectRouletteTemplate', select.value);
      library = await call('loadRoulette');
    } catch (error) {
      flash(error.message);
    } finally {
      busy = false;
      repaint();
    }
  });

  view.addEventListener('submit', async event => {
    const form = event.target;
    if (!form.dataset.wheelForm) return;
    event.preventDefault();
    if (busy) return;
    busy = true;
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const fields = new FormData(form);
      if (form.dataset.wheelForm === 'start') {
        useSimulation(await call('startRoulette', fields.get('name')));
        characterName = '';
      }
      else {
        draftNote = fields.get('note');
        picked = fields.get('result');
        useSimulation(await call('playRoulette', simulation.id, confirmed(), 'confirm', { result: picked, note: draftNote }));
      }
      repaint();
    } catch (error) { flash(error.message); }
    finally { busy = false; button.disabled = false; }
  });

  return { load, render, mount, invalidate: () => { library = null; simulation = null; } };
}
