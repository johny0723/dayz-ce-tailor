import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,mkdir,writeFile,readFile,rm,rename } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { refreshMission } from '../src/core/refresh';
import { importMission } from '../src/core/importer';
import { initialState,saveProject,openProject } from '../src/core/project';
import { attachPackage } from '../src/core/packages';
import { materialize } from '../src/core/sets';
import type { Snapshot,ProjectState } from '../src/core/model';

const type = (name: string,lifetime=7200,duplicate=false) => `<type name="${name}"><nominal>2</nominal><min>0</min><lifetime>${lifetime}</lifetime>${duplicate ? '<lifetime>7200</lifetime>' : ''}<restock>60</restock><unknown keep="yes"/></type>`;
async function setup(work: (directory: string,mission: string,snapshot: Snapshot,state: ProjectState)=>Promise<void>) {
  const directory=await mkdtemp(path.join(os.tmpdir(),'atlas-refresh-')),mission=path.join(directory,'mission');
  try {
    await mkdir(path.join(mission,'db'),{recursive:true}); await writeFile(path.join(mission,'db/types.xml'),'<types>'+type('Rifle')+type('Rifle_Black')+'</types>');
    const snapshot=await importMission(mission),state=initialState(snapshot);
    state.families=[{id:'family',name:'Rifle',members:['Rifle','Rifle_Black'],excluded:['Rifle_White'],evidence:'name',matchKey:'name:Rifle',discoverNew:true}];
    state.sets=[{id:'set',name:'Economy',snapshot:state.snapshot,rules:[{id:'life',priority:1,selector:{ids:[snapshot.report.types.find(t=>t.name==='Rifle')!.id]},changes:{lifetime:9000}}],pools:[{id:'pool',name:'Rifle',familyId:'family',members:['Rifle','Rifle_Black'],autoInclude:true,policy:'random-split',cycleId:'pinned',nominal:2,min:0}]}];
    state.schedule.fallback='set';state.mapTerrain='chernarusplus';
    await work(directory,mission,snapshot,state);
  } finally { await rm(directory,{recursive:true,force:true}); }
}
test('refresh remaps ordinal IDs by class name, preserves unsaved settings and includes permitted new variants',()=>setup(async(directory,mission,snapshot,state)=>{
  const unchanged=structuredClone(state);
  const xml='<types>'+type('Inserted')+type('Rifle_Black')+type('Rifle',3600)+type('Rifle_Green')+type('Rifle_White')+'</types>';
  await writeFile(path.join(mission,'db/types.xml'),xml);await writeFile(path.join(mission,'extra.txt'),'new');
  const next=await refreshMission(snapshot,state,mission);
  assert.deepEqual(next.summary,{changed:1,added:1,removed:0});assert.deepEqual(state,unchanged);
  assert.equal(next.state.sets[0].id,'set');assert.equal(next.state.sets[0].rules[0].id,'life');
  assert.deepEqual(next.state.schedule,state.schedule);assert.equal(next.state.mapTerrain,'chernarusplus');
  assert.deepEqual(next.state.families![0].excluded,['Rifle_White']);
  assert.ok(next.state.sets[0].pools![0].members.includes('Rifle_Green'));assert.ok(!next.state.sets[0].pools![0].members.includes('Rifle_White'));
  assert.equal(next.state.sets[0].pools![0].cycleId,'pinned');
  const rule=next.state.sets[0].rules[0];assert.equal(rule.selector.ids![0],next.snapshot.report.types.find(t=>t.name==='Rifle')!.id);
  assert.notEqual(rule.selector.ids![0],state.sets[0].rules[0].selector.ids![0]);
  const output=materialize(next.snapshot,next.state.sets[0]).get('db/types.xml')!.toString();
  assert.match(output,/<type name="Rifle"><nominal>\d<\/nominal><min>0<\/min><lifetime>9000<\/lifetime>/);
  assert.match(output,/<type name="Inserted"><nominal>2<\/nominal><min>0<\/min><lifetime>7200<\/lifetime>/);
  assert.equal(await readFile(path.join(mission,'db/types.xml'),'utf8'),xml);
  await saveProject(path.join(directory,'project'),next.snapshot,next.state,mission);
  assert.deepEqual((await openProject(path.join(directory,'project'))).state,JSON.parse(JSON.stringify(next.state)));
  assert.deepEqual((await refreshMission(next.snapshot,next.state,mission)).summary,{changed:0,added:0,removed:0});
}));
test('moved definitions retain their rules but removed or ambiguous referenced classes reject refresh without mutating state',()=>setup(async(_directory,mission,snapshot,state)=>{
  await rename(path.join(mission,'db/types.xml'),path.join(mission,'db/moved.xml'));
  await writeFile(path.join(mission,'cfgeconomycore.xml'),'<economycore><ce folder="db"><file name="moved.xml" type="types"/></ce></economycore>');
  const moved = await refreshMission(snapshot,state,mission);
  assert.equal(moved.state.sets[0].rules[0].selector.ids![0],moved.snapshot.report.types.find(t=>t.name==='Rifle')!.id);
  assert.equal(moved.snapshot.report.types.find(t=>t.name==='Rifle')!.origin.path,'db/moved.xml');
  await rm(path.join(mission,'cfgeconomycore.xml'));
  // Root db/types.xml is the active CE entry point; adding an unrelated class changes only ordinals.
  await writeFile(path.join(mission,'db/types.xml'),'<types>'+type('Other')+'</types>');
  await assert.rejects(refreshMission(snapshot,state,mission),/brak jednoznacznej klasy Rifle/);
  assert.equal(state.snapshot,snapshot.report.snapshot);
  await writeFile(path.join(mission,'db/types.xml'),'<types>'+type('Rifle')+type('Rifle')+type('Rifle_Black')+'</types>');
  await assert.rejects(refreshMission(snapshot,state,mission),/brak jednoznacznej klasy Rifle/);
}));
test('attached reference packages survive rereading source files; duplicate lifetime diagnostics disappear after correction',()=>setup(async(directory,mission,snapshot,state)=>{
  const pkg=path.join(directory,'catalog');await mkdir(pkg);
  await writeFile(path.join(pkg,'atlas-package.json'),JSON.stringify({format:1,id:'catalog',kind:'catalog',name:'Classes',revision:'1',gameVersion:'1',source:'test',license:'test',entries:[],catalog:'classes.json'}));
  await writeFile(path.join(pkg,'classes.json'),JSON.stringify([{name:'Rifle',equivalence:'rifle'}]));
  const attached=await attachPackage(snapshot,pkg);
  state={...state,snapshot:attached.report.snapshot,sets:state.sets.map(s=>({...s,snapshot:attached.report.snapshot}))};
  await writeFile(path.join(mission,'db/types.xml'),'<types>'+type('Rifle',7200,true)+type('Rifle_Black')+'</types>');
  const invalid=await refreshMission(attached,state,mission);
  assert.ok(invalid.snapshot.report.problems.some(p=>p.code==='TYPE_NUMBER_INVALID'));
  await writeFile(path.join(mission,'db/types.xml'),'<types>'+type('Rifle')+type('Rifle_Black')+'</types>');
  const fixed=await refreshMission(invalid.snapshot,invalid.state,mission);
  assert.ok(!fixed.snapshot.report.problems.some(p=>p.code==='TYPE_NUMBER_INVALID'));
  assert.equal(fixed.snapshot.report.packages![0].hash,attached.report.packages![0].hash);
  assert.equal(fixed.snapshot.report.catalog![0].name,'Rifle');
}));
test('real worker cancellation or refresh failure leaves the prior source and project usable',()=>setup(async(directory,mission,_snapshot,state)=>{
  const worker=new Worker(path.resolve('tests/helpers/source-worker.cjs'));let sequence=0;
  const request=(op:string,args:unknown[],abortPhase?:string)=>new Promise<any>((resolve,reject)=>{
    const id=++sequence,flag=new Int32Array(new SharedArrayBuffer(4));
    const cleanup=()=>{worker.off('message',onMessage);worker.off('error',onError);};
    const onError=(e:Error)=>{cleanup();reject(e);};
    const onMessage=(m:any)=>{if(m.progress?.phase===abortPhase)Atomics.store(flag,0,1);if(m.id!==id)return;cleanup();m.error?reject(new Error(m.error)):resolve(m.result);};
    worker.on('message',onMessage);worker.once('error',onError);worker.postMessage({id,op,args,cancel:flag.buffer});
  });
  try {
    await request('import',[mission]);const original=await request('source',['db/types.xml']);
    await writeFile(path.join(mission,'db/types.xml'),'<types>'+type('Inserted')+type('Rifle')+type('Rifle_Black')+'</types>');
    await assert.rejects(request('refresh',[mission,state],'Uzgadnianie reguł ze zmienionymi źródłami'),/anulowana/);
    assert.equal(await request('source',['db/types.xml']),original);
    await writeFile(path.join(mission,'db/types.xml'),'<types>'+type('Other')+'</types>');
    await assert.rejects(request('refresh',[mission,state]),/Nie wczytano/);assert.equal(await request('source',['db/types.xml']),original);
    await request('save',[path.join(directory,'project'),state]);
    assert.equal((await openProject(path.join(directory,'project'))).state.snapshot,state.snapshot);
  } finally { await worker.terminate(); }
}));
