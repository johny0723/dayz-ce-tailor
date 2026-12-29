const { app,BrowserWindow,dialog } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const output = path.resolve('.artifacts/rotation-'+Date.now());
const mission=path.join(output,'mission'),target=path.join(output,'server-mission'),project=path.join(output,'project'),workspace=path.join(output,'workspace');
let openTarget=mission,win;
app.setPath('userData',path.join(output,'profile')); app.disableHardwareAcceleration();
// Electron treats a directly launched smoke script as its app directory. Match `electron .`.
app.getAppPath=()=>path.resolve(__dirname,'..');
dialog.showOpenDialog=async()=>({canceled:false,filePaths:[openTarget]});
app.on('browser-window-created',(_,w)=>{w.hide();w.webContents.setBackgroundThrottling(false);});
require('../dist/main/main.cjs');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
app.whenReady().then(async()=>{
  const errors=[];
  const run=code=>win.webContents.executeJavaScript(code,true);
  const wait=async code=>{for(let n=0;n<400;n++){if(await run(code))return;await sleep(100);}throw Error('Timeout '+code);};
  const click=async text=>{await run(`(()=>{const b=[...document.querySelectorAll('button')].find(e=>e.innerText===${JSON.stringify(text)}&&!e.disabled);if(!b)throw Error('Button '+${JSON.stringify(text)});b.click();})()`);await sleep(150);};
  const fill=async(selector,value,commit=false)=>{
    await run(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing '+${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(e.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`);await sleep(100);
    if(commit){await run(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.focus();e.blur();})()`);await sleep(100);}
  };
  try{
    await fs.mkdir(path.join(mission,'db'),{recursive:true});await fs.mkdir(project);await fs.mkdir(workspace);
    const members=['','_Black','_Green','_Blue','_Red','_White','_Grey','_Tan','_Camo','_Brown'];
    const original='<types>'+members.map(s=>`<type name="Rifle${s}"><nominal>1</nominal><min>0</min><lifetime>3600</lifetime><restock>60</restock><unknown keep="yes"/></type>`).join('')+'</types>';
    await fs.writeFile(path.join(mission,'db/types.xml'),original);await fs.cp(mission,target,{recursive:true});
    for(let n=0;n<100;n++){win=BrowserWindow.getAllWindows()[0];if(win&&!win.webContents.isLoading())break;await sleep(100);}
    win.webContents.on('console-message',e=>{if(e.level==='error')errors.push(e.message);});
    await wait('!!document.querySelector("h1")');await click('Wybierz folder misji');await wait('!!document.querySelector(".metrics")&&!document.querySelector("progress")');
    await fill('#new-set','Rotacja rodzin');await click('Utwórz set');await click('Rodziny i pule');await click('Przyjmij wszystkie (1)');await click('Przedmioty i reguły');
    const family='tr[data-economy-row^="family:"]';
    await fill(family+' input[aria-label="nominal"]','2',true);
    assert.equal(await run(`document.querySelector(${JSON.stringify(family+' input[aria-label="nominal"]')}).value`),'2','Family budget after editing');
    await run(`document.querySelector(${JSON.stringify(family+' summary')}).click()`);await sleep(100);
    assert.equal(await run('[...document.querySelectorAll(".economy-family-details tbody tr")].reduce((n,r)=>n+Number(r.cells[1].innerText),0)'),2,'Allocated budget after editing');
    assert.equal(await run('document.querySelector(\'select[aria-label="Polityka rodziny Rifle"]\').value'),'random-split');
    // Exercise the migration button for old split pools without editing every family.
    await fill('select[aria-label="Polityka rodziny Rifle"]','split');await click('Włącz losowy podział wszystkich stałych pul (1)');
    assert.equal(await run('[...document.querySelectorAll(".economy-family-details tbody tr")].reduce((n,r)=>n+Number(r.cells[1].innerText),0)'),2,'Allocated budget after policy migration');
    assert.equal(await run(`document.querySelector(${JSON.stringify(family+' input[aria-label="nominal"]')}).value`),'2','Family budget after policy migration');
    assert.equal(await run('document.querySelector(\'select[aria-label="Polityka rodziny Rifle"]\').value'),'random-split');
    openTarget=project;await click('Zapisz projekt •');await wait('document.body.innerText.includes("Zapisano projekt:")');
    await click('Wdrożenia lokalne');await wait('!!document.querySelector(\'input[aria-label="Godziny restartów"]\')');
    await wait('!!document.querySelector(".path-control input").value || !!document.querySelector(".path-control:nth-child(1)")');
    // Allow the initial local-settings read to finish before entering the form.
    await sleep(500);
    for(const [index,value] of [project,target,workspace].entries())await fill(`.family-form label:nth-child(${index+1}) input`,value);
    const restartTime=new Date(Date.now()+120000).toISOString().slice(11,16);
    await fill('input[aria-label="Godziny restartów"]',restartTime);
    await fill('.family-form .form-row label:nth-child(2) input','UTC');
    await click('Zapisz harmonogram rotacji');await wait('document.body.innerText.includes("Zapisano godziny restartów")');
    const config=await run('window.atlas.deploymentSettings()');
    assert.equal(config.config.rotationOnly,true);assert.equal(config.config.process.executable,'');assert.equal(config.config.restartPlan.timezone,'UTC');assert.deepEqual(config.config.restartPlan.times,[restartTime]);assert.ok(config.config.rotationSetId);
    await click('Uruchom automat rotacji');
    await wait('(async()=>{const s=await window.atlas.deploymentSettings();if(s.status?.stage==="blocked")throw Error(s.status.error);return !!s.status?.preparedRotation?.release;})()');
    const xml=await fs.readFile(path.join(target,'db/types.xml'),'utf8');
    assert.equal([...xml.matchAll(/<nominal>(\d+)<\/nominal>/g)].reduce((n,m)=>n+Number(m[1]),0),2);
    assert.equal([...xml.matchAll(/<nominal>1<\/nominal>/g)].length,2);
    assert.equal(await fs.readFile(path.join(mission,'db/types.xml'),'utf8'),original);
    await wait('document.body.innerText.includes("Działa w tle") && document.body.innerText.includes("Rotacja rodzin") && !document.body.innerText.includes("Jeszcze nie przygotowano")');
    await sleep(300);await fs.writeFile(path.join(output,'rotation-desktop.png'),(await win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());
    await click('Zatrzymaj automat rotacji');
    await wait('(async()=>!(await window.atlas.deploymentSettings()).active)()');
    assert.equal(errors.length,0,errors.join('\n'));
    await fs.writeFile(path.join(output,'result.json'),JSON.stringify({passed:true,configuredWithoutServerExecutable:true,budget:2,activeDistinctVariants:2,sourceUnchanged:true,backgroundAgentStopped:true,rendererErrors:errors},null,2));
    console.log(output);app.exit(0);
  }catch(error){
    try{const settings=await run('window.atlas.deploymentSettings()');if(settings.active)await run('window.atlas.agentCommand("stop")');}catch{}
    await fs.writeFile(path.join(output,'failure.txt'),String(error.stack||error));console.error(error);app.exit(1);
  }
});
