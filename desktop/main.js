// Copyright 2026 Biomathica. Licensed under the Apache License, Version 2.0.
// The desktop window. The page has no access to files; it can only ask for the save and open dialogs below.
'use strict';
const { app, BrowserWindow, Menu, dialog, ipcMain, session, shell } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { SOURCES, CONTACT } = require('../app/js/plan.js');

const PAGE = path.join(__dirname, '..', 'app', 'index.html');
const LINKS = new Set([...Object.values(SOURCES).map(s => s.url), CONTACT.url]);
let win = null, dirty = false;
const send = c => win && win.webContents.send('command', c);

function menu() {
  const item = (label, command, accelerator) => ({ label, accelerator, click: () => send(command) });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'File', submenu: [item('New plan', 'new', 'CmdOrCtrl+N'), item('Open plan', 'open', 'CmdOrCtrl+O'), item('Open the example', 'example'), { type: 'separator' }, item('Save plan', 'save', 'CmdOrCtrl+S'), item('Save layout (CSV)', 'csv'), item('Print', 'print', 'CmdOrCtrl+P'), { type: 'separator' }, { role: 'quit' }] },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'Plate', submenu: [item('Shuffle', 'shuffle', 'CmdOrCtrl+R')] },
    { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { label: 'Help', submenu: [item('Contact us', 'contact'), { label: 'About Triplicate', click: () => dialog.showMessageBox(win, { type: 'info', title: 'About Triplicate', message: `Triplicate ${app.getVersion()}`, detail: 'Made by Biomathica, contact@biomathica.com. Free and open source under the Apache License 2.0.\n\nYour plans stay on this computer. The app never sends them anywhere.' }) }] }
  ]));
}

function open() {
  win = new BrowserWindow({ width: 1380, height: 860, minWidth: 760, minHeight: 560, show: false, backgroundColor: '#ffffff', icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false } });
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { if (LINKS.has(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('close', e => {
    if (!dirty) return;
    const pick = dialog.showMessageBoxSync(win, { type: 'warning', buttons: ['Close without saving', 'Keep working'], defaultId: 1, cancelId: 1, message: 'Your changes to this plan are not saved.' });
    if (pick === 1) e.preventDefault();
  });
  win.on('closed', () => { win = null; });
  win.loadFile(PAGE);
}

const fromPage = e => win && e.sender === win.webContents;
ipcMain.on('dirty', (e, v) => { if (fromPage(e)) dirty = v === true; });
ipcMain.handle('save', async (e, name, text) => {
  if (!fromPage(e) || typeof name !== 'string' || typeof text !== 'string') return null;
  const ext = name.endsWith('.csv') ? 'csv' : 'json';
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), path.basename(name)), filters: [{ name: ext === 'csv' ? 'Plate layout' : 'Triplicate plan', extensions: [ext] }] });
  if (r.canceled || !r.filePath) return null;
  await fs.writeFile(r.filePath, text, 'utf8');
  return path.basename(r.filePath);
});
ipcMain.handle('open', async e => {
  if (!fromPage(e)) return null;
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Triplicate plan', extensions: ['json'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  const { size } = await fs.stat(r.filePaths[0]);
  return size > 1e6 ? '' : fs.readFile(r.filePaths[0], 'utf8'); // a real plan is a few kilobytes
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((_, permission, done) => done(permission === 'clipboard-sanitized-write'));
    session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_, done) => done({ cancel: true })); // offline by design
    menu(); open();
  });
  app.on('window-all-closed', () => app.quit());
}
