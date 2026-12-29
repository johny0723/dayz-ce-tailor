import { typesIndex,type Change } from '../core/types-editor';
import { saveTypes } from '../core/types-save';
import { parentPort } from 'node:worker_threads';
import { importMission } from '../core/importer';
import { exportMission, initialState, openProject, saveProject } from '../core/project';
import { AreaFlags } from '../core/areaflags';
import { decodeXml } from '../core/xml';
import type { Snapshot, ProjectState, EconomySet } from '../core/model';
import { attachPackage,detachPackage,rebaseState } from '../core/packages';
import { exportProjectArchive,openProjectArchive } from '../core/archive';
import { SpatialAnalyzer } from '../core/spatial';
import { refreshMission } from '../core/refresh';
import { assertProjectLocation,assertSeparate } from '../core/paths';
import { embeddedMission,resolveProjectDirectory } from '../core/project-location';
import { sharedOperationSignal,type OperationOptions } from '../core/operations';

let snapshot: Snapshot | undefined;
let sourcePath: string | undefined;
let projectPath: string | undefined;
let area: AreaFlags | undefined;
let spatial: SpatialAnalyzer | undefined;
function initializeArea() {
  spatial = undefined; area = undefined;
}
function areaFlags() {
  if(area)return area;
  const source = snapshot!.report.sources.find(s => s.kind === 'areaflags' && s.status === 'active');
  const metadata = snapshot!.report.area;
  if (source && metadata) area = new AreaFlags(snapshot!.files.get(source.path)!,metadata.usageNames,metadata.valueNames);
  return area;
}
async function execute(op: string, args: unknown[],options:OperationOptions) {
  options.signal?.throwIfAborted();
  if (op === 'import') {
    const input = args[0] as string;
    snapshot = await importMission(input,options);
    sourcePath = input; projectPath = undefined; initializeArea();
    return { report: snapshot.report, state: initialState(snapshot) };
  }
  if (op === 'open') {
    const input = args[0] as string;
    const nextProject = args[1] ? input : await resolveProjectDirectory(input);
    const result = args[1] ? await openProjectArchive(nextProject,options) : await openProject(nextProject,options);
    const nextSource = args[1] ? undefined : await embeddedMission(nextProject);
    projectPath = nextProject; snapshot = result.snapshot; sourcePath = nextSource; initializeArea();
    return { report: snapshot.report, state: result.state };
  }
  if (!snapshot) throw new Error('Najpierw zaimportuj misję lub otwórz projekt.');
  if(op==='types-index')return typesIndex(snapshot);
  if(op==='types-save'){
    const updated=await saveTypes(snapshot,sourcePath,args[0] as ProjectState,args[1] as Change[]);
    snapshot=updated.snapshot;
    initializeArea();
    return {report:snapshot.report,state:updated.state};
  }
  if (op === 'refresh') {
    const input = args[0] as string;
    if (projectPath) await assertProjectLocation(input,projectPath);
    const next = await refreshMission(snapshot,args[1] as ProjectState,input,options);
    options.signal?.throwIfAborted();
    snapshot = next.snapshot; sourcePath = input; initializeArea();
    return { report: snapshot.report,state: next.state,summary: next.summary };
  }
  if (op === 'attach' || op === 'detach') {
    const state = args[1] as ProjectState;
    if (state.snapshot !== snapshot.report.snapshot) throw new Error('Projekt odnosi się do innej wersji źródeł.');
    const next = op === 'attach' ? await attachPackage(snapshot,args[0] as string,options) : await detachPackage(snapshot,args[0] as string,options);
    options.signal?.throwIfAborted();
    snapshot = next; initializeArea(); return { report: snapshot.report,state: rebaseState(state,snapshot) };
  }
  if (op === 'archive') {
    await assertSeparate(projectPath,args[0] as string);
    await exportProjectArchive(args[0] as string,snapshot,args[1] as ProjectState,sourcePath,options); return args[0];
  }
  if (op === 'save') {
    const target = args[0] as string;
    await saveProject(target,snapshot,args[1] as ProjectState,sourcePath,options,args[2] as string[]|undefined);
    projectPath = target;
    const mission=await embeddedMission(target);
    if (!mission) return target;
    sourcePath=mission;
    const saved=await openProject(target,options);
    snapshot=saved.snapshot;
    initializeArea();
    return {report:snapshot.report,state:saved.state};
  }
  if (op === 'export') {
    const target = args[0] as string;
    // Export cannot overlap either its original mission or its project.
    await assertSeparate(projectPath,target);
    return exportMission(target,snapshot,args[1] as EconomySet | undefined,sourcePath,options);
  }
  if (op === 'source') {
    const bytes = snapshot.files.get(args[0] as string);
    if (!bytes) throw new Error('Nieznane źródło.');
    if (bytes.length > 2 * 1024 * 1024) return 'Plik przekracza limit podglądu tekstowego 2 MiB. Oryginał zachowany w projekcie.';
    if (!(args[0] as string).match(/\.(xml|json|c|txt|cfg|cpp)$/i)) return 'Zasób binarny lub nieobsługiwany format. Oryginał zachowany bez zmian.';
    try { return decodeXml(bytes).text; } catch { return 'Nieobsługiwane kodowanie. Oryginał zachowany bez zmian.'; }
  }
  if (op === 'sample') return areaFlags()?.sample(args[0] as number,args[1] as number) ?? null;
  if (op === 'preview') return areaFlags()?.preview(args[0] as 'usage' | 'value',args[1] as number) ?? null;
  if (op === 'analyze-type') return (spatial??=new SpatialAnalyzer(snapshot)).analyze(args[0] as string,args[1] as EconomySet | undefined);
  if (op === 'group-points') return (spatial??=new SpatialAnalyzer(snapshot)).points(args[0] as string);
  throw new Error('Nieznana operacja.');
}
let chain = Promise.resolve();
parentPort!.on('message', ({ id, op, args,cancel }: { id: number; op: string; args: unknown[];cancel:SharedArrayBuffer }) => {
  chain = chain.then(async () => {
    try { parentPort!.postMessage({ id, result: await execute(op,args,{signal:sharedOperationSignal(cancel),progress:progress=>parentPort!.postMessage({progress})}) }); }
    catch (error) { parentPort!.postMessage({ id, error: error instanceof Error ? error.message : String(error) }); }
  });
});
