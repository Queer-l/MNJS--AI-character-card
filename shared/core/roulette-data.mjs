export const jujutsuTemplate = {
  name: '咒术回战',
  stages: [
    ['转生年代', '平安咒术盛世|江户时代|五条悟入学前|怀玉与玉折时期|百鬼夜行前夕|虎杖入学时期|涩谷事变后|死灭回游时期'],
    ['出生地', '东京|京都|仙台|冲绳|乡间小镇|海外'],
    ['出身', '普通家庭|没落术师家系|五条家旁系|禅院家旁系|加茂家旁系|受肉容器|咒骸'],
    ['阵营', '东京咒术高专|京都咒术高专|御三家|独立术师|盘星教|咒术总监部|游离于各方'],
    ['咒力与天赋', '咒力稀薄|感知敏锐|储量出众|咒力操控出众|咒力带有特殊性质|天与咒缚·体能特化'],
    ['生得术式', '无生得术式|十种影法术|赤血操术|投射咒法|不义游戏|咒灵操术|构筑术式|咒言|芻灵咒法|无下限术式|自创术式'],
    ['入门与导师', '五条悟|夜蛾正道|七海建人|庵歌姬|冥冥|日下部笃也|前辈引荐|独自摸索'],
    ['搭档', '虎杖悠仁|伏黑惠|钉崎野蔷薇|乙骨忧太|禅院真希|狗卷棘|熊猫|东堂葵|原创搭档'],
    ['咒具与手段', '普通咒具|游云|释魂刀|黑绳|式神|体术|结界术|与同伴配合'],
    ['初次任务', '校园调查|废弃医院祓除|护送证人|交流会前调查|寻找失踪术师|夺回被盗咒物'],
    ['劲敌', '真人|漏瑚|花御|陀艮|羂索的代理人|诅咒师团伙|家族继承对手|原创特级咒灵'],
    ['修炼突破', '黑闪|简易领域|反转术式|领域展延|不完全领域|完整领域展开|以束缚换取一次突破|改变战斗方式'],
    ['故事转折', '背负同伴遗愿|家族内斗|被通缉|向敌人求援|揭开旧案|被迫立下束缚|组织分裂|救下原本会失去的人'],
    ['最终试炼', '守住撤离通道|破坏大型结界|阻止咒物苏醒|营救失联搭档|迎战特级咒灵|与旧敌联手|面对两面宿傩留下的威胁'],
    ['结局', '成为导师|回归日常|漫游各地|重建家系|留校带新人|隐姓埋名守护故乡|建立独立术师组织|未完待续']
  ].map(([name, options]) => ({ name, options: options.split('|') }))
};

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
  if (!name || !Array.isArray(input.stages) || input.stages.length < 1 || input.stages.length > 40) {
    throw new Error('请填写轮盘名称，并设置 1 至 40 个轮盘');
  }
  const stages = input.stages.map(stage => {
    const name = text(stage?.name, 60);
    const options = Array.isArray(stage?.options)
      ? [...new Set(stage.options.map(option => text(option, 60)).filter(Boolean))] : [];
    if (!name || options.length < 2 || options.length > 48) {
      throw new Error('每个轮盘需要名称和 2 至 48 个不同选项');
    }
    return { name, options };
  });
  return { name, stages };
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
    const rounds = entry.rounds.map((round, index) => {
      const { options } = template.stages[index];
      const result = round?.result ?? null;
      if (!Array.isArray(round?.attempts) || round.attempts.length > 500 ||
          round.attempts.some(attempt => !options.includes(attempt)) ||
          (result !== null ? !options.includes(result) : index !== entry.rounds.length - 1)) {
        throw new Error('备份中的轮盘结果格式有误');
      }
      const chapter = text(round.chapter?.text, 60000);
      return { attempts: round.attempts, result, note: text(round.note, 1500),
        chapter: result && chapter ? { title: text(round.chapter.title, 80) || template.stages[index].name, text: chapter } : null };
    });
    const finished = entry.finished === true;
    if (finished && !rounds.some(round => round.result)) throw new Error('备份中的已完成模拟没有结果');
    return { id, name, template, rounds, finished, bookId: text(entry.bookId, 100) || null,
      createdAt: Number.isFinite(entry.createdAt) ? entry.createdAt : 0 };
  });
  return { ...library, simulations };
}

export { readTemplate, readRouletteBackup, readRouletteLibrary };
