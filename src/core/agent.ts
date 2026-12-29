import { mkdir,readFile,rename,rm,readdir,open,stat } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { LocalProcessController,validateProcessConfig,type ProcessConfig } from './controller';
import { openProject } from './project';
import { DeploymentManager } from './deployment';
import { restartAndDeploy } from './restart';
import { selectSet } from './schedule';
import { validateRotationPlan,type RotationPlan,type RotationSlot } from './rotation-plan';
import { runRotationAgent } from './rotation-agent';
import { PROJECT_DIRECTORY,assertNoLink,assertSeparate,assertProjectLocation } from './paths';
export interface AgentConfig { version: 1; rotationOnly?: boolean; rotationSetId?: string; restartPlan?: RotationPlan; project: string; target: string; workspace: string; process: ProcessConfig; restartOnSetChange: boolean; startOnLaunch: boolean; pollSeconds: number }
export interface AgentStatus { pid: number; heartbeat: string; stage: 'waiting' | 'working' | 'blocked' | 'stopped'; error?: string; lastCycle?: string; deployed?: { release: string; setId: string; snapshot: string }; configFile?: string; nextRotation?: RotationSlot; preparedRotation?: { restartAt: string; release: string; setId: string } }
export function validateAgentConfig(config: AgentConfig): void {
  if (!config || config.version!==1 || ![config.project,config.target,config.workspace].every(p => typeof p==='string' && path.isAbsolute(p)) || typeof config.restartOnSetChange!=='boolean' || typeof config.startOnLaunch!=='boolean' || !Number.isInteger(config.pollSeconds) || config.pollSeconds<5 || config.pollSeconds>3600) throw new Error('Nieprawidłowa konfiguracja automatu.');
  if (config.rotationOnly!==undefined && typeof config.rotationOnly!=='boolean') throw new Error('Nieprawidłowy tryb automatu.');
  if (config.rotationSetId!==undefined && (typeof config.rotationSetId!=='string' || config.rotationSetId.length>200)) throw new Error('Nieprawidłowy set rotacji.');
  if (config.restartPlan) validateRotationPlan(config.restartPlan);
  if (config.rotationOnly && (!config.restartPlan || config.pollSeconds>30)) throw new Error('Tryb rotacji wymaga godzin restartów i sprawdzania co najwyżej co 30 sekund.');
  if (!config.rotationOnly) validateProcessConfig(config.process);
}
async function json<T>(file: string): Promise<T | undefined> { try { await assertNoLink(file); return JSON.parse(await readFile(file,'utf8')); } catch (error) { if ((error as NodeJS.ErrnoException).code!=='ENOENT') throw error; } }
async function atomicJson(file: string,value: unknown) {
  const tmp = file+'.tmp-'+randomUUID();
  try { const h = await open(tmp,'wx'); try { await h.writeFile(JSON.stringify(value,null,2)); await h.sync(); } finally { await h.close(); } await rename(tmp,file); }
  finally { await rm(tmp,{ force: true }); }
}
export async function readAgentConfig(file: string): Promise<AgentConfig> {
  const config = await json<AgentConfig>(file); if (!config) throw new Error('Brak konfiguracji automatu.'); validateAgentConfig(config); return config;
}
export async function queueAgentCommand(config: AgentConfig,operation: 'restart' | 'recover' | 'stop' | 'adopt',setId?: string): Promise<string> {
  validateAgentConfig(config); if (config.rotationOnly && operation!=='stop') throw new Error('Tryb rotacji obsługuje tylko zatrzymanie automatu.'); const directory = path.join(config.workspace,'commands');
  await mkdir(directory,{ recursive: true }); await assertNoLink(directory);
  const id = randomUUID(); await atomicJson(path.join(directory,id+'.json'),{ id,operation,setId }); return id;
}
import {startSender} from './discord';
export async function runAgent(configFile: string,once = false): Promise<void> {
  if(!once)startSender();
  const config = await readAgentConfig(configFile);
  await assertSeparate(config.target,config.workspace); await assertProjectLocation(config.target,config.project);
  await mkdir(config.workspace,{ recursive: true }); await assertNoLink(config.workspace);
  const lockFile = path.join(config.workspace,'agent.lock');
  let lock;
  try { lock = await open(lockFile,'wx'); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code!=='EEXIST') throw error;
    const owner = await json<{ pid: number }>(lockFile);
    if (!owner || !Number.isInteger(owner.pid) || owner.pid<=0) throw new Error('Nieprawidłowa blokada automatu.');
    try { process.kill(owner.pid,0); throw new Error('Automat już działa.'); } catch (probe) { if ((probe as NodeJS.ErrnoException).code!=='ESRCH') throw probe; }
    await rm(lockFile); lock = await open(lockFile,'wx');
  }
  await lock.writeFile(JSON.stringify({ pid: process.pid })); await lock.sync();
  if (config.rotationOnly) {
    try { await runRotationAgent(config,configFile,once); } finally { await lock.close(); await rm(lockFile,{ force: true }); }
    return;
  }
  const controller = new LocalProcessController(config.process);
  const statusFile = path.join(config.workspace,'status.json'),selectionFile = path.join(config.workspace,'selection.json');
  const commandDir = path.join(config.workspace,'commands'); await mkdir(commandDir,{ recursive: true }); await assertNoLink(commandDir);
  let first = true;
  let stopRequested = false;
  let cached: Awaited<ReturnType<typeof openProject>> | undefined,modified = -1;
  let lastError: string | undefined;
  const status = async (value: Partial<AgentStatus>) => atomicJson(statusFile,{ pid: process.pid,heartbeat: new Date().toISOString(),stage: 'waiting',configFile,...value });
  try {
    do {
      try {
        const stamp = (await stat(path.join(config.project,'project.sqlite'))).mtimeMs;
        if (!cached || modified!==stamp || path.basename(config.project).toLowerCase()===PROJECT_DIRECTORY) { cached = await openProject(config.project); modified = stamp; }
        const { snapshot,state } = cached;
        const manager = new DeploymentManager(config.workspace,config.target,controller);
        // Recovery is allowed only with positive stopped proof. A running unowned server is left alone.
        const current = await manager.status();
        if (current.journal && !['committed','rolledback'].includes(current.journal.status)) { await controller.assertStopped(); await manager.recover(); }
        let operated = false;
        for (const name of (await readdir(commandDir)).filter(name => /^[a-f0-9-]{36}\.json$/.test(name)).sort()) {
          const file = path.join(commandDir,name);
          const command = await json<{ id: string; operation: string; setId?: string }>(file);
          if (!command || command.id+'.json'!==name || !['restart','recover','stop','adopt'].includes(command.operation)) throw new Error('Nieprawidłowe polecenie automatu.');
          try {
            await status({ stage: 'working',lastCycle: command.id });
            if (command.operation==='stop') { await controller.stop(); stopRequested = true; }
            else if (command.operation==='adopt') { await controller.assertStopped(); await manager.acceptImportedBaseline(snapshot); }
            else if (command.operation==='recover') { await controller.assertStopped(); await manager.recover(); }
            else await restartAndDeploy({ snapshot,state,target: config.target,workspace: config.workspace,cycle: 'command:'+command.id,setId: command.setId },controller);
            await atomicJson(path.join(config.workspace,'command-result.json'),{ id: command.id,ok: true });
            lastError = undefined;
          } catch (error) {
            await atomicJson(path.join(config.workspace,'command-result.json'),{ id: command.id,ok: false,error: String(error) });
            throw error;
          } finally { await rm(file,{ force: true }); }
          operated = true;
          if (stopRequested) break;
        }
        if (stopRequested) { await status({ stage: 'stopped',deployed: (await manager.status()).deployed }); break; }
        const selection = selectSet(state.schedule,new Date()),fingerprint = JSON.stringify(selection);
        const previous = await json<{ fingerprint: string }>(selectionFile);
        const changed = !!previous && previous.fingerprint!==fingerprint;
        if (!operated && ((first && config.startOnLaunch) || (changed && config.restartOnSetChange))) {
          await status({ stage: 'working' });
          if (selection.conflict.length || !selection.setId) throw new Error('Harmonogram ma konflikt lub lukę bez setu.');
          const cycle = 'schedule:' + new Date().toISOString().slice(0,16) + ':' + selection.setId;
          await atomicJson(selectionFile,{ fingerprint });
          await restartAndDeploy({ snapshot,state,target: config.target,workspace: config.workspace,cycle },controller);
          lastError = undefined;
        }
        await atomicJson(selectionFile,{ fingerprint });
        await status({ stage: lastError ? 'blocked' : 'waiting',error: lastError,deployed: (await manager.status()).deployed });
      } catch (error) { lastError = error instanceof Error ? error.message : String(error); await status({ stage: 'blocked',error: lastError }); if (once) throw error; }
      first = false;
      if (!once) await new Promise(resolve => setTimeout(resolve,config.pollSeconds*1000));
    } while (!once);
  } finally { await lock.close(); await rm(lockFile,{ force: true }); }
}
