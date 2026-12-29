import type { EconomySet, MissionReport, ProjectState, VariantFamily, VariantPool } from './model';
/** Pinned FNV-1a seed / Mulberry32 Fisher-Yates v1. Same cycle always has the same order. */
export function randomVariantOrder(members: string[], cycle: string): string[] {
  if (!cycle || !members.length) throw new Error('Wymagane warianty i identyfikator cyklu.');
  let seed = 2166136261;
  for (let i=0;i<cycle.length;i++) seed = Math.imul(seed ^ cycle.charCodeAt(i),16777619) >>> 0;
  const result = [...members].sort();
  for (let i=result.length-1;i>0;i--) {
    seed = (seed + 0x6D2B79F5) >>> 0;
    let value = Math.imul(seed ^ seed >>> 15,1 | seed);
    value ^= value + Math.imul(value ^ value >>> 7,61 | value);
    const j = Math.floor(((value ^ value >>> 14) >>> 0) / 4294967296 * (i+1));
    [result[i],result[j]] = [result[j],result[i]];
  }
  return result;
}
/** Derive an immutable draw for a scheduled restart; never change the saved family settings. */
export function setForRotationCycle(set: EconomySet, cycle: string): EconomySet {
  return { ...set,pools: set.pools?.map(pool => pool.policy==='random-split' || pool.policy==='rotation' ? { ...pool,cycleId: pool.cycleId+':'+cycle } : pool) };
}
export function splitBudget(total: number, variants: string[]): Record<string,number> {
  if (!Number.isSafeInteger(total) || total < 0 || !variants.length || new Set(variants).size !== variants.length) throw new Error('Nieprawidłowy budżet lub warianty.');
  const sorted = [...variants].sort();
  return Object.fromEntries(sorted.map((id,index) => [id,Math.floor(total / sorted.length) + Number(index < total % sorted.length)]));
}
/** Pinned deterministic cycle choice, FNV-1a UTF-16 v1; never run on refresh with a new seed. */
export function rotationVariant(variants: string[], cycleId: string): string {
  if (!variants.length || !cycleId) throw new Error('Wymagane warianty i identyfikator cyklu.');
  let hash = 2166136261;
  for (let i=0;i<cycleId.length;i++) hash = Math.imul(hash ^ cycleId.charCodeAt(i),16777619) >>> 0;
  const sorted = [...new Set(variants)].sort(); return sorted[hash % sorted.length];
}
export function poolAllocations(pool: VariantPool, excludedSuffixes: string[] = []): Record<string,{ nominal: number; min: number }> {
  if (!pool.members.length || new Set(pool.members.map(s => s.toLowerCase())).size !== pool.members.length || !Number.isSafeInteger(pool.nominal) || !Number.isSafeInteger(pool.min) || pool.min < 0 || pool.nominal < 0 || (pool.nominal < pool.min && pool.inheritedTotals!==true) || !['fixed','split','random-split','rotation'].includes(pool.policy)) throw new Error(`Nieprawidłowy budżet lub polityka puli ${pool.name}.`);
  if (excludedSuffixes.length) {
    const members = pool.members.filter(name => !excludedSuffixes.some(s => name.toLowerCase().endsWith(s.toLowerCase())));
    const active = poolAllocations({ ...pool,members });
    return Object.fromEntries(pool.members.map(name => [name,active[name] ?? { nominal: 0,min: 0 }]));
  }
  if(pool.individual?.length){
    const pinned=new Map<string,{nominal:number;min:number}>();
    let nominal=pool.nominal,min=pool.min;
    for(const entry of pool.individual){
      if(!pool.members.includes(entry.name))continue;
      if(pinned.has(entry.name)||!Number.isSafeInteger(entry.nominal)||!Number.isSafeInteger(entry.min)||entry.min<0||entry.min>entry.nominal)
        throw Error('Sprawdź wyjątek '+entry.name+' w rodzinie '+pool.name);
      pinned.set(entry.name,{nominal:entry.nominal,min:entry.min});
      nominal-=entry.nominal;
      min-=entry.min;
    }
    const rest=pool.members.filter(n=>!pinned.has(n));
    if(min<0||nominal<min||(!rest.length&&nominal!==0))
      throw Error('Budżet rodziny '+pool.name+' nie wystarcza na indywidualne wartości. Zmień budżet lub usuń wyjątek.');
    const shared=rest.length?poolAllocations({...pool,nominal,min,members:rest,individual:undefined}):{};
    return {...shared,...Object.fromEntries(pinned)};
  }
  const chosen = pool.policy === 'fixed' ? pool.selected : pool.policy === 'rotation' ? rotationVariant(pool.members,pool.id + ':' + pool.cycleId) : undefined;
  const split = pool.policy==='split' || pool.policy==='random-split';
  if (!split && (!chosen || !pool.members.includes(chosen))) throw new Error(`Pula ${pool.name} nie ma wybranego wariantu.`);
  const order = pool.policy==='random-split' ? randomVariantOrder(pool.members,pool.id+':'+pool.cycleId) : [...pool.members].sort();
  // Imported totals can be inverted. Split the smaller total first and distribute the surplus.
  if(pool.min>pool.nominal){
    const reversed=poolAllocations({...pool,nominal:pool.min,min:pool.nominal});
    return Object.fromEntries(Object.entries(reversed).map(([name,value])=>[name,{nominal:value.min,min:value.nominal}]));
  }
  // Divide both totals on the same cumulative weights, keeping min <= nominal in each class.
  if(pool.policy==='random-split'&&pool.weightedDraw){
    const weights=randomVariantOrder(order.map((_,i)=>String(i+1)),pool.cycleId+':weights').map(Number);
    const total=weights.reduce((sum,n)=>sum+n,0);
    let used=0,previousMin=0,previousExtra=0;
    return Object.fromEntries(order.map((name,i)=>{
      used+=weights[i];
      const share=(n:number)=>Number(BigInt(n)*BigInt(used)/BigInt(total));
      const nextMin=share(pool.min),nextExtra=share(pool.nominal-pool.min);
      const min=nextMin-previousMin,nominal=min+nextExtra-previousExtra;
      previousMin=nextMin;
      previousExtra=nextExtra;
      return [name,{nominal,min}];
    }));
  }
  return Object.fromEntries(order.map((name,index) => [name,{ nominal: split ? Math.floor(pool.nominal/order.length)+Number(index<pool.nominal%order.length) : name===chosen ? pool.nominal : 0,min: split ? Math.floor(pool.min/order.length)+Number(index<pool.min%order.length) : name===chosen ? pool.min : 0 }]));
}
export interface FamilySuggestion { key: string; name: string; members: string[]; evidence: 'name' | 'catalog'; confirmed: false }
export function familySuggestions(report: Pick<MissionReport,'types' | 'catalog'>): FamilySuggestion[] {
  const groups = new Map<string,FamilySuggestion>();
  const put = (key: string,name: string,member: string,evidence: FamilySuggestion['evidence']) => {
    const group = groups.get(key) ?? { key,name,members: [],evidence,confirmed: false }; if (!group.members.includes(member)) group.members.push(member); groups.set(key,group);
  };
  for (const type of report.types) {
    const base = type.name.replace(/_(black|green|blue|red|white|grey|gray|tan|camo|woodland|desert|pink|orange|yellow|brown)$/i,'');
    put('name:' + base,base,type.name,'name');
  }
  for (const item of report.catalog ?? []) if (item.equivalence) put('catalog:' + item.packageId + ':' + item.equivalence,item.equivalence,item.name,'catalog');
  return [...groups.values()].filter(g => g.members.length>1).map(g => ({ ...g,members: g.members.sort() }));
}
export function reconcileFamilies(state: ProjectState, report: MissionReport): ProjectState {
  const suggestions = familySuggestions(report);
  const families = state.families?.map(family => {
    const additions = family.discoverNew ? suggestions.find(g => g.key === family.matchKey)?.members ?? [] : [];
    return { ...family,members: [...new Set([...family.members,...additions.filter(n=>!family.detached?.includes(n))])].filter(name => !family.excluded.some(excluded => excluded.toLowerCase()===name.toLowerCase())) };
  });
  const types = new Set(report.types.map(t => t.name));
  return { ...state,...(families ? { families } : {}),sets: state.sets.map(set => ({ ...set,excludedSuffixes: state.excludedSuffixes ?? set.excludedSuffixes,pools: set.pools?.map(pool => {
    const family = families?.find(f => f.id === pool.familyId);
    const additions = pool.autoInclude && family ? family.members.filter(name => types.has(name)) : [];
    return { ...pool,members: [...new Set([...pool.members,...additions])].filter(name => !family?.excluded.includes(name)) };
  }) })) };
}
export function validateFamilies(families: VariantFamily[]): void {
  const ids = new Set<string>();
  for (const family of families) {
    if (!family || typeof family.id !== 'string' || ids.has(family.id) || typeof family.name !== 'string' || !family.name.trim() || !Array.isArray(family.members) || !Array.isArray(family.excluded) || (family.detached!==undefined&&!Array.isArray(family.detached)) || ![...family.members,...family.excluded,...(family.detached??[])].every(name => typeof name === 'string' && /^[A-Za-z0-9_]+$/.test(name)) || typeof family.discoverNew !== 'boolean') throw new Error('Nieprawidłowa rodzina wariantów.');
    ids.add(family.id);
  }
}
