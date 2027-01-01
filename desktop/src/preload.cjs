/**
 * @file Electron 预加载脚本（运行在隔离上下文中）。
 * 通过 contextBridge 向渲染进程安全暴露白名单 IPC 接口 window.desk。
 */
const { contextBridge, ipcRenderer } = require('electron');

const actions = [
  'pixelTactics',
  'saveTown', 'townActivity', 'townDining', 'townPublicContext', 'tradeTown', 'townMarket', 'giftTown', 'castTown', 'reelTown', 'townFarm', 'deleteTown', 'townDecision', 'townPlot', 'cancelTown',
  'saveArtProfile', 'useArtProfile', 'removeArtProfile', 'drawImage', 'cancelImage', 'artAction', 'improveArtPrompt',
  'load', 'endpoint', 'saveProfile', 'activateProfile', 'deleteProfile', 'testProfile',
  'exportNovel', 'openNovel', 'syncNovel', 'saveNovelProgress', 'renameNovelChapter', 'downloadNovel', 'editNovel', 'deleteNovel', 'polishNovelChapter',
  'saveGeneral', 'saveAppTheme', 'saveWelcomeState', 'saveReaderSettings', 'savePersona', 'deletePersona', 'activatePersona',
  'savePromptPreset', 'importSkill', 'activatePromptPreset', 'deletePromptPreset', 'setSessionPrompt',
  'saveCssPreset', 'activateCssPreset', 'deleteCssPreset',
  'exportBackup', 'importBackup', 'cleanupImages', 'exportRolePng', 'importRoleCard', 'ttsSpeak',
  'saveContext', 'summarizeNow', 'drawRole', 'completeRole', 'repairRole', 'saveRole', 'deleteRole',
  'newSession', 'openSession', 'deleteSession', 'branchSession', 'rewindSession', 'draft', 'recoverReply', 'send', 'regenerate', 'continueReply', 'selectReply', 'stop',
  'setListingFlag', 'saveSessionDetails', 'setSessionProfile',
  'loadWerewolf', 'startWerewolf', 'playWerewolf',
  'loadUndercover', 'startUndercover', 'playUndercover',
  'townWerewolf', 'townUndercover',
  'generateMoments',
  'startBattle', 'playBattle',
  'loadRoulette', 'openRoulette', 'saveRouletteTemplate', 'selectRouletteTemplate',
  'previewRouletteTemplate', 'exportRouletteJson', 'exportRoulettePng',
  'deleteRouletteTemplate', 'deleteRouletteSimulation',
  'startRoulette', 'playRoulette', 'publishRouletteBook', 'expandRouletteChapter',
  'listPlugins', 'previewPlugin', 'installPlugin', 'openPlugin', 'uninstallPlugin', 'generateBallArenaStats', 'ballArenaPortraits'
];

contextBridge.exposeInMainWorld('desk', {
  pluginPlatform: 'pc',
  ...Object.fromEntries(actions.map(action => [action, (...args) => ipcRenderer.invoke(action, ...args)])),
  onGeneration: callback => {
    ipcRenderer.on('generation', (_event, update) => callback(update));
  }
});
