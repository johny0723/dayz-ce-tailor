// Snapshot acceptance audit, not a declaration that all user requirements pass.
// Run after npm run build: electron scripts/accept-user-scenarios.cjs <mission>
const { app, BrowserWindow, dialog } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const output = path.resolve('.artifacts/user-scenarios-' + Date.now());
const mission = path.resolve(process.argv[2] || 'tests/fixtures/mission-alpha');
let openTarget = mission, saveTarget;
app.setPath('userData', path.join(output, 'profile'));
app.disableHardwareAcceleration();
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [openTarget] });
dialog.showSaveDialog = async () => ({ canceled: false, filePath: saveTarget });
app.on('browser-window-created', (_event, win) => win.hide());
require('../dist/main/main.cjs');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
app.whenReady().then(async () => {
  await fs.mkdir(output, { recursive: true });
  let win;
  for (let n = 0; n < 100; n++) {
    win = BrowserWindow.getAllWindows()[0];
    if (win && !win.webContents.isLoading()) break;
    await sleep(100);
  }
  const evaluate = expression => win.webContents.executeJavaScript(expression, true);
  const errors = [], observations = {};
  win.webContents.on('console-message', event => { if (event.level === 'error') errors.push(event.message); });
  async function waitFor(expression) {
    for (let n = 0; n < 600; n++) { if (await evaluate(expression)) return; await sleep(100); }
    throw Error('Timeout: ' + expression);
  }
  async function click(text) {
    await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find(b => b.innerText === ${JSON.stringify(text)} && !b.disabled); if (!b) throw Error('Missing button: ' + ${JSON.stringify(text)}); b.click(); })()`);
    await sleep(100);
  }
  async function fill(selector, value) {
    await evaluate(`(() => { const e=document.querySelector(${JSON.stringify(selector)}); if(!e) throw Error('Missing input'); const p=e.tagName==='SELECT'?HTMLSelectElement.prototype:e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(p,'value').set.call(e,${JSON.stringify(value)}); e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true})); })()`);
    await sleep(100);
  }
  async function capture(name) { await sleep(250); await fs.writeFile(path.join(output, name + '.png'), (await win.webContents.capturePage()).toPNG()); }
  async function hashes(directory) {
    const result = {};
    async function walk(dir, prefix = '') {
      for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
        if (entry.isSymbolicLink() || /^(storage_|\.(git|agents|codex|aws)$)/i.test(entry.name)) continue;
        const file = path.join(dir, entry.name), relative = prefix + entry.name;
        if (entry.isDirectory()) await walk(file, relative + '/');
        else result[relative] = createHash('sha256').update(await fs.readFile(file)).digest('hex');
      }
    }
    await walk(directory); return Object.fromEntries(Object.entries(result).sort());
  }
  try {
    const before = await hashes(mission);
    await waitFor('!!document.querySelector("h1")');
    await click('Wybierz folder misji');
    await waitFor('!!document.querySelector(".metrics") && !document.querySelector("progress")');
    const setNames = ['Odbiór — oryginał', 'Odbiór — mniej 20%', 'Odbiór — broń +10%'];
    for (const name of setNames) { await fill('#new-set', name); await click('Utwórz set'); }
    const setIds = await evaluate('[...document.querySelector("#set").options].filter(o=>o.value).map(o=>o.value)');
    assert.equal(setIds.length, 3);
    observations.bulkControls = await evaluate('document.querySelector(".bulk-toolbar").innerText');
    observations.percentChanges = 'Not applied: GUI exposes absolute integer replacement only; named sets are not proof of percentage behavior.';
    await click('Rodziny i pule');
    await click(await evaluate('[...document.querySelectorAll("button")].find(b=>b.innerText.startsWith("Pokaż wszystkie (")).innerText'));
    for (const name of ['M4A1', 'AK74']) {
      await evaluate(`(() => { const row=[...document.querySelectorAll('.suggestions article')].find(r=>r.querySelector('strong').innerText===${JSON.stringify(name)}); if(!row)throw Error('Missing family '+${JSON.stringify(name)}); row.querySelector('button').click(); })()`);
      await sleep(150);
    }
    const familyIds = await evaluate('[...document.querySelector(".pool-form select").options].filter(o=>o.value).map(o=>o.value)');
    assert.equal(familyIds.length, 2);
    for (let i = 0; i < setIds.length; i++) {
      await fill('#set', setIds[i]);
      for (let j = 0; j < familyIds.length; j++) {
        await fill('.pool-form input', 'Rzadka ' + ['M4A1', 'AK74'][j]);
        await fill('.pool-form select', familyIds[j]);
        await fill('.pool-form label:nth-child(3) select', 'rotation');
        await click('Utwórz pulę');
      }
      await waitFor('document.querySelectorAll(".pool-result").length===2');
      const allocations = await evaluate('[...document.querySelectorAll(".pool-result")].map(p=>({name:p.querySelector("h2").innerText,rows:[...p.querySelectorAll("tbody tr")].map(r=>[...r.cells].map(c=>c.innerText))}))');
      for (const allocation of allocations) assert.equal(allocation.rows.reduce((sum, row) => sum + Number(row[1]), 0), 1);
      observations[setNames[i]] = allocations;
      saveTarget = path.join(output, 'release-' + i);
      await click('Eksportuj wydanie');
      await waitFor('document.body.innerText.includes("Wyeksportowano komplet plików do " + ' + JSON.stringify(saveTarget) + ')');
      const firstExport = await hashes(saveTarget);
      saveTarget = path.join(output, 'release-repeat-' + i);
      await click('Eksportuj wydanie');
      await waitFor('document.body.innerText.includes("Wyeksportowano komplet plików do " + ' + JSON.stringify(saveTarget) + ')');
      assert.deepEqual(await hashes(saveTarget), firstExport);
    }
    await capture('rotation-pools');
    await click('Harmonogram');
    await fill('.toolbar input', 'Europe/Warsaw'); await click('Ustaw strefę');
    // Test windows only, not administrator's production schedule.
    for (let i = 0; i < setIds.length; i++) {
      await fill('.schedule-form select', setIds[i]);
      await fill('.schedule-form input[type="time"]', ['00:00', '08:00', '16:00'][i]);
      await fill('.schedule-form input[placeholder="22:00 lub 24:00"]', ['08:00', '16:00', '24:00'][i]);
      await click('Dodaj okno');
    }
    assert.equal(await evaluate('document.querySelectorAll(".table-scroll tbody tr").length'), 3);
    await capture('three-set-schedule');
    openTarget = path.join(output, 'project'); await fs.mkdir(openTarget);
    await click('Zapisz projekt •'); await waitFor('document.body.innerText.includes("Zapisano projekt:")');
    await click('Otwórz projekt'); await waitFor('!!document.querySelector(".metrics")');
    assert.equal(await evaluate('document.querySelector("#set").options.length'), 4);
    await click('Harmonogram');
    assert.equal(await evaluate('document.querySelectorAll(".table-scroll tbody tr").length'), 3);
    await click('Atlas przestrzeni');
    const m4 = await evaluate(`[...document.querySelector(${JSON.stringify('select[aria-label="Analiza przedmiotu"]')}).options].find(o=>o.text==="M4A1").value`);
    await fill('select[aria-label="Analiza przedmiotu"]', m4);
    await waitFor('!!document.querySelector(".analysis-strip")');
    observations.map = await evaluate('({metrics:document.querySelector(".analysis-strip").innerText,legend:document.querySelector(".map-caption").innerText})');
    await capture('m4-map');
    assert.deepEqual(await hashes(mission), before);
    observations.sourceUnchanged = true;
    // Separate synthetic scale input: exactly 300 name-based families, no White member.
    const scale = path.join(output, 'scale-mission'); await fs.mkdir(path.join(scale, 'db'), { recursive: true });
    await fs.writeFile(path.join(scale, 'db/types.xml'), '<types>' + Array.from({ length: 300 }, (_, i) => ['Black', 'Green'].map(color => `<type name="Audit${i}_${color}"><nominal>10</nominal><min>0</min></type>`).join('')).join('') + '</types>');
    openTarget = scale; await click('Importuj misję');
    await waitFor('!!document.querySelector(".metrics") && !document.querySelector("progress")');
    await click('Rodziny i pule'); await click('Pokaż wszystkie (300)');
    observations.scale = await evaluate('({proposals:document.querySelectorAll(".suggestions article").length,buttons:[...new Set([...document.querySelectorAll("button")].map(b=>b.innerText))]})');
    assert.equal(observations.scale.proposals, 300);
    await capture('300-proposed-families');
    for (let i = 0; i < 3; i++) {
      await evaluate('[...document.querySelectorAll(".suggestions article button")].find(b=>!b.disabled).click()');
      await sleep(100);
    }
    assert.equal(await evaluate('document.querySelectorAll(".family-row").length'), 3);
    await capture('three-confirmed-families');
    observations.limits = { percentageEditor: 'absent', globalSuffixExclusion: 'absent', batchFamilyAcceptance: 'absent', satelliteBasemap: 'absent', comparisonChartEditor: 'absent', actualWorldWeaponLimit: 'not established' };
    assert.deepEqual(errors, []);
    await fs.writeFile(path.join(output, 'result.json'), JSON.stringify({ auditCompleted: true, allUserRequirementsPassed: false, mission, observations, errors }, null, 2));
    console.log(JSON.stringify({ auditCompleted: true, allUserRequirementsPassed: false, output })); app.exit(0);
  } catch (error) {
    await capture('failure');
    await fs.writeFile(path.join(output, 'failure.txt'), String(error) + '\n' + await evaluate('document.body.innerText'));
    console.error(error); app.exit(1);
  }
});
