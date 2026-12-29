import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeFiles } from '../src/core/importer';
import { materialize,effectiveValues } from '../src/core/sets';
import { poolAllocations,reconcileFamilies } from '../src/core/policies';
import { initialState } from '../src/core/project';
import type { EconomySet, VariantPool } from '../src/core/model';
const pool: VariantPool = { id: 'p',name: 'Rzadki przedmiot',familyId: 'f',members: ['Item_Black','Item_Green','Item_Red'],autoInclude: false,policy: 'split',cycleId: 'cycle-1',nominal: 1,min: 0 };
const fixture = () => analyzeFiles(new Map([['db/types.xml',Buffer.from('<types>'+pool.members.map((name,i) => `<type name="${name}"><nominal>${i===0?1:0}</nominal><min>0</min><lifetime>7200</lifetime><restock>400</restock><flags count_in_map="1"/><unknown x="keep"/></type>`).join('')+'</types>')]]));
test('all pool policies preserve nominal=1 across three variants without touching lifecycle flags or XML', () => {
  const snapshot = fixture();
  for (const policy of ['split','random-split','fixed','rotation'] as const) {
    const set: EconomySet = { id: 's',name: 'My set',snapshot: snapshot.report.snapshot,rules: [],pools: [{ ...pool,policy,selected: 'Item_Red' }] };
    const values = snapshot.report.types.map(type => effectiveValues(type,set));
    assert.equal(values.reduce((sum,value) => sum + value.nominal!,0),1); assert.ok(values.every(value => value.lifetime===7200 && value.restock===400));
    const bytes = materialize(snapshot,set).get('db/types.xml')!;
    assert.deepEqual(materialize(snapshot,set).get('db/types.xml'),bytes);
    assert.equal((bytes.toString().match(/<unknown x="keep"\/>/g) ?? []).length,3);
    assert.equal((bytes.toString().match(/count_in_map="1"/g) ?? []).length,3);
    assert.deepEqual(materialize(snapshot,{ ...set,name: 'Renamed' }).get('db/types.xml'),bytes);
  }
});
test('split preserves min <= nominal and exact budgets across rounding boundaries', () => {
  for (let nominal=0;nominal<20;nominal++) for (let min=0;min<=nominal;min++) {
    const allocations = Object.values(poolAllocations({ ...pool,nominal,min }));
    assert.equal(allocations.reduce((sum,v) => sum+v.nominal,0),nominal); assert.equal(allocations.reduce((sum,v) => sum+v.min,0),min); assert.ok(allocations.every(v => v.min<=v.nominal));
  }
});
test('pool overlaps and scalar budget rules surface conflicts instead of silently multiplying counts', () => {
  const snapshot = fixture(),type = snapshot.report.types[0];
  const set: EconomySet = { id: 's',name: 's',snapshot: snapshot.report.snapshot,rules: [],pools: [pool,{ ...pool,id: 'second' }] };
  assert.throws(() => materialize(snapshot,set),/kilku pul/);
  assert.throws(() => materialize(snapshot,{ ...set,pools: [pool],rules: [{ id: 'r',priority: 10,selector: { ids: [type.id] },changes: { nominal: 2 } }] }),/koliduje/);
});
test('new variants are detected separately from activation and manual exclusions survive catalog refresh', () => {
  const snapshot = fixture(),state = initialState(snapshot);
  state.families = [{ id: 'f',name: 'Items',members: ['Item_Black'],excluded: ['Item_Red'],evidence: 'name',matchKey: 'name:Item',discoverNew: true }];
  state.sets = [{ id: 's',name: 's',snapshot: snapshot.report.snapshot,rules: [],pools: [{ ...pool,members: ['Item_Black'] }] }];
  const refreshed = reconcileFamilies(state,snapshot.report);
  assert.deepEqual(refreshed.families![0].members,['Item_Black','Item_Green']);
  assert.deepEqual(refreshed.sets[0].pools![0].members,['Item_Black']);
  state.sets[0].pools![0].autoInclude = true;
  assert.deepEqual(reconcileFamilies(state,snapshot.report).sets[0].pools![0].members,['Item_Black','Item_Green']);
});
test('recognized cargo/attachment/dispatch substitutions preserve chances, comments and unknown resources', () => {
  const equipment = '<spawnabletypes><!-- keep --><type name="Weapon"><attachments chance="0.25"><item name="Old" chance="0.75"/></attachments><cargo chance="0.1"><item name="Old" chance="0.5"/></cargo><unknown name="Old"/></type></spawnabletypes>';
  const snapshot = analyzeFiles(new Map([
    ['db/types.xml',Buffer.from('<types><type name="Old"><nominal>1</nominal></type><type name="New"><nominal>0</nominal></type></types>')],
    ['cfgspawnabletypes.xml',Buffer.from(equipment)],['mapgroupproto.xml',Buffer.from('<prototype><group name="House"><dispatch><proxy type="Old" pos="0 0 0" rpy="0 0 0"/></dispatch></group></prototype>')],
    ['mod.json',Buffer.from('{"name":"Old"}')],
  ]));
  const set: EconomySet = { id: 's',name: 's',snapshot: snapshot.report.snapshot,rules: [],substitutions: [{ id: 'r',from: 'Old',to: 'New',routes: ['attachments','dispatch'] }] };
  const files = materialize(snapshot,set);
  assert.equal(files.get('cfgspawnabletypes.xml')!.toString(),equipment.replace('<item name="Old" chance="0.75"/>','<item name="New" chance="0.75"/>'));
  assert.ok(files.get('mapgroupproto.xml')!.toString().includes('proxy type="New"'));
  assert.deepEqual(files.get('mod.json'),snapshot.files.get('mod.json')); assert.deepEqual(files.get('db/types.xml'),snapshot.files.get('db/types.xml'));
});

test('proporcjonalne losowanie zachowuje oba budżety i jest powtarzalne dla jednego cyklu',()=>{
  const draw:VariantPool={...pool,policy:'random-split',weightedDraw:true};
  const fingerprints=new Set<string>();
  for(let n=0;n<65;n++){
    const cycle={...draw,nominal:27,min:13,cycleId:'test-'+n};
    const values=poolAllocations(cycle);
    assert.deepEqual(poolAllocations(cycle),values);
    const rows=Object.values(values);
    assert.ok(rows.every(v=>Number.isSafeInteger(v.nominal)&&v.min>=0&&v.min<=v.nominal));
    assert.equal(rows.reduce((a,b)=>a+b.nominal,0),27);
    assert.equal(rows.reduce((a,b)=>a+b.min,0),13);
    fingerprints.add(JSON.stringify(draw.members.map(name=>values[name])));
  }
  assert.ok(fingerprints.size>1);
});

test('stały podział uwzględnia indywidualny budżet i sprawdza jego granice',()=>{
  const [a,b,c]=pool.members;
  const custom:VariantPool={...pool,policy:'split',nominal:17,min:9,individual:[{name:a,nominal:5,min:3}]};
  const values=poolAllocations(custom);
  assert.deepEqual(values[a],{nominal:5,min:3});
  assert.deepEqual(values[b],{nominal:6,min:3});
  assert.deepEqual(values[c],{nominal:6,min:3});
  assert.throws(()=>poolAllocations({...custom,nominal:4,min:2}));
  assert.throws(()=>poolAllocations({...custom,min:2}));
  const masked=poolAllocations(custom,[c]);
  assert.deepEqual(masked[c],{nominal:0,min:0});
  assert.deepEqual(masked[b],{nominal:12,min:6});
  assert.deepEqual(masked[a],values[a]);
});