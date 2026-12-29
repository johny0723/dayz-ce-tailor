// Real Electron UI regression. Synthetic input and outputs stay in .artifacts.
const { app,BrowserWindow,dialog } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const output = path.resolve('.artifacts/scenario-fixes-'+Date.now());
let openTarget = path.join(output,'mission'),saveTarget;
app.setPath('userData',path.join(output,'profile')); app.disableHardwareAcceleration();
dialog.showOpenDialog = async () => ({ canceled: false,filePaths: [openTarget] });
dialog.showSaveDialog = async () => ({ canceled: false,filePath: saveTarget });
app.on('browser-window-created',(_,win) => { win.hide(); win.webContents.setBackgroundThrottling(false); });
require('../dist/main/main.cjs');
const sleep = ms => new Promise(r => setTimeout(r,ms));
app.whenReady().then(async () => {
  await fs.mkdir(path.join(openTarget,'db'),{ recursive: true });
  const xml = '<types>'+Array.from({ length: 300 },(_,i) => ['', '_Black','_Green'].map((suffix,j) => `<type name="Audit${i}${suffix}"><nominal>10</nominal><min>2</min><lifetime>${100+j}</lifetime><restock>10</restock><flags deloot="${j === 2 ? 0 : 1}" count_in_map="1"/><category name="${i < 150 ? 'weapons' : 'tools'}"/><usage name="${j === 2 ? 'Town' : 'Military'}"/></type>`).join('')).join('')+'</types>';
  const source = path.join(openTarget,'db/types.xml'); await fs.writeFile(source,xml);
  const sourceHash = createHash('sha256').update(xml).digest('hex');
  let win;
  for (let i=0;i<100;i++) { win = BrowserWindow.getAllWindows()[0]; if (win && !win.webContents.isLoading()) break; await sleep(100); }
  const run = text => win.webContents.executeJavaScript(text,true);
  const errors = []; win.webContents.on('console-message',e => { if (e.level === 'error') errors.push(e.message); });
  const wait = async expression => { for (let i=0;i<300;i++) { if (await run(expression)) return; await sleep(100); } throw Error('Timeout '+expression); };
  const click = async text => { await run(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText===${JSON.stringify(text)}&&!b.disabled);if(!b)throw Error('Missing button '+${JSON.stringify(text)});b.click();})()`); await sleep(100); };
  const fill = async (selector,value) => { await run(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing '+${JSON.stringify(selector)});const p=e.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`); await sleep(100); };
  const label = async (text,value) => { const selector = await run(`(()=>{const labels=[...document.querySelectorAll('label')];const l=labels.find(l=>l.firstChild?.textContent===${JSON.stringify(text)});if(!l)throw Error('Missing label '+${JSON.stringify(text)});const e=l.querySelector('input,select');e.setAttribute('data-smoke','current');return '[data-smoke="current"]';})()`); await fill(selector,value); await run('document.querySelector(\'[data-smoke="current"]\').removeAttribute("data-smoke")'); };
  const capture = async name => fs.writeFile(path.join(output,name+'.png'),(await win.webContents.capturePage(undefined,{ stayHidden: true,stayAwake: true })).toPNG());
  try {
    await wait('!!document.querySelector("h1")'); await click('Wybierz folder misji'); await wait('!!document.querySelector(".metrics")&&!document.querySelector("progress")');
    for (const name of ['Baza','Uboższy','Więcej broni']) { await fill('#new-set',name); await click('Utwórz set'); }
    const setIds = await run('[...document.querySelector("#set").options].filter(o=>o.value).map(o=>o.value)');
    await fill('#set',setIds[1]); await click('Zaznacz wszystkie wyniki'); await run('(()=>{const d=document.querySelector(".economy-percent");if(!d.open)d.querySelector("summary").click();})()'); await click('Podgląd przed zastosowaniem');
    await wait('document.body.innerText.includes("900 pozycji do zmiany")'); await click('Zastosuj pokazane wartości');
    assert.equal(await run('document.querySelector(".numeric-input").value'),'8');
    await fill('#set',setIds[2]); await label('Kategoria','weapons'); await click('Zaznacz wszystkie wyniki'); await label('Zmiana (%)','10'); await click('Podgląd przed zastosowaniem'); await click('Zastosuj pokazane wartości');
    assert.equal(await run('document.querySelector(".numeric-input").value'),'11');
    await capture('percentage');
    await click('Rodziny i pule'); await run('document.querySelector(".family-exclusions summary").click()'); await label('Sufiksy (oddziel przecinkiem)','_White'); await click('Zapisz dla wszystkich setów');
    await click('Przyjmij wszystkie (300)');
    assert.ok((await run('document.querySelector(".accepted-families summary").innerText')).includes('300'));
    await label('Nazwa puli','Rzadka Audit0'); await label('Polityka','rotation');
    await run(`(()=>{const l=[...document.querySelectorAll('label')].find(l=>l.innerText==='Utwórz w każdym secie');l.querySelector('input').click();})()`); await sleep(100);
    await click('Utwórz pulę'); await wait('!!document.querySelector(".pool-result")');
    for (const id of setIds) { await fill('#set',id); assert.equal(await run('[...document.querySelectorAll(".pool-result tbody td:nth-child(2)")].reduce((s,c)=>s+Number(c.innerText),0)'),1); }
    await capture('families');
    await click('Harmonogram'); await click('Dodaj okno'); await click('Edytuj okno'); await label('Do godziny','23:00'); await click('Zapisz okno');
    assert.ok((await run('document.body.innerText')).includes('18:00–23:00')); assert.ok((await run('document.body.innerText')).includes('Najbliższe 7 dni'));
    await click('Porównanie setów'); await label('Lewy set',setIds[0]); await label('Prawy set (edytowany)',setIds[1]); await label('Szukaj klasy','Audit1_Black');
    const range = 'input[type="range"]'; await fill(range,'12'); assert.equal(await run('document.querySelector(\'input[aria-label="Nominal Audit1_Black"]\').value'),'12');
    await fill('input[aria-label="Nominal Audit1_Black"]','13'); assert.equal(await run('document.querySelector(\'input[type="range"]\').value'),'13'); await capture('compare');
    await click('Atlas przestrzeni'); await label('Szukaj przedmiotu','Audit0_Green');
    const typeId = await run('document.querySelector(\'select[aria-label="Analiza przedmiotu"]\').options[1].value'); await fill('select[aria-label="Analiza przedmiotu"]',typeId); await wait('!!document.querySelector(".analysis-strip")');
    await fill('select[aria-label="Teren CETool"]','chernarusplus');
    await wait(`!!document.querySelector('.map-source[data-official-terrain="chernarusplus"]')`);
    assert.equal(await run(`!!document.querySelector('input[type="file"]')`),false);
    assert.equal((await run('document.body.innerText')).includes('Podkład satelitarny / własna mapa'),false); await capture('map');
    openTarget = path.join(output,'project'); await fs.mkdir(openTarget); await click('Zapisz projekt •'); await wait('document.body.innerText.includes("Zapisano projekt:")');
    await fill('#set',setIds[1]);
    saveTarget = path.join(output,'release'); await click('Eksportuj wydanie'); await wait('document.body.innerText.includes("Wyeksportowano komplet plików")');
    const exported = await fs.readFile(path.join(saveTarget,'db/types.xml'),'utf8'); assert.ok(exported.includes('name="Audit1_Black"><nominal>13</nominal>'));
    await click('Otwórz projekt'); await wait('!!document.querySelector(".metrics")'); await click('Rodziny i pule'); assert.ok((await run('document.querySelector(".accepted-families summary").innerText')).includes('300')); assert.ok((await run('document.querySelector(".family-exclusions summary").innerText')).includes('_White'));
    await click('Atlas przestrzeni'); await wait('!!document.querySelector(\'.map-source[data-official-terrain="chernarusplus"]\')');
    for (const width of [1440,768,390]) { win.webContents.debugger.attach('1.3'); await win.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride',{ width,height: 900,deviceScaleFactor: 1,mobile: false }); await sleep(100); assert.equal(await run('document.documentElement.scrollWidth>innerWidth'),false); await capture('map-'+width); win.webContents.debugger.detach(); }
    assert.equal(createHash('sha256').update(await fs.readFile(source)).digest('hex'),sourceHash); assert.deepEqual(errors,[]);
    await fs.writeFile(path.join(output,'result.json'),JSON.stringify({ ok: true,checks: ['percentage 900 classes','weapons-only +10%','batch 300 families','global suffix with no matches','pool in three sets','schedule editing','chart and numeric editing','bundled CETool terrain selection and persistence','SQLite reopen','export','source hash unchanged','responsive map'],errors },null,2));
    console.log(JSON.stringify({ ok: true,output })); app.exit(0);
  } catch (error) { console.error(error); await capture('failure'); await fs.writeFile(path.join(output,'failure.txt'),String(error)+'\n'+await run('document.body.innerText')); app.exit(1); }
});
