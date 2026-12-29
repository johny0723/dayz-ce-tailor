import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeFiles } from '../src/core/importer';
import { rotate,SpatialAnalyzer } from '../src/core/spatial';
import { readFileSync } from 'node:fs';
const near = (a: number[],b: number[]) => a.forEach((value,i) => assert.ok(Math.abs(value-b[i])<1e-8));
test('DayZ Diag 1.30 measured ModelToWorld basis regression stays within 1 cm',()=>{
  const reference=JSON.parse(readFileSync('tests/fixtures/diag/dayz-1.30-transform.json','utf8').replace(/^\uFEFF/,''));
  assert.equal(reference.samples.length,16);
  for (const sample of reference.samples) {
    const orientation=sample.Orientation;
    const predicted=rotate(sample.LocalPoint,[orientation[2],orientation[1],orientation[0]]).map((value,i)=>value+sample.ObjectPosition[i]);
    assert.ok(Math.hypot(...predicted.map((value,i)=>value-sample.WorldPoint[i]))<=reference.toleranceMeters);
  }
});
function mission(proxy = '') {
  return analyzeFiles(new Map([
    ['db/events.xml',Buffer.from('<events><event name="Loot"><nominal>0</nominal><active>1</active></event></events>')],
    ['db/types.xml',Buffer.from('<types><type name="Item"><nominal>1</nominal><min>0</min><category name="tools"/><category name="clothes"/></type><type name="Other"><nominal>1</nominal><category name="food"/></type></types>')],
    ['mapgrouppos.xml',Buffer.from('<map><group name="House" pos="100 10 200" rpy="0 0 90"/><group name="Missing" pos="300 0 400" rpy="0 0 0"/></map>')],
    ['mapgroupproto.xml',Buffer.from(`<prototype><group name="House" lootmax="3"><container name="a" lootmax="3"><category name="tools"/><category name="clothes"/><point pos="1 0 0"/><point pos="2 0 0"/></container><container name="b" lootmax="3"><category name="tools"/><point pos="0 0 1"/><point pos="0 0 2"/></container>${proxy}</group></prototype>`)],
  ]));
}
test('RPY contract transforms basis and translated points without claiming verified model origin', () => {
  near(rotate([0,0,1],[0,0,90]),[1,0,0]); near(rotate([1,0,0],[90,0,0]),[0,-1,0]); near(rotate([0,0,1],[0,90,0]),[0,1,0]);
  const snapshot = mission(); const analyzer = new SpatialAnalyzer(snapshot);
  const result = analyzer.points(snapshot.report.groups[0].id);
  near(result.points[0].pos,[100,10,199]); assert.equal(result.points[0].accuracy,'unverified-model-origin'); assert.equal(result.points.length,4);
});
test('multiple matching categories do not multiply containers or bypass shared group capacity', () => {
  const snapshot = mission(); const analyzer = new SpatialAnalyzer(snapshot);
  const result = analyzer.analyze(snapshot.report.types[0].id);
  assert.equal(result.matches[0].status,'allowed'); assert.equal(result.matches[0].points,4); assert.equal(result.matches[0].capacity,3);
  assert.equal(result.matches[1].status,'unresolved'); assert.equal(result.metrics.find(m => m.id === 'resolved-share')?.numerator,1);
  assert.equal(analyzer.analyze(snapshot.report.types[1].id).matches[0].status,'rejected');
});
test('proxy cycles are bounded and named as unresolved, not silently counted', () => {
  const snapshot = mission('<proxy name="House" pos="0 0 0" rpy="0 0 0"/>'); const analyzer = new SpatialAnalyzer(snapshot);
  assert.ok(analyzer.points(snapshot.report.groups[0].id).problems.some(p => p.includes('Cykl')));
  assert.equal(analyzer.analyze(snapshot.report.types[0].id).matches[0].status,'unresolved');
});
test('spatial index includes boundaries and excludes distant or invalid ranges', () => {
  const snapshot = mission(); const analyzer = new SpatialAnalyzer(snapshot);
  assert.deepEqual(analyzer.index.query(100,200,0,0).map(g => g.name),['House']);
  assert.equal(analyzer.index.query(-100,-100,10,10).length,0);
  assert.throws(() => analyzer.index.query(0,0,-1,20));
});
test('dirt groups retain their own origin and enter spatial analysis without a matching map object',()=>{
  const source=mission();
  source.files.set('mapgroupdirt.xml',Buffer.from('<map><group name="House" pos="800 20 900" rpy="0 0 0"/></map>'));
  const snapshot=analyzeFiles(source.files),dirt=snapshot.report.groups.find(group=>group.kind==='dirt')!;
  assert.equal(dirt.origin.path,'mapgroupdirt.xml');assert.equal(dirt.prototype,'known');
  const analyzer=new SpatialAnalyzer(snapshot);
  near(analyzer.points(dirt.id).points[0].pos,[801,20,900]);
  assert.equal(analyzer.index.query(800,900,0,0)[0].id,dirt.id);
  assert.equal(analyzer.analyze(snapshot.report.types[0].id).matches.find(match=>match.groupId===dirt.id)?.status,'allowed');
});
test('24 measured native group masks drive the raster/prototype filter regression',()=>{
  const reference=JSON.parse(readFileSync('tests/fixtures/diag/dayz-1.30-group-flags.json','utf8'));
  assert.equal(reference.passed,true);assert.equal(reference.records.length,24);
  const names=(kind:'usage'|'value',list:string[])=>list.map(name=>`<${kind} name="${name}"/>`).join('');
  const records=reference.records as {prototype:string;prototypeFlags:{usage?:string[];value?:string[]};engine:{usage:number;value:number}}[];
  const types:{name:string;kind:'usage'|'value';flag:string;mask:number}[]=(['usage','value'] as const).flatMap(kind=>reference[kind+'Names'].map((name:string,index:number)=>({name:kind+'_'+index,kind,flag:name,mask:2**index})));
  const raster=Buffer.alloc(24+4*4+4);[2,2,1000,1000,32].forEach((value,i)=>raster.writeUInt32LE(value,i*4));
  for(let i=0;i<4;i++)raster.writeUInt32LE(reference.raster.usageMask,20+i*4);raster.writeUInt32LE(8,36);raster.fill(reference.raster.valueMask,40);
  const snapshot=analyzeFiles(new Map([
    ['db/events.xml',Buffer.from('<events><event name="Loot"><nominal>0</nominal><active>1</active></event></events>')],
    ['db/types.xml',Buffer.from('<types>'+types.map(type=>`<type name="${type.name}"><nominal>1</nominal><category name="tools"/>${names(type.kind,[type.flag])}</type>`).join('')+'</types>')],
    ['cfglimitsdefinition.xml',Buffer.from('<lists><usageflags>'+names('usage',reference.usageNames)+'</usageflags><valueflags>'+names('value',reference.valueNames)+'</valueflags></lists>')],
    ['mapgrouppos.xml',Buffer.from('<map>'+records.map(record=>`<group name="${record.prototype}" pos="100 0 200" rpy="0 0 0"/>`).join('')+'</map>')],
    ['mapgroupproto.xml',Buffer.from('<prototype>'+records.map(record=>`<group name="${record.prototype}" lootmax="2">${names('usage',record.prototypeFlags.usage??[])}${names('value',record.prototypeFlags.value??[])}<container name="loot" lootmax="2"><category name="tools"/><point pos="0 0 0"/><point pos="1 0 0"/><point pos="0 0 1"/></container></group>`).join('')+'</prototype>')],
    ['areaflags.map',raster],
  ]));
  const analyzer=new SpatialAnalyzer(snapshot);
  for(const type of types){
    const result=analyzer.analyze(snapshot.report.types.find(candidate=>candidate.name===type.name)!.id);
    result.matches.forEach((match,index)=>assert.equal(match.status,(records[index].engine[type.kind]&type.mask)!==0?'allowed':'rejected',records[index].prototype+' '+type.flag));
  }
});
test('unknown raster bits, missing aliases, outside coordinates and dispatch remain unresolved',()=>{
  const files=mission().files;
  files.set('db/types.xml',Buffer.from('<types><type name="Item"><nominal>1</nominal><category name="tools"/><usage name="Military"/></type></types>'));
  files.set('cfglimitsdefinition.xml',Buffer.from('<lists><usageflags><usage name="Military"/></usageflags><valueflags><value name="Tier1"/></valueflags></lists>'));
  const area=Buffer.alloc(24+16+4);[2,2,1000,1000,32].forEach((value,i)=>area.writeUInt32LE(value,4*i));area.writeUInt32LE(8,36);for(let i=0;i<4;i++)area.writeUInt32LE(1,20+i*4);files.set('areaflags.map',area);
  const status=()=>{const snapshot=analyzeFiles(files);return new SpatialAnalyzer(snapshot).analyze(snapshot.report.types[0].id).matches[0].status;};
  assert.equal(status(),'allowed');
  for(let i=0;i<4;i++)area.writeUInt32LE(0x80000001,20+i*4);assert.equal(status(),'unresolved');
  for(let i=0;i<4;i++)area.writeUInt32LE(1,20+i*4);
  const original=files.get('db/types.xml')!;files.set('db/types.xml',Buffer.from(original.toString().replace('name="Military"','user="Missing"')));assert.equal(status(),'unresolved');files.set('db/types.xml',original);
  files.set('mapgrouppos.xml',Buffer.from('<map><group name="House" pos="1000 0 200" rpy="0 0 0"/></map>'));assert.equal(status(),'unresolved');
  files.set('mapgrouppos.xml',Buffer.from('<map><group name="House" pos="100 0 200" rpy="0 0 0"/></map>'));
  files.set('mapgroupproto.xml',Buffer.from(files.get('mapgroupproto.xml')!.toString().replace('</group>','<dispatch name="UnknownDispatch"/></group>')));assert.equal(status(),'unresolved');
});
test('duplicate class definitions cannot silently become an effective spawn filter',()=>{
  const files=mission().files;
  files.set('db/types.xml',Buffer.from('<types><type name="Item"><nominal>1</nominal><category name="tools"/></type><type name="item"><nominal>1</nominal><category name="food"/></type></types>'));
  const snapshot=analyzeFiles(files);
  assert.ok(new SpatialAnalyzer(snapshot).analyze(snapshot.report.types[0].id).matches.every(match=>match.status==='unresolved'));
});

test('container usage aliases remain unresolved outside the native literal-flag contract',()=>{
  const files=mission().files;
  files.set('db/types.xml',Buffer.from('<types><type name="Item"><nominal>1</nominal><category name="tools"/><usage name="Military"/></type></types>'));
  files.set('mapgroupproto.xml',Buffer.from('<prototype><group name="House" lootmax="2"><usage name="Military"/><container name="loot" lootmax="2"><usage user="Unverified"/><category name="tools"/><point pos="0 0 0"/></container></group></prototype>'));
  const snapshot=analyzeFiles(files);
  assert.equal(new SpatialAnalyzer(snapshot).analyze(snapshot.report.types[0].id).matches[0].status,'unresolved');
});
