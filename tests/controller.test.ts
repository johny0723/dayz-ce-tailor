import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,copyFile,chmod,readFile,rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { LocalProcessController } from '../src/core/controller';
test('local controller proves exit of its own test process and refuses deployment while it runs', { timeout: 60000 },async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(),'atlas-process-test-'));
  const executable = path.join(directory,process.platform==='win32' ? 'atlas-test-server.exe' : 'atlas-test-server');
  const pidfile = path.join(directory,'pid.txt');
  await copyFile(process.execPath,executable); if (process.platform!=='win32') await chmod(executable,0o755);
  const controller = new LocalProcessController({ executable,args: ['-e','require("fs").writeFileSync(process.argv[1],String(process.pid));setInterval(()=>{},1000)',pidfile],cwd: directory,shutdown: { executable: process.execPath,args: ['-e','process.kill(Number(require("fs").readFileSync(process.argv[1],"utf8")))',pidfile] },stopTimeoutMs: 10000 });
  try {
    await controller.assertStopped(); await controller.start();
    for (let i=0;i<100;i++) { try { await readFile(pidfile); break; } catch { await new Promise(resolve => setTimeout(resolve,50)); } }
    assert.equal(controller.isOwnedRunning(),true); await assert.rejects(controller.assertStopped(),/nadal działa/);
    await controller.stop(); await controller.assertStopped(); assert.equal(controller.isOwnedRunning(),false);
  } finally { if (controller.isOwnedRunning()) await controller.stop(); await rm(directory,{ recursive: true,force: true }); }
});
test('a process that exits immediately cannot be recorded as a successful server start', {timeout:60000},async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'atlas-start-fail-'));
  const executable=path.join(directory,process.platform==='win32'?'atlas-fail-server.exe':'atlas-fail-server');
  await copyFile(process.execPath,executable);if(process.platform!=='win32')await chmod(executable,0o755);
  const controller=new LocalProcessController({executable,args:['-e','process.exit(42)'],cwd:directory,stopTimeoutMs:1000,startup:{timeoutMs:10000,minUptimeMs:500}});
  try { await assert.rejects(controller.start(),/przed potwierdzeniem/);await controller.assertStopped();assert.equal(controller.isOwnedRunning(),false); }
  finally {await rm(directory,{recursive:true,force:true});}
});
test('readiness command waits for application state; a timeout keeps the process for graceful shutdown', {timeout:60000},async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'atlas-ready-test-'));
  const executable=path.join(directory,process.platform==='win32'?'atlas-ready-server.exe':'atlas-ready-server');
  const pidfile=path.join(directory,'pid.txt'),readyfile=path.join(directory,'ready.txt');
  await copyFile(process.execPath,executable);if(process.platform!=='win32')await chmod(executable,0o755);
  const base={executable,args:['-e','const f=require("fs");f.writeFileSync(process.argv[1],String(process.pid));setTimeout(()=>f.writeFileSync(process.argv[2],"ready"),700);setInterval(()=>{},1000)',pidfile,readyfile],cwd:directory,stopTimeoutMs:10000,shutdown:{executable:process.execPath,args:['-e','process.kill(Number(require("fs").readFileSync(process.argv[1],"utf8")))',pidfile]}};
  let controller=new LocalProcessController({...base,startup:{timeoutMs:10000,minUptimeMs:100,probe:{executable:process.execPath,args:['-e','process.exit(require("fs").existsSync(process.argv[1])?0:1)',readyfile]}}});
  try {
    await controller.start();assert.equal(await readFile(readyfile,'utf8'),'ready');await controller.stop();
    controller=new LocalProcessController({...base,startup:{timeoutMs:1000,minUptimeMs:100,probe:{executable:process.execPath,args:['-e','process.exit(1)']}}});
    await assert.rejects(controller.start(),/Nie potwierdzono gotowości/);
    assert.equal(controller.isOwnedRunning(),true);
    await assert.rejects(controller.start(),/bez potwierdzenia gotowości/);
    await controller.stop();await controller.assertStopped();
  } finally {if(controller.isOwnedRunning())await controller.stop();await rm(directory,{recursive:true,force:true});}
});
