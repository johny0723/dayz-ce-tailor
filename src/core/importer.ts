import { readdir, readFile, lstat } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import AdmZip from 'adm-zip';
import { AreaFlags } from './areaflags';
import { child, children, descendants, decodeXml, parseXml, type XmlNode } from './xml';
import { emptyRuntime, isRuntimeFile } from './runtime-path';
import { excluded, relativePath } from './paths';
import { numericFields, type Snapshot, type MissionReport, type Source, type Problem, type Progress, type TypeDefinition } from './model';
import { describePackages, packageSource, PACKAGE_ROOT } from './packages';
import { buildReferences } from './references';
import { buildGeometry } from './spatial';
import { operationProgress,type OperationOptions } from './operations';
import {lootSpawnerState} from './activation';

export const sha256 = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
const MAX_FILE = 512 * 1024 * 1024, MAX_TOTAL = 2 * 1024 * 1024 * 1024, MAX_FILES = 20000;
const standards: Record<string, string> = {
  'cfgeconomycore.xml': 'core', 'db/types.xml': 'types', 'db/events.xml': 'events',
  'db/economy.xml': 'economy', 'db/globals.xml': 'globals',
  'cfgspawnabletypes.xml': 'spawnabletypes', 'cfgrandompresets.xml': 'randompresets',
  'cfgeventspawns.xml': 'eventspawns', 'cfgeventgroups.xml': 'eventgroups',
  'cfglimitsdefinition.xml': 'limits', 'cfglimitsdefinitionuser.xml': 'userlimits',
  'mapgrouppos.xml': 'groups', 'mapgroupproto.xml': 'prototypes',
  'mapgroupdirt.xml': 'dirt', 'mapclusterproto.xml': 'clusterproto',
  'areaflags.map': 'areaflags', 'cfgenvironment.xml': 'environment',
};
export interface ImportOptions extends OperationOptions { rootMarker?: string }
export async function readInput(input: string, options: ImportOptions = {}): Promise<{ files: Map<string,Buffer>; problems: Problem[] }> {
  const files = new Map<string, Buffer>();
  const problems: Problem[] = [];
  const keys = new Set<string>(); let total = 0;
  const put = (name: string, bytes: Buffer) => {
    options.signal?.throwIfAborted();
    name = relativePath(name);
    if (excluded(name)) return;
    const key = name.toLowerCase();
    if (keys.has(key)) throw new Error(`Kolizja ścieżek Windows: ${name}`);
    if (bytes.length > MAX_FILE || (total += bytes.length) > MAX_TOTAL || files.size >= MAX_FILES) throw new Error('Przekroczono limit importu: 20 000 plików, 512 MiB/plik, 2 GiB łącznie.');
    keys.add(key); files.set(name, bytes);
    options.progress?.({ phase: name, done: files.size, total: 0 });
  };
  const stat = await lstat(input);
  if (stat.isSymbolicLink()) throw new Error('Wskaż rzeczywisty katalog lub plik ZIP, bez dowiązania.');
  if (stat.isDirectory()) {
    const walk = async (directory: string, prefix = '') => {
      for (const entry of (await readdir(directory, { withFileTypes: true })).sort((a,b) => a.name < b.name ? -1 : 1)) {
        options.signal?.throwIfAborted();
        const name = prefix + entry.name;
        if (excluded(name)) continue;
        if (entry.isSymbolicLink()) { problems.push({ severity: 'warning', code: 'SYMLINK_SKIPPED', path: name, message: 'Pominięto dowiązanie; import nie wychodzi poza katalog misji.' }); continue; }
        const full = path.join(directory, entry.name);
        if (entry.isDirectory()) await walk(full, name + '/');
        else if (entry.isFile()) {
          if ((await lstat(full)).size > MAX_FILE) throw new Error(`Plik przekracza 512 MiB: ${name}`);
          put(name, await readFile(full));
        }
      }
    };
    await walk(input);
  } else {
    if (stat.size > MAX_TOTAL) throw new Error('Archiwum przekracza 2 GiB.');
    const zip = new AdmZip(await readFile(input));
    const entries = zip.getEntries();
    if (entries.length > MAX_FILES) throw new Error('ZIP przekracza limit liczby plików.');
    const candidates = entries.filter(e => !e.isDirectory);
    const marker = options.rootMarker ?? 'cfgeconomycore.xml';
    const roots = candidates.filter(e => e.entryName.toLowerCase() === marker || e.entryName.toLowerCase().endsWith('/' + marker));
    const prefix = roots.length === 1 ? roots[0].entryName.slice(0, -marker.length) : '';
    let expanded = 0;
    for (const entry of candidates) {
      relativePath(entry.entryName); // Validate every entry, including ones outside the mission wrapper.
      if (((entry.header.attr >>> 16) & 0xf000) === 0xa000) throw new Error('ZIP zawiera dowiązanie.');
      if ((expanded += entry.header.size) > MAX_TOTAL || entry.header.size > MAX_FILE) throw new Error('ZIP przekracza limit rozpakowanych danych.');
      if (!entry.entryName.startsWith(prefix)) throw new Error('ZIP zawiera dane poza katalogiem misji.');
      const name = entry.entryName.slice(prefix.length);
      if (!excluded(name)) put(name, entry.getData());
    }
  }
  // The draw is disposable. Import a portable empty fallback so a fresh
  // checkout and every subsequent draw have the same source identity.
  const core = [...files.keys()].find(p=>p.toLowerCase()==='cfgeconomycore.xml');
  if (core) {
    let root: XmlNode | undefined;
    try { root=parseXml(decodeXml(files.get(core)!).text); } catch { /* diagnosed by analyzeFiles */ }
    for (const ce of children(root,'ce')) {
      let ref: string;
      try { ref = relativePath([ce.attrs.folder, 'types.xml'].filter(Boolean).join('/')); }
      catch { continue; } // analyzeFiles reports invalid paths.
      if (!isRuntimeFile(ref) || !children(ce,'file').some(f=>f.attrs.name==='types.xml' && f.attrs.type==='types')) continue;
      const runtime = [...files.keys()].find(p=>p.toLowerCase()===ref.toLowerCase());
      files.set(runtime ?? ref,Buffer.from(emptyRuntime));
    }
  }
  return { files,problems };
}
export async function importMission(input: string, options: ImportOptions = {}): Promise<Snapshot> {
  const { files,problems } = await readInput(input,options);
  if ([...files.keys()].some(file => file.toLowerCase().startsWith(PACKAGE_ROOT.toLowerCase() + '/'))) throw new Error('Misja używa zastrzeżonego katalogu pakietów CE Tailor.');
  return analyzeFiles(files,path.basename(input,path.extname(input).toLowerCase() === '.zip' ? '.zip' : undefined),problems,progress=>operationProgress(options,progress.phase,progress.done,progress.total));
}

export function analyzeFiles(files: Map<string, Buffer>, name = 'Misja', initial: Problem[] = [], progress?: (p: Progress) => void): Snapshot {
  const problems = [...initial];
  const sources: Source[] = []; const trees = new Map<string, XmlNode>();
  const lookup = new Map<string, string>();
  const digest = createHash('sha256');
  const { packages,catalog } = describePackages(files);
  const missionPaths = new Set([...files.keys()].filter(p => !p.startsWith(PACKAGE_ROOT+'/')).map(p => p.toLowerCase()));
  for (const [file, bytes] of [...files].sort(([a],[b]) => a < b ? -1 : 1)) {
    relativePath(file);
    if (excluded(file)) throw new Error(`Niedozwolony zasób snapshotu: ${file}`);
    if (lookup.has(file.toLowerCase())) throw new Error(`Kolizja ścieżek: ${file}`);
    lookup.set(file.toLowerCase(), file);
    const hash = sha256(bytes);
    digest.update(file + '\0' + hash + '\n');
    const context = packageSource(file,packages);
    const lower = (context?.logicalPath ?? file).toLowerCase();
    const kind = context && !context.logicalPath ? 'resource' : standards[lower] ?? (/^mapgroupcluster[^/]*\.xml$/.test(lower) ? 'clusters' : lower.startsWith('env/') && lower.endsWith('.xml') ? 'territory' : 'resource');
    const shadowed = context?.logicalPath && missionPaths.has(lower);
    sources.push({ path: file, size: bytes.length, hash, status: shadowed ? 'inactive' : kind === 'resource' ? lower.endsWith('.xml') ? 'inactive' : 'resource' : 'active', kind,...context });
  }
  const sourcesByPath = new Map(sources.map(s => [s.path.toLowerCase(),s]));
  const sourcesByLogicalPath = new Map(sources.filter(s => s.logicalPath).map(s => [s.logicalPath!.toLowerCase(),s]));
  const sourceFor = (file: string) => sourcesByPath.get(file.toLowerCase()) ?? sourcesByLogicalPath.get(file.toLowerCase());
  const parse = (source: Source): XmlNode | undefined => {
    if (trees.has(source.path)) return trees.get(source.path);
    if (!source.path.toLowerCase().endsWith('.xml')) return;
    try {
      const decoded = decodeXml(files.get(source.path)!);
      source.encoding = decoded.encoding;
      const root = parseXml(decoded.text); trees.set(source.path, root); return root;
    } catch (error) {
      source.status = source.status === 'active' ? 'unresolved' : source.status;
      problems.push({ severity: source.status === 'unresolved' ? 'error' : 'warning', code: 'XML_INVALID', path: source.path, message: String(error) });
    }
  };
  // Resolve only actual ce registrations, never arbitrary XML named types.xml.
  const core = sourceFor('cfgeconomycore.xml');
  const coreTree = core ? parse(core) : undefined;
  if (!core) problems.push({ severity: 'warning', code: 'CORE_UNAVAILABLE', path: 'cfgeconomycore.xml', message: 'Brak lokalnego core. Dane domyślne terenu nie zostały dostarczone.' });
  if (coreTree) for (const ce of children(coreTree, 'ce')) for (const file of children(ce, 'file')) {
    let ref: string;
    try { ref = relativePath([ce.attrs.folder, file.attrs.name].filter(Boolean).join('/')); }
    catch (error) { problems.push({ severity: 'error', code: 'CE_PATH_INVALID', path: core!.path, line: file.line, message: String(error) }); continue; }
    if (isRuntimeFile(ref) && file.attrs.type==='types') continue;
    const source = sourceFor(ref);
    if (!source) problems.push({ severity: 'error', code: 'CE_FILE_MISSING', path: ref, line: file.line, message: 'Plik jawnie podłączony przez ce nie istnieje w misji.' });
    else {
      if (source.status === 'active' && source.kind !== 'resource') problems.push({ severity: 'warning', code: 'CE_REPEATED', path: source.path, message: 'Źródło jest podłączone więcej niż raz; kolejność ładowania nierozstrzygnięta.' });
      source.kind = file.attrs.type || 'unknown-ce'; source.status = 'active';
      if (!['types','events','spawnabletypes','randompresets','globals','economy'].includes(source.kind)) problems.push({ severity: 'warning', code: 'CE_KIND_UNKNOWN', path: source.path, message: `Nieobsługiwany rodzaj CE: ${source.kind}.` });
    }
  }
  for (const standard of ['db/types.xml','mapgroupproto.xml','mapgrouppos.xml','cfglimitsdefinition.xml','areaflags.map']) if (!sourceFor(standard)) problems.push({ severity: 'info', code: 'TERRAIN_DATA_UNAVAILABLE', path: standard, message: 'Brak lokalnego źródła; możliwe dane domyślne terenu. Analiza tego zakresu jest niekompletna.' });
  const types: TypeDefinition[] = [];
  const prototypes = new Map<string, { points: number; capacity?: number; path: string }[]>();
  const counters = { events: 0, eventPositions: 0, clusters: 0, prototypes: 0 };
  let usageNames: string[] = [], valueNames: string[] = [];
  for (const [index, source] of sources.entries()) {
    progress?.({ phase: `Analiza: ${source.path}`, done: index + 1, total: sources.length });
    if (source.status !== 'active') continue;
    const root = parse(source); if (!root) continue;
    if (source.kind === 'types') {
      if (root.name !== 'types') { problems.push({ severity: 'error', code: 'ROOT_INVALID', path: source.path, message: 'Źródło types nie ma elementu <types>.' }); source.status = 'unresolved'; continue; }
      children(root, 'type').forEach((node, occurrence) => {
        if (!node.attrs.name) { problems.push({ severity: 'error', code: 'TYPE_NAME_MISSING', path: source.path, line: node.line, message: 'Definicja type nie ma nazwy.' }); return; }
        const values: TypeDefinition['values'] = {};
        let editable = source.encoding !== 'unsupported' && source.scope !== 'package';
        for (const field of numericFields) {
          const nodes = children(node, field);
          if (!nodes.length) continue;
          const value = Number(nodes[0].text.trim());
          if (nodes.length !== 1 || !nodes[0].text.trim() || !Number.isSafeInteger(value)) {
            editable = false; problems.push({ severity: 'error', code: 'TYPE_NUMBER_INVALID', path: source.path, line: node.line, message: `${node.attrs.name}: pole ${field} nie jest pojedynczą liczbą całkowitą.` });
          } else values[field] = value;
        }
        if ((values.nominal !== undefined && values.nominal < 0) || (values.min !== undefined && values.min < 0)) problems.push({ severity: 'error', code: 'NEGATIVE_COUNT', path: source.path, line: node.line, message: `${node.attrs.name}: ujemna liczebność.` });
        const names = (tag: string) => children(node, tag).map(n => n.attrs.name).filter(Boolean);
        types.push({ id: sha256(source.path + '\0' + occurrence).slice(0,24), name: node.attrs.name, occurrence, origin: { path: source.path, line: node.line }, values, category: names('category'), usage: names('usage'), value: names('value'), tag: names('tag'),usageUser: children(node,'usage').map(n => n.attrs.user).filter(Boolean),valueUser: children(node,'value').map(n => n.attrs.user).filter(Boolean),flags: child(node,'flags')?.attrs ?? {}, editable });
      });
    }
    if (source.kind === 'limits') {
      usageNames = children(child(root, 'usageflags'),'usage').map(n => n.attrs.name);
      valueNames = children(child(root, 'valueflags'),'value').map(n => n.attrs.name);
    }
    if (source.kind === 'events') {
      if(root.name!=='events'){source.status='unresolved';problems.push({severity:'error',code:'ROOT_INVALID',path:source.path,line:root.line,message:'Źródło wydarzeń nie ma elementu <events>.'});continue;}
      counters.events += children(root,'event').length;
    }
    if (source.kind === 'eventspawns') counters.eventPositions += descendants(root,'pos').length;
    if (source.kind === 'clusters') counters.clusters += descendants(root,'group').length;
    if (source.kind === 'prototypes') {
      const defaults = child(root,'defaults');
      const defaultLimit = (name: string) => Number(children(defaults,'default').find(n => n.attrs.name === name)?.attrs.lootmax);
      for (const group of children(root,'group')) {
        const containers = children(group,'container');
        const points = containers.reduce((sum,c) => sum + children(c,'point').length,0);
        const limits = containers.map(c => c.attrs.lootmax === undefined ? defaultLimit('container') : Number(c.attrs.lootmax));
        const groupLimit = group.attrs.lootmax === undefined ? defaultLimit('group') : Number(group.attrs.lootmax);
        const known = limits.every(n => Number.isSafeInteger(n) && n >= 0) && Number.isSafeInteger(groupLimit) && groupLimit >= 0;
        const capacity = known && !descendants(group,'proxy').length ? Math.min(groupLimit, containers.reduce((sum,c,i) => sum + Math.min(limits[i], children(c,'point').length),0)) : undefined;
        const key = group.attrs.name?.toLowerCase(); if (!key) continue;
        prototypes.set(key,[...(prototypes.get(key) ?? []),{ points, capacity, path: source.path }]);
        counters.prototypes++;
      }
    }
  }
  const byName = new Map<string, TypeDefinition[]>();
  for (const type of types) byName.set(type.name.toLowerCase(), [...(byName.get(type.name.toLowerCase()) ?? []), type]);
  for (const entries of byName.values()) if (entries.length > 1) {
    entries.forEach(t => { t.editable = false; });
    problems.push({ severity: 'error', code: 'TYPE_DUPLICATE', path: entries[0].origin.path, line: entries[0].origin.line, message: `${entries[0].name}: ${entries.length} definicje. Zachowano wszystkie; bez reguły „ostatnia wygrywa”.` });
  }
  let area: AreaFlags | undefined;
  const areaSource = sourceFor('areaflags.map');
  if (areaSource) try { area = new AreaFlags(files.get(areaSource.path)!,usageNames,valueNames); }
  catch (error) { areaSource.status = 'unresolved'; problems.push({ severity: 'error', code: 'AREA_INVALID', path: areaSource.path, message: String(error) }); }
  if (area) problems.push({ severity: 'info', code: 'AREA_SEMANTICS', path: areaSource!.path, message: 'Raster odczytany według formatu społecznościowego. Łączenie flag prototypu i rastra przez OR potwierdzono w Diag 1.30.164484.93; pełne dopasowanie i spawn pozostają lokalnym modelem, bez potwierdzenia całej semantyki silnika.' });
  const groups: MissionReport['groups'] = [];
  const missing = new Map<string,number>();
  for (const source of sources.filter(s => ['groups','dirt'].includes(s.kind) && s.status === 'active')) {
    const root = trees.get(source.path); if (!root) continue;
    for (const [index,node] of children(root,'group').entries()) {
      const pos = (node.attrs.pos ?? '').trim().split(/\s+/).map(Number);
      if (pos.length !== 3 || !pos.every(Number.isFinite) || !node.attrs.name) { problems.push({ severity: 'warning', code: 'GROUP_POSITION_INVALID', path: source.path, line: node.line, message: 'Nieprawidłowa pozycja lub nazwa grupy.' }); continue; }
      const matches = prototypes.get(node.attrs.name.toLowerCase()) ?? [];
      const prototype = matches.length === 1 ? 'known' : matches.length ? 'ambiguous' : 'missing';
      if (prototype !== 'known') missing.set(node.attrs.name,(missing.get(node.attrs.name) ?? 0) + 1);
      const rotation = (node.attrs.rpy ?? '').trim().split(/\s+/).map(Number);
      groups.push({ id: sha256(source.path + '\0' + index).slice(0,24), kind: source.kind==='dirt' ? 'dirt' : 'static',name: node.attrs.name, pos: pos as [number,number,number], rotation: rotation.length === 3 && rotation.every(Number.isFinite) ? rotation as [number,number,number] : undefined,origin: { path: source.path, line: node.line }, prototype, points: matches.length === 1 ? matches[0].points : undefined, capacity: matches.length === 1 ? matches[0].capacity : undefined });
    }
  }
  for (const [name,count] of missing) problems.push({ severity: 'warning', code: 'PROTOTYPE_UNRESOLVED', path: 'mapgrouppos.xml', message: `${name}: ${count} instancji bez jednoznacznego lokalnego prototypu. Możliwe brakujące dane terenu/moda.` });
  if ([...files.keys()].some(p => /\.c$/i.test(p))) problems.push({ severity: 'info', code: 'SCRIPTS_NOT_EXECUTED', message: 'Skrypty i spawnery skryptowe zachowano bez wykonywania. Ich wynik nie jest częścią analizy.' });
  const report: MissionReport = { snapshot: digest.digest('hex'), name, sources, problems, types, groups, area: area?.metadata, counters, packages,catalog,coverage: [
    `Lokalne pliki i jawne rejestracje ce. Jawnie przypięte pakiety: ${packages.length}. Plik misji ma pierwszeństwo przed domyślnym dokumentem terenu.`,
    'Mapa przedstawia początki grup x/z; punkty wybranej grupy mają jawną transformację RPY bez potwierdzonych początków modeli.',
    'Pojemność to ograniczenie konfiguracji rozstrzygniętego podzbioru; brak pomiaru zapełnienia i globalnej szansy spawnu.',
    'Wydarzenia, klastry i dispatch są zinwentaryzowane jako osobne źródła; brak modelu ich aktywności i dopasowania lootu.',
  ] };
  report.references = buildReferences(report,trees,files);
  report.lootSpawner=lootSpawnerState(report,trees);
  const activation=report.lootSpawner,origin=activation.origins[0];
  if(['missing','inactive'].includes(activation.state))problems.push({severity:'warning',code:'LOOT_SPAWNER_DISABLED',...origin,message:'Zwykły loot jest wyłączony: brak aktywnego systemowego zdarzenia Loot. Jego nominal=0 jest prawidłowe; o aktywacji decyduje osobne pole active. Inne drogi spawnu wymagają osobnej analizy.'});
  else if(activation.state==='ambiguous')problems.push({severity:'warning',code:'LOOT_SPAWNER_AMBIGUOUS',...origin,message:'Kilka definicji systemowego Loot; nie wybrano aktywacji na podstawie kolejności ładowania.'});
  else if(activation.state==='unknown')problems.push({severity:'info',code:'LOOT_SPAWNER_UNKNOWN',...origin,message:'Brak pełnych danych do potwierdzenia aktywacji zwykłego lootu. Dostarcz domyślne dane wydarzeń terenu i sprawdź systemowe zdarzenie Loot.'});
  return { report,files,geometry: buildGeometry(report,trees) };
}
