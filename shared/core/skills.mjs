/**
 * @file 系统提示词 Skill 定义与导入解析（桌面端与 Android 共用）。
 * 内置 Skill 来自同目录 skills/<dir>/SKILL.md（标准 SKILL.md 格式，含 YAML frontmatter）；
 * 导入支持标准 SKILL.md、纯文本 .md/.txt 以及 .json 格式。
 */
export const BUILTIN_SKILL_DEFS = Object.freeze([
  { id: 'builtin-default-skill', dir: 'default', name: '言情文风' },
  { id: 'builtin-scifi-skill', dir: 'scifi', name: '科幻文风' },
  { id: 'builtin-realistic-skill', dir: 'realistic', name: '写实文风' },
  { id: 'builtin-horror-skill', dir: 'horror', name: '恐怖文风' },
  { id: 'builtin-mystery-skill', dir: 'mystery', name: '悬疑文风' },
  { id: 'builtin-ancient-skill', dir: 'ancient', name: '古风文风' }
]);

export const BUILTIN_SKILLS = BUILTIN_SKILL_DEFS.map(def => ({
  id: def.id,
  name: def.name,
  description: '',
  builtin: true,
  text: ''
}));

export const BUILTIN_DEFAULT_SKILL_ID = BUILTIN_SKILLS[0].id;
export const BUILTIN_DEFAULT_SKILL = BUILTIN_SKILLS[0];

export function isBuiltinSkillId(id) {
  return BUILTIN_SKILL_DEFS.some(def => def.id === id);
}

const builtinSkillUrl = def => new URL(`./skills/${def.dir}/SKILL.md`, import.meta.url);

function applyBuiltinSkill(skill, content) {
  const parsed = parseSkillFile({ name: 'SKILL.md', content });
  Object.assign(skill, {
    name: parsed.name,
    description: parsed.description,
    builtin: true,
    text: parsed.text
  });
  return skill;
}

// Node/Electron 同步读取 skills/<dir>/SKILL.md；Android WebView 没有文件系统，由 platform.mjs 异步 fetch。
function loadBuiltinSkillsSync() {
  if (typeof process === 'undefined' || typeof process.getBuiltinModule !== 'function') return;
  const fs = process.getBuiltinModule('node:fs');
  BUILTIN_SKILL_DEFS.forEach((def, index) => {
    try {
      applyBuiltinSkill(BUILTIN_SKILLS[index], fs.readFileSync(builtinSkillUrl(def), 'utf8'));
    } catch (error) {
      throw new Error(`无法读取内置 Skill（skills/${def.dir}/SKILL.md）：` + error.message);
    }
  });
}

let browserLoad;

/** 确保所有内置 Skill 已加载；在 WebView 环境下从同目录 skills/<dir>/SKILL.md 拉取。 */
export function ensureBuiltinSkills() {
  if (BUILTIN_SKILLS.every(skill => skill.text)) return Promise.resolve(BUILTIN_SKILLS);
  if (!browserLoad) {
    browserLoad = Promise.all(BUILTIN_SKILL_DEFS.map((def, index) =>
      fetch(builtinSkillUrl(def))
        .then(response => {
          if (!response.ok) throw new Error(`无法读取内置 Skill（skills/${def.dir}/SKILL.md）`);
          return response.text();
        })
        .then(content => applyBuiltinSkill(BUILTIN_SKILLS[index], content))
    )).catch(error => { browserLoad = undefined; throw error; });
  }
  return browserLoad;
}

export const ensureBuiltinDefaultSkill = ensureBuiltinSkills;

loadBuiltinSkillsSync();

function skillField(value, label, limit, required = true) {
  if (typeof value !== 'string') throw new Error(`${label}格式有误`);
  const result = value.trim();
  if ((required && !result) || result.length > limit) throw new Error(`${label}${required ? '必填，' : ''}最多 ${limit} 字符`);
  return result;
}

function stripExtension(fileName = '') {
  return String(fileName).replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').trim();
}

function unquote(value = '') {
  const s = value.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1).trim();
  }
  return s;
}

/**
 * 解析导入的 Skill 文件（支持 SKILL.md frontmatter、.md/.txt、.json）。
 * @param {{ name?: string, content: string }} input 文件名与 UTF-8 文本内容
 * @returns {{ name: string, description: string, text: string }}
 */
export function parseSkillFile(input) {
  if (!input || typeof input.content !== 'string') throw new Error('Skill 文件内容无效');
  const raw = input.content.replace(/^\uFEFF/, '').trim();
  if (!raw) throw new Error('Skill 文件内容不能为空');
  const fileName = String(input.name || '');
  const baseName = stripExtension(fileName);

  if (/\.json$/i.test(fileName) || raw.startsWith('{')) {
    let parsed;
    try { parsed = JSON.parse(raw); }
    catch { if (/\.json$/i.test(fileName)) throw new Error('Skill JSON 格式有误'); }
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const body = parsed.text ?? parsed.prompt ?? parsed.instructions ?? parsed.content ?? '';
      const name = skillField(String(parsed.name || baseName || '导入的 Skill'), 'Skill 名称', 80);
      const description = skillField(String(parsed.description || ''), 'Skill 简介', 200, false);
      const text = skillField(String(body), 'Skill 内容', 24000);
      return { name, description, text };
    }
  }

  let name = '';
  let description = '';
  let body = raw;

  const fm = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (fm) {
    const meta = fm[1];
    body = fm[2].trim();
    for (const line of meta.split(/\r?\n/)) {
      const m = line.match(/^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/);
      if (!m) continue;
      const key = m[1].toLowerCase();
      const val = unquote(m[2]);
      if (key === 'name' && val) name = val;
      else if (key === 'description' && val) description = val;
    }
  }

  if (!name) {
    const heading = body.match(/^#\s+(.+?)\s*$/m);
    name = (heading?.[1] || baseName || '导入的 Skill').trim();
  }

  return {
    name: skillField(name.slice(0, 80), 'Skill 名称', 80),
    description: skillField(description.slice(0, 200), 'Skill 简介', 200, false),
    text: skillField(body, 'Skill 内容', 24000)
  };
}
