// Copyright 2026 Biomathica. Licensed under the Apache License, Version 2.0.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('triplicate', {
  save: (name, text) => ipcRenderer.invoke('save', name, text),
  open: () => ipcRenderer.invoke('open'),
  setDirty: v => ipcRenderer.send('dirty', v),
  onCommand: f => { ipcRenderer.on('command', (_, c) => f(c)); }
});
