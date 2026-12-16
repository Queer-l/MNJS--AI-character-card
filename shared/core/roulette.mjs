import { field } from './store.mjs';
import { requestStructuredOutput } from './model-output.mjs';
import { chapterStrategy } from './text-strategies.mjs';
import { roulettePresets, readTemplate, stageRoute } from './roulette-data.mjs';
import { embedJsonInPng, extractJsonFromPng, isPng } from './formats.mjs';

const templateFormat = 'mnjs-roulette';
const templateVersion = 1;
const maxFileSize = 8 * 1024 * 1024;

function readSharedTemplate(file) {
  if (!(file?.bytes instanceof ArrayBuffer) || file.bytes.byteLength > maxFileSize) {
    throw new Error('请选择 8 MB 以内的 JSON 或 PNG 轮盘模板');
  }
  const bytes = new Uint8Array(file.bytes);
  let payload;
  if (isPng(bytes)) {
    try {
      payload = extractJsonFromPng(bytes, [templateFormat], '图片中没有轮盘数据');
    } catch (error) {
      if (error instanceof SyntaxError) throw new Error('PNG 中的轮盘数据已损坏');
      throw error;
    }
  } else {
    try {
      payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch {
      throw new Error('无法读取轮盘模板，请选择 MNJS 导出的 JSON 或 PNG 文件');
    }
    if (payload?.format !== templateFormat) throw new Error('这不是 MNJS 轮盘模板');
  }
  if (payload?.version !== templateVersion) throw new Error('不支持此轮盘文件版本');
  return readTemplate(payload.template);
}

function withRoute(simulation) {
  return { ...simulation, route: stageRoute(simulation.template, simulation.rounds) };
}

function outline(simulation, index) {
  const stage = simulation.template.stages[simulation.route[index]];
  const round = simulation.rounds[index];
  return [`${simulation.name} · ${stage.name}：${round.result}`, round.note].filter(Boolean).join('\n\n');
}

function chaptersFor(simulation) {
  return simulation.rounds.map((round, index) => round.chapter ?? {
    title: `第 ${index + 1} 章 · ${simulation.template.stages[simulation.route[index]].name}`, text: outline(simulation, index)
  });
}

export function registerRoulette(handle, { store, modelRequest, savePng, saveText, sanitizeFilename }) {
  const expanding = new Set();
  const getSimulation = id => {
    const simulation = store.getRoulette().simulations.find(entry => entry.id === id);
    if (!simulation) throw new Error('模拟存档不存在');
    return withRoute(simulation);
  };
  const read = () => {
    const { templates, activeTemplateId, simulations } = store.getRoulette();
    const choices = [...roulettePresets.map(template => ({ ...template, builtin: true })), ...templates];
    return {
      template: choices.find(item => item.id === activeTemplateId) ?? choices[0],
      choices: choices.map(({ id, name, builtin }) => ({ id, name, builtin: Boolean(builtin) })),
      simulations: simulations.map(({ id, name, createdAt, finished, rounds, template }) => ({
        id, name, createdAt, finished, templateName: template.name,
        completed: rounds.filter(round => round.result).length,
        total: template.stages.some(stage => stage.next) ? null : template.stages.length
      }))
    };
  };
  const edit = (id, change) => store.update(next => {
    const simulation = next.roulette.simulations.find(entry => entry.id === id);
    if (!simulation) throw new Error('模拟存档不存在');
    change(simulation, next.books);
    return withRoute(simulation);
  });
  const saveTemplate = (input, id) => {
    const template = readTemplate(input);
    return store.update(next => {
      const { templates } = next.roulette;
      const entry = { id: id ?? store.newId(), ...template };
      if (id) {
        const index = templates.findIndex(item => item.id === id);
        if (index < 0) throw new Error('自创轮盘不存在');
        templates[index] = entry;
      } else {
        templates.push(entry);
      }
      next.roulette.activeTemplateId = entry.id;
      return entry;
    });
  };

  handle('loadRoulette', read);
  handle('openRoulette', getSimulation);
  handle('saveRouletteTemplate', saveTemplate);
  handle('selectRouletteTemplate', id => {
    if (!read().choices.some(item => item.id === id)) throw new Error('轮盘不存在');
    store.update(next => { next.roulette.activeTemplateId = id; });
  });
  handle('deleteRouletteTemplate', id => {
    const { templates } = store.getRoulette();
    if (!templates.some(item => item.id === id)) throw new Error('自创轮盘不存在');
    store.update(next => {
      next.roulette.templates = next.roulette.templates.filter(item => item.id !== id);
      if (next.roulette.activeTemplateId === id) next.roulette.activeTemplateId = roulettePresets[0].id;
    });
  });
  handle('deleteRouletteSimulation', id => {
    getSimulation(id);
    if (expanding.has(id)) throw new Error('请等待章节生成完成后再删除');
    store.update(next => {
      next.roulette.simulations = next.roulette.simulations.filter(item => item.id !== id);
    });
  });
  handle('previewRouletteTemplate', readSharedTemplate);
  handle('exportRouletteJson', () => {
    if (!saveText) throw new Error('当前平台暂不支持保存轮盘 JSON');
    const { name, stages } = read().template;
    const payload = { format: templateFormat, version: templateVersion, template: { name, stages } };
    return saveText(sanitizeFilename(name, '轮盘') + '.json', JSON.stringify(payload, null, 2) + '\n', 'JSON 轮盘模板', ['json']);
  });
  handle('exportRoulettePng', cover => {
    if (!savePng) throw new Error('当前平台暂不支持保存轮盘 PNG');
    const { name, stages } = read().template;
    const png = cover instanceof ArrayBuffer && cover.byteLength <= maxFileSize ? new Uint8Array(cover) : null;
    const bytes = embedJsonInPng(isPng(png) ? png : null, templateFormat, { version: templateVersion, template: { name, stages } });
    return savePng(sanitizeFilename(name, '轮盘') + '.png', bytes, 'PNG 轮盘', ['png']);
  });

  handle('startRoulette', input => {
    const name = field(input, '转生角色名称', 80);
    const { name: templateName, stages } = read().template;
    const simulation = { id: store.newId(), name, template: { name: templateName, stages }, createdAt: Date.now(),
      rounds: [], finished: false, bookId: null };
    store.update(next => { next.roulette.simulations.unshift(simulation); });
    return withRoute(simulation);
  });
  handle('playRoulette', (id, index, action, input = {}) => edit(id, simulation => {
    const { rounds, template } = simulation;
    const position = rounds.at(-1)?.result === null ? rounds.length - 1 : rounds.length;
    if (simulation.finished || index !== position) throw new Error('这一轮已更新，请重新打开存档');
    if (action === 'finish') {
      if (!rounds.length || rounds.some(round => round.result === null)) throw new Error('请先确认本轮结果');
      simulation.finished = true;
      return;
    }
    const route = stageRoute(template, rounds);
    const stage = template.stages[route[position]];
    if (!stage) throw new Error('所有轮盘均已完成');
    const round = rounds[position] ?? { attempts: [], result: null, note: '', chapter: null };
    if (action === 'spin') {
      if (round.attempts.length >= 500) throw new Error('已达到本轮重抽上限，请选定结果');
      round.attempts.push(stage.options[Math.floor(Math.random() * stage.options.length)]);
    } else if (action === 'confirm') {
      if (!stage.options.includes(input.result)) throw new Error('请选择轮盘中的一个结果');
      round.result = input.result;
      round.note = field(input.note ?? '', '情节备注', 1500, false);
    } else {
      throw new Error('无效的轮盘操作');
    }
    rounds[position] = round;
    simulation.finished = round.result !== null && stageRoute(template, rounds).length === rounds.length;
  }));

  handle('publishRouletteBook', (id, input) => {
    const name = field(input, '小说名称', 80);
    const simulation = edit(id, (entry, books) => {
      if (!entry.finished) throw new Error('请先结束模拟');
      if (books.some(book => book.id === entry.bookId)) return;
      entry.bookId = store.newId();
      books.unshift({ id: entry.bookId, rouletteId: id, name, cover: null, originalCover: null,
        summary: `${entry.name} · ${entry.template.name}转生记录`, chapters: chaptersFor(withRoute(entry)), lastReadChapter: 0 });
    });
    return simulation;
  });

  handle('expandRouletteChapter', async (id, index, input = {}) => {
    const simulation = getSimulation(id);
    if (!Number.isInteger(index) || !simulation.finished || !simulation.rounds[index]?.result) throw new Error('章节不存在');
    if (expanding.has(id)) throw new Error('此存档已有章节在生成中');
    const guidance = field(input.guidance ?? '', '扩写要求', 1500, false);
    const profile = store.requestProfile();
    const general = store.snapshot().general;
    expanding.add(id);
    try {
      const story = simulation.rounds.map((round, position) => ({
        chapter: position + 1, stage: simulation.template.stages[simulation.route[position]].name, result: round.result, note: round.note
      }));
      const previous = simulation.rounds.slice(0, index).filter(round => round.chapter).at(-1)?.chapter;
      const chapter = await requestStructuredOutput({
        modelRequest, timeout: 180000,
        strategy: chapterStrategy(),
        payload: {
          ...profile, temperature: general.temperature, topP: general.topP, maxTokens: general.maxTokens,
          system: '你是一位中文小说作者。依据故事线和本章大纲写一个完整章节，维持角色和已确认结果，避免把后续章节的事件提前写完。只返回 JSON 对象，字段为 title 和 text。',
          messages: [{ role: 'user', text: JSON.stringify({ world: simulation.template.name, protagonist: simulation.name,
            story, currentChapter: index + 1, outline: outline(simulation, index), guidance,
            previous: previous ? { title: previous.title, ending: previous.text.slice(-2200) } : null }) }]
        }
      });
      return edit(id, (entry, books) => {
        if (entry.createdAt !== simulation.createdAt || JSON.stringify(entry.rounds.map(({ result, note }) => [result, note])) !==
            JSON.stringify(simulation.rounds.map(({ result, note }) => [result, note]))) {
          throw new Error('模拟存档已更新，请重试');
        }
        entry.rounds[index].chapter = chapter;
        const book = books.find(item => item.id === entry.bookId && item.rouletteId === id);
        if (book) book.chapters[index] = chapter;
      });
    } finally {
      expanding.delete(id);
    }
  });
}
