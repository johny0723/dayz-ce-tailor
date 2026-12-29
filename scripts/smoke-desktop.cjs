const { app, BrowserWindow, dialog } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const output = path.resolve('.artifacts/gui-smoke-' + Date.now());
const mission = process.env.CE_ATLAS_TEST_MISSION || path.resolve('tests/fixtures/mission-alpha');
let openTarget = mission;
let saveTarget = path.join(output,'export');
app.setPath('userData',path.join(output,'electron-profile'));
app.disableHardwareAcceleration();
dialog.showOpenDialog = async () => ({ canceled: false,filePaths: [openTarget] });
dialog.showSaveDialog = async () => ({ canceled: false,filePath: saveTarget });
app.on('browser-window-created',(_event,win) => win.hide());
require('../dist/main/main.cjs');
const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));
app.whenReady().then(async () => {
  await fs.mkdir(output,{ recursive: true });
  let win;
  for (let n = 0; n < 100; n++) { win = BrowserWindow.getAllWindows()[0]; if (win && !win.webContents.isLoading()) break; await sleep(100); }
  const errors = [];
  win.webContents.on('console-message',event => { if (event.level === 'error') errors.push(event.message); });
  const evaluate = expression => win.webContents.executeJavaScript(expression,true);
  async function waitFor(expression,seconds=15) {
    for (let n = 0; n < seconds * 10; n++) { if (await evaluate(expression)) return; await sleep(100); }
    throw new Error('Timeout: ' + expression + '\n' + await evaluate('document.body.innerText'));
  }
  async function click(text) {
    const buttons = await evaluate(`Array.from(document.querySelectorAll('button')).map(b=>({text:b.innerText,disabled:b.disabled}))`);
    assert.ok(buttons.some(b => b.text === text && !b.disabled),'Button absent: ' + text);
    await evaluate(`Array.from(document.querySelectorAll('button')).find(b => b.innerText === ${JSON.stringify(text)}).click()`);
  }
  async function fill(selector,value) {
    await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await sleep(100);
  }
  async function capture(name) { await sleep(200); try { await fs.writeFile(path.join(output,name + '.png'),(await win.webContents.capturePage()).toPNG()); } catch {} }
  try {
    await waitFor('!!document.querySelector("h1")');
    assert.equal(await evaluate('typeof window.atlas.importMission'),'function');
    assert.equal(await evaluate('typeof window.require'),'undefined');
    await capture('welcome');
    await click('Wybierz folder misji');
    await waitFor('!!document.querySelector(".metrics")');
    await waitFor('!document.querySelector("progress")');
    assert.ok(!(await evaluate('document.body.innerText')).includes('No such built-in module'));
    await capture('overview');
    await fill('#new-set','Próba GUI'); await click('Utwórz set');
    await waitFor('!!document.querySelector(".types-table")');
    await fill('input[placeholder="Np. AKM, Canteen…"]',mission.includes('mission-alpha') ? 'Canteen' : '');
    const cell = await evaluate('!!document.querySelector(".numeric-input:not(:disabled)")');
    assert.ok(cell,'No editable type');
    await fill('.numeric-input:not(:disabled)','18');
    await evaluate('document.querySelector(".numeric-input:not(:disabled)").focus(); document.querySelector(".numeric-input:not(:disabled)").blur()');
    await waitFor('document.querySelectorAll(".rule-list>div").length===1');
    const editedName = await evaluate('document.querySelector(".types-table tbody tr td:nth-child(2) strong").innerText');
    await capture('types');
    await click('Atlas przestrzeni');
    await waitFor('!!document.querySelector(".map-grid")'); await capture('map');
    await evaluate(`(()=>{const e=document.querySelector('select[aria-label="Analiza przedmiotu"]');e.value=e.options[1].value;e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await waitFor('!!document.querySelector(".analysis-strip")'); await capture('spatial-analysis');
    await click('Rodziny i pule');
    await waitFor('!!document.querySelector(".family-review")');
    await evaluate('document.querySelector(".accept-families").click()'); await new Promise(resolve => setTimeout(resolve,100)); await evaluate('document.querySelector(".accepted-families summary").click()');
    await waitFor('document.querySelectorAll(".family-row").length>0');
    await fill('.pool-form input','Pula testowa'); await click('Utwórz pulę');
    await waitFor('!!document.querySelector(".pool-result")');
    assert.equal(await evaluate('Array.from(document.querySelectorAll(".pool-result tbody td:nth-child(2)")).reduce((s,e)=>s+Number(e.innerText.replace(/\\s/g,"")),0)'),1);
    await capture('families');
    await click('Dane i zależności'); await waitFor('document.body.innerText.includes("Odwołania konfiguracji")');
    const catalog = path.join(output,'catalog'); await fs.mkdir(catalog);
    await fs.writeFile(path.join(catalog,'atlas-package.json'),JSON.stringify({ format:1,id:'smoke-catalog',kind:'catalog',name:'Smoke catalog',revision:'r1',gameVersion:'synthetic',source:'UI test',license:'CC0',entries:[],catalog:'classes.json' }));
    await fs.writeFile(path.join(catalog,'classes.json'),'[{"name":"SmokeClass"}]');
    openTarget = catalog; await click('Dołącz folder pakietu');
    await waitFor('document.body.innerText.includes("Smoke catalog")');
    saveTarget = path.join(output,'project.zip'); await click('Eksportuj projekt ZIP');
    await waitFor('!Array.from(document.querySelectorAll("button")).find(b=>b.innerText==="Eksportuj projekt ZIP").disabled');
    assert.ok((await fs.stat(saveTarget)).size>0);
    await capture('packages');
    await click('Wdrożenia lokalne'); await waitFor('document.body.innerText.includes("Lokalny kontroler serwera")'); await capture('deployment');
    await evaluate('Array.from(document.querySelectorAll("summary")).find(e=>e.innerText==="Potwierdzenie gotowości serwera").click()');
    await waitFor('!!document.querySelector("details[open]")');
    assert.equal(await evaluate('Array.from(document.querySelectorAll("label")).find(e=>e.innerText.startsWith("Minimalny czas działania")).querySelector("input").value'),'1');
    await capture('deployment-readiness');
    await click('Źródła misji'); await waitFor('!!document.querySelector(".file-name")');
    await evaluate('document.querySelector(".file-name").click()');
    await waitFor('!!document.querySelector("pre") && document.querySelector("pre").innerText.length>30');
    await capture('sources');
    await click('Harmonogram'); await waitFor('!!document.querySelector(".schedule-form")');
    await click('Dodaj okno'); await waitFor('document.body.innerText.includes("Usuń okno")');
    await capture('schedule');
    openTarget = path.join(output,'project'); await fs.mkdir(openTarget);
    await click('Zapisz projekt •'); await waitFor('document.body.innerText.includes("Zapisano projekt:")');
    saveTarget = path.join(output,'export');
    await click('Eksportuj wydanie'); await waitFor('document.body.innerText.includes("Wyeksportowano komplet plików")');
    await click('Otwórz projekt'); await waitFor('!!document.querySelector(".metrics")');
    assert.ok((await evaluate('document.body.innerText')).includes('Próba GUI'));
    await capture('reopened');
    for (const width of [1440,768,390]) {
      await win.webContents.debugger.attach('1.3');
      await win.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride',{ width,height: width===390?844:900,deviceScaleFactor:1,mobile:false });
      await sleep(200); await capture('overview-' + width);
      const overflow = await evaluate('document.documentElement.scrollWidth>innerWidth');
      assert.equal(overflow,false,'Horizontal page overflow at ' + width);
      win.webContents.debugger.detach();
    }
    assert.deepEqual(errors,[],'Renderer console errors');
    await fs.writeFile(path.join(output,'result.json'),JSON.stringify({ ok: true,mission,errors,checks: ['secure preload','native folder import','set creation','scalar edit','map','spatial analysis','families and nominal=1 pool','catalog attachment','portable ZIP','deployment settings view','source viewer','schedule','SQLite save/reopen','release export','1440/768/390 viewport'] },null,2));
    console.log(JSON.stringify({ ok: true,output,errors })); app.exit(0);
  } catch (error) { console.error(error); await capture('failure'); await fs.writeFile(path.join(output,'failure.txt'),String(error) + '\n' + await evaluate('document.body.innerText')); app.exit(1); }
});
