// 界面和两个独立弹窗共用同一份绘图表单，避免关闭角色编辑器时丢失未保存的设置。
window.createArtUI = ({ state, currentPage, escape: esc, call, refresh, render, flash, pageLayout, go, url, selectRoleImage }) => {
  const sizes = { auto: '自动', '1024x1536': '竖幅 · 2:3', '1024x1024': '方形 · 1:1', '1536x1024': '横幅 · 3:2' };
  const qualities = { auto: '自动', low: '低', medium: '中', high: '高' };
  const kinds = { studio: '自由绘图', portrait: '角色立绘', background: '聊天背景', story: '剧情插画', pixel:'大世界像素图' };
  const modes = { studio:'插画模式', pixel:'大世界像素模式' };
  const drafts = { studio:{}, pixel:{} }, previews = {};
  let mode = 'studio', filter = 'all', roleFilter = '', busy = false;
  let pendingScene = null;
  const artOf = id => state().gallery.find(item => item.id === id);
  const profile = id => state().artProfiles.find(p => p.id === id) ?? state().artProfiles.find(p => p.id === state().activeArtId);
  const roleOf = id => state().roles.find(r => r.id === id);
  const options = (table, value) => Object.entries(table).map(([id, label]) =>
    `<option value="${esc(id)}" ${id === value ? 'selected' : ''}>${esc(label)}</option>`).join('');
  const names = items => Object.fromEntries(items.map(p => [p.id, p.name]));
  const btn = (action, label, id = '', css = '') =>
    `<button type="button" data-art="${action}" data-key="${esc(id)}" class="${css}">${esc(label)}</button>`;
  function modal(kind) {
    const d = document.createElement('dialog');
    d.className = 'art-dialog ' + kind;
    document.body.append(d);
    d.addEventListener('close', () => {
      if (!d.open) { d.replaceChildren(); delete d.context; }
    });
    return d;
  }
  const composer = modal('art-composer'), detail = modal('art-detail'), config = modal('art-config');
  function closeTop() {
    const d = [config, detail, composer].find(d => d.open);
    if (d) d.close();
    return !!d;
  }
  const footer = `<p class="form-error" role="alert"></p>`;
  function report(root, message) {
    const line = root?.isConnected && root.querySelector('.form-error');
    if (!line) return flash(message);
    line.textContent = message;
    if (message) line.scrollIntoView({ block: 'nearest' });
  }

  function settings() {
    return `<div class="settings-card" id="art-settings">
      <div class="settings-heading"><div><h2>绘图模型</h2><p>OpenAI 图片接口 · 单独保存密钥</p></div>
        ${btn('configure','＋ 新增绘图模型','','primary')}</div>
      ${state().artProfiles.map(p => `<article class="profile">
        <div class="profile-title"><h3>${esc(p.name)}</h3>${p.id === state().activeArtId ? '<span class="tag enabled">默认绘图</span>' : ''}</div>
        <div class="profile-details">${esc(p.model)} · ${sizes[p.size]} · 质量${qualities[p.quality]}</div>
        <div class="profile-url">${esc(p.address)}</div>
        <div class="profile-actions">${p.id !== state().activeArtId ? btn('default','设为默认',p.id) : ''}
          ${btn('test','试画一张',p.id)}${btn('configure','编辑',p.id)}${btn('remove-profile','删除',p.id,'danger')}</div>
      </article>`).join('') || '<p class="muted">配置后可在应用广场绘图、为角色生成立绘，或长按消息生成插画。</p>'}
    </div>`;
  }

  function parameters(p = {}, pixel = false) {
    return `<div class="art-pair">
      <label>画幅<select name="size" ${pixel?'disabled':''}>${options(sizes, pixel?'1024x1536':p.size)}</select></label>
      <label>质量<select name="quality">${options(qualities, p.quality)}</select></label>
    </div>`;
  }

  function configure(id) {
    const p = id ? profile(id) : { address: 'https://api.openai.com/v1', model: 'gpt-image-2.5-flare', name: 'OpenAI 绘图' };
    config.innerHTML = `<form data-art-form="profile">
      <h2>${id ? '编辑' : '新增'}绘图模型</h2>
      <input type="hidden" name="id" value="${esc(id)}">
      <label>配置名称<input required name="name" maxlength="60" value="${esc(p.name)}"></label>
      <label>接口地址<input type="url" required name="address" value="${esc(p.address)}"></label>
      <small class="muted">填写包含 /v1 的基础地址。文生图和参考图会分别使用 /images/generations 和 /images/edits。</small>
      <label>绘图模型<input required name="model" maxlength="160" value="${esc(p.model)}"></label>
      <label>绘图 API Key<input type="password" name="key" autocomplete="new-password" ${id ? 'placeholder="留空保留，换地址请重新填写"' : 'required'}></label>
      ${parameters(p)}
      <label>默认画风<input name="style" maxlength="300" value="${esc(p.style)}" placeholder="可留空，如水彩插画"></label>
      <label>超时（秒）<input type="number" required name="timeout" min="30" max="600" value="${p.timeout || 180}"></label>
      ${footer}<footer>${btn('close','取消')}<button class="primary">保存配置</button></footer>
    </form>`;
    config.showModal();
  }

  function drawForm(context) {
    const p = profile(context.profileId);
    const role = context.role;
    const pixel = context.kind === 'pixel';
    return `<form data-art-form="draw" data-kind="${context.kind}" class="art-form">
      <div class="art-row"><strong>绘图模型</strong>${btn('configure','＋ 添加模型')}</div>
      <select aria-label="绘图模型" name="profileId" required>${options(names(state().artProfiles),p?.id) || '<option value="">请先添加绘图模型</option>'}</select>
      <small class="muted art-service">${p ? esc(p.model + ' · ' + new URL(p.address).host) : '也可以在「设置 → 模型配置」管理绘图服务'}</small>
      ${context.kind === 'studio' || pixel ? `<label>${pixel?'指定角色':'角色（可选）'}<select name="roleId" ${pixel?'required':''}><option value="">${pixel?'请选择角色卡':'不指定角色'}</option>${options(names(state().roles),role?.id)}</select></label>` : ''}
      ${pixel && !state().roles.length ? '<small class="muted">请先在应用广场创建或导入一张角色卡。</small>' : ''}
      <label>${pixel?'角色外观':'画面描述'}<textarea name="prompt" maxlength="8000" required rows="${context.target ? 8 : 5}" placeholder="${pixel?'填写发型、服装、配色和标志性配饰…':'描述人物、环境、光线和镜头…'}">${esc(context.prompt)}</textarea></label>
      ${pixel ? '<small class="muted">选择角色会带入外观和封面。可修改描述或移除参考图。自动加入四向移动、交谈与休息的像素图排版要求。</small>' : `<div class="art-row">${btn('improve','AI 优化提示词')}<small class="muted">调用${context.target ? '当前对话' : '全局对话'}模型</small></div>
      <label>画风<input name="style" maxlength="300" list="art-styles" placeholder="选择或输入画风" value="${esc(context.style ?? p?.style)}"></label>
      `}
      ${parameters({ ...p, ...context },pixel)}
      <section class="art-reference">
        <div class="art-row"><strong>参考图</strong><small class="muted">可选 · 仅上传所选图片</small></div>
        <div class="actions">
          <label class="art-upload">选择本地图片<input name="upload" type="file" accept="image/png,image/jpeg,image/webp"></label>
          <button type="button" data-art="use-role" ${role?.cover?.key || context.localCover ? '' : 'hidden'}>使用角色封面</button>
        </div>
        <div class="art-ref-preview"></div>
      </section>
      ${footer}
      <p class="muted">仅将上方描述、${pixel?'像素图排版要求':'画风'}和已选参考图发给绘图服务。每次生成 1 张，可能产生费用。</p>
      <div class="art-controls"><button class="primary" type="submit">${pixel?'生成像素图':'生成图片'}</button>${btn('cancel','取消生成')}</div>
    </form>`;
  }
  const list = document.createElement('datalist');
  list.id = 'art-styles';
  list.innerHTML = ['日系二次元','精致厚涂','国风古韵','仙侠幻想','写实摄影','像素艺术','水彩插画','半写实','韩系插画'].map(s => `<option value="${s}"></option>`).join('');
  document.body.append(list);

  function resultPanel(item, roleField) {
    return `<section class="art-preview">
      ${item ? `<button type="button" class="art-result" data-art="detail" data-key="${esc(item.id)}">
        <img src="${esc(url(item.image.key))}" alt="查看生成图片"></button>
        <div class="actions">${roleField ? btn('apply',roleField === 'background' ? '用作聊天背景' : '用作角色封面',item.id,'primary') : ''}
          ${btn('detail',item.kind==='pixel'?'预览动画与应用':'查看详情',item.id)}${btn('save','下载原图',item.id)}${btn('use-result','用作参考图',item.id)}</div>` :
        `<div class="art-blank"><svg viewBox="0 0 64 64" aria-hidden="true"><rect x="6" y="10" width="52" height="44" rx="8"/><circle cx="41" cy="23" r="5"/><path d="M6 44l14-14 14 14 7-7 17 13"/></svg>
          <strong>画面预览</strong><small>生成后自动保存至画廊</small></div>`}
      <div class="art-wait" role="status">绘图中… 可以离开页面，完成后到画廊查看</div>
    </section>`;
  }
  function syncBusy() {
    for (const form of document.querySelectorAll('[data-art-form="draw"]')) {
      if (form.closest('[data-art-studio]') && !Object.hasOwn(form,'refSource') && drafts[mode].source) {
        reference(form,drafts[mode].source).catch(err=>{ if (form.isConnected) report(form,err.message); });
      }
      const drawing = busy || !!pendingScene;
      form.querySelector('[type="submit"]').disabled = drawing || !form.elements.profileId.value;
      form.querySelector('[data-art="cancel"]').hidden = !drawing;
      form.closest('.art-layout').classList.toggle('drawing', drawing);
    }
  }
  function studioContents() {
    const draft = drafts[mode];
    const context = { ...draft, kind: mode, role: roleOf(draft.roleId) };
    return drawForm(context) + resultPanel(artOf(previews[mode]));
  }
  function studio() {
    return pageLayout(`<button data-page="plaza">‹ 广场</button><h1>绘图工作台</h1><button data-page="gallery">画廊</button>`,
      `<label class="art-mode">绘图模式<select data-art-mode>${options(modes,mode)}</select></label>
      <div class="art-layout" data-art-studio>${studioContents()}</div>`);
  }
  function switchMode(value) {
    if (!Object.hasOwn(modes,value) || mode===value) return;
    const layout=document.querySelector('[data-art-studio]');
    remember(layout.querySelector('form'));
    const previous=drafts[mode];
    mode=value;
    if (mode==='pixel' && !Object.hasOwn(drafts.pixel,'prompt')) {
      const role=roleOf(previous.roleId);
      drafts.pixel={profileId:previous.profileId,quality:previous.quality,roleId:role?.id,
        prompt:pixelAppearance(role),source:role?.cover?.key};
    }
    layout.innerHTML=studioContents();
    syncBusy();
  }
  function openComposer(context) {
    composer.context = context;
    composer.innerHTML = `<div class="art-row"><h2>${esc(context.title)}</h2>${btn('close','关闭')}</div>
      <div class="art-layout">${drawForm(context)}${resultPanel()}</div>`;
    if (!composer.open) composer.showModal();
    composer.scrollTop=0;
    syncBusy();
  }

  function appearance(role) {
    if (!role) return '';
    return [role.name, role.appearance || role.prompt?.slice(0, 1200)].filter(Boolean).join('，');
  }
  function pixelAppearance(role) {
    return role ? [role.name,role.appearance || role.description].filter(Boolean).join('，') : '';
  }
  async function pixelComposer(role,item,redraw=false) {
    if (!state().roles.length) throw new Error('请先创建或导入一张角色卡');
    const draft=drafts.pixel;
    const profileId=composer.open ? composer.querySelector('form').elements.profileId.value : draft.profileId;
    openComposer({title:kinds.pixel,kind:'pixel',role,profileId,prompt:item?.prompt ?? pixelAppearance(role),
      quality:item?.quality || draft.quality || profile(profileId)?.quality || 'auto'});
    const form=composer.querySelector('form');
    const key=redraw ? item.image.key : role?.cover?.key;
    if (key) {
      try { await reference(form,key); }
      catch (err) { if (form.isConnected) report(form,'参考图加载失败，请重新选择。'+err.message); }
    }
  }
  function story(session, index) {
    const message = session.messages[index];
    const previous = session.messages.slice(Math.max(0, index - 4), Math.max(0, index)).map(m => m.text.slice(-400)).join('\n');
    const reply = message?.role === 'user' ? session.messages[index + 1] : message;
    const live = roleOf(session.character?.id);
    const role = session.character && { ...session.character, appearance: live?.appearance || session.character.appearance,
      cover: live?.cover ?? session.character.cover };
    const text = message?.text ?? role.greeting;
    const prompt = ['绘制一个完整的故事镜头，画面内不要文字或对话框。', appearance(role),
      previous && '前情（仅作背景）：\n' + previous, '当前画面：\n' + text.slice(0, 4700)].filter(Boolean).join('\n');
    openComposer({ title: '生成剧情插画', kind: 'story', prompt, role, chatId: session.profileId,
      target: { sessionId: session.id, index, variant: reply?.activeVariant ?? 0 } });
  }
  function drawRoleImage(form, roleField) {
    const fields = form.elements;
    const role = { id: form.dataset.id, name: fields.name.value, prompt: fields.prompt.value, appearance: fields.appearance.value,
      cover: artOf(fields.cover.dataset.artId)?.image || roleOf(form.dataset.id)?.cover };
    const background = roleField === 'background';
    const kind = background ? 'background' : 'portrait';
    const prompt = background
      ? '绘制适合聊天阅读的场景背景，光线柔和，中央留白，不出现人物、文字或界面元素。\n' + fields.greeting.value.slice(0, 1200)
      : '单人角色立绘，全身构图，背景简洁，不添加文字。\n' + appearance(role);
    openComposer({ title: '生成' + kinds[kind], kind, size: background ? '1536x1024' : '1024x1536',
      role, roleForm: form, roleField, localCover: fields.cover.files[0], prompt });
  }

  // 上传前重新编码，避免把角色卡 PNG 内嵌的设定、对话等元数据发给服务商。
  async function reference(form, source) {
    const revision = form.refRevision = (form.refRevision || 0) + 1;
    form.refSource = source;
    remember(form);
    form.reference = '';
    form.querySelector('.art-ref-preview').replaceChildren();
    if (!source) { form.refPending = false; return; }
    form.refPending = true;
    const image = new Image();
    try {
      if (source instanceof File) {
        if (source.size > 8 * 1024 * 1024) throw new Error('参考图不能超过 8 MB');
        image.src = await new Promise((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(reader.result);
          reader.onerror=()=>reject(new Error('无法读取参考图'));
          reader.readAsDataURL(source);
        });
      } else image.src = await call('artAction','reference',source);
      await image.decode();
      const canvas = document.createElement('canvas');
      const ratio = Math.min(1, 1536 / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * ratio));
      canvas.height = Math.max(1, Math.round(image.height * ratio));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      if (revision !== form.refRevision) return;
      const encoded = canvas.toDataURL('image/jpeg',0.91);
      form.reference = encoded.split(',')[1];
      form.querySelector('.art-ref-preview').innerHTML = `<img src="${encoded}" alt="参考图">${btn('clear-ref','移除参考图')}`;
    } finally {
      if (revision === form.refRevision) form.refPending = false;
    }
  }

  // 只使用当前分支、当前候选的自动插画。删除作品或切换候选时自然回退。
  function background(session) {
    if (!session.storyBackground) return;
    const links = session.illustrations || [];
    for (let i = links.length - 1; i >= 0; i--) {
      const link = links[i], message = session.messages[link.index];
      if (!message || link.variant !== (message.activeVariant ?? 0)) continue;
      const item = artOf(link.id);
      if (item?.autoBackground) return item.image;
    }
  }

  function illustrations(session, index) {
    if (index === undefined) return '';
    const msg = session.messages[index];
    const reply = msg?.role === 'user' ? session.messages[index + 1] : msg;
    const items = (session.illustrations || []).filter(link => link.index === index && link.variant === (reply?.activeVariant ?? 0))
      .map(link => artOf(link.id)).filter(Boolean);
    const pending = pendingScene?.sessionId === session.id && pendingScene.index === index &&
      pendingScene.variant === (reply?.activeVariant ?? 0);
    if (!items.length && !pending) return '';
    return `<section class="art-strips">${items.map(item => `<button type="button" data-art="detail" data-key="${esc(item.id)}">
      <img loading="lazy" alt="查看剧情插画" src="${esc(url(item.image.key))}"></button>`).join('')}
      ${pending ? `<span role="status">剧情背景绘制中… ${btn('cancel','取消绘图')}</span>` : ''}</section>`;
  }
  function gallery() {
    const items = state().gallery.filter(item => (filter === 'all' || (filter === 'favorite' ? item.favorite : item.kind === filter))
      && (!roleFilter || item.roleId === roleFilter));
    const roles = Object.fromEntries(state().gallery.filter(g => g.roleId).map(g => [g.roleId,roleOf(g.roleId)?.name || g.roleName || '未命名']));
    return pageLayout(`<button data-page="plaza">‹ 广场</button><h1>画廊</h1><button data-page="studio">去绘图</button>`,
      `<div class="art-grid">${items.map(g => `<article>
        <button class="art-tile" data-art="detail" data-key="${esc(g.id)}"><img loading="lazy" decoding="async" alt="查看原图" src="${esc(url(g.image.key))}">
        <strong>${esc(g.roleName || kinds[g.kind])}</strong><small>${esc(g.prompt)}</small></button>
        <button class="art-heart" data-art="favorite" data-key="${esc(g.id)}" aria-label="收藏" aria-pressed="${!!g.favorite}">${g.favorite ? '★' : '☆'}</button>
      </article>`).join('')}</div>${items.length ? '' : '<div class="empty">此处还没有作品</div>'}`,
      { tools: `<div class="art-filters"><select aria-label="作品类型" data-art-filter>${options({ all:'全部作品',favorite:'我的收藏',...kinds },filter)}</select>
        <select aria-label="关联角色" data-art-role>${options({'':'所有角色',...roles},roleFilter)}</select>
        <small>${items.length} 张</small></div>` });
  }
  function showDetail(id) {
    const item = artOf(id);
    if (!item) return;
    const pixel=item.kind==='pixel';
    const role=roleOf(item.roleId);
    detail.dataset.id = id;
    detail.innerHTML = `<div class="art-row"><h2>${esc(kinds[item.kind])}</h2>${btn('close','关闭')}</div>
      ${pixel ? `<section class="art-sheet">
        <div class="art-row"><strong>${esc(role?.name || item.roleName)} · 动画预览</strong><small>4 列 × 6 行 · 每帧 48 × 48</small></div>
        <div class="art-frames" role="status">正在去底色并对齐 24 帧…</div>
        <small class="muted">请检查六组动作是否完整、方向正确。应用后会替换该角色在所有大世界的像素形象，保留原封面。</small>
        <div class="actions" hidden>${role ? btn('apply-pixel','应用到「'+role.name+'」',id,'primary') : '<small>原角色卡已删除</small>'}${btn('save-pixel','下载透明 PNG',id)}</div>
        <output></output></section><details><summary>查看生成原图</summary>` : ''}
      <img class="art-full" alt="生成原图" src="${esc(url(item.image.key))}">${pixel?'</details>':''}
      <div class="actions">${btn('favorite',item.favorite ? '★ 已收藏' : '☆ 收藏',id)}${btn('save','下载原图',id)}
       ${btn('reuse','复用提示词',id)}${btn('redraw','参考此图重绘',id)}</div>
      <p class="muted">${esc(item.model)} · ${esc(sizes[item.size])} · ${esc(qualities[item.quality])} · ${item.usedReference ? '参考图 · ' : ''}${esc(new Date(item.createdAt).toLocaleString())}</p>
      <details><summary>绘图提示词</summary><p class="art-prompt">${esc(item.prompt)}${item.style ? '\n画风：' + esc(item.style) : ''}</p></details>
      ${!pixel && state().roles.length ? `<label>应用到角色<select name="assign"><option value="">选择角色</option>${options(names(state().roles),item.roleId)}</select></label>
        ${btn('cover','设为角色封面',id)}` : ''}
      ${footer}<footer>${btn('delete','从画廊删除',id,'danger')}</footer>`;
    if (!detail.open) detail.showModal();
    detail.scrollTop=0;
    if (pixel) loadSheet(detail.querySelector('.art-sheet'),item);
  }
  async function loadSheet(section,item) {
    const frames=section.querySelector('.art-frames');
    try {
      const source=await call('artAction','reference',item.image.key);
      if (!section.isConnected) return;
      const sheet=await window.artPixels.prepare(source);
      if (!section.isConnected) return;
      await window.artPixels.preview(frames,sheet);
      section.sheet=sheet;
      section.querySelector('.actions').hidden=false;
    } catch (err) {
      if (!section.isConnected) return;
      frames.textContent='无法预览动画';
      section.nextElementSibling.open=true;
      report(detail,err.message);
    }
  }
  function updatePreview(form, item) {
    const layout = form.closest('.art-layout');
    const c = composer.contains(form) ? composer.context : {};
    layout.querySelector('.art-preview').outerHTML = resultPanel(item, c.roleField);
    layout.querySelector('.art-preview').scrollIntoView({ block: 'nearest' });
  }
  function formData(form) {
    const {upload, ...input} = Object.fromEntries(new FormData(form));
    return input;
  }
  function remember(form) {
    if (!form?.closest('[data-art-studio]')) return;
    drafts[mode] = { ...formData(form), roleText: form.roleText ?? drafts[mode].roleText, source:form.refSource };
  }
  function displayArt(item, target = item.target) {
    const data = state();
    if (item && !artOf(item.id)) data.gallery = [item, ...data.gallery];
    if (!target) return;
    const { sessionId, index, variant } = target;
    const session = data.sessions.find(s => s.id === sessionId);
    if (!session) return;
    if (item && !session.illustrations?.some(link => link.id === item.id)) {
      session.illustrations = [...(session.illustrations || []), { index, variant, id:item.id }];
    }
    if (currentPage() !== 'chat' || document.querySelector('#composer')?.dataset.id !== sessionId) return;
    const article = document.querySelector('#messages [data-anchor="' + index + '"]');
    if (!article) return;
    const box = article.parentElement;
    const mark = window.mnjsReading.locate(box);
    article.querySelector('.art-strips')?.remove();
    article.insertAdjacentHTML('beforeend', illustrations(session,index));
    window.mnjsReading.restore(box,mark);
  }

  function sceneUpdate({ target, pending, item, error }) {
    pendingScene = pending ? target : null;
    syncBusy();
    displayArt(item, target);
    if (item && currentPage() === 'gallery') render();
    if (error) flash('剧情背景未更新：' + error);
  }

  async function generate(form) {
    if (busy || pendingScene) return;
    if (form.refPending) throw new Error('参考图读取中，请稍候');
    const context = composer.contains(form) ? composer.context : {kind:form.dataset.kind};
    const params = formData(form);
    if (!params.prompt.trim()) throw new Error('请填写画面描述');
    remember(form);
    busy = true;
    syncBusy();
    try {
      const item = await call('drawImage', { ...params, kind: context.kind, target: context.target,
        reference: form.reference || undefined, roleId: params.roleId ?? context.role?.id });
      displayArt(item);
      if (!context.target && !context.roleForm) previews[context.kind] = item.id;
      if (!form.isConnected && currentPage()==='studio' && mode===context.kind) {
        form=document.querySelector('[data-art-studio] form') || form;
      }
      if (form.isConnected) {
        updatePreview(form,item);
        if (item.kind==='pixel' && (!composer.open || composer.contains(form)) && !detail.open && !config.open) showDetail(item.id);
      }
      else {
        if (currentPage() === 'gallery') render();
        flash('图片已生成，可到画廊查看');
      }
    } finally {
      busy = false;
      syncBusy();
    }
  }

  document.addEventListener('submit', async event => {
    const form = event.target;
    if (!form.dataset.artForm) return;
    event.preventDefault();
    report(form,'');
    try {
      if (form.dataset.artForm === 'draw') return await generate(form);
      const id = await call('saveArtProfile',formData(form));
      await refresh();
      config.close();
      if (currentPage() === 'mine') render();
      for (const other of document.querySelectorAll('[data-art-form="draw"]')) {
        other.elements.profileId.innerHTML = options(names(state().artProfiles),id);
        other.elements.profileId.dispatchEvent(new Event('change',{bubbles:true}));
      }
      syncBusy();
    } catch (err) { report(form,err.message); }
  });

  document.addEventListener('input', event => {
    if (event.target.form?.dataset.artForm === 'draw') remember(event.target.form);
  });
  document.addEventListener('change', async event => {
    const el = event.target, form = el.form;
    if (el.matches('[data-art-mode]')) return switchMode(el.value);
    if (el.matches('[data-art-filter]')) { filter = el.value; return render(); }
    if (el.matches('[data-art-role]')) { roleFilter = el.value; return render(); }
    if (form?.dataset.artForm !== 'draw') return;
    try {
      if (el.name === 'profileId') {
        const p = profile(el.value);
        form.querySelector('.art-service').textContent = p.model + ' · ' + new URL(p.address).host;
        for (const k of ['size','quality','style']) {
          if (form.elements[k] && !form.elements[k].disabled) form.elements[k].value = p[k];
        }
      }
      if (el.name === 'roleId') {
        const role = roleOf(el.value);
        form.querySelector('[data-art="use-role"]').hidden = !role?.cover?.key;
        if (form.dataset.kind==='pixel') {
          if (composer.contains(form)) composer.context.role=role;
          form.elements.prompt.value=pixelAppearance(role);
          return await reference(form,role?.cover?.key);
        }
        const old = form.roleText ?? (composer.contains(form) ? undefined : drafts[mode].roleText);
        if (old && form.elements.prompt.value.startsWith(old)) form.elements.prompt.value = form.elements.prompt.value.slice(old.length);
        form.roleText = role ? appearance(role) + '\n' : '';
        form.elements.prompt.value = form.roleText + form.elements.prompt.value;
        await reference(form,null);
      }
      if (el.name === 'upload' && el.files[0]) {
        const file = el.files[0];
        el.value = '';
        await reference(form,file);
      }
      remember(form);
    } catch (err) { report(form,err.message); }
  });

  async function act(button) {
    const action = button.dataset.art, id = button.dataset.key;
    const form = button.form || button.closest('.art-layout')?.querySelector('form');
    const c = composer.contains(button) ? composer.context : {};
    if (action === 'close') return button.closest('dialog').close();
    if (action === 'configure') return configure(id);
    if (action === 'role-image') return drawRoleImage(form, id);
    if (action === 'test') return openComposer({ title:'测试绘图', kind:'studio', profileId:id,
      prompt:'清晨窗边的一盆薄荷，柔和自然光，浅色背景。', quality:'low', size:'1024x1024' });
    if (action === 'cancel') return call('cancelImage');
    if (action === 'detail') return showDetail(id);
    if (action === 'apply-pixel' || action === 'save-pixel') {
      const section=button.closest('.art-sheet');
      const item=artOf(id);
      if (!section.sheet || !item) throw new Error('请重新打开像素图预览');
      if (action === 'save-pixel') return call('artAction','downloadPixel',id,item.roleId,section.sheet);
      const role=roleOf(item.roleId);
      if (!role) throw new Error('关联的角色卡已不存在');
      if (role.pixel?.startsWith('data:') && role.pixel!==section.sheet && !button.dataset.confirm) {
        button.dataset.confirm='yes';
        button.textContent='确认替换已有自定义形象';
        return;
      }
      await call('artAction','applyPixel',id,role.id,section.sheet);
      role.pixel=section.sheet;
      button.hidden=true;
      section.querySelector('output').textContent='已更新「'+role.name+'」的大世界形象';
      return;
    }
    if (action === 'clear-ref') return reference(form,null);
    if (action === 'use-result') return reference(form,artOf(id).image.key);
    if (action === 'use-role') {
      const role = c.kind === 'studio' ? roleOf(form.elements.roleId?.value) : c.role || roleOf(form.elements.roleId?.value);
      return reference(form,c.localCover || role?.cover?.key);
    }
    if (action === 'improve') {
      const prompt = form.elements.prompt;
      const old = prompt.value;
      const text = await call('improveArtPrompt',old,c.chatId);
      if (prompt.value !== old) throw new Error('描述已修改，保留当前内容');
      prompt.value = text;
      remember(form);
      return;
    }
    if (action === 'apply') {
      selectRoleImage(c.roleForm, c.roleField, { artItem: artOf(id) });
      composer.close();
      return;
    }
    if (action === 'reuse' || action === 'redraw') {
      const item = artOf(id);
      detail.close();
      if (item.kind==='pixel') return pixelComposer(roleOf(item.roleId),item,action==='redraw');
      if (!composer.open) {
        openComposer({ title:'再次绘制', kind:'studio', role:roleOf(item.roleId),
          prompt:item.prompt, style:item.style, size:item.size, quality:item.quality });
      }
      const draw = composer.querySelector('form');
      draw.elements.prompt.value = item.prompt;
      draw.elements.style.value = item.style;
      if (action === 'redraw') await reference(draw,item.image.key);
      return;
    }
    if (action === 'save') return call('artAction','download',id);
    if (action === 'delete' || action === 'remove-profile') {
      const text = action === 'delete' ? '删除后相关对话和分支也会移除此插画，已用作封面的图片保留。' : '确定删除此绘图配置和密钥？';
      button.parentElement.innerHTML = `<span>${text}</span>${btn('confirm-'+action,'确认删除',id,'danger')}${btn('undo','取消',id)}`;
      return;
    }
    if (action === 'undo') return detail.open ? showDetail(id) : render();
    if (action === 'default' || action === 'confirm-remove-profile') {
      await call(action === 'default' ? 'useArtProfile' : 'removeArtProfile',id);
    } else if (action === 'favorite' || action === 'cover' || action === 'confirm-delete') {
      await call('artAction',action === 'confirm-delete' ? 'delete' : action,id,detail.querySelector('select')?.value);
      if (action === 'confirm-delete') {
        for (const key of Object.keys(previews)) if (previews[key]===id) delete previews[key];
        detail.close();
        for (const node of document.querySelectorAll('.art-result')) {
          if (node.dataset.key === id) node.closest('.art-preview').outerHTML = resultPanel();
        }
        roleFilter = '';
      }
      if (action === 'cover') { detail.close(); flash('已设为角色封面'); }
    } else return;
    await refresh();
    if (detail.open) showDetail(id);
    if (currentPage() !== 'studio') render();
  }
  document.addEventListener('click', async event => {
    if (event.target.matches('.art-full')) event.target.classList.toggle('zoom');
    const button = event.target.closest('[data-art]');
    if (!button || button.disabled) return;
    const root = button.closest('dialog, .art-layout');
    button.disabled = true;
    try { await act(button); }
    catch (err) { report(root,err.message); }
    finally { button.disabled = false; }
  });
  return { settings, studio, gallery, story, illustrations, background, sceneUpdate, closeTop, syncBusy };
};
