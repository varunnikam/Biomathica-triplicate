// Copyright 2026 Biomathica. Licensed under the Apache License, Version 2.0.
// Opens the real desktop app and uses it. Pass the path of a packaged app to check that instead.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { _electron } = require('playwright-core');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'triplicate-')), packed = process.argv[2];
  const flags = process.platform === 'linux' && process.getuid() === 0 ? ['--no-sandbox'] : [];
  const app = await _electron.launch(packed ? { executablePath: packed, args: flags } : { args: [...flags, path.join(__dirname, '..')], executablePath: require('electron') });
  const errors = [], page = await app.firstWindow();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await page.waitForSelector('#plate svg');
  assert.equal(await page.evaluate(() => typeof require), 'undefined', 'the page must not reach Node');

  // answer the system dialogs from here
  const answer = (method, value) => app.evaluate(({ dialog }, [m, v]) => { dialog[m] = m.endsWith('Sync') ? () => v : async () => v; }, [method, value]);
  const command = c => app.evaluate(({ BrowserWindow }, x) => BrowserWindow.getAllWindows()[0].webContents.send('command', x), c);
  const plan = path.join(dir, 'plan.json'), csv = path.join(dir, 'layout.csv');

  await page.fill('#title', 'Check');
  await page.fill('[data-n=n]', '5');
  await answer('showSaveDialog', { canceled: false, filePath: plan });
  await command('save');
  await page.waitForFunction(() => document.getElementById('toast').textContent.includes('plan.json'));
  assert.equal(JSON.parse(fs.readFileSync(plan, 'utf8')).n, 5);
  await answer('showSaveDialog', { canceled: false, filePath: csv });
  await page.click('[data-do=csv]');
  await page.waitForFunction(() => document.getElementById('toast').textContent.includes('layout.csv'));
  assert.equal(fs.readFileSync(csv, 'utf8').split('\r\n').length, 1 + 5 * 96);

  await command('new');
  await page.waitForFunction(() => document.getElementById('title').value === '');
  await answer('showOpenDialog', { canceled: false, filePaths: [plan] });
  await page.click('[data-do=open]');
  await page.waitForFunction(() => document.getElementById('title').value === 'Check');
  assert.equal(await page.inputValue('[data-n=n]'), '5');

  // links go only to the listed sources, and in the normal browser
  await app.evaluate(({ shell }) => { global.opened = []; shell.openExternal = async u => { global.opened.push(u); }; });
  await page.evaluate(() => { window.open('https://doi.org/10.1371/journal.pbio.2005282'); window.open('https://example.com/'); });
  await page.waitForTimeout(200);
  assert.deepEqual(await app.evaluate(() => global.opened), ['https://doi.org/10.1371/journal.pbio.2005282']);
  assert.equal(await page.evaluate(() => fetch('https://example.com/').then(() => 'reached', () => 'blocked')), 'blocked');
  errors.splice(0, errors.length, ...errors.filter(e => !/example\.com/.test(e))); // the blocked request above is expected

  // Contact us: from the menu and the button, and the address goes to the mail program
  await app.evaluate(({ Menu }) => { Menu.getApplicationMenu().items.find(i => i.label === 'Help').submenu.items.find(i => i.label === 'Contact us').click(); });
  await page.waitForSelector('#contact[open]');
  await page.click('#mail');
  await page.waitForTimeout(200);
  assert.equal((await app.evaluate(() => global.opened)).pop(), 'mailto:contact@biomathica.com?subject=Triplicate');
  await page.click('[data-do=closeContact]');
  await page.click('[data-do=contact]');
  if (process.env.SHOT_CONTACT) await page.screenshot({ path: process.env.SHOT_CONTACT });
  await page.click('[data-do=copyAddress]');
  await page.waitForFunction(() => document.getElementById('toast').textContent === 'Copied contact@biomathica.com');
  assert.equal(await app.evaluate(({ clipboard }) => clipboard.readText()), 'contact@biomathica.com');
  assert.equal(await page.$('#contact[open]'), null);

  // unsaved changes keep the window open until the person agrees
  await page.fill('#title', 'Changed');
  await answer('showMessageBoxSync', 1);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await answer('showMessageBoxSync', 0);
  assert.deepEqual(errors, []);
  await app.close();
  fs.rmSync(dir, { recursive: true });
  console.log('Desktop app: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
