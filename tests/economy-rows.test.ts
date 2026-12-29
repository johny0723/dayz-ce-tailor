import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeFiles } from '../src/core/importer';
import { materialize } from '../src/core/sets';
import { effectiveValues } from '../src/core/resolution';
import { applyEconomyPercentage,changeRowValues,configureRowPool,economyPercentagePreview,economyRows,rowFieldEditable,rowMatches,rowPool,rowValues } from '../src/core/economy-rows';
import type { EconomySet, VariantFamily } from '../src/core/model';

const family: VariantFamily = { id: 'rifles',name: 'Rifle',members: ['Rifle','Rifle_Black','Rifle_Green'],excluded: [],evidence: 'manual',discoverNew: false };
function fixture() {
  const s = analyzeFiles(new Map([['db/types.xml',Buffer.from('<types><!-- keep -->'+['Rifle','Rifle_Black','Rifle_Green','Bottle'].map((name,i) => `<type name="${name}"><nominal>${[5,3,2,4][i]}</nominal><min>${[1,1,0,1][i]}</min><lifetime>${i===1 ? 200 : 100}</lifetime><restock>10</restock><flags count_in_map="1"/><category name="${i===3 ? 'tools' : 'weapons'}"/><usage name="${i===2 ? 'Town' : 'Military'}"/><unknown keep="${name}"/></type>`).join('')+'</types>')]]));
  const set: EconomySet = { id: 'set',name: 'Economy',snapshot: s.report.snapshot,rules: [] };
  return { s,set,rows: economyRows(s.report,[family]) };
}
test('confirmed family replaces its variants with one row; individual classes and complete filter scope remain', () => {
  const { s,rows } = fixture(); assert.equal(rows.length,2); assert.equal(rows[0].family?.id,family.id); assert.equal(rows[1].name,'Bottle');
  assert.equal(rows[0].types.length,3); assert.ok(rowMatches(rows[0],'rifle_green')); assert.ok(rowMatches(rows[0],'','weapons','Town'));
  assert.equal(economyRows(s.report,[]).length,4);
  assert.deepEqual(rowValues(rows[0]),{ nominal: 10,min: 2,restock: 10 });
  assert.ok(rowFieldEditable(rows[0],'lifetime')); assert.equal(rowValues(rows[0]).lifetime,undefined);
});
test('family nominal means total quantity, lifecycle edits apply once to every variant, and export retains unrelated data', () => {
  const { s,set,rows } = fixture();
  const next = changeRowValues(s.report,set,rows[0],{ nominal: 7 });
  assert.equal(next.pools?.length,1); assert.equal(next.pools[0].nominal,7); assert.equal(next.pools[0].min,2); assert.equal(next.pools[0].protectBudget,false);
  assert.equal(rowValues(rows[0],next).nominal,7); assert.equal(effectiveValues(rows[1].types[0],next).nominal,4);
  const lifecycle = changeRowValues(s.report,next,rows[0],{ lifetime: 3600,restock: 90 });
  assert.ok(rows[0].types.every(t => effectiveValues(t,lifecycle).lifetime===3600 && effectiveValues(t,lifecycle).restock===90));
  const files = materialize(s,lifecycle),reread = analyzeFiles(files);
  assert.equal(reread.report.types.filter(t => t.name.startsWith('Rifle')).reduce((n,t) => n+t.values.nominal!,0),7);
  assert.equal(reread.report.types.find(t => t.name==='Bottle')!.values.lifetime,100);
  assert.ok(files.get('db/types.xml')!.toString().includes('<!-- keep -->')); assert.ok(files.get('db/types.xml')!.toString().includes('<unknown keep="Rifle_Black"/>'));
  assert.equal(set.pools,undefined); // Editing constructs a new state, never mutates the source selection.
});
test('prior broad budget rules are replaced only for the edited family, preserving other fields and classes', () => {
  const { s,set,rows } = fixture();
  set.rules = [{ id: 'all',priority: 1,selector: {},changes: { nominal: 20,lifetime: 500 } }];
  const next = changeRowValues(s.report,set,rows[0],{ nominal: 9 });
  assert.equal(rowValues(rows[0],next).nominal,9); assert.equal(rowValues(rows[0],next).lifetime,500);
  assert.equal(effectiveValues(rows[1].types[0],next).nominal,20); assert.equal(effectiveValues(rows[1].types[0],next).lifetime,500);
  assert.doesNotThrow(() => materialize(s,next));
});
test('editing an existing protected rotation pool preserves its identity, cycle and policy; percentages respect its protection', () => {
  const { s,set,rows } = fixture();
  const created = configureRowPool(s.report,set,rows[0],{ nominal: 1,min: 0,policy: 'rotation',protectBudget: true });
  delete created.pools![0].protectBudget; // Pools saved by older versions are protected by default.
  const pool = created.pools![0],changed = changeRowValues(s.report,created,rows[0],{ nominal: 2 });
  assert.equal(changed.pools![0].id,pool.id); assert.equal(changed.pools![0].cycleId,pool.cycleId); assert.equal(changed.pools![0].policy,'rotation'); assert.equal(changed.pools!.length,1);
  assert.equal(changed.pools![0].protectBudget,true);
  const preview = economyPercentagePreview(s.report,changed,undefined,rows,{ ids: [],percent: -20,rounding: 'nearest',scaleMin: true });
  assert.match(preview[0].skipped,/Chroniony/); assert.equal(preview[1].skipped,'');
  assert.equal(rowValues(rows[0],applyEconomyPercentage(s.report,changed,preview)).nominal,2);
});
test('percentages operate on the whole family budget and do not compound against the same source baseline', () => {
  const { s,set,rows } = fixture();
  const request = { ids: [],percent: -20,rounding: 'nearest' as const,scaleMin: true };
  const firstPreview = economyPercentagePreview(s.report,set,undefined,rows,request);
  assert.equal(firstPreview[0].changes.nominal,8); assert.equal(firstPreview[0].changes.min,2);
  const first = applyEconomyPercentage(s.report,set,firstPreview);
  const second = applyEconomyPercentage(s.report,first,economyPercentagePreview(s.report,first,undefined,rows,request));
  assert.equal(rowValues(rows[0],first).nominal,8); assert.equal(rowValues(rows[0],second).nominal,8); assert.equal(second.pools?.length,1);
});
test('global suffix exclusions stay zero and are omitted from the original percentage baseline', () => {
  const { s,set,rows } = fixture(); set.excludedSuffixes = ['_Green'];
  const preview = economyPercentagePreview(s.report,set,undefined,[rows[0]],{ ids: [],percent: -50,rounding: 'nearest',scaleMin: true });
  assert.equal(preview[0].baseline.nominal,8); assert.equal(preview[0].changes.nominal,4);
  const next = applyEconomyPercentage(s.report,set,preview);
  assert.equal(rowValues(rows[0],next).nominal,4); assert.equal(effectiveValues(rows[0].types[2],next).nominal,0);
});
test('overlapping assignments, partial pools, missing scalar fields and invalid min cannot silently change data', () => {
  const { s,set,rows } = fixture();
  const ambiguous = economyRows(s.report,[family,{ ...family,id: 'other',members: ['Rifle_Green'] }]);
  assert.ok(ambiguous.filter(r => r.name.startsWith('Rifle')).every(r => !r.family && !!r.problem));
  assert.throws(() => changeRowValues(s.report,set,rows[0],{ nominal: 1 }),/min/);
  const pooled = configureRowPool(s.report,set,rows[0],{ nominal: 10,min: 2 });
  pooled.pools![0].members = ['Rifle']; assert.throws(() => rowPool(rows[0],pooled),/inny zestaw/);
  const missing = { ...rows[0],types: rows[0].types.map((t,i) => i ? t : { ...t,values: { nominal: 5 } }) };
  assert.equal(rowFieldEditable(missing,'lifetime'),false); assert.throws(() => changeRowValues(s.report,set,missing,{ lifetime: 1000 }),/nie jest edytowalne/);
  assert.equal(set.rules.length,0); assert.equal(set.pools,undefined);
});
