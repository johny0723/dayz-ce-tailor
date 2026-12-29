import { readFile,open,rename,rm } from 'node:fs/promises';
import path from 'node:path';
import { recordEvent,recoverReports } from './activity';
import { randomUUID } from 'node:crypto';
import type { AgentConfig,AgentStatus } from './agent';
import type { EconomySet } from './model';
import { openProject } from './project';
import { BaselineConflict,DeploymentManager,type ServerController } from './deployment';
import { nextRotationSlot } from './rotation-plan';
import { setForRotationCycle } from './policies';
import { selectSet } from './schedule';
import { sha256 } from './importer';
import { numericOverrides } from './runtime-types';
import { assertNoLink,assertSeparate,assertProjectLocation } from './paths';

async function json<T>(file: string): Promise<T | undefined> {
  try { await assertNoLink(file); return JSON.parse(await readFile(file,'utf8')); }
  catch (error) { if ((error as NodeJS.ErrnoException).code!=='ENOENT') throw error; }
}
async function save(file: string,value: unknown) {
  const temporary = file+'.tmp-'+randomUUID();
  try {
    const handle = await open(temporary,'wx');
    try { await handle.writeFile(JSON.stringify(value,null,2)); await handle.sync(); } finally { await handle.close(); }
    // Windows may keep the destination open briefly while a reader polls it.
    for (const delay of [0,40,120,300,600]) {
      if (delay) await new Promise(resolve=>setTimeout(resolve,delay));
      try { await rename(temporary,file); return; }
      catch (error) {
        const code=(error as NodeJS.ErrnoException).code;
        if (delay===600 || (code!=='EPERM' && code!=='EBUSY' && code!=='EACCES')) throw error;
      }
    }
  } finally { await rm(temporary,{ force: true }); }
}
interface Draw { cycle: string; snapshot: string; set: EconomySet; restartAt: string; completed?: boolean; release?: string }
// This adapter deliberately has no process capabilities. DeploymentManager uses the explicit
// configuration-write gate instead of the stopped-server gate in scheduled and manual writes.
const noProcess: ServerController = {
  async assertStopped() { throw new Error('Tryb rotacji nie potwierdza zatrzymania serwera.'); },
  async stop() { throw new Error('Tryb rotacji nie zatrzymuje serwera.'); },
  async start() { throw new Error('Tryb rotacji nie uruchamia serwera.'); },
};
/** Explicit one-shot XML write. The desktop caller keeps the background agent stopped. */
export async function applyRotationNow(config: Pick<AgentConfig,'project'|'target'|'workspace'>,setId:string,confirmBaseline?: (message:string)=>Promise<boolean>) {
  try {
    const result=await applyManual(config,setId,confirmBaseline);
    await recordEvent(config,{kind:'manual',setName:result.setName,message:'Ręcznie · zmienione pliki: '+result.changedFiles,cycle:result.cycle,release:result.release});
    return result;
  } catch (error) {
    await recordEvent(config,{kind:'error',message:'Zapis ręczny: '+(error instanceof Error?error.message:String(error))});
    throw error;
  }
}
async function applyManual(config: Pick<AgentConfig,'project'|'target'|'workspace'>,setId: string,confirmBaseline?: (message:string)=>Promise<boolean>) {
  await assertSeparate(config.target,config.workspace);
  await assertProjectLocation(config.target,config.project);
  const { snapshot,state } = await openProject(config.project);
  const selected = state.sets.find(set=>set.id===setId);
  if (!selected) throw new Error('Brak wybranej konfiguracji w zapisanym projekcie.');
  const cycle = 'manual:'+randomUUID();
  const set = setForRotationCycle(selected,cycle);
  // Reuse deployment locking, backups, hash checks and rollback. This explicit
  // user action authorizes a configuration write outside the scheduled window.
  const manager = new DeploymentManager(config.workspace,config.target,noProcess,undefined,{ project:state,assertWindow: async () => {} });
  try {
    return {...await manager.deploy(snapshot,set,cycle),setName:selected.name};
  } catch (error) {
    if (!(error instanceof BaselineConflict) || !confirmBaseline) throw error;
    if (!await confirmBaseline(error.message)) throw new Error('Anulowano zapis XML.');
    await manager.acceptImportedBaseline(snapshot);
    return {...await manager.deploy(snapshot,set,cycle),setName:selected.name};
  }
}
export async function rotationTick(config: AgentConfig,clock: () => Date = () => new Date(),onPrepare?: (nextRotation:AgentStatus['nextRotation'])=>Promise<void>): Promise<Partial<AgentStatus>> {
  if (!config.restartPlan) throw new Error('Brak godzin restartów.');
  const slot = nextRotationSlot(config.restartPlan,clock());
  const drawFile = path.join(config.workspace,'rotation-draw.json');
  let draw = await json<Draw>(drawFile);
  const observation: Partial<AgentStatus> = { nextRotation: slot,preparedRotation: draw?.completed ? { restartAt: draw.restartAt,release: draw.release!,setId: draw.set.id } : undefined,error: draw && !draw.completed && Date.parse(draw.restartAt)<=clock().getTime() ? 'Poprzednia rotacja nie została potwierdzona przed restartem. Sprawdź dziennik; automat oczekuje na kolejne okno.' : undefined };
  if (clock().getTime()<Date.parse(slot.prepareAt) || (draw?.cycle===slot.cycle && draw.completed)) return observation;
  const assertWindow = async () => {
    const now = clock().getTime();
    if (now<Date.parse(slot.prepareAt) || now>=Date.parse(slot.restartAt)-10000) throw new Error('Okno rotacji zamknięte. Nie zapisano konfiguracji zbyt blisko planowanego restartu.');
  };
  await assertWindow();
  await onPrepare?.(slot);
  const { snapshot,state } = await openProject(config.project);
  // The first draw registers the runtime file in cfgeconomycore.xml.
  // Only type definitions affect a frozen allocation.
  const inputs=sha256(Buffer.from(JSON.stringify(snapshot.report.sources
    .filter(source=>source.kind==='types' && source.status==='active')
    .map(source=>[source.path,source.hash]))));
  if (draw?.cycle!==slot.cycle) {
    const selection = config.rotationSetId ? { setId: config.rotationSetId,conflict: [] } : selectSet(state.schedule,new Date(slot.restartAt));
    if (selection.conflict.length || !selection.setId) throw new Error('Harmonogram setów ma konflikt lub lukę na godzinę restartu.');
    const set = state.sets.find(s => s.id===selection.setId);
    if (!set) throw new Error('Brak setu dla planowanego restartu.');
    draw = { cycle: slot.cycle,snapshot: inputs,set: setForRotationCycle(set,slot.cycle),restartAt: slot.restartAt };
    numericOverrides(snapshot,draw.set);
    await save(drawFile,draw); // Freeze before touching any mission file, including across agent restarts.
  }
  if (draw.snapshot!==inputs && draw.snapshot!==snapshot.report.snapshot) throw new Error('Źródła projektu zmieniły się podczas przygotowania rotacji. Sprawdź zapisany cykl.');
  const manager = new DeploymentManager(config.workspace,config.target,noProcess,undefined,{ project:state,assertWindow });
  const result = await manager.deploy(snapshot,{...draw.set,snapshot:snapshot.report.snapshot},draw.cycle);
  draw = { ...draw,completed: true,release: result.release };
  await save(drawFile,draw);
  await recordEvent(config,{kind:'scheduled',setName:draw.set.name,message:'XML na restart '+draw.restartAt+' · zmienione pliki: '+result.changedFiles,cycle:draw.cycle,release:result.release});
  return { ...observation,error: undefined,lastCycle: draw.cycle,preparedRotation: { restartAt: draw.restartAt,release: result.release,setId: draw.set.id },deployed: { release: result.release,setId: draw.set.id,snapshot: snapshot.report.snapshot } };
}
export async function runRotationAgent(config: AgentConfig,configFile: string,once: boolean): Promise<void> {
  await recoverReports(config.project,config.workspace);
  const statusFile = path.join(config.workspace,'status.json'),commandDir = path.join(config.workspace,'commands');
  const { mkdir,readdir } = await import('node:fs/promises');
  await mkdir(commandDir,{ recursive: true }); await assertNoLink(commandDir);
  await recordEvent(config,{kind:'start',message:'Uruchomiono automat · PID '+process.pid});
  let previous: Partial<AgentStatus> = {};
  let lastError: string|undefined;
  let reportingError=false;
  const status = (value: Partial<AgentStatus>) => save(statusFile,{ ...previous,pid: process.pid,heartbeat: new Date().toISOString(),configFile,...value });
  do {
    try {
      for (const name of (await readdir(commandDir)).filter(n => /^[a-f0-9-]{36}\.json$/.test(n)).sort()) {
        const file = path.join(commandDir,name),command = await json<{id:string;operation:string}>(file);
        if (!command || command.id+'.json'!==name) throw new Error('Nieprawidłowe polecenie automatu.');
        if (command.operation!=='stop') throw new Error('W trybie planowanej rotacji dostępne jest tylko zatrzymanie automatu.');
        await rm(file); await status({ stage: 'stopped' }); await recordEvent(config,{kind:'stop',message:'Zatrzymano automat'}); return;
      }
      const tick = await rotationTick(config,undefined,nextRotation=>status({
        stage:'working',nextRotation,error:undefined
      }));
      previous = { ...previous,...tick };
      if (!tick.error && lastError && (tick.lastCycle || reportingError))
        await recordEvent(config,{kind:'recovered',message:tick.lastCycle?'Potwierdzono ponowny zapis XML':'Wznowiono raportowanie stanu'});
      if (tick.error && tick.error!==lastError) await recordEvent(config,{kind:'error',message:tick.error});
      lastError = tick.error ?? (tick.lastCycle || reportingError ? undefined : lastError);
      reportingError=false;
      await status({ stage: lastError ? 'blocked' : 'waiting',error: lastError });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      if (reason!==lastError) await recordEvent(config,{kind:'error',message:reason});
      const io=error as NodeJS.ErrnoException & {dest?:string};
      reportingError=io?.dest===statusFile || io?.path===statusFile;
      lastError = reason;
      try { await status({ stage:'blocked',error:lastError }); }
      catch (statusError) { console.error('Nie można zapisać stanu automatu:',statusError); }
      if (once) throw error;
    }
    if (!once) await new Promise(resolve => setTimeout(resolve,config.pollSeconds*1000));
  } while (!once);
}
