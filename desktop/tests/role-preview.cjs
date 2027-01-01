const {app, BrowserWindow, ipcMain, contextBridge, ipcRenderer} = require('electron');
if (process.type === 'renderer') {
  contextBridge.exposeInMainWorld('desk', {
    load: () => ipcRenderer.invoke('sample'),
    onGeneration() {}
  });
} else {
  const path = require('node:path');
  const {randomUUID} = require('node:crypto');
  const {createStoreWithStorage} = require('../../shared/core/store.mjs');
  const {createWorkspace} = require('../../shared/core/workspace.mjs');
  const store = createStoreWithStorage({read:()=>null,write(){}},
    {isEncryptionAvailable:()=>true,encrypt:value=>value,decrypt:value=>value},randomUUID);
  const api = {};
  createWorkspace({store}).register((name,handler)=>{ api[name] = handler; });
  const state = api.load();
  state.general.welcomeDismissed = true;
  state.roles = Array.from({length:23}, (_, index)=>({
    id:String(index),name:'测试'+index,description:'介绍',prompt:'设定',tags:[index%2?'甲':'乙'],
    favorite:index===1,pinned:index===22,cover:{key:'preset:backgrounds/study.svg'}
  }));
  state.general.cssPresets.push({id:'sample',name:'测试',css:'.assistant {background: #010203}'});
  ipcMain.handle('sample',()=>({value:state}));
  app.setPath('userData',path.resolve(__dirname,'../.build/role-preview-test'));
  app.disableHardwareAcceleration();
  async function verify(){
    const find = selector=>document.querySelector(selector);
    const check = (condition,label)=>{if(!condition) throw new Error(label)};
    const input = (control,value)=>{
      control.value=value;
      control.dispatchEvent(new Event('input',{bubbles:true}));
    };
    const cards = ()=>Array.from(document.querySelectorAll('.role-card')).map(card=>card.dataset.id);
    const wait = ()=>new Promise(resolve=>setTimeout(resolve,280));
    await wait();
    check(cards().length===10 && cards()[0]==='22','first page '+cards());
    check(find('.role-card img').loading==='lazy','lazy');
    check(find('.role-pagination').scrollWidth <= find('.role-pagination').clientWidth+1, 'pager overflow');
    check(find('.role-pagination').getBoundingClientRect().top >= find('.role-grid').getBoundingClientRect().bottom, 'pager below cards');
    const logo = find('.roles-header .roles-logo');
    await logo.decode();
    const bounds = logo.getBoundingClientRect();
    const header = find('.roles-header').getBoundingClientRect();
    check(bounds.width > 0 && Math.abs(bounds.right-header.right) < 2 && Math.abs(bounds.top-header.top) < 2, 'logo top right');
    check(bounds.left >= find('.roles-header > div').getBoundingClientRect().right, 'logo clear of title');
    find('[data-action="role-page"][data-id="2"]').click();
    check(cards()[0]==='9' && cards().length===10,'next');
    find('.role-pagination button:last-child').click();
    check(cards().length===3,'last');
    input(find('[name="pageNumber"]'),'2');
    find('.role-page-jump').requestSubmit();
    check(cards()[0]==='9','jump');
    find('#list-favorites').click();
    check(cards().join(',')==='1','favorite');
    find('#list-favorites').click();
    find('[data-action="role-tag"][data-id="甲"]').click();
    check(cards().length===10 && cards()[0]==='1','tag');
    input(find('#list-query'),'测试11');
    check(cards().join(',')==='11','search');
    await wait();
    const cover=find('.role-card img');
    for(let count=0; count<6 && !cover.naturalWidth; count++) await wait();
    check(cover.naturalWidth>0,'cover '+cover.outerHTML+JSON.stringify(cover.getBoundingClientRect()));
    find('.role-card').click();
    find('[data-action="role-edit"]').click();
    find('[data-step="3"]').click();
    const css = find('[name="roleCss"]');
    const color=()=>getComputedStyle(find('.role-bubble-preview .assistant .message-content')).backgroundColor;
    input(css,'.assistant {background: #123456}');
    check(color()==='rgb(18, 52, 86)','css '+color());
    input(css,css.value+' .user {');
    check(color()==='rgb(18, 52, 86)' && !css.validity.valid,'incomplete');
    input(css,'.assistant {background: #123456}');
    input(find('[data-css-source]'),'sample');
    check(color()==='rgb(1, 2, 3)' && css.value.includes('#123456'),'preset');
    find('[data-action="role-css-load"]').click();
    check(css.value.includes('#010203'),'load');
    input(css,'.story-line {color: #010203}');
    check(find('[data-story-preview]').offsetHeight>0,'story');
    check(find('.role-step-body').scrollWidth <= find('.role-step-body').clientWidth+1,'editor overflow');
    find('#editor').close();
    await wait();
    find('[data-page="mine"]').click();
    await wait();
    input(find('#css-choice'),'sample');
    check(getComputedStyle(find('.css-library-preview .assistant .message-content')).backgroundColor==='rgb(1, 2, 3)','library');
    find('[data-action="css-new"]').click();
    input(find('[name="css"]'),'.assistant {background: #135}');
    check(color()==='rgb(17, 51, 85)','css editor');
    return 'OK '+innerWidth;
  }
  app.whenReady().then(async()=>{
    for(const width of [1180,390]){
      const win=new BrowserWindow({width,height:760,show:false,webPreferences:{preload:__filename,sandbox:false,backgroundThrottling:false,offscreen:true}});
      win.webContents.on('console-message', (_event,details)=>{if(details.level==='error') console.log(details.message)});
      await win.loadFile(path.resolve(__dirname,'../../shared/web/index.html'));
      console.log(await win.webContents.executeJavaScript('('+verify.toString()+')()'));
      win.destroy();
    }
    app.exit(0);
  }).catch(error=>{console.error(error);app.exit(1)});
  app.on('window-all-closed',()=>{});
  setTimeout(()=>app.exit(2),20000);
}
