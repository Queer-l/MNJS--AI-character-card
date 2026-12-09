const { contextBridge, ipcRenderer } = require('electron');

const actions = [
  'load', 'endpoint', 'saveProfile', 'activateProfile', 'deleteProfile', 'testProfile',
  'saveGeneral', 'saveContext', 'saveRole', 'deleteRole', 'newSession', 'openSession', 'deleteSession', 'draft', 'send', 'stop'
];

contextBridge.exposeInMainWorld('desk', {
  ...Object.fromEntries(actions.map(action => [action, (...args) => ipcRenderer.invoke(action, ...args)])),
  onGeneration: callback => {
    ipcRenderer.on('generation', (_event, update) => callback(update));
  }
});
