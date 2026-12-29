import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { analyzeFiles } from '../src/core/importer';
import { initialState, openProject, saveProject } from '../src/core/project';
import { materialize } from '../src/core/sets';
import { effectiveValues } from '../src/core/resolution';
import { applyPercentage, percentagePreview, spawnProfile } from '../src/core/scenario-operations';
import { poolAllocations, reconcileFamilies } from '../src/core/policies';
import { SpatialAnalyzer } from '../src/core/spatial';
import type { EconomySet, VariantPool } from '../src/core/model';

const snapshot = () => analyzeFiles(new Map([['db/types.xml',Buffer.from(`<types><!-- keep -->
<type name="Rifle"><nominal>7</nominal><min>2</min><lifetime>100</lifetime><restock>10</restock><flags deloot="1" count_in_map="1"/><category name="weapons"/><usage name="Military"/><unknown keep="yes"/></type>
<type name="Rifle_Green"><nominal>2</nominal><min>1</min><lifetime>200</lifetime><restock>20</restock><flags deloot="0" count_in_map="0"/><category name="tools"/><usage name="Town"/><unknown keep="green"/></type>
<type name="Other"><nominal>1</nominal><min>0</min></type></types>`)]]));
const setFor = (s = snapshot()): EconomySet => ({ id: 'target',name: 'Target',snapshot: s.report.snapshot,rules: [] });
const pool: VariantPool = { id: 'pool',name: 'Rifle',familyId: 'f',members: ['Rifle','Rifle_Green'],autoInclude: true,policy: 'rotation',cycleId: 'pinned',nominal: 1,min: 0,spawnBase: 'Rifle' };

test('profile export preserves indentation, CRLF and unchanged fields without leaving blank lines', () => {
  const xml='<types>\r\n  <type name="Rifle">\r\n    <nominal>1</nominal>\r\n    <min>0</min>\r\n    <flags count_in_map="1" deloot="1" />\r\n    <category name="weapons" />\r\n    <usage name="Military" />\r\n  </type>\r\n  <type name="Rifle_Green">\r\n    <nominal>1</nominal>\r\n    <min>0</min>\r\n    <flags count_in_map="1" deloot="0" />\r\n    <category name="weapons" />\r\n    <!-- keep this comment -->\r\n    <usage name="Town" />\r\n    <value name="Tier3" />\r\n    <value name="Tier4" />\r\n  </type>\r\n</types>\r\n';
  const s=analyzeFiles(new Map([['db/types.xml',Buffer.from(xml)]]));
  const set={...setFor(s),pools:[{...pool,policy:'split' as const,nominal:2}]};
  const expected=xml.replace('deloot="0"','deloot="1"').replace('<usage name="Town" />','<usage name="Military" />').replace('    <value name="Tier3" />\r\n','').replace('    <value name="Tier4" />\r\n','');
  assert.equal(materialize(s,set).get('db/types.xml')!.toString(),expected);
});

test('shared profiles stay inside the final type when closing XML tags are adjacent', () => {
  const s=analyzeFiles(new Map([['db/types.xml',Buffer.from('<types><type name="Rifle"><nominal>2</nominal><min>0</min><flags deloot="1"/><usage name="Military"/></type><type name="Rifle_Green"><nominal>0</nominal><min>0</min><flags deloot="0"/><usage name="Town"/></type></types>')]]));
  const set={...setFor(s),pools:[{...pool,policy:'split' as const,nominal:2}]};
  const files=materialize(s,set),read=analyzeFiles(files);
  for(const name of pool.members){const type=read.report.types.find(t=>t.name===name)!;assert.deepEqual(type.usage,['Military']);assert.equal(type.flags.deloot,'1');}
  assert.match(files.get('db/types.xml')!.toString(),/<usage name="Military"\/><\/type><\/types>$/);
});

test('adding missing profile fields uses target indentation and later draws only change budgets', () => {
  const xml='<types>\n  <type name="Rifle">\n    <nominal>1</nominal>\n    <min>0</min>\n    <flags deloot="1" />\n    <category name="weapons" />\n    <usage name="Military" />\n    <usage name="Police" />\n    <value name="Tier3" />\n    <value name="Tier4" />\n  </type>\n  <type name="Rifle_Green">\n      <nominal>0</nominal>\n      <min>0</min>\n      <flags deloot="0" />\n      <usage name="Military" />\n  </type>\n</types>\n';
  const s=analyzeFiles(new Map([['db/types.xml',Buffer.from(xml)]]));
  const set={...setFor(s),pools:[{...pool,policy:'rotation' as const,selected:undefined}]};
  const output=materialize(s,set).get('db/types.xml')!.toString();
  assert.ok(output.includes('      <usage name="Military" />\n      <usage name="Police" />\n'));
  assert.ok(output.includes('      <category name="weapons" />\n      <value name="Tier3" />\n      <value name="Tier4" />\n  </type>'));
  const other=materialize(s,{...set,pools:[{...set.pools[0],cycleId:'other-cycle'}]}).get('db/types.xml')!.toString();
  const withoutBudgets=(text:string)=>text.replace(/<(nominal|min)>\d+<\/(nominal|min)>/g,'<budget/>');
  assert.equal(withoutBudgets(output),withoutBudgets(other));
  const read=analyzeFiles(new Map([['db/types.xml',Buffer.from(output)]]));
  assert.deepEqual(read.report.types[1].usage,['Military','Police']);
  assert.deepEqual(read.report.types[1].value,['Tier3','Tier4']);
});

test('percentages use the selected base, explicit rounding/min and preserve protected family budgets', () => {
  const s = snapshot(), target = setFor(s), ids = s.report.types.map(t => t.id);
  const request = { ids,percent: -20,rounding: 'nearest' as const,scaleMin: true };
  const preview = percentagePreview(s.report,target,undefined,request);
  assert.deepEqual(preview.map(r => r.changes),[{ nominal: 6,min: 2 },{ nominal: 2,min: 1 },{ nominal: 1,min: 0 }]);
  const changed = applyPercentage(target,preview);
  const again = applyPercentage(changed,percentagePreview(s.report,changed,undefined,request));
  assert.deepEqual(s.report.types.map(t => effectiveValues(t,changed)),s.report.types.map(t => effectiveValues(t,again)));
  const base = { ...changed,id: 'base' };
  assert.equal(percentagePreview(s.report,target,base,{ ...request,percent: 10,rounding: 'ceil' })[0].changes.nominal,7);
  const protectedSet = { ...target,pools: [pool] };
  const protectedPreview = percentagePreview(s.report,protectedSet,undefined,request);
  assert.equal(protectedPreview.filter(r => r.skipped).length,2);
  assert.equal(s.report.types.slice(0,2).reduce((sum,t) => sum+effectiveValues(t,applyPercentage(protectedSet,protectedPreview)).nominal!,0),1);
  assert.throws(() => percentagePreview(s.report,target,target,request),/inny set/);
  assert.throws(() => percentagePreview(s.report,target,undefined,{ ...request,percent: -101 }),/Procent/);
});

test('lowering nominal cannot silently violate min; rounding tiny counts remains visible', () => {
  const s = snapshot(), target = setFor(s), ids = s.report.types.map(t => t.id);
  const rows = percentagePreview(s.report,target,undefined,{ ids,percent: -90,rounding: 'floor',scaleMin: false });
  assert.match(rows[0].skipped,/Min/);
  assert.equal(rows[2].changes.nominal,0);
});

test('shared profile export and spatial preview use base filters/flags and retain each lifecycle and unknown XML', () => {
  const s = snapshot(), set = { ...setFor(s),pools: [pool] };
  const green = s.report.types.find(t => t.name === 'Rifle_Green')!;
  assert.deepEqual(spawnProfile(green,s.report,set).usage,['Military']);
  const files = materialize(s,set), xml = files.get('db/types.xml')!.toString();
  const reread = analyzeFiles(files), outputGreen = reread.report.types.find(t => t.name === green.name)!;
  assert.deepEqual({ ...outputGreen.flags },{ deloot: '1',count_in_map: '1' });
  assert.deepEqual(outputGreen.category,['weapons']); assert.deepEqual(outputGreen.usage,['Military']);
  assert.equal(outputGreen.values.lifetime,200); assert.equal(outputGreen.values.restock,20);
  assert.ok(xml.includes('<unknown keep="green"/>')); assert.ok(xml.includes('<!-- keep -->'));
  assert.deepEqual(materialize(s,set),files);
  // Compare by public analyzer contract rather than duplicating matching rules.
  const group = { id: 'group',name: 'House',pos: [0,0,0] as [number,number,number],origin: { path: 'mapgrouppos.xml',line: 1 },prototype: 'missing' as const };
  s.report.groups = [group]; reread.report.groups = [group];
  const mapResult = new SpatialAnalyzer(s).analyze(green.id,set).matches;
  assert.equal(mapResult.length,1); assert.match(mapResult[0].reasons[0],/deloot/);
  assert.deepEqual(mapResult,new SpatialAnalyzer(reread).analyze(outputGreen.id).matches);
  assert.throws(() => materialize(s,{ ...set,pools: [{ ...pool,spawnBase: 'Deleted' }] }),/baza spawnu/);
  const duplicate = analyzeFiles(new Map([['db/types.xml',Buffer.from(xml.replace('</types>','<type name="Rifle"><nominal>1</nominal></type></types>'))]]));
  assert.throws(() => materialize(duplicate,{ ...set,snapshot: duplicate.report.snapshot }),/jednej aktywnej|baza spawnu/);
});

test('global suffixes persist with no matches and affect future classes and all pool allocations', async () => {
  const s = snapshot(), state = { ...initialState(s),excludedSuffixes: ['_White'],sets: [setFor(s)] };
  const normalized = reconcileFamilies(state,s.report);
  const dir = await mkdtemp(path.join(os.tmpdir(),'atlas-scenarios-'));
  try {
    await saveProject(dir,s,normalized);
    assert.deepEqual((await openProject(dir)).state.excludedSuffixes,['_White']);
  } finally { await rm(dir,{ recursive: true,force: true }); }
  const future = { ...s.report.types[0],name: 'Rifle_White' };
  assert.equal(effectiveValues(future,normalized.sets[0]).nominal,0);
  const allocation = poolAllocations({ ...pool,members: [...pool.members,'Rifle_White'] },['_white']);
  assert.equal(allocation.Rifle_White.nominal,0);
  assert.equal(Object.values(allocation).reduce((sum,v) => sum+v.nominal,0),1);
  assert.throws(() => poolAllocations({ ...pool,members: ['Rifle_White'] },['_White']),/budżet/);
  assert.throws(() => poolAllocations({ ...pool,members: ['Rifle','Rifle_White','Rifle_White'] },['_White']),/budżet/);
});
