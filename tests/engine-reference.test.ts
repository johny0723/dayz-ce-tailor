import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSpawnAnalysis,parseEngineMapGroups,spawnAnalysisColumns,assessSpawnProbe } from '../src/core/engine-reference';
const header = spawnAnalysisColumns.join(',');
const sample = 'Wrench,37,38,0.12,1,1,1,1,2,2,3,3,-1,0';
test('engine CSV keeps signed deficits, physical range and raw group/slot/point counters separate',()=>{
  const [row] = parseSpawnAnalysis('\uFEFF'+header+'\r\n'+sample+'\r\n');
  assert.equal(row.Missing,-1);assert.equal(row.Range,.12);assert.equal(row.Nominal,37);assert.equal(row.Group,1);assert.equal(row.Slot,2);assert.equal(row.Point,3);
  const reverse=header.split(',').reverse().join(',')+'\n'+sample.split(',').reverse().join(',');
  assert.deepEqual(parseSpawnAnalysis(reverse),[row]);
});
test('engine map CSV distinguishes section and container rows, including native short section rows',()=>{
  const header='Type,Group,Pos,UsageFlags,ValueFlags,Container,GroupCount,ContainerCount,PointCount,Points,Proxies,Slots,Loot,Occupied';
  const csv=header+'\nStatic,,,,,,1,1,3,3,0,2,0,\n,House,201.4 11868.1,2147483681,3,,1,1,3,3,0,2,0,0\n,,,,,lootFloor,,,3,3,0,2,0,0\nDynamic,,,,,,0,,,,,\n';
  assert.deepEqual(parseEngineMapGroups(csv),[{kind:'Static',name:'House',position:[201.4,11868.1],usageMask:2147483681,valueMask:3,containers:1,points:3,slots:2}]);
  for(const broken of [csv.replace('Static,','Unknown,'),csv.replace('2147483681','4294967296'),csv.replace('2147483681','NaN'),csv.replace('201.4 11868.1','201.4'),header])assert.throws(()=>parseEngineMapGroups(broken));
});
test('malformed or ambiguous engine references cannot silently become zero measurements',()=>{
  for(const text of [header,header+'\n'+sample+'\n'+sample.toLowerCase(),header+'\n'+sample.replace(',0.12,',',NaN,'),header+'\n'+sample.replace(',0.12,',',,'),header+'\n'+sample.replace(',3,3,',',3.5,3,'),header.replace('Group,','Unknown,')+'\n'+sample])assert.throws(()=>parseSpawnAnalysis(text));
});
const binding={probeId:'00000000-0000-4000-8000-000000000001',controlClass:'Wrench',worldName:'chernarusplus'};
const run={ProbeId:binding.probeId,EngineVersion:'1.30.164484.93',WorldName:'chernarusplus',Attempt:1,GameTimeMs:1000,SpawnAnalyzeStarted:1,CsvCopied:1};
test('native probe binds identity, terrain and attempt; a failed native request never becomes a passing cached CSV',()=>{
  assert.equal(assessSpawnProbe(binding,run,header+'\n'+sample,1).passed,true);
  assert.equal(assessSpawnProbe(binding,{...run,SpawnAnalyzeStarted:0},header+'\n'+sample,1).passed,false);
  assert.equal(assessSpawnProbe(binding,{...run,CsvCopied:0},undefined,1).passed,false);
  assert.equal(assessSpawnProbe(binding,run,header+'\n'+sample.replace(',1,1,1,1,2,2,3,3,',',0,0,0,0,0,0,0,0,'),1).passed,false);
});
test('stale identifiers, wrong terrain and truthy string flags cannot certify an engine reference',()=>{
  for(const record of [{...run,ProbeId:'different'},{...run,WorldName:'enoch'},{...run,Attempt:2},{...run,SpawnAnalyzeStarted:'false'},{...run,GameTimeMs:-1}])assert.throws(()=>assessSpawnProbe(binding,record,header+'\n'+sample,1));
});
