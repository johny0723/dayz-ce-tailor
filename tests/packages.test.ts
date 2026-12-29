import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { DatabaseSync } from 'node:sqlite';
import { importMission,analyzeFiles } from '../src/core/importer';
import { attachPackage,detachPackage,rebaseState } from '../src/core/packages';
import { initialState,saveProject,openProject } from '../src/core/project';
import { exportProjectArchive,openProjectArchive } from '../src/core/archive';
import { materialize } from '../src/core/sets';
const alpha = path.resolve('tests/fixtures/mission-alpha');
async function temporary(work: (directory: string) => Promise<void>) {
  const directory = await mkdtemp(path.join(os.tmpdir(),'atlas-pack-test-'));
  try { await work(directory); } finally { await rm(directory,{ recursive: true,force: true }); }
}
async function terrain(directory: string,id = 'test-terrain') {
  await mkdir(directory,{ recursive: true });
  await writeFile(path.join(directory,'atlas-package.json'),JSON.stringify({ format: 1,id,kind: 'terrain',name: 'Próbny teren',revision: 'r1',gameVersion: 'synthetic',terrain: 'test',source: 'Synthetic test fixture',license: 'CC0',entries: [{ path: 'prototype.xml',logicalPath: 'mapgroupproto.xml' }] }));
  await writeFile(path.join(directory,'prototype.xml'),'<prototype><group name="Land_TestHouse" lootmax="2"><container name="loot" lootmax="2"><point pos="1 0 0"/></container></group></prototype>');
}
test('terrain package fills a missing whole document; references stay separate from mission export', async () => temporary(async directory => {
  const original = analyzeFiles(new Map([['mapgrouppos.xml',Buffer.from('<map><group name="Land_TestHouse" pos="100 0 200" rpy="0 0 0"/></map>')]]));
  const packageDir = path.join(directory,'terrain'); await terrain(packageDir);
  const attached = await attachPackage(original,packageDir);
  assert.equal(attached.report.groups[0].prototype,'known');
  assert.equal(attached.report.packages?.[0].revision,'r1');
  assert.equal(attached.report.sources.find(s => s.logicalPath === 'mapgroupproto.xml')?.status,'active');
  assert.deepEqual([...materialize(attached)], [...original.files]);
  assert.equal((await detachPackage(attached,'test-terrain')).report.snapshot,original.report.snapshot);
}));
test('mission document takes precedence and two different terrain packages are rejected', async () => temporary(async directory => {
  const original = await importMission(alpha);
  const packageDir = path.join(directory,'terrain'); await terrain(packageDir);
  const attached = await attachPackage(original,packageDir);
  assert.equal(attached.report.groups[0].capacity,3);
  assert.equal(attached.report.sources.find(s => s.logicalPath === 'mapgroupproto.xml')?.status,'inactive');
  const second = path.join(directory,'second'); await terrain(second,'second');
  await assert.rejects(attachPackage(attached,second),/jeden aktywny pakiet/);
}));
test('package ZIP wrapper preserves content identity and rejects unsafe manifest paths', async () => temporary(async directory => {
  const original = await importMission(alpha); const packageDir = path.join(directory,'terrain'); await terrain(packageDir);
  const zip = new AdmZip();
  for (const file of ['atlas-package.json','prototype.xml']) zip.addFile('wrapped/' + file,await readFile(path.join(packageDir,file)));
  const archive = path.join(directory,'terrain.zip'); zip.writeZip(archive);
  assert.equal((await attachPackage(original,archive)).report.snapshot,(await attachPackage(original,packageDir)).report.snapshot);
  const manifest = JSON.parse(await readFile(path.join(packageDir,'atlas-package.json'),'utf8')); manifest.entries[0].logicalPath = '../outside.xml';
  await writeFile(path.join(packageDir,'atlas-package.json'),JSON.stringify(manifest));
  await assert.rejects(attachPackage(original,packageDir),/Niebezpieczna/);
}));
test('catalog classes resolve references without activating types or nominal; metadata survives portable archive', async () => temporary(async directory => {
  const original = analyzeFiles(new Map([['cfgspawnabletypes.xml',Buffer.from('<spawnabletypes><type name="Weapon"><attachments chance="0.5"><item name="Magazine" chance="0.25"/></attachments></type></spawnabletypes>')]]));
  const packageDir = path.join(directory,'catalog'); await mkdir(packageDir);
  await writeFile(path.join(packageDir,'atlas-package.json'),JSON.stringify({ format: 1,id: 'classes',kind: 'catalog',name: 'Class catalog',revision: 'r1',gameVersion: 'synthetic',source: 'Tests',license: 'CC0',entries: [],catalog: 'classes.json' }));
  await writeFile(path.join(packageDir,'classes.json'),JSON.stringify([{ name: 'Weapon',parent: 'WeaponBase' },{ name: 'Magazine' }]));
  const attached = await attachPackage(original,packageDir);
  assert.equal(attached.report.types.length,0); assert.ok(attached.report.references?.every(r => r.status === 'resolved'));
  const state = rebaseState(initialState(original),attached); const archive = path.join(directory,'portable.zip');
  await exportProjectArchive(archive,attached,state);
  const reopened = await openProjectArchive(archive);
  assert.equal(reopened.snapshot.report.snapshot,attached.report.snapshot); assert.deepEqual(reopened.state,state);
  await assert.rejects(exportProjectArchive(archive,attached,state),/istnieje/);
}));
test('v1 project opens without mutation, and save creates a v1 backup before migrating', async () => temporary(async directory => {
  const original = await importMission(alpha); const state = initialState(original); await saveProject(directory,original,state);
  const database = path.join(directory,'project.sqlite'); const db = new DatabaseSync(database);
  db.prepare('UPDATE metadata SET value=? WHERE key=?').run('1','version');
  db.prepare('UPDATE metadata SET value=? WHERE key=?').run(JSON.stringify({ ...state,version: 1 }),'state'); db.close();
  const old = await readFile(database); const reopened = await openProject(directory);
  assert.equal(reopened.state.version,2); assert.deepEqual(await readFile(database),old);
  await saveProject(directory,reopened.snapshot,reopened.state);
  assert.deepEqual(await readFile(path.join(directory,'project.v1.backup.sqlite')),old);
  assert.equal((await openProject(directory)).state.version,2);
}));
test('reference graph preserves routes, namespaces, raw spans and unresolved class semantics', () => {
  const text = '<spawnabletypes><type name="Weapon"><attachments preset="known"/><cargo preset="known"/><cargo><item name="Missing" chance="0.5"/></cargo></type></spawnabletypes>';
  const snapshot = analyzeFiles(new Map([
    ['cfgspawnabletypes.xml',Buffer.from(text)],['cfgrandompresets.xml',Buffer.from('<randompresets><attachments name="known" chance="1"><item name="Magazine" chance="1"/></attachments></randompresets>')],
    ['mapgroupproto.xml',Buffer.from('<prototype><group name="House"><dispatch><proxy type="Weapon" pos="0 0 0" rpy="0 0 0"/></dispatch></group></prototype>')],
  ]));
  const refs = snapshot.report.references!;
  assert.equal(refs.find(r => r.target === 'attachments/known')?.status,'resolved');
  assert.equal(refs.find(r => r.target === 'cargo/known')?.status,'unresolved');
  const missing = refs.find(r => r.target === 'Missing')!; assert.equal(missing.route,'cargo'); assert.equal(text.slice(missing.start,missing.end),'Missing');
  assert.equal(refs.find(r => r.target === 'Weapon' && r.route === 'dispatch')?.kind,'class');
  assert.ok(snapshot.report.problems.some(p => p.code === 'CLASS_CATALOG_INCOMPLETE' && p.severity === 'info'));
});
