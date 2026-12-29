import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rename, rm } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { analyzeFiles, importMission } from '../src/core/importer';
import { exportMission, saveProject, openProject, initialState } from '../src/core/project';
import { effectiveValues, materialize, rotationVariant, splitBudget, suggestFamilies } from '../src/core/sets';
import { parseXml, encodeXml } from '../src/core/xml';
import type { EconomySet } from '../src/core/model';
const alpha = path.resolve('tests/fixtures/mission-alpha');
const beta = path.resolve('tests/fixtures/mission-beta');
async function temporary(work: (directory: string) => Promise<void>) {
  const directory = await mkdtemp(path.join(os.tmpdir(),'ce-atlas-test-'));
  try { await work(directory); } finally { await rm(directory,{ recursive: true,force: true }); }
}
test('import resolves ce, excludes inactive definitions, preserves provenance and deterministic snapshot', async () => {
  const first = await importMission(alpha), second = await importMission(alpha);
  assert.equal(first.report.snapshot,second.report.snapshot);
  assert.deepEqual(first.report.types.map(t => t.name),['Canteen','Jacket_Black','Jacket_Green']);
  assert.equal(first.report.sources.find(s => s.path === 'unconnected/types.xml')?.status,'inactive');
  assert.equal(first.report.groups[0].capacity,3);
  assert.equal(first.report.groups[1].prototype,'missing');
  assert.equal(first.report.types[0].origin.line,4);
  assert.equal(first.report.types[0].origin.path,'db/types.xml');
  assert.ok(first.files.has('init.c'));
});
test('duplicates remain unresolved; event candidates and multi-file clusters stay separate from ordinary groups', async () => {
  const { report } = await importMission(beta);
  assert.equal(report.types.length,2); assert.ok(report.types.every(t => !t.editable));
  assert.notEqual(report.types[0].id,report.types[1].id);
  assert.ok(report.problems.some(p => p.code === 'CE_FILE_MISSING'));
  assert.ok(report.problems.some(p => p.code === 'TYPE_DUPLICATE'));
  assert.equal(report.counters.events,1); assert.equal(report.counters.eventPositions,2); assert.equal(report.counters.clusters,2); assert.equal(report.groups.length,0);
});
test('unchanged export has identical file set and bytes, cannot overwrite input or existing output', async () => temporary(async directory => {
  const snapshot = await importMission(alpha);
  const target = path.join(directory,'export');
  await exportMission(target,snapshot,undefined,alpha);
  const imported = await importMission(target);
  assert.equal(imported.report.snapshot,snapshot.report.snapshot);
  for (const [file,bytes] of snapshot.files) assert.deepEqual(await readFile(path.join(target,file)),bytes);
  await assert.rejects(exportMission(target,snapshot),/już istnieje/);
  await assert.rejects(exportMission(path.join(alpha,'output'),snapshot,undefined,alpha),/osobny katalog/);
}));
test('source scripts are inert and persistence is excluded at every level', async () => temporary(async directory => {
  await mkdir(path.join(directory,'Storage_1'),{ recursive: true });
  await mkdir(path.join(directory,'sub','storage_old'),{ recursive: true });
  await writeFile(path.join(directory,'Storage_1','world.bin'),'persistence');
  await writeFile(path.join(directory,'sub','storage_old','data'),'persistence');
  await writeFile(path.join(directory,'init.c'),'throw new Error("must never execute")');
  const snapshot = await importMission(directory);
  assert.deepEqual([...snapshot.files.keys()],['init.c']);
}));
test('ZIP wrapper resolves same snapshot and rejects traversal or Windows path collisions', async () => temporary(async directory => {
  const snapshot = await importMission(alpha);
  const zip = new AdmZip();
  for (const [file,bytes] of snapshot.files) zip.addFile('mission/' + file,bytes);
  const target = path.join(directory,'mission.zip'); zip.writeZip(target);
  assert.equal((await importMission(target)).report.snapshot,snapshot.report.snapshot);
  const collision = new AdmZip(); collision.addFile('types.xml',Buffer.from('<types/>')); collision.addFile('TYPES.xml',Buffer.from('<types/>'));
  collision.writeZip(target); await assert.rejects(importMission(target),/Kolizja/);
  const malicious = new AdmZip(); malicious.addFile('safe.xml',Buffer.from('x'));
  const bytes = malicious.toBuffer();
  // Equal-length filename patch bypasses ZIP library filename sanitization for the test.
  for (let at = bytes.indexOf('safe.xml'); at !== -1; at = bytes.indexOf('safe.xml',at+1)) bytes.write('../x.xml',at);
  await writeFile(target,bytes); await assert.rejects(importMission(target),/Niebezpieczna/);
}));
test('numeric edits retain XML comments, unknown extensions, whitespace and unrelated bytes', async () => {
  const snapshot = await importMission(alpha);
  const type = snapshot.report.types[0];
  const set: EconomySet = { id: 's',name: 'Dowolna nazwa',snapshot: snapshot.report.snapshot,rules: [{ id: 'rule',priority: 1,selector: { ids: [type.id] },changes: { nominal: 20 } }] };
  const files = materialize(snapshot,set);
  const original = snapshot.files.get(type.origin.path)!.toString();
  assert.equal(files.get(type.origin.path)!.toString(),original.replace('<nominal> 12 </nominal>','<nominal> 20 </nominal>'));
  for (const [file,bytes] of files) if (file !== type.origin.path) assert.deepEqual(bytes,snapshot.files.get(file));
  assert.equal(snapshot.files.get(type.origin.path)!.toString(),original);
  assert.equal(materialize(snapshot,{ ...set,name: 'Inna nazwa' }).get(type.origin.path)!.toString(),files.get(type.origin.path)!.toString());
});
test('UTF-16 BOM, CRLF and non-BMP characters survive controlled patches', () => {
  const text = '<?xml version="1.0" encoding="UTF-16"?>\r\n<!-- 🌍 -->\r\n<types><type name="Item"><nominal>8</nominal><min>0</min><unknown a="x > y"/></type></types>\r\n';
  for (const encoding of ['utf16le','utf16be'] as const) {
    const bytes = encodeXml(text,encoding,true);
    const snapshot = analyzeFiles(new Map([['db/types.xml',bytes]]));
    const type = snapshot.report.types[0]; assert.ok(type);
    const files = materialize(snapshot,{ id: 's',name: 's',snapshot: snapshot.report.snapshot,rules: [{ id: 'r',priority: 1,selector: { ids: [type.id] },changes: { nominal: 9 } }] });
    assert.deepEqual(files.get('db/types.xml'),encodeXml(text.replace('<nominal>8','<nominal>9'),encoding,true));
  }
});
test('invalid XML and DTD are reported without resolving external files', () => {
  for (const text of ['<types><type></types>','<!DOCTYPE types SYSTEM "file:///secret"><types/>']) {
    const snapshot = analyzeFiles(new Map([['db/types.xml',Buffer.from(text)]]));
    assert.equal(snapshot.report.types.length,0); assert.ok(snapshot.report.problems.some(p => p.code === 'XML_INVALID'));
    assert.equal(snapshot.report.sources[0].status,'unresolved');
  }
});
test('ambiguous duplicates and equal-priority conflicts block edits', async () => {
  const snapshot = await importMission(beta);
  assert.throws(() => materialize(snapshot,{ id: 's',name: 's',snapshot: snapshot.report.snapshot,rules: [{ id: 'r',priority: 1,selector: { ids: [snapshot.report.types[0].id] },changes: { nominal: 2 } }] }),/zablokowany/);
  const original = (await importMission(alpha)).report.types[0];
  assert.throws(() => effectiveValues(original,{ id: 's',name: 's',snapshot: '',rules: [1,2].map(n => ({ id: String(n),priority: 1,selector: {},changes: { nominal: n } })) }),/konflikt/);
});
test('project can move folders and detects corrupt source blobs', async () => temporary(async directory => {
  const snapshot = await importMission(alpha);
  const project = path.join(directory,'portable');
  const state = initialState(snapshot);
  state.sets.push({ id: 's',name: 'Nazwa z polskimi znakami',snapshot: state.snapshot,rules: [] });
  state.schedule.fallback = 's';
  await saveProject(project,snapshot,state,alpha);
  const moved = path.join(directory,'moved-project');
  await rename(project,moved);
  const reopened = await openProject(moved);
  assert.deepEqual(reopened.state,state); assert.equal(reopened.snapshot.report.snapshot,snapshot.report.snapshot);
  const blob = snapshot.report.sources[0].hash;
  await writeFile(path.join(moved,'objects',blob),'corrupted');
  await assert.rejects(openProject(moved),/hash/);
}));
test('source lines identify the opening tag, including multiline attributes and mixed line ends', () => {
  const root = parseXml('<types>\r\n<!-- 🌍 -->\r<type\n name="Item">\n<nominal>1</nominal></type></types>');
  assert.equal(root.line,1); assert.equal(root.children[0].line,3); assert.equal(root.children[0].children[0].line,5);
});
test('project saves reject foreign directories and future schemas without modifying their files', async () => temporary(async directory => {
  const snapshot = await importMission(alpha);
  const foreign = path.join(directory,'foreign'); await mkdir(foreign); await writeFile(path.join(foreign,'valuable.txt'),'keep');
  await assert.rejects(saveProject(foreign,snapshot,initialState(snapshot)),/pustego katalogu/);
  assert.deepEqual((await importMission(foreign)).files.get('valuable.txt'),Buffer.from('keep'));
  const project = path.join(directory,'project'); await saveProject(project,snapshot,initialState(snapshot));
  const database = path.join(project,'project.sqlite'); const db = new DatabaseSync(database);
  db.prepare('UPDATE metadata SET value=? WHERE key=?').run('99','version'); db.close();
  const before = await readFile(database);
  await assert.rejects(saveProject(project,snapshot,initialState(snapshot)),/wersja/);
  assert.deepEqual(await readFile(database),before);
}));
test('integer budget and deterministic rotation do not multiply a rare nominal=1', () => {
  const split = splitBudget(1,['c','a','b']); assert.equal(Object.values(split).reduce((a,b) => a+b,0),1);
  assert.equal(rotationVariant(['a','b','c'],'cycle-1'),rotationVariant(['c','a','b'],'cycle-1'));
  assert.throws(() => splitBudget(1,[]));
});
test('variant name matching remains explicitly unconfirmed', async () => {
  const snapshot = await importMission(alpha);
  const suggestions = suggestFamilies(snapshot.report.types);
  assert.equal(suggestions[0].base,'Jacket'); assert.equal(suggestions[0].confirmed,false); assert.equal(suggestions[0].evidence,'name-only');
});
