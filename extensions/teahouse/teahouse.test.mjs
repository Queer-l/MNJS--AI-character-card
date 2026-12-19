import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createStoreWithStorage } from '../../shared/core/store.mjs';
import { registerPlugins } from '../../shared/core/plugins.mjs';
import { start, report, settleTeaDay, saveCode, restoreCode } from './teahouse.mjs';

const role = {name:'小叶', prompt:'温柔的琴师', tags:['商人']};
const plan = {stock:[3,3,3], style:1, expand:false};
test('特长、客流、定价、口碑、扩建和预算校验', () => {
  const state = start(role);
  assert.equal(report(state).giftName, '慧眼');
  assert.equal(report(start({ name: '小舟', prompt: '山野剑客' })).limit, 10);
  const day = settleTeaDay(state, plan, () => 0.5);
  assert.equal(day.coins, 50 - 24 + 3 * (5 + 7 + 9));
  assert.equal(day.fame, 2);
  const discount = settleTeaDay(state, { ...plan, style: 0 }, () => 0.5);
  assert.equal(discount.fame, 3);
  const premium = settleTeaDay(state, { ...plan, style: 2 }, () => 0.5);
  assert.deepEqual(premium.ledger[0].sales, [3, 1, 1]);
  assert.equal(premium.fame, 0);
  for (const change of [{stock:[0,0,0]}, {stock:[4,4,4]}, {stock:[1.1,2,3]},
    {stock:[-1,2,3]}, {stock:[1,,2]}, {style:3}, {expand:true}]) {
    assert.throws(() => settleTeaDay(state, {...plan, ...change}));
  }
  assert.throws(() => settleTeaDay({...state, coins:1}, plan), /不足/);
  const built = settleTeaDay(day, {...plan, expand:true});
  assert.equal(report(built).limit, 12);
  assert.equal(built.ledger[1].expense, 52);
  assert.throws(() => settleTeaDay(built, {...plan, expand:true}), /扩建/);
});

test('每一天都能用存档码重算相同账目，拒绝损坏和不同掌柜的存档码', () => {
  let game = start(role);
  for (let day = 0; day < 7; day++) {
    game = settleTeaDay(game, {...plan, style:day % 3, expand:day === 1});
    const code = saveCode(role,game);
    assert.deepEqual(restoreCode(role,code),game);
    assert.throws(() => restoreCode({...role,name:'另一位'},code));
    assert.throws(() => restoreCode(role,code.slice(0,-1)));
  }
  assert.equal(report(game).complete,true);
  assert.throws(() => settleTeaDay(game,plan), /已经结束/);
});

for (const [platform,suffix] of [['pc','PC'],['android','Android']]) {
  test(platform + ' 独立包可导入、选卡、打开和卸载', async () => {
    const bytes = Uint8Array.from(readFileSync(new URL('./渡口茶寮-' + suffix + '.json',import.meta.url))).buffer;
    const store = createStoreWithStorage({read:()=>null,write(){}},{},randomUUID);
    const id = store.saveRole({...role,tags:'商人'});
    const api = {};
    registerPlugins((name,fn)=>{api[name]=fn;},{store,platform,launch:p=>p.document});
    const plugin = api.installPlugin({bytes});
    assert.equal(plugin.rolePicker,'single');
    assert.equal(api.listPlugins()[0].page,undefined);
    const doc = await api.openPlugin(plugin.id,id);
    assert.match(doc,/id="mnjs-role"/);
    assert.match(doc,/runTeaHouse/);
    assert.match(doc,/data:image\/jpeg;base64,/);
    assert.ok(!doc.includes('window.desk'));
    api.uninstallPlugin(plugin.id);
    assert.deepEqual(api.listPlugins(),[]);
  });
}
