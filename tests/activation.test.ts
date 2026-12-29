import {test} from 'node:test';
import assert from 'node:assert/strict';
import {analyzeFiles} from '../src/core/importer';
import {SpatialAnalyzer} from '../src/core/spatial';
import {readFileSync} from 'node:fs';
function mission(events?:string,extra?:string){
  const files=new Map([
    ['db/types.xml',Buffer.from('<types><type name="Item"><nominal>1</nominal><category name="tools"/></type></types>')],
    ['mapgrouppos.xml',Buffer.from('<map><group name="House" pos="100 0 200" rpy="0 0 0"/></map>')],
    ['mapgroupproto.xml',Buffer.from('<prototype><group name="House" lootmax="2"><container name="loot" lootmax="2"><category name="tools"/><point pos="0 0 0"/></container></group></prototype>')],
  ]);
  if(events!==undefined)files.set('db/events.xml',Buffer.from(events));
  if(extra){files.set('cfgeconomycore.xml',Buffer.from('<economycore><ce folder="extra"><file name="events.xml" type="events"/></ce></economycore>'));files.set('extra/events.xml',Buffer.from(extra));}
  return analyzeFiles(files);
}
const loot=(active:string)=>`<events><event name="Loot"><nominal>0</nominal><min>0</min><max>0</max><active>${active}</active></event></events>`;
test('system Loot active=1 remains active with nominal=0',()=>{
  const snapshot=mission(loot('1'));
  assert.equal(snapshot.report.lootSpawner?.state,'active');
  assert.equal(new SpatialAnalyzer(snapshot).analyze(snapshot.report.types[0].id).matches[0].status,'allowed');
  assert.ok(!snapshot.report.problems.some(problem=>problem.code==='LOOT_SPAWNER_DISABLED'));
});
test('explicit empty or disabled Loot blocks ordinary spawn eligibility and explains the source',()=>{
  for(const [events,state] of [['<events/>','missing'],[loot('0'),'inactive']] as const){
    const snapshot=mission(events);
    assert.equal(snapshot.report.lootSpawner?.state,state);
    assert.ok(snapshot.report.problems.some(problem=>problem.code==='LOOT_SPAWNER_DISABLED'&&problem.path==='db/events.xml'));
    const match=new SpatialAnalyzer(snapshot).analyze(snapshot.report.types[0].id).matches[0];
    assert.equal(match.status,'rejected');assert.ok(match.reasons.some(reason=>reason.includes('Loot')));
  }
});
test('missing terrain events and duplicate Loot definitions remain unresolved rather than guessed',()=>{
  assert.equal(mission().report.lootSpawner?.state,'unknown');
  const snapshot=mission(loot('1'),loot('0'));
  assert.equal(snapshot.report.lootSpawner?.state,'ambiguous');
  assert.equal(new SpatialAnalyzer(snapshot).analyze(snapshot.report.types[0].id).matches[0].status,'unresolved');
});
test('paired DayZ Diag measurements agree with activation decisions while only db/events.xml changes',()=>{
  const fixture=JSON.parse(readFileSync('tests/fixtures/diag/dayz-1.30-loot-activation.json','utf8'));
  assert.deepEqual(fixture.changedDataFiles,['db/events.xml']);assert.equal(fixture.records.length,2);
  for(const record of fixture.records){
    assert.equal(record.spawnAnalyzeStarted,true);assert.equal(record.csvCopied,true);
    const snapshot=mission(loot(record.state==='active'?'1':'0'));
    const match=new SpatialAnalyzer(snapshot).analyze(snapshot.report.types[0].id).matches[0];
    assert.equal(match.status,record.control.Group>0?'allowed':'rejected');
  }
});
test('default events supplied by a terrain package resolve activation; a local document replaces that fallback',()=>{
  const files=mission().files,prefix='.__ce_atlas_packages__/activation-terrain/';
  files.set(prefix+'atlas-package.json',Buffer.from(JSON.stringify({format:1,id:'activation-terrain',kind:'terrain',name:'Test terrain',revision:'r1',gameVersion:'1.30',terrain:'chernarusplus',source:'test',license:'CC0',entries:[{path:'db/events.xml',logicalPath:'db/events.xml'}]})));
  files.set(prefix+'db/events.xml',Buffer.from(loot('1')));
  assert.equal(analyzeFiles(files).report.lootSpawner?.state,'active');
  files.set('db/events.xml',Buffer.from('<events/>'));
  assert.equal(analyzeFiles(files).report.lootSpawner?.state,'missing');
});
test('malformed or unsupported activation is not treated as a confirmed disabled spawner; deloot remains a separate context',()=>{
  const malformed=mission('<wrong/>');assert.equal(malformed.report.lootSpawner?.state,'unknown');assert.ok(malformed.report.problems.some(problem=>problem.code==='ROOT_INVALID'));
  assert.equal(mission(loot('true')).report.lootSpawner?.state,'unknown');
  assert.equal(mission('<events><event name="Loot"><active>1</active><active>0</active></event></events>').report.lootSpawner?.state,'unknown');
  const files=mission('<events/>').files;files.set('db/types.xml',Buffer.from('<types><type name="Item"><nominal>1</nominal><flags deloot="1"/><category name="tools"/></type></types>'));
  const snapshot=analyzeFiles(files);assert.equal(new SpatialAnalyzer(snapshot).analyze(snapshot.report.types[0].id).matches[0].status,'unresolved');
});
