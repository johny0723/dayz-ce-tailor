import { createHash } from 'node:crypto';
import path from 'node:path';
import { readFile,writeFile,rename,rm } from 'node:fs/promises';
import type { ProjectState,Snapshot } from './model';
import type { ServerController,DeploymentResult } from './deployment';
import { DeploymentManager } from './deployment';
import { selectSet } from './schedule';
import { materialize } from './sets';
import { numericOverrides } from './runtime-types';
import { resolveProjectDirectory } from './project-location';
import { setForRotationCycle } from './policies';
export interface RestartRequest { snapshot: Snapshot; state: ProjectState; workspace: string; target: string; cycle: string; setId?: string; clock?: () => Date }
export async function restartAndDeploy(request: RestartRequest, controller: ServerController): Promise<DeploymentResult> {
  const clock = request.clock ?? (() => new Date());
  const select = () => {
    const choice = request.setId ? { setId: request.setId,conflict: [] } : selectSet(request.state.schedule,clock());
    if (choice.conflict.length || !choice.setId) throw new Error('Harmonogram ma konflikt lub lukę bez setu domyślnego.');
    const set = request.state.sets.find(s => s.id===choice.setId); if (!set) throw new Error('Brak wybranego setu.'); return setForRotationCycle(set,request.cycle);
  };
  if (request.snapshot.report.problems.some(p => p.severity==='error')) throw new Error('Usuń błędy konfiguracji przed cyklem wdrożenia.');
  const live=(await resolveProjectDirectory(request.target))!==request.target;
  if (live) numericOverrides(request.snapshot,select());
  else materialize(request.snapshot,select()); // Prepare and validate before requesting a stop.
  const ledger = path.join(request.workspace,'restart-' + createHash('sha256').update(request.cycle).digest('hex') + '.json');
  const manager = new DeploymentManager(request.workspace,request.target,controller,undefined,
    live ? {project:request.state,assertWindow:()=>controller.assertStopped()} : undefined);
  return manager.cycle(async install => {
    let started: { result: DeploymentResult; snapshot: string } | undefined;
    try { started = JSON.parse(await readFile(ledger,'utf8')); } catch (error) { if ((error as NodeJS.ErrnoException).code!=='ENOENT') throw error; }
    if (started) {
      if (started.snapshot!==request.snapshot.report.snapshot) throw new Error('Cykl restartu należy do innej wersji źródeł.');
      return { ...started.result,repeated: true };
    }
    await controller.stop(); await controller.assertStopped();
    const set = select(); // Re-evaluate after a delayed stop at the actual pre-start time.
    const result = await install(request.snapshot,set,request.cycle);
    await controller.assertStopped();
    if(select().id!==set.id) throw new Error('Harmonogram zmienił set podczas instalacji. Serwer pozostaje zatrzymany; rozpocznij nowy cykl dla aktualnego setu.');
    await controller.start();
    const temporary = ledger + '.tmp-' + process.pid;
    try { await writeFile(temporary,JSON.stringify({ result,snapshot: request.snapshot.report.snapshot,startedAt: clock().toISOString() }),{ flag: 'wx' }); await rename(temporary,ledger); }
    finally { await rm(temporary,{ force: true }); }
    return result;
  });
}
