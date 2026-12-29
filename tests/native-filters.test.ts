import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {analyzeFiles} from '../src/core/importer';
import {SpatialAnalyzer} from '../src/core/spatial';
import {assessSpawnProbe,parseSpawnAnalysis} from '../src/core/engine-reference';
test('native controlled SpawnAnalyze filters agree for 22 unique classes; duplicate definitions stay unresolved',()=>{
  const ref=JSON.parse(readFileSync('tests/fixtures/diag/dayz-1.30-spawn-filters.json','utf8'));
  assert.equal(ref.controlsPassed,true);assert.equal(ref.stableObservation,true);assert.equal(ref.spareCapacity,true);
  assert.equal(ref.records.length,24);assert.equal(ref.worldObservation.before,19);assert.equal(ref.worldObservation.after,19);
  assert.equal(assessSpawnProbe({probeId:ref.probeId,controlClass:'Crowbar',worldName:ref.worldName},ref.measurement,ref.csv,ref.attempt).passed,true);
  const flags=(entry:Record<string,string[]>)=>Object.entries(entry).flatMap(([kind,names])=>names.map(name=>`<${kind} name="${name}"/>`)).join('');
  const type=(r:any)=>`<type name="${r.className}"><nominal>1</nominal>${flags(r.item)}</type>`;
  const raster=Buffer.alloc(44);[2,2,1000,1000,32].forEach((value,i)=>raster.writeUInt32LE(value,4*i));
  for(let i=0;i<4;i++)raster.writeUInt32LE(ref.raster.usageMask,20+4*i);raster.writeUInt32LE(8,36);raster.fill(ref.raster.valueMask,40);
  const records=ref.records as any[];
  const snapshot=analyzeFiles(new Map([
    ['db/events.xml',Buffer.from('<events><event name="Loot"><active>1</active><nominal>0</nominal></event></events>')],
    ['db/types.xml',Buffer.from('<types>'+records.map(type).join('')+records.filter(r=>r.ambiguousDefinition).map(type).join('')+'</types>')],
    ['cfglimitsdefinition.xml',Buffer.from('<lists><usageflags>'+flags({usage:ref.usageNames})+'</usageflags><valueflags>'+flags({value:ref.valueNames})+'</valueflags></lists>')],
    ['mapgrouppos.xml',Buffer.from('<map>'+records.map((_,i)=>`<group name="Case${i}" pos="100 0 200" rpy="0 0 0"/>`).join('')+'</map>')],
    ['mapgroupproto.xml',Buffer.from('<prototype>'+records.map((r,i)=>`<group name="Case${i}" lootmax="2">${flags(r.group)}<container name="loot" lootmax="2">${flags(r.container)}<point pos="0 0 0"/><point pos="1 0 0"/><point pos="0 0 1"/></container></group>`).join('')+'</prototype>')],
    ['areaflags.map',raster],
  ]));
  const rows=parseSpawnAnalysis(ref.csv),analyzer=new SpatialAnalyzer(snapshot);
  records.forEach((record,i)=>{
    const row=rows.find(row=>row.Class.toLowerCase()===record.className.toLowerCase())!;
    const result=analyzer.analyze(snapshot.report.types.find(type=>type.name===record.className)!.id).matches[i];
    assert.equal(result.status,record.ambiguousDefinition?'unresolved':row.Group>0?'allowed':'rejected',record.id);
    if(!record.ambiguousDefinition){assert.equal(result.points,row.Point,record.id);assert.equal(result.capacity,row.Slot,record.id);}
  });
});
