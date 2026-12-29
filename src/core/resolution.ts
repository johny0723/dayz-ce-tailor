import { numericFields, type EconomySet, type NumericField, type TypeDefinition, type SetRule } from './model';
import { poolAllocations } from './policies';
export function matches(type: TypeDefinition, selector: SetRule['selector']): boolean {
  return (!selector.ids || selector.ids.includes(type.id)) &&
    (!selector.source || type.origin.path === selector.source) &&
    (['category','usage','value','tag'] as const).every(field => !selector[field] || type[field].includes(selector[field]!));
}
export function effectiveValues(type: TypeDefinition, set: EconomySet): TypeDefinition['values'] {
  const result = { ...type.values };
  const winners = new Map<NumericField, { priority: number; value: number }>();
  for (const rule of [...set.rules].sort((a,b) => a.priority - b.priority || a.id.localeCompare(b.id))) {
    if (!matches(type,rule.selector)) continue;
    for (const field of numericFields) {
      const value = rule.changes[field]; if (value === undefined) continue;
      const previous = winners.get(field);
      if (previous?.priority === rule.priority && previous.value !== value) throw new Error(`${type.name}: konflikt reguł o priorytecie ${rule.priority} dla ${field}.`);
      winners.set(field,{ priority: rule.priority, value }); result[field] = value;
    }
  }
  const pools = (set.pools ?? []).filter(pool => pool.members.some(name => name.toLowerCase() === type.name.toLowerCase()));
  if (pools.length>1) throw new Error(`${type.name}: klasa należy do kilku pul tego setu.`);
  if (pools.length) {
    if (winners.has('nominal') || winners.has('min')) throw new Error(`${type.name}: reguła nominal/min koliduje z pulą wariantów.`);
    const allocations = poolAllocations(pools[0],set.excludedSuffixes);
    const allocation = Object.entries(allocations).find(([name]) => name.toLowerCase()===type.name.toLowerCase())![1];
    result.nominal = allocation.nominal; result.min = allocation.min;
  }
  if (set.excludedSuffixes?.some(s => type.name.toLowerCase().endsWith(s.toLowerCase()))) { result.nominal = 0; result.min = 0; }
  return result;
}
