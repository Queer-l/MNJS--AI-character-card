const { contextBridge, ipcRenderer } = require('electron');

const actions = [
  'load', 'endpoint', 'saveProfile', 'activateProfile', 'deleteProfile', 'testProfile',
  'exportNovel', 'openNovel', 'syncNovel', 'saveNovelProgress', 'renameNovelChapter', 'downloadNovel', 'editNovel', 'deleteNovel', 'polishNovelChapter',
  'saveGeneral', 'saveAppTheme', 'saveReaderSettings', 'savePersona', 'deletePersona', 'activatePersona',
  'exportBackup', 'importBackup', 'cleanupImages', 'exportRolePng', 'importRoleCard', 'ttsSpeak',
  'saveContext', 'drawRole', 'completeRole', 'repairRole', 'saveRole', 'deleteRole',
  'newSession', 'openSession', 'deleteSession', 'branchSession', 'draft', 'send', 'regenerate', 'selectReply', 'stop',
  'setListingFlag', 'saveSessionDetails'
];

contextBridge.exposeInMainWorld('desk', {
  ...Object.fromEntries(actions.map(action => [action, (...args) => ipcRenderer.invoke(action, ...args)])),
  onGeneration: callback => {
    ipcRenderer.on('generation', (_event, update) => callback(update));
  }
});
