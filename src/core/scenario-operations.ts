import type { EconomySet, MissionReport, SetRule, TypeDefinition } from './model';
import { effectiveValues } from './resolution';

export const excludedVariant = (name: string, suffixes: string[] = []) => suffixes.some(suffix => name.toLowerCase().endsWith(suffix.toLowerCase()));
export function validateSuffixes(suffixes: string[] = []): void {
  if (!Array.isArray(suffixes) || !suffixes.every(s => typeof s === 'string' && /^_[A-Za-z0-9_]+$/.test(s))) throw new Error('Wykluczenia muszą być sufiksami, np. _White.');
}
export interface PercentageRequest { ids: string[]; percent: number; rounding: 'nearest' | 'floor' | 'ceil'; scaleMin: boolean }
export function percentagePreview(report: MissionReport, target: EconomySet, base: EconomySet | undefined, request: PercentageRequest) {
  if (base && (base.id === target.id || base.snapshot !== target.snapshot)) throw new Error('Wybierz inny set bazowy lub oryginalne źródła.');
  if (!Number.isFinite(request.percent) || request.percent < -100 || request.percent > 10000 || !['nearest','floor','ceil'].includes(request.rounding)) throw new Error('Procent musi mieścić się w zakresie od −100 do 10000.');
  const round = request.rounding === 'nearest' ? Math.round : request.rounding === 'floor' ? Math.floor : Math.ceil;
  const selected = new Set(request.ids);
  const protectedNames = new Set(target.pools?.flatMap(p => p.members.map(n => n.toLowerCase())));
  return report.types.filter(t => selected.has(t.id)).map(type => {
    const before = effectiveValues(type,target);
    const baseline = base ? effectiveValues(type,base) : type.values;
    let skipped = !type.editable ? 'Zapis zablokowany' : protectedNames.has(type.name.toLowerCase()) ? 'Chroniona pula rodziny' : excludedVariant(type.name,target.excludedSuffixes) ? 'Globalne wykluczenie' : '';
    const changes: SetRule['changes'] = {};
    if (baseline.nominal === undefined || type.values.nominal === undefined) skipped ||= 'Brak nominal w źródle';
    else changes.nominal = round(baseline.nominal * (1 + request.percent / 100));
    if (request.scaleMin) {
      if (baseline.min === undefined || type.values.min === undefined) skipped ||= 'Brak min w źródle';
      else changes.min = round(baseline.min * (1 + request.percent / 100));
    }
    if (Object.values(changes).some(v => !Number.isSafeInteger(v) || v! < 0)) throw new Error(`${type.name}: wynik poza zakresem liczb całkowitych.`);
    if ((changes.min ?? before.min ?? 0) > (changes.nominal ?? before.nominal ?? 0)) skipped ||= 'Min przekroczyłoby nominal — zmień politykę min';
    return { type, before, baseline, changes, skipped };
  });
}
export function applyPercentage(target: EconomySet, preview: ReturnType<typeof percentagePreview>): EconomySet {
  const priority = Math.max(0,...target.rules.map(r => r.priority)) + 1;
  const rules = preview.filter(row => !row.skipped).map(row => ({ id: crypto.randomUUID(), priority, selector: { ids: [row.type.id] }, changes: row.changes }));
  if (!rules.length) throw new Error('Brak definicji możliwych do zmiany.');
  return { ...target,rules: [...target.rules,...rules] };
}
export function resolveSpawnBase(report:Pick<MissionReport,'types'>,name:string):TypeDefinition {
  const bases=report.types.filter(type=>type.name.toLowerCase()===name.toLowerCase());
  if (bases.length!==1 || !bases[0].editable) throw new Error(name+': baza spawnu nie istnieje, jest nieedytowalna lub ma duplikaty.');
  return bases[0];
}

export function spawnProfile(type: TypeDefinition, report: Pick<MissionReport,'types'>, set?: EconomySet): TypeDefinition {
  const pool = set?.pools?.find(p => p.members.some(n => n.toLowerCase() === type.name.toLowerCase()));
  if (!pool?.spawnBase) return type;
  const base=resolveSpawnBase(report,pool.spawnBase);
  return { ...type,category: base.category,tag: base.tag,usage: base.usage,value: base.value,usageUser: base.usageUser,valueUser: base.valueUser,flags: base.flags };
}
