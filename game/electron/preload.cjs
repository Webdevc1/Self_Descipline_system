// Lets the game hand a save summary to the desktop shell (read by the Alcom desktop mate).
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('abyssalDesktop', {
  exportSave: json => ipcRenderer.send('abyssal-export', json),
  questsDevice: () => ipcRenderer.invoke('quests-device'),
  quests: body => ipcRenderer.invoke('quests-sync', body),
});
