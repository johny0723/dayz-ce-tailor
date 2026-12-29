import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cp,mkdtemp,mkdir,readFile,rename,rm,writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import AdmZip from 'adm-zip';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec=promisify(execFile);
import { importMission } from '../src/core/importer';
import { initialState,openProject,saveProject,exportMission } from '../src/core/project';
import { embeddedMission,projectSaveDirectory,resolveProjectDirectory } from '../src/core/project-location';
import { PROJECT_DIRECTORY,assertProjectLocation } from '../src/core/paths';

const fixture=path.resolve('tests/fixtures/mission-alpha');
test('mission and embedded project move together, retain edits and import/export only mission files',async()=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'tailor-portable-'));
  try {
    const mission=path.join(root,'mission');await cp(fixture,mission,{recursive:true});
    const snapshot=await importMission(mission),state=initialState(snapshot);
    state.sets=[{id:'custom',name:'Saved configuration',snapshot:state.snapshot,rules:[]}];
    const project=await projectSaveDirectory(mission);
    assert.equal(project,path.join(mission,PROJECT_DIRECTORY));
    await saveProject(project,snapshot,state,mission);
    await saveProject(project,snapshot,{...state,name:'Saved again'},mission);
    const staging=path.join(mission,'.dayz-ce-tailor-tmp-interrupted');await mkdir(staging);await writeFile(path.join(staging,'partial.sqlite'),'partial');
    assert.equal((await importMission(mission)).report.snapshot,snapshot.report.snapshot);
    const moved=path.join(root,'cloned-mission');await rename(mission,moved);
    const embedded=path.join(moved,PROJECT_DIRECTORY);
    assert.equal(await resolveProjectDirectory(moved),embedded);
    assert.equal(await embeddedMission(embedded),moved);
    assert.equal(await projectSaveDirectory(moved),embedded);
    const reopened=await openProject(moved);
    assert.equal(reopened.state.name,'Saved again');assert.deepEqual(reopened.state.sets,state.sets);
    await saveProject(embedded,reopened.snapshot,reopened.state,moved);
    const output=path.join(root,'release');await exportMission(output,reopened.snapshot,undefined,moved);
    assert.deepEqual([...((await importMission(output)).files.keys())],[...snapshot.files.keys()]);
    const zip=new AdmZip();zip.addLocalFolder(moved,'mission');const archive=path.join(root,'mission.zip');zip.writeZip(archive);
    assert.equal((await importMission(archive)).report.snapshot,snapshot.report.snapshot);
    await assert.rejects(saveProject(moved,snapshot,state,moved),/osobny katalog/);
    await assert.rejects(saveProject(path.join(moved,'db','project'),snapshot,state,moved),/osobny katalog/);
    await assert.rejects(assertProjectLocation(moved,path.dirname(moved)),/osobny katalog/);
    await assert.rejects(exportMission(path.join(moved,'release'),snapshot,undefined,moved),/osobny katalog/);
  } finally { await rm(root,{recursive:true,force:true}); }
});

test('the actual worker opens a moved mission project, refreshes and autosaves without importing itself', {timeout:30000},async()=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'tailor-worker-'));
  const worker=new Worker(path.resolve('tests/helpers/source-worker.cjs'));
  let sequence=0;
  const request=(op:string,...args:unknown[])=>new Promise<any>((resolve,reject)=>{
    const id=++sequence,cancel=new SharedArrayBuffer(4);
    const cleanup=()=>{worker.off('message',onMessage);worker.off('error',onError);};
    const onError=(e:Error)=>{cleanup();reject(e);};
    const onMessage=(m:any)=>{if(m.id!==id)return;cleanup();m.error?reject(new Error(m.error)):resolve(m.result);};
    worker.on('message',onMessage);worker.once('error',onError);worker.postMessage({id,op,args,cancel});
  });
  try {
    const mission=path.join(root,'mission');await cp(fixture,mission,{recursive:true});
    const snapshot=await importMission(mission),state=initialState(snapshot);
    await saveProject(path.join(mission,PROJECT_DIRECTORY),snapshot,state,mission);
    const moved=path.join(root,'moved');await rename(mission,moved);
    const view=await request('open',moved,false);
    const xml=path.join(moved,'db','types.xml');await writeFile(xml,(await readFile(xml,'utf8')).replace('<nominal> 12 </nominal>','<nominal> 13 </nominal>'));
    const refreshed=await request('refresh',moved,view.state);
    assert.equal(refreshed.summary.changed,1);assert.equal(refreshed.summary.added,0);
    const project=path.join(moved,PROJECT_DIRECTORY);await request('save',project,refreshed.state);
    assert.equal((await openProject(project)).snapshot.report.snapshot,refreshed.report.snapshot);
    const again=await request('refresh',moved,refreshed.state);
    assert.deepEqual(again.summary,{changed:0,added:0,removed:0});
    await assert.rejects(request('export',path.join(moved,'bad-release')),/osobny katalog/);
  } finally { await worker.terminate();await rm(root,{recursive:true,force:true}); }
});

test('Git with autocrlf preserves every source byte and SQLite via project attributes',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'tailor-git-'));
 try {
  const mission=path.join(root,'mission');await cp(fixture,mission,{recursive:true});
  // Pin a CRLF source so this catches accidental Git text normalization.
  await writeFile(path.join(mission,'notes.txt'),'line one\r\nline two\r\n');
  const snapshot=await importMission(mission),project=path.join(mission,PROJECT_DIRECTORY);
  await saveProject(project,snapshot,initialState(snapshot),mission);
  await exec('git',['init','-q',mission],{windowsHide:true});
  await exec('git',['-C',mission,'-c','core.autocrlf=true','add','--',PROJECT_DIRECTORY],{windowsHide:true});
  await assert.rejects(readFile(path.join(project,'objects')),{code:'ENOENT'});
  for(const name of ['project.sqlite']){
   const {stdout}=await exec('git',['-C',mission,'show',':'+PROJECT_DIRECTORY+'/'+name],{encoding:'buffer',windowsHide:true,maxBuffer:16*1024*1024});
   assert.deepEqual(stdout,await readFile(path.join(project,name)),name);
  }
 } finally {await rm(root,{recursive:true,force:true});}
});
