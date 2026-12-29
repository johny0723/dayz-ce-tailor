const { app,BrowserWindow,dialog } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const output = path.resolve('.artifacts/cetool-maps-'+Date.now());
let openTarget;
app.setPath('userData',path.join(output,'profile')); app.disableHardwareAcceleration();
dialog.showOpenDialog = async () => ({ canceled: false,filePaths: [openTarget] });
dialog.showSaveDialog = async () => ({ canceled: true });
app.on('browser-window-created',(_,win) => { win.hide(); win.webContents.setBackgroundThrottling(false); });
require('../dist/main/main.cjs');
const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));
app.whenReady().then(async () => {
  await fs.mkdir(output,{ recursive: true }); let win;
  for (let n=0;n<100;n++) { win = BrowserWindow.getAllWindows()[0]; if (win && !win.webContents.isLoading()) break; await sleep(100); }
  const errors = [],blocked = [];
  win.webContents.on('console-message',e => { if (e.level==='error') errors.push(e.message); });
  // Assert that the installed assets work with all external network traffic blocked.
  win.webContents.session.webRequest.onBeforeRequest({ urls: ['http://*/*','https://*/*'] },(details,callback) => { blocked.push(details.url); callback({ cancel: true }); });
  const run = text => win.webContents.executeJavaScript(text,true);
  const wait = async expression => { for (let n=0;n<300;n++) { if (await run(expression)) return; await sleep(100); } throw Error('Timeout '+expression); };
  const click = async text => { await run(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText===${JSON.stringify(text)}&&!b.disabled);if(!b)throw Error('Missing button '+${JSON.stringify(text)});b.click();})()`); await sleep(100); };
  const fill = async (selector,value) => { await run(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing input');const p=e.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`); await sleep(100); };
  const capture = async name => { await sleep(200); await fs.writeFile(path.join(output,name+'.png'),(await win.webContents.capturePage(undefined,{ stayHidden: true,stayAwake: true })).toPNG()); };
  const checks = [];
  try {
    await wait('!!document.querySelector("h1")');
    for (const [index,id] of ['chernarusplus','enoch','sakhal'].entries()) {
      openTarget = path.join(output,'mission.'+id); await fs.mkdir(path.join(openTarget,'db'),{ recursive: true });
      await fs.writeFile(path.join(openTarget,'db','types.xml'),'<types><type name="Item"><nominal>1</nominal><min>0</min></type></types>');
      await fs.writeFile(path.join(openTarget,'mapgrouppos.xml'),'<map><group name="Land_House" pos="6000 0 2500" rpy="0 0 0"/></map>');
      await click(index ? 'Importuj misję' : 'Wybierz folder misji'); await wait('!!document.querySelector(".metrics")&&!document.querySelector("progress")'); await click('Atlas przestrzeni');
      await wait(`!!document.querySelector('.map-source[data-official-terrain="${id}"]')`);
      const loaded = await run(`new Promise(resolve=>{const i=new Image();i.onload=()=>resolve({width:i.naturalWidth,height:i.naturalHeight});i.onerror=()=>resolve(null);i.src=new URL('cetool/${id}.jpg',document.baseURI).href;})`);
      assert.equal(loaded.width,id==='enoch' ? 4096 : 2048); assert.equal(loaded.height,loaded.width);
      assert.equal(await run(`!!document.querySelector('input[type="file"]')`),false);
      assert.equal(await run('typeof window.atlas.importTerrainMap'),'undefined');
      const text = await run('document.body.innerText');
      for (const removed of ['Podkład satelitarny / własna mapa','Wczytaj satelitę z plików DayZ','ImageToPAA','Pochodzenie obrazu','Kalibracja obrazu']) assert.equal(text.includes(removed),false,removed);
      await capture(id); checks.push('automatic offline '+id);
    }
    if (process.argv[2]) {
      openTarget = path.resolve(process.argv[2]); await click('Otwórz projekt'); await wait('!!document.querySelector(".metrics")'); await click('Atlas przestrzeni');
      await wait(`!!document.querySelector('.map-source[data-official-terrain="chernarusplus"]')`);
      assert.equal((await run('document.body.innerText')).includes('Lokalne pliki DayZ:'),false);
      await capture('legacy-project-official-map'); checks.push('legacy project uses official CETool instead of stored custom pixels');
    }
    const chosen = process.argv[2] ? 'sakhal' : 'enoch';
    await fill('select[aria-label="Teren CETool"]',chosen);
    await wait(`!!document.querySelector('.map-source[data-official-terrain="${chosen}"]')`);
    openTarget = path.join(output,'project'); await fs.mkdir(openTarget); await click('Zapisz projekt •'); await wait('document.body.innerText.includes("Zapisano projekt:")');
    await click('Otwórz projekt'); await wait('!!document.querySelector(".metrics")'); await click('Atlas przestrzeni');
    await wait(`!!document.querySelector('.map-source[data-official-terrain="${chosen}"]')`); checks.push('official terrain choice survives SQLite reopen');
    for (const width of [1440,768,390]) { win.webContents.debugger.attach('1.3'); try { await win.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride',{ width,height: 900,deviceScaleFactor: 1,mobile: false }); await sleep(100); assert.equal(await run('document.documentElement.scrollWidth>innerWidth'),false); await capture('map-'+width); } finally { win.webContents.debugger.detach(); } }
    assert.deepEqual(errors,[]); assert.deepEqual(blocked,[]);
    await fs.writeFile(path.join(output,'result.json'),JSON.stringify({ ok: true,checks,externalRequests: blocked,errors },null,2)); console.log(JSON.stringify({ ok: true,output })); app.exit(0);
  } catch (e) { console.error(e); try { await capture('failure'); } catch {} await fs.writeFile(path.join(output,'failure.txt'),String(e)+'\n'+await run('document.body.innerText')); app.exit(1); }
});
