import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import map from '../web/town-map.js';

test('每种树的树冠都画在自己的画布上，雨伞使用独立画布', () => {
  const window = { matchMedia: () => ({ matches: false }) };
  const document = {
    createElement() {
      const rects = [];
      const context = { translate() {}, fillRect(x, y, w, h) { rects.push({ x, y, w, h }); } };
      return { rects, getContext: () => context };
    }
  };
  runInNewContext(readFileSync(new URL('../web/town-art.js', import.meta.url), 'utf8'), { window, document });
  const trees = map.objects.filter(o => o.type === 'tree');
  const art = window.createTownArt({ width: 0, height: 0, objects: trees });
  for (const tree of new Map(trees.map(o => [o.variant, o])).values()) {
    const { rects } = art.sprite(tree);
    // 以树根为原点，树干只延伸到 -24，树冠在上方且宽于树干。
    assert.ok(rects.some(r => r.y < -24 && r.x < -5 && r.x + r.w > 5), '缺少树冠，类型 ' + tree.variant);
  }
  let umbrella;
  art.umbrella({ drawImage(sprite) { umbrella = sprite; } }, 'player');
  assert.ok(umbrella.rects.length);
  assert.ok(trees.every(tree => art.sprite(tree) !== umbrella));
});
