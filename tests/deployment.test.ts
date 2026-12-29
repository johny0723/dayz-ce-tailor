import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,cp,mkdir,readFile,writeFile,rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { importMission } from '../src/core/importer';
import { DeploymentManager,type ServerController } from '../src/core/deployment';
import { restartAndDeploy } from '../src/core/restart';
import { initialState } from '../src/core/project';
import type { EconomySet,Snapshot } from '../src/core/model';
const setFor = (snapshot: Snapshot): EconomySet => ({ id: 's',name: 'Set',snapshot: snapshot.report.snapshot,rules: [{ id: 'r',priority: 1,selector: {},changes: { nominal: 20,min: 0 } }] });
const stopped = (): ServerController => ({ assertStopped: async () => {},stop: async () => {},start: async () => {} });
async function setup(work: (directory: string,target: string,workspace: string,snapshot: Snapshot) => Promise<void>) {
  const directory = await mkdtemp(path.join(os.tmpdir(),'atlas-deploy-test-'));
  const target = path.join(directory,'mission'),workspace = path.join(directory,'manager');
  try { await cp(path.resolve('tests/fixtures/mission-alpha'),target,{ recursive: true }); await mkdir(path.join(target,'storage_1')); await writeFile(path.join(target,'storage_1','persistence.bin'),'KEEP'); await writeFile(path.join(target,'foreign.txt'),'KEEP'); await work(directory,target,workspace,await importMission(target)); }
  finally { await rm(directory,{ recursive: true,force: true }); }
}
test('deployment verifies stopped state, manages only CE, preserves persistence and repeats a cycle without writes', async () => setup(async (_directory,target,workspace,snapshot) => {
  const manager = new DeploymentManager(workspace,target,stopped()); const set = setFor(snapshot);
  const originalScript = await readFile(path.join(target,'init.c'));
  const first = await manager.deploy(snapshot,set,'cycle-1'); assert.equal(first.changedFiles,2); assert.equal(first.repeated,false);
  const second = await manager.deploy(snapshot,{ ...set,name: 'Renamed' },'cycle-1'); assert.equal(second.repeated,true); assert.equal(second.release,first.release);
  assert.equal(await readFile(path.join(target,'storage_1','persistence.bin'),'utf8'),'KEEP'); assert.equal(await readFile(path.join(target,'foreign.txt'),'utf8'),'KEEP'); assert.deepEqual(await readFile(path.join(target,'init.c')),originalScript);
  assert.equal((await manager.status()).deployed?.setId,'s');
  await assert.rejects(manager.deploy(snapshot,{ ...set,rules: [{ ...set.rules[0],changes: { nominal: 30 } }] },'cycle-1'),/już użyty/);
}));
test('no stopped proof or external file change blocks installation without overwriting data', async () => setup(async (_directory,target,workspace,snapshot) => {
  const running: ServerController = { ...stopped(),assertStopped: async () => { throw new Error('running'); } };
  await assert.rejects(new DeploymentManager(workspace,target,running).deploy(snapshot,setFor(snapshot),'cycle'),/running/);
  const file = path.join(target,'db','types.xml'); await writeFile(file,'external change');
  await assert.rejects(new DeploymentManager(workspace,target,stopped()).deploy(snapshot,setFor(snapshot),'cycle'),/Obca modyfikacja/);
  assert.equal(await readFile(file,'utf8'),'external change');
}));
test('committed journal reconstructs missing baseline and cycle metadata after interruption', async () => setup(async (_directory,target,workspace,snapshot) => {
  const manager=new DeploymentManager(workspace,target,stopped());const result=await manager.deploy(snapshot,setFor(snapshot),'committed');
  await rm(path.join(workspace,'baseline.json'));await rm(path.join(workspace,'cycles'),{recursive:true});await mkdir(path.join(workspace,'cycles'));
  await manager.recover();assert.equal((await manager.status()).deployed?.release,result.release);
  assert.equal((await manager.deploy(snapshot,setFor(snapshot),'committed')).repeated,true);
}));
test('external changes can become a new baseline only after matching reimport and explicit adoption',async()=>setup(async(_directory,target,workspace,snapshot)=>{
  const manager=new DeploymentManager(workspace,target,stopped());await manager.deploy(snapshot,setFor(snapshot),'old');
  const file=path.join(target,'db','types.xml');await writeFile(file,(await readFile(file,'utf8')).replace(' 20 ',' 25 '));
  await assert.rejects(manager.acceptImportedBaseline(snapshot),/nie odpowiada/);
  const fresh=await importMission(target);await manager.acceptImportedBaseline(fresh);
  assert.equal((await manager.status()).deployed?.snapshot,fresh.report.snapshot);
  await manager.deploy(fresh,setFor(fresh),'new');
}));
test('failure after each file write restores the entire configuration before any start', async () => {
  for (const failAfter of [1,2]) await setup(async (_directory,target,workspace,snapshot) => {
    let writes = 0; const manager = new DeploymentManager(workspace,target,stopped(),() => { if (++writes===failAfter) throw new Error('disk failure'); });
    await assert.rejects(manager.deploy(snapshot,setFor(snapshot),'cycle'),/disk failure/);
    for (const [file,bytes] of snapshot.files) assert.deepEqual(await readFile(path.join(target,file)),bytes);
    assert.equal((await manager.status()).journal?.status,'rolledback');
  });
});
test('real process interruption after every file boundary is recovered with stale lock handling', async () => {
  for (const failAfter of [1,2]) await setup(async (_directory,target,workspace,snapshot) => {
    const child = spawnSync(process.execPath,['--import','tsx','tests/helpers/crash-deployment.ts',target,workspace,String(failAfter)],{ cwd: process.cwd(),windowsHide: true,encoding: 'utf8' });
    assert.equal(child.status,77,child.stderr);
    const manager = new DeploymentManager(workspace,target,stopped()); await manager.recover();
    for (const [file,bytes] of snapshot.files) assert.deepEqual(await readFile(path.join(target,file)),bytes);
    assert.equal((await manager.status()).journal?.status,'rolledback');
  });
});
test('external change after an interrupted write blocks recovery instead of erasing another writer', async () => setup(async (_directory,target,workspace) => {
  const child = spawnSync(process.execPath,['--import','tsx','tests/helpers/crash-deployment.ts',target,workspace,'1'],{ windowsHide: true,encoding: 'utf8' }); assert.equal(child.status,77,child.stderr);
  const journal = JSON.parse(await readFile(path.join(workspace,'journal.json'),'utf8'));
  const file = path.join(target,journal.changes[0].path); await writeFile(file,'external');
  const manager = new DeploymentManager(workspace,target,stopped()); await assert.rejects(manager.recover(),/Obca zmiana/);
  assert.equal(await readFile(file,'utf8'),'external'); assert.equal((await manager.status()).journal?.status,'blocked');
}));
test('delayed stop selects the set for actual start time; completed restart cycles do not stop/start twice', async () => setup(async (_directory,target,workspace,snapshot) => {
  const state = initialState(snapshot); const first = setFor(snapshot),second = { ...first,id: 'later',rules: [{ ...first.rules[0],changes: { nominal: 30,min: 0 } }] };
  state.sets = [first,second]; state.schedule = { timezone: 'UTC',fallback: first.id,windows: [{ id: 'later-window',setId: second.id,days: [1],start: '12:00',end: '24:00',priority: 1 }] };
  let now = new Date('2026-12-14T11:59:00Z'),stops = 0,starts = 0;
  const controller = { ...stopped(),stop: async () => { stops++; now = new Date('2026-12-14T12:01:00Z'); },start: async () => { starts++; } };
  const request = { snapshot,state,target,workspace,cycle: 'scheduled-cycle',clock: () => now };
  const result = await restartAndDeploy(request,controller); assert.equal(result.setId,'later'); assert.equal(starts,1); assert.equal(stops,1);
  assert.equal((await restartAndDeploy(request,controller)).repeated,true); assert.equal(starts,1); assert.equal(stops,1);
}));
test('failed confirmation or malformed release never permits a managed start', async () => setup(async (_directory,target,workspace,snapshot) => {
  const state = initialState(snapshot); state.sets = [setFor(snapshot)]; state.schedule.fallback = 's'; let starts = 0;
  const controller = { ...stopped(),stop: async () => { throw new Error('not confirmed'); },start: async () => { starts++; } };
  await assert.rejects(restartAndDeploy({ snapshot,state,target,workspace,cycle: 's' },controller),/not confirmed/); assert.equal(starts,0);
}));
test('a failed readiness check leaves no successful restart receipt; a retry must stop and confirm again',async()=>setup(async(_directory,target,workspace,snapshot)=>{
  const state=initialState(snapshot);state.sets=[setFor(snapshot)];state.schedule.fallback='s';let starts=0,stops=0;
  const controller={...stopped(),stop:async()=>{stops++;},start:async()=>{if(++starts===1)throw new Error('readiness timed out');}};
  const request={snapshot,state,target,workspace,cycle:'readiness-retry'};
  await assert.rejects(restartAndDeploy(request,controller),/readiness timed out/);
  await restartAndDeploy(request,controller);assert.equal(starts,2);assert.equal(stops,2);
  assert.equal((await restartAndDeploy(request,controller)).repeated,true);assert.equal(starts,2);assert.equal(stops,2);
}));
test('a schedule boundary crossed while writing configuration blocks starting the obsolete set',async()=>setup(async(_directory,target,workspace,snapshot)=>{
  const first=setFor(snapshot),second={...first,id:'later',rules:[{...first.rules[0],changes:{nominal:30,min:0}}]};
  const state=initialState(snapshot);state.sets=[first,second];state.schedule={timezone:'UTC',fallback:first.id,windows:[{id:'later',setId:'later',days:[1],start:'12:00',end:'24:00',priority:1}]};
  let now=new Date('2026-12-14T11:59:59Z'),starts=0;
  const controller={...stopped(),assertStopped:async()=>{if((await readFile(path.join(target,'db','types.xml'),'utf8')).includes('<nominal> 20 </nominal>'))now=new Date('2026-12-14T12:00:01Z');},start:async()=>{starts++;}};
  const request={snapshot,state,target,workspace,cycle:'before-boundary',clock:()=>now};
  await assert.rejects(restartAndDeploy(request,controller),/podczas instalacji/);assert.equal(starts,0);
  const result=await restartAndDeploy({...request,cycle:'after-boundary'},controller);assert.equal(result.setId,'later');assert.equal(starts,1);
}));
