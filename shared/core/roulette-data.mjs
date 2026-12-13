const jujutsuWheels = [
  ['转生身份', '普通人|咒术师家系|咒灵|受肉体|咒骸|天与咒缚', ['初次看见咒灵', '家系', '诞生执念', '受肉后的意识', '咒骸核心', '束缚代价']],
  ['初次看见咒灵', '校园异变|误入帐中|生死关头觉醒|始终无法看见', ['遇见咒灵之后', '遇见咒灵之后', '觉醒天赋', '普通人的去向']],
  ['家系', '五条家|禅院家|加茂家|没落术师家系', ['五条家传承', '禅院家传承', '加茂家传承', '觉醒天赋']],
  ['诞生执念', '自然灾害|人类恐惧|废弃校园|古老传说', ['自然咒灵的能力', '自然咒灵的能力', '都市怪谈的能力', '都市怪谈的能力']],
  ['受肉后的意识', '本体主导|共用身体|宿主压制', ['前世身份', '共生约定', '普通人的去向']],
  ['咒骸核心', '单一核心|多核心自立型|寄宿记忆', ['咒骸的主人', '自我意识', '自我意识']],
  ['束缚代价', '零咒力换取超常体魄|体弱换取远距离操控|感官受限换取感知', ['体能专长', '远程感知', '远程感知']],
  ['遇见咒灵之后', '被高专救下|自己觉醒|选择远离', ['高专去向', '觉醒天赋', '普通人的去向']],
  ['觉醒天赋', '生得术式|纯咒力强化|结界天赋|咒力微弱', ['生得术式', '咒力控制', '结界修行', '普通人的去向']],
  ['普通人的去向', '成为辅助监督|进入高专后勤|回归日常', ['支援任务', '支援任务', null]],
  ['五条家传承', '六眼与无下限|仅继承无下限|未继承家传术式', ['无下限的掌握', '无下限的掌握', '觉醒天赋']],
  ['禅院家传承', '十种影法术|投射咒法|天与咒缚|旁系术式', ['最先调伏的式神', '咒力控制', '束缚代价', '生得术式']],
  ['加茂家传承', '赤血操术|结界专精|未继承家传术式', ['咒力控制', '结界修行', '觉醒天赋']],
  ['自然咒灵的能力', '熔岩|森林|潮汐|疾风', '咒灵等级'],
  ['都市怪谈的能力', '梦境|回声|幻象|记忆重演', '咒灵等级'],
  ['前世身份', '平安时代术师|江户时代术师|封印的诅咒', ['生得术式', '生得术式', '咒灵等级']],
  ['共生约定', '轮流掌控|紧急时接管|拒绝合作', ['生得术式', '高专去向', '普通人的去向']],
  ['咒骸的主人', '高专教师|独立术师|失去主人', ['高专去向', '支援任务', '自我意识']],
  ['自我意识', '寻找创造者|守护同伴|独自生活', ['支援任务', '高专去向', '归宿']],
  ['体能专长', '极致速度|危险直觉|超常耐力|绝对力量', '不依赖咒力的道路'],
  ['远程感知', '傀儡网络|远距侦察|范围感知', ['高专去向', '支援任务', '结界修行']],
  ['高专去向', '东京校|京都校|独立修行', ['同伴与任务', '同伴与任务', '任务转折']],
  ['生得术式', '不义游戏|咒灵操术|构筑术式|咒言|芻灵咒法|自创术式', '咒力控制'],
  ['咒力控制', '精密操控|咒力爆发|咒力回流|输出不稳', ['高专去向', '高专去向', '高专去向', '支援任务']],
  ['结界修行', '简易领域|帐的构筑|结界解析', ['同伴与任务', '支援任务', '支援任务']],
  ['支援任务', '疏散人群|搜寻失联搭档|解析异常结界', '任务转折'],
  ['无下限的掌握', '停下触及之物|领悟苍|尝试反转术式', '高专去向'],
  ['最先调伏的式神', '玉犬|鵺|虾蟆|脱兔', '高专去向'],
  ['咒灵等级', '三级|二级|一级|特级', ['遇见祓除小队', '遇见祓除小队', '咒灵的选择', '咒灵的选择']],
  ['不依赖咒力的道路', '独自修行|加入高专|成为自由委托人', '体术试炼'],
  ['同伴与任务', '和同级生调查校园|与前辈护送证人|参加交流会|独自调查旧案', ['关键突破', '关键突破', '关键突破', '任务转折']],
  ['任务转折', '同伴失踪|掌握关键证据|任务顺利结束', ['最终事件', '最终事件', '归宿']],
  ['归宿', '回归日常|留在幕后|踏上新旅途|与过去和解', null],
  ['遇见祓除小队', '逃入旧校舍|寻求共存|被祓除', ['咒灵的选择', '归宿', null]],
  ['咒灵的选择', '建立自己的领域|隐藏行踪|保护诞生之地', ['领域变化', '归宿', '最终事件']],
  ['体术试炼', '突破反应极限|在交流会胜出|保护队友撤离', ['最终事件', '最终事件', '归宿']],
  ['关键突破', '黑闪|反转术式|领域展开|与同伴配合', ['最终事件', '最终事件', '领域变化', '最终事件']],
  ['最终事件', '守住撤离通道|揭开家族旧案|救回同伴|承担代价', ['结局', '结局', '结局', '归宿']],
  ['领域变化', '完整领域|不完全领域|领域冲突', ['最终事件', '最终事件', '归宿']],
  ['结局', '成为导师|留校带新人|重建家系|隐居故乡|继续追查真相', null]
];

const wheelIds = new Map(jujutsuWheels.map(([name], index) => [name, index]));
export const jujutsuTemplate = readTemplate({
  name: '咒术回战',
  stages: jujutsuWheels.map(([name, labels, targets]) => {
    const options = labels.split('|');
    const next = options.map((label, index) => {
      const target = Array.isArray(targets) ? targets[index] : targets;
      return target === null ? null : wheelIds.get(target);
    });
    return { name, options, next };
  })
});

export const roulettePresets = [
  { id: 'jujutsu', ...jujutsuTemplate },
  { id: 'fantasy', name: '异世界冒险', stages: [
    { name: '转生地点', options: ['边境小镇', '浮空城', '魔法学院', '地下遗迹'] },
    { name: '起始身份', options: ['见习魔法师', '流浪骑士', '草药学徒', '古物修复师'] },
    { name: '初始能力', options: ['火焰魔法', '丝线操控', '治愈术', '聆听古物'] },
    { name: '旅途搭档', options: ['退役骑士', '会说话的乌鸦', '迷路的龙', '行脚商人'] },
    { name: '冒险目标', options: ['修补破裂结界', '寻找失落王国', '调查天象异变', '护送流亡王族'] },
    { name: '故事转折', options: ['盟友失踪', '旧敌求援', '能力失控', '发现被掩盖的真相'] },
    { name: '最终试炼', options: ['说服两方停战', '守住最后一座城', '远渡风暴海', '解除王国诅咒'] },
    { name: '结局', options: ['建立新公会', '回乡隐居', '继续远行', '留任学院导师'] }
  ] },
  { id: 'martial', name: '武侠江湖', stages: [
    { name: '出身', options: ['镖局后人', '市井孤儿', '山寺俗家弟子', '隐退侠客之子'] },
    { name: '入门机缘', options: ['拜师学艺', '拾得残卷', '比武获邀', '与同道切磋'] },
    { name: '武学', options: ['轻功', '剑法', '掌法', '医术与点穴'] },
    { name: '江湖同伴', options: ['行医侠客', '离家少侠', '说书人', '巡夜捕快'] },
    { name: '江湖风波', options: ['失镖之谜', '门派争端', '故人蒙冤', '秘笈被盗'] },
    { name: '最终抉择', options: ['当众揭开冤案', '守护师门', '化解两派恩怨', '救助失联的同伴'] },
    { name: '归宿', options: ['开设武馆', '经营药铺', '重走江湖', '归隐山林'] }
  ] }
];

function text(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function readTemplate(input) {
  const name = text(input?.name, 80);
  if (!name || !Array.isArray(input.stages) || input.stages.length < 1 || input.stages.length > 120) {
    throw new Error('请填写轮盘名称，并设置 1 至 120 个轮盘');
  }
  const stages = input.stages.map(stage => {
    const name = text(stage?.name, 60);
    const options = Array.isArray(stage?.options)
      ? [...new Set(stage.options.map(option => text(option, 60)).filter(Boolean))] : [];
    if (!name || options.length < 2 || options.length > 48) {
      throw new Error('每个轮盘需要名称和 2 至 48 个不同选项');
    }
    const node = { name, options };
    if (Number.isFinite(stage.position?.left) && Number.isFinite(stage.position?.top)) {
      node.position = {
        left: Math.max(0, Math.min(40000, Math.round(stage.position.left))),
        top: Math.max(0, Math.min(40000, Math.round(stage.position.top)))
      };
    }
    if (stage.next === undefined) return node;
    if (!Array.isArray(stage.next) || stage.next.length !== options.length || stage.options.length !== options.length ||
        stage.next.some(target => target !== null && (!Number.isInteger(target) || target < 0 || target >= input.stages.length))) {
      throw new Error('请检查「' + name + '」的分支目标和重复选项');
    }
    return { ...node, next: [...stage.next] };
  });
  const visiting = new Set();
  const checked = new Set();
  function checkStage(index) {
    if (index === null || checked.has(index)) return;
    if (visiting.has(index)) throw new Error('轮盘「' + stages[index].name + '」存在循环分支');
    visiting.add(index);
    const targets = stages[index].next ?? [index + 1 < stages.length ? index + 1 : null];
    targets.forEach(checkStage);
    visiting.delete(index);
    checked.add(index);
  }
  stages.forEach((stage, index) => checkStage(index));
  return { name, stages };
}

export function stageRoute(template, rounds) {
  const route = [0];
  for (const [index, round] of rounds.entries()) {
    const position = route[index];
    const stage = template.stages[position];
    if (!stage) throw new Error('模拟记录超出了轮盘路线');
    if (round?.result == null) break;
    const option = stage.options.indexOf(round.result);
    if (option < 0) throw new Error('模拟记录与轮盘选项不匹配');
    const target = stage.next ? stage.next[option] : position + 1;
    if (target !== null && target < template.stages.length) route.push(target);
  }
  return route;
}

function readRouletteLibrary(input) {
  if (!input) return { templates: [], activeTemplateId: 'jujutsu' };
  const templates = (Array.isArray(input.templates) ? input.templates : []).map(entry => {
    const id = text(entry?.id, 100);
    if (!id || roulettePresets.some(preset => preset.id === id)) throw new Error('自创轮盘编号无效');
    return { id, ...readTemplate(entry) };
  });
  if (input.template && !Array.isArray(input.templates)) {
    templates.push({ id: 'legacy-roulette', ...readTemplate(input.template) });
  }
  const activeId = input.activeTemplateId ?? templates[0]?.id;
  const activeTemplateId = [...roulettePresets, ...templates].some(item => item.id === activeId) ? activeId : 'jujutsu';
  return { templates, activeTemplateId };
}

function readRouletteBackup(input) {
  if (!input || !Array.isArray(input.simulations)) throw new Error('备份中的轮盘存档格式有误');
  const library = readRouletteLibrary(input);
  const simulations = input.simulations.map(entry => {
    const id = text(entry?.id, 100);
    const name = text(entry?.name, 80);
    const template = readTemplate(entry?.template);
    if (!id || !name || !Array.isArray(entry.rounds) || entry.rounds.length > template.stages.length) {
      throw new Error('备份中的模拟存档格式有误');
    }
    const route = stageRoute(template, entry.rounds);
    const rounds = entry.rounds.map((round, index) => {
      const stage = template.stages[route[index]];
      if (!stage) throw new Error('备份中的模拟路线有误');
      const { options } = stage;
      const result = round?.result ?? null;
      if (!Array.isArray(round?.attempts) || round.attempts.length > 500 ||
          round.attempts.some(attempt => !options.includes(attempt)) ||
          (result !== null ? !options.includes(result) : index !== entry.rounds.length - 1)) {
        throw new Error('备份中的轮盘结果格式有误');
      }
      const chapter = text(round.chapter?.text, 60000);
      return { attempts: round.attempts, result, note: text(round.note, 1500),
        chapter: result && chapter ? { title: text(round.chapter.title, 80) || stage.name, text: chapter } : null };
    });
    const finished = entry.finished === true || (rounds.length === route.length && Boolean(rounds.at(-1)?.result));
    if (finished && (!rounds.length || !rounds.at(-1).result)) throw new Error('备份中的已完成模拟有未确认的结果');
    return { id, name, template, rounds, finished, bookId: text(entry.bookId, 100) || null,
      createdAt: Number.isFinite(entry.createdAt) ? entry.createdAt : 0 };
  });
  return { ...library, simulations };
}

export { readTemplate, readRouletteBackup, readRouletteLibrary };
