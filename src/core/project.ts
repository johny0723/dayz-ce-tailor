import { recordPlan } from './discord';
import { DatabaseSync } from 'node:sqlite';
import { mkdir, readFile, writeFile, lstat, readdir, rename, rm, rmdir,copyFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Snapshot, ProjectState, EconomySet } from './model';
import { analyzeFiles, importMission, sha256 } from './importer';
import { assertNoLink, assertSeparate, assertProjectLocation, excluded, relativePath } from './paths';
import { PACKAGE_ROOT,rebaseState } from './packages';
import { replace } from './runtime-types';
import { embeddedMission, resolveProjectDirectory } from './project-location';
import { familyProfileFiles, materialize, validateSet } from './sets';
import { validateSchedule } from './schedule';
import { validateFamilies } from './policies';
import { validateSuffixes } from './scenario-operations';
import { operationProgress,type OperationOptions } from './operations';

export function initialState(snapshot: Snapshot): ProjectState {
  return { version: 2, name: snapshot.report.name, snapshot: snapshot.report.snapshot, sets: [], schedule: { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, windows: [] } };
}
export function validateState(state: ProjectState, snapshot: Snapshot): void {
  if (!state || state.version !== 2 || state.snapshot !== snapshot.report.snapshot || typeof state.name !== 'string' || !Array.isArray(state.sets)) throw new Error('Nieobsługiwany projekt lub wersja źródeł.');
  const ids = state.sets.map(set => set.id);
  if (new Set(ids).size !== ids.length) throw new Error('Powtórzone identyfikatory setów.');
  state.sets.forEach(set => validateSet(set,state.snapshot));
  validateFamilies(state.families ?? []);
  validateSuffixes(state.excludedSuffixes);
  if (state.mapTerrain!==undefined && !['chernarusplus','enoch','sakhal'].includes(state.mapTerrain)) throw new Error('Nieznany teren mapy CETool.');
  if (state.excludedSuffixes && state.sets.some(s => JSON.stringify(s.excludedSuffixes) !== JSON.stringify(state.excludedSuffixes))) throw new Error('Globalne wykluczenia muszą obowiązywać w każdym secie.');
  if (state.mapBackdrop) {
    const b = state.mapBackdrop;
    if (!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(b.dataUrl) || b.dataUrl.length > 14_000_000 || !b.source?.trim() || !b.license?.trim() || ![b.x,b.z,b.width,b.height].every(Number.isFinite) || b.width <= 0 || b.height <= 0) throw new Error('Nieprawidłowy podkład mapy, pochodzenie lub kalibracja.');
    if (b.places !== undefined && (!Array.isArray(b.places) || b.places.length>10000 || b.places.some(p => !p || typeof p.name!=='string' || typeof p.localName!=='string' || typeof p.kind!=='string' || ![p.x,p.z].every(Number.isFinite)))) throw new Error('Nieprawidłowe nazwy miejsc na mapie.');
  }
  for (const set of state.sets) for (const pool of set.pools ?? []) if (!state.families?.some(f => f.id === pool.familyId)) throw new Error('Pula wskazuje nieistniejącą rodzinę wariantów.');
  validateSchedule(state.schedule,ids);
}
export async function saveProject(directory: string, snapshot: Snapshot, state: ProjectState, sourcePath?: string,options:OperationOptions={},familyIds:string[]=[]): Promise<void> {
  options.signal?.throwIfAborted();validateState(state,snapshot);await assertProjectLocation(sourcePath,directory);
  await mkdir(directory,{recursive:true});await assertNoLink(directory);
  const mission=await embeddedMission(directory);
  if (mission) {
    await assertProjectLocation(mission,directory);
    if (sourcePath && path.relative(mission,path.resolve(sourcePath))) throw Error('Otw\u00f3rz misj\u0119 docelow\u0105 przed zapisem.');
    const live=withPackages(await importMission(mission,options),snapshot.files);
    const next=rebaseState(state,live);
    keepSpawnCounts(next);
    const edits=new Map<string,Buffer>();
    if (familyIds.length) {
      const files=familyProfileFiles(live,familyProfiles(next,familyIds));
      for (const source of live.report.sources) {
        const bytes=files.get(source.path);
        if (source.scope!=='package' && source.kind==='types' && bytes && sha256(bytes)!==source.hash) edits.set(source.path,bytes);
      }
    }
    const written:string[]=[];
    try {
      for (const [file,bytes] of edits) {
        await replace(path.join(mission,file),live.files.get(file)!,bytes);
        written.push(file);
      }
      const updated=edits.size ? withPackages(await importMission(mission,options),snapshot.files) : live;
      await writeProject(directory,updated,edits.size ? rebaseState(next,updated) : next,sourcePath,options,true);
    } catch(error) {
      for (const file of written.reverse()) await replace(path.join(mission,file),edits.get(file)!,live.files.get(file)!);
      throw error;
    }
    return;
  }
  if (familyIds.length) throw Error('Zapisz rodziny w katalogu misji.');
  const existing=await readdir(directory);
  if(existing.includes('project.sqlite'))return writeProject(directory,snapshot,state,sourcePath,options);
  if(existing.length)throw new Error('Nowy projekt wymaga pustego katalogu.');
  const staging=path.join(path.dirname(directory),'.dayz-ce-tailor-tmp-'+randomUUID());await mkdir(staging);
  try{
    await writeProject(staging,snapshot,state,undefined,options);options.signal?.throwIfAborted();
    // rmdir only accepts an empty target: a concurrent writer is never recursively removed.
    await rmdir(directory);
    try {await rename(staging,directory);} catch(error){await mkdir(directory,{recursive:true});throw error;}
  }finally{await rm(staging,{recursive:true,force:true});}
}
function withPackages(mission:Snapshot,files:Map<string,Buffer>) {
  const combined=new Map(mission.files);
  for (const [file,bytes] of files) if (file.startsWith(PACKAGE_ROOT+'/')) combined.set(file,bytes);
  return combined.size===mission.files.size ? mission : analyzeFiles(combined,mission.report.name,mission.report.problems);
}

function keepSpawnCounts(state:ProjectState) {
  for (const set of state.sets) {
    set.rules=set.rules.flatMap(rule=>{
      const changes:typeof rule.changes={};
      if (rule.changes.nominal!==undefined) changes.nominal=rule.changes.nominal;
      if (rule.changes.min!==undefined) changes.min=rule.changes.min;
      return Object.keys(changes).length ? [{...rule,changes}] : [];
    });
  }
}

function familyProfiles(state:ProjectState,ids:string[]) {
  const profiles=new Map<string,string>();
  for (const id of new Set(ids)) {
    const family=state.families?.find(item=>item.id===id);
    if (!family) throw Error('Brak rodziny '+id);
    const members=family.members.filter(name=>!family.excluded.includes(name));
    const bases=new Set(state.sets.flatMap(set=>set.pools??[])
      .filter(pool=>pool.familyId===id && pool.spawnBase).map(pool=>pool.spawnBase!));
    if (bases.size>1) throw Error('Konflikt baz rodziny '+family.name);
    const base=[...bases][0] ?? members.find(name=>name===family.name) ?? members[0];
    if (!base) throw Error('Brak bazy rodziny '+family.name);
    for (const member of members) {
      if (member!==base) profiles.set(member.toLowerCase(),base);
    }
  }
  return profiles;
}

async function writeProject(directory: string, snapshot: Snapshot, state: ProjectState, sourcePath: string|undefined,options:OperationOptions,live=false): Promise<void> {
  operationProgress(options,'Przygotowanie zapisu projektu',0,snapshot.report.sources.length);
  validateState(state,snapshot);
  await assertProjectLocation(sourcePath,directory);
  await mkdir(directory,{ recursive: true }); await assertNoLink(directory);
  const existing = await readdir(directory);
  if (existing.length && !existing.includes('project.sqlite')) throw new Error('Nowy projekt wymaga pustego katalogu. Wybierz inny katalog lub istniejący projekt CE Tailor.');
  const database = path.join(directory,'project.sqlite');
  let needsBackup = false;
  if (existing.includes('project.sqlite')) {
    await assertNoLink(database);
    const previous = new DatabaseSync(database,{ readOnly: true });
    try {
      const version = previous.prepare('SELECT value FROM metadata WHERE key=?').get('version') as { value: string } | undefined;
      if (!version || !['1','2'].includes(version.value)) throw new Error('Nieobsługiwana wersja formatu projektu. Zapis zablokowany.');
      needsBackup = version.value === '1';
    } finally { previous.close(); }
  }
  if (needsBackup) {
    try { await copyFile(database,path.join(directory,'project.v1.backup.sqlite'),constants.COPYFILE_EXCL); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
  }
  // Git must preserve source blob bytes: autocrlf would otherwise invalidate their hashes.
  const attributes = path.join(directory,'.gitattributes');
  try { await writeFile(attributes,'project*.sqlite binary\nobjects/** binary\n',{flag:'wx'}); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; await assertNoLink(attributes); }
  const objects = path.join(directory,'objects');
  const stored=snapshot.report.sources.filter(source=>!live || source.scope==='package');
  if (stored.length) { await mkdir(objects,{ recursive: true }); await assertNoLink(objects); }
  try { await assertNoLink(database); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  let written=0;
  for (const source of stored) {
    options.signal?.throwIfAborted();
    const target = path.join(objects,source.hash);
    try { await writeFile(target,snapshot.files.get(source.path)!,{ flag: 'wx' }); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; await assertNoLink(target); if (sha256(await readFile(target)) !== source.hash) throw new Error('Uszkodzony magazyn źródeł.'); }
    operationProgress(options,'Zapis źródeł projektu',++written,stored.length);
  }
  options.signal?.throwIfAborted();
  const db = new DatabaseSync(database);
  try {
    db.exec('PRAGMA journal_mode=DELETE; CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS sources (snapshot TEXT NOT NULL, path TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY(snapshot,path));');
    const version = db.prepare('SELECT value FROM metadata WHERE key=?').get('version') as { value: string } | undefined;
    if (version && !['1','2'].includes(version.value)) throw new Error('Projekt wymaga nowszej aplikacji.');
    db.exec('BEGIN IMMEDIATE');
    const put = db.prepare('INSERT OR REPLACE INTO metadata(key,value) VALUES (?,?)');
    const revision=Number(db.prepare("SELECT value FROM metadata WHERE key='revision'").get()?.value??0)+1;
    put.run('revision',String(revision));
    put.run('version','2'); put.run('state',JSON.stringify(state));
    if (live) db.exec('DELETE FROM sources');
    const insert = db.prepare('INSERT OR REPLACE INTO sources(snapshot,path,hash) VALUES (?,?,?)');
    for (const source of stored) {options.signal?.throwIfAborted();insert.run(state.snapshot,source.path,source.hash);}
    operationProgress(options,'Zatwierdzanie projektu',written,stored.length);
    db.exec('COMMIT');
    recordPlan(directory,revision,state);
  } catch (error) { try { db.exec('ROLLBACK'); } catch { /* transaction may not have started */ } throw error; }
  finally { db.close(); }
}
export async function openProject(directory: string,options:OperationOptions={}): Promise<{ snapshot: Snapshot; state: ProjectState }> {
  options.signal?.throwIfAborted();
  directory = await resolveProjectDirectory(directory);
  await assertNoLink(directory);
  const database = path.join(directory,'project.sqlite'); await assertNoLink(database);
  const db = new DatabaseSync(database,{ readOnly: true });
  let state: ProjectState, rows: { path: string; hash: string }[];
  try {
    const version = db.prepare('SELECT value FROM metadata WHERE key=?').get('version') as { value: string } | undefined;
    if (!version || !['1','2'].includes(version.value)) throw new Error('Nieobsługiwana wersja formatu projektu.');
    const record = db.prepare('SELECT value FROM metadata WHERE key=?').get('state') as { value: string };
    state = JSON.parse(record.value);
    recordPlan(directory,Number(db.prepare("SELECT value FROM metadata WHERE key='revision'").get()?.value??0),state);
    if (version.value === '1') state = { ...state,version: 2 };
    rows = db.prepare('SELECT path,hash FROM sources WHERE snapshot=? ORDER BY path').all(state.snapshot) as unknown as typeof rows;
    if (!rows.length && !(await embeddedMission(directory))) throw Error('Brak plik\u00f3w misji projektu.');
    if (rows.length > 20000) throw new Error('Nieprawidłowy katalog źródeł projektu.');
  } finally { db.close(); }
  const mission=await embeddedMission(directory);
  if (mission) rows=rows.filter(row=>row.path.startsWith(PACKAGE_ROOT+'/'));
  const objects = path.join(directory,'objects');
  if (rows.length) await assertNoLink(objects);
  const files = new Map<string,Buffer>(); let total = 0;
  for (const source of rows) {
    operationProgress(options,'Odczyt źródeł projektu',files.size,rows.length);
    relativePath(source.path);
    if (excluded(source.path) || !/^[a-f0-9]{64}$/.test(source.hash)) throw new Error('Nieprawidłowy zasób projektu.');
    const target = path.join(objects,source.hash); await assertNoLink(target);
    const size = (await lstat(target)).size;
    if (size > 512 * 1024 * 1024 || (total += size) > 2 * 1024 * 1024 * 1024) throw new Error('Projekt przekracza limit danych.');
    const bytes = await readFile(target);
    if (sha256(bytes) !== source.hash) throw new Error(`Niezgodny hash: ${source.path}`);
    files.set(source.path,bytes);
  }
  if (mission) {
    const current=withPackages(await importMission(mission,options),files);
    const next=current.report.snapshot===state.snapshot ? state : rebaseState(state,current);
    keepSpawnCounts(next);
    validateState(next,current);
    return {snapshot:current,state:next};
  }
  const snapshot = analyzeFiles(files,state.name,[],progress=>operationProgress(options,progress.phase,progress.done,progress.total)); validateState(state,snapshot);options.signal?.throwIfAborted();
  return { snapshot, state };
}
export async function exportMission(directory: string, snapshot: Snapshot, set?: EconomySet, sourcePath?: string,options:OperationOptions={}): Promise<{ files: number; releaseId: string }> {
  options.signal?.throwIfAborted();
  await assertSeparate(sourcePath,directory);
  // Only new directories: never merge an export with a live mission, existing release or persistence.
  try { await lstat(directory); throw new Error('Katalog eksportu już istnieje. Wybierz nową nazwę.'); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  const files = materialize(snapshot,set);
  const releaseId = sha256(JSON.stringify([...files].map(([file,bytes]) => [file,sha256(bytes)]).sort()));
  const staging = path.join(path.dirname(directory),'.atlas-staging-' + randomUUID());
  await mkdir(staging);
  try {
    let written=0;
    for (const [name,bytes] of files) {
      options.signal?.throwIfAborted();
      relativePath(name); if (excluded(name)) throw new Error('Niedozwolony zasób eksportu.');
      const target = path.join(staging,name);
      await mkdir(path.dirname(target),{ recursive: true });
      await writeFile(target,bytes,{ flag: 'wx' });
      if (sha256(await readFile(target)) !== sha256(bytes)) throw new Error(`Weryfikacja zapisu nie powiodła się: ${name}`);
      operationProgress(options,'Eksport: '+name,++written,files.size);
    }
    // Provenance stays in the project; unchanged export has exactly the input file set.
    options.signal?.throwIfAborted();await rename(staging,directory);
    return { files: files.size, releaseId };
  } catch (error) { await rm(staging,{ recursive: true, force: true }); throw error; }
}
