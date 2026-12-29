import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,rm,symlink} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {assertSeparate,assertProjectLocation,PROJECT_DIRECTORY} from '../src/core/paths';
test('new nested runtime directories are allowed only outside the mission, including through junctions',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'atlas-paths-')),mission=path.join(root,'mission');
 try{
  await mkdir(mission);await assertSeparate(mission,path.join(root,'new-profile','deployment','workspace'));
  await assert.rejects(assertSeparate(mission,path.join(mission,'new','runtime')),/osobny katalog/);
  const alias=path.join(root,'alias');await symlink(mission,alias,process.platform==='win32'?'junction':'dir');
  await assert.rejects(assertSeparate(mission,path.join(alias,'new','runtime')),/osobny katalog/);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('project exception is limited to the excluded mission child, even through junctions',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'tailor-project-paths-')),mission=path.join(root,'mission');
 try {
  await mkdir(mission);await assertProjectLocation(mission,path.join(mission,PROJECT_DIRECTORY));
  await assert.rejects(assertProjectLocation(mission,path.join(mission,'other')),/osobny katalog/);
  await assert.rejects(assertProjectLocation(mission,path.join(mission,'db',PROJECT_DIRECTORY)),/osobny katalog/);
  await assert.rejects(assertProjectLocation(mission,mission),/osobny katalog/);
  const alias=path.join(root,'alias');await symlink(mission,alias,process.platform==='win32'?'junction':'dir');
  await assertProjectLocation(mission,path.join(alias,PROJECT_DIRECTORY));
  await assert.rejects(assertProjectLocation(mission,path.join(alias,'other')),/osobny katalog/);
  const nested=path.join(mission,'nested');await mkdir(nested);
  await symlink(nested,path.join(mission,PROJECT_DIRECTORY),process.platform==='win32'?'junction':'dir');
  await assert.rejects(assertProjectLocation(mission,path.join(mission,PROJECT_DIRECTORY)),/osobny katalog/);
 } finally {await rm(root,{recursive:true,force:true});}
});
