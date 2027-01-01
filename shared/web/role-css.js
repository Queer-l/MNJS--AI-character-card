// 角色卡可以来自其他人。只从允许的目标和外观属性重建规则，不挂载原始样式表。
(() => {
  'use strict';
  const limit = 8000;
  const example = [
    '.assistant .message-content {',
    '  background: linear-gradient(125deg, #1b3044, #273d56);',
    '  color: #e7f4ff;',
    '  border: 1px solid #577596;',
    '  border-radius: 4px 18px 18px 18px;',
    '  padding: 14px 18px;',
    '}',
    '.user .message-content {',
    '  background: #43354e; color: #fff2fa;',
    '  border: 1px solid #80668d; border-radius: 18px 4px 18px 18px;',
    '}',
    '.semantic-speech { color: #ffdc97; font-weight: 700; }',
    '.semantic-action { color: #95d8da; }',
    '.semantic-thought { color: #d4bcea; }'
  ].join('\n');
  const properties = /^(?:color|background(?:-color|-image)?|border(?:-(?:top|right|bottom|left))?(?:-color|-style|-width)?|border(?:-(?:top|bottom)-(?:left|right))?-radius|(?:box|text)-shadow|font-(?:size|weight|style|family)|line-height|letter-spacing|word-spacing|text-(?:align|decoration|indent)|padding(?:-(?:top|right|bottom|left))?)$/;
  const functions = /^(?:(?:repeating-)?(?:linear|radial|conic)-gradient|rgba?|hsla?|hwb|oklch|oklab|color-mix)$/i;
  const textPart = /^\.(?:semantic-(?:speech|thought|action|scenery|event|scene|quote|rule)|md-(?:code|quote|action))$/;
  function target(selector) {
    if (selector === '.story-box' || selector === '.story-line') return {town:selector};
    const parts = selector.replace(/\s*>\s*/g,' ').split(/\s+/);
    let side = '';
    if (/^(?:\.message)?\.(assistant|user)$/.test(parts[0])) side = '.'+parts.shift().split('.').at(-1);
    else if (parts[0] === '.message') parts.shift();
    const base = '.message'+side+' > ';
    if (parts.length === 1 && ['small','.message-name'].includes(parts[0])) return {chat:base+'small'};
    if (parts[0] === '.message-content') parts.shift();
    if (!parts.length) return {chat:base+'.message-content'};
    if (parts.length !== 1 || !textPart.test(parts[0])) throw new Error('不支持选择器 '+selector);
    return {chat:base+'.message-content '+parts[0],town:side ? '' : '.story-line '+parts[0]};
  }
  function compile(source, supports) {
    if (typeof source !== 'string' || source.length > limit) throw new Error('CSS 最多 8000 个字符');
    const css = source.replace(/\/\*[\s\S]*?\*\//g,' ').trim();
    const block = /\s*([^{}]+)\{([^{}]*)\}/gy;
    const rules = [];
    while (block.lastIndex < css.length) {
      const match = block.exec(css);
      if (!match) throw new Error('请检查第 '+(rules.length+1)+' 条规则的花括号');
      const targets = match[1].split(',').map(s=>target(s.trim()));
      const declarations = [];
      for (const item of match[2].split(';')) {
        if (!item.trim()) continue;
        const colon = item.indexOf(':');
        if (colon < 1) throw new Error('请按「属性: 值;」填写样式');
        const name = item.slice(0,colon).trim().toLowerCase();
        const value = item.slice(colon+1).trim().replace(/\s*!important\s*$/i,'');
        if (!properties.test(name)) throw new Error('不支持属性 '+name);
        const allowed = name==='font-family'
          ? /^[\p{L}\p{N}\s,'"_\-]+$/u.test(value)
          : /^[\w\s.,%#()+/-]+$/.test(value) &&
            [...value.matchAll(/([\w-]+)\s*\(/g)].every(m=>functions.test(m[1]));
        if (!allowed || !supports(name,value)) throw new Error(name+' 的值无效或不受支持');
        declarations.push(name+':'+value+' !important;');
      }
      if (declarations.length) rules.push({targets,body:declarations.join('')});
    }
    return rules;
  }
  const scopes = {chat:'#messages',preview:'.role-bubble-preview',library:'.css-library-preview',town:'.town-story'};
  function resolve(theme,general) {
    if (theme?.customCss && theme.cssEnabled!==false) return theme;
    const preset=general?.cssPresets?.find(p=>p.id===general.activeCssId);
    return preset ? {customCss:preset.css} : null;
  }
  function scoped(rules, scope) {
    const areas = scope==='town' ? ['town'] : scope==='chat' ? ['chat'] : ['chat','town'];
    return rules.map(({targets,body})=>{
      const selectors = areas.flatMap(area=>targets.filter(target=>target[area]).map(target=>scopes[scope]+' '+target[area]));
      return selectors.length ? selectors.join(',')+'{'+body+'}' : '';
    }).join('\n');
  }
  function apply(host,theme,scope) {
    const previous = host.querySelector('style[data-role-css]');
    try {
      const rules = theme?.customCss && theme.cssEnabled!==false
        ? compile(theme.customCss,(name,value)=>CSS.supports(name,value)) : [];
      const css = scoped(rules,scope);
      const story = host.querySelector('[data-story-preview]');
      if (story) story.hidden = !rules.some(rule=>rule.targets.some(target=>target.town?.startsWith('.story-') && !target.chat));
      if (css) {
        const style = previous || document.createElement('style');
        style.dataset.roleCss = scope;
        style.textContent = css;
        if (!previous) host.append(style);
      } else previous?.remove();
      return '';
    } catch (error) {
      if (scope!=='preview') previous?.remove();
      return error.message;
    }
  }
  const api = {apply,compile,scoped,resolve,example,limit};
  if (typeof module !== 'undefined') module.exports = api;
  else window.mnjsRoleCss = api;
})();
