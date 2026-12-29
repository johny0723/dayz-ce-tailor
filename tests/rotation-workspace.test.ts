import {test} from 'node:test';
import assert from 'node:assert/strict';
import {analyzeFiles} from '../src/core/importer';
import {initialState,validateState} from '../src/core/project';
import {economyRows,rowValues} from '../src/core/economy-rows';
import {rotationProject,combineRotationRows,toggleRotationVariant} from '../src/core/rotation-workspace';
import {materialize} from '../src/core/sets';

const fixture=()=>{
 const snapshot=analyzeFiles(new Map([['db/types.xml',Buffer.from('<types><type name="Rifle"><nominal>4</nominal><min>2</min><flags deloot="0"/><usage name="Military"/></type><type name="Rifle_Green"><nominal>2</nominal><min>1</min><flags deloot="0"/><usage name="Military"/></type><type name="Other"><nominal>5</nominal><min>2</min></type></types>')]]));
 const state=rotationProject(initialState(snapshot));return {snapshot,state};
};
test('a new rotation project creates one usable configuration; existing project settings remain intact',()=>{
 const {snapshot,state}=fixture();assert.equal(state.sets.length,1);assert.equal(state.schedule.fallback,state.sets[0].id);validateState(state,snapshot);assert.equal(rotationProject(state),state);
});
test('combining ordinary rows and existing families conserves every saved configuration budget',()=>{
 const {snapshot,state}=fixture();state.sets.push({...state.sets[0],id:'second',name:'Second',rules:[{id:'raise',priority:10,selector:{ids:[snapshot.report.types[0].id]},changes:{nominal:8,min:4}}]});
 const originals=economyRows(snapshot.report,[]),grouped=combineRotationRows(snapshot.report,state,originals.slice(0,2),'Rifle');
 validateState(grouped,snapshot);assert.deepEqual(grouped.sets.map(s=>[s.pools![0].nominal,s.pools![0].min]),[[6,3],[10,5]]);
 const rows=economyRows(snapshot.report,grouped.families!);const combined=combineRotationRows(snapshot.report,grouped,rows,'Equipment');validateState(combined,snapshot);
 assert.equal(combined.families!.length,1);assert.deepEqual(combined.sets.map(s=>[s.pools![0].nominal,s.pools![0].min]),[[11,5],[15,7]]);
 for(const set of combined.sets){const read=analyzeFiles(materialize(snapshot,set));assert.equal(read.report.types.reduce((sum,t)=>sum+t.values.nominal!,0),set.pools![0].nominal);}
});
test('excluding and re-enabling a variant keeps the budget and cycle, and exported exclusions stay zero',()=>{
 const {snapshot,state}=fixture();const grouped=combineRotationRows(snapshot.report,state,economyRows(snapshot.report,[]).slice(0,2),'Rifle'),family=grouped.families![0],pool=grouped.sets[0].pools![0];
 const off=toggleRotationVariant(snapshot.report,grouped,family.id,'Rifle_Green',false);validateState(off,snapshot);
 assert.deepEqual(off.families![0].excluded,['Rifle_Green']);assert.equal(off.sets[0].pools![0].cycleId,pool.cycleId);assert.equal(off.sets[0].pools![0].id,pool.id);
 const exported=analyzeFiles(materialize(snapshot,off.sets[0]));assert.equal(exported.report.types.find(t=>t.name==='Rifle_Green')!.values.nominal,0);assert.equal(exported.report.types.find(t=>t.name==='Rifle')!.values.nominal,6);
 const on=toggleRotationVariant(snapshot.report,off,family.id,'Rifle_Green',true);validateState(on,snapshot);
 const row=economyRows(snapshot.report,on.families!).find(r=>r.family)!;assert.deepEqual(rowValues(row,on.sets[0]),{nominal:6,min:3});materialize(snapshot,on.sets[0]);
 assert.throws(()=>toggleRotationVariant(snapshot.report,off,family.id,'Rifle',false),/co najmniej jeden/);
 assert.equal(state.families,undefined);assert.equal(grouped.families![0].excluded.length,0);
});

test('grouping keeps both XML totals when min exceeds nominal',()=>{
 const snapshot=analyzeFiles(new Map([['db/types.xml',Buffer.from('<types><type name="ZmbF_BlueCollarFat"><nominal>0</nominal><min>4</min></type><type name="ZmbF_BlueCollarFat_Green"><nominal>0</nominal><min>2</min></type></types>')]]));
 const state=rotationProject(initialState(snapshot));
 const grouped=combineRotationRows(snapshot.report,state,economyRows(snapshot.report,[]),'ZmbF_BlueCollarFat');
 validateState(grouped,snapshot);
 const family=economyRows(snapshot.report,grouped.families!)[0];
 const totals=rowValues(family,grouped.sets[0]);
 assert.equal(totals.nominal,0);
 assert.equal(totals.min,6);
});
