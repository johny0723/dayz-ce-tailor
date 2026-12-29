import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {importMission} from '../src/core/importer';
import {assessSpawnProbe} from '../src/core/engine-reference';
const [manifest,mission,measurement,csvFile,output]=process.argv.slice(2);
if(!output)throw new Error('Wskaż manifest, misję, pomiar JSON, CSV i nowy fixture.');
const input=JSON.parse(await readFile(manifest,'utf8'));
const run=JSON.parse(await readFile(measurement,'utf8'));
const csv=await readFile(csvFile,'utf8');
const assessment=assessSpawnProbe({probeId:input.probeId,worldName:input.worldName,controlClass:'Crowbar'},run,csv,run.Attempt);
const snapshot=await importMission(mission);
if(input.version!==5||!input.controlledSimulation||input.minimumGroupSpacing<150||snapshot.report.snapshot!==input.missionSnapshot||!assessment.passed||run.WorldObserved!==1||run.WorldItemsBefore!==run.WorldItemsAfter)throw new Error('Próba nie spełnia kontraktu kontrolowanego pomiaru.');
// Reuse the verifier rather than certifying a saved model report.
const {spawnSync}=await import('node:child_process');
const temporary=await mkdtemp(path.join(tmpdir(),'ce-atlas-filter-'));
let check;
try {check=spawnSync(process.execPath,['--import','tsx','scripts/verify-ce-contracts.ts',manifest,mission,csvFile,path.join(temporary,'verification.json'),measurement],{encoding:'utf8'});}
finally {await rm(temporary,{recursive:true,force:true});}
if(check.status!==0)throw new Error(check.stderr||'Nie przeszły kontrole natywne.');
const verified=JSON.parse(check.stdout);
const fixture={engineVersion:assessment.engineVersion,probeId:input.probeId,attempt:run.Attempt,sourceSnapshot:input.sourceSnapshot,missionSnapshot:input.missionSnapshot,worldName:input.worldName,controlsPassed:verified.controlsPassed,stableObservation:verified.stableObservation,spareCapacity:verified.spareCapacity,worldObservation:verified.worldObservation,minimumGroupSpacing:input.minimumGroupSpacing,observationRadius:input.observationRadius,pointVolume:input.pointVolume,scope:'Controlled ordinary-loot filter cases; local observations, no global occupation or shared-limit claim',usageNames:input.usageNames,valueNames:input.valueNames,raster:input.raster,records:input.records.map((entry:any)=>({id:entry.id,className:entry.className,group:entry.group,container:entry.container,item:entry.item,ambiguousDefinition:verified.records.find((row:any)=>row.id===entry.id).ambiguousDefinition})),measurement:run,csv};
await writeFile(output,JSON.stringify(fixture,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({output,cases:fixture.records.length,controlsPassed:fixture.controlsPassed}));
