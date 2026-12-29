const { app,BrowserWindow,dialog }=require('electron');
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const output=path.resolve('.artifacts/refresh-'+Date.now()),mission=path.join(output,'mission'),project=path.join(output,'project');
let openTarget=mission,openDialogs=0,win;
app.setPath('userData',path.join(output,'profile'));app.disableHardwareAcceleration();
dialog.showOpenDialog=async()=>{openDialogs++;return {canceled:false,filePaths:[openTarget]};};
app.on('browser-window-created',(_,w)=>{w.hide();w.webContents.setBackgroundThrottling(false);});
require('../dist/main/main.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
app.whenReady().then(async()=>{
  const errors=[],run=async code=>{try{return await win.webContents.executeJavaScript(code,true);}catch(e){throw Error(String(e)+'\nExpression: '+code+'\nRenderer: '+errors.join('\n'));}};
  const wait=async code=>{for(let n=0;n<300;n++){if(await run(code))return;await sleep(100);}throw Error('Timeout '+code);};
  const click=async text=>{await run(`(()=>{const e=[...document.querySelectorAll('button')].find(b=>(b.innerText===${JSON.stringify(text)}||(${JSON.stringify(text)}==="Diagnostyka"&&b.innerText.startsWith("Diagnostyka")))&&!b.disabled);if(!e)throw Error('Button '+${JSON.stringify(text)});e.click();})()`);await sleep(100);};
  const fill=async(selector,value,commit=false)=>{await run(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Input '+${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`);await sleep(100);if(commit){await run(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.focus();e.blur();})()`);await sleep(100);}};
  const type=(name,duplicate=false,lifetime=7200)=>`<type name="${name}"><nominal>2</nominal><min>0</min><lifetime>${lifetime}</lifetime>${duplicate?'<lifetime>7200</lifetime>':''}<restock>60</restock><unknown keep="yes"/></type>`;
  try{
    await fs.mkdir(path.join(mission,'db'),{recursive:true});await fs.mkdir(project);
    const file=path.join(mission,'db/types.xml');
    await fs.writeFile(file,'<types>'+type('Rifle',true)+type('Rifle_Black')+type('Bottle')+'</types>');
    for(let n=0;n<100;n++){win=BrowserWindow.getAllWindows()[0];if(win&&!win.webContents.isLoading())break;await sleep(100);}
    win.webContents.on('console-message',e=>{if(e.level==='error')errors.push(e.message);});
    await wait('!!document.querySelector("h1")');await click('Wybierz folder misji');await wait('!!document.querySelector(".metrics")&&!document.querySelector("progress")');
    await click('Diagnostyka');assert.ok((await run('document.body.innerText')).includes('TYPE_NUMBER_INVALID'));
    await fill('#new-set','Moja ekonomia');await click('Utwórz set');await click('Rodziny i pule');await click('Przyjmij wszystkie (1)');await click('Przedmioty i reguły');
    const row='tr[data-economy-row^="family:"]';
    // Keep an unsaved scalar rule for an unrelated class across an ordinal change.
    const search='input[placeholder="Np. AKM, Canteen…"]';await fill(search,'Bottle');await fill('input[aria-label="lifetime"]','9000',true);await fill(search,'');
    const beforeDialogs=openDialogs;
    const edited='<types>'+type('Inserted')+type('Rifle_Black')+type('Rifle',false,3600)+type('Bottle')+'</types>';
    await fs.writeFile(file,edited);await click('Wczytaj zmiany z misji');await wait('document.body.innerText.includes("Wczytano zmiany z misji:")');
    assert.equal(openDialogs,beforeDialogs);assert.equal(await run('document.querySelector("#set option:checked").innerText'),'Moja ekonomia');
    assert.equal(await run(`document.querySelectorAll(${JSON.stringify(row)}).length`),1);
    await fill(search,'Bottle');assert.equal(await run('document.querySelector(\'input[aria-label="lifetime"]\').value'),'9000');await fill(search,'Inserted');assert.equal(await run('document.querySelector(\'input[aria-label="lifetime"]\').value'),'7200');await fill(search,'');
    await click('Diagnostyka');assert.ok(!(await run('document.body.innerText')).includes('TYPE_NUMBER_INVALID'));
    openTarget=project;await click('Zapisz projekt •');await wait('document.body.innerText.includes("Zapisano projekt:")');
    await click('Otwórz projekt');await wait('!!document.querySelector(".metrics")&&!document.querySelector("progress")');
    const afterOpenDialogs=openDialogs;await click('Wczytaj zmiany z misji');await wait('document.body.innerText.includes("Pliki misji bez zmian")');assert.equal(openDialogs,afterOpenDialogs);
    await fs.writeFile(file,'<types>'+type('Rifle')+type('Rifle_Black')+'</types>');await click('Wczytaj zmiany z misji');await wait('document.body.innerText.includes("Nie wczytano zmian")');assert.ok((await run('document.body.innerText')).includes('Bottle'));
    await click('Zamknij'); // Clear the conflict alert, leaving the previous working view intact.
    await fs.writeFile(file,edited);await click('Wczytaj zmiany z misji');await wait('document.body.innerText.includes("Pliki misji bez zmian")');
    await click('Przedmioty i reguły');await fill(search,'Bottle');assert.equal(await run('document.querySelector(\'input[aria-label="lifetime"]\').value'),'9000');
    await fs.writeFile(path.join(output,'refresh-desktop.png'),(await win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());
    assert.equal(errors.length,0,errors.join('\n'));
    assert.equal(await fs.readFile(file,'utf8'),edited);
    await fs.writeFile(path.join(output,'result.json'),JSON.stringify({passed:true,duplicateLifetimeResolved:true,unsavedRulesPreserved:true,familiesPreserved:true,ordinalReassignmentSafe:true,reopenRemembersSource:true,repeatedRefreshWithoutDialogs:true,missingClassConflictKeepsPreviousView:true,sourceUnchangedByAtlas:true,rendererErrors:errors},null,2));
    console.log(output);app.exit(0);
  }catch(error){await fs.writeFile(path.join(output,'failure.txt'),String(error.stack||error));console.error(error);app.exit(1);}
});
