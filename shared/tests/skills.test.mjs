import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createStoreWithStorage } from '../core/store.mjs';
import { createWorkspace } from '../core/workspace.mjs';
import { BUILTIN_DEFAULT_SKILL, BUILTIN_DEFAULT_SKILL_ID, BUILTIN_SKILLS, parseSkillFile } from '../core/skills.mjs';

function setup(initial = { general: {}, profiles: [], activeId: null, sessions: [] }) {
  let saved = JSON.stringify(initial);
  const storage = { read: () => saved, write: text => { saved = text; } };
  const open = () => createStoreWithStorage(storage, {
    isEncryptionAvailable: () => true, encrypt: key => key, decrypt: key => key
  }, randomUUID);
  const store = open();
  const api = {};
  createWorkspace({ store, notify() {} }).register((name, fn) => { api[name] = fn; });
  return { store, open, api, general: () => api.load().general };
}

const builtinNames = ['角色本色', '言情文风', '科幻文风', '写实文风', '恐怖文风', '悬疑文风', '古风文风'];

test('新工作区默认启用角色本色，原言情文风可独立选择', () => {
  const { api, general } = setup();
  const presets = general().promptPresets;
  assert.equal(presets.length, BUILTIN_SKILLS.length);
  assert.deepEqual(presets.map(p => p.name), builtinNames);
  assert.ok(presets.every(p => p.builtin && p.description === '' && p.text.length > 200));
  const [builtin] = presets;
  assert.equal(builtin.id, BUILTIN_DEFAULT_SKILL_ID);
  assert.equal(general().prompt, BUILTIN_DEFAULT_SKILL.text);
  assert.match(builtin.text, /角色设定/);
  assert.doesNotMatch(builtin.text, /言情|暧昧/);
  assert.match(presets[1].text, /言情/);
  for (const preset of presets) assert.throws(() => api.deletePromptPreset(preset.id), /内置 Skill 不可删除/);
  const id = api.savePromptPreset({ id: builtin.id, name: builtin.name, text: '改写后的默认文风' });
  assert.equal(id, BUILTIN_DEFAULT_SKILL_ID);
  assert.equal(general().promptPresets[0].name, '角色本色');
  assert.equal(general().prompt, '改写后的默认文风');
});

test('停用默认 Skill 后重启不会自动重新启用', () => {
  const { api, open, general } = setup();
  api.activatePromptPreset(null);
  assert.equal(general().prompt, '');
  const reopened = open().snapshot();
  assert.equal(reopened.general.prompt, '');
  assert.equal(reopened.general.promptPresets[0].builtin, true);
});

test('解析 SKILL.md frontmatter、纯文本与 JSON 格式', () => {
  const md = parseSkillFile({
    name: 'SKILL.md',
    content: '---\nname: "古风权谋"\ndescription: 朝堂博弈与暗线伏笔\n---\n# 文风\n- 克制留白'
  });
  assert.deepEqual(md, { name: '古风权谋', description: '朝堂博弈与暗线伏笔', text: '# 文风\n- 克制留白' });

  const plain = parseSkillFile({ name: '日常轻喜剧.txt', content: '# 吐槽系日常\n节奏明快' });
  assert.equal(plain.name, '吐槽系日常');
  assert.equal(plain.description, '');
  assert.equal(plain.text, '# 吐槽系日常\n节奏明快');

  const json = parseSkillFile({
    name: 'skill.json',
    content: JSON.stringify({ name: '悬疑', description: '线索与反转', instructions: '只写线索，不提前揭底' })
  });
  assert.deepEqual(json, { name: '悬疑', description: '线索与反转', text: '只写线索，不提前揭底' });

  assert.throws(() => parseSkillFile({ name: 'a.md', content: '   ' }), /不能为空/);
  assert.throws(() => parseSkillFile({ name: 'a.json', content: '{bad' }), /JSON 格式有误/);
  assert.throws(() => parseSkillFile({ name: 'empty.md', content: '---\nname: x\n---\n' }), /必填/);
  assert.throws(() => parseSkillFile({ name: 'long.md', content: 'a'.repeat(24001) }), /24000/);
});

test('导入 Skill 自动启用，重复正文复用已有项，重名追加序号，可不启用', () => {
  const { api, general } = setup();
  const file = { name: '古风.md', content: '---\nname: 古风\ndescription: 朝堂\n---\n古风文风正文' };
  const first = api.importSkill({ ...file, activate: true });
  assert.equal(first.existed, false);
  assert.equal(first.name, '古风');
  assert.equal(general().prompt, '古风文风正文');
  assert.equal(general().promptPresets.find(p => p.id === first.id).description, '朝堂');

  const same = api.importSkill({ name: '另一个文件名.txt', content: '古风文风正文', activate: false });
  assert.equal(same.existed, true);
  assert.equal(same.id, first.id);

  api.activatePromptPreset(BUILTIN_DEFAULT_SKILL_ID);
  const dupName = api.importSkill({ name: '古风2.txt', content: '# 古风\n另一段正文', activate: false });
  assert.equal(dupName.name, '古风 (2)');
  assert.equal(general().prompt, BUILTIN_DEFAULT_SKILL.text);

  const names = general().promptPresets.map(p => p.name);
  assert.deepEqual(names, [...builtinNames, '古风', '古风 (2)']);
});

test('内置 Skill 更新版本后旧正文自动迁移，同版本保留用户编辑', () => {
  const oldText = '旧版成人尺度正文';
  const legacy = setup({
    general: {
      prompt: oldText, defaultSkillInitialized: true,
      promptPresets: [{ id: 'builtin-default-skill', name: '默认', builtin: true, text: oldText }]
    },
    profiles: [], activeId: null, sessions: []
  });
  const updated = legacy.general().promptPresets.find(p => p.id === 'builtin-default-skill');
  assert.equal(updated.name, '言情文风');
  assert.equal(updated.text, BUILTIN_SKILLS.find(p => p.id === updated.id).text);
  assert.doesNotMatch(updated.text, /成人尺度|情欲张力|身体反应/);
  assert.equal(updated.builtinVersion, 2);
  assert.equal(legacy.general().prompt, updated.text);
  assert.equal(legacy.general().promptPresets.length, BUILTIN_SKILLS.length);

  legacy.api.savePromptPreset({ id: updated.id, name: updated.name, text: '用户自定义改写' });
  const reopened = legacy.open().snapshot().general;
  assert.equal(reopened.promptPresets.find(p=>p.id===updated.id).text, '用户自定义改写');
  assert.equal(reopened.prompt, '用户自定义改写');
});

test('旧备份导入后保留用户提示词并补齐内置默认 Skill', () => {
  const legacy = {
    format: 'mnjs-backup', version: 1,
    general: { prompt: '旧版用户提示词', promptPresets: [{ id: 'old-one', name: '旧套', text: '旧版用户提示词' }] },
    roles: [], sessions: [], personas: [], gallery: [], books: []
  };
  const { store, general } = setup();
  store.importBackupData(legacy, 'replace');
  assert.equal(general().prompt, '旧版用户提示词');
  assert.deepEqual(general().promptPresets.map(p => p.name), [...builtinNames, '旧套']);
  assert.equal(general().promptPresets[0].builtin, true);
});
