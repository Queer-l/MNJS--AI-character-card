// 在原文上识别片段，最后才生成 HTML。不会把插入的标签拿去做下一轮匹配。
(() => {
  'use strict';
  const labels = {
    speech: '台词|对白|对话', action: '动作|旁白', thought: '心声|内心|心理|独白|内心独白',
    scenery: '环境|景物|环境描写', event: '系统(?:消息|事件|提示|通知)?|事件|任务提示',
    scene: '场景(?:切换|变化)?|转场|地点|时间跳转'
  };
  const prefixes = Object.entries(labels).map(([kind, names]) =>
    [kind, new RegExp('^(?:[【\\[]\\s*(?:'+names+')(?:\\s*[】\\]]|\\s*[：:])|(?:'+names+')\\s*[：:])')]);
  const thought = /^(?:心里|心中|内心|心想|暗想|心道|暗自|os[：:])|(?:心想|心里想|心中暗|心底|不禁想|默默想|暗自想)/i;
  const action = /^(?:(?:他|她|它|我|对方)们?)?(?:又|也|正|忽然|默默|悄悄|轻轻|慢慢|微微|缓缓|轻声|轻|低声|小声|不由得|下意识|随手|笑着|有些|无奈|地){0,3}(?:放下|端起|拿起|抬头|抬眼|抬起|抬手|低头|垂下|垂眸|伸手|收回|握住|推开|拉开|走近|走到|靠近|转身|回头|看向|望向|看着|望着|摸了摸|眨|皱眉|点头|点了点头|摇头|摇了摇头|笑(?!话|死)|微笑|叹|耸肩|沉默|停顿|愣|脸红|咬唇|闭上|凑近|递给|递过|拍拍|拍了拍|抱住|开口|说道|问道)/;
  const scenery = /^(?:窗外|窗边|屋外|门外|远处|街上|街角|夜幕|天空|天边|雨声|雨点|雨水|雨丝|细雨|大雨|风声|微风|晚风|阳光|月光|灯光|烛光|夜色|夕阳|晨光|空气中|四周|周围|房间里|屋内|屋里|树梢|海面|湖面|雪花|雷声|脚步声|钟声|风吹|雨(?:停了|渐|越下|下得|落在))/;
  const labelOf = text => prefixes.find(([,pattern]) => pattern.test(text))?.[0];
  function classify(text, wrapped, town) {
    const value = text.trim();
    if (!value) return '';
    const explicit = labelOf(value);
    if (explicit) return explicit;
    if (!wrapped && /[?？]$/.test(value)) return '';
    if (thought.test(value)) return 'thought';
    if (wrapped && town) return 'action';
    if (action.test(value)) return 'action';
    if (scenery.test(value)) return 'scenery';
    if (/^(?:次日|翌日|第二天|当天|当晚|多年后|片刻后|数日后|几小时后)(?:清晨|早晨|上午|中午|下午|傍晚|晚上|深夜)?[。…]*$/.test(value)) return 'scene';
    return wrapped ? 'thought' : '';
  }

  // 只匹配闭合标记。流式回复里尚未闭合的符号先按原文显示。
  const tokens = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|“[^“”\n]+”|「[^「」\n]+」|『[^『』\n]+』|"[^"\n]+"|（[^（）\n]+）|\([^()\n]+\)/g;
  function render(raw, escape, {town=false, infer=true}={}) {
    const span = (kind, html) => kind ? '<span class="semantic-'+kind+'">'+html+'</span>' : html;
    function prose(text, detect) {
      if (!detect || !text.trim()) return escape(text);
      return text.split(/(?<=[。！？；])/).map(sentence => {
        const kind = classify(sentence, false, town);
        return span(kind, escape(sentence));
      }).join('');
    }
    function inline(line, detect, depth=0, parent='') {
      if (depth >= 3) return escape(line);
      let result = '', offset = 0;
      for (const match of line.matchAll(tokens)) {
        const [part, code, bold, actionText] = match;
        const before = line.slice(offset, match.index);
        result += prose(before, detect);
        offset = match.index + part.length;
        if (code) result += '<code class="md-code">'+escape(code)+'</code>';
        else if (bold) result += '<strong>'+inline(bold, false, depth+1, parent)+'</strong>';
        else if (actionText) result += span('action', inline(actionText, false, depth+1, 'action'));
        else {
          const bracket = part[0]==='（' || part[0]==='(';
          const body = part.slice(1,-1);
          // 保留常见的函数调用、链接与数字备注。
          const literal = bracket && (/^[\d\s.+%/-]+$/.test(body) ||
            (part[0]==='(' && /[\w\]]$/.test(before)));
          const innerVoice = !bracket && thought.test(before.split(/[。！？；]/).at(-1));
          const kind = literal || parent ? '' : bracket ? classify(body,true,town) : innerVoice ? 'thought' : 'speech';
          result += span(kind, escape(part[0])+inline(body,false,depth+1,parent||kind)+escape(part.at(-1)));
        }
      }
      return result+prose(line.slice(offset),detect);
    }
    return String(raw ?? '').split('\n').map(line => {
      if (/^\s*-{3,}\s*$/.test(line)) return '<span class="semantic-rule" role="separator"></span>';
      if (/^>( |$)/.test(line)) return span('quote',inline(line.replace(/^> ?/,''),false));
      const explicit = labelOf(line.trimStart());
      if (explicit) return span(explicit, inline(line,false,0,explicit));
      return inline(line,infer);
    }).join('\n');
  }
  if (typeof module !== 'undefined') module.exports = {render};
  else window.mnjsDialogue = {render};
})();
