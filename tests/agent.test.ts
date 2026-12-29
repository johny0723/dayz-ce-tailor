import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,cp,copyFile,chmod,readFile,writeFile,rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { importMission } from '../src/core/importer';
import { initialState,saveProject } from '../src/core/project';
import { queueAgentCommand,type AgentConfig } from '../src/core/agent';
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve,ms));
test('independent agent consumes a restart command, installs configuration, starts its own process and stops cleanly', { timeout: 120000 },async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(),'atlas-agent-test-'));
  const target = path.join(directory,'mission'),project = path.join(directory,'project'),workspace = path.join(directory,'manager');
  const executable = path.join(directory,process.platform==='win32' ? 'atlas-agent-test-server.exe' : 'atlas-agent-test-server');
  const pidfile = path.join(directory,'server-pid.txt');
  let agent: ReturnType<typeof spawn> | undefined; let stderr = '';
  try {
    await cp(path.resolve('tests/fixtures/mission-alpha'),target,{ recursive: true });
    await copyFile(process.execPath,executable); if (process.platform!=='win32') await chmod(executable,0o755);
    const snapshot = await importMission(target),state = initialState(snapshot);
    state.sets = [{ id:'s',name:'Managed set',snapshot:state.snapshot,rules:[{ id:'r',priority:1,selector:{},changes:{ nominal:20,min:0 } }] }]; state.schedule.fallback = 's';
    await saveProject(project,snapshot,state);
    const config: AgentConfig = { version:1,project,target,workspace,restartOnSetChange:false,startOnLaunch:false,pollSeconds:5,process:{ executable,args:['-e','require("fs").writeFileSync(process.argv[1],String(process.pid));setInterval(()=>{},1000)',pidfile],cwd:directory,shutdown:{ executable:process.execPath,args:['-e','process.kill(Number(require("fs").readFileSync(process.argv[1],"utf8")))',pidfile] },stopTimeoutMs:10000 } };
    const configFile = path.join(directory,'agent.json'); await writeFile(configFile,JSON.stringify(config));
    agent = spawn(process.execPath,['--import','tsx','src/cli.ts','agent',configFile],{ cwd:process.cwd(),windowsHide:true,stdio:['ignore','ignore','pipe'] });
    agent.stderr?.on('data',data => { stderr += String(data); });
    const wait = async (probe: () => Promise<boolean>) => { for (let i=0;i<800;i++) { if (await probe()) return; if (agent?.exitCode!==null) throw new Error('Agent exited: '+stderr); await sleep(100); } throw new Error('Agent timeout: '+stderr); };
    const status = async () => { try { return JSON.parse(await readFile(path.join(workspace,'status.json'),'utf8')); } catch { return {}; } };
    await wait(async () => (await status()).stage==='waiting');
    await queueAgentCommand(config,'restart','s');
    await wait(async () => (await status()).deployed?.setId==='s');
    // Deployment and OS spawn can finish before the child executes its startup code.
    await wait(async () => { try { return Number(await readFile(pidfile,'utf8'))>0; } catch { return false; } });
    assert.ok((await readFile(path.join(target,'db','types.xml'),'utf8')).includes('<nominal> 20 </nominal>'));
    const pid = Number(await readFile(pidfile,'utf8')); assert.ok(pid>0); process.kill(pid,0);
    await queueAgentCommand(config,'stop');
    await wait(async () => (await status()).stage==='stopped');
    await new Promise<void>(resolve => { if (agent?.exitCode!==null) resolve(); else agent!.once('exit',() => resolve()); });
    assert.equal(agent.exitCode,0,stderr); assert.throws(() => process.kill(pid,0));
  } finally {
    if (agent && agent.exitCode===null) { agent.kill(); await new Promise(resolve => agent!.once('exit',resolve)); }
    try { const pid = Number(await readFile(pidfile,'utf8')); if (pid>0) process.kill(pid); } catch {}
    await rm(directory,{ recursive:true,force:true });
  }
});
