import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readdir,rm,readFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Worker} from 'node:worker_threads';
import {importMission} from '../src/core/importer';
import {saveProject,openProject,exportMission,initialState} from '../src/core/project';
import {exportProjectArchive,openProjectArchive} from '../src/core/archive';
const fixture=path.resolve('tests/fixtures/mission-alpha');

test('cancelled export and archive never publish a partial target and can be retried',async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'atlas-cancel-export-'));
  try{
    const snapshot=await importMission(fixture),state=initialState(snapshot),target=path.join(directory,'mission'),zip=path.join(directory,'project.zip');
    const first=new AbortController();await assert.rejects(exportMission(target,snapshot,undefined,fixture,{signal:first.signal,progress:p=>{if(p.done===1)first.abort(new Error('cancel export'));}}),/cancel export/);
    assert.deepEqual(await readdir(directory),[]);
    await exportMission(target,snapshot,undefined,fixture);assert.equal((await importMission(target)).report.snapshot,snapshot.report.snapshot);
    const second=new AbortController();await assert.rejects(exportProjectArchive(zip,snapshot,state,fixture,{signal:second.signal,progress:p=>{if(p.phase==='Kompresja archiwum')second.abort(new Error('cancel archive'));}}),/cancel archive/);
    assert.deepEqual(await readdir(directory),['mission']);
    await exportProjectArchive(zip,snapshot,state,fixture);assert.equal((await openProjectArchive(zip)).snapshot.report.snapshot,snapshot.report.snapshot);
  }finally{await rm(directory,{recursive:true,force:true});}
});
test('cancelled new save leaves a reusable empty directory; cancelling before commit preserves previous SQLite state',async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'atlas-cancel-project-'));
  try{
    const snapshot=await importMission(fixture),state=initialState(snapshot),project=path.join(directory,'project');await mkdir(project);
    const first=new AbortController();await assert.rejects(saveProject(project,snapshot,state,fixture,{signal:first.signal,progress:p=>{if(p.phase==='Zapis źródeł projektu'&&p.done===1)first.abort(new Error('cancel new'));}}),/cancel new/);
    assert.deepEqual(await readdir(project),[]);assert.deepEqual(await readdir(directory),['project']);
    await saveProject(project,snapshot,state,fixture);
    const second=new AbortController();await assert.rejects(saveProject(project,snapshot,{...state,name:'Uncommitted'},fixture,{signal:second.signal,progress:p=>{if(p.phase==='Zatwierdzanie projektu')second.abort(new Error('cancel commit'));}}),/cancel commit/);
    assert.equal((await openProject(project)).state.name,state.name);
    await saveProject(project,snapshot,{...state,name:'Committed'},fixture);assert.equal((await openProject(project)).state.name,'Committed');
  }finally{await rm(directory,{recursive:true,force:true});}
});
test('shared-memory cancellation reaches the real worker and leaves its loaded mission usable', {timeout:30000},async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'atlas-cancel-worker-'));
  const worker=new Worker(path.resolve('tests/helpers/source-worker.cjs'));
  let sequence=0;
  const request=(op:string,args:unknown[],abortPhase?:string)=>new Promise<any>((resolve,reject)=>{
    const id=++sequence,flag=new Int32Array(new SharedArrayBuffer(4));
    const cleanup=()=>{worker.off('message',onMessage);worker.off('error',onError);};
    const onError=(error:Error)=>{cleanup();reject(error);};
    const onMessage=(message:any)=>{if(message.progress&&message.progress.phase===abortPhase)Atomics.store(flag,0,1);if(message.id!==id)return;cleanup();message.error?reject(new Error(message.error)):resolve(message.result);};
    worker.on('message',onMessage);worker.once('error',onError);worker.postMessage({id,op,args,cancel:flag.buffer});
  });
  try{
    const view=await request('import',[fixture]);
    await assert.rejects(request('save',[path.join(directory,'project'),view.state],'Przygotowanie zapisu projektu'),/anulowana/);
    assert.deepEqual(await readdir(path.join(directory,'project')),[]);
    assert.equal(await request('source',['db/types.xml']),(await readFile(path.join(fixture,'db/types.xml'),'utf8')));
    await request('save',[path.join(directory,'project'),view.state]);assert.equal((await openProject(path.join(directory,'project'))).snapshot.report.snapshot,view.report.snapshot);
  }finally{await worker.terminate();await rm(directory,{recursive:true,force:true});}
});
