const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gravel', {
  ask: (prompt) => ipcRenderer.invoke('ask', prompt),
  reset: () => ipcRenderer.invoke('reset'),
  cancel: () => ipcRenderer.invoke('cancel'),
  setClickable: (on) => ipcRenderer.send('set-clickable', on),
  hold: (reason, on) => ipcRenderer.send('hold', reason, on),
  dragStart: () => ipcRenderer.send('drag-start'),
  dragEnd: () => ipcRenderer.invoke('drag-end'),
  hop: () => ipcRenderer.send('hop'),
  menu: () => ipcRenderer.send('menu'),
  quit: () => ipcRenderer.send('quit'),
  on: (channel, fn) => ipcRenderer.on(channel, (_e, ...args) => fn(...args)),
});
