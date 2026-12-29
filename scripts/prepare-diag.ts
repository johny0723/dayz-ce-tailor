import { mkdir,readFile,writeFile,lstat } from 'node:fs/promises';
import path from 'node:path';
import { importMission } from '../src/core/importer';
import { isWithin,assertSeparate } from '../src/core/paths';
const [input,target] = process.argv.slice(2);
const refresh=process.argv.includes('--refresh-probe');
if (!input || !target) throw new Error('Użycie: tsx scripts/prepare-diag.ts <katalog-ce-terenu> <osobna-misja-DZL>');
if (!isWithin(path.resolve('.artifacts'),path.resolve(target))) throw new Error('Kolektor przygotowuje wyłącznie misję testową pod .artifacts/.');
await assertSeparate(input,target);
if (refresh) await lstat(path.join(path.dirname(target),'ce-atlas-probe-input.json'));
else try { await lstat(path.join(target,'init.c')); throw new Error('Misja ma już init.c. Użyj nowej instancji DZL.'); } catch (error) { if ((error as NodeJS.ErrnoException).code!=='ENOENT') throw error; }
const snapshot = await importMission(input);
await mkdir(target,{ recursive:true });
if (!refresh) for (const [file,bytes] of snapshot.files) { const destination=path.join(target,file); await mkdir(path.dirname(destination),{recursive:true}); await writeFile(destination,bytes,{flag:'wx'}); }
const groups = [...snapshot.report.groups.filter(g=>g.name==='Land_Shed_M1'&&g.rotation).slice(0,5),...snapshot.report.groups.filter(g=>g.rotation&&(Math.abs(g.rotation[0])+Math.abs(g.rotation[1])>.25)&&snapshot.geometry!.prototypes.some(p=>p.name===g.name&&p.containers.some(c=>c.points.length))).slice(0,5)];
if (!groups.length) throw new Error('Brak grup Land_Shed_M1 do referencji tego terenu.');
const vector = (point: number[])=>'Vector('+point.map(n=>n.toFixed(8)).join(', ')+')';
const cases=groups.map(group=>{
  const prototype=snapshot.geometry!.prototypes.find(p=>p.name===group.name)!;
  const points=prototype.containers.flatMap(c=>c.points).slice(0,4);
  return `CheckGroup("${group.name}", ${vector(group.pos)}, {${points.map(vector).join(', ')}});`;
});
const template=await readFile('tests/diag/CEAtlasProbe.c','utf8');
await writeFile(path.join(target,'init.c'),template.replace('// ATLAS_CASES',cases.join('\n        ')),{flag:refresh?'w':'wx'});
await writeFile(path.join(path.dirname(target),'ce-atlas-probe-input.json'),JSON.stringify({snapshot:snapshot.report.snapshot,groups,source:input},null,2));
console.log(JSON.stringify({target,groups:groups.length,snapshot:snapshot.report.snapshot}));
