import type { FamilySuggestion } from './policies';
import type { VariantFamily } from './model';

export function pendingFamilies(suggestions: FamilySuggestion[], families: VariantFamily[]): FamilySuggestion[] {
  const keys = new Set(families.flatMap(f => f.matchKey ? [f.matchKey] : []));
  const assigned = new Set(families.flatMap(f => [...f.members,...f.excluded].map(n => n.toLowerCase())));
  return suggestions.filter(g => !keys.has(g.key) && !g.members.some(n => assigned.has(n.toLowerCase())));
}
export function acceptFamilies(existing: VariantFamily[], proposals: FamilySuggestion[]): VariantFamily[] {
  const pending = pendingFamilies(proposals,existing);
  const occupied = new Set(existing.flatMap(f => [...f.members,...f.excluded].map(n => n.toLowerCase())));
  const additions: VariantFamily[] = [];
  for (const g of [...pending].sort((a,b) => Number(b.evidence === 'catalog')-Number(a.evidence === 'catalog') || a.key.localeCompare(b.key))) {
    if (g.members.some(n => occupied.has(n.toLowerCase()))) continue;
    g.members.forEach(n => occupied.add(n.toLowerCase()));
    additions.push({ id: crypto.randomUUID(),name: g.name,members: [...g.members],excluded: [],evidence: g.evidence,matchKey: g.key,discoverNew: false });
  }
  return [...existing,...additions];
}

export const defaultExclusions = 'ZmbM, ZmbF_, Animal_, Hood, Trunk, *Door*, CivSedan, CivilianSedan, Hatchback, Sedan_02, Truck_01, Offroad_02, Motorbike_, CarWheel, CarBattery, CarRadiator';

export function filterProposals(proposals:FamilySuggestion[],input:string) {
  const terms=input.toLowerCase().split(/[\s,;]+/).filter(Boolean);
  if (!terms.length) return proposals;
  const patterns=terms.map(term=>term.split('*').filter(Boolean));
  const excluded=(name:string)=>{
    const lower=name.toLowerCase();
    return patterns.some(parts=>{
      let start=0;
      for (const part of parts) {
        const index=lower.indexOf(part,start);
        if (index<0) return false;
        start=index+part.length;
      }
      return true;
    });
  };
  // A proposal is accepted as one family. Never silently remove some of its members.
  return proposals.filter(item=>!excluded(item.name) && !item.members.some(excluded));
}
