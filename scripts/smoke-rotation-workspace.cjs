const {app,BrowserWindow,dialog}=require('electron');
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const output=path.resolve('.artifacts/rotation-workspace-'+Date.now());
const mission=path.join(output,'mission'),target=path.join(output,'server-mission'),project=path.join(mission,'.dayz-ce-tailor'),copy=path.join(target,'.dayz-ce-tailor');
let openTarget=mission,dialogs=0,win;
app.setPath('userData',path.join(output,'profile'));app.disableHardwareAcceleration();app.getAppPath=()=>path.resolve(__dirname,'..');
dialog.showOpenDialog=async()=>{dialogs++;return {canceled:false,filePaths:[openTarget]};};
app.on('browser-window-created',(_,w)=>{w.hide();w.webContents.setBackgroundThrottling(false);});
require('../dist/main/main.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
app.whenReady().then(async()=>{
 const reload=async()=>{const loaded=new Promise((resolve,reject)=>{win.webContents.once('did-finish-load',resolve);setTimeout(()=>reject(Error('Reload timeout')),15000);});win.webContents.reload();await loaded;};
 const capture=async()=>{let failure;for(let attempt=0;attempt<5;attempt++){try{return (await win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG();}catch(e){failure=e;await sleep(300);}}throw failure;};
 const errors=[];const run=async code=>{await fs.writeFile(path.join(output,'last-step.txt'),code);return win.webContents.executeJavaScript(code,true);};
 const wait=async(code,label=code)=>{for(let n=0;n<(process.env.TAILOR_TYPES_SMOKE?90:215);n++){if(await run(code))return;await sleep(100);}throw Error('Timeout '+label);};
 const click=async text=>{
   if(['Filtry','Kolumny','Cofnij','Ponów','+ Klasa'].includes(text)){
     const selector='button[aria-label="'+text+'"]';
     if(text==='+ Klasa')text='Klasa';
     else{
       await run('(()=>{const modal=document.querySelector("dialog[open]");const button=modal?modal.querySelector("footer button"):document.querySelector('+JSON.stringify(selector)+');if(!button||button.disabled)throw Error("Niedostępny przycisk "+'+JSON.stringify(text)+');button.click();})()');
       await sleep(120);
       return;
     }
   }
await wait(`[...document.querySelectorAll("button")].some(e=>e.innerText===${JSON.stringify(text)}&&!e.disabled)`,"Enabled button "+text);await run(`(()=>{const e=[...document.querySelectorAll('button')].find(e=>e.innerText===${JSON.stringify(text)}&&!e.disabled);if(!e)throw Error('Missing button '+${JSON.stringify(text)});e.click();})()`);await sleep(100);};
 const fill=async(selector,value,commit=false)=>{await run(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing '+${JSON.stringify(selector)});const p=e.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`);await sleep(100);if(commit){await run(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.dispatchEvent(new FocusEvent('focusout',{bubbles:true}));})()`);await sleep(100);}};
 try{
  await fs.mkdir(path.join(mission,'db'),{recursive:true});await fs.mkdir(project);await fs.mkdir(copy,{recursive:true});
  const names=['Rifle','Rifle_Black','Rifle_Green','Rifle_Blue','Rifle_Red','Rifle_Camo','Rifle_Brown','ZmbM_NBC_Blue','ZmbM_NBC_Green','Sedan_02_Blue','Sedan_02_Red','CivSedanHood_Blue','CivSedanHood_Red'];
  const original='<types>\n'+names.map((n,i)=>`  <type name="${n}">\n    <nominal>1</nominal>\n    <min>0</min>\n    <lifetime>7200</lifetime>\n    <restock>60</restock>\n    <quantmin>30</quantmin>\n    <quantmax>80</quantmax>\n    <cost>100</cost>\n    <flags count_in_map="1" deloot="0"/>\n    <category name="weapons"/>\n    <usage name="Military"/>\n  </type>`).join('\n')+'\n  <type name="Canteen"><nominal>4</nominal><min>2</min><lifetime>3600</lifetime><restock>0</restock><quantmin>50</quantmin><quantmax>100</quantmax><cost>100</cost><flags count_in_map="1"/><category name="tools"/></type>\n</types>\n';
  await fs.writeFile(path.join(mission,'db/types.xml'),original);await fs.writeFile(path.join(mission,'cfgeconomycore.xml'),'<economycore>\n</economycore>');await fs.cp(mission,target,{recursive:true});
  for(let n=0;n<200;n++){win=BrowserWindow.getAllWindows()[0];if(win&&!win.webContents.isLoading())break;await sleep(100);}
  win.webContents.on('console-message',e=>{if(e.level==='error')errors.push(e.message);});
  await wait('!!document.querySelector(".start-screen")&&!document.querySelector("progress")');await click('Wybierz folder misji');await wait('!!document.querySelector(".xmlrow span")&&!document.querySelector("progress")');
  assert.equal(await run('document.querySelectorAll(".main-tabs button").length'),3);
  if(process.env.TAILOR_TYPES_SMOKE){

    await wait('!!document.querySelector(".xmlrow span")');
    win.setMinimumSize(320,620);
    for(const [w,h] of [[390,844],[768,760],[840,620],[1024,768],[1280,800],[1460,960],[1700,980]]){
      win.setContentSize(w,h);
      await sleep(250);
      await run('document.querySelector(".xmlrow span").click()');
      await wait('!!document.querySelector(".xml aside")');
      const metrics=await run(`(()=>{
        const box=q=>document.querySelector(q).getBoundingClientRect();
        return {width:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth,
         scroll:document.querySelector('.xml aside').scrollWidth-document.querySelector('.xml aside').clientWidth,panel:box('.xml aside').width,grid:box('.xmlgrid').width,body:box('.xmlbody').height,
         bottom:box('.xmlbody').bottom,save:box('#xml-save').right};
      })()`);
      assert.ok(!metrics.overflow&&metrics.scroll<=1&&metrics.panel>240&&metrics.bottom<=h+1&&metrics.body>180&&metrics.save<=metrics.width,JSON.stringify(metrics));
      if(w===1024||w===1280||w===390){
        await fs.writeFile(path.join(output,'inspector-'+w+'.png'),await capture());
        await click('Filtry');
        await wait('!!document.querySelector("dialog[open][aria-label=Filtry]")');
        assert.equal(await run('document.querySelector(".xmlgrid").offsetHeight>125'),true);
        assert.ok(await run('document.querySelector("dialog").scrollWidth<=document.querySelector("dialog").clientWidth+1'));
        await click('Filtry');
        await run('document.querySelector(".xmlheading button").click()');
      }else await run('document.querySelector(".xml aside button").click()');
  }
  await run('document.querySelectorAll(".xmlrow input")[1].click()');
  await run('document.querySelectorAll(".xmlrow input")[2].click()');
  await fill('input[aria-label="Szukaj rodziny lub klasy"]','Canteen');
  await wait('document.body.innerText.includes("1 poza filtrem")');
  await click('Tylko widoczne');
  await wait('!document.querySelector(".bulk-bar").innerText.includes("poza filtrem")');
  await click('Odznacz');
  await fill('input[aria-label="Szukaj rodziny lub klasy"]','');
  await click('Filtry');
  assert.equal(await run('document.querySelector(".xmlgrid").offsetWidth>0'),true);
  await click('Filtry');
  await click('Kolumny');
  assert.ok(await run('document.querySelectorAll(".xmltools >div").length>10'));
  assert.ok(await run('[...document.querySelectorAll(".xmltools >div")].every(e=>e.scrollWidth<=e.clientWidth+1)'));
  const aligned=await run(`[...document.querySelectorAll('.types-modal .xmltools >div>label')].every(label=>{
    const rect=label.getBoundingClientRect(),box=label.querySelector("input").getBoundingClientRect();
    return box.left-rect.left<14&&Math.abs(rect.top+rect.height/2-box.top-box.height/2)<2;
  })`);
  await fs.writeFile(path.join(output,'columns.png'),await capture());
  assert.ok(aligned,'Column labels and checkboxes must share an axis');
  await click('Kolumny');
  await click('+ Klasa');
  await wait('!!document.querySelector(".new-type")');
  assert.equal(await run('!!document.querySelector(".xmlheading strong")&&document.querySelector(".xmlheading strong").innerText==="Nowa klasa"'),true);
  await click('Anuluj');
  await run('document.querySelector(".xmlrow span").click()');
  await wait('!!document.querySelector(".type-control")');
  assert.ok(await run('document.querySelectorAll(".flag-field input[type=checkbox]").length===6'));
  await run('document.querySelector(".flag-field input").click()');
  await wait('!document.querySelector("#xml-save").disabled');
  await click('Cofnij');
  await run('document.querySelector(".xmlheading button").click()');
  await run('[...document.querySelectorAll(".xmlrow span")].find(x=>x.textContent.includes("Rifle")).click()');
  await wait('!!document.querySelector(\'input[aria-label*="Military"]\')');
  await run('document.querySelector(\'input[aria-label*="Military"]\').closest("details").open=true');
  assert.equal(await run('document.querySelector(\'input[aria-label*="Military"]\').type'),'checkbox');
  assert.equal(await run('document.querySelector(\'input[aria-label*="Military"]\').checked'),true);
  await run('document.querySelector(".xmlheading button").click()');
  await run('document.querySelector(".xmlrow span").click()');
  await fs.writeFile(path.join(output,'compact.png'),await capture());
  const invalidQuantity='.xml aside input[aria-label="quantmax"]';
  await fill(invalidQuantity,'40',true);
  await wait('!!document.querySelector("[data-field=quantmin].has-issue")');
  await run('document.querySelector(".ce-problems-tab").click()');
  await wait('!!document.querySelector(".ce-issues")');
  await sleep(175);
  await fs.writeFile(path.join(output,'issues-types.png'),await capture());
  await run('[...document.querySelectorAll(".issue-list button")].find(b=>b.textContent.includes("quantmin")).click()');
  await wait('!!document.querySelector(".xml aside .has-issue")');
  await wait('document.activeElement?.getAttribute("aria-label")==="quantmin"');
  await click('Cofnij');
  await wait('!document.querySelector("[data-field=quantmin].has-issue")');
  const toHide=await run('document.querySelector(".xmlheading strong").innerText');
  await run('document.querySelector(".xmlheading .ce-tool").click()');
  await wait('!!document.querySelector(".ce-hidden")');
  assert.equal(await run('!!document.querySelector("input[aria-label="+JSON.stringify("Zaznacz "+'+JSON.stringify(toHide)+')+"]")'),false);
  await click('Filtry');
  await click('Pokaż wszystkie');
  await click('Filtry');
  await run('document.querySelector(".xmlrow span").click()');
  const firstClass=await run('document.querySelector(".xmlheading strong").innerText');
  await fill('.xml aside input[aria-label="nominal"]','17',true);
  await click('Zapisz XML misji');
  await wait('!!document.querySelector(".xmlgrid")&&document.querySelector("#xml-save").disabled');
  const changed=await fs.readFile(path.join(mission,'db/types.xml'),'utf8');
  const idx=original.indexOf('<type name="'+firstClass+'"');
  assert.ok(idx>=0);
  assert.equal(changed,original.slice(0,idx)+original.slice(idx).replace(/<nominal>\d+<\/nominal>/,'<nominal>17</nominal>'));


  assert.deepEqual(errors,[]);
  console.log('Types UI OK');app.exit(0);return;
  }
  assert.equal(await run('document.body.innerText.includes("Atlas przestrzeni")'),false);
  openTarget=mission;await click('Zapisz projekt');await wait('document.querySelector(".save-state").textContent.includes("Projekt zapisany")');const firstDialogs=dialogs;assert.equal(firstDialogs,2);
  await run('document.querySelector(".rename-button").click()');
  await fill('input[aria-label="Nazwa projektu"]','CHERNARUS — Test');
  await click('Zapisz');await wait('document.querySelector(".editable-title strong")?.textContent==="CHERNARUS — Test"&&document.querySelector(".save-state").textContent.includes("Projekt zapisany")');
  await run('document.querySelector(".rename-button").click()');
  await fill('input[aria-label="Nazwa projektu"]','   ');
  assert.equal(await run('document.querySelector(".editable-title button:first-of-type").disabled'),true);
  await run('document.querySelector(".editable-title input").dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))');
  await wait('document.querySelector(".editable-title strong")?.textContent==="CHERNARUS — Test"');
  await run('document.querySelector(".xmlrow span").click()');

  await fill('.xml aside input[aria-label="nominal"]','5',true);
  await click('Zapisz XML misji');
  await wait('document.querySelector("#xml-save")?.disabled&&document.querySelector(".save-state").textContent.includes("Projekt zapisany")');
  assert.equal(dialogs,firstDialogs);
  await run('document.querySelector(".xmlheading button")?.click()');
  await run('document.dispatchEvent(new KeyboardEvent("keydown",{key:"s",ctrlKey:true,bubbles:true}))');await sleep(500);assert.equal(dialogs,firstDialogs,'Ctrl+S must reuse project path');
  await click('Znajdź rodziny (4)');
  await wait('document.querySelectorAll(".proposal-list label").length===1');
  assert.equal(await run('document.querySelector(".proposal-list strong").textContent'),'Rifle');
  await click('Odznacz');
  await click('Zaznacz wszystkie');
  await run('document.querySelector(".proposal-filters").closest("details").open=true');
  await click('Wyczyść');
  await wait('document.querySelectorAll(".proposal-list label").length===4');
  const exclusions=async value=>run('(()=>{const el=document.querySelector("#proposal-exclusions");Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value").set.call(el,'+JSON.stringify(value)+');el.dispatchEvent(new Event("input",{bubbles:true}));})()');
  await exclusions('ZmbM Hood Sedan_02 Rifle');
  await wait('document.querySelectorAll(".proposal-list label").length===0');
  assert.equal(await run('document.querySelector(".rotation-dialog .primary").disabled'),true);
  await click('Przywróć domyślne');
  await wait('document.querySelectorAll(".proposal-list label").length===1');
  await click('Utwórz rodziny (1)');
  const inspectFamily=async()=>{
    await wait('!!document.querySelector(".family-name")');
    await run('document.querySelector(".family-name").click()');
    await wait('!!document.querySelector(".ce-budget")');

  };
  await inspectFamily();
  assert.equal(await run('document.querySelectorAll(".family-name").length'),1);
  const checkAlignment=async expanded=>{
    await sleep(220);
    const metrics=await run(`(()=>{
      const body=document.querySelector('.xmlgrid');
      const family=document.querySelector('.family-name').closest('.xmlrow');
      const center=el=>{const box=el.getBoundingClientRect();return box.top+box.height/2};
      const delta=items=>Math.max(...items.map(center))-Math.min(...items.map(center));
      const cells=[...family.querySelectorAll('.identity-cell input, .disclosure, .family-name, .variant-count, div:nth-child(2) span')];
      const heading=document.querySelector('.xmlheading').getBoundingClientRect();
      const aside=document.querySelector('.xmlbody aside').getBoundingClientRect();
      return {delta:delta(cells),header:delta([...body.querySelectorAll('[data-kind=header] .identity-cell > *')]),
       top:heading.top-aside.top,overflow:body.scrollWidth-body.clientWidth,
       count:cells.length,open:family.querySelector('[aria-expanded]').ariaExpanded};
    })()`);
    assert.equal(metrics.open,String(expanded));
    assert.ok(metrics.count>=5&&metrics.overflow===0&&metrics.delta<1.6&&metrics.header<1.6&&metrics.top>=0&&metrics.top<30,JSON.stringify(metrics));
    await fs.writeFile(path.join(output,expanded?'expanded.png':'collapsed.png'),await capture());
  };
  await checkAlignment(false);
  await run('document.querySelector(".xmlrow button[aria-expanded]").click()');
  await wait('document.querySelectorAll(".nested").length===7');
  await checkAlignment(true);
  await run('document.querySelector(".xmlrow[draggable=true]").dispatchEvent(new DragEvent("dragstart",{bubbles:true,dataTransfer:new DataTransfer()}))');
  await wait('!!document.querySelector(".xmlrow[data-kind=single][data-drop=true]")');
  await run('document.querySelector(".xmlrow[data-kind=single][data-drop=true]").dispatchEvent(new DragEvent("drop",{bubbles:true,dataTransfer:new DataTransfer()}))');
  await wait('document.querySelectorAll(".family-name").length===2');
  await run('document.querySelector(".xmlrow.focus").nextElementSibling.querySelector(".nested").click()');
  await wait('!!document.querySelector(".ce-membership button:last-child")');
  await run('document.querySelector(".ce-membership button:last-child").click()');
  await wait('document.querySelectorAll(".family-name").length===1');
  await run('document.querySelector("button[aria-label=Cofnij]").click()');
  await wait('document.querySelectorAll(".family-name").length===2');
  await run('document.querySelector("button[aria-label=Cofnij]").click()');
  await wait('document.querySelectorAll(".family-name").length===1');
  await run('document.querySelector(".nested").closest(".xmlrow").querySelector("button[aria-pressed]").click()');
  await wait('!!document.querySelector(".xmlrow[data-off=true]")');
  assert.equal(await run('document.querySelectorAll(".nested").length'),7);
  await run('document.querySelector(".xmlrow[data-off=true] button[aria-pressed]").click()');
  await wait('!document.querySelector(".xmlrow[data-off=true]")');
  await run('document.querySelector("button[aria-label=Cofnij]").click()');
  await wait('!!document.querySelector(".xmlrow[data-off=true]")');
  await run('document.querySelector("button[aria-label=Cofnij]").click()');
  await wait('!document.querySelector(".xmlrow[data-off=true]")');
  await run(`(()=>{
    const source=document.querySelector('.xmlrow[draggable=true]');
    const target=document.querySelector('.family-name').closest('.xmlrow');
    const dataTransfer=new DataTransfer();
    source.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer}));
    return true;
  })()`);
  await wait('!!document.querySelector(".xmlrow[data-kind=family][data-drop=true]")');
  await run('document.querySelector(".xmlrow[data-kind=family][data-drop=true]").dispatchEvent(new DragEvent("drop",{bubbles:true,dataTransfer:new DataTransfer()}))');
  await wait('document.querySelectorAll(".nested").length===8');
  const detach=async()=>{
    await wait('!!document.querySelector(".ce-membership button:last-child")');
    await run('document.querySelector(".ce-membership button:last-child").click()');
    await wait('!document.querySelector(".ce-membership")');
  };
  await run('document.querySelector(".nested").click()');
  await detach();
  await wait('document.querySelectorAll(".nested").length===7');
  await run('document.querySelector("button[aria-label=Cofnij]").click()');
  await wait('document.querySelectorAll(".nested").length===8');
  await run('document.querySelector("button[aria-label=Cofnij]").click()');
  await wait('document.querySelectorAll(".nested").length===7');
  await run('document.querySelector(".nested").click()');
  await wait('!!document.querySelector(".ce-lock-note")');
  assert.equal(await run('document.querySelector(\'aside input[aria-label="nominal"]\').matches(":disabled")'),true);
  await run('document.querySelector(".xmlheading .ce-tool[aria-pressed]").click()');
  await wait('!document.querySelector(\'aside input[aria-label="nominal"]\').matches(":disabled")');
  await fill('aside input[aria-label="nominal"]','3',true);
  await wait('!!document.querySelector(".ce-override")');
  await run('document.querySelector(".family-name").click()');
  await wait('!!document.querySelector(".ce-budget")');
  await fill('input[aria-label="nominal Rifle"]','15',true);
  await wait('[...document.querySelectorAll(".nested")].reduce((n,x)=>n+Number(x.closest(".xmlrow").children[1].innerText),0)===15');
  assert.equal(await run('Number(document.querySelector(".nested").closest(".xmlrow").children[1].innerText)'),3);
  await click('Cofnij');
  await run('document.querySelector(".nested").click()');
  await wait('!!document.querySelector(".ce-override")');
  await click('Cofnij');
  await wait('!document.querySelector(".ce-override")');
  await run('document.querySelector(".xmlheading .ce-tool[aria-pressed]").click()');
  await inspectFamily();
  await fill('.xml aside input[aria-label="cost"]','126',true);
  await click('Cofnij');
  assert.equal(await run('document.querySelector("#xml-save").disabled'),true);
  await click('Ponów');
  await sleep(300);
  await fs.writeFile(path.join(output,'family-types.png'),await capture());
  await wait('!document.querySelector("#xml-save").disabled');
  await click('Zapisz XML misji');
  await wait('document.querySelector("#xml-save")?.disabled&&!!document.querySelector(".family-name")');
  const xmlAfter=await fs.readFile(path.join(mission,'db/types.xml'),'utf8');
  const withCanteen=original.replace('<nominal>4</nominal>','<nominal>5</nominal>');
  assert.equal(xmlAfter,withCanteen.replace(/<type name="Rifle[^"]*">[\s\S]*?<\/type>/g,x=>x.replace('<cost>100</cost>','<cost>126</cost>')));
  await inspectFamily();
  await fill('.xml aside input[aria-label="cost"]','100',true);
  await wait('!document.querySelector("#xml-save").disabled');
  await click('Zapisz XML misji');
  await wait('document.querySelector("#xml-save")?.disabled&&!!document.querySelector(".family-name")');
  assert.equal(await fs.readFile(path.join(mission,'db/types.xml'),'utf8'),withCanteen);
  await inspectFamily();
  for(const off of [true,false]){
    await run('document.querySelector(".xmlrow button[aria-expanded=false]")?.click()');
    await wait('document.querySelectorAll(".nested").length===7');
    await run('document.querySelector(".nested").closest(".xmlrow").querySelector("button[aria-pressed]").click()');
    await wait('!document.querySelector("#xml-save").disabled');
    await run('document.querySelector("#xml-save").click()');
    await wait('document.querySelector("#xml-save")?.disabled&&document.querySelector(".save-state").textContent.includes("Projekt zapisany")');
    await inspectFamily();
    await run('document.querySelector(".xmlrow button[aria-expanded=false]")?.click()');
    await wait('document.querySelectorAll(".nested").length===7');
    assert.equal(await run('!!document.querySelector(".xmlrow[data-off=true]")'),off);
    if(off)assert.equal(await run('document.querySelector(".xmlrow[data-off=true]").children[1].innerText.trim()'),'0');
  }
  const budget='input[aria-label="nominal Rifle"]';
  await run('document.querySelector(".ce-policy select").value="split";document.querySelector(".ce-policy select").dispatchEvent(new Event("change",{bubbles:true}))');
  await fill(budget,'14',true);
  await wait('[...document.querySelectorAll(".nested")].length===7&&[...document.querySelectorAll(".nested")].every(e=>e.closest(".xmlrow").children[1].innerText.trim()==="2")');
  await fill('aside input[aria-label="min Rifle"]','7',true);
  await wait('[...document.querySelectorAll(".nested")].every(e=>e.closest(".xmlrow").children[2].innerText.trim()==="1")');
  await fill('aside input[aria-label="min Rifle"]','0',true);
  await fill(budget,'2',true);
  await wait('!document.querySelector("#xml-save").disabled');
  const amounts=()=>run('[...document.querySelectorAll(".nested")].map(x=>Number(x.closest(".xmlrow").children[1].innerText))');
  assert.equal((await amounts()).reduce((a,b)=>a+b,0),2);
  await run('document.querySelector(".ce-policy select").value="random-split";document.querySelector(".ce-policy select").dispatchEvent(new Event("change",{bubbles:true}))');
  await wait('!!document.querySelector(".ce-policy .ce-tool")');
  await run('document.querySelector(".ce-policy .ce-tool").click()');
  await sleep(180);
  assert.equal((await amounts()).reduce((a,b)=>a+b,0),2);
  await click('Zapisz XML misji');
  await wait('document.querySelector("#xml-save")?.disabled&&document.querySelector(".save-state").textContent.includes("Projekt zapisany")');
  await inspectFamily();
  assert.equal(await run('document.querySelector('+JSON.stringify(budget)+').value'),'2');
  openTarget=target;await run('document.querySelector(".project-menu").open=true');await click('Zapisz projekt jako…');await wait('!!document.querySelector(".feedback.error")');
  assert.equal(await fs.readFile(path.join(target,'db/types.xml'),'utf8'),original);
  openTarget=mission;
  await run('document.querySelector(".project-menu").open=true');
  await click('Zapisz projekt jako…');
  await wait('document.querySelector(".save-state").textContent.includes("Projekt zapisany")');
  assert.equal(dialogs,firstDialogs+2);
  await reload();await inspectFamily();assert.equal(await run('document.querySelector(\'input[aria-label="nominal Rifle"]\').value'),'2');assert.equal(dialogs,firstDialogs+2,'Restore must not ask for a path');
  assert.deepEqual(await run('window.atlas.projectLocation()'),{project,mission});
  assert.equal(await run('document.querySelector(".editable-title strong").textContent'),'CHERNARUS — Test');
  await click('Harmonogram rotacji');await wait('!!document.querySelector(\'input[aria-label="Godziny restartów"]\')');await sleep(300);
  await fill('input[aria-label="Godziny restartów"]','13:47');
  await run('document.querySelector(".main-tabs button").click()');
  await wait('!!document.querySelector(".xmlgrid")');
  await click('Harmonogram rotacji •');
  assert.equal(await run('document.querySelector(\'input[aria-label="Godziny restartów"]\').value'),'13:47');
  await run('document.querySelector(".test-plan").open=true');
  await wait('!!document.querySelector(".test-plan button:last-child:not(:disabled)")');
  await run('document.querySelector(".test-plan button:last-child").click()');
  await wait('!!document.querySelector(".schedule-host .feedback [role=status],.schedule-host .feedback[role=status]")');
  await click('Anuluj test');
  assert.equal(await run('!!document.querySelector(".schedule-host .feedback[role=status]")'),false);
  assert.equal(await run('!!document.querySelector(".schedule-host .feedback [role=status]")'),false);
  assert.equal(await run('document.querySelector(\'input[aria-label="Godziny restartów"]\').value'),'13:47');
  await fill('input[aria-label="Godziny restartów"]','invalid');
  await run('document.querySelector(".configuration-name .rename-button").click()');
  await fill('input[aria-label="Nazwa konfiguracji"]','Asmond + vanilla');
  await click('Zapisz');
  await wait('document.querySelector(".configuration-name strong")?.textContent==="Asmond + vanilla"&&document.querySelector(".save-state").textContent.includes("Projekt zapisany")');
  await fill('input[aria-label="Folder misji docelowej"]',target);
  await click('Wylosuj i zapisz do misji docelowej');await wait('[...document.querySelectorAll(".feedback")].some(e=>e.textContent.includes("Zapisano konfiguracj"))');
  await wait('!!document.querySelector(".event-log li.manual")');
  const manual=await fs.readFile(path.join(target,'ce-tailor-runtime/types.xml'),'utf8');
  assert.equal(await fs.readFile(path.join(target,'db/types.xml'),'utf8'),original);
  const manualRifle=[...manual.matchAll(/<type name="Rifle[^"]*">([\s\S]*?)<\/type>/g)];
  assert.equal(manualRifle.reduce((n,m)=>n+Number(/<nominal>(\d+)<\/nominal>/.exec(m[1])[1]),0),2);

  assert.match(manual,/<type name="Canteen">\s*<nominal>5<\/nominal>/);
  assert.equal((await run('window.atlas.deploymentSettings()')).active,false);
  assert.equal((await run('window.atlas.deploymentSettings()')).config,undefined,'Manual apply does not require or save a schedule');
  await fill('input[aria-label="Folder misji docelowej"]',target);await fill('input[aria-label="Strefa czasowa"]','UTC');await fill('input[aria-label="Godziny restartów"]',new Date(Date.now()+120000).toISOString().slice(11,16));
  await click('Zapisz i uruchom rotację');await wait('(async()=>{const s=await window.atlas.deploymentSettings();if(s.status?.stage==="blocked")throw Error(s.status.error);return !!s.status?.preparedRotation?.release;})()');
  assert.equal(await run('[...document.querySelectorAll("button")].find(b=>b.innerText==="Wylosuj i zapisz do misji docelowej").disabled'),true);
  assert.equal(await run('(async()=>{try{await window.atlas.applyRotationNow("test",'+JSON.stringify(target)+');return false;}catch(e){return String(e).includes("Zatrzymaj automat");}})()'),true);
  await wait('!!document.querySelector(".event-log li.scheduled")');
  await wait('!!document.querySelector(".agent-state.waiting")');
  if(process.platform==='win32'){
    win.close();await sleep(250);
    assert.ok(!win.isDestroyed()&&!win.isVisible());
    assert.equal((await run('window.atlas.deploymentSettings()')).active,true);
    win.showInactive();
  }
  const deployed=await fs.readFile(path.join(target,'ce-tailor-runtime/types.xml'),'utf8');const rifle=[...deployed.matchAll(/<type name="Rifle[^"]*">([\s\S]*?)<\/type>/g)];assert.equal(rifle.reduce((n,m)=>n+Number(/<nominal>(\d+)<\/nominal>/.exec(m[1])[1]),0),2);
  assert.match(await fs.readFile(path.join(mission,'db/types.xml'),'utf8'),/<nominal>5<\/nominal>/);
  await wait('document.querySelector(".last-write")?.textContent.includes("Konfiguracja na restart")&&!document.querySelector(".last-write")?.textContent.includes("Jeszcze nie zapisano")');await fs.writeFile(path.join(output,'schedule.png'),await capture());
  await wait('[...document.querySelectorAll("button")].some(b=>b.innerText==="Zatrzymaj rotacj\u0119")');await click('Zatrzymaj rotację');await wait('(async()=>!(await window.atlas.deploymentSettings()).active)()');
  await wait('!!document.querySelector(".event-log li.stop")');
  await fs.unlink(path.join(output,'profile','last-project.json'));await reload();await inspectFamily();assert.equal(await run('document.querySelector(\'input[aria-label="nominal Rifle"]\').value'),'2');assert.equal(dialogs,firstDialogs+2,'Upgrade must restore the deployment project without a dialog');
  // Optionally inspect realistic local data; the smoke test also runs on a clean checkout.
  const localProject=path.resolve('projects/TLA');
  const hasLocalProject=await fs.access(path.join(localProject,'project.sqlite')).then(()=>true,error=>{if(error.code==='ENOENT')return false;throw error;});
  if(process.env.TAILOR_INSPECT_LOCAL&&hasLocalProject){openTarget=localProject;await run('document.querySelector(".project-menu").open=true');await click('Otwórz projekt…');await wait('document.querySelector(".project-identity strong")?.textContent==="TLA"&&!document.querySelector("progress")');}
  await fill('input[aria-label="Szukaj rodziny lub klasy"]','');await sleep(400);
  const inspection=path.join(output,'inspection');await fs.mkdir(inspection);await fs.cp(path.resolve('dist/ui/assets'),path.join(inspection,'assets'),{recursive:true});
  const html=await run(`(()=>{const clone=document.documentElement.cloneNode(true);const live=[...document.querySelectorAll('input,select')],saved=[...clone.querySelectorAll('input,select')];live.forEach((e,i)=>{if(e.tagName==='INPUT'){saved[i].setAttribute('value',e.value);if(e.checked)saved[i].setAttribute('checked','');else saved[i].removeAttribute('checked');}else [...saved[i].options].forEach((o,n)=>{if(n===e.selectedIndex)o.setAttribute('selected','');else o.removeAttribute('selected');});});clone.querySelectorAll('script').forEach(e=>e.remove());clone.querySelectorAll('[href^=\"/assets/\"]').forEach(e=>e.setAttribute('href','.'+e.getAttribute('href')));return '<!doctype html>'+clone.outerHTML;})()`);
  await fs.writeFile(path.join(inspection,'index.html'),html);for(const file of await fs.readdir(path.join(inspection,'assets'))){if(file.endsWith('.css')){const name=path.join(inspection,'assets',file);await fs.writeFile(name,(await fs.readFile(name,'utf8')).replaceAll('url(/assets/','url(./'));}}
  const checks=[];win.setMinimumSize(320,620);
  for(const [width,height] of [[1440,1000],[768,1000],[390,1000]]){win.setContentSize(width,height);await sleep(350);await run('document.fonts.ready.then(()=>true)');await fs.writeFile(path.join(output,`editor-${width}.png`),await capture());checks.push(await run(`({width:${width},overflow:document.documentElement.scrollWidth>innerWidth,font:getComputedStyle(document.body).fontFamily,title:document.querySelector('h1')?.textContent})`));}
  assert.ok(checks.every(c=>!c.overflow),JSON.stringify(checks));assert.equal(errors.length,0,errors.join('\n'));
  await fs.writeFile(path.join(output,'result.json'),JSON.stringify({passed:true,dialogsOnImportAndFirstSave:firstDialogs,noDialogsOnAutosaveOrShortcut:true,lastProjectRestored:true,deploymentProjectRestoredOnUpgrade:true,saveAsExplicit:true,embeddedProjectSavedByMissionFolder:true,embeddedMissionBindingRestored:true,budgetConserved:true,excludedVariantZero:true,manualApplyWritten:true,manualApplyWithoutSchedule:true,backgroundRotationWritten:true,agentStopped:true,sourceUnchanged:true,checks,rendererErrors:errors},null,2));
  console.log(output);app.exit(0);
 }catch(error){try{const s=await run('window.atlas.deploymentSettings()');if(s.active)await run('window.atlas.agentCommand("stop")');}catch{}await fs.mkdir(output,{recursive:true});await fs.writeFile(path.join(output,'failure.txt'),String(error.stack||error)+'\nRenderer: '+errors.join('\n'));if(win)await fs.writeFile(path.join(output,'failure.png'),await capture());console.error(error);app.exit(1);}
});
