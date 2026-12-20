const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gravel', {
  ask: (prompt, opts) => ipcRenderer.invoke('ask', prompt, opts),
  reset: () => ipcRenderer.invoke('reset'),
  cancel: () => ipcRenderer.invoke('cancel'),
  checkLogin: () => ipcRenderer.invoke('check-login'),
  setClickable: (on) => ipcRenderer.send('set-clickable', on),
  hold: (reason, on) => ipcRenderer.send('hold', reason, on),
  dragStart: () => ipcRenderer.send('drag-start'),
  dragEnd: () => ipcRenderer.invoke('drag-end'),
  hop: () => ipcRenderer.send('hop'),
  menu: () => ipcRenderer.send('menu'),
  sizeChanged: (name) => ipcRenderer.send('size-changed', name),
  sleepState: (state) => ipcRenderer.send('sleep-state', state),
  idleSeconds: () => ipcRenderer.invoke('idle-seconds'),
  quit: () => ipcRenderer.send('quit'),
  on: (channel, fn) => ipcRenderer.on(channel, (_e, ...args) => fn(...args)),
});
