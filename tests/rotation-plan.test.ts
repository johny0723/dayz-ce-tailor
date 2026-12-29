import { recentEvents } from '../src/core/activity';
import { rotationHealth } from '../src/core/activity-view';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,mkdir,rename,readFile,writeFile,rm,stat } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { nextRotationSlot,validateRotationPlan } from '../src/core/rotation-plan';
import { poolAllocations,randomVariantOrder,setForRotationCycle } from '../src/core/policies';
import { applyRotationNow,rotationTick } from '../src/core/rotation-agent';
import { refreshMission } from '../src/core/refresh';
import { importMission } from '../src/core/importer';
import { initialState,saveProject,openProject } from '../src/core/project';
import { PROJECT_DIRECTORY } from '../src/core/paths';
import { toggleRotationVariant } from '../src/core/rotation-workspace';
import { runAgent,validateAgentConfig,queueAgentCommand,type AgentConfig } from '../src/core/agent';
import type { VariantPool } from '../src/core/model';

const pool: VariantPool = { id: 'family',name: 'Items',familyId: 'f',members: Array.from({length:10},(_,i)=>'Item'+i),autoInclude: false,policy: 'random-split',cycleId: 'initial',nominal: 2,min: 1 };
const plan = { timezone: 'Europe/Warsaw',times: ['00:00','06:00','12:00','18:00'],leadMinutes: 5 };
test('daily restart times use the selected timezone, exact preparation boundary and next-day rollover',()=>{
  const slot = nextRotationSlot(plan,new Date('2026-12-22T04:55:00Z'));
  assert.equal(slot.restartAt,'2026-12-22T05:00:00.000Z'); assert.equal(slot.prepareAt,'2026-12-22T04:55:00.000Z');
  assert.equal(nextRotationSlot(plan,new Date(slot.restartAt)).restartAt,'2026-12-22T11:00:00.000Z');
  assert.equal(nextRotationSlot(plan,new Date('2026-12-22T23:00:00Z')).restartAt,'2026-12-23T05:00:00.000Z');
  for (const bad of [ {...plan,times:['6:00']},{...plan,times:['06:00','06:00']},{...plan,times:['06:00','06:03']},{...plan,leadMinutes:0},{...plan,timezone:'invalid'} ]) assert.throws(()=>validateRotationPlan(bad));
});
test('DST skipped local times are skipped and repeated local times have separate UTC cycles',()=>{
  const dst = {...plan,times:['02:30']};
  assert.equal(nextRotationSlot(dst,new Date('2026-03-29T00:00:00Z')).restartAt,'2026-03-30T00:30:00.000Z');
  const first = nextRotationSlot(dst,new Date('2026-10-25T00:00:00Z'));
  const second = nextRotationSlot(dst,new Date(first.restartAt));
  assert.equal(first.restartAt,'2026-10-25T00:30:00.000Z'); assert.equal(second.restartAt,'2026-10-25T01:30:00.000Z'); assert.notEqual(first.cycle,second.cycle);
  const longLead = nextRotationSlot({...dst,leadMinutes:90},new Date(first.restartAt));
  assert.equal(longLead.prepareAt,'2026-10-25T00:31:00.000Z');
});
test('random split chooses distinct members, covers all variants across cycles and preserves exact nominal/min',()=>{
  const seen = new Set<string>();
  for (let cycle=0;cycle<100;cycle++) {
    const p={...pool,cycleId:String(cycle)},a=poolAllocations(p);
    assert.deepEqual(poolAllocations(p),a); assert.deepEqual(poolAllocations({...p,members:[...p.members].reverse()}),a);
    assert.equal(Object.values(a).filter(v=>v.nominal===1).length,2);
    Object.entries(a).filter(([,v])=>v.nominal).forEach(([name])=>seen.add(name));
    for (let nominal=0;nominal<22;nominal++) for (let min=0;min<=nominal;min++) {
      const values=Object.values(poolAllocations({...p,nominal,min}));
      assert.equal(values.reduce((n,v)=>n+v.nominal,0),nominal); assert.equal(values.reduce((n,v)=>n+v.min,0),min); assert.ok(values.every(v=>v.min<=v.nominal));
    }
  }
  assert.equal(seen.size,10);
  assert.equal(poolAllocations(pool,['9']).Item9.nominal,0);
  // Pin algorithm output so future changes cannot silently change an existing release.
  assert.deepEqual(randomVariantOrder(['a','b','c','d'],'known'),['b','a','d','c']);
  const original={id:'s',name:'s',snapshot:'x',rules:[],pools:[pool,{...pool,id:'stable',policy:'split' as const}]};
  const derived=setForRotationCycle(original,'restart');
  assert.equal(original.pools[0].cycleId,'initial'); assert.equal(derived.pools![1].cycleId,'initial');
});

async function setup(work: (config: AgentConfig) => Promise<void>) {
  const root=await mkdtemp(path.join(os.tmpdir(),'atlas-rotation-'));
  const target=path.join(root,'mission'),project=path.join(target,PROJECT_DIRECTORY),workspace=path.join(root,'workspace');
  try {
    await mkdir(path.join(target,'db'),{recursive:true}); await mkdir(workspace);
    await writeFile(path.join(target,'db/types.xml'),'<types>'+pool.members.map(name=>`<type name="${name}"><nominal>1</nominal><min>0</min><lifetime>3600</lifetime><restock>60</restock><unknown keep="yes"/></type>`).join('')+'</types>');
    await writeFile(path.join(target,'cfgeconomycore.xml'),'<economycore></economycore>');
    await mkdir(path.join(target,'storage_1')); await writeFile(path.join(target,'storage_1/persistence.bin'),'KEEP');
    const snapshot=await importMission(target),state=initialState(snapshot);
    state.sets=[{id:'s',name:'Family set',snapshot:state.snapshot,rules:[],pools:[pool]}]; state.schedule.fallback='s';
    state.families=[{id:'f',name:'Items',members:pool.members,excluded:[],evidence:'manual',discoverNew:false}];
    await saveProject(project,snapshot,state,target);
    const config: AgentConfig={version:1,rotationOnly:true,restartPlan:plan,project,target,workspace,process:{executable:'',args:[],cwd:'',stopTimeoutMs:120000},restartOnSetChange:false,startOnLaunch:false,pollSeconds:5};
    await work(config);
  } finally { await rm(root,{recursive:true,force:true}); }
}
test('scheduled background rotation writes XML once per restart without a process, leaves persistence and skips missed windows',()=>setup(async config=>{
  validateAgentConfig(config);
  await assert.rejects(queueAgentCommand(config,'restart'),/tylko/);
  const file=path.join(config.target,'db/types.xml'),before=await readFile(file);
  await rotationTick(config,()=>new Date('2026-12-22T04:54:59Z')); assert.deepEqual(await readFile(file),before);
  const first=await rotationTick(config,()=>new Date('2026-12-22T04:55:00Z'));
  assert.equal(first.preparedRotation?.setId,'s');
  const after=await readFile(file),mtime=(await stat(file)).mtimeMs;
  assert.deepEqual(after,before);
  const draw=await readFile(path.join(config.target,'ce-tailor-runtime/types.xml'),'utf8');
  const values=[...draw.matchAll(/<nominal>(\d+)<\/nominal>/g)].map(match=>({nominal:Number(match[1])}));
  assert.equal(values.reduce((n,v)=>n+v.nominal!,0),2); assert.equal(values.filter(v=>v.nominal===1).length,2);
  assert.equal((after.toString().match(/unknown keep="yes"/g)??[]).length,10);
  await rotationTick(config,()=>new Date('2026-12-22T04:58:00Z')); assert.equal((await stat(file)).mtimeMs,mtime);
  await rotationTick(config,()=>new Date('2026-12-22T05:01:00Z')); assert.deepEqual(await readFile(file),after);
  const next=await rotationTick(config,()=>new Date('2026-12-22T10:55:00Z'));
  assert.notEqual(next.lastCycle,first.lastCycle);
  assert.equal(await readFile(path.join(config.target,'storage_1/persistence.bin'),'utf8'),'KEEP');
}));
test('rotation refuses late writes and foreign target changes without overwriting them',()=>setup(async config=>{
  const file=path.join(config.target,'db/types.xml'),before=await readFile(file);
  await assert.rejects(rotationTick(config,()=>new Date('2026-12-22T04:59:55Z')),/Okno rotacji/); assert.deepEqual(await readFile(file),before);
  await writeFile(file,'OTHER DEVELOPER');
  await assert.rejects(rotationTick(config,()=>new Date('2026-12-22T04:55:00Z')),/Pula|Obca modyfikacja/);
  assert.equal(await readFile(file,'utf8'),'OTHER DEVELOPER');
  await assert.rejects(stat(path.join(config.target,'ce-tailor-runtime/types.xml')),{code:'ENOENT'});
}));
test('a failed attempt freezes the draw across project edits and selects the set at restart, not preparation time',()=>setup(async config=>{
  const {snapshot,state}=await openProject(config.project);
  state.sets.push({...state.sets[0],id:'future',name:'Future set',pools:[{...pool,nominal:3}]});
  state.schedule.timezone = plan.timezone;
  state.schedule.windows=[{id:'later',setId:'future',days:[2],start:'06:00',end:'07:00',priority:1}];
  await saveProject(config.project,snapshot,state);
  const file=path.join(config.target,'db/types.xml'),original=await readFile(file);
  const runtime=path.join(config.target,'ce-tailor-runtime/types.xml');
  await mkdir(path.dirname(runtime));
  await writeFile(runtime,'foreign');
  await assert.rejects(rotationTick(config,()=>new Date('2026-12-22T04:55:00Z')),/Obcy/);
  await rm(runtime);
  const drawBefore=JSON.parse(await readFile(path.join(config.workspace,'rotation-draw.json'),'utf8'));
  assert.equal(drawBefore.set.id,'future');
  await writeFile(file,original);
  state.sets[1].pools![0].nominal=9; await saveProject(config.project,snapshot,state);
  await writeFile(file,original);
  await rotationTick(config,()=>new Date('2026-12-22T04:56:00Z'));
  const updated=await readFile(runtime,'utf8');
  assert.equal([...updated.matchAll(/<nominal>(\d+)<\/nominal>/g)].reduce((sum,m)=>sum+Number(m[1]),0),3);
  const drawAfter=JSON.parse(await readFile(path.join(config.workspace,'rotation-draw.json'),'utf8'));
  assert.deepEqual(drawAfter.set,drawBefore.set);
}));
test('rotation agent runs without server executable and stops only itself through the normal command queue',()=>setup(async config=>{
  const file=path.join(config.workspace,'agent.json');
  config.restartPlan={timezone:'UTC',times:[new Date(Date.now()+120000).toISOString().slice(11,16)],leadMinutes:5};
  await writeFile(file,JSON.stringify(config));
  await runAgent(file,true);
  const status=JSON.parse(await readFile(path.join(config.workspace,'status.json'),'utf8'));
  assert.equal(status.stage,'waiting'); assert.ok(status.preparedRotation?.release);
  await queueAgentCommand(config,'stop');
  await runAgent(file,true);
  assert.equal(JSON.parse(await readFile(path.join(config.workspace,'status.json'),'utf8')).stage,'stopped');
  await assert.rejects(stat(path.join(config.workspace,'agent.lock')),{code:'ENOENT'});
}));


test('apply now writes every rule immediately with a fresh random cycle, exact budgets and exclusions',()=>setup(async config=>{
  const project=await openProject(config.project),snapshot=project.snapshot;
  const state=toggleRotationVariant(snapshot.report,project.state,'f','Item9',false);
  state.sets[0].rules.push({id:'numbers',priority:100,selector:{},changes:{lifetime:9000,restock:120}});
  await saveProject(config.project,snapshot,state);
  const request={project:config.project,target:config.target,workspace:config.workspace};
  const cycles=new Set<string>();
  for(let n=0;n<3;n++){
    const result=await applyRotationNow(request,'s');
    assert.equal(result.repeated,false);assert.match(result.cycle,/^manual:/);cycles.add(result.cycle);
    const expected=poolAllocations(setForRotationCycle(state.sets[0],result.cycle).pools![0]);
    const runtimeXml=await readFile(path.join(config.target,'ce-tailor-runtime/types.xml'),'utf8');
    assert.doesNotMatch(runtimeXml,/lifetime|restock/);
    assert.match(await readFile(path.join(config.target,'db/types.xml'),'utf8'),/<lifetime>3600<\/lifetime>/);
    const counts=new Map([...runtimeXml.matchAll(/<type name="(\w+)">\s*<nominal>(\d+)<\/nominal>\s*<min>(\d+)<\/min>/g)].map(m=>[m[1],{nominal:Number(m[2]),min:Number(m[3])}]));
    assert.equal(counts.size,10);
    const current=await importMission(config.target);
    for(const type of current.report.types){
      assert.equal(counts.get(type.name)!.nominal,(expected[type.name]??{nominal:0}).nominal);
      assert.equal(counts.get(type.name)!.min,(expected[type.name]??{min:0}).min);
      assert.equal(type.values.lifetime,3600);assert.equal(type.values.restock,60);
    }
    assert.equal([...counts.values()].reduce((sum,t)=>sum+t.nominal,0),2);
    assert.equal(counts.get('Item9')!.nominal,0);
  }
  assert.equal(cycles.size,3);
  assert.equal(await readFile(path.join(config.target,'storage_1/persistence.bin'),'utf8'),'KEEP');
  assert.equal((await openProject(config.project)).snapshot.report.snapshot,(await importMission(config.target)).report.snapshot);
  await assert.rejects(stat(path.join(config.workspace,'rotation-draw.json')),{code:'ENOENT'});
  const journal=JSON.parse(await readFile(path.join(config.workspace,'journal.json'),'utf8'));
  assert.equal(journal.status,'committed');assert.ok(journal.changes[0].before);assert.ok(journal.changes[0].after);
}));

test('apply now keeps stable policies unchanged and shares its baseline with later scheduled rotation',()=>setup(async config=>{
  const {snapshot,state}=await openProject(config.project);
  state.sets[0].pools![0].policy='split';await saveProject(config.project,snapshot,state);
  const first=await applyRotationNow(config,'s'),bytes=await readFile(path.join(config.target,'db/types.xml'));
  const second=await applyRotationNow(config,'s');
  assert.notEqual(first.cycle,second.cycle);assert.equal(second.changedFiles,0);
  assert.deepEqual(await readFile(path.join(config.target,'db/types.xml')),bytes);
  const scheduled=await rotationTick(config,()=>new Date('2026-12-22T04:55:00Z'));
  assert.ok(scheduled.preparedRotation?.release);
}));

test('apply now rejects unknown sets and preserves foreign edits both before and after deployment',()=>setup(async config=>{
  const file=path.join(config.target,'db/types.xml'),before=await readFile(file);
  await assert.rejects(applyRotationNow(config,'missing'),/konfiguracji/);
  assert.deepEqual(await readFile(file),before);
  await writeFile(file,'foreign before');
  await assert.rejects(applyRotationNow(config,'s'),/Pula|Obca|diagnostyki/);assert.equal(await readFile(file,'utf8'),'foreign before');
  await writeFile(file,before);await applyRotationNow(config,'s');
  await writeFile(file,'foreign after');
  await assert.rejects(applyRotationNow(config,'s'),/Pula|Obca|diagnostyki/);assert.equal(await readFile(file,'utf8'),'foreign after');
}));

test('manual edits are read directly and preserved by rotation',()=>setup(async config=>{
  const file=path.join(config.target,'db/types.xml');
  const xml=(await readFile(file,'utf8')).replace('<unknown','<usage name="Town"/><unknown');
  await writeFile(file,xml);
  assert.deepEqual((await openProject(config.project)).snapshot.report.types[0].usage,['Town']);
  await applyRotationNow(config,'s');
  assert.equal(await readFile(file,'utf8'),xml);
}));

test('a committed draw can move only with matching contents and CE registration',()=>setup(async config=>{
  const core = path.join(config.target,'cfgeconomycore.xml');
  await writeFile(core,'<economycore></economycore>');
  const project = await openProject(config.project);
  const fresh = await refreshMission(project.snapshot,project.state,config.target);
  await saveProject(config.project,fresh.snapshot,fresh.state);
  await applyRotationNow(config,'s');
  const moved = path.join(config.target,'Custom_CE/ce-tailor-runtime');
  await mkdir(path.dirname(moved),{recursive:true});
  await rename(path.join(config.target,'ce-tailor-runtime'),moved);
  await assert.rejects(applyRotationNow(config,'s'),/ENOENT/);
  await writeFile(core,(await readFile(core,'utf8')).replace('folder="ce-tailor-runtime"','folder="Custom_CE/ce-tailor-runtime"'));
  const file = path.join(moved,'types.xml');
  const draw = await readFile(file);
  await writeFile(file,'changed');
  await assert.rejects(applyRotationNow(config,'s'),/Obca zmiana/);
  await writeFile(file,draw);
  await applyRotationNow(config,'s');
  assert.match(await readFile(file,'utf8'),/Generated by CE Tailor/);
}));

test('rotation reuses the runtime registered under Custom_CE on refresh and deployment',()=>setup(async config=>{
  const core = path.join(config.target,'cfgeconomycore.xml');
  const registration = '<economycore><ce folder="Custom_CE/ce-tailor-runtime"><file name="types.xml" type="types"/></ce></economycore>';
  await writeFile(core,registration);
  const project = await openProject(config.project);
  const fresh = await refreshMission(project.snapshot,project.state,config.target);
  await saveProject(config.project,fresh.snapshot,fresh.state);
  await applyRotationNow(config,'s');
  const runtime = 'Custom_CE/ce-tailor-runtime/types.xml';
  assert.match(await readFile(path.join(config.target,runtime),'utf8'),/Generated by CE Tailor/);
  assert.equal(await readFile(core,'utf8'),registration);
  const refreshed = await refreshMission(fresh.snapshot,fresh.state,config.target);
  assert.equal(refreshed.snapshot.report.types.length,10);
  assert.deepEqual(refreshed.snapshot.files.get(runtime),fresh.snapshot.files.get(runtime));
}));

test('manual and scheduled draws use one ignored numeric override and inherit edited profiles',()=>setup(async config=>{
  const file=path.join(config.target,'db/types.xml'),original=await readFile(file,'utf8');
  const core=path.join(config.target,'cfgeconomycore.xml'),runtime=path.join(config.target,'ce-tailor-runtime/types.xml');
  await writeFile(core,'<economycore><!-- preserve --></economycore>');
  await writeFile(path.join(config.target,'.gitignore'),'keep-me');
  const project=await openProject(config.project);
  const fresh=await refreshMission(project.snapshot,project.state,config.target);
  await saveProject(config.project,fresh.snapshot,fresh.state);
  await applyRotationNow(config,'s');
  assert.equal(await readFile(file,'utf8'),original);
  assert.equal(await readFile(path.join(config.target,'.gitignore'),'utf8'),'keep-me\n/ce-tailor-runtime/\n');
  const first=await importMission(config.target);
  assert.equal(first.report.types.length,10);
  assert.equal(first.report.problems.filter(p=>p.severity==='error').length,0);
  const draw=await readFile(runtime,'utf8');
  assert.equal((draw.match(/<type name=/g)??[]).length,10);
  assert.doesNotMatch(draw,/flags|usage|lifetime|unknown/);
  const edited=original.replace('<unknown','<usage name="Test"/><unknown');
  await writeFile(file,edited);
  await rotationTick(config,()=>new Date('2026-12-22T04:55:00Z'));
  assert.equal(await readFile(file,'utf8'),edited);
  assert.equal((await readFile(core,'utf8')).split('ce-tailor-runtime').length,2);
  const live=await importMission(config.target);
  assert.deepEqual(live.report.types[0].usage,['Test']);
  assert.equal(live.report.types[0].values.nominal,1);
  await applyRotationNow(config,'s');
  assert.equal((await importMission(config.target)).report.snapshot,live.report.snapshot);
  await rm(runtime);
  assert.equal((await importMission(config.target)).report.snapshot,live.report.snapshot);
  await applyRotationNow({...config,workspace:config.workspace+'-clone'},'s');
  assert.match(await readFile(runtime,'utf8'),/Generated by CE Tailor/);
  await writeFile(runtime,'other');
  await assert.rejects(applyRotationNow(config,'s'),/Pula|Obca|diagnostyki/);
  assert.equal(await readFile(runtime,'utf8'),'other');
}));

test('rotation health distinguishes liveness from XML success and stale heartbeats',()=>{
  const now=Date.now();
  const status={pid:123,heartbeat:new Date(now).toISOString(),stage:'blocked' as const,error:'EPERM'};
  assert.equal(rotationHealth(false,status,5,now),'stopped');
  assert.equal(rotationHealth(true,undefined,5,now),'starting');
  assert.equal(rotationHealth(true,status,5,now),'blocked');
  assert.equal(rotationHealth(true,status,5,now+31000),'stale');
  assert.equal(rotationHealth(true,{...status,stage:'waiting'},5,now),'waiting');
});

test('legacy migration preserves the last deployed base and logs manual success and failure',()=>setup(async config=>{
  const file=path.join(config.target,'db/types.xml');
  await writeFile(path.join(config.target,'cfgeconomycore.xml'),'<economycore><!-- test --></economycore>');
  const {snapshot,state}=await openProject(config.project);
  const fresh=await refreshMission(snapshot,state,config.target);
  await saveProject(config.project,fresh.snapshot,fresh.state);
  const {DeploymentManager}=await import('../src/core/deployment');
  const controller={assertStopped:async()=>{},stop:async()=>{},start:async()=>{}};
  const manager=new DeploymentManager(config.workspace,config.target,controller);
  await manager.deploy(fresh.snapshot,fresh.state.sets[0],'legacy');
  const original=await readFile(file);
  assert.notDeepEqual(original,fresh.snapshot.files.get('db/types.xml'));
  const applied=await applyRotationNow(config,'s');
  assert.deepEqual(await readFile(file),original);
  await assert.rejects(applyRotationNow(config,'unknown'));
  const events=await recentEvents(config.workspace);
  assert.deepEqual(events.map(event=>event.kind),['error','manual']);
  assert.equal(events[1].release,applied.release);
  assert.equal(events[1].target,config.target);
}));

test('grouping writes the base profile once and keeps individual lifetimes and counts',()=>setup(async config=>{
  const file=path.join(config.target,'db/types.xml');
  const xml=(await readFile(file,'utf8')).replace('<unknown','<usage name="Town"/><unknown').replace('3600','7000');
  await writeFile(file,xml);
  const snapshot=await importMission(config.target);
  const state=initialState(snapshot);
  state.families=[{id:'new',name:'Items',members:pool.members,excluded:[],evidence:'manual',discoverNew:false}];
  await saveProject(config.project,snapshot,state,config.target,{},['new']);
  const saved=await readFile(file,'utf8');
  assert.equal(saved.match(/<usage name="Town"/g)?.length,10);
  assert.equal(saved.match(/<lifetime>7000/g)?.length,1);
  assert.equal(saved.match(/<nominal>1/g)?.length,10);
  const manual=saved.replace('Town','Farm');
  await writeFile(file,manual);
  const reopened=await openProject(config.project);
  await saveProject(config.project,reopened.snapshot,reopened.state);
  assert.equal(await readFile(file,'utf8'),manual);
  await writeFile(file,manual.replace('Farm','Mine'));
  await saveProject(config.project,reopened.snapshot,reopened.state,config.target,{},['new']);
  const synced=await readFile(file,'utf8');
  assert.equal(synced.match(/<usage name="Mine"/g)?.length,10);
  assert.equal(synced.match(/<lifetime>7000/g)?.length,1);
}));

test('saving settings preserves hand edits even for a newly discovered member and a changed preview base',()=>setup(async config=>{
  const file=path.join(config.target,'db/types.xml');
  const {snapshot,state}=await openProject(config.project);
  const manual=(await readFile(file,'utf8')).replace('<unknown','<usage name="Admin"/><unknown').replace('3600','2531');
  await writeFile(file,manual);
  state.sets[0].pools![0].spawnBase='Item0';
  state.families![0].members=state.families![0].members.slice(0,9);
  state.sets[0].pools![0].members=state.families![0].members;
  state.sets[0].rules.push({id:'legacy',priority:10,selector:{},changes:{lifetime:7200}});
  await saveProject(config.project,snapshot,state);
  assert.equal(await readFile(file,'utf8'),manual);
  const latest=await openProject(config.project);
  assert.equal(latest.snapshot.report.types[0].values.lifetime,2531);
  assert.equal(latest.state.sets[0].rules.length,0);
  assert.deepEqual(latest.snapshot.report.types[0].usage,['Admin']);
  latest.state.families![0].members.push('Item9');
  await saveProject(config.project,latest.snapshot,latest.state);
  assert.equal(await readFile(file,'utf8'),manual);
}));
