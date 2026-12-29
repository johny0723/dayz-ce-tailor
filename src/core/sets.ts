import { numericFields, type EconomySet, type NumericField, type Snapshot, type TypeDefinition } from './model';
import { children, decodeXml, encodeXml, parseXml } from './xml';
import { effectiveValues } from './resolution';
import { poolAllocations } from './policies';
import { resolveSpawnBase, validateSuffixes } from './scenario-operations';
import { profilePatches } from './profile-patch';
export { effectiveValues, matches } from './resolution';
export { splitBudget,rotationVariant } from './policies';
export function validateSet(set: EconomySet, snapshot: string): void {
  if (!set || typeof set.id !== 'string' || typeof set.name !== 'string' || !set.name.trim() || set.name.length > 200 || set.snapshot !== snapshot || !Array.isArray(set.rules)) throw new Error('Nieprawidłowy set lub niezgodna wersja źródeł.');
  validateSuffixes(set.excludedSuffixes);
  const ids = new Set<string>();
  for (const rule of set.rules) {
    if (!rule || typeof rule.id !== 'string' || ids.has(rule.id) || !Number.isSafeInteger(rule.priority) || !rule.selector || !rule.changes) throw new Error('Nieprawidłowa reguła setu.');
    ids.add(rule.id);
    for (const [field,value] of Object.entries(rule.changes)) {
      if (!numericFields.includes(field as NumericField) || !Number.isSafeInteger(value) || value! < (field === 'quantmin' || field === 'quantmax' ? -1 : 0)) throw new Error(`Nieprawidłowa wartość ${field}.`);
    }
    for (const [key,value] of Object.entries(rule.selector)) {
      if (!['ids','source','category','usage','value','tag'].includes(key) || (key === 'ids' ? !Array.isArray(value) || !value.every(id => typeof id === 'string') : typeof value !== 'string')) throw new Error('Nieprawidłowy selektor reguły.');
    }
  }
  const poolIds = new Set<string>();
  for (const pool of set.pools ?? []) {
    if (!pool || typeof pool.id !== 'string' || poolIds.has(pool.id) || typeof pool.name !== 'string' || !pool.name.trim() || typeof pool.familyId !== 'string' || typeof pool.cycleId !== 'string' || !pool.cycleId || !Array.isArray(pool.members) || !pool.members.every(name => typeof name === 'string' && /^[A-Za-z0-9_]+$/.test(name)) || typeof pool.autoInclude !== 'boolean') throw new Error('Nieprawidłowa pula wariantów.');
    if (pool.spawnBase !== undefined && (typeof pool.spawnBase !== 'string' || !/^[A-Za-z0-9_]+$/.test(pool.spawnBase))) throw new Error('Nieprawidłowa baza spawnu puli.');
    if (pool.protectBudget!==undefined && typeof pool.protectBudget!=='boolean') throw new Error('Nieprawidłowa ochrona budżetu puli.');
    poolIds.add(pool.id); poolAllocations(pool,set.excludedSuffixes);
  }
  const substitutionKeys = new Set<string>();
  for (const change of set.substitutions ?? []) {
    const key = change.from?.toLowerCase();
    if (!change || typeof change.id !== 'string' || !/^[A-Za-z0-9_]+$/.test(change.from) || !/^[A-Za-z0-9_]+$/.test(change.to) || change.from.toLowerCase() === change.to.toLowerCase() || substitutionKeys.has(key) || !Array.isArray(change.routes) || !change.routes.length || !change.routes.every(route => ['cargo','attachments','event','dispatch','proxy'].includes(route))) throw new Error('Nieprawidłowa lub niejednoznaczna podmiana odwołań.');
    substitutionKeys.add(key);
  }
}
type XmlEdits = Map<string,ReturnType<typeof profilePatches>>;

function profileEdits(snapshot:Snapshot,files:Map<string,Buffer>,profiles:ReadonlyMap<string,string>):XmlEdits {
  const patchesByFile:XmlEdits=new Map();
  if (!profiles.size) return patchesByFile;
  // Profile filters/flags are copied explicitly; lifecycle and equipment remain per class.
  const parsedProfiles = new Map<string,{ decoded: ReturnType<typeof decodeXml>; nodes: ReturnType<typeof children> }>();
  const profileDocument = (path: string) => {
    let result = parsedProfiles.get(path);
    if (!result) { const bytes = snapshot.files.get(path); if (!bytes) throw new Error('Brak źródła profilu spawnu.'); const decoded = decodeXml(bytes); result = { decoded,nodes: children(parseXml(decoded.text),'type') }; parsedProfiles.set(path,result); }
    return result;
  };
  for (const type of snapshot.report.types) {
    const baseName=profiles.get(type.name.toLowerCase());
    if (!baseName) continue;
    if (!type.editable) throw new Error(type.name+': profil wymaga edytowalnej definicji.');
    const base=resolveSpawnBase(snapshot.report,baseName);
    const targetFile = files.get(type.origin.path), baseFile = snapshot.files.get(base.origin.path);
    if (!targetFile || !baseFile) throw new Error('Profil spawnu pochodzi ze źródła tylko do odczytu.');
    const targetDocument = profileDocument(type.origin.path), baseDocument = profileDocument(base.origin.path);
    const targetNode = targetDocument.nodes[type.occurrence];
    const baseNode = baseDocument.nodes[base.occurrence];
    if (!targetNode || !baseNode || targetNode.attrs.name !== type.name || baseNode.attrs.name !== base.name) throw new Error('Profil nie odpowiada źródłom.');
    const edits = profilePatches(targetDocument.decoded.text,targetNode,baseDocument.decoded.text,baseNode);
    if (edits.length) patchesByFile.set(type.origin.path,[...(patchesByFile.get(type.origin.path) ?? []),...edits]);
  }
  return patchesByFile;
}

function applyXmlEdits(files:Map<string,Buffer>,edits:XmlEdits) {
  for (const [path,patches] of edits) {
    const decoded = decodeXml(files.get(path)!); let text = decoded.text;
    for (const patch of [...patches].sort((a,b) => b.start-a.start)) text = text.slice(0,patch.start)+patch.value+text.slice(patch.end);
    parseXml(text); files.set(path,encodeXml(text,decoded.encoding,decoded.bom));
  }
}

export function familyProfileFiles(snapshot:Snapshot,profiles:ReadonlyMap<string,string>) {
  const files=new Map(snapshot.files);
  const names=new Set(snapshot.report.types.map(type=>type.name.toLowerCase()));
  for (const name of profiles.keys()) if (!names.has(name)) throw Error('Brak klasy w misji: '+name);
  applyXmlEdits(files,profileEdits(snapshot,files,profiles));
  return files;
}

export function materialize(snapshot: Snapshot, set?: EconomySet): Map<string, Buffer> {
  const packagePaths = new Set(snapshot.report.sources.filter(s => s.scope==='package').map(s => s.path));
  const files = new Map([...snapshot.files].filter(([file]) => !packagePaths.has(file)));
  if (!set) return files;
  validateTargets(snapshot,set);
  const byFile = new Map<string, { type: TypeDefinition; changes: Partial<Record<NumericField,number>> }[]>();
  const profiles=new Map<string,string>();
  for (const pool of set.pools??[]) {
    if (!pool.spawnBase) continue;
    for (const member of pool.members) profiles.set(member.toLowerCase(),pool.spawnBase);
  }
  const patchesByFile=profileEdits(snapshot,files,profiles);
  for (const type of snapshot.report.types) {
    const effective = effectiveValues(type,set);
    const changes: Partial<Record<NumericField,number>> = {};
    for (const field of numericFields) if (effective[field] !== type.values[field]) changes[field] = effective[field];
    if (!Object.keys(changes).length) continue;
    if (!type.editable) throw new Error(`${type.name}: zapis zablokowany (duplikat, kodowanie lub nieprawidłowe źródło).`);
    if (effective.nominal! > 0 && effective.min! > effective.nominal!) throw new Error(`${type.name}: min przekracza zmienione nominal.`);
    byFile.set(type.origin.path,[...(byFile.get(type.origin.path) ?? []),{ type, changes }]);
  }
  for (const [path,edits] of byFile) {
    const decoded = decodeXml(files.get(path)!);
    const root = parseXml(decoded.text);
    const nodes = children(root,'type');
    const patches=patchesByFile.get(path) ?? [];
    for (const { type,changes } of edits) {
      const node = nodes[type.occurrence];
      if (!node || node.attrs.name !== type.name) throw new Error('Definicja nie odpowiada wersji źródeł.');
      for (const [field,value] of Object.entries(changes)) {
        const fields = children(node,field);
        if (fields.length !== 1 || fields[0].children.length) throw new Error(`${type.name}: bezpieczna edycja pola ${field} wymaga jednego istniejącego elementu tekstowego.`);
        const item = fields[0];
        const content = decoded.text.slice(item.openEnd,item.closeStart);
        if (!/^\s*[+-]?\d+\s*$/.test(content)) throw new Error(`${type.name}: pole ${field} nie jest prostym tekstem liczbowym.`);
        patches.push({ start: item.openEnd, end: item.closeStart, value: content.replace(/[+-]?\d+/,String(value)) });
      }
    }
    patchesByFile.set(path,patches);
  }
  for (const change of set.substitutions ?? []) {
    if (!snapshot.report.types.some(t => t.name.toLowerCase() === change.to.toLowerCase()) && !snapshot.report.catalog?.some(t => t.name.toLowerCase() === change.to.toLowerCase())) throw new Error(`Brak docelowej klasy ${change.to} w katalogu wejściowym.`);
  }
  for (const ref of snapshot.report.references ?? []) {
    if (ref.kind !== 'class') continue;
    const change = set.substitutions?.find(change => change.from.toLowerCase() === ref.target.toLowerCase() && change.routes.includes(ref.route));
    if (!change) continue;
    if (snapshot.report.sources.find(s => s.path === ref.origin.path)?.scope === 'package') throw new Error(`Odwołanie ${ref.target} pochodzi z pakietu tylko do odczytu.`);
    patchesByFile.set(ref.origin.path,[...(patchesByFile.get(ref.origin.path) ?? []),{ start: ref.start,end: ref.end,value: change.to }]);
  }
  applyXmlEdits(files,patchesByFile);
  return files;
}
export function suggestFamilies(types: TypeDefinition[]): { base: string; members: string[]; evidence: 'name-only'; confirmed: false }[] {
  const groups = new Map<string, string[]>();
  for (const type of types) {
    const base = type.name.replace(/_(black|green|blue|red|white|grey|gray|tan|camo|woodland|desert|pink|orange|yellow|brown)$/i,'');
    groups.set(base,[...new Set([...(groups.get(base) ?? []), type.name])]);
  }
  return [...groups].filter(([,members]) => members.length > 1).map(([base,members]) => ({ base, members: members.sort(), evidence: 'name-only', confirmed: false }));
}

export function validateTargets(snapshot: Snapshot,set: EconomySet) {
  validateSet(set,snapshot.report.snapshot);
  const typeIds = new Set(snapshot.report.types.map(t => t.id));
  for (const rule of set.rules) if (rule.selector.ids?.some(id => !typeIds.has(id))) throw new Error('Reguła wskazuje definicję nieobecną w aktualnych źródłach.');
  for (const pool of set.pools ?? []) if (pool.members.some(name => snapshot.report.types.filter(t => t.name.toLowerCase()===name.toLowerCase()).length !== 1)) throw new Error(`Pula ${pool.name} wymaga jednej aktywnej definicji każdego wariantu.`);
}
