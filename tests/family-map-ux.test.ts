import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acceptFamilies,pendingFamilies,filterProposals,defaultExclusions } from '../src/core/family-review';
import { satelliteLayout,terrainPlaces } from '../src/core/terrain-map';
import { buildingLabel,gameGrid,nearestPlace } from '../src/ui/map-navigation';
import type { FamilySuggestion } from '../src/core/policies';
import type { VariantFamily } from '../src/core/model';
const proposals: FamilySuggestion[] = Array.from({ length: 350 },(_,i) => ({ key: 'name:Item'+i,name: 'Item'+i,members: [`Item${i}_Black`,`Item${i}_Green`],evidence: 'name',confirmed: false }));
test('one batch accepts 350 proposals, is repeatable and retains manual exclusions', () => {
  const manual: VariantFamily = { id: 'manual',name: 'Own family',members: ['Item0_Black'],excluded: ['Item0_Green'],evidence: 'manual',discoverNew: false };
  const pending = pendingFamilies(proposals,[manual]); assert.equal(pending.length,349);
  const result = acceptFamilies([manual],pending); assert.equal(result.length,350); assert.strictEqual(result[0],manual);
  assert.deepEqual(result[0].excluded,['Item0_Green']); assert.deepEqual(acceptFamilies(result,proposals),result);
});
test('three omitted proposals remain pending, while all other pages are accepted', () => {
  const omitted = new Set([proposals[0].key,proposals[100].key,proposals[349].key]);
  const accepted = acceptFamilies([],proposals.filter(g => !omitted.has(g.key)));
  assert.equal(accepted.length,347); assert.deepEqual(new Set(pendingFamilies(proposals,accepted).map(g => g.key)),omitted);
});
test('competing catalog/name suggestions do not assign a class to two new families', () => {
  const result = acceptFamilies([],[proposals[0],{ ...proposals[0],key: 'catalog:item0',evidence: 'catalog' }]);
  assert.equal(result.length,1); assert.equal(result[0].evidence,'catalog');
});
const material = 'class TexGen3 { uvSource="worldPos"; class uvTransform { aside[]={0.001953125,0,0}; up[]={0,0,0.001953125}; dir[]={0,-0.001953125,0}; pos[]={0.03125,30.03125,0}; }; };';
test('native satellite UV calibration crops 16m borders instead of stretching overlapping tiles', () => {
  const names = Array.from({ length: 1024 },(_,i) => `s_${String(Math.floor(i/32)).padStart(3,'0')}_${String(i%32).padStart(3,'0')}_lco.paa`);
  const layout = satelliteLayout(names,15360,15360,material);
  assert.equal(layout.columns,32); assert.equal(layout.rows,32); assert.equal(layout.tileWorldSpan,512); assert.equal(layout.overlapX,16); assert.equal(layout.overlapZ,16);
  assert.throws(() => satelliteLayout(names.slice(1),15360,15360,material),/niekompletna/);
  assert.throws(() => satelliteLayout(names,16000,15360,material),/nie są zgodne/);
});
test('terrain place names use game positions and support both original and readable names', () => {
  const places = terrainPlaces('class Names { class Settlement_Chernogorsk { name="Черногорск"; position[]={6778.6191,2321.7739}; type="Capital"; }; class Broken { name="bad"; }; };');
  assert.equal(places.length,1); assert.equal(places[0].name,'Chernogorsk');
  assert.equal(nearestPlace(6800,2300,places)?.localName,'Черногорск'); assert.equal(nearestPlace(0,0,places),undefined);
  assert.equal(gameGrid(6778.6191,2321.7739),'067 / 023'); assert.equal(buildingLabel('Land_Mil_Barracks5'),'Koszary');
});

test('family exclusion matches fragments of any member, ignores case and preserves budgets by skipping whole groups',()=>{
  const names=['ZmbM_NBC','ZmbF_CitizenANormal','CivilianSedan','OffroadHatchback','Hatchback_02','Truck_01_Covered','Motorbike_02','CivSedanDoors_BackLeft','HatchbackTrunk','Sedan_02_Hood','Truck_01_Wheel','Motorbike_02_ShieldLeft','CarBattery','Animal_BosTaurus','CargoPants','Rifle','DarkMotoHelmet'];
  const candidates=names.map(name=>({ ...proposals[0],key:name,name,members:[name+'_Red',name+'_Blue'] }));
  assert.deepEqual(filterProposals(candidates,defaultExclusions).map(g=>g.name),names.slice(14));
  assert.equal(filterProposals(candidates,' , ;  ').length,candidates.length);
  assert.deepEqual(filterProposals(candidates,'zMbM, TRUNK;\nhood  Rifle_Blue').map(g=>g.name),names.filter((_,idx)=>![0,8,9,15].includes(idx)));
  assert.equal(candidates[15].members.length,2);
});

test('wildcards match singular and plural doors, and the underscore in ZmbF_ is literal',()=>{
  const names=['Sedan_02_Door_1_1','CivSedanDoors_CoDriver','ModDoor','ZmbF_Citizen','ZmbFemale','Rifle'];
  const candidates=names.map(name=>({...proposals[0],name,members:[name+'_Red',name+'_Blue']}));
  assert.deepEqual(filterProposals(candidates,'*Door* ZmbF_').map(f=>f.name),names.slice(4));
  assert.deepEqual(filterProposals(candidates,'*sedan*door*1*').map(f=>f.name),names.slice(1));
  assert.deepEqual(filterProposals(candidates,defaultExclusions).map(f=>f.name),names.slice(4));
});
