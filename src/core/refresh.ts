import type { ProjectState,Snapshot,TypeDefinition } from './model';
import type { OperationOptions } from './operations';
import { operationProgress } from './operations';
import { readInput,analyzeFiles } from './importer';
import { PACKAGE_ROOT,rebaseState } from './packages';
import { validateState } from './project';

export interface RefreshSummary { changed: number; added: number; removed: number }
export async function refreshMission(previous: Snapshot,state: ProjectState,input: string,options: OperationOptions = {}): Promise<{ snapshot: Snapshot; state: ProjectState; summary: RefreshSummary }> {
  if (state.snapshot!==previous.report.snapshot) throw new Error('Projekt odnosi się do innej wersji źródeł.');
  const { files,problems } = await readInput(input,options);
  if ([...files.keys()].some(p=>p.toLowerCase().startsWith(PACKAGE_ROOT.toLowerCase()+'/'))) throw new Error('Wskaż misję, a nie eksport projektu z wewnętrznymi pakietami.');
  const oldFiles = new Map([...previous.files].filter(([p])=>!p.startsWith(PACKAGE_ROOT+'/')));
  const summary: RefreshSummary = {
    changed: [...files].filter(([p,b])=>oldFiles.has(p) && !oldFiles.get(p)!.equals(b)).length,
    added: [...files.keys()].filter(p=>!oldFiles.has(p)).length,
    removed: [...oldFiles.keys()].filter(p=>!files.has(p)).length,
  };
  for (const [p,bytes] of previous.files) if (p.startsWith(PACKAGE_ROOT+'/')) files.set(p,bytes);
  const snapshot = analyzeFiles(files,previous.report.name,problems,progress=>{
    options.signal?.throwIfAborted(); options.progress?.(progress); options.signal?.throwIfAborted();
  });
  operationProgress(options,'Uzgadnianie reguł ze zmienionymi źródłami',0,state.sets.length);
  return {snapshot,state:reconcileMission(previous,state,snapshot,options),summary};
}
export function reconcileMission(previous:Snapshot,state:ProjectState,snapshot:Snapshot,options:OperationOptions={}){
  const oldTypes = new Map(previous.report.types.map(t=>[t.id,t]));
  const byName = new Map<string,TypeDefinition[]>();
  for (const type of snapshot.report.types) {
    const key=type.name.toLowerCase(); byName.set(key,[...(byName.get(key) ?? []),type]);
  }
  const conflicts = new Set<string>();
  for (const set of state.sets) for (const rule of set.rules) {
    if (rule.selector.source && !snapshot.report.sources.some(s=>s.path===rule.selector.source && s.status==='active')) conflicts.add(`Set „${set.name}”: źródło ${rule.selector.source} zapisanej reguły nie jest już aktywne.`);
  }
  const resolve = (id: string,setName: string): string => {
    const old = oldTypes.get(id);
    const candidates = old ? byName.get(old.name.toLowerCase()) ?? [] : [];
    const sameSource = candidates.filter(t=>t.origin.path.toLowerCase()===old?.origin.path.toLowerCase());
    // Ordinal IDs can be reused by an unrelated class after an insertion. Match names first.
    const match = sameSource.length===1 ? sameSource[0] : !sameSource.length && candidates.length===1 ? candidates[0] : undefined;
    if (!match) conflicts.add(`Set „${setName}”: brak jednoznacznej klasy ${old?.name ?? id} dla zapisanej reguły.`);
    return match?.id ?? id;
  };
  const next = rebaseState({ ...state,sets: state.sets.map(set=>({ ...set,rules: set.rules.map(rule=>rule.selector.ids ? { ...rule,selector: { ...rule.selector,ids: rule.selector.ids.map(id=>resolve(id,set.name)) } } : rule) })) },snapshot);
  for (const set of next.sets) for (const pool of set.pools ?? []) {
    for (const name of new Set([...pool.members,...(pool.spawnBase ? [pool.spawnBase] : [])])) {
      if ((byName.get(name.toLowerCase())?.length ?? 0)!==1) conflicts.add(`Set „${set.name}”, pula „${pool.name}”: brak jednej aktywnej definicji ${name}.`);
    }
  }
  if (conflicts.size) throw new Error('Nie wczytano zmian, aby zachować ustawienia projektu. Rozwiąż konflikty w plikach misji lub usuń nieaktualne reguły/pule:\n'+[...conflicts].slice(0,20).join('\n')+(conflicts.size>20 ? `\nPozostałe konflikty: ${conflicts.size-20}.` : ''));
  validateState(next,snapshot);
  operationProgress(options,'Uzgadnianie reguł ze zmienionymi źródłami',state.sets.length,state.sets.length);
  return next;
}
