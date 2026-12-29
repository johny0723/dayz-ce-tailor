import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,readFile,rm,writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { checkUpdate,downloadUpdate,newer,validateUpdateManifest,verifyUpdate,type UpdateManifest } from '../src/core/updates';
test('update manifest pins product, platform, stable version and HTTPS',()=>{
  assert.equal(newer('0.2.0','0.1.9'),true);assert.equal(newer('1.0.0','1.0.0'),false);assert.equal(newer('0.9.9','1.0.0'),false);
  assert.throws(()=>validateUpdateManifest({product:'other'}));assert.throws(()=>newer('0.3.0-beta','0.2.0'));
});
test('installer download verifies bytes before publication, rejects corruption and never executes the file',async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'atlas-update-test-'));
  const bytes=Buffer.from('synthetic installer bytes, not executable');
  const manifest:UpdateManifest={product:'dayz-ce-tailor',platform:'win32-x64',version:'0.3.0',url:'https://example.test/installer.exe',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
  const transport=(async()=>new Response(bytes)) as typeof fetch;
  try{
    const checked=await checkUpdate('https://example.test/update.json','0.2.0',(async()=>new Response(JSON.stringify(manifest))) as typeof fetch);assert.equal(checked.available,true);
    const file=await downloadUpdate(manifest,directory,undefined,undefined,transport);assert.deepEqual(await readFile(file),bytes);await verifyUpdate(file,manifest);
    await writeFile(file,'modified');await assert.rejects(verifyUpdate(file,manifest),/zmienił/);
    await assert.rejects(downloadUpdate({...manifest,version:'0.4.0'},directory,undefined,undefined,(async()=>new Response('wrong')) as typeof fetch),/niezgodny/);
    await assert.rejects(checkUpdate('http://example.test/update.json','0.2.0',transport),/HTTPS/);
  }finally{await rm(directory,{recursive:true,force:true});}
});
