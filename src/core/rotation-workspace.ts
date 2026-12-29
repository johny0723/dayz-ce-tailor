import type { EconomySet,MissionReport,ProjectState,VariantFamily } from './model';
import { configureRowPool,economyRows,rowPool,rowValues,type EconomyRow } from './economy-rows';

export function rotationProject(state: ProjectState): ProjectState {
  if (state.sets.length) return state;
  const set: EconomySet={id:crypto.randomUUID(),name:'Rotacja',snapshot:state.snapshot,rules:[]};
  return {...state,sets:[set],schedule:{...state.schedule,fallback:set.id}};
}

function exclusions(report: MissionReport,set: EconomySet,families: VariantFamily[]): EconomySet {
  const names=new Set(families.flatMap(f=>f.excluded.map(n=>n.toLowerCase())));
  const ids=report.types.filter(t=>names.has(t.name.toLowerCase())).map(t=>t.id);
  if (!ids.length) return set;
  return {...set,rules:[...set.rules,{id:crypto.randomUUID(),priority:Math.max(0,...set.rules.map(r=>r.priority))+1,selector:{ids},changes:{nominal:0,min:0}}]};
}

/** Group existing rows without multiplying any saved set's nominal/min budget. */
export function combineRotationRows(report: MissionReport,state: ProjectState,rows: EconomyRow[],name: string): ProjectState {
  if (!name.trim() || rows.length<2 || rows.some(r=>r.problem || r.types.some(t=>!t.editable))) throw new Error('Zaznacz co najmniej dwie poprawne pozycje i podaj nazwę rodziny.');
  const ids=new Set(rows.flatMap(r=>r.family?[r.family.id]:[]));
  const members=[...new Set(rows.flatMap(r=>r.types.map(t=>t.name)))];
  const family:VariantFamily={id:crypto.randomUUID(),name:name.trim(),members,excluded:[...new Set(rows.flatMap(r=>r.family?.excluded??[]))],evidence:'manual',discoverNew:false};
  const families=[...(state.families??[]).filter(f=>!ids.has(f.id)),family];
  const row=economyRows(report,families).find(r=>r.family?.id===family.id)!;
  const names=new Set(members.map(n=>n.toLowerCase()));
  const base=[...row.types].sort((a,b)=>(b.values.nominal??0)-(a.values.nominal??0))[0].name;
  const sets=state.sets.map(set=>{
    const values=rows.map(r=>rowValues(r,set));
    const nominal=values.reduce((sum,v)=>sum+(v.nominal??0),0),min=values.reduce((sum,v)=>sum+(v.min??0),0);
    const cleared={...set,pools:set.pools?.filter(p=>!ids.has(p.familyId)&&!p.members.some(n=>names.has(n.toLowerCase())))};
    return exclusions(report,configureRowPool(report,cleared,row,{nominal,min,inheritedTotals:min>nominal,policy:'random-split',spawnBase:base}),families);
  });
  return {...state,families,sets};
}

/** Excluded variants get zero; the remaining variants retain the same family budget. */
export function toggleRotationVariant(report: MissionReport,state: ProjectState,familyId: string,name: string,enabled: boolean): ProjectState {
  const original=state.families?.find(f=>f.id===familyId);
  if (!original || ![...original.members,...original.excluded].includes(name)) throw new Error('Nie znaleziono wariantu w rodzinie.');
  const members=[...new Set(enabled?[...original.members,name]:original.members.filter(n=>n!==name))];
  if (!members.length) throw new Error('Zostaw co najmniej jeden wariant. Aby wyłączyć całą rodzinę, ustaw nominal i min na 0.');
  const family={...original,members,excluded:enabled?original.excluded.filter(n=>n!==name):[...new Set([...original.excluded,name])]};
  const families=state.families!.map(f=>f.id===familyId?family:f);
  const before=economyRows(report,state.families!).find(r=>r.family?.id===familyId)!;
  const after=economyRows(report,families).find(r=>r.family?.id===familyId)!;
  const sets=state.sets.map(set=>{
    const values=rowValues(before,set),pool=rowPool(before,set);
    let updated=configureRowPool(report,{...set,pools:set.pools?.filter(p=>p.familyId!==familyId)},after,{nominal:values.nominal!,min:values.min!,policy:pool?.policy??'random-split',spawnBase:pool?.spawnBase,selected:pool?.selected&&members.includes(pool.selected)?pool.selected:members[0],protectBudget:pool?.protectBudget});
    if(pool)updated={...updated,pools:updated.pools?.map(p=>p.familyId===familyId?{...p,id:pool.id,cycleId:pool.cycleId}:p)};
    return exclusions(report,updated,families);
  });
  return {...state,families,sets};
}
