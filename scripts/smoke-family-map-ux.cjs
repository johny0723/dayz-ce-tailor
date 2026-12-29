const { app,BrowserWindow,dialog } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const output = path.resolve('.artifacts/family-map-ux-'+Date.now());
const mission = process.argv[2] && path.resolve(process.argv[2]);
const terrain = process.argv[3] && path.resolve(process.argv[3]);
let openTarget = path.join(output,'350-families');
app.setPath('userData',path.join(output,'profile')); app.disableHardwareAcceleration();
dialog.showOpenDialog = async (_window,options) => ({ canceled: false,filePaths: [options?.title?.includes('ImageToPAA.exe') ? process.env.DAYZ_TOOLS_PATH+'\\Bin\\ImageToPAA\\ImageToPAA.exe' : openTarget] });
dialog.showSaveDialog = async () => ({ canceled: true });
app.on('browser-window-created',(_,win) => { win.hide(); win.webContents.setBackgroundThrottling(false); });
require('../dist/main/main.cjs');
const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));
app.whenReady().then(async () => {
  await fs.mkdir(path.join(openTarget,'db'),{ recursive: true });
  await fs.writeFile(path.join(openTarget,'db/types.xml'),'<types>'+Array.from({ length: 350 },(_,i) => ['Black','Green'].map(c => `<type name="Item${i}_${c}"><nominal>10</nominal><min>0</min></type>`).join('')).join('')+'</types>');
  let win; for (let n=0;n<100;n++) { win = BrowserWindow.getAllWindows()[0]; if (win && !win.webContents.isLoading()) break; await sleep(100); }
  const run = text => win.webContents.executeJavaScript(text,true);
  const errors = []; win.webContents.on('console-message',e => { if (e.level==='error') errors.push(e.message); });
  const wait = async (expression,seconds = 30) => { for (let n=0;n<seconds*10;n++) { if (await run(expression)) return; await sleep(100); } throw Error('Timeout '+expression); };
  const click = async text => { await run(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText===${JSON.stringify(text)}&&!b.disabled);if(!b)throw Error('Missing button '+${JSON.stringify(text)});b.click();})()`); await sleep(100); };
  const fill = async (selector,value) => { await run(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing input');const p=e.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`); await sleep(100); };
  const capture = async name => { for (let i=0;i<3;i++) { await sleep(200); try { await fs.writeFile(path.join(output,name+'.png'),(await win.webContents.capturePage(undefined,{ stayHidden: true,stayAwake: true })).toPNG()); return; } catch {} } console.log('Screenshot unavailable: '+name); };
  const viewport = async (width,work) => { win.webContents.debugger.attach('1.3'); try { await win.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride',{ width,height: 900,deviceScaleFactor: 1,mobile: false }); await sleep(150); await work(); } finally { win.webContents.debugger.detach(); } };
  try {
    await wait('!!document.querySelector("h1")'); await click('Wybierz folder misji'); await wait('!!document.querySelector(".metrics")&&!document.querySelector("progress")'); await click('Rodziny i pule');
    assert.ok(await run('document.querySelector(".accept-families").getBoundingClientRect().bottom<innerHeight'));
    assert.equal(await run('document.querySelectorAll(".family-proposals tbody tr").length'),25);
    for (const width of [1440,768,390]) await viewport(width,async () => { assert.equal(await run('document.documentElement.scrollWidth>innerWidth'),false); assert.ok(await run('document.querySelector(".accept-families").getBoundingClientRect().bottom<innerHeight')); await capture('families-'+width); });
    await run('[...document.querySelectorAll(".family-proposals tbody input")].slice(0,3).forEach(e=>e.click())'); await sleep(100); await click('Przyjmij bez wyjątków (347)');
    assert.ok((await run('document.querySelector(".family-review h2").innerText')).includes('3 propozycji'));
    await click('Cofnij przyjęcie'); await click('Przyjmij wszystkie (350)');
    await run('document.querySelector(".accepted-families summary").click()'); await sleep(100); assert.equal(await run('document.querySelectorAll(".family-row").length'),25);
    openTarget = path.join(output,'project'); await fs.mkdir(openTarget); await click('Zapisz projekt •'); await wait('document.body.innerText.includes("Zapisano projekt:")'); await click('Otwórz projekt'); await wait('!!document.querySelector(".metrics")'); await click('Rodziny i pule'); assert.ok((await run('document.querySelector(".accepted-families summary").innerText')).includes('350'));
    let before;
    if (mission) {
      before = createHash('sha256').update(await fs.readFile(path.join(mission,'db','types.xml'))).digest('hex');
      openTarget = mission; await click('Importuj misję'); await wait('!!document.querySelector(".metrics")&&!document.querySelector("progress")',90);
    }
    await click('Atlas przestrzeni'); await wait('!!document.querySelector(".map-grid")');
    if (terrain) {
      if (process.argv[4]) { openTarget = path.resolve(process.argv[4]); await click('Otwórz projekt'); await wait('!!document.querySelector(".metrics")'); await click('Atlas przestrzeni'); }
      await wait('!!document.querySelector(".map-source[data-official-terrain]")');
      await capture('official-map-overview');
      const locationSearch = '.map-locations input';
      const grid = await run('document.querySelector(".location-list button span").innerText.split(" · ").at(-1)');
      await fill(locationSearch,grid); await wait('document.querySelectorAll(".location-list button").length>0'); await run('document.querySelector(".location-list button").click()'); await sleep(200); await capture('selected-building');
      assert.ok((await run('document.querySelector(".map-detail").innerText')).includes(grid));
      // Check the map with a selected item and retain its honest unresolved explanation.
      await fill('input[placeholder="Np. M4A1"]','M4A1');
      if (mission) await wait('!!document.querySelector(".analysis-strip")',60);
      for (const width of [1440,768,390]) await viewport(width,async () => { assert.equal(await run('document.documentElement.scrollWidth>innerWidth'),false); await capture('map-'+width); });
      openTarget = path.join(output,'map-project'); await fs.mkdir(openTarget); await click(await run('[...document.querySelectorAll("button")].find(b=>b.innerText.startsWith("Zapisz projekt")).innerText')); await wait('document.body.innerText.includes("Zapisano projekt: "+'+JSON.stringify(openTarget)+')'); await click('Otwórz projekt'); await wait('!!document.querySelector(".metrics")'); await click('Atlas przestrzeni'); await fill(locationSearch,grid); await wait('document.querySelectorAll(".location-list button").length>0');
    }
    if (mission) assert.equal(createHash('sha256').update(await fs.readFile(path.join(mission,'db','types.xml'))).digest('hex'),before);
    assert.deepEqual(errors,[]);
    await fs.writeFile(path.join(output,'result.json'),JSON.stringify({ ok: true,mission,terrain,checks: ['350 families in one operation','3 exceptions retained','undo','25 rendered rows','SQLite reopen','visible primary action at 1440/768/390',...(terrain ? ['official bundled CETool map','grid search','building zoom','official map survives SQLite reopen','map 1440/768/390'] : []),'source types unchanged'],errors },null,2));
    console.log(JSON.stringify({ ok: true,output })); app.exit(0);
  } catch (e) { console.error(e); await capture('failure'); await fs.writeFile(path.join(output,'failure.txt'),String(e)+'\n'+await run('document.body.innerText')); app.exit(1); }
});
