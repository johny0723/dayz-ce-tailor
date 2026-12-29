import { numericFields, type EconomySet, type MissionReport, type NumericField, type SetRule, type TypeDefinition, type VariantFamily, type VariantPool } from './model';
import { effectiveValues, matches } from './resolution';
import { poolAllocations } from './policies';
import { excludedVariant, percentagePreview, type PercentageRequest } from './scenario-operations';

export interface EconomyRow { id: string; name: string; types: TypeDefinition[]; family?: VariantFamily; problem?: string }
export function economyRows(report: Pick<MissionReport,'types'>, families: VariantFamily[]): EconomyRow[] {
  const memberships = new Map<string,VariantFamily[]>();
  for (const f of families) for (const name of new Set(f.members.map(n => n.toLowerCase()))) {
    if (f.excluded.some(n => n.toLowerCase()===name)) continue;
    memberships.set(name,[...(memberships.get(name) ?? []),f]);
  }
  const ambiguous = new Set(families.filter(f => f.members.some(n => (memberships.get(n.toLowerCase())?.length ?? 0)>1)).map(f => f.id));
  const grouped = new Map<string,EconomyRow>(),rows: EconomyRow[] = [];
  for (const type of report.types) {
    const assigned = memberships.get(type.name.toLowerCase()) ?? [];
    if (assigned.length===1 && !ambiguous.has(assigned[0].id)) {
      const family = assigned[0]; let row = grouped.get(family.id);
      if (!row) { row = { id: 'family:'+family.id,name: family.name,family,types: [] }; grouped.set(family.id,row); rows.push(row); }
      row.types.push(type);
    } else rows.push({ id: type.id,name: type.name,types: [type],...(assigned.length ? { problem: 'Niejednoznaczne przypisanie rodziny — popraw nakładające się rodziny.' } : {}) });
  }
  return rows;
}
export function rowMatches(row: EconomyRow,query: string,category = '',usage = '',value = ''): boolean {
  const q = query.toLowerCase();
  return row.types.some(t => (row.name.toLowerCase().includes(q) || t.name.toLowerCase().includes(q)) && (!category || t.category.includes(category)) && (!usage || t.usage.includes(usage)) && (!value || t.value.includes(value)));
}
export function rowValues(row: EconomyRow,set?: EconomySet): TypeDefinition['values'] {
  const values = row.types.map(t => set ? effectiveValues(t,set) : t.values),result: TypeDefinition['values'] = {};
  for (const field of numericFields) {
    const parts = values.map(v => v[field]);
    if (parts.some(v => v===undefined)) continue;
    if (row.family && (field==='nominal' || field==='min')) {
      const sum = parts.reduce<number>((s,n) => s+n!,0);
      if (!Number.isSafeInteger(sum)) throw new Error(`${row.name}: łączna wartość ${field} przekracza zakres.`);
      result[field] = sum;
    } else if (parts.every(v => v===parts[0])) result[field] = parts[0];
  }
  return result;
}
export function rowPool(row: EconomyRow,set: EconomySet): VariantPool | undefined {
  if (!row.family) return;
  const names = new Set(row.types.map(t => t.name.toLowerCase()));
  const pools = (set.pools ?? []).filter(p => p.familyId===row.family!.id || p.members.some(n => names.has(n.toLowerCase())));
  if (pools.length>1 || pools.some(p => p.familyId!==row.family!.id)) throw new Error(`${row.name}: warianty należą do kilku pul lub puli innej rodziny.`);
  if (pools[0] && (pools[0].members.length!==names.size || pools[0].members.some(n => !names.has(n.toLowerCase())))) throw new Error(`${row.name}: pula obejmuje inny zestaw wariantów. Uzgodnij ją w „Rodziny i pule”.`);
  return pools[0];
}
export function rowFieldEditable(row: EconomyRow,field: NumericField): boolean {
  return !row.problem && row.types.length>0 && row.types.every(t => t.editable && t.values[field]!==undefined);
}
export function budgetProtected(row: EconomyRow,set: EconomySet): boolean {
  const pool = row.family ? rowPool(row,set) : set.pools?.find(p => p.members.some(n => n.toLowerCase()===row.types[0].name.toLowerCase()));
  return !!pool && pool.protectBudget!==false;
}
function removeFamilyBudgetRules(report: MissionReport,set: EconomySet,names: Set<string>): SetRule[] {
  return set.rules.flatMap(rule => {
    if (rule.changes.nominal===undefined && rule.changes.min===undefined) return [rule];
    const affected = report.types.filter(t => matches(t,rule.selector));
    if (!affected.some(t => names.has(t.name.toLowerCase()))) return [rule];
    const remaining = affected.filter(t => !names.has(t.name.toLowerCase())).map(t => t.id);
    const { nominal: ignoredNominal,min: ignoredMin,...other } = rule.changes;
    return [...(remaining.length ? [{ ...rule,selector: { ids: remaining } }] : []),...(Object.keys(other).length ? [{ ...rule,id: crypto.randomUUID(),changes: other }] : [])];
  });
}
export function configureRowPool(report: MissionReport,set: EconomySet,row: EconomyRow,changes: Partial<Pick<VariantPool,'nominal'|'min'|'policy'|'selected'|'spawnBase'|'protectBudget'|'cycleId'|'weightedDraw'|'individual'|'inheritedTotals'>>): EconomySet {
  if (!row.family || !rowFieldEditable(row,'nominal') || !rowFieldEditable(row,'min') || new Set(row.types.map(t => t.name.toLowerCase())).size!==row.types.length) throw new Error(`${row.name}: wspólny budżet wymaga jednoznacznych, edytowalnych nominal/min wszystkich wariantów.`);
  const existing = rowPool(row,set),current = rowValues(row,set);
  const pool: VariantPool = { id: crypto.randomUUID(),name: row.name,familyId: row.family.id,members: row.types.map(t => t.name),autoInclude: false,policy: 'random-split',cycleId: crypto.randomUUID(),nominal: current.nominal!,min: current.min!,...existing,protectBudget: existing ? existing.protectBudget!==false : false,...changes };
  if(pool.min<=pool.nominal)delete pool.inheritedTotals;
  if (pool.min>pool.nominal&&!pool.inheritedTotals) throw new Error(`${row.name}: min (${pool.min}) przekracza nominal (${pool.nominal}). Najpierw zmień odpowiednią drugą wartość.`);
  if (pool.policy==='fixed' && !pool.selected) pool.selected = pool.members.find(n => !excludedVariant(n,set.excludedSuffixes));
  poolAllocations(pool,set.excludedSuffixes);
  return { ...set,rules: removeFamilyBudgetRules(report,set,new Set(pool.members.map(n => n.toLowerCase()))),pools: [...(set.pools ?? []).filter(p => p.id!==pool.id),pool] };
}
export function changeRowValues(report: MissionReport,set: EconomySet,row: EconomyRow,changes: SetRule['changes']): EconomySet {
  for (const [field,n] of Object.entries(changes)) {
    if (!numericFields.includes(field as NumericField) || !Number.isSafeInteger(n) || n!<(field.startsWith('quant') ? -1 : 0) || !rowFieldEditable(row,field as NumericField)) throw new Error(`${row.name}: pole ${field} nie jest edytowalne dla wszystkich wariantów lub wartość jest nieprawidłowa.`);
  }
  const budget = changes.nominal!==undefined || changes.min!==undefined;
  let next = set;
  if (budget && row.family) next = configureRowPool(report,next,row,{ ...(changes.nominal!==undefined ? { nominal: changes.nominal } : {}),...(changes.min!==undefined ? { min: changes.min } : {}) });
  else if (budget && (row.types.some(t => excludedVariant(t.name,set.excludedSuffixes)) || set.pools?.some(p => p.members.some(n => row.types.some(t => t.name.toLowerCase()===n.toLowerCase()))))) throw new Error(`${row.name}: budżet jest kontrolowany przez pulę lub globalne wykluczenie.`);
  const scalar = row.family ? Object.fromEntries(Object.entries(changes).filter(([f]) => f!=='nominal' && f!=='min')) : changes;
  if (Object.keys(scalar).length) {
    const priority = Math.max(0,...next.rules.map(r => r.priority))+1;
    next = { ...next,rules: [...next.rules,{ id: crypto.randomUUID(),priority,selector: { ids: row.types.map(t => t.id) },changes: scalar }] };
  }
  const effective = rowValues(row,next);
  if (budget && effective.min!==undefined && effective.nominal!==undefined && effective.min>effective.nominal) throw new Error(`${row.name}: min przekracza nominal.`);
  return next;
}
export interface EconomyPercentageRow { row: EconomyRow; before: TypeDefinition['values']; baseline: TypeDefinition['values']; changes: SetRule['changes']; skipped: string }
export function economyPercentagePreview(report: MissionReport,target: EconomySet,base: EconomySet|undefined,rows: EconomyRow[],request: PercentageRequest): EconomyPercentageRow[] {
  // Keep the existing validation contract, including source snapshot and percentage bounds.
  percentagePreview(report,target,base,{ ...request,ids: [] });
  const round = request.rounding==='floor' ? Math.floor : request.rounding==='ceil' ? Math.ceil : Math.round;
  return rows.map(row => {
    const baselineSet = base ? { ...base,excludedSuffixes: [...new Set([...(base.excludedSuffixes ?? []),...(target.excludedSuffixes ?? [])])] } : target.excludedSuffixes?.length ? { ...target,rules: [],pools: undefined } : undefined;
    const before = rowValues(row,target),baseline = rowValues(row,baselineSet);
    let skipped = !rowFieldEditable(row,'nominal') || (request.scaleMin && !rowFieldEditable(row,'min')) ? 'Brak edytowalnych pól wszystkich wariantów' : budgetProtected(row,target) ? 'Chroniony budżet rodziny/puli' : row.types.every(t => excludedVariant(t.name,target.excludedSuffixes)) ? 'Globalne wykluczenie' : '';
    const changes: SetRule['changes'] = {};
    if (baseline.nominal!==undefined) changes.nominal = round(baseline.nominal*(1+request.percent/100)); else skipped ||= 'Brak nominal w bazie';
    if (request.scaleMin) { if (baseline.min!==undefined) changes.min = round(baseline.min*(1+request.percent/100)); else skipped ||= 'Brak min w bazie'; }
    if (Object.values(changes).some(v => !Number.isSafeInteger(v) || v!<0)) throw new Error(`${row.name}: wynik poza zakresem.`);
    if ((changes.min ?? before.min ?? 0)>(changes.nominal ?? before.nominal ?? 0)) skipped ||= 'Min przekroczyłoby nominal';
    return { row,before,baseline,changes,skipped };
  });
}
export function applyEconomyPercentage(report: MissionReport,set: EconomySet,preview: EconomyPercentageRow[]): EconomySet {
  const editable = preview.filter(r => !r.skipped); if (!editable.length) throw new Error('Brak pozycji możliwych do zmiany.');
  return editable.reduce((next,r) => changeRowValues(report,next,r.row,r.changes),set);
}
