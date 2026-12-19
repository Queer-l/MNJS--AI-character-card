import { readFileSync, writeFileSync } from 'node:fs';

const read = (name, encoding = 'utf8') => readFileSync(new URL(name, import.meta.url), encoding);
const html = `<style>:root{--scene:url("data:image/jpeg;base64,${read('scene.jpg', 'base64')}")}
${read('teahouse.css')}</style>
<main></main><dialog></dialog>
<script type="module">
${read('teahouse.mjs')}
${read('teahouse-ui.js')}
</script>`;

for (const [platform, suffix] of [['pc', 'PC'], ['android', 'Android']]) {
  const manifest = {
    format: 'mnjs-plugin', apiVersion: 1, platform, id: 'westbank.teahouse',
    name: '渡口茶寮', version: '1.0.0', rolePicker: 'single',
    description: '选一张角色卡当掌柜，七日经营渡口小店。全程离线，退出前请复制存档码。',
    image: 'data:image/png;base64,' + read('icon.png', 'base64'), html
  };
  const bytes = Buffer.from(JSON.stringify(manifest));
  if (bytes.length > 256 * 1024) throw new Error('插件包超过 256 KB');
  const name = '渡口茶寮-' + suffix + '.json';
  writeFileSync(new URL(name, import.meta.url), bytes);
  console.log(name, bytes.length);
}
